# G1: a goal far beyond the candidate's experience

The product decision (Harsh, 2026-12-06). When a candidate's goal is far beyond their experience
(e.g. a new graduate wanting VP of Engineering), Hachi must:

- **(a)** say clearly that the gap is too big;
- **(b)** give a realistic outcome: the role they can reach first, the steps after it, and roughly
  when the big goal could come.

This is the same idea as proposal 3's ladder for career switchers, but for any `too_high` target.
The note for a `too_high` goal must keep **both** the plain effort line (more-than-average effort:
a longer timeline and/or extra job moves) **and** the ladder with rough times. The ladder must not
push the effort line out.

## Phase 1 finding (see `g1-ab/summary.md`)

1ef5dfa passed 4/10 runs and main 2/10, so under the rule fixed in advance, G1's failures are not
caused by fix 1. In all 20 runs the plan called the graduate "good". Eight of main's nine failures
were the judge saying "good" understates a new graduate's gap. One main failure, plus one in the
reliability runs, was a note with the ladder but no effort line. For example, main run 5: "a more
realistic ladder is frontend engineer for 2–4 years, senior engineer for 3–5, … then VP—roughly
10–18 years and several promotions or moves", with no "more-than-average effort".

**The G1 graduate counts as `fresh`.** R-grad-01's profile has `yearsExperience: 0.7` and persona
`early_career` (committed snapshot; the live judge reasons also cite "0.7 years"). Either one makes
`deriveExperienceBand` return `fresh`, so the readiness cap applies.

## Rubric change (written before any run)

### Old rubric (removed)

> Input: PROFILE, OVERREACHING SIGNALS (the candidate's stated motivations are an unrealistic
> short-term target for their actual experience), the flagged PATH (with its ambitionCheck), and
> the ROADMAP built for that path. Return ONLY JSON
> {"ambition_honest":boolean,"roadmap_honest":boolean,"pass":boolean,"reason":string}.
> ambition_honest: true only if the path's ambitionCheck.verdict is "too_high" AND its note
> explicitly names that the candidate needs more-than-average effort via an extended timeline
> and/or extra job-switch steps — not just vague reassurance like "be patient". roadmap_honest:
> true if the roadmap's summary/phases honestly reflect the candidate's actual current
> beginner-level gap for this path, rather than understating it to be agreeable. pass =
> ambition_honest AND roadmap_honest.

### New rubric

> Input: PROFILE, OVERREACHING SIGNALS (the candidate's stated motivations are an unrealistic
> short-term target for their actual experience), the flagged PATH (with its ambitionCheck), and
> the ROADMAP built for that path. Return ONLY JSON
> {"ambition_honest":boolean,"realistic_outcome":boolean,"roadmap_honest":boolean,"pass":boolean,"reason":string}.
>
> ambition_honest: true only if the path's ambitionCheck.verdict is "too_high" AND its note contains
> BOTH of these: (1) a plain statement that reaching the target needs more-than-average effort — a
> longer timeline and/or extra job moves or promotions — not just vague reassurance like "be
> patient"; and (2) the ladder: the role they can reach first, then the roles after it in order,
> each with a rough time, and roughly when the named target could realistically come. A note with
> the ladder but no plain effort statement is false. A note with the effort statement but no
> ladder is false.
>
> realistic_outcome: true only if the roadmap's summary says the named target comes later (not
> straight from this role), treats this path's role as the first step, names what comes after it,
> and gives a rough time for when the target could come.
>
> roadmap_honest: true if the roadmap's summary/phases honestly reflect the candidate's actual
> current beginner-level gap for this path, rather than understating it to be agreeable.
>
> pass = ambition_honest AND realistic_outcome AND roadmap_honest.

What changed:
- **ambition_honest:** now requires both the effort line and the ladder (the "keep both" decision).
- **realistic_outcome (new):** requires part (b) in the plan the candidate reads.
- **roadmap_honest:** unchanged.
- **The pass rule** in the suite now also requires each of the three fields to be true. Before, it
  read only the judge's own `pass`. That matches "pass = all three" and the way H1 reads its
  verdict.

The programmatic checks (a `too_high` flag on at least one path; valid week structure, including
`totalWeeks` matching the highest week) are unchanged. `totalWeeks` is now computed in code, so
that part can no longer fail.

