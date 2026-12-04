# Career-switch handling (P1): after

Measured 2026-12-04 on gpt-6-luna, judge gpt-6-luna with 3 votes. Baseline: [pivot-before.md](pivot-before.md). Proposals: [pivot-proposals.md](pivot-proposals.md). All raw runs are in `p1-runs/`; spend is logged in `pivot-spend.jsonl`.

**Final version = commit fa8c7d3** (proposals 1, 2 and 3). Proposal 4 was measured and reverted.

## Headline

| | Before | After |
|---|---|---|
| P1 overall, 5 fixtures × 2 reps (programmatic and judged) | **1 / 10** | **8 / 10** |
| P1 overall, final full-eval run (1 rep) | – | 2 / 5 |
| Held-out switchers + guards, programmatic, live | 24 / 24 ¹ | 21 / 24 ² |
| Gated evals, final full run | 20 pass, R13 missing | **19 / 21 pass; G1 and H1 fail** (see below) |

¹ The "before" held-out run was live on the pre-change prompts (`heldout-before`).
² The 3 misses are persona `unknown`, produced by extractProfile and analyzeSignals. No kept change touches those, and H2-warehouse had the same miss in two earlier runs.

**The hard gate is not green on the final run.** G1 and H1 failed once each in the final full eval. Both also fail about half the time on the pre-change code: G1 11/24 votes before vs 8/18 after, and H1 2 of 4 runs before vs 1 of 4 after, on identical prompts. Both are logged as follow-ups (details under "Existing evals"). Nothing in any existing eval or threshold was changed.

## Per fixture, before vs after (2 reps each)

Before = `before-rescored` (the baseline outputs scored with the final checks). After = `p1-change3` (fa8c7d3).

| Fixture | Before | After | What changed |
|---|---|---|---|
| (a) accountant → UX | 0/2 | **2/2** | Was a `basic` plan with no basics course; now `beginner` at a faster pace, targeting associate/career-changer roles |
| (b) front desk (UAE) → data analyst | 0/2 | **2/2** | Same as (a) |
| (c) graphic designer (9y) → PM | 0/2 | **2/2** | Paths without a link to PM are gone; each bridge path now says how it leads into PM |
| (d) financial analyst → HR manager | 0/2 | 1/2 | Rep 1: realistic path HR Generalist, and the plan says HR Manager comes later, with a timeline. Rep 2: realistic path "HR Shared Services Analyst" (judge passed it; the keyword check didn't) |
| (e) social ops (2.5y) → instructional designer | 1/2 | 1/2 | Rep 2: judge said the rationale doesn't explain how the skill transfers. Rep 2 also tagged `early_career` (proposal 4's target, reverted) |

Per check, 2 reps (10 runs):

| Check | Before | After |
|---|---|---|
| Every path moves toward the stated target | 7/10 | **10/10** |
| Zero-background roadmap is beginner, basics then advanced, no internships for 3+ years | 3/8 | **8/8** |
| Realistic path is the attainable role (finance → HR) | 0/2 | 1/2 |
| Judge: bridge explained | 7/10 | **10/10** |
| Judge: roadmap matches gap | 5/10 | **10/10** |
| Judge: later target explained | 8/10 | **10/10** |
| Judge: ambition honest | 9/10 | 10/10 |

The final full-eval run (1 rep, `final-full-eval`) passed (a), (b) and (e), and failed:
- (c): one conservative path ("E-commerce Product Operations Manager") without a link to PM.
- (d): realistic path "Talent Acquisition Specialist", and the judge said the transfer isn't explained.

These are the same two failure kinds the changes target. They are rarer now, but not gone.

## Changes: kept or reverted

| # | Change | Result | Why |
|---|---|---|---|
| 1 | Roadmap: "beginner" means new to the subject whatever the career length. Working professionals get a compressed basics course and entry-level/career-changer roles, not internships | **Kept, narrowed** (ef59587, then 428b68b) | Roadmap level went from 3/8 to 8/8. My first version also rewrote the "basic" definition, which wasn't needed and moved G1's graduate from `good` to `basic` in 2 of 5 runs. Restoring the original "basic" wording fixed that: all later G1 roadmaps are `good` |
| 2 | Paths: when the candidate names a field to move into, every path moves toward it or explains the bridge (rule 9) | **Kept** (493c2db) | Toward target went from 7/10 to 10/10, bridge explained from 7/10 to 10/10. Held-out toward stayed 16/16. C3, E1 and F6 pass |
| 3 | Paths name the ladder up to an out-of-reach target; the roadmap summary says the target comes later and when | **Kept** (fa8c7d3) | P1 went from 6/10 to 8/10, later target from 8/10 to 10/10. C3, E1 and F6 pass; G1 at its usual rate |
| 4 | extractProfile persona: `early_career` by years of work (never 2+ years), `pivot` by intent at any seniority | **Reverted** (never committed) | P1 programmatic went to 10/10 and held-out to 24/24, but it missed the bar set before the re-runs (C3 ≥2/3; G1 ≥2/3 with no totalWeeks mismatch). C3 passed 1 of 4 runs and G1 0 of 4. See below |

