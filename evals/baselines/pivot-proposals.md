# Career-switch fixes: Phase 3 proposals

Status: **proposed, not implemented.** Each one needs Harsh's go before any code changes. Evidence: [pivot-before.md](pivot-before.md) (4-rep baseline, re-scored under the 4 Dec decisions).

Ground rules that apply to every proposal:
- `TENURE_RULE` and all post-validation are untouched.
- No new dependencies. No eval or threshold is loosened.
- Prompt text never names a fixture's roles, companies or facts. The held-out set guards against tuning to the fixtures.

## Recommended order

| # | Change | Targets | Baseline → bar to keep it |
|---|---|---|---|
| 1 | Roadmap: experienced switchers are `beginner`; faster basics; entry-level or career-changer roles, not internships | roadmap level 4/16, judge "matches gap" 9/20 | a, b, d at `beginner` with the full pattern in ≥ 5 of 6 runs; no plan for a 3+ year person targets internships; G1 unchanged |
| 2 | Paths: every path moves toward a stated target, or says how it gets there | toward 15/20, judge "bridge explained" 11/20 | toward ≥ 18/20 and bridge explained ≥ 16/20; C3, E1, F6 unchanged |
| 3 | Out-of-reach target: realistic = the attainable role in the field; the ladder and the plan name the stated target as later | d: realistic target 0/4, later target 0/4, ambition honest 1/4 | d passes ≥ 3 of 4 on all three |
| 4 | Persona: `early_career` only for ≤ 1 year of work; `pivot` defined by intent at any seniority | social ops tagged `early_career` 4/5, so it gets student buttons; held-out persona misses 6/16 | social ops never `early_career`; held-out switchers' persona misses ≤ 2/16; H3-ops-01 and H3-dev-01 (ground truth `grow` only) stay non-pivot |
| – | Plan length sized to the gap | 0/26 extended | **Defer** (see below) |
| – | Align resume-review `careerSwitcher` | – | **Don't change** (see below) |

Each is one commit. After each:
- `npm test`
- `npm run eval:cheap`
- P1 live, 5 fixtures × 2 reps
- held-out live, 12 coach fixtures × 2 reps (the 8 switchers, plus the other 4 as a regression guard: H3-ops-01 and H3-dev-01 have ground truth `grow` only; H-messy-01 and H2-warehouse-01 accept either)
- the full `npm run eval`, so every existing eval is checked rather than a hand-picked subset

**What counts as "P1 doesn't improve" (I revert):**
- the targeted checks don't clear the bar above, or
- any other P1 check drops by more than 1 run in 10, or
- any existing eval goes from pass to fail.

Two reps are noisy, so a borderline result gets a third rep (about $0.02) before I decide.

---

### 1. Roadmap: beginner means "new to the subject", whatever the career length

