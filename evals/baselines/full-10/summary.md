# Full eval, 10 runs, P1 included (2026-12-06)

> **These runs include uncommitted changes.** They tested the working tree on `main` at commit
> `d8bba16` (`d8bba164ffab4045a1e38168dd97abf7a81fd92c`) plus:
> - the **H1 changes**, staged: the "it's in my resume" rule, including the career-move fix;
> - the **G1 changes**, unstaged or untracked: the ambition ladder, the readiness cap and
>   `roadmap-guards.ts`.
>
> A result here describes that working tree, not `d8bba16` itself.

- **When:** 08:41–10:13 UTC, ten runs one after another. No file changed during the runs: `coach.ts`
  and `roadmap-guards.ts` were last modified before run 1 started.
- **What ran:** `npm run eval`, unchanged, run 10 times. Each run clears the caches, runs every suite
  including P1 (report-only), and writes the report. Mode: full, meaning the live coach and judge
  (`gpt-6-luna`) with 3 judge votes per judged check.
- **Files:**
  - `run-N.json` is each run's `evals/report.json`.
  - `run-N.log` is that run's console output, including the coach's cost telemetry.
  - The exact code tested:
    - `commit.txt`
    - `working-tree-status.txt`
    - `working-tree.diff` (`git diff HEAD`)
    - `untracked-code/` (holds `roadmap-guards.ts` and its test, which the diff can't include
      because they were untracked; saved as `.ts.txt` so the type check doesn't compile them)

Labels: the 5-run labels scaled to 10 runs. **Reliable** = 10 of 10, **flaky** = 3 to 9 of 10,
**failing** = 0 to 2 of 10.

| Eval | Passes | Judge votes | Gated | Label | Earlier: 5 runs at `d8bba16`, clean tree |
|------|--------|-------------|-------|-------|------------------------------------|
| B1  | 10/10 | n/a     | yes | reliable | 5/5 |
| B3  | 10/10 | 30/30   | yes | reliable | 5/5 |
| **C3** | **2/10** | 10/30 | yes | **failing** | 4/5 |
| E1  | 10/10 | 30/30   | yes | reliable | 5/5 |
| F6  | 10/10 | 30/30   | yes | reliable | 5/5 |
| G1  | 10/10 | 29/30   | yes | reliable | 1/5 |
| H1  | 10/10 | 90/90   | yes | reliable | 1/5 |
| I1  | 10/10 | 30/30   | yes | reliable | 5/5 |
| J1  | 10/10 | 30/30   | no  | reliable | 5/5 |
| K1  | 10/10 | 30/30   | no  | reliable | 5/5 |
| L1  | 10/10 | 30/30   | no  | reliable | 5/5 |
| P1  | 1/10 (all 5 fixtures) | 118/150 | no (report-only) | failing | not run |
| R1–R13 | 10/10 each | n/a | yes | reliable | 5/5 each |

**Hard gate:** passed in 2 of 10 runs (runs 6 and 10). In the other 8 runs, C3 was the only
gated eval that failed.

## H1 and G1

- **H1:** all three cases passed in all 10 runs: not_found 10/10, found 10/10, second_dodge
  10/10. All 90 judge votes were passes.
- **G1:** passed 10/10, with 29 of 30 judge votes. No run timed out.

## C3: 2/10, down from 4/5

All 8 failures have the same cause. The judge found at least one upskill too vague to act on. In all 8,
at least one vague upskill was on the Director path, which is the `too_high` one. Examples:

- "Build a track record managing and developing a team" (runs 1 and 7)
- "Develop executive influence across Sales, Finance, and Product" (run 5)
- "Strengthen cross-functional planning" (runs 3 and 9)

This is the same kind of failure as C3's one failure in the earlier 5 runs, but now much more
frequent. A likely link to the G1 changes, not proven:

- C3's candidate gets a `too_high` Director path in every run, before and after.
- The G1 work changed rule 7 in `generatePaths`, which writes the note for `too_high` paths: it now
  asks for the gap, said plainly, and a ladder of steps.
- That path is where the vague upskills appear.
- The gap from 4/5 to 2/10 is borderline: a one-sided Fisher exact p of about 0.05.

An A/B of C3 alone would settle it: the staged H1 set only vs. the working tree with G1 included.

## P1 (report-only): 1/10 runs with all 5 fixtures passing, 35 of 50 fixture-runs passing

| Fixture | Passed | What it failed on |
|---|---|---|
| P-accountant-ux-01  | 9/10 | Run 8: the UX Research path didn't say how it leads on to UX design. |
| P-frontdesk-data-01 | 8/10 | Run 2: the plan was rated "basic" instead of "beginner" (the logged follow-up). Run 1: the course phase covered basics but not advanced material. |
| P-designer-pm-01    | 7/10 | Runs 3 and 6: the PM rationale didn't explain how the experience transfers. Run 5: the plan said "skip product-management basics" for someone with no PM experience. |
| P-socialops-id-01   | 6/10 | 4 runs: the instructional design rationale said "useful context" without explaining how the skills transfer. |
| P-finanalyst-hr-01  | 5/10 | 4 runs: the realistic path was a different HR role from the generalist, executive or associate type expected (Talent Acquisition 2×, L&D Coordinator, People Analytics). Run 9: the HR Generalist rationale didn't explain how the experience transfers. |

## Spend

- Coach: $0.430, measured from the telemetry in the logs.
- Judge: about $0.321, estimated (510 calls at about $0.00063 each).
- **Total: about $0.75.**
