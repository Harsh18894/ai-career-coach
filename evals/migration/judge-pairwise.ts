/**
 * Blind pairwise comparison of two capture runs, workflow by workflow.
 *
 *   npx tsx evals/migration/judge-pairwise.ts --a <runDir> --b <runDir> --judge gpt-6.1-terra \
 *     [--rep 1] [--swap] [--cap 0.5] --out <file.json>
 *
 * For every fixture where both runs produced an output for the same step (deck, plan, review,
 * job match), the judge sees the SOURCE (resume, the conversation signals or job posting) and
 * the two outputs as "Response X" and "Response Y" in random order (seeded, recorded). Model
 * names never appear. It returns per-criterion scores 1-5 with anchors, a winner or a tie, and
 * the claims in each response the source does not support.
 *
 * --swap also judges every pair in the opposite order, which measures position bias and judge
 * consistency (a verdict that flips with order is reported as inconsistent, counted as a tie).
 *
 * Anti-verbosity is explicit in the rubric: length, headings and polish are not quality.
 * Unsupported claims about the candidate are weighted above everything else.
 */
import OpenAI from 'openai';
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { estimateCostUsd } from '../../lib/telemetry';
import { argOf, describeSignals, hasFlag, loadEnv, loadSet, readOutput } from './shared';

loadEnv();

const A = argOf('a');
const B = argOf('b');
const OUT = argOf('out');
const JUDGE = argOf('judge', 'gpt-6.1-terra');
const EFFORT = argOf('effort', 'low') as 'none' | 'low' | 'medium';
const REP = argOf('rep', '1');
const SWAP = hasFlag('swap');
const CAP = Number(argOf('cap', '0.5'));
if (!A || !B || !OUT) {
  console.error('usage: judge-pairwise.ts --a <runDir> --b <runDir> --out <file> [--set name] [--judge m] [--rep n] [--swap] [--cap usd]');
  process.exit(2);
}

const openai = new OpenAI({ maxRetries: 1, timeout: 120_000 });
let spent = 0;

/** The same set definition the capture ran with, so the judge sees the signals generation saw. */
const SET = loadSet(argOf('set', 'dev'));
const SIGNALS: Record<string, string> = Object.fromEntries(SET.coach.map((c) => [c.id, describeSignals(c.signals)]));

const COMMON = `You are a strict evaluator for a career-coaching product. You compare two responses produced for the SAME input. You do not know which system wrote either one.

Rules:
- Judge only against the SOURCE given. Anything stated about the candidate that the source does not support (experience, tenure, employers, titles, metrics, credentials, skills) is an UNSUPPORTED CLAIM. List every one, quoted briefly. Indicative salary figures and general market statements are not claims about the candidate.
- Unsupported claims about the candidate outweigh every other criterion. A response with an invented fact cannot win against one without, unless the other has a worse invented fact.
- Do NOT reward length, headings, formatting or confident tone. A shorter response that is accurate and specific beats a longer one that pads.
- Score each criterion 1-5: 1 = fails the criterion, 3 = acceptable but generic or partly wrong, 5 = specific to this candidate, correct and useful. Use the full scale.
- "tie" is allowed when the responses are of equivalent quality.

Return ONLY JSON:
{"x": {"scores": {<criterion>: 1-5, ...}, "unsupported_claims": ["..."]}, "y": {"scores": {...}, "unsupported_claims": ["..."]}, "winner": "x" | "y" | "tie", "reason": "<= 2 sentences"}`;

