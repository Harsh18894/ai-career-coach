#!/usr/bin/env tsx
/**
 * P1 live runner: runs the P1 career-switch fixtures N times against the CURRENT prompts, with
 * per-call cost logging and a hard spend cap. Same pipeline, checks and judge as
 * evals/suites/p1-career-switch.eval.ts (both use evals/lib/p1-pipeline.ts).
 *
 *   UPSTASH_REDIS_REST_URL= UPSTASH_REDIS_REST_TOKEN= \
 *     npx tsx evals/scripts/p1-live.ts --label before --reps 2 --cap 0.3 [--snapshot] [--only id,id]
 *
 * Writes evals/baselines/p1-runs/<label>/<runId>/:
 *   outputs/<rep>/<fixture>.<step>.json   raw outputs of every step
 *   calls.jsonl                           every llm_call telemetry line (model, tokens, cost, ms)
 *   steps.jsonl                           wall time per step
 *   scores.json                           programmatic + judged result per fixture per rep
 * and appends one line per run to evals/baselines/pivot-spend.jsonl (the running spend log).
 * --snapshot copies rep 1's outputs into evals/.cache/snapshots/ so eval:cheap scores them.
 * --set heldout runs the 8 held-out switchers + 4 guards live instead of the P1 fixtures (resumes and
 *   signals from the frozen evals/migration sets, read only). --no-judge skips the judge (programmatic only).
 * --from <runDir> re-scores and re-judges a saved run's outputs instead of calling the coach (only the
 *   judge costs money). Used when the checks or rubric change, so before/after use the same rules.
 *
 * Refuses to run with Upstash configured: these calls must not count against production's
 * daily budget.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execSync } from 'node:child_process';
import '../config';
import { argOf, hasFlag } from '../migration/shared';
import { getCoach } from '../adapter/coach';
import { writeSnapshot } from '../lib/cache';
import { getJudgeUsage } from '../lib/judge';
import { loadHeldoutLive, loadSwitchFixtures } from '../lib/switch-checks';
import { judgeP1, runP1Fixture, scoreP1, type Call } from '../lib/p1-pipeline';
import { config } from '../config';

// A flag with a space inside it means the shell passed several flags as one string (e.g. an
// unquoted $args in zsh): argOf would then miss --from and the run would silently go live.
if (process.argv.slice(2).some((a) => a.startsWith('--') && /\s/.test(a))) {
  console.error(`Refusing to run: an argument contains whitespace (${JSON.stringify(process.argv.slice(2))}). Pass each flag separately.`);
  process.exit(2);
}
const LABEL = argOf('label', 'adhoc');
const REPS = Number(argOf('reps', '2'));
const CAP_USD = Number(argOf('cap', '0.3'));
const ONLY = argOf('only', '');
const SNAPSHOT = hasFlag('snapshot');
const FROM = argOf('from', '');
const SET = argOf('set', 'p1');
const NO_JUDGE = hasFlag('no-judge');
if (SET !== 'p1' && SET !== 'heldout') {
  console.error(`--set must be p1 or heldout, got ${SET}`);
  process.exit(2);
}
if (SET === 'heldout' && SNAPSHOT) {
  console.error('--snapshot is only for the P1 fixtures.');
  process.exit(2);
}
if (FROM && SNAPSHOT) {
  console.error('--from and --snapshot together would overwrite snapshots with old outputs; pick one.');
  process.exit(2);
}

if (process.env.UPSTASH_REDIS_REST_URL) {
  console.error('Refusing to run with Upstash configured: these calls would count against the production daily budget.');
  console.error('Run with UPSTASH_REDIS_REST_URL= UPSTASH_REDIS_REST_TOKEN= set to empty.');
  process.exit(2);
}

const root = process.cwd();
const runId = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
const outDir = join(root, 'evals/baselines/p1-runs', LABEL, runId);
mkdirSync(outDir, { recursive: true });

/* ---- Telemetry capture: the app logs one JSON line per model call to stdout. ---- */
let current = { fixture: '-', step: '-', rep: 0 };
let coachUsd = 0;
const originalLog = console.log.bind(console);
console.log = (...parts: unknown[]) => {
  const first = parts[0];
  if (typeof first === 'string' && first.startsWith('{"event":"llm_call"')) {
    try {
      const record = JSON.parse(first);
      coachUsd += Number(record.estimatedCostUsd) || 0;
      appendFileSync(join(outDir, 'calls.jsonl'), `${JSON.stringify({ ...current, ...record })}\n`);
      return;
    } catch {
      /* print it */
    }
  }
  originalLog(...parts);
};

let estimateJudgeUsd: () => number = () => 0;
const spent = () => coachUsd + estimateJudgeUsd();

class BudgetReached extends Error {}

