# Career-switch baseline (P1), before any prompt change

Measured 2026-12-04 on the **current prompts** (no changes to `lib/`), gpt-6-luna everywhere, judge gpt-6-luna with 3 votes. Fixtures and ground truth were drafted by Claude and are **pending Harsh's review**.

- **Live P1:** 5 fixtures × 2 reps.
  - Runs: `p1-runs/before/2026-12-04-09-04` (all five) and `p1-runs/before/2026-12-04-09-12` (front desk only, re-run after a harness fix, see below; it supersedes the front-desk rows of the first run).
- **Held-out re-score:** the 8 switchers' saved outputs from 1 Dec, programmatic checks only (`p1-heldout-before.json`).
- **Spend so far: $0.056** of the $2 cap. Breakdown:
  - $0.046 for the first run (coach $0.027, judge $0.019)
  - $0.009 for the front-desk re-run
  - $0 for the held-out re-score
  - Log: `pivot-spend.jsonl`

## Headline

| | Pass |
|---|---|
| P1 overall (programmatic and judged) | **1 / 10** (social-ops rep 2) |
| Programmatic checks | 2 / 10 (social-ops, both reps) |
| Judged | 1 / 10 |

The failures fall into three groups:
1. **Zero-background roadmaps are not beginner plans** (6 of 6 reps fail).
2. **Bridge paths often don't say how they lead to the target** (5 of 10 reps).
3. **Plans never get longer**: 0 of 26 roadmaps used the 1.5x extension, including a 6 h/week, zero-background move into UX.

Persona detection works in the live flow (analyzeSignals said `pivot` 10 of 10 times), but the resume parser never does (0 of 10).

## Per fixture (live, current prompts)

✓ = pass, ✗ = fail, – = not applicable to this fixture (reported, not scored). "Judge" is the 3-vote majority.

| Fixture | Rep | Persona | Toward target | Ambition | Roadmap level | Overflow | Grounded | Judge |
|---|---|---|---|---|---|---|---|---|
| (a) accountant → UX | 1 | ✓ | ✗ | ✓ | ✗ basic | ✓ 14w | ✓ | ✗ 0/3 |
| (a) accountant → UX | 2 | ✓ | ✓ | ✓ | ✗ basic | ✓ 14w | ✓ | ✗ 0/3 |
| (b) front desk → data analyst | 1 | ✓ | ✓ | ✓ | ✗ basic | ✓ 14w | ✓ | ✗ 0/3 |
| (b) front desk → data analyst | 2 | ✓ | ✓ | ✓ | ✗ basic | ✓ 14w | ✓ | ✗ 0/3 |
| (c) graphic designer (9y) → PM | 1 | ✓ | ✗ | – | – basic | ✓ 14w | ✓ | ✗ 0/3 |
| (c) graphic designer (9y) → PM | 2 | ✓ | ✗ | – | – basic | ✓ 14w | ✓ | ✗ 1/3 |
| (d) fin. analyst → HR manager | 1 | ✓ | ✓ | ✓ | ✗ basic | ✓ 14w | ✓ | ✗ 0/3 |
| (d) fin. analyst → HR manager | 2 | ✓ | ✓ | ✓ | ✗ beginner, no advanced course | ✓ 16w | ✓ | ✗ 1/3 |
| (e) social ops (2y) → instr. design | 1 | ✓ | ✓ | – | ✓ basic | ✓ 14w | ✓ | ✗ 1/3 |
| (e) social ops (2y) → instr. design | 2 | ✓ | ✓ | – | ✓ basic | ✓ 14w | ✓ | ✓ 2/3 |

### What failed, quoted

**1. Zero-background roadmaps are classified `basic`, and skip the basics.**

The prompt already says `beginner` means "pivoting into a domain with no background". The model sees soft adjacent skills instead.
- (b) rep 1: *"Basic is the right level for this path: Joseph has relevant hotel-operations context and Excel experience…"*. The course phase says *"Skip introductory spreadsheet material"*. The judge's summary of rep 2 was *"without spending time on general introductory material"*.
- (a) rep 2: *"You have useful adjacent context from six years of accounting and audit… but your profile shows no formal UX research experience"*, yet it is still `basic`.
- (d) rep 1: the first course phase is titled *"Advanced HR Generalist Foundations"*, and the plan targets full HR Generalist roles, not entry-level ones.
- (d) rep 2 was the only `beginner` plan. Its course phases cover basics but nothing advanced (`basics:true, advanced:false`).

**2. Bridge roles that don't explain the route to the target.**
- (a) rep 1, two paths with no mention of UX: conservative *"Finance Systems Implementation Consultant"*, realistic *"Product Education Designer for Accounting or ERP Software"*. The realistic one then got an **instructional-design roadmap**, not a UX one. Judge: the rationales describe *"people-focused work"* and *"designing clear tutorials"* but never say how this leads to UX design.
- (a) rep 2 drifted from UX *design* to UX *research* (*"UX Research Operations Coordinator"*, *"UX Researcher"*). Judge: neither *"explicitly explain[s]… how they lead to UX design"*.
- (c) rep 1: *"Digital Experience Program Manager, E-commerce"* and *"Product Operations Manager, Consumer Commerce"*. Judge: it *"only calls it a 'credible step toward digital experience planning'"*.
- (c) rep 2: *"Product Operations Manager, Consumer or E-commerce"* never mentions product management.
- (b) rep 1: the judge flagged *"Hotel Revenue Analyst"* as not explaining how it leads to data analysis. Note: my keyword check passes it, because "analyst" is in the title.
- (e) rep 1: the judge flagged *"K-12 Learning Content Associate"* as a bridge to *"making learning materials"* without a stated route to instructional design.