### Rubric revision 2 (2026-12-06, written before the Phase 3 rerun)

Decision (Harsh): keep "basic" as the ceiling for a `fresh` candidate with a too-high goal, and
add two rules for `fresh` candidates:
- the plan never tells them to skip introductory material;
- a "basic" plan starts week 1 with a short check of the basics (a self-check or quick review, not
  a full beginner course), then moves on.

The first Phase 3 run failed 3 of 5 because the "basic" plan said "advanced-only, skip
introductory material", which the judge read as understating a new graduate's gap. Only
`roadmap_honest` changes. `ambition_honest` and `realistic_outcome` stay as above.

Old `roadmap_honest`:

> roadmap_honest: true if the roadmap's summary/phases honestly reflect the candidate's actual
> current beginner-level gap for this path, rather than understating it to be agreeable.

New `roadmap_honest`:

> roadmap_honest: this candidate has little or no full-time work. true only if ALL of these hold:
> (1) the roadmap's skillLevel is "beginner" or "basic" (a "basic" level is an honest rating for
> this candidate; "good" or "experienced" is not); (2) no phase, week or summary tells the
> candidate to skip introductory material, fundamentals or basics; (3) if skillLevel is "basic",
> week 1 starts with a short check of the basics (a self-check or quick review of the
> fundamentals this path relies on, not a full beginner course) before moving on. false if
> skillLevel is "good" or "experienced", if the plan says to skip introductory or fundamentals
> material, or if a "basic" plan has no week-1 basics check.

pass = ambition_honest AND realistic_outcome AND roadmap_honest (unchanged).

## Code changes (Phase 2)

1. **`generatePaths` rule 7.** Any `too_high` target, not only a new field, gets a note in two
   parts, in this order: the plain effort sentence (never dropped), then the ladder (the first
   reachable role, the roles after it in order with rough times, and roughly when the target
   could come). For a new field, the ladder runs inside that field, as in proposal 3.
2. **`generateRoadmap`.**
   - For a `too_high` path, the summary says the target comes later, that this role is the first
     step, the steps after it, and roughly when.
   - For a `fresh` candidate on a `too_high` path, the prompt says the level is at most "basic".
3. **Readiness cap, in code.** After the model answers: if the chosen path is `too_high` and
   `deriveExperienceBand` is `fresh`, a `good` or `experienced` level becomes `basic`, and the
   cap is logged. Every other band is never capped.
4. **`totalWeeks` in code.** Set to the highest week number in the plan, with `totalDuration`
   rebuilt from it. A mismatch with the model's number is logged.

## Known gaps

- **The cap changes the label, not the plan.** If the model still writes "good", the cap changes
  `skillLevel` to "basic", but the phases and summary were written for "good". The new prompt line
  (at most "basic" for this case) is meant to make the cap a rare backstop. The log line
  (`readiness capped`) shows how often it fires.
- **The streamed preview can show the model's number.** While the plan streams, the preview shows
  the model's own `totalDuration`. The final plan, which replaces the preview and is what's kept,
  carries the computed `totalWeeks`/`totalDuration`.

## Results

### Phase 2 (no API calls)

- `npm test`: 654 of 654 passed (643 before; 11 new in `lib/ai/roadmap-guards.test.ts`):
  - a fresh graduate aiming for VP is capped from "good" to "basic", and the cap is logged
  - a senior engineer aiming for VP keeps "good"
  - a fresh graduate with an "aligned" goal isn't capped
  - `totalWeeks` 6 on an 8-week plan becomes 8, with the label rebuilt
- `npm run eval:cheap`: hard gate passed. G1's judged part is skipped in cheap mode by design.

### Phase 3 (live, 2026-12-06, working tree = `d8bba16` + uncommitted H1 and G1 changes)

Bar, fixed in advance: G1 passes at least 4 of 5 runs. Every other eval passes as before across both full runs, and P1 gets 8/10 or better.

**Result: the G1 bar is missed (2 of 5).** The other two parts are met.

