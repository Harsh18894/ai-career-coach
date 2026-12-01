/**
 * Summarises a capture run (legacy now, candidates later) the same way every time, so
 * comparisons use identical arithmetic.
 *
 *   npx tsx evals/migration/summarize.ts evals/migration/legacy/<runId>
 *
 * Writes <runDir>/summary.json and prints a table. Zero API calls.
 *
 * Percentiles use nearest-rank on the observed values. With n of 2-10 per call site, P95 is
 * effectively the maximum: reported, but labelled with its n so it is not over-read.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { LlmCallRecord } from '../../lib/telemetry';
import { readJsonl } from './shared';

/** One telemetry line from a capture run, tagged with where in the run it happened. */
type Call = LlmCallRecord & { fixture: string; step: string; rep: number };
type Step = { fixture: string; step: string; rep: number; wallMs: number; ok: boolean; error?: string };

const runDir = process.argv[2];
if (!runDir) {
  console.error('usage: summarize.ts <runDir>');
  process.exit(2);
}
const calls = readJsonl<Call>(join(runDir, 'calls.jsonl'));
const steps = readJsonl<Step>(join(runDir, 'steps.jsonl'));

/** Appends to a Map of arrays without copying the array each time. */
function groupBy<T>(items: T[], keyOf: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}
const where = (x: { fixture: string; step: string; rep: number }) => `${x.fixture}|${x.step}|${x.rep}`;
const callsByStep = groupBy(calls, where);
const stepsByKey = new Map(steps.map((s) => [where(s), s]));

const pct = (values: number[], p: number) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
};
const median = (v: number[]) => pct(v, 50);
const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
const round = (n: number | null, d = 0) => (n === null ? null : Number(n.toFixed(d)));

// Per model call site (a ':repair' is reported under its own label so repairs are visible).
const byCall = groupBy(calls, (c) => c.call);
const callSites = [...byCall.entries()].map(([call, cs]) => {
  const ok = cs.filter((c) => c.ok);
  return {
    call,
    model: [...new Set(cs.map((c) => c.model))].join(','),
    effort: [...new Set(cs.map((c) => c.reasoningEffort ?? 'default'))].join(','),
    n: cs.length,
    failures: cs.length - ok.length,
    errorCodes: [...new Set(cs.filter((c) => !c.ok).map((c) => c.errorCode))],
    truncations: cs.filter((c) => c.finishReason === 'length').length,
    p50Ms: median(ok.map((c) => c.durationMs)),
    p95Ms: pct(ok.map((c) => c.durationMs), 95),
    p50TtftMs: median(ok.filter((c) => c.ttftMs !== undefined).map((c) => c.ttftMs!)),
    p50PromptTokens: median(ok.map((c) => c.promptTokens)),
    p50ReasoningTokens: median(ok.map((c) => c.reasoningTokens)),
    p50OutputTokens: median(ok.map((c) => c.outputTokens)),
    maxCompletionTokens: Math.max(0, ...ok.map((c) => c.completionTokens)),
    cachedTokenShare: round(sum(ok.map((c) => c.cachedTokens)) / Math.max(1, sum(ok.map((c) => c.promptTokens))), 3),
    meanCostUsd: round(sum(cs.map((c) => c.estimatedCostUsd)) / cs.length, 6),
    totalCostUsd: round(sum(cs.map((c) => c.estimatedCostUsd)), 6),
  };
});

// Per step as the caller sees it: wall time includes retries/repairs and local validation.
const byStep = groupBy(steps, (s) => (s.step.startsWith('review.against_job') ? 'review.against_job' : s.step));
const stepRows = [...byStep.entries()].map(([step, ss]) => {
  const ok = ss.filter((s) => s.ok);
  // Model time inside each step, to separate local work from waiting on the model.
  const localMs = ok.map((s) => {
    return s.wallMs - sum((callsByStep.get(where(s)) ?? []).map((c) => c.durationMs));
  });
  return {
    step,
    n: ss.length,
    failures: ss.length - ok.length,
    p50WallMs: median(ok.map((s) => s.wallMs)),
    p95WallMs: pct(ok.map((s) => s.wallMs), 95),
    p50LocalMs: median(localMs),
  };
});

