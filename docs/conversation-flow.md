# How a Hachi session works

One page, start to finish. Every number and rule names the constant or function that decides it,
so this page can be checked against the code. If the two disagree, the code is what runs and
this page is the bug.

The session moves through seven stages (`Stage` in `lib/state/conversation.ts`):

```
PROFILE_BUILDING → UNDERSTANDING → (ASK_COUNTRY) → RECOMMENDING → (ASK_PREFERENCES) → ROADMAP → CLOSED
```

`ASK_COUNTRY` and `ASK_PREFERENCES` are detours that only some sessions take. Almost all of the
flow is driven from the browser, in `components/ChatWindow.tsx`. The model calls live in
`lib/ai/coach.ts` and are reached through `app/api/coach/route.ts`.

---

## 1. Getting a profile

Everything starts from a structured profile: experience, role history, skills, domains, country,
notable transitions and tensions (`ProfileSchema`, `lib/ai/schemas.ts`).

- **From a resume** (upload, pasted text or a sample): `extractProfile`. If the text is not a
  resume, the model says so (`hasSufficientInfo: false`) and nothing is built. All four intake
  sources run through one pipeline, `lib/intake.ts`.
- **Without a resume (guided questions):** always 5 questions (`PROFILE_BUILD_TOTAL_STEPS`).
  - The first is fixed (`PROFILE_BUILD_INTRO_QUESTION`).
  - Questions 2 to 4 are written live from the answers so far, so nothing is asked twice
    (`nextGuidedProfileQuestion`).
  - The last is fixed and asks for the country (`PROFILE_BUILD_REGION_QUESTION`).
  - Then `buildProfileFromAnswers` turns the answers into a profile.
- **After the guided questions** the coach says one of two things, depending on whether the
  answers produced anything (a skill, a domain or a current role; `profileHasContent` in
  `handleProfileBuildAnswer`):
  - something: "that gives me a real picture of where you're starting from";
  - nothing: "I don't have much to go on yet, so I'll ask a few simpler questions."
- **Experience band.** The profile is placed in a band: `fresh`, `early`, `building`,
  `experienced` or `senior` (`deriveExperienceBand`). `fresh` means a student, a new graduate or
  under 1 year of work. The band shapes the questions (`journeyGuidance`), the paths and the
  plan.

## 2. The opener

For a resume, the first message names something real and specific from the profile and ends in
one question, with quick-reply buttons that answer that question (`generateOpeningMessage`).

## 3. The conversation (UNDERSTANDING)

One question at a time (`generateUnderstandingTurn`; rules in `buildUnderstandingInstruction`).
After every answer, `analyzeSignals` updates what is known: skills, domains, motivations,
constraints, country, and a readiness flag (`UserSignals`).

**When it tries to recommend** (`runUserTurn` in `ChatWindow.tsx`):

- after at least 2 answers (`MIN_UNDERSTANDING_TURNS`), once the analysis says it is ready;
- or after 5 answers (`MAX_UNDERSTANDING_TURNS`), whatever the analysis says.

The server can still refuse (`notReady`). It recommends only if all three of these hold
(`canRecommend`):

- at least one real skill or domain (`hasSkillOrDomain`);
- a stated direction, meaning a motivation or a constraint (`hasDirectionSignal`);
- the analysis's readiness flag.

If it refuses, the conversation goes on.

**"It's in my resume."** When the candidate hands a question back to their resume, the profile
is checked first (`analyzeSignals` item 11, then `resolveResumeDeferral` in
`lib/ai/resume-lookup.ts`):

| What the profile holds | What the coach does |
|---|---|
| The answer (`found`) | Says what it found in one line, and moves on. |
| Part of it (`partial`) | Uses that part and asks only for the missing piece. |
| Nothing (`not_found`) | Says honestly that it couldn't find it in what it picked up from the resume, and asks once more in simpler words. It never says it can't see the resume. |
| Nothing, asked a second time (`not_found_again`) | Doesn't ask again. Moves on, usually to what they want from their next step. |