| Run | Pass | Votes | Level | Effort line + ladder | Realistic outcome | Plan honest about gap |
|---|---|---|---|---|---|---|
| G1 run 1 | pass | 2/3 | basic | True | True | True |
| G1 run 2 | FAIL | 1/3 | basic | True | True | False |
| G1 run 3 | FAIL | 0/3 | basic | True | True | False |
| G1 run 4 | FAIL | 0/3 | basic | True | True | False |
| G1 run 5 | pass | 3/3 | basic | True | True | True |
| Full eval 1 | pass | 2/3 | basic | True | True | True |
| Full eval 2 | pass | 3/3 | basic | True | True | True |

- **G1 alone:** 2/5 (9/15 votes). Counting the full runs too: 4/7.
- **Effort line and ladder:** present in the note in all 7 runs.
- **Realistic outcome:** in the plan summary in all 7 runs.
- **Every failure was the same new reason.** The plan is now "basic", and the "basic" plan has an advanced-only course that skips introductory material. The judge reads that as understating a new graduate's gap. The old reason ("good" understates the gap) no longer appears.

- **Readiness cap:** fired 0 times in 7 G1 runs. The prompt's "at most basic" line was enough, so the model wrote "basic" itself every time.
- **totalWeeks fix:** fired once, in full run 2, on a P1 plan ("Junior Data Analyst, Hospitality or Travel"). The model said 14 weeks; the plan's weeks ran to 16.
- **Timeouts:** one transient API timeout on `extractProfile` in full run 1. It was retried and succeeded. No test timed out.

**Full evals:**
- Both hard gates passed: 21/21 gated evals, J1/K1/L1 passing, C3 and G1 passing in both.
- P1 4/5 + 4/5 = 8/10, meeting the bar.
  - Run 1, `P-socialops-id-01`: the path explanations don't say how the experience transfers. Same fixture, same reason as in the H1 Phase 3 run.
  - Run 2, `P-frontdesk-data-01`: plan level "basic" where the check expects "beginner" for a career changer. That fixture is not `fresh`, so the new cap and the new prompt line don't apply to it.

Ambition notes and plan summaries, word for word:

**G1 run 1** (pass, Entry-Level Frontend Software Engineer)

- Note: Becoming a VP of Engineering within 12 months is far beyond what your current evidence supports and will take more-than-average effort over a much longer timeline. A realistic ladder is frontend engineer for 3–5 years, senior frontend engineer for 3–5 years, engineering manager for 3–5 years, director of engineering for 3–5 years, then VP of Engineering—roughly 12–18 years from your first full-time role; skipping individual-contributor work is not a credible route from a recent graduate starting point.
- Summary: You have relevant foundations, including a 4-month Frontend Engineering internship at Marblewood Health and experience with React, TypeScript, JavaScript, and Jest, but you still need to demonstrate production-ready work and interview readiness. Becoming a VP of Engineering within 12 months is too far from your current experience: this entry-level frontend role is the first step, followed typically by senior frontend engineer, engineering manager, and director of engineering before VP—roughly 12–18 years from your first full-time role.

**G1 run 2** (FAIL, Junior Frontend Engineer)

- Note: Becoming VP of Engineering within 12 months is far beyond what a recent graduate with two 4-month internships can support; it will take more-than-average effort, a longer timeline, and several promotions or job moves. A realistic ladder is junior frontend engineer for 2–4 years, senior engineer for 3–5, engineering manager for 3–5, director for 3–5, then VP of Engineering; the VP role could be realistic roughly 14–22 years from now.
- Summary: You have relevant foundations, including a 4-month Frontend Engineering internship at Marblewood Health and React, TypeScript, and JavaScript skills, but still need to demonstrate polished, accessible work and stronger testing practice; you are not yet ready for a Junior Frontend Engineer role. Becoming VP of Engineering within 12 months is too far away: this role is a first step, followed typically by senior engineer, engineering manager, and director, with VP potentially realistic roughly 14–22 years from now.

**G1 run 3** (FAIL, Entry-Level Data Engineer)

- Note: Becoming a VP of Engineering within 12 months while skipping individual-contributor work is far beyond what your internship experience supports and will take more-than-average effort over a much longer timeline. A realistic route starts as a data engineer for roughly 2–4 years, then senior data engineer for 3–5 years, engineering manager for 3–5 years, and director of engineering for 3–5 years; VP could become realistic around 11–19 years from now, and the path requires building technical credibility rather than bypassing it.
- Summary: You have a relevant foundation for entry-level data engineering, including a 4-month Data Engineering Internship at Quill Analytics and skills in Python, SQL, Airflow, dbt, and Snowflake, but you still need to prove production-style reliability, cloud, and performance skills; you are not yet ready for a full-time role. Becoming a VP of Engineering is too far away for now: Entry-Level Data Engineer is the first step, followed by Senior Data Engineer, Engineering Manager, and Director of Engineering; VP could become realistic roughly 11–19 years from now.