async function main() {
  const { withTelemetryContext, estimateCostUsd } = await import('../../lib/telemetry');
  estimateJudgeUsd = () => {
    const u = getJudgeUsage();
    return estimateCostUsd(config.judgeModel, u.promptTokens, u.completionTokens, u.cachedTokens).estimatedCostUsd;
  };

  const coach = await getCoach();
  if (!coach.isReal) throw new Error('lib/ai/coach.ts did not load — refusing to score the mock.');
  const commit = execSync('git rev-parse --short HEAD').toString().trim();
  const dirty = execSync('git status --porcelain').toString().trim().split('\n').filter(Boolean).length;

  const all = SET === 'heldout' ? loadHeldoutLive() : loadSwitchFixtures().fixtures;
  const fixtures = ONLY ? all.filter((f) => ONLY.split(',').includes(f.id)) : all;
  writeFileSync(
    join(outDir, 'manifest.json'),
    `${JSON.stringify({ label: LABEL, set: SET, judge: !NO_JUDGE, from: FROM || undefined, runId, startedAt: new Date().toISOString(), commit, uncommittedFiles: dirty, reps: REPS, capUsd: CAP_USD, judgeModel: config.judgeModel, fixtures: fixtures.map((f) => f.id) }, null, 2)}\n`
  );
  originalLog(`P1 live — label=${LABEL} reps=${REPS} cap=$${CAP_USD} commit=${commit}${dirty ? ` (+${dirty} uncommitted)` : ''}`);

  const scores: unknown[] = [];
  try {
    for (let rep = 1; rep <= REPS; rep++) {
      for (const fx of fixtures) {
        const call: Call = async (key, fn) => {
          if (spent() >= CAP_USD) throw new BudgetReached(`Spend cap reached: $${spent().toFixed(4)} >= $${CAP_USD}`);
          const step = key.split(':')[0];
          current = { fixture: fx.id, step, rep };
          const started = performance.now();
          let value: Awaited<ReturnType<typeof fn>>;
          if (FROM) {
            const saved = join(root, FROM, 'outputs', String(rep), `${fx.id}.${step}.json`);
            if (!existsSync(saved)) throw new Error(`--from: no saved output at ${saved}`);
            value = JSON.parse(readFileSync(saved, 'utf8'));
          } else {
            value = await fn();
          }
          const wallMs = Math.round(performance.now() - started);
          appendFileSync(join(outDir, 'steps.jsonl'), `${JSON.stringify({ fixture: fx.id, step, rep, wallMs })}\n`);
          const repDir = join(outDir, 'outputs', String(rep));
          mkdirSync(repDir, { recursive: true });
          writeFileSync(join(repDir, `${fx.id}.${step}.json`), `${JSON.stringify(value, null, 2)}\n`);
          if (SNAPSHOT && rep === 1) writeSnapshot(key, value);
          originalLog(`  rep${rep} ${fx.id} ${step} ${(wallMs / 1000).toFixed(1)}s  (spent $${spent().toFixed(4)})`);
          return value;
        };

        const ctx = { sessionId: `p1-${LABEL}-${runId}-${fx.id}-${rep}`, route: 'p1-live', isSample: true, sampleId: fx.id };
        try {
          const outputs = await withTelemetryContext(ctx, () => runP1Fixture(coach, fx, call));
          const score = scoreP1(fx, outputs);
          current = { fixture: fx.id, step: 'judge', rep };
          if (NO_JUDGE) {
            scores.push({ rep, id: fx.id, roadmapTier: outputs.roadmapTier, persona: outputs.profile.inferredPersona, intentGuess: outputs.analyzed.intentGuess, skillLevel: outputs.roadmap.skillLevel, totalWeeks: outputs.roadmap.totalWeeks, score });
            originalLog(`  rep${rep} ${fx.id}: programmatic=${score.programmaticPass ? 'PASS' : 'FAIL'} persona=${outputs.profile.inferredPersona}/${outputs.analyzed.intentGuess} level=${outputs.roadmap.skillLevel} ${outputs.roadmap.totalWeeks}w`);
            continue;
          }
          const judged = await judgeP1(fx, outputs, score);
          scores.push({ rep, id: fx.id, roadmapTier: outputs.roadmapTier, score, judged: judged.result, votes: judged.votes, disagreement: judged.disagreement });
          originalLog(`  rep${rep} ${fx.id}: programmatic=${score.programmaticPass ? 'PASS' : 'FAIL'} judged=${judged.result.pass ? 'PASS' : 'FAIL'} votes=${JSON.stringify(judged.votes)}`);
        } catch (e) {
          if (e instanceof BudgetReached) throw e;
          const error = e instanceof Error ? `${e.name}: ${e.message}`.slice(0, 300) : String(e);
          scores.push({ rep, id: fx.id, error });
          originalLog(`  rep${rep} ${fx.id}: ERROR ${error}`);
        }
      }
    }
  } catch (e) {
    if (!(e instanceof BudgetReached)) throw e;
    originalLog(`\n${e.message} — stopping.`);
  } finally {
    writeFileSync(join(outDir, 'scores.json'), `${JSON.stringify(scores, null, 2)}\n`);
    const judgeUsd = estimateJudgeUsd();
    const line = { at: new Date().toISOString(), label: LABEL, runId, commit, reps: REPS, fixtures: fixtures.length, coachUsd: +coachUsd.toFixed(5), judgeUsd: +judgeUsd.toFixed(5), totalUsd: +(coachUsd + judgeUsd).toFixed(5), judgeCalls: getJudgeUsage().calls };
    appendFileSync(join(root, 'evals/baselines/pivot-spend.jsonl'), `${JSON.stringify(line)}\n`);
    originalLog(`\nSpend this run: coach $${line.coachUsd} + judge $${line.judgeUsd} = $${line.totalUsd}`);
    originalLog(`Written to ${outDir}`);
  }
}

main().catch((e) => {
  originalLog(e);
  process.exit(1);
});