The rules behind it:

- **Claims are checked in code.** Any text the coach says it found must really be in the
  profile: inside one profile value, and either that whole value or at least 3 words of it
  (`findInProfile`). The reply is checked too (`checkResumeClaim`). A reply that fails is asked
  again as "not found". If the second try fails as well, a fixed honest reply is used
  (`notFoundFallback`).
- **A job move is not an example.** A role change or career move on its own does not answer a
  request for an example of something they did (`analyzeSignals` item 11).
- **Guided candidates never hear "resume".** If the profile came from the guided questions
  (`profileSourceOf`), the coach never mentions a resume or CV. It says "You haven't mentioned
  that yet" instead. A reply that mentions a resume is rejected (`checkTurn`, `mentionsResume`).

**Rude replies.** The coach does not agree with an insult, does not grovel, and asks one simpler
question (rule 11 in `buildUnderstandingInstruction`).

## 4. Ways the conversation ends early

All of these apply only before the first set of paths is shown. After that, short replies like
"ok" are normal and never end anything.

| Exit | Rule | Where |
|---|---|---|
| Nothing new, 3 times in a row | 3 answers in a row that add no new skill, domain, motivation, constraint or country. This is decided in code by comparing the signals before and after each answer, not by the model. An answer found in the resume (`found` or `partial`) counts as new. | `NOTHING_NEW_DECLINE_STREAK`, `addedSomethingNew`, `nextNoUsefulInfoStreak` (`lib/state/conversation.ts`) |
| Answer limit | After 10 answers in total (guided-question answers included), it makes one last attempt to recommend. If the server still refuses, the session closes. One country question is still allowed after that (answer 11), because that candidate has given enough and only the market is missing. | `MAX_ANSWERS_BEFORE_DECLINE`, `runRecommendFlow` (`ChatWindow.tsx`) |
| Off-topic request | Asking for anything that isn't career coaching (films, general advice, unrelated code) gets a short, kind refusal, and the session closes. This applies during the guided questions too. | `offTopic` in `generateUnderstandingTurn` and `nextGuidedProfileQuestion` |

The first two end with the same closing (`insufficient_info` in `streamChatTurn`). It is warm, it
says plainly that Hachi won't make up paths with nothing real to go on, and it gives one concrete
thing to do before coming back.

## 5. Market check (ASK_COUNTRY)

If the resume names more than one country and the candidate hasn't said which market they want,
the coach asks once before recommending (`resolveMarket`, `needsCountry` in the `recommend`
action). The default market is India.

## 6. Career paths (RECOMMENDING)

Exactly 3 paths per set (`generatePaths`), one per tier, with timelines from `TIER_TIMELINE` in
`lib/ai/tiers.ts`:

| Tier | Meaning | Target |
|---|---|---|
| Conservative | the safest next step | 4–8 weeks |
| Realistic | the one to aim for | 12–16 weeks |
| Ambitious | the biggest stretch | 24–32 weeks |

Every path's reasoning must cite a real fact from the profile or the chat (rule 1 in
`generatePaths`).

**Ambition check** (rule 7 in `generatePaths`). Every path is rated `aligned`, `too_low` or
`too_high`. A `too_high` note has two parts, and both must be there:

1. **The gap, said plainly:** the target is too far for now, and getting there will take
   more-than-average effort (a longer timeline, extra job moves or promotions).
2. **The realistic outcome:** a ladder. It names the first role they can reach, the roles after
   it with rough times, and roughly when the target itself could come.

**Career switchers.** When the candidate says in the chat that they want to move into a specific
field, every path moves toward it. A path is either a role in that field or a bridge role that
says how it leads there (rule 9). The ladder for an out-of-reach target runs inside that field.

**Declining.**

1. Declining a set gives a fresh set that doesn't repeat earlier paths: up to 3 sets, 9 paths in
   all (`canRegenerate = deckCount < 3` in `components/paths/PathComparison.tsx`).