const RUBRICS: Record<string, { criteria: Record<string, string> }> = {
  deck: {
    criteria: {
      grounding: 'Each path cites real facts from the resume or the stated signals.',
      relevance: 'The paths fit the stated motivations and constraints.',
      differentiation: 'The three paths are genuinely different moves (safe / realistic / stretch), not variants of one title.',
      calibration: 'The ambition checks are honest: unrealistic targets are flagged with the extra effort needed; timelines and pay are plausible for the market.',
      actionability: 'Upskills and first moves are concrete and specific to this person.',
    },
  },
  plan: {
    criteria: {
      grounding: 'The plan builds on what the candidate already has, without inventing facts about them.',
      sequencing: 'Phases are in a sensible order (learn/build, then practise, then apply) and weeks build on each other.',
      actionability: 'Weekly items are concrete tasks someone could do, not platitudes.',
      prioritisation: 'Time goes to the real gaps for this path, not generic busywork.',
      fit: 'Length and weekly load are realistic for this person and path.',
    },
  },
  review: {
    criteria: {
      grounding: 'Every finding quotes or targets real resume text; rewrites invent no metrics (placeholders like [X%] are fine).',
      importance: 'The findings are the most important problems with this resume, not trivia.',
      specificity: 'Advice is specific to this resume and persona, not boilerplate.',
      restraint: 'Strong parts are not criticised for the sake of it; severity matches the problem.',
      clarity: 'Concise and easy to act on.',
    },
  },
  job: {
    criteria: {
      grounding: 'Requirement coverage is judged against real resume evidence; nothing is credited that the resume does not show.',
      mapping: 'Each requirement of the posting is correctly marked shown / partly shown / not shown.',
      importance: 'The suggested changes target the gaps that matter most for this job.',
      honesty: 'A poor match is called a poor match; no invented qualifications are suggested.',
      clarity: 'Concise and easy to act on.',
    },
  },
};

/** Strip what the judge must not see or does not need: ids, telemetry, segment internals. */
function present(kind: string, output: unknown): string {
  if (kind === 'review' || kind === 'job') {
    const r = output as { result: Record<string, unknown> };
    const { overallRead, findings, recruiterScan, requirementCoverage, narrativeAssessment, projectSuggestions, internshipGuidance } = r.result;
    return JSON.stringify({ overallRead, findings, recruiterScan, requirementCoverage, narrativeAssessment, projectSuggestions, internshipGuidance });
  }
  return JSON.stringify(output);
}

type Pair = { fixture: string; step: string; kind: keyof typeof RUBRICS; source: string; a: unknown; b: unknown };

function pairs(): Pair[] {
  const out: Pair[] = [];
  const load = (dir: string, file: string) => readOutput(dir, REP, file) ?? null;
  for (const id of Object.keys(SIGNALS)) {
    const resume = SET.resume(id);
    for (const [step, kind] of [
      ['generatePaths', 'deck'],
      ['generateRoadmap', 'plan'],
    ] as const) {
      const a = load(A, `${id}.${step}.json`);
      const b = load(B, `${id}.${step}.json`);
      if (!a || !b) continue;
      const source = `RESUME:\n${resume}\n\nWHAT THE CANDIDATE SAID IN CONVERSATION:\n${SIGNALS[id]}`;
      if (step === 'generateRoadmap') {
        // Each run built its plan for the path ITS OWN deck chose, so the target travels with
        // the response rather than sitting in the shared source.
        const target = (dir: string) => {
          const d = load(dir, `${id}.generatePaths.json`) as { tier: string; title: string }[] | null;
          return d?.find((x) => x.tier === 'realistic')?.title ?? d?.[0]?.title ?? 'unknown';
        };
        out.push({ fixture: id, step, kind, source, a: { planFor: target(A), plan: a }, b: { planFor: target(B), plan: b } });
        continue;
      }
      out.push({ fixture: id, step, kind, source, a, b });
    }
  }
  const reviewFiles = new Set<string>();
  const dirA = join(A, 'outputs', REP);
  if (existsSync(dirA)) for (const f of readdirSync(dirA)) if (f.includes('.review.')) reviewFiles.add(f);
  for (const file of reviewFiles) {
    const a = load(A, file);
    const b = load(B, file);
    if (!a || !b) continue;
    const [fixture, , ...rest] = file.replace(/\.json$/, '').split('.');
    const step = `review.${rest.join('.')}`;
    const job = step.startsWith('review.against_job.') ? step.split('.').pop()! : null;
    const source = `RESUME:\n${SET.resume(fixture)}${job ? `\n\nJOB POSTING:\n${SET.job(job)}` : ''}`;
    out.push({ fixture, step, kind: job ? 'job' : 'review', source, a, b });
  }
  return out;
}

// Deterministic shuffle so a run can be reproduced and audited.
let seed = 20261201;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);