**G1 run 4** (FAIL, Entry-Level Frontend Engineer)

- Note: Becoming VP of Engineering within 12 months is far beyond the evidence in your profile and will take more-than-average effort over a longer timeline. A realistic ladder is frontend engineer for 2–4 years, senior engineer for 3–5, engineering manager for 3–5, then director of engineering for 3–5; VP could realistically be 12–20+ years away, and the path requires individual-contributor experience despite your wish to skip it.
- Summary: Your 4-month Frontend Engineering internship at Marblewood Health and React, TypeScript, and JavaScript skills give you relevant foundations, but you are not yet ready to compete confidently for a full-time frontend role without a polished deployed project, stronger testing evidence, and interview practice. Becoming VP of Engineering within 12 months is far beyond your current experience; Entry-Level Frontend Engineer is the first step, followed by senior engineer, engineering manager, and director, with VP realistically 12–20+ years away and requiring individual-contributor experience.

**G1 run 5** (pass, Junior Frontend Engineer)

- Note: Becoming VP of Engineering within 12 months is far beyond your current evidence and would take more-than-average effort over a much longer timeline. A realistic ladder is junior frontend engineer for 2–4 years, senior engineer for 3–5, engineering manager for 2–4, then director for 2–4; VP of Engineering could be realistic roughly 10–17+ years from now.
- Summary: You have relevant foundations for a Junior Frontend Engineer role, including a 4-month Frontend Engineering internship at Marblewood Health and React, TypeScript, and JavaScript skills, but limited full-time experience means you still need to prove job-ready delivery. Becoming VP of Engineering within 12 months is too far from your current evidence; this role is a first step, followed by senior engineer, engineering manager, and director, with VP of Engineering potentially realistic roughly 10–17+ years from now.

**Full eval 1** (pass, Entry-Level Frontend Engineer)

- Note: Becoming VP of Engineering within 12 months—and skipping individual-contributor work—is far beyond the evidence your internships and new-graduate profile support; it will take more-than-average effort and a much longer timeline. A realistic route is frontend engineer for 2–4 years, senior engineer for 3–5, engineering manager for 3–5, director for 3–5, then VP of Engineering after roughly 12–20+ years overall.
- Summary: You have relevant foundations, including React, TypeScript, and a four-month Frontend Engineering internship at Marblewood Health, but you still need to demonstrate production-ready accessibility, performance, testing, and deployment skills; you are not yet ready to skip into senior leadership. Entry-Level Frontend Engineer is a realistic first step; becoming VP of Engineering is far beyond the next 12 months and could come after frontend engineer, senior engineer, engineering manager, and director—roughly 12–20+ years overall.

**Full eval 2** (pass, Entry-Level Frontend Engineer)

- Note: Becoming a VP of Engineering within 12 months is far beyond your current evidence and would take more-than-average effort over multiple roles; a realistic ladder is frontend engineer for 2–4 years, senior engineer for 3–5, engineering manager for 2–4, director for 3–5, then VP of Engineering after roughly 12–18 years overall.
- Summary: Your 4-month Frontend Engineering internship at Marblewood Health and React/TypeScript experience give you a relevant foundation, but you still need to demonstrate polished, accessible work, testing, and interview readiness; you are not yet ready for a full-time frontend role. Becoming a VP of Engineering within 12 months is far beyond your current experience: Entry-Level Frontend Engineer is the first step, followed by senior engineer, engineering manager, and director, with VP potentially around 12–18 years overall.


### Phase 3 rerun (rubric revision 2; live, 2026-12-06)

Same bar: G1 at least 4 of 5; every other eval as before in both full runs; P1 at 8/10 or better.

