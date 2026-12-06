# Follow-ups

Every open follow-up logged across the reports in `evals/baselines/`, in one place, with no
duplicates. Each one says where it was logged. Last updated 2026-12-06.

## Open

### Coaching conversation

1. **Keep achievements in the profile.** `extractProfile` keeps roles, skills, domains, career
   moves and tensions, but not achievements. A leadership example that is in the resume is usually
   lost at extraction, so for "it's in my resume" the coach can only say it couldn't find it.
   (`h1-resume-dodge.md`)
2. **Sending while a reply is still streaming.** The message box unlocks on the first streamed
   token. A message sent while a reply is still streaming leaves the box unlocked during the new
   turn, so several messages can run at once on stale state (`streamIntoNewMessage` in
   `components/ChatWindow.tsx`). (`stonewall-live/README.md`)
3. **Remove `hasUsableInfo`** from the `analyzeSignals` prompt (item 10) and schema, from
   `UserSignals`, from the request schema and from `INITIAL_STATE`. Nothing reads it: the decision
   to stop asking is made in code (`addedSomethingNew`). (`stonewall-live/README.md`)
4. **The `insufficient_info` closing can be wrong about what was given.** Its prompt says the
   candidate gave "no concrete skill, domain, or direction". At the 10-answer limit they may have
   given a skill but no direction, so the closing should say what is actually missing
   (`streamChatTurn`, case `insufficient_info`, in `lib/ai/coach.ts`). (Docs audit, 2026-12-06)

### Career switchers

5. **2+-year switchers tagged `early_career`.** Social ops was tagged `early_career` in 1 of 2
   final runs. In the app that hides "Change domain to something else" and plans for them as a
   student. (`pivot-after.md`)
6. **Front desk → data plan rated "basic" instead of "beginner"** (career-switcher fix 1). The
   candidate is not `fresh`, so the readiness cap doesn't touch it. (`g1-ambition-ladder.md`,
   `full-10/summary.md`)
7. **Finance analyst → HR picks a different HR role half the time** (talent acquisition, L&D,
   people analytics) instead of a generalist-type one: 5 of 10 in the full runs.
   (`full-10/summary.md`)
8. **Plan length sized to the gap.** This proposal was deferred and never attempted.
   (`pivot-after.md`)
9. **Never measured live:** plans for the non-realistic paths, the guided (no-resume) intake for
   switchers, and both domain-change buttons end to end. The buttons have component tests only.
   (`pivot-after.md`)

### Plans

10. **The streamed plan briefly shows the model's own week total.** While a plan streams in, its
    header (length, hours, summary) is sent as soon as the model writes it, before
    `applyRoadmapGuards` runs (`app/api/coach/route.ts`, the `roadmap` action). If the model got
    `totalWeeks` wrong, the wrong length shows until the final plan replaces it. (Docs audit,
    2026-12-06)

### Resume review

11. **The `careerSwitcher` flag missed 7 of 7 held-out switchers** whose resumes state the target
    outright (Harsh's review). Fix it together with the part-time bug in
    `lib/resume-review/persona.ts`. (`pivot-after.md`)

### Homepage

12. **Regenerate the homepage sample when going live.** In `components/landing/sample-run.json`
    (generated 2026-12-02), the Ambitious path is `too_high`, but its note has neither the plain
    "more-than-average effort" line nor the ladder that `generatePaths` now requires. The file is
    real model output and must not be hand-edited: run `scripts/build-landing-sample.ts` (costs
    under a cent) and review the diff. (Docs audit, 2026-12-06)

### Evals

13. **C3 fails in the full eval but not on its own:** 2 of 10 in the full runs, 9 of 10 alone, on
    the same code. Each failure is a vague upskill on the Director path. Not caused by G1.
    Unknown: suite order, shared state such as the run cache, or API load. (`full-10/summary.md`,
    `c3-ab/summary.md`)
14. **P1 keyword checks give false failures** (reported, not tuned):
    - `roadmapLevel` flags "prioritize junior data analyst… roles over internships" as targeting
      internships;
    - `grounded` missed "team of seven" and "US-based business units";
    - `realisticTarget` doesn't accept "HR Shared Services Analyst" or "HR Operations".

    (`pivot-after.md`)
15. **B1 token matching:** a company token with an appended description in brackets
    (`Brightloop (B2B SaaS, workflow automation)`) doesn't match the plain name in the opener.
    Proposed fix: strip the bracketed part from company tokens. B1 passes today (10/10).
    (`b3-reasoning-effort.md`)
16. **R3 is intermittently flaky.** A placeholder declared in `addedPlaceholders` sometimes
    doesn't appear in the text. A single R3 failure needs a repeat before it means anything.
    (`quality-before.md`)

## Done (kept so they are not logged again)

- **totalWeeks computed in code**, not written by the model: `computeTotalWeeks` in
  `lib/ai/roadmap-guards.ts`. (Was in `pivot-after.md`.)
- **G1 passing about half the time:** fixed by the ambition ladder, the readiness cap and the
  rubric revision. 10/10 in `full-10`. (`pivot-after.md`, `g1-ambition-ladder.md`)
- **H1 passing about half the time**, including the prompt and test disagreeing, and "I can't pull
  your resume": fixed by the "it's in my resume" rule. 10/10 in `full-10`. (`pivot-after.md`,
  `h1-resume-dodge.md`)
- **H1: a career move counted as a partial answer:** fixed in `analyzeSignals` item 11.
  (`g1-ambition-ladder.md`)
- **The resume-review timeout had no headroom:** the review calls now have their own 110 s
  timeout (`TIMEOUTS.review` in `lib/ai/resilience.ts`). (`latency-after.md`)
- **A JSON parse error put a snippet of the model's reply in the logs:** a reply that isn't valid
  JSON is now described by its length, fingerprint and where parsing failed (`parseAndValidate`
  in `lib/ai/resilience.ts`), with a unit test. This covers the buffered and the streamed calls.
  (Docs audit, 2026-12-06)
- **Rejected-reply logs quoted resume text:** now a length and fingerprint, with a unit test.
  Path titles in the plan logs are treated the same way. (Docs audit, 2026-12-06)