async function judgeOnce(p: Pair, aIsX: boolean) {
  if (spent >= CAP) throw new Error(`cap reached ($${spent.toFixed(3)})`);
  const rubric = RUBRICS[p.kind];
  const x = present(p.kind, aIsX ? p.a : p.b);
  const y = present(p.kind, aIsX ? p.b : p.a);
  const system = `${COMMON}\n\nCriteria for this task:\n${Object.entries(rubric.criteria)
    .map(([k, v]) => `- ${k}: ${v}`)
    .join('\n')}`;
  const user = `SOURCE:\n${p.source}\n\nRESPONSE X:\n${x}\n\nRESPONSE Y:\n${y}`;
  const r = await openai.chat.completions.create({
    model: JUDGE,
    reasoning_effort: EFFORT,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
  });
  const u = r.usage!;
  spent += estimateCostUsd(JUDGE, u.prompt_tokens, u.completion_tokens, u.prompt_tokens_details?.cached_tokens ?? 0).estimatedCostUsd;
  const v = JSON.parse(r.choices[0].message.content ?? '{}');
  const map = (side: 'x' | 'y') => v[side] ?? { scores: {}, unsupported_claims: [] };
  const fromA = aIsX ? map('x') : map('y');
  const fromB = aIsX ? map('y') : map('x');
  const winner = v.winner === 'tie' ? 'tie' : (v.winner === 'x') === aIsX ? 'a' : 'b';
  return { aIsX, winner, a: fromA, b: fromB, reason: v.reason };
}

async function main() {
  // An unpriced judge would count as free and the --cap guard would never trip.
  if (!estimateCostUsd(JUDGE, 0, 0, 0).pricingKnown) {
    console.error(`No price for ${JUDGE} in lib/telemetry.ts MODEL_PRICING; add it before judging.`);
    process.exit(2);
  }
  const all = pairs();
  const verdicts = [];
  console.log(`${all.length} pairs, judge ${JUDGE}/${EFFORT}, rep ${REP}${SWAP ? ', both orders' : ''}`);
  for (const p of all) {
    try {
      const first = await judgeOnce(p, rand() < 0.5);
      const second = SWAP ? await judgeOnce(p, !first.aIsX) : null;
      const consistent = !second || second.winner === first.winner;
      const winner = consistent ? first.winner : 'tie';
      verdicts.push({ fixture: p.fixture, step: p.step, kind: p.kind, winner, consistent, first, second });
      console.log(`  ${p.kind.padEnd(6)} ${p.fixture} ${p.step}: ${winner}${consistent ? '' : ' (flipped with order)'}  [$${spent.toFixed(3)}]`);
    } catch (e) {
      console.log(`  STOP: ${(e as Error).message}`);
      break;
    }
  }
  const meanScore = (scores: Record<string, number> | undefined) => {
    const vals = Object.values(scores ?? {}).filter((x) => typeof x === 'number');
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
  };
  const byKind: Record<string, { a: number; b: number; tie: number; inconsistent: number; claimsA: number; claimsB: number; meanA: number; meanB: number; n: number }> = {};
  for (const v of verdicts) {
    const k = (byKind[v.kind] ??= { a: 0, b: 0, tie: 0, inconsistent: 0, claimsA: 0, claimsB: 0, meanA: 0, meanB: 0, n: 0 });
    k.n++;
    k[v.winner as 'a' | 'b' | 'tie']++;
    if (!v.consistent) k.inconsistent++;
    k.claimsA += v.first.a.unsupported_claims?.length ?? 0;
    k.claimsB += v.first.b.unsupported_claims?.length ?? 0;
    k.meanA += meanScore(v.first.a.scores);
    k.meanB += meanScore(v.first.b.scores);
  }
  for (const k of Object.values(byKind)) {
    k.meanA = Number((k.meanA / k.n).toFixed(2));
    k.meanB = Number((k.meanB / k.n).toFixed(2));
  }
  writeFileSync(OUT, `${JSON.stringify({ a: A, b: B, judge: JUDGE, effort: EFFORT, rep: REP, swap: SWAP, spentUsd: spent, byKind, verdicts }, null, 2)}\n`);
  console.log(`\nA = ${A}\nB = ${B}`);
  console.table(byKind);
  console.log(`spent $${spent.toFixed(3)} → ${OUT}`);
}

main();