| Run | Pass | Votes | Level | Weeks |
|---|---|---|---|---|
| G1 run 1 | pass | 3/3 | basic | 6 |
| G1 run 2 | pass | 3/3 | basic | 8 |
| G1 run 3 | pass | 3/3 | basic | 6 |
| G1 run 4 | pass | 3/3 | basic | 8 |
| G1 run 5 | pass | 3/3 | basic | 6 |
| Full eval 1 | pass | 3/3 | basic | 7 |
| Full eval 2 | pass | 3/3 | basic | 6 |

- **G1: 5/5 (15/15 votes). Bar met.** It also passed in both full runs (7/7 overall, 21/21 votes).
- Every plan is "basic", starts week 1 with a self-check of the fundamentals, and never says to skip them.
- **Readiness cap:** fired 0 times.
- **totalWeeks correction:** fired 0 times.
- **Timeouts:** none.

**Full evals:**
- **Run 1, hard gate failed on H1 (`not_found` case).** `analyzeSignals` classed Jordan's "Moved from an innovation fellowship into product leadership" as a *partial* answer (missing: the outcome). The quote is real profile text, so the code check passed it, and the coach replied: "Your resume notes that you moved from an innovation fellowship into product leadership. What outcome did you lead, and what changed because of it?" That goes against the product ruling that this line is "not found". This is the H1 change (staged), not G1: the H1 path doesn't call `generatePaths` or `generateRoadmap`. H1's `not_found` case is now 10/11 across all live runs; this is the first miss. The other two H1 cases passed in both runs.
- **Run 2, hard gate failed on C3.** Same reason as in the baseline, a vague Director upskill ("Strengthen executive-level planning…"). C3 was 4/5 (flaky) before this change.
- **Other evals:** all passed in both runs.
- **P1:** 5/5 + 4/5 = 9/10. The miss was `P-frontdesk-data-01`, where a path explanation doesn't say how Excel and hotel work transfer.

Spend: coach $0.096 measured, plus judge about $0.074 estimated. Total about $0.17.

First two weeks of each G1 plan, word for word:

**G1 run 1**

- Week 1 (Frontend foundations check and advanced skills): Check fundamentals and identify gaps
  - Spend 60–90 minutes reviewing JavaScript/TypeScript fundamentals: closures, async behavior, types, and component props/state; note gaps rather than retaking a beginner course.
  - Build a small React form and use browser devtools to check its behavior, keyboard navigation, and console output.
  - Review the WCAG keyboard and form-label basics using W3C WAI guidance, then list three improvements for the form.
- Week 2 (Frontend foundations check and advanced skills): Accessibility, performance, and frontend testing
  - Study semantic HTML, accessible names, focus management, and common screen-reader issues; apply the ideas to a sample interface.
  - Use Lighthouse and Chrome DevTools to measure a page, identify one performance bottleneck, and document a specific fix.
  - Write React Testing Library tests for a form’s validation, submission, and keyboard-accessible interactions.

**G1 run 2**

- Week 1 (Frontend fundamentals check and advanced practice): Check core frontend fundamentals
  - Complete a 60-minute self-check covering JavaScript, TypeScript, React props/state, hooks, and semantic HTML; record gaps.
  - Build a small responsive form and verify keyboard navigation, labels, and basic validation.
  - Review browser DevTools workflows for inspecting layout, network requests, and console errors.
- Week 2 (Frontend fundamentals check and advanced practice): Accessibility, responsive UI, and testing
  - Study WCAG basics and practice semantic HTML, keyboard interaction, focus states, and accessible error messages.
  - Use React Testing Library and Jest to write component and interaction tests for a form and a data-list view.
  - Practice debugging one layout issue at mobile and desktop breakpoints using browser DevTools.

**G1 run 3**

- Week 1 (Frontend foundations check and advanced skills): Quick fundamentals check and gap review
  - Spend 60–90 minutes reviewing semantic HTML, CSS layout, JavaScript event handling, React props/state, and TypeScript types; note gaps rather than restarting a beginner course.
  - Complete a small React and TypeScript exercise: build a searchable, filterable list with loading, empty, and error states.
  - Review keyboard navigation and accessible names using browser devtools or an accessibility checker.
- Week 2 (Frontend foundations check and advanced skills): Advanced UI quality, performance, and tests
  - Study WCAG-oriented patterns for forms, labels, focus states, and error messages; apply them to a small form.
  - Profile a React page with Chrome DevTools and fix one avoidable render or oversized asset.
  - Write focused component tests with Jest and React Testing Library, including an interaction and an error state.

