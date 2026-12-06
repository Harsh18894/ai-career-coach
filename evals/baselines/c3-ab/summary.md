# C3: H1 only vs H1 + G1, 5 runs each (2026-12-06)

> **These runs include uncommitted changes.** Base commit: `d8bba16` on `main`.
> - **H1 only:** the staged H1 set, including the career-move fix, exported with
>   `git checkout-index`. It has no G1 code.
> - **H1 + G1:** the main working tree as it is: staged H1 plus the unstaged and untracked G1
>   changes.
>
> Both use the same C3 suite and the same eval harness.

- **Question:** do the G1 changes cause C3's drop, from 4/5 on the clean `d8bba16` to 2/10 in the
  full 10-run eval?
- **Setup:** C3 alone (`vitest run evals/suites/c3-path-traceability.eval.ts`), live coach and
  judge, caches cleared before every run, the two versions alternating run by run.
- **Rule, fixed before the runs:**
  - H1 + G1 passing 3 or more fewer runs means G1 is the cause.
  - A gap of 0 or 1 means C3's drop is separate from G1.
  - A gap of exactly 2 means 5 more runs each, then the same test on 10 runs (3 or more fewer).

| Version | Runs passed | Judge votes |
|---|---|---|
| H1 only | 5/5 | 13/15 |
| H1 + G1 | 4/5 | 10/15 |

**Gap: 1. Verdict under the rule: C3's drop is separate from G1.** Stopped after 5 runs each.

The one failure (H1 + G1, run 5) is the same kind as in the full runs: the Director path had a vague
upskill, "Gain sustained experience managing and developing a team".

**Observation, not part of the rule:** run alone, C3 passed 9 of 10 runs across both versions. In
the full 10-run eval, on the same H1 + G1 code, it passed 2 of 10. So the drop appears when C3 runs
as part of the full eval, not when it runs alone. Something about the full run may matter,
for example:
- the order of the suites;
- state shared across suites, such as the run cache;
- API load.

These runs don't show which.

Spend: coach $0.0123 measured, plus judge about $0.019 estimated (30 calls at about $0.00063).
Total about $0.031.

Files: `h1-N.json` / `h1g1-N.json` (each run's C3 result) and `*.log` (console output, with
cost telemetry).