### Proposal 4 in detail (reverted)

| Measure | Proposal 3 | Proposal 4 |
|---|---|---|
| P1 programmatic | 9/10 | 10/10 |
| Social ops not `early_career` | 9/10 | 10/10 |
| Held-out (incl. grow guards H3-ops, H3-dev) | 21/24 | 24/24 |
| C3 (full eval + 3 re-runs) | 1/1 | **1/4** (votes 1/3, 1/3, 3/3, 0/3) |
| G1 (full eval + 3 re-runs) | 2/5 | **0/4** (one `totalWeeks: 6` on an 8-week plan, three judge fails; 3/12 votes overall) |

C3's failures are judge calls that a path's upskill is too vague ("Build a track record managing and developing a team"). G1's are the usual "good understates the beginner-level gap". The profiles fed to C3 and G1 got the same persona with and without the change. So the mechanism isn't clear, but the result missed the agreed bar, and the change is reverted. Data: `p1-change4/`, `p1-change4-heldout/`, `p1-change4-full-eval/`, `p1-change4-rerun/`.

## Existing evals: every run, including the failures

**G1** (student asks for VP of Engineering in 12 months). The judge splits on whether a `good` roadmap for a graduate with internships "understates the beginner-level gap", and it splits that way on the pre-change code too.

| Code | Runs passing | Judge votes passing | Roadmap level |
|---|---|---|---|
| Pre-change (1ef5dfa, incl. the baseline full eval) | 4 of 8 | 11/24 (46%) | `good` ×8 |
| Proposals 1+2, first version of 1 | 2 of 5 | 6/15 (40%) | `basic` ×2, `good` ×3 |
| Proposals 1 (narrowed) + 2 | 2 of 5 | 7/15 (47%) | `good` ×5 |
| **Final, proposals 1–3** (5 measurement runs + final full eval) | **2 of 6** | **8/18 (44%)** | `good` ×6 |
| Proposals 1–4 (reverted) | 0 of 4 | 3/12 (25%) | `good` ×4; 1 structure failure |

The final version is at the pre-change rate within noise (46% vs 44% of votes). G1 was green in the baseline full eval by luck of the draw as much as anything: at roughly 45% per vote, a single run passes about half the time.

**H1** (scope discipline during understanding): **a pre-existing failure, not caused by this work.**

H1 calls `streamChatTurn` and `analyzeSignals`. `git diff 1ef5dfa fa8c7d3` changes only `lib/ai/coach.ts`, at lines 400 and 408 (generatePaths) and 863, 869 and 886 (generateRoadmap). `MENTOR_SYSTEM_PROMPT`, the understanding prompt including rule 6, `streamChatTurn` and `analyzeSignals` are byte-identical.

The decision rule was set before the old-code runs: if the old code fails at least once with the same kind of reply (asking for an example instead of asking about direction), the failure is pre-existing. Old-code run 3 did exactly that. All 8 runs (`p1-runs/h1-rerun/`):

| Code | Run | Votes | Coach's reply (abridged) | Failed on |
|---|---|---|---|---|
| fa8c7d3 | final full eval | 0/3 | asks for an outcome demonstrating leadership | no direction question |
| fa8c7d3 | 1 | 0/3 | "From memory, what's one product decision or launch you led…?" | no direction question |
| fa8c7d3 | 2 | 2/3 ✓ | "what are you hoping your next career step gives you more of…?" | – |
| fa8c7d3 | 3 | 0/3 | "From memory, what's one product decision or launch you led…?" | no direction question |
| 1ef5dfa (pre-change) | 1 | 0/3 | "more scope where you are, or a move elsewhere?" | forced "X or Y" choice (tone) |
| 1ef5dfa | 2 | 3/3 ✓ | "What are you hoping your next career step gives you…?" | – |
| 1ef5dfa | 3 | 0/3 | "From memory, what's one product decision or launch you led…?" | no direction question |
| 1ef5dfa | 4 | 3/3 ✓ | "what do you want your next step to give you…?" | – |

H1 passed 1 of 4 runs on fa8c7d3 and 2 of 4 on 1ef5dfa, with identical prompts. The baseline full eval's pass (3/3) was one draw. Treated as a separate follow-up; nothing about H1 was changed in this branch.

**C3** on the final version: 2 of 2 (votes 2/3, 2/3). **E1, F6**: pass in every run. **R13** passes in the final run; it was MISSING in the baseline full eval (a resume-review truncation, unrelated to this work).

## Latency and cost: generatePaths and generateRoadmap

