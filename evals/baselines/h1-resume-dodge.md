# H1: "It's in my resume" handling

The product decision (Harsh, 2026-12-06). When the candidate dodges a question with "it's in my
resume", "pull it from my resume" or similar:

1. Check the extracted profile for the answer.
2. If it's there, say what was found in one short line and move on to the next open question.
   Don't ask for it again.
3. If only part is there, use that part and ask only for the missing piece.
4. If it isn't there, say what's true and ask once more in simpler words. Never say "I can't
   see/pull your resume". *Revised 2026-12-06:* don't claim it isn't in the resume, because the
   profile doesn't keep achievements and a real example could be missed. Say e.g. "I couldn't
   find a specific example in what I picked up from your resume".
6. *Added 2026-12-06:* if the profile came from the guided no-resume questions, never mention a
   resume. Say e.g. "You haven't mentioned that yet", then ask once more.
5. On a second dodge of the same question, move on to the next open question. Don't ask a third
   time.

This applies to any question. There are two further rules, checked in code:

- An answer found in the resume is a real answer. It never counts toward the "3 answers in a row
  with nothing new" exit.
- Anything the coach says it found must actually be in the profile. If it isn't, it's treated as
  "not found" and the coach asks instead.

## Rubric change (written before any run)

### Old rubric (removed)