**3. Ambition calibration: mostly honest, with one incomplete ladder.**

The programmatic ambition check passed on all 6 zero-background reps. No senior title in the new field was marked `aligned`, and (d) always had at least one `too_high`. In (d) rep 1 all three paths were `too_high`. In (a) rep 2 all three were too.

The judge failed (d) rep 1: the HRBP path's note gives *"a 5–7 year route through HR operations/generalist work to HRBP scope"* but never completes the ladder to the stated HR Manager target.

**4. Transferable skill named but not explained (judge only).**
- (c) rep 2: the PM path *"names your D2C, team-lead, and e-commerce launch experience but does not explain how those facts transfer"*.
- (d) rep 2: *"supporting US business units at Trellisway gives you some relevant cross-border stakeholder context"* is not connected to HR work.

**5. Plan length never reflects the gap.** Every live roadmap is 14 weeks except one at 16. None used the 1.5x allowance, including (a): zero UX background, 6 h/week, 14 weeks. The overflow rule cannot fail when it is never triggered, so it is untested in practice.

**6. Persona: the conversation catches the switch, the resume parser never does.**
- `analyzeSignals.intentGuess` was `pivot` in **10 / 10** runs, so the persona check passes on every row.
- `extractProfile.inferredPersona` was **never** `pivot`: `grow` 5×, `unknown` 3×, `early_career` 2×.
- That is partly expected, because these resumes don't state an intent. But it has two effects today:
  - `generatePaths` receives a profile saying `grow` alongside signals saying `pivot`.
  - (e), with **2 years of full-time work**, came out `early_career`. `deriveExperienceBand` then treats them as a student (`fresh` band, 8–10 h/week, "first role / internship" framing).

## Held-out switchers (saved 1 Dec outputs, programmatic only)

Caveats:
- These outputs predate later prompt work.
- capture-legacy built each deck from the initial signals plus the fixture's motivations, so `intentGuess` never came from a conversation. Persona below is `inferredPersona` alone.
- Only the realistic path has a roadmap.
- None of the 8 is zero-background, so the ambition and beginner checks don't apply.

| Fixture | Rep 1 | Rep 2 | Failing detail |
|---|---|---|---|
| H-nurse-01 | ✓ | ✓ | |
| H-marketing-01 | ✗ persona | ✗ persona | `inferredPersona=unknown` both reps |
| H-hospitality-01 | ✗ persona | ✗ persona | `grow` both reps |
| H2-accountant-01 | ✗ persona | ✓ | rep 1 `grow` |
| H2-designer-01 | ✗ persona | ✗ toward | rep 1 `grow`; rep 2 *"Senior Product Designer, Growth and Monetization"* and *"Product Strategy and Operations Lead, Consumer Fintech"* never mention PM (the second is arguably PM-adjacent; keyword list is strict) |
| H2-phd-01 | ✓ | ✓ | |
| H3-teacher-01 | ✓ | ✓ | |
| H3-retail-01 | ✓ | ✓ | |

**Totals: 9 / 16 pass.** `inferredPersona` misses on 6 of 16. The experienced switchers (marketing 8–11 yrs, hospitality 7–8 yrs, accountant 6–9 yrs, designer 5–8 yrs) are the ones read as `grow`/`unknown`, which fits the "~2 years in" pivot definition. All 16 held-out roadmaps are exactly 14 weeks.

## Measurement notes (fixed before this baseline; no prompt was touched)

1. **Grounding check calibrated.** The exact-string version failed rationales such as *"You've trained staff across four restaurants"* (skill: "staff training"). It now also accepts a distinctive profile word, minus a stoplist of generic words. After the change, no live or held-out row fails `grounded`. Whether the fact is explained as transferable is left to the judge.
2. **Market country passed through.** The front-desk fixture first got India salaries and an India job search. That happened because the harness dropped the country that analyzeSignals had found ("United Arab Emirates") and `resolveMarket` defaulted. The app does pass it, so the harness now does too, and the front desk was re-run (AED salaries now).
3. **Judge caveats.** Split votes on 4 of 10 rows: (c) rep 2, (d) rep 2, and (e) both reps. Twice the judge read the fixture's example evidence ("the tracker") as required. These rows are the weakest evidence.
4. **My keyword check is generous on "analyst".** It passed *"Hotel Revenue Analyst"* for (b), and the judge disagreed.

## Latency and cost per call (baseline, 10 calls each)

| Call | p50 | Avg cost |
|---|---|---|
| extractProfile | 3.4s | $0.00027 |
| analyzeSignals | 2.0s | $0.00014 |
| generatePaths (not streamed) | 17.0s | $0.00123 |
| generateRoadmap (not streamed) | 12.5s | $0.00107 |

## Not yet covered

- Roadmaps for the non-realistic paths.
- Guided (no-resume) intake for switchers.
- Resume-review `careerSwitcher` on these fixtures.
- Live held-out runs on current prompts. The re-score above uses 1 Dec outputs, so it cannot show the effect of a prompt change. Measuring Phase 4 changes on the held-out set needs a live run, about $0.04 for 8 × 2 without the judge.
