/**
 * Freezes what the CURRENT models produce, before gpt-5-nano and gpt-5-mini are shut down on
 * 11 Dec 2026, so every later candidate can be compared against real legacy output rather than
 * against memory.
 *
 *   UPSTASH_REDIS_REST_URL= UPSTASH_REDIS_REST_TOKEN= \
 *     npx tsx evals/migration/capture-legacy.ts --reps 2 --cap 0.6
 *
 * COSTS MONEY (roughly $0.15-0.25 per rep on the legacy models). Stops itself once the
 * estimated spend reaches --cap. Run with Upstash unset so the calls do not count against the
 * production daily budget that real visitors share.
 *
 * Inputs are the committed FICTIONAL fixtures only (evals/fixtures). Nothing about a real user
 * is read or written.
 *
 * Every call goes through the real app functions, one at a time (no concurrency), so the
 * per-call timings are clean. For each fixture it records:
 *   - the raw output of each step (profile, deck, plan; segment, persona, review);
 *   - wall time of each step as the caller sees it, and the telemetry line of every model call
 *     inside it (model, effort, tokens incl. reasoning and cached, cost, duration, TTFT, errors).
 * The gap between a step's wall time and its model time is local work: parsing, validation,
 * post-checks.
 *
 * Output: evals/migration/legacy/<runId>/
 *   manifest.json      baseline commit, models per call site, fixtures, reps, totals
 *   calls.jsonl        every llm_call telemetry line, tagged with fixture/step/rep
 *   steps.jsonl        one line per step: fixture, step, rep, wallMs, ok, error
 *   outputs/<rep>/<fixture>.<step>.json   raw outputs
 */
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { argOf, loadEnv, loadSet, readOutput } from './shared';

loadEnv();

const REPS = Number(argOf('reps', '1'));
const CAP_USD = Number(argOf('cap', '0.6'));
const ONLY = argOf('only', 'all'); // all | coach | review
/** Where the run goes: legacy/<runId> by default, candidates/<label>/<runId> with --label. */
const LABEL = argOf('label', '');
/** A frozen run whose extracted profiles are reused instead of extracting again, so generation
 * can be compared on identical input (e.g. legacy extraction + candidate generation). */
const PROFILES_FROM = argOf('profiles-from', '');
/** dev (the committed eval fixtures) or a held-out set (evals/migration/<name>, acceptance only). */
const SET = loadSet(argOf('set', 'dev'));

if (process.env.UPSTASH_REDIS_REST_URL) {
  console.error('Refusing to run with Upstash configured: these calls would count against the production daily budget.');
  console.error('Run with UPSTASH_REDIS_REST_URL= UPSTASH_REDIS_REST_TOKEN= set to empty.');
  process.exit(2);
}

const runId = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
const outDir = LABEL
  ? join(process.cwd(), 'evals/migration', SET.name !== 'dev' ? `${SET.name}/runs` : 'candidates', LABEL, runId)
  : join(process.cwd(), 'evals/migration/legacy', runId);
mkdirSync(outDir, { recursive: true });

/* ---- Telemetry capture: the app logs one JSON line per model call to stdout. ---- */
let current: { fixture: string; step: string; rep: number } = { fixture: '-', step: '-', rep: 0 };
let spentUsd = 0;
const originalLog = console.log.bind(console);
console.log = (...parts: unknown[]) => {
  const first = parts[0];
  if (typeof first === 'string' && first.startsWith('{"event":"llm_call"')) {
    try {
      const record = JSON.parse(first);
      spentUsd += Number(record.estimatedCostUsd) || 0;
      appendFileSync(join(outDir, 'calls.jsonl'), `${JSON.stringify({ ...current, ...record })}\n`);
      return;
    } catch {
      /* fall through and print it */
    }
  }
  originalLog(...parts);
};

class BudgetReached extends Error {}
function checkBudget() {
  if (spentUsd >= CAP_USD) throw new BudgetReached(`Spend cap reached: $${spentUsd.toFixed(4)} >= $${CAP_USD}`);
}

async function step<T>(fixture: string, name: string, rep: number, fn: () => Promise<T>): Promise<T | null> {
  checkBudget();
  current = { fixture, step: name, rep };
  const started = performance.now();
  let ok = true;
  let error: string | undefined;
  let result: T | null = null;
  try {
    result = await fn();
  } catch (e) {
    if (e instanceof BudgetReached) throw e;
    ok = false;
    error = e instanceof Error ? `${e.name}: ${e.message}`.slice(0, 300) : String(e).slice(0, 300);
  }
  const wallMs = Math.round(performance.now() - started);
  appendFileSync(join(outDir, 'steps.jsonl'), `${JSON.stringify({ fixture, step: name, rep, wallMs, ok, ...(error ? { error } : {}) })}\n`);
  const repDir = join(outDir, 'outputs', String(rep));
  mkdirSync(repDir, { recursive: true });
  writeFileSync(join(repDir, `${fixture}.${name}.json`), `${JSON.stringify(result, null, 2)}\n`);
  originalLog(`  ${ok ? 'ok ' : 'ERR'} ${fixture} ${name} rep${rep} ${(wallMs / 1000).toFixed(1)}s  (spent $${spentUsd.toFixed(4)})${error ? ` — ${error}` : ''}`);
  return result;
}

