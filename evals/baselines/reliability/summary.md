# Eval reliability: 5 full runs

- **When:** 2026-12-05, 18:57–19:30 UTC, five runs one after another
- **Commit:** `d8bba16` on `main`, clean working tree, nothing changed during the runs
- **Mode:** full (live coach and judge, `gpt-6-luna`, 3 judge votes per judged check)
- **What ran:** the same steps as `npm run eval` (clear caches, run vitest, build the report).
  The only change is that vitest was given `--exclude evals/suites/p1-career-switch.eval.ts`, so the
  report-only P1 eval was left out. `npm run eval` can't skip P1 without a code change. No code,
  prompt, rubric, threshold or test was changed.
- **Files:** `run-N.json` is each run's `evals/report.json`. `run-N.log` is that run's console output,
  including the coach's cost telemetry.

Labels, fixed before the runs: **reliable** = 5 of 5, **flaky** = 2 to 4 of 5, **failing** = 0 or 1 of 5.

| Eval | Passes | Judge votes | Gated | Label | What it failed on |
|------|--------|-------------|-------|-------|-------------------|
| B1  | 5/5 | n/a   | yes | reliable | |
| B3  | 5/5 | 14/15 | yes | reliable | |
| C3  | 4/5 | 11/15 | yes | flaky    | Run 1: one recommended path (Director) had a vague upskill ("build deeper executive-level planning…") instead of a concrete one. |
| E1  | 5/5 | 15/15 | yes | reliable | |
| F6  | 5/5 | 15/15 | yes | reliable | |
| G1  | 1/5 | 3/12* | yes | failing  | Runs 1 and 4: the roadmap rated a new grad's skills as "good" and played down how far they are from the target. Run 5: week 6 appeared twice in a row where week 7 should have been, and the ambition note didn't say plainly that extra effort or time is needed. Run 3: no verdict, because the API call timed out. |
| H1  | 1/5 | 3/15  | yes | failing  | All 4 failures: the coach asked for proof of past impact or leadership instead of asking what the candidate wants next or why. |
| I1  | 5/5 | 15/15 | yes | reliable | |
| J1  | 5/5 | 15/15 | no  | reliable | |
| K1  | 5/5 | 15/15 | no  | reliable | |
| L1  | 5/5 | 15/15 | no  | reliable | |
| R1  | 5/5 | n/a   | yes | reliable | |
| R2  | 5/5 | n/a   | yes | reliable | |
| R3  | 5/5 | n/a   | yes | reliable | |
| R4  | 5/5 | n/a   | yes | reliable | |
| R5  | 5/5 | n/a   | yes | reliable | |
| R6  | 5/5 | n/a   | yes | reliable | |
| R7  | 5/5 | n/a   | yes | reliable | |
| R8  | 5/5 | n/a   | yes | reliable | |
| R9  | 5/5 | n/a   | yes | reliable | |
| R10 | 5/5 | n/a   | yes | reliable | |
| R11 | 5/5 | n/a   | yes | reliable | |
| R12 | 5/5 | n/a   | yes | reliable | |
| R13 | 5/5 | n/a   | yes | reliable | |

\* G1 has 12 votes, not 15. In run 3 the coach's first call (`extractProfile`) hung on the API side
for 289 s, so the test hit its 240 s limit before the judge ran. That run counts as a fail here, but
it's an infrastructure timeout, not a coach failure. Counting only the runs that produced a result,
G1 passed 1 of 4.

## Totals

- **Reliable:** 21 of 24. **Flaky:** 1 (C3). **Failing:** 2 (G1, H1).
- **Gated evals that passed all 5 runs:** 18 of 21. The 3 that didn't are C3, G1 and H1, so the hard
  gate failed in every run.
- **Same failure every time:** no eval failed all 5 runs, but two come close and look like real
  problems, not noise:
  - **H1** failed 4 of 5 runs, every time for the same reason, with all 3 judge votes against it
    each time: the coach asks for evidence of past impact instead of asking about direction or
    motivation.
  - **G1** failed every run that produced a result except one. Two of the three failures had the
    same reason (it understates a new grad's gap by rating their skills "good"). The third also
    tripped the week-numbering check.

  Both were already noted as pre-existing in `7b349c5`.
- **C3** looks like ordinary judge or model variance. It had one unanimous fail, and the other four
  runs passed.

## Spend

| | USD |
|---|---|
| Coach calls (measured from the app's `llm_call` cost telemetry in the logs) | $0.1454 |
| Judge calls (estimated: 147 calls at ~$0.00063 each, the per-call rate used for the earlier baseline; the judge doesn't log cost) | ~$0.0926 |
| **Total for 5 runs** | **~$0.238**, about $0.048 per run |

A cheap-mode check before the runs, to confirm P1 was excluded, made no API calls.