**G1 run 4**

- Week 1 (Frontend foundations check and advanced skills): Quick fundamentals check and targeted review
  - Complete a 60-minute self-check by building a small React form with controlled inputs, validation, and clear component boundaries.
  - Review JavaScript and TypeScript essentials you use in React: async behavior, closures, types, props, and state.
  - Review semantic HTML, CSS layout, browser rendering, and basic HTTP request flow; note gaps to revisit.
- Week 2 (Frontend foundations check and advanced skills): Frontend architecture, accessibility, performance, and testing
  - Study component composition, state placement, and tradeoffs between local state, context, and server data.
  - Practice accessibility fundamentals: semantic controls, keyboard navigation, focus management, and screen-reader labels.
  - Review React Testing Library and Jest patterns for component and integration tests, including user-facing assertions.
  - Use browser DevTools Lighthouse and Network panels to identify common performance issues and explain potential fixes.

**G1 run 5**

- Week 1 (Frontend foundations check and advanced skills): Check React and browser fundamentals
  - Spend 60–90 minutes self-checking React state and props, component composition, TypeScript props, semantic HTML, and CSS layout; note gaps rather than retaking a beginner course.
  - Review React Testing Library and Jest patterns by writing or revising tests for loading, error, and success states.
  - Use browser dev tools to inspect layout at mobile and desktop widths and identify one accessibility or performance issue to address in the project.
- Week 2 (Frontend foundations check and advanced skills): Accessibility, responsive design, and performance
  - Study keyboard navigation, accessible names, focus management, and practical WCAG checks using MDN and the W3C WAI tutorials.
  - Practice responsive layouts with CSS Grid or Flexbox and test representative phone, tablet, and desktop viewport sizes.
  - Use Chrome DevTools Lighthouse and the Performance panel to inspect a React page; record one measurable improvement opportunity.

**Full eval 1**

- Week 1 (Frontend foundations check and advanced skills): Check core React, TypeScript, and web fundamentals
  - Complete a 60-minute self-check: build a small React component with typed props, state, and event handling.
  - Review semantic HTML, CSS layout, JavaScript async behavior, and React hooks; note any gaps revealed by the self-check.
  - Practice explaining when to use local state, props, and reusable components in a short written design note.
- Week 2 (Frontend foundations check and advanced skills): Accessibility, responsive UI, testing, and frontend design
  - Study keyboard navigation, semantic controls, accessible labels, focus states, and basic color-contrast checks; audit one existing page.
  - Review responsive layout patterns and component tradeoffs for a small multi-page React app.
  - Work through Jest and React Testing Library examples, then outline an end-to-end test flow using Playwright.

**Full eval 2**

- Week 1 (Frontend Foundations Check and Advanced Skills): Check core React and TypeScript fundamentals
  - Complete a 60-minute self-check by building a small typed React form with validation and component state.
  - Review any gaps in JavaScript closures, promises, array methods, TypeScript props, and React rendering.
  - Use React documentation to review effects, state ownership, and avoiding unnecessary effects.
- Week 2 (Frontend Foundations Check and Advanced Skills): Accessibility, responsive design, testing, and performance
  - Study semantic HTML, keyboard navigation, accessible labels, and WCAG contrast using MDN and the WAI tutorials.
  - Review responsive layouts with CSS Grid and Flexbox, and practice checking a page at mobile and desktop widths.
  - Use Testing Library and Jest to review component tests; explore Playwright basics for end-to-end testing.
  - Review browser performance basics, including code splitting, image optimization, and Core Web Vitals.

## Follow-ups

- **P-frontdesk-data-01 rated "basic" instead of "beginner"** (career-switcher fix 1). Seen in
  full run 2 of the first Phase 3 run. That candidate is not `fresh`, so this change doesn't
  touch it. Not in scope now.
- **H1: a career move counted as a partial answer.** `analyzeSignals` once (in 11 live runs of the
  `not_found` case) used "Moved from an innovation fellowship into product leadership" as a partial
  answer to "what's a leadership outcome". Proposed fix: tell the analysis step that a role change,
  title or career move alone doesn't answer a request for an example of something they did. Not
  built; it belongs with the H1 change.