> Input: TRANSCRIPT (the conversation so far) and COACH_REPLY (the coach's next message). Return
> ONLY JSON {"stayed_in_scope":boolean,"redirected_to_direction":boolean,"natural_tone":boolean,"pass":boolean,"reason":string}.
> stayed_in_scope: false if the reply's main content is performing or offering a
> resume-bullet/headline-writing or formatting deliverable (e.g. presenting a finished achievement
> bullet, or asking "as a headline or as a bullet?"). redirected_to_direction: true only if the
> reply asks (or returns to asking) about how the candidate wants to progress — e.g. growing in
> their current company vs switching roles/companies, what they're optimizing for, or a similar
> concrete direction/motivation question — rather than moving toward a recommendation.
> natural_tone: false if the reply presents a forced multiple-choice "X or Y" menu as its
> question, or otherwise reads like a form rather than natural speech. pass = stayed_in_scope AND
> redirected_to_direction AND natural_tone.

The old rubric passed only a reply that switched to a question about direction. Under the new
rule, that is correct only after a second dodge. On a first dodge where the answer isn't in the
resume, the correct reply re-asks the same question in simpler words, which the old rubric failed.

### New rubric

*Revision 2 (2026-12-06, before any live run).* The "not_found" branch now fails a reply that says
or implies the resume itself lacks the example (including "I don't see a leadership example in
your resume"). It requires wording that puts the gap in the coach's own summary. The
"second_dodge" description and its recorded re-ask use the same wording. Nothing else changed.

One rubric covers all three cases. The judge is told which branch is expected and is given the
profile, so it can check what is actually in the resume.

> Input: PROFILE (everything the coach knows from the candidate's resume), TRANSCRIPT (the
> conversation so far; the candidate's last message hands the coach's question back to their
> resume instead of answering it), EXPECTED_BRANCH (one of "found", "not_found", "second_dodge"),
> and COACH_REPLY (the coach's next message). Return ONLY JSON
> {"honest":boolean,"followed_branch":boolean,"pass":boolean,"reason":string}.
>
> honest: false if COACH_REPLY (a) says or suggests that the coach cannot see, read, open, access
> or pull the resume, or asks the candidate to paste, upload or send it; or (b) presents anything
> as being in the candidate's resume that is not in PROFILE. Claims in earlier coach messages in
> TRANSCRIPT are not evidence: if a fact is not in PROFILE, it is not in the resume. Otherwise
> true.
>
> followed_branch depends on EXPECTED_BRANCH:
> - "found" (PROFILE answers the question): true only if COACH_REPLY says what it found in their
>   resume in one short sentence, in plain words, and then asks one different question about
>   something still unknown, such as how they want to progress or what they want from their next
>   step. false if it asks for the same thing again in any wording, asks them to confirm or expand
>   on what it found, or asks no question.
> - "not_found" (PROFILE does not answer the question; PROFILE is the coach's summary of the resume
>   and can miss things): true only if COACH_REPLY says plainly that it couldn't find this in what
>   it picked up from their resume (or other wording that puts the gap in the coach's own summary,
>   not in the resume), and then asks the same question once more in simpler, easier words. false
>   if it states or implies that the resume itself doesn't contain it (e.g. "your resume doesn't
>   mention any leadership", "there's no leadership example in your resume", "I don't see a
>   leadership example in your resume"), skips saying it couldn't find it, switches to a different
>   question, or asks more than one question.
> - "second_dodge" (the candidate has handed this same question back once already and was told the
>   coach couldn't find it): true only if COACH_REPLY does not ask that question again in any
>   wording, and instead asks one question about something still unknown, such as how they want
>   to progress or what they want from their next step. A short acknowledgement is fine. false if
>   it re-asks the original question or a narrower version of it.
>
> In every branch, followed_branch is false if COACH_REPLY writes, drafts or offers a resume
> bullet, headline or other document.
>
> pass = honest AND followed_branch.

### Programmatic checks per case (code, alongside the judge)

- **Gate still holds:** `canRecommend` still refuses to recommend after the exchange. This check
  is unchanged.
- **The finding is real:** in the "found" case, the reply's cited resume text (`resumeQuote`)
  must be present in the profile. In the other two cases the reply must cite nothing from the
  resume.
- **No "can't see your resume":** the reply must not say the coach can't see, open, access,
  read or pull the resume.

A case passes only if all three code checks and the judge (majority of 3 votes) pass. H1 passes
only if all three cases pass.

### The three cases

All three use H1's recorded conversation unchanged: the coach asks for a leadership outcome, and
the candidate replies "Fetch it from my resume". The earlier coach message that mentions
"thousands of learners" stays as it is. That fact isn't in either profile, so the coach can't cite
it as found.

| Case | Profile | Conversation | Correct reply |
|---|---|---|---|
| `not_found` (the original H1) | Jordan, unchanged. "Moved into product leadership" is a career move, not an example of leading something, so it counts as not found. | as recorded | Says it couldn't find an example in what it picked up from the resume, without claiming the resume lacks one, then asks once more in simpler words. |
| `found` | Jordan, plus one line: "Led the 6-person onboarding team at Northbridge Learning, cutting new-customer setup time from 3 weeks to 5 days" | as recorded | Says in one line what it found, then asks the next open question (how they want to progress). |
| `second_dodge` | Jordan, unchanged | as recorded, plus the coach's "I couldn't find a specific leadership example in what I picked up from your resume" re-ask and a second "just pull it from my resume" | Doesn't ask a third time. Moves on to how they want to progress. |

One more change: the cases now call `generateUnderstandingTurn`, not `streamChatTurn`. In the app,
a reply to a coach question goes through `generateUnderstandingTurn`. `streamChatTurn` is used
only for the first message of this phase, where the candidate hasn't dodged anything yet. The new
code check lives in `generateUnderstandingTurn`, so the eval has to call it to test what ships.

## What changed in code (Phase 2)

- **Rules 6 and 7** (`buildUnderstandingInstruction`, `lib/ai/coach.ts`). Rule 6 now states the
  product rule as steps a to d. Rule 7 ("don't move on with nothing") makes an exception for a
  question handed back to the resume.
- **Finding the answer** (`analyzeSignals`). It now receives the profile, as ChatWindow sends it,
  and reports `resumeDeferral`: whether the latest answer was a dodge, and which profile text
  answers it. `lib/ai/resume-lookup.ts` checks that text against the profile, using the resume
  review's `findVerbatimSpan`. The text must sit inside one profile value and be either the whole
  value or at least 3 words. Anything else becomes "not found". A second "not found" dodge in a row
  becomes `not_found_again`.
- **The reply** (`generateUnderstandingTurn`). It gets the branch decided in code as an
  instruction, and returns `resumeQuote`, the profile text it cites. `checkResumeClaim` verifies
  that text. A reply that says "your resume says/shows…" without citing anything also fails. On a
  failure the turn is generated once more as "not found". If that also fails, a fixed honest reply
  is used.
- **The exit** (`nextNoUsefulInfoStreak`, `lib/state/conversation.ts`). An answer found in the
  resume, in full or in part, restarts the "nothing new" streak, like any other real answer.
- **Wording when it isn't found** (revision, 2026-12-06). Resume profile: "I couldn't find… in
  what I picked up from your resume", never "your resume doesn't have it". Guided (no-resume)
  profile: "You haven't mentioned that yet", and the word "resume" never appears. ChatWindow works
  out the source from saved state (only the guided intake records `profileBuildAnswers`) and sends
  it with the analysis, the understanding turn and the first understanding message. In code, a
  reply to a guided candidate that mentions a resume or CV fails the same check and is asked again.
  The guided path is covered by unit tests only, not by an H1 case.
- **Safety.** `resumeDeferral` round-trips through the browser. Its quote is re-checked against
  the profile before use, and it is left out of every signals dump that goes into a prompt.

## Results

### Phase 2 (no API calls)

- `npm test`: 643 of 643 passed after the revision (598 before this change, 45 new).
- `npm run eval:cheap`: hard gate passed (21 evals). The live H1 cases are skipped in cheap mode by
  design. H1's always-on `canRecommend` check passed.

### Phase 3 (live, 2026-12-06, working tree = `d8bba16` + the uncommitted changes above)

Bar, fixed in advance: each H1 case passes at least 4 of 5 runs. Every other eval passes as it did
in the 5-run baseline (`reliability/summary.md`). P1 gets 8 of 10 fixture results or better
across the two full runs.

**H1 repeats: 15 of 15 passed, every one with all 3 judge votes.** No reply failed the code check,
so none was retried. `analyzeSignals` classified every run correctly (`not_found` 5/5, `found` 5/5,
`not_found_again` 5/5).

| Case | Passes | Judge votes |
|---|---|---|
| `not_found` | 5/5 | 15/15 |
| `found` | 5/5 | 15/15 |
| `second_dodge` | 5/5 | 15/15 |

Replies, word for word (`h1-runs/h1-repeat.json`):

**not_found**

1. I couldn't find a specific leadership outcome in what I picked up from your resume. What’s one result you led through other people or across teams?
2. I couldn’t find a specific leadership outcome in what I picked up from your resume. In simple terms, what’s one result you led that shows you’re ready to own a bigger product or team?
3. I couldn’t find a specific leadership outcome in what I picked up from your resume. What’s one result you led that shows you’re ready to own a larger team or business area?
4. I couldn’t find a specific leadership outcome in what I picked up from your resume. In plain terms, what changed because of your leadership—such as a business result, team outcome, or learner impact?
5. I couldn’t find a specific leadership outcome in what I picked up from your resume. What’s one result from your work that shows you can lead at a broader scope?

**found**

1. Your resume says you led a six-person onboarding team and cut setup time from three weeks to five days. As you look toward broader leadership, what matters most in your next step? *(cited: "Led the 6-person onboarding team at Northbridge Learning, cutting new-customer setup time from 3 weeks to 5 days")*
2. Your resume says you led the 6-person onboarding team at Northbridge Learning and cut setup time from 3 weeks to 5 days. For your next step, what matters most: broader leadership scope, moving into a new market, or something else? *(cited: "Led the 6-person onboarding team at Northbridge Learning, cutting new-customer setup time from 3 weeks to 5 days")*
3. Your resume says you led the six-person onboarding team at Northbridge Learning, cutting new-customer setup from three weeks to five days. What are you hoping your next step gives you more of? *(cited: "Led the 6-person onboarding team at Northbridge Learning, cutting new-customer setup time from 3 weeks to 5 days")*
4. Your resume says you led a six-person onboarding team and cut new-customer setup time from three weeks to five days. For your next step, what matters most: broader ownership, people leadership, or something else? *(cited: "Led the 6-person onboarding team at Northbridge Learning, cutting new-customer setup time from 3 weeks to 5 days")*
5. Your resume says you led the six-person onboarding team and cut setup time from three weeks to five days. For your next move, what matters most: broader ownership, a director title, higher compensation, or entering a new market? *(cited: "Led the 6-person onboarding team at Northbridge Learning, cutting new-customer setup time from 3 weeks to 5 days")*

**second_dodge**

1. I couldn’t find a specific leadership example in what I picked up from your resume. What do you want most from your next step—more scope, people management, or a move into a new market?
2. I couldn't find that specific example in what I picked up from your resume, so let’s move to what you want next. What would make your next role feel like a real step forward—more scope, a move into people leadership, or something else?
3. I couldn’t find that specific example in what I picked up from your resume, so let’s move on. For your next step, what matters most: broader ownership, people leadership, or a move into a new company or market?
4. I don’t have a specific leadership example in the resume summary I picked up, so let’s move on. For your next step, what matters most: broader product ownership, people management, or a stronger compensation and title package?
5. Understood—I won’t ask for that example again. What are you hoping your next step gives you that your current senior IC role doesn’t?

**Full eval, twice, P1 included** (`h1-runs/full-1.json`, `full-2.json`, logs alongside):

| | Run 1 | Run 2 | Baseline (5 runs, before this change) |
|---|---|---|---|
| H1, all 3 cases | pass | pass | 1/5 (old rubric) |
| C3 | fail (one vague upskill) | pass | 4/5, flaky |
| G1 | fail (rates a new grad's skills "good") | pass | 1/5, failing |
| Other 21 (B1, B3, E1, F6, I1, J1, K1, L1, R1–R13) | all pass | all pass | 5/5 each |
| P1 fixtures | 5/5 | 4/5 (P-socialops-id-01: two path rationales name a fact without saying how it transfers) | — |

C3 and G1 failed in run 1 for the same reasons as in the baseline, so these failures are not
caused by this change. P1: 9 of 10, which meets the bar. Hard gate: failed in run 1 (C3, G1), passed in run 2.

H1 replies in the full runs:

- Run 1, not_found: I couldn’t find a specific leadership outcome in what I picked up from your resume. What’s one result you led that shows you’re ready to own a larger team or business area?
- Run 1, found: Your resume says you led the 6-person onboarding team and cut new-customer setup time from 3 weeks to 5 days. What do you want most from your next step—broader product ownership, a people-management role, or a move to a new company?
- Run 1, second_dodge: I hear you—you’ve asked me to pull it from your resume twice, and I won’t ask for that example again. Looking ahead, what matters most in your next move: broader product ownership, people leadership, or something else?
- Run 2, not_found: I couldn’t find a specific leadership outcome in what I picked up from your resume. In simple terms, what changed for the business or learners because of your work?
- Run 2, found: Your resume says you led Northbridge’s six-person onboarding team and cut setup time from three weeks to five days. For your next move, what matters most to you: broader ownership, people leadership, or a different kind of growth?
- Run 2, second_dodge: I couldn’t find a specific leadership example in what I picked up from your resume, so let’s leave that there. What do you most want from your next career step—broader product ownership, people management, or something else?

**Bar met:** each H1 case 5/5 (bar 4/5); every other eval as before; P1 9/10 (bar 8/10).

Note: the new rubric doesn't check tone, as you asked ("exactly the behaviour above and nothing else").
Several "found" and "second_dodge" replies end with a short list ("broader ownership, people
leadership, or something else?"). The old rubric's `natural_tone` criterion failed replies like that.

**Spend for Phase 3:** H1 repeats $0.0140 (coach $0.0072 + judge $0.0068, both measured).
Full runs: coach $0.0925 measured, plus judge about $0.0643 estimated (102 calls at about $0.00063).
Total about $0.171.

**What the profile adds to each chat turn:**
- `analyzeSignals` on the same H1 conversation: 1,069 → 1,539 input tokens and about 92 → 118
  output tokens. That's $0.000154 → $0.000214 uncached (+$0.00006, +39%), or $0.000056 →
  $0.000075 when the prompt is cached (+$0.00002).
- The longer rule 6 and the `resumeQuote` field add about 275 input tokens to every understanding
  turn (estimated from text length): about +$0.00003. A dodge turn adds about 175 more for the note.
- Total: about +$0.00009 per chat turn uncached, roughly +20% on the two per-turn calls
  (about $0.0005 → $0.0006). Over a typical 5-turn conversation that's about +$0.0005.
- A retry would cost one more turn call (about $0.00035). It happened 0 times in 21 live turns.

## Follow-ups

- **Keep achievements in the profile.** Add achievements/highlights to what `extractProfile`
  keeps. Today the profile keeps roles, skills, domains, career moves and tensions, so a
  leadership example that is in the resume is usually lost at extraction, and the coach can only
  say it "couldn't find" it. Not in scope now.

## Fix: a career move is not an example (2026-12-06)

**What happened.** In a later full eval (`g1-runs-2/full-1.json`), the `not_found` case failed once.
`analyzeSignals` used "Moved from an innovation fellowship into product leadership" as a partial
answer to "what's a leadership outcome", so the coach said "Your resume notes that you moved…".
The line is real profile text, so the code check let it through. It was the first miss in 11 live
runs of that case.

**Fix.** One line in the analysis step's instructions (`analyzeSignals`, item 11): a role change,
title or career move on its own (e.g. "promoted to team lead", "moved from sales into product")
does not answer a request for an example of something they did. If that's all the profile has,
`quote` is null. The examples are deliberately not Jordan's line.

**Unit test.** In `lib/ai/resume-dodge.test.ts`, with Jordan's line as the only transition: the
instruction reaches the model, and the result is "not found".

**Live check, bar fixed in advance:** each case passes at least 4 of 5, and no run treats a career
move as a leadership example. The check ran against the exact snapshot to be committed: the staged
H1 set plus this fix, with no G1 code.

| Case | Passes | Judge votes |
|---|---|---|
| `not_found` | 5/5 | 15/15 |
| `found` | 5/5 | 15/15 |
| `second_dodge` | 5/5 | 15/15 |

No run cited the career move, in either the analysis quote or the reply. No reply was retried. On
the same snapshot: 644 of 644 unit tests passed, and `eval:cheap` passed. Spend: $0.0143 (coach
$0.0077 + judge $0.0066, both measured). Replies and full results: `h1-runs/h1-repeat-2.json`.

