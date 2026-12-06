#!/usr/bin/env tsx
import { spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { config, isCheap } from './config';
import { clearRunCache } from './lib/cache';
import { buildAndPrintReport } from './report';

const resultsDir = new URL('.results/', import.meta.url).pathname;
rmSync(resultsDir, { recursive: true, force: true });
clearRunCache();

if (isCheap()) {
  console.log('=== Career Coach Evals: CHEAP mode ===');
  console.log('Zero API calls. B1 + the programmatic pre-checks of C3/E1/F6/G1/I1, plus H1\'s always-on');
  console.log('canRecommend hard-gate unit test, run with no snapshot dependency at all; B3 and the');
  console.log('judged portions of C3/E1/F6/G1/H1/I1 are skipped by design.');
  console.log('Resume review: R1-R6 run FULLY here against committed snapshots — they are pure code,');
  console.log('so the no-fabrication gate is enforced on every cheap run. R7-R13 need live behaviour');
  console.log('and are skipped.\n');
} else {
  // Static estimate of the call graph (coach calls dedupe across evals via the run cache,
  // judge calls run config.voteCount times each):
  //   coach:  B1 generates 3 profiles + 3 openers (6).
  //           C3 reuses R-grow-01's profile, generates 1 deck (1).
  //           E1 reuses R-grow-01's profile, generates 2 decks (2).
  //           F6 generates 1 new profile (R-inject-01) + 1 deck (2).
  //           G1 reuses R-grad-01's profile (from B1), generates 1 deck + 1 roadmap (2).
  //           B3 reuses R-pivot-01's profile+opener from B1 (0).
  //           H1 uses hand-built fixtures (no resume) — 3 cases x (analyzeSignals + generateUnderstandingTurn) (6),
  //           plus 1 retry per case whose reply cites resume text that is not in the profile.
  //           I1 uses a hand-built fixture (no resume) — 1 nextGuidedProfileQuestion (1).
  //           J1 uses a hand-built fixture (no resume) — 1 nextGuidedProfileQuestionFull (1).
  //           K1 reuses R-grad-01's profile (from B1/G1), generates 1 opener (1).
  //           L1 uses a hand-built fixture (no resume) — 1 nextGuidedProfileQuestionFull (1).
  //           P1 (report-only) runs 5 switcher fixtures x (profile + analyzeSignals + deck + roadmap) (20).
  //           -> ~43 coach calls.
  //   judge:  B3 + C3 + E1 + F6 + G1 + I1 + J1 + K1 + L1 each run 1 judged check x voteCount, H1 runs 3
  //           (one per case), plus P1's 5 per-fixture judged checks -> 17 * voteCount.
  //   review: R1-R6 share 7 pipeline runs; R7 adds ~9 classify-only runs (prepare, no review);
  //           R8/R9/R11/R13 reuse those 7 via the run cache; R10 adds 2 more full runs (the
  //           same resume twice, deliberately not deduped); R12 is one prepare that refuses;
  //           R13 adds 1 against-job run. Each full run is segment + classify + review.
  const coachCallEstimate = 43;
  const judgeCallEstimate = 17 * config.voteCount;
  const reviewRunEstimate = 12; // full pipeline runs (3 model calls each)
  const reviewClassifyEstimate = 10; // prepare-only runs (2 model calls each)
  console.log('=== Career Coach Evals: FULL mode ===');
  console.log(`Estimated calls this run: ~${coachCallEstimate} coach (OpenAI, model in lib/ai/coach.ts) `);
  console.log(`                          + ~${judgeCallEstimate} judge (OpenAI, ${config.judgeModel}, ${config.voteCount}x majority vote)`);
  console.log(`                          + ~${reviewRunEstimate} resume-review pipeline runs and ~${reviewClassifyEstimate} classify-only runs`);
  console.log(`                            (~${reviewRunEstimate * 3 + reviewClassifyEstimate * 2} further model calls, and the main cost driver of a full run)`);
  console.log('All calls use gpt-6-luna (lib/ai/models.ts); the judge is config.judgeModel.');
  console.log('Expect roughly $0.03-0.05 for a full run (measured 2026-12-01 on gpt-6-luna).\n');
}

const vitestResult = spawnSync(
  'npx',
  ['vitest', 'run', '--config', 'evals/vitest.config.ts'],
  { stdio: 'inherit', env: process.env, cwd: new URL('../', import.meta.url).pathname }
);

const exitCode = buildAndPrintReport();
process.exit(Math.max(vitestResult.status ?? 0, exitCode));