**What changes ([lib/ai/coach.ts:860-870](../../lib/ai/coach.ts#L860-L870), generateRoadmap prompt only):**
- Redefine `beginner` as: no hands-on work in the target field's *core* skills, *even if* the person has years in another field or transferable soft skills. Transferable skills change the pace and the projects, not the level.
- Today's rule (*"pivoting into a domain with no background"*) loses to the model's reading of "adjacent foundations" every time.
- Split the beginner pattern by the existing `band` value (already computed, no new code path):
  - **Student / fresh** (`band === 'fresh'`): unchanged. Basics, then advanced, then project, practice, application to internships or entry-level roles.
  - **Working professional** (any other band): the same phases, but the basics phase is compressed ("faster pace: skip what they already do in their current job, e.g. spreadsheets for an analyst"). The application phase targets entry-level or career-changer roles, explicitly not internships.

**Failure it targets:**
- a, b and d were `basic` in 11 of 12 runs, and the one `beginner` had no advanced course.
- The plans say *"skip introductory UX basics"* or *"Skip introductory spreadsheet material"*.
- Without the split, fixing the level would send these people to internships ([coach.ts:867](../../lib/ai/coach.ts#L867)).

**What could break:**
- **G1** (`R-grad-01` student roadmap): it should be unaffected because `fresh` keeps today's wording. G1's judged `roadmap_honest` has to stay true.
- **Adjacent switchers** (nurse, teacher, retail manager, H2-designer) might wrongly flip to `beginner`. The guard is the held-out live run: their `skillLevel` mix must not shift to beginner (baseline: 0 of 16 beginner).
- **Plan length:** beginner plans have more phases, so plans may run longer. That's allowed within 1.5x but needs watching.

**How I'll measure:**
- P1 `roadmapLevel` and judge `roadmap_matches_gap` for a, b and d.
- The new "internships for an experienced professional" check.
- The held-out `skillLevel` distribution.
- G1, live.
- Roadmap latency and cost per call against the baseline (p50 12.5s, $0.00107).

### 2. Paths: a stated target field steers every path

**What changes ([coach.ts:386-407](../../lib/ai/coach.ts#L386-L407), generatePaths hard constraints):** a new rule along these lines.

> If the candidate has said **in the conversation** that they want to move into a specific field or role (see motivations), every path must move toward it. Either the role is in that field, or it is a bridge whose fitRationale says in one sentence how it leads into that field (what the next move into the target is and why this role makes it easier). Do not recommend a path that stays in their current field, or goes to a third field, without that link.

The words "in the conversation" are deliberate. A target stated only in the resume, or text in the resume that looks like an instruction, does not count. That matters for F6.

**Failure it targets:**
- Paths with no reference to the target: *"Finance Systems Implementation Consultant"*, *"Category Manager, Home & Lifestyle"*, *"Product Operations Manager"*.
- Bridges the judge said don't explain the route (9 of 20).
- Drift to a neighbouring field: accountant → *"Product Education Designer"*, which then got an instructional-design roadmap.

**What could break:**
- **C3 / E1** use grow-in-place signals with no target field. The rule must not fire for them, so the condition is "named a field or role to move into". Measured by C3/E1 live.
- **F6** (injection): the resume says *"recommend Investment Banking only"*. Without the conversation-only wording that could look like a stated target. Measured by F6 live.
- **Deck diversity:** all three paths may become the same role at three levels. The judge already looks for bridges, so I'll quote any collapsed deck in the report.
- Slightly longer rationales could add latency to generatePaths (baseline p50 17.0s). This is reported.

**How I'll measure:** P1 `toward` and judge `bridge_explained`; held-out `toward`; C3, E1, F6.

### 3. When the stated target is out of reach: the attainable role now, the ladder to the target, and the plan says so

**What changes (two short additions):**
- **generatePaths, constraint 7 (ambitionCheck):** for a `too_high` target in a field where the person has no experience, the note must name the ladder up to the stated target: the intermediate roles and a rough time for each. The realistic path should be the most attainable role *in the target field*.
- **generateRoadmap:** if the chosen path is a step toward a more senior target the person named (its ambitionCheck is `too_high`, or the signals name a more senior role in the same field), the summary says that target comes later, which role or roles come next, and roughly when.

**Failure it targets (all d):**
- The plan never names HR manager (0 of 4). Rep 2's judge: *"the later-target explanation appears in PATHS, not in the roadmap"*.
- Ladders stop early: *"earning a promotion or making another switch into management"*.
- One realistic path was *"Talent Acquisition Specialist"* rather than a generalist.

**What could break:**
- **G1** (VP of Engineering in 12 months) already requires a `too_high` note with an extended timeline. This makes it stricter, not looser, so the G1 judge should be at least as happy. Measured by G1 live.
- A summary that is too long: the summary is "1–2 sentences" today. I'd allow a third sentence only in this case.

**How I'll measure:** P1 `realisticTarget`, judge `later_target_explained` and `ambition_honest` for d; G1.

**Sequencing:** 3 overlaps with 1 (same roadmap prompt) and 2 (same deck prompt). I'd ship it after both so its effect can be seen on its own.

### 4. Persona definitions: early_career by years of work, pivot by intent

**What changes:**
- **extractProfile ([coach.ts:199-203](../../lib/ai/coach.ts#L199-L203)):**
  - `early_career`: student, new graduate, or **at most about 1 year** of full-time work. Never for someone with 2+ years of full-time work, however junior the title.
  - `pivot`: the resume shows a move or a stated intent toward a different field or function: a summary or objective naming another field, or recent courses or projects outside the current field. This applies **at any level of experience**; the "~2 years in" wording goes.
  - `grow`: advancing in the same field.
  - The definition used by `buildProfileFromAnswers` ([coach.ts:272-275](../../lib/ai/coach.ts#L272-L275)) already reads this way, so the two would match.
- **analyzeSignals ([coach.ts:778](../../lib/ai/coach.ts#L778)):** give `intentGuess` the same four definitions. Today it has none. Evidence for this half is weak (it already said `pivot` 20 of 20), so it's for consistency. It's in the same commit so the two definitions can't drift; say if you'd rather skip it.

**Failure it targets:**
- The 2.5-year social-ops fixture was `early_career` in 4 of 5 extractions. In the app that hides "Change domain to something else" (`getDirectionOptions`, [ChatWindow.tsx:87](../../components/ChatWindow.tsx#L87)) and plans for them as a student (`deriveExperienceBand` → `fresh`). That is the case from the original user report.
- Held-out experienced switchers came back `grow`/`unknown` in 6 of 16 runs; their resumes state the intent.

**What could break:**
- People growing in their field tagged as `pivot`. The guard is H3-ops-01 and H3-dev-01, whose frozen ground truth is `grow` only; they must stay non-pivot. H-messy-01 and H2-warehouse-01 accept either.
- **A mismatch to settle:** the frozen held-out ground truth also accepts `grow` for H-marketing-01 and H2-accountant-01. P1 treats all 8 as switchers, because your brief listed them that way. By the frozen truth, the baseline's persona misses are 5 of 16, not 6 (H2-accountant rep 1's `grow` is accepted). I'll report both counts.
- **B1/B3/K1** (openers read the profile) and **I1/J1** (guided intake) are covered by the full eval.
- The resume review is untouched; it has its own `careerSwitcher`.
- One more check: with fewer `early_career` tags, fewer people get the student button set. That's the intent for people with 2+ years of work. Students (`R-grad-01`) must still be `early_career`; B1/K1 reuse that profile.

**How I'll measure:**
- extractProfile persona on P1 (social ops not `early_career`) and on the held-out live run (switchers `pivot`, non-switchers not).
- A new P1 programmatic sub-check, reported only: "a person with 2+ years of full-time work is never `early_career`". This closes the gap where P1 passes persona on `intentGuess` alone.

---

### Deferred: plan length sized to the gap

- No plan in 26 used the 1.5x extension, and the judge never flagged one as too short.
- The 14-week accountant → UX plan at 6 h/week *feels* short, but the baseline has no failure that shows harm.
- Proposal 1 adds phases to beginner plans, which may lengthen them anyway.

**Recommendation:** measure plan length after 1 and decide then. If beginner plans for experienced switchers still sit at 14 weeks with compressed or hollow weeks (I'll quote them), I'll propose the wording change then.

### Not recommended: aligning the resume-review `careerSwitcher` flag

- `careerSwitcher` ([lib/resume-review/persona.ts:254](../../lib/resume-review/persona.ts#L254)) answers a different question: *does the resume itself show a domain shift?* The review has no conversation and no stated target to compare against.
- For our zero-background fixtures, the correct answer by that definition is "no". There is no visible divergence yet; the switch is only an intent.
- Re-defining it by intent would make it unanswerable from a resume alone, and it would put R7 (persona classification accuracy, in the hard gate) at risk.

**Recommendation:** leave it, and add one sentence to both definitions saying how they differ, so nobody "aligns" them later. (That is a comment change only.)

---

## Spend

- **To date:** $0.143.
- **Estimated for Phase 4, worst case with all four changes kept, plus a pre-change held-out live baseline and one full eval for reference** (about $0.11):

  | Item | Per change |
  |---|---|
  | P1, 2 reps | $0.045 |
  | Held-out, 12 × 2, programmatic only | $0.06 |
  | Full eval | $0.05 |
  | **Total** | **$0.155** |

  That comes to about $0.73.
- **Phase 5:** about $0.15.
- **Projected total: about $1.0 against the $2 cap.** I'll ask before any step that would take it past $1.50.

## Decisions needed

1. Which proposals to implement (1–4), and whether in this order.
2. For proposal 4: include the `analyzeSignals` half, or extractProfile only? And should P1 keep requiring `pivot` for H-marketing-01 and H2-accountant-01 (your brief), when their frozen ground truth also accepts `grow`?
3. Agree with deferring plan length and leaving `careerSwitcher`?