async function main() {
  const { withTelemetryContext } = await import('../../lib/telemetry');
  const coach = await import('../../lib/ai/coach');
  const review = await import('../../lib/resume-review');
  const { JobDescriptionSchema } = await import('../../lib/resume-review/schemas');
  const { INITIAL_STATE } = await import('../../lib/state/conversation');

  const commit = execSync('git rev-parse HEAD').toString().trim();
  const dirty = execSync('git status --porcelain').toString().trim().split('\n').filter(Boolean).length;
  writeFileSync(
    join(outDir, 'manifest.json'),
    `${JSON.stringify(
      {
        purpose: LABEL ? `Candidate run "${LABEL}" for the model migration.` : 'Frozen legacy baseline before the gpt-5-nano / gpt-5-mini shutdown (11 Dec 2026).',
        runId,
        startedAt: new Date().toISOString(),
        baselineCommit: commit,
        uncommittedFilesAtRun: dirty,
        reps: REPS,
        capUsd: CAP_USD,
        concurrency: 1,
        upstash: 'disabled for this run',
        set: SET.name,
        coachFixtures: SET.coach.map(({ id, signals }) => ({ id, signals })),
        reviewPlan: SET.review.map(({ id, jobs }) => ({ id, jobs })),
        label: LABEL || 'legacy',
        modelOverrides: process.env.HACHI_MODEL_OVERRIDES ? JSON.parse(process.env.HACHI_MODEL_OVERRIDES) : null,
        profilesFrom: PROFILES_FROM || null,
        modelsPerCallSite: 'recorded per call in calls.jsonl (model, reasoningEffort, maxOutputTokens)',
      },
      null,
      2
    )}\n`
  );

  for (let rep = 1; rep <= REPS; rep++) {
    originalLog(`\n=== rep ${rep}/${REPS} ===`);

    if (ONLY !== 'review') {
      for (const f of SET.coach) {
        const ctx = { sessionId: `legacy-${runId}-${f.id}-${rep}`, route: 'capture-legacy', isSample: true, sampleId: f.id };
        await withTelemetryContext(ctx, async () => {
          const signals = { ...INITIAL_STATE.signals, ...f.signals };
          const profile = PROFILES_FROM
            ? readOutput<Awaited<ReturnType<typeof coach.extractProfile>>>(PROFILES_FROM, rep, `${f.id}.extractProfile.json`)
            : await step(f.id, 'extractProfile', rep, () => coach.extractProfile(SET.resume(f.id)));
          if (!profile) return;
          const paths = await step(f.id, 'generatePaths', rep, () => coach.generatePaths(profile, signals, [], []));
          const realistic = paths?.find((p) => p.tier === 'realistic') ?? paths?.[0];
          if (!realistic) return;
          await step(f.id, 'generateRoadmap', rep, () => coach.generateRoadmap(profile, realistic, signals));
        });
      }
    }

    if (ONLY !== 'coach') {
      for (const f of SET.review) {
        const ctx = { sessionId: `legacy-${runId}-${f.id}-${rep}`, route: 'capture-legacy', isSample: true, sampleId: f.id };
        await withTelemetryContext(ctx, async () => {
          const text = SET.resume(f.id);
          const prepared = await step(f.id, 'prepareReview', rep, () => review.prepareReview(text));
          if (!prepared || !prepared.ok) return;
          const base = { rawResumeText: text, segment: prepared.segment, classification: prepared.classification };
          await step(f.id, 'review.independent', rep, () => review.reviewPrepared({ ...base, path: 'independent' }));
          for (const job of f.jobs) {
            const jobDescription = JobDescriptionSchema.parse({
              title: null,
              company: null,
              location: null,
              descriptionText: SET.job(job),
              sourceUrl: null,
              retrievalMethod: 'paste',
            });
            await step(f.id, `review.against_job.${job}`, rep, () => review.reviewPrepared({ ...base, path: 'against_job', jobDescription }));
          }
        });
      }
    }
  }
}

main()
  .catch((error) => {
    if (error instanceof BudgetReached) originalLog(`\nSTOPPED: ${error.message}`);
    else {
      console.error(error);
      process.exitCode = 1;
    }
  })
  .finally(() => {
    originalLog(`\nTotal estimated spend: $${spentUsd.toFixed(4)}. Output: ${outDir}`);
  });