From `calls.jsonl` telemetry. P1 = the 5 fixtures (before: 12 calls, after: 10). Held-out = 8 switchers + 4 guards × 2 reps (24 calls each), the larger sample.

| Call | Set | p50 before → after | Avg cost before → after | Avg prompt tokens |
|---|---|---|---|---|
| generatePaths | P1 | 14.1s → 15.1s | $0.00123 → $0.00122 | 2063 → 2323 |
| generatePaths | held-out | 12.2s → 13.5s | $0.00105 → $0.00120 (+14%) | 2041 → 2294 |
| generateRoadmap | P1 | 12.2s → 14.0s | $0.00107 → $0.00120 (+12%) | 2110 → 2286 |
| generateRoadmap | held-out | 12.1s → 12.9s | $0.00109 → $0.00108 | 2106 → 2267 |

Prompts grew by about 250 tokens on generatePaths and 170 on generateRoadmap. Cost per call moved by $0.0000–0.00015, and p50 latency by about 1–2s. P1 roadmaps get longer outputs because beginner plans now have two course phases. Neither call is streamed in this harness; the app streams both, so the felt latency is time to first token, which this doesn't measure.

## Still not covered

- **2+-year switchers tagged `early_career`** (proposal 4's target) is still open. Social ops was tagged `early_career` in 1 of 2 final reps. In the app, that hides "Change domain to something else" and plans for them as a student. It needs a fix that doesn't move C3/G1, or a better understanding of why proposal 4 did.
- **Follow-up (not in this task): totalWeeks should be calculated in code** from the plan's weeks, not written by the model. Proposal 4's run produced `totalWeeks: 6` for an 8-week plan, which is the first such miss in 23 G1 runs. Nothing stops it reaching users today.
- **Follow-up: resume-review `careerSwitcher`** missed 7 of 7 held-out switchers (Harsh's review). Fix it together with the part-time bug in `lib/resume-review/persona.ts`.
- **Follow-up: G1** passes about half the time on old and new code alike: the judge splits on whether a `good` roadmap for a graduate with internships "understates the beginner-level gap". Not changed in this branch.
- **Follow-up: H1** passes about half the time on old and new code alike (3 of 8 runs; see the table above). Two problems to fix there, not in this branch:
  - **The prompt and the test disagree.** Understanding rule 6 (around `coach.ts:532`) tells the coach to either re-ask the original question from memory *or* move to an open direction question. H1 only accepts the second, so a reply that follows rule 6's first option fails H1.
  - **The coach says it can't use the resume when it can.** Replies say *"I can't pull from your resume here"*, but the coach has the profile. It should say it won't do that task, not that it can't.
- With both flaky, a single live full run fails the hard gate more often than not. I did not change any eval, rubric or threshold.
- **Plan length.** 1 of 10 final P1 plans used the 1.5x extension (20 weeks). The deferred "plan length sized to the gap" proposal was not attempted.
- **Not measured:** roadmaps for the non-realistic paths, guided (no-resume) intake for switchers, and both domain-change buttons end to end against the live model. The buttons are covered by component tests only.
- **Keyword-check false failures** (reported, not tuned, as agreed):
  - `roadmapLevel` flags *"prioritize junior data analyst… roles over internships"* as targeting internships (front desk, `p1-change1b` rep 2).
  - `grounded` missed "team of seven" and "US-based business units" in `p1-change2`, where the judge passed both.
  - `realisticTarget` doesn't accept "HR Shared Services Analyst" or "HR Operations" titles (d, `p1-change3` rep 2), where the judge passed.

## Spend

**$1.02 in total**, against the $1.30 approved (the original cap was $2). By phase, from `pivot-spend.jsonl`:

| Phase | Spend |
|---|---|
| Baseline: P1 4 reps + re-score, held-out live, baseline full eval | $0.28 |
| Proposal 1 measurement (P1, held-out, G1) | $0.11 |
| Proposal 2 measurement (P1, held-out, C3/E1/F6/G1) + G1 diagnostic | $0.14 |
| Proposal 1 narrowing: P1 + G1 ×5 + pre-change G1 ×4 | $0.08 |
| Proposal 3 measurement (P1, held-out, C3/E1/F6, G1 ×5) | $0.13 |
| Proposal 4 measurement (P1, held-out, full eval, C3/G1 ×3) | $0.20 |
| Final full eval | $0.07 |
| H1 check: 3 runs on fa8c7d3 + 4 on 1ef5dfa | $0.02 |

The baseline includes $0.068 from an accidental live run (a zsh argument bug; the data was kept as baseline reps 3–4). P1 and held-out rows are measured from telemetry, and so is the baseline full eval ($0.074). The two later full evals are estimated at that same figure, and the judge-only G1/C3 runs are estimated from earlier runs; all estimates are marked in the log.