// Journeys, composed from steps of the same fixture + rep.
const wall = (fixture: string, step: string, rep: number) => stepsByKey.get(where({ fixture, step, rep }));
const journeys: Record<string, number[]> = { 'resume → paths': [], 'resume → paths → plan': [], 'review (prepare + independent)': [] };
const failedJourneys: Record<string, number> = { 'resume → paths': 0, 'resume → paths → plan': 0, 'review (prepare + independent)': 0 };
for (const s of steps.filter((x) => x.step === 'extractProfile')) {
  const paths = wall(s.fixture, 'generatePaths', s.rep);
  const plan = wall(s.fixture, 'generateRoadmap', s.rep);
  if (s.ok && paths?.ok) journeys['resume → paths'].push(s.wallMs + paths.wallMs);
  else failedJourneys['resume → paths']++;
  if (s.ok && paths?.ok && plan?.ok) journeys['resume → paths → plan'].push(s.wallMs + paths.wallMs + plan.wallMs);
  else failedJourneys['resume → paths → plan']++;
}
for (const s of steps.filter((x) => x.step === 'prepareReview')) {
  const r = wall(s.fixture, 'review.independent', s.rep);
  if (!r) continue; // refused (not a resume): no review step, by design
  if (s.ok && r.ok) journeys['review (prepare + independent)'].push(s.wallMs + r.wallMs);
  else failedJourneys['review (prepare + independent)']++;
}
const journeyRows = Object.entries(journeys).map(([name, v]) => ({
  journey: name,
  n: v.length,
  failures: failedJourneys[name],
  p50Ms: median(v),
  p95Ms: pct(v, 95),
}));

// Cost per successful workflow: total spend on that workflow (failed attempts included) divided
// by the number that succeeded.
const costOf = (pred: (c: Call) => boolean) => sum(calls.filter(pred).map((c) => c.estimatedCostUsd));
const coachFixtures = new Set(steps.filter((s) => s.step === 'extractProfile').map((s) => s.fixture));
const costRows = {
  coachJourneyUsd: round(
    costOf((c) => coachFixtures.has(c.fixture)) / Math.max(1, journeys['resume → paths → plan'].length),
    6
  ),
  reviewIndependentUsd: round(
    costOf((c) => !coachFixtures.has(c.fixture) && (c.step === 'prepareReview' || c.step === 'review.independent')) /
      Math.max(1, journeys['review (prepare + independent)'].length),
    6
  ),
  reviewAgainstJobUsd: round(
    costOf((c) => c.step.startsWith('review.against_job')) /
      Math.max(1, steps.filter((s) => s.step.startsWith('review.against_job') && s.ok).length),
    6
  ),
  totalUsd: round(sum(calls.map((c) => c.estimatedCostUsd)), 4),
};

const summary = { runDir, calls: calls.length, steps: steps.length, callSites, steps_: stepRows, journeys: journeyRows, costPerSuccess: costRows };
writeFileSync(join(runDir, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`);

const s = (ms: number | null) => (ms === null ? '—' : `${(ms / 1000).toFixed(1)}s`);
console.log('\nCall site | model/effort | n | fail | P50 | P95 | reasoning p50 | output p50 | max completion | $/call');
for (const r of callSites)
  console.log(
    `${r.call} | ${r.model}/${r.effort} | ${r.n} | ${r.failures}${r.errorCodes.length ? ` ${r.errorCodes.join(',')}` : ''} | ${s(r.p50Ms)} | ${s(r.p95Ms)} | ${r.p50ReasoningTokens} | ${r.p50OutputTokens} | ${r.maxCompletionTokens} | ${r.meanCostUsd}`
  );
console.log('\nStep | n | fail | P50 wall | P95 wall | P50 local (non-model)');
for (const r of stepRows) console.log(`${r.step} | ${r.n} | ${r.failures} | ${s(r.p50WallMs)} | ${s(r.p95WallMs)} | ${s(r.p50LocalMs)}`);
console.log('\nJourney | n | fail | P50 | P95');
for (const r of journeyRows) console.log(`${r.journey} | ${r.n} | ${r.failures} | ${s(r.p50Ms)} | ${s(r.p95Ms)}`);
console.log('\nCost per success:', costRows);
