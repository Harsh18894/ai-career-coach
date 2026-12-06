# G1: 1ef5dfa vs main, 10 runs each (2026-12-06)

- **Question:** did fix 1 (the "beginner" wording, ef59587 then 428b68b) make G1 worse?
- **Setup:** G1 alone (`vitest run evals/suites/g1-roadmap-calibration.eval.ts`), caches cleared
  before every run, the two versions alternating run by run.
  - **1ef5dfa:** exported with `git archive` into the scratchpad. No checkout or branch.
  - **main:** the working tree at `d8bba16` plus the uncommitted H1 changes, which don't touch
    G1's code path.
- **Decision rule, fixed before the runs:** 1ef5dfa passing at least 4 more runs than main means
  fix 1 is a likely cause.

| Version | Runs passed | Judge votes | Roadmap level |
|---|---|---|---|
| 1ef5dfa | 4/10 | 15/30 (50%) | `good` in 10/10 |
| main | 2/10 | 6/30 (20%) | `good` in 10/10 |

**Verdict under the rule: not caused by fix 1** (a gap of 2 runs, below the bar of 4).

## Failures by reason

| Reason, in plain words | 1ef5dfa | main |
|---|---|---|
| The plan calls a new graduate's skills "good" (often "strong overlap") and treats polish and interview practice as the main gap, which understates how far they are from ready | 6 | 8 |
| The ambition note gives a long timeline and the steps, but doesn't say plainly that it will take more-than-average effort | 0 | 1 |
| Structure (week numbering, totalWeeks) | 0 | 0 |

The ambition-note failure appeared only on main: once here, and once in the 5 reliability runs
(`reliability/run-5.json`). The roadmap-level failure appears on both versions. The level was
`good` in all 20 runs, so fix 1 doesn't change the level for this graduate. The difference is in
how the judge reads the summary.

Spend: coach $0.0397 measured (1ef5dfa $0.0183, main $0.0214), plus judge about $0.0378 estimated
(60 calls at about $0.00063). Total about $0.078.

Files: `1ef5dfa-N.json` / `main-N.json` (each run's G1 result, with the paths and roadmap), and
`*.log` (console output, including cost telemetry).