2. After 2 declined sets, the coach asks what they'd change (`ASK_PREFERENCES`, `ask_preferences`)
   and builds a final set around the answer (`changeRequests`, rule 5).
3. Declining everything ends with an honest closing (`rejected_all_final`).

## 7. The plan (ROADMAP)

Choosing a path does two things at once: a short closing note (`path_locked`) and a
week-by-week plan (`generateRoadmap`). While the candidate is reading the paths, the plan for the
Realistic one is already being built (the prefetch in `runRecommendFlow`).

**The readiness level for this path.** The model picks one of `beginner`, `basic`, `good` or
`experienced`. Each level gets a fixed pattern of phases (courses, project, practice,
application), with exactly one practice phase right before applying.

- **Someone changing fields with work experience:** basics are kept but taken faster, and the
  application phase targets entry-level or career-changer roles, not internships.
- **New graduates (`fresh`):**
  - They are never told to skip introductory material.
  - A `basic` plan starts week 1 with a short check of the basics.
- **The level cap, enforced in code.** A `fresh` candidate whose path is `too_high` is never
  `good` or `experienced` for it. Their level is capped at `basic`, and the change is logged
  (`capReadiness` and `applyRoadmapGuards` in `lib/ai/roadmap-guards.ts`).
- **The realistic outcome in the summary.** When the path is a step toward a more senior role
  they named, the summary says the target comes later, names this role as the first step, and
  says roughly when the target could come.

**Plan length.**

- **The target** is the tier's band (above).
- **Weekly hours** are 8–10 for `fresh` and 4–6 for everyone else
  (`deriveWeeklyHoursCommitment`). Hours change how much goes into each week, not how many weeks
  there are.
- **A wide gap** can take up to 1.5× the band, but the summary must say why.
- **The total** (`totalWeeks`) is counted in code from the plan's own weeks, not taken from the
  model (`computeTotalWeeks`). The label is rebuilt when the model got it wrong
  (`formatTotalDuration`).

After the plan, the session stays open. Follow-up chat gets its own reply (`roadmap_followup`),
and "Adjust roadmap" rebuilds the plan around what they asked for (`handleUpdateRoadmap`, the
`feedback` argument of `generateRoadmap`).

## 8. The resume review (a separate surface)

Separate from the conversation, at `/review`. It runs on its own merits or against one job.
Pipeline: `lib/resume-review/index.ts` (`prepareReview`, then `reviewPrepared`).

1. **Read the resume.** The resume is split into sections (`segmentResume`).
2. **Pick the bar.** It works out an experience level from full-time months, in code
   (`bucketFromSignals` in `lib/resume-review/persona.ts`):

   | Level | Full-time work |
   |---|---|
   | `student` | none (still studying, or graduated within 12 months; past that it is still `student`, with low confidence, so it asks) |
   | `early_career` | under 24 months |
   | `mid_level` | 24–71 months |
   | `senior` | 72 months or more |

   If the level is close to a boundary (confidence below `PERSONA_CONFIDENCE_THRESHOLD`, 0.55),
   it asks the person to confirm before the review runs. The level is always shown and can be
   changed.
3. **Career switchers.** Whether someone is switching fields is a separate flag, judged by the
   model (`detectCareerSwitch`). It is skipped below 12 months of full-time work
   (`MIN_MONTHS_TO_ASSESS_SWITCH`).
4. **Hold the parsed resume briefly.** It is kept on the server for 30 minutes between the two
   requests (`PREPARED_TTL_SECONDS` in `prepared-cache.ts`).
5. **Check every finding in code before it is shown** (`lib/resume-review/post-validate.ts`):
   - A rewrite with a number that isn't in the candidate's own words is dropped. A missing number
     becomes a blank like `[X%]`.
   - A rewrite that describes work the resume never mentions is dropped.
   - Quotes must be found word for word in the resume (`findVerbatimSpan`).
   - Internship links come from a fixed list, never from the model
     (`opportunity-platforms.ts`).

The quality bar is in `docs/resume-review-rubric.md`.
