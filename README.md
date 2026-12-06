# Hachi — a free AI career coach

**See where your experience can take you.** Hachi reads your resume, suggests three realistic
directions (the safest step, the one to aim for, and the biggest stretch), and builds a
week-by-week plan for the one you pick. It also reviews your resume, on its own or against a
specific job posting.

**[Try it live →](https://ai-career-coach-taupe-beta.vercel.app)** · free · no signup · works on
your phone · or try it on a fictional sample resume first

![Hachi's homepage: "See where your experience can take you", with three kinds of career move](docs/images/home.png)

| Three directions, each tied to your resume | A week-by-week plan | Line-by-line resume review |
|---|---|---|
| ![Three career paths with fit reasoning and an honest ambition check](docs/images/paths.png) | ![A phased weekly plan: learn, build, practise, apply](docs/images/plan.png) | ![Resume review findings with rewrites and blanks for numbers](docs/images/review.png) |

---

## What makes it different

- **It never invents your achievements.** Every rewrite is checked in code before you see it. A
  number you did not give becomes a blank like `[X%]` for you to fill in, and a rewrite that
  describes work your resume never mentions is dropped.
- **Every path points at something you have actually done**, and an honest "ambition check" says
  when a target is a reach and what it would take.
- **The bar moves with you.** A student and someone eight years in are not judged the same way;
  the review shows which level it used, and you can change it.
- **Private by default.** No account, nothing sold, no third-party trackers. Your plan lives in
  your browser. [What is sent where](https://ai-career-coach-taupe-beta.vercel.app/privacy).

## Highlights for reviewers

- **Grounding enforced in code, not prompts:** fabricated numbers, invented work, unverifiable
  links and ungrounded quotes are rejected after generation (`lib/resume-review/post-validate.ts`),
  and the same rules run as evals on every build.
- **An eval harness with 25 checks** (`evals/`, 21 of them in the hard gate): deterministic invariants plus an LLM judge,
  with a free snapshot mode for CI.
- **A measured model migration** (`evals/migration/README.md`): when gpt-5-nano/mini were retired
  in Dec 2026, candidates were benchmarked on frozen legacy outputs, a recalibrated judge, blind
  pairwise comparisons and three held-out sets. The switch to `gpt-6-luna` made the app about
  2× faster and 4–7× cheaper with no confirmed critical errors (24/24 evals vs 19/24 before).
- **Streaming structured output** that shows each path, plan phase and review finding as soon as
  it is complete and validated, never anything unchecked (`lib/ai/structured-stream.ts`).
- **Cost and abuse controls for a public demo:** per-IP rate limits, a global daily spend cap,
  invisible bot checks, and per-session ceilings (`lib/rate-limit.ts`, `lib/limits.ts`).
- **First-party analytics** with no third-party pixel and no personal data (`lib/analytics.ts`).

Stack: Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, Zod, OpenAI API, Upstash
Redis, Vitest. Quick start: [Setup](#-setup--installation).

---

## ⚡️ Key Features

- **Four ways to start**: upload a PDF (a LinkedIn "Save to PDF" export works too), paste resume text, skip the resume entirely and build a profile through a short adaptive Q&A, or run the whole thing on one of three fictional sample profiles.
- **Adaptive, not scripted, intake**: both the no-resume guided questions and the understanding-phase chat are generated turn-by-turn from everything said so far — nothing already answered gets re-asked, and a student is never asked about "years of experience."
- **Personalized Opener**: Hachi's first message cites a real transition, tenure pattern, skill, or project from the candidate's resume/profile — never a generic greeting.
- **Explicit State Machine**: the session tracks one of seven stages at all times instead of inferring intent from raw chat text:
  `PROFILE_BUILDING → UNDERSTANDING → (ASK_COUNTRY) → RECOMMENDING → (ASK_PREFERENCES) → ROADMAP → CLOSED`
  (`ASK_COUNTRY` and `ASK_PREFERENCES` are conditional detours, not every session hits them. The whole flow, with the constant or function behind every rule, is in [docs/conversation-flow.md](docs/conversation-flow.md).)
- **Hard recommendation gates**: Hachi will not generate paths until the conversation has yielded at least one concrete skill/domain *and* a genuine sense of direction (grow-in-place vs. switch, what they're optimizing for, or a real constraint) — both checked programmatically, never trusted from the model's self-assessment alone.
- **Market-aware recommendations**: if a resume spans multiple countries, Hachi asks once which market to target so salaries and role framing calibrate correctly.
- **"It's in my resume", handled honestly**: when a candidate hands a question back to their resume, Hachi checks the profile first. If the answer is there it says so in one line and moves on; if only part is there it asks for the rest; if not, it says it couldn't find it and asks once more, more simply; a second dodge moves on. Anything it claims to have found is checked in code against the profile, and someone who answered the guided questions instead of uploading a resume never hears the word "resume".
- **Honest exits**: before any paths are shown, the session closes with an honest note after 3 answers in a row that add nothing new (decided in code by comparing what is known before and after each answer) or after 10 answers in total if paths still can't be suggested. Off-topic requests close it too, and an insult gets a calm reply and a simpler question.
- **Traceable Recommendations**: exactly 3 path cards per deck, each citing a specific fact or statement from the candidate, with an indicative market-calibrated salary range, concrete upskills, a first move for the month, and an honest "ambition check" (calling out targets that are too high or too low for the evidence). A target that is too far away gets a plain "more-than-average effort" line plus a ladder: the first role within reach, the steps after it with rough times, and when the target could realistically come. Someone moving into a new field gets paths that lead into it.
- **Decline & Refine Loop**: declining a deck generates a fresh, non-overlapping deck (up to 3 decks, 9 paths total). After two declined decks, Hachi stops reshuffling blindly and asks directly what you'd change before generating a tailored final deck.
- **Execution Roadmaps**: choosing a path generates a phased (learn/build/practise/apply), week-by-week plan sized to your actual starting point on *that specific path* — and the session stays open afterward for follow-up chat or plan adjustments. New graduates are never told to skip introductory material, and a "basic" plan for them starts week 1 with a short basics check. Two things are decided in code, not by the model: a new graduate with an out-of-reach goal is rated at most "basic", and the plan's total length is counted from its own weeks (`lib/ai/roadmap-guards.ts`).
- **Tailored Session Closure**: streams a customized wrap-up reflecting the selected path, or honestly naming the pattern across rejected directions.
- **Eval harness**: an LLM-as-judge eval suite (`evals/`) with a free/cheap mode and a live/full mode, guarding the coach's behavior (scope discipline, opener grounding, path traceability, roadmap calibration, prompt-injection resistance, and more) against regressions.

---

## 🚪 Getting in, and coming back

| Address    | What it is                                                                     |
|------------|--------------------------------------------------------------------------------|
| `/`        | The landing page, and only that. A saved session shows as a bar pinned to the bottom of the screen, so it never shifts the fold. |
| `/explore` | The conversation: intake, questions, the three paths.                          |
| `/plan`    | The plan for the path you chose.                                               |
| `/you`     | Your home when you come back: this week's items first, then your direction, saved resume reviews and job matches. |
| `/review`  | Resume review, on its own or against a job. `?saved=<id>` reopens a past one.  |

**Why the landing page stopped being the product.** It used to be: starting a session swapped
the marketing sections out for the conversation, in place. That was right for a first visit and
wrong for a return one — someone coming back to a plan had to get past a pitch to reach it.
`/explore` and `/plan` render one session component (`components/SessionExperience.tsx`), so moving
between the conversation and the plan never remounts it or drops a request in flight; the address
is kept truthful with `history.pushState`, which the App Router integrates with, so Back works.
Old links still land: `/coach` and `/?start=…` redirect to `/explore` (see `next.config.ts`).

The header's action follows what this browser holds: **Your plan** when there is one,
**Continue** mid-conversation, **Try Hachi** otherwise. Starting again over a saved plan is still
possible, from the chooser — which names the plan it would replace.

Everything is kept in this browser only (there are no accounts): the session, which plan items
you have ticked, and your last few reviews. `/you` deletes all of it on request.

**"Try Hachi" is a chooser, not a link.** Every CTA used to be a silent deep link that dropped
you into a running conversation with a stranger's resume already loaded. The dialog now answers
two questions before anything starts — what is about to happen, and *whose* resume it will use.

**The upload row is the upload.** Clicking it opens the OS file picker directly and the chosen
PDF goes straight into the conversation; there is no intermediate screen re-offering the thing
you just clicked. If this browser already holds your resume it skips the picker entirely and says
so. A sample resume is never offered back to you as "the resume you already gave me" — samples
share the same stash, so the session's sample flag is what separates them. The quiet
"No PDF? Answer a few questions instead" link opens the guided conversation immediately.

All four intake sources — picker, dropzone, pasted text, sample profile — run through one
pipeline in `lib/intake.ts`. It used to be hand-written per surface, and the copies had drifted:
only one of them recorded the funnel event, only one stashed the resume before generating the
opener. Because a `File` cannot travel in a URL, a PDF picked from another route rides a
take-once module holder (`lib/pending-intake.ts`) across the single client-side navigation.

---

## 📄 Resume review

A second surface, separate from the coaching conversation. Being coached toward a direction and
having a document marked up are different jobs; folding the second into the first would have
meant bending a seven-stage conversation around something that is not a conversation. You can
use either without the other.

Most of what is interesting about it is in the constraints, not the features.

**The bar moves with the candidate.** The same bullet is fine from a student and a failure from
someone eight years in, so the review works out roughly where the candidate is — `student`,
`early_career`, `mid_level`, `senior` — and judges everything at that bar. A harsher bar means
more things count as findings, never that the tone gets meaner. The persona is always shown with
the reasoning behind it and a one-click override that re-runs the review, because misclassifying
here is the worst thing the tool could do: telling an experienced engineer to go get an
internship would end the session and deserve to. Borderline calls say so and ask rather than
asserting. `career_switcher` is a separate flag rather than a fifth bucket — ten years in
marketing moving toward data means senior-level writing ability and entry-level domain evidence,
and both readings have to apply at once.

**It never invents a number.** Turning "worked on the billing service" into "drove a 40%
reduction in billing latency" reads better and is a lie the candidate has to defend in an
interview they then fail. Where a rewrite needs a figure that was not supplied, it emits a
labelled blank — `Reduced billing latency by [X%]` — for the candidate to fill in. This is not
trusted to the prompt: every rewrite is checked in code before it is returned, and any number
not present in the candidate's own words and not inside a blank causes the whole finding to be
discarded and logged. An eval enforces the same rule on real output at every build, and fails
the build if a fabrication is introduced deliberately.

**…or invent the work itself.** Numbers were not the only fabrication: a live review turned "Sat
in on sprint planning" into "…contributing to task estimation and prioritisation discussions",
with no number in sight. Rewrites may sharpen the verb and restructure, but not describe work the
resume never mentions; when a line has no outcome, the rewrite asks for one with a blank naming
the *kind* of result. In code: a rewrite that states three or more terms the resume never uses,
with no blank, is dropped; one that asks about such terms with a blank is kept and the terms are
named in the UI — "check before you use this". Every rewrite is shown as a diff of the
candidate's own line, so what Hachi added is visible before anything is copied.

**A workspace, not a report.** Line edits are grouped by kind ("Lines that don't show an
outcome · 6"), said as what to do (*Fix first / Worth doing / Polish*), with a map of the review
that stays beside you on wide screens. Against a job, each requirement is *Shown*, *Partly
shown*, *Not on your resume* — never "missing", since absent from a resume is not the same as
lacking the skill — or *Can't tell from your resume*, followed by the few changes worth making
before applying.

**Links are chosen, not generated.** Student reviews suggest where to look for internships from
a hardcoded, region-filtered registry; the model picks by id and the URL is looked up in code, so
it never has a web address in its context to invent a variation of. This is a direct consequence
of the Phase 0 link baseline — a model asked for a URL will confidently produce one that has
never existed. A CI check (`npm run check:platform-links`) fails if any registry link dies.

**A good resume is allowed to come back quiet.** A tool that always finds ten problems is
decorative rather than thorough, so a strong resume returns few or zero critical findings and
says so plainly. Being strict about senior resumes means more things count *if they are wrong*,
not that something must be found.

**Two paths.** On its own merits, or against one specific job. The against-job path leads with
what a recruiter sees in ten to fifteen seconds, then walks the job's stated requirements as
covered / partly covered / not addressed — explicitly a surface match, never a verdict on whether
the candidate would get the job. Pasting a job description always works; fetching a URL often
will not, because the largest job sites block server-side access, so that failure drops straight
into the paste field rather than being retried. URL fetching is guarded against SSRF: https only,
every resolved address checked against private and cloud-metadata ranges, and re-checked after
each redirect.

The quality bar was written down before any of it was built — see
[docs/resume-review-rubric.md](docs/resume-review-rubric.md), which remains the source of truth
where it and the code disagree.

---

## 🔒 Staying online: limits, bots, and spend

This is a public, unauthenticated demo that spends real money per request, so anything a caller
controls the size of has a number written next to it.

- **`lib/limits.ts`** is the single place every ceiling lives — message length, resume and job
  description size, array bounds, JSON body bytes, upload bytes, and the per-session caps on
  model calls and tokens. It is dependency-free so the browser imports the same constants it is
  held to, which turns a limit into a character counter instead of a rejected request.
- **Rate limiting and a daily USD budget** (`lib/rate-limit.ts`, backed by Upstash Redis):
  5 new sessions/hour/IP, 60 model calls/hour/IP, and a global per-UTC-day spend ceiling. Past it,
  LLM-backed routes return a friendly "demo limit reached for today" rather than an error.
- **Redis failing open, but fast** (`lib/redis.ts`, the one client every module shares): if
  Upstash is unreachable, each command gives up after 1.5s and a circuit breaker skips Redis for
  the next 60s, so an outage costs one timeout a minute instead of several per chat turn. While
  it is down the limits and the budget are off — which is why a **daily Vercel Cron**
  (`vercel.json` → `/api/keepalive`, needs `CRON_SECRET`) writes one key to stop a free-tier
  database being archived for inactivity in the first place.
- **An invisible bot check**, Vercel BotId (`lib/bot-protection.ts`), wired through the single
  `enforceLimits` guard so no route can opt out by forgetting a flag. It runs on *every request
  that costs money* — resume parsing, the opener, each chat turn, both review paths, and the
  job-URL fetch (`lib/protected-routes.ts` is the list, and a test derives the same list from the
  route files so the two cannot drift). It needs no token and no interaction, which is what makes
  it affordable on the whole cost surface rather than just the entrances. Needs Vercel + OIDC
  Federation enabled. It fails *closed* on a bot classification and *open* when unavailable,
  degrading to the rate limiter and the daily budget — an outage on someone else's service must
  not take this app down.
- Per-session ceilings key off a client-supplied session id and are therefore trivially rotated.
  They stop a runaway client, a retry loop, or a tab left open overnight — **not** a determined
  evader. The per-IP limiters and the daily budget are what bound that case, and the code says so
  rather than implying otherwise.

Every one of these is optional in local development: absent the Upstash variables, rate limiting
and the budget are skipped after one startup warning, and BotId bypasses itself in development,
so `npm run dev` needs no external accounts.

---

## 📊 Measurement, without a third-party pixel

The privacy page says, in two places, that there are no analytics trackers and no third-party
pixels. That sentence is worth more than a hosted dashboard, so the funnel is collected
first-party through the app's own endpoint instead (`lib/analytics.ts` → `/api/events`).

The trade is real and named in the source: no retention curves, no session replay, no UI. What
there is — one structured log line per step, in the same stream as the model calls, joined by the
same opaque session id, and read back with a script:

```bash
npm run funnel:report -- <logfile>     # drop-off by step, segmented by intake path
npm run latency:report -- <logfile>    # per-call-site percentiles + the two journey spans
```

Both also accept a piped stream (`vercel logs --json | npm run funnel:report`).

Every property is an enum, a bounded integer, or a referrer *hostname* with the path stripped —
which makes "did this come from Reddit" answerable without recording which thread. No resume
text, no message content, no field derived from a resume, ever.

`lib/journey.ts` marks the two spans a visitor actually feels — `intake_to_first_paths` and
`lock_to_roadmap` — measured in the browser rather than at the server, because the number that
matters is the one the person waits through. `latency:report` rolls those up alongside per-call-site
percentiles, and the timeout budgets are sized against them.

---

## 🗺️ Where things live

```
app/
  page.tsx                 the landing page (server-rendered)
  opengraph-image.tsx      the link preview card (generated at build time)
  explore/ plan/           the session, on its two faces
  you/                     the returning person's home
  about/ privacy/ review/  the other surfaces
  api/                     coach, parse-resume, generate-opener, resume-review,
                           job-description, events, journey, review-feedback
components/
  SessionExperience.tsx    /explore and /plan; owns intake state and errors
  home/                    /you, and the landing page's "continue" bar
  ui/                      shared components: Button, fields, Disclosure, StatusGlyph,
                           EvidenceQuote, Diff
  StartHachi.tsx           the "Try Hachi" chooser dialog (file picker lives here)
  ResumeUpload.tsx         the intake screen: dropzone, paste box, sample picker
  ChatWindow.tsx           the conversation
  landing/ plan/ review/ shell/ trajectory/
lib/
  intake.ts                one parse-resume → generate-opener pipeline, all surfaces
  pending-intake.ts        carries a picked File across one client navigation
  session-store.ts         read-only view of the saved session, for pages that aren't it
  plan-progress.ts         ticked plan items, per plan version
  review-history.ts        the last few reviews, kept in this browser
  protected-routes.ts      the cost surface BotId guards; shared by client and test
  ai/                      models.ts (model + effort per call site), coach.ts, schemas,
                           output-limits, resilience, structured-stream, tiers,
                           resume-lookup ("it's in my resume" checks), roadmap-guards
  state/conversation.ts    session state, stages, the "nothing new" rule
  resume-review/           the second surface's pipeline, schemas, persona, registry
  limits.ts rate-limit.ts bot-protection.ts redis.ts       the ceilings
  analytics.ts journey.ts telemetry.ts                     the measurement
docs/
  conversation-flow.md     the whole session, step by step, with the constant behind each rule
  follow-ups.md            every open follow-up from the eval reports, in one list
  resume-review-rubric.md  quality bar, written before the code; source of truth
  landing-design.md        the design process behind the landing page
evals/                     LLM-as-judge suite, snapshots, baselines — see evals/README.md
  migration/               the Dec 2026 model migration: benchmark scripts, frozen outputs,
                           held-out sets and the full write-up (README.md)
scripts/                   funnel-report, event-counts, latency-report, latency-baseline,
                           check-platform-links, build-landing-sample
```

---

## 🛠️ Tech Stack

- **Framework**: Next.js 16 (App Router), React 19
- **Language**: TypeScript (strict)
- **Styling**: Tailwind CSS v4, with the palette and spacing tokens declared via `@theme inline`
- **Validation**: Zod v4 schemas for every structured AI output (profile, paths, roadmap, review), using OpenAI's strict structured-output mode
- **State**: React `useState` with `localStorage` persistence (no backend database, no auth)
- **LLM Integration**: OpenAI API, `gpt-6-luna` at every call site, with reasoning effort sized to the task (one table: `lib/ai/models.ts`) —
  - `none` for structured extraction/classification (resume parsing, persona classification, conversation signal tracking)
  - `low` for conversation, plans and the general resume review; `medium` for path decks and the job comparison, streamed where read live
  - Chosen by benchmark when `gpt-5-nano` / `gpt-5-mini` were retired (Dec 2026): quality, speed and cost per workflow, with held-out acceptance tests — see `evals/migration/README.md`
  - `max_completion_tokens` is sized per call site in `lib/ai/output-limits.ts`, because on reasoning models it bounds **reasoning plus visible output** — sizing it from the visible answer truncates everything
- **Testing**: Vitest, in two layers — component/unit tests (`components/**/*.test.tsx`, `lib/**/*.test.ts`) run with `npm test`, and the LLM-as-judge eval suite (`evals/`) with snapshot caching for cheap, deterministic CI runs

---

## 🚀 Setup & Installation

### 1. Clone & Install Dependencies
Navigate to the project folder and run:
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env.local` and fill it in. Only the first is required:

```env
OPENAI_API_KEY=your-openai-api-key-here

# Optional. Without these, rate limiting and the daily spend cap are disabled and every
# request is allowed, after one warning at startup — fine locally, not for a public deploy.
UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=
DAILY_BUDGET_USD=5.00

# Deploy only. Authenticates the daily Vercel Cron that keeps a free-tier Upstash database
# from being archived. Without it the keep-alive route refuses every call.
CRON_SECRET=

# Optional. A custom domain for canonical links, the sitemap and link previews (Vercel's
# production URL is used automatically otherwise), and per-call-site model overrides for
# benchmarking or rollback (leave unset in production).
NEXT_PUBLIC_SITE_URL=
HACHI_MODEL_OVERRIDES=
```

Upstash also backs the short-lived store that lets a resume review span two requests; without
it the review re-parses the resume instead, which is slower but behaves identically.

`.env.example` is the authoritative list and explains each variable at length, including what
breaks when it is absent. Nothing outside it is read at runtime — that is deliberate, so
`grep process.env` and the example file can be checked against each other.

### 3. Run the Development Server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

Security headers (CSP, HSTS, Referrer-Policy, Permissions-Policy, nosniff) are set in
`next.config.ts`. The CSP is deliberately a strong exfiltration control and a weak injection
one — `script-src` carries `'unsafe-inline'` because Next's App Router streams the RSC payload
through inline scripts, and the nonce-based alternative costs static rendering. The comment
above the policy says so, so nobody assumes otherwise.

`/privacy` is a plain-language note on what is sent to OpenAI, what is stored where and for how
long, and how to clear it. Every claim on it was checked against the code — including the two
that came out inconvenient: a parsed resume does sit in Redis for up to 30 minutes during a
review, and IP addresses are rate-limiting keys for an hour. Both are disclosed rather than
finessed. If that page and the code disagree, the page is the bug.

### 4. Tests and checks
```bash
npm test                      # free; component + unit tests (Vitest, jsdom)
npm run lint                  # free
npm run eval:cheap            # free, deterministic, snapshot-cached checks
npm run eval                  # full live run against the OpenAI API (costs tokens)
npm run eval:warm             # regenerates missing snapshots; needs OPENAI_API_KEY
npm run check:platform-links  # free; fails if a curated platform link has died
```

`eval:cheap` makes no API calls and still enforces the resume review's output invariants —
no fabricated numbers, verbatim grounding, placeholder correctness, registry integrity, persona
gating, requirement traceability — against committed snapshots. The behavioural evals
(classification accuracy, student branching, senior criticality, stability, restraint, refusal,
injection resistance) need live calls and are skipped there.

---

## 📖 How to Demo (Step-by-Step Flow)

1. **Get started** — click **Try Hachi** in the header or any CTA on the page. The chooser asks
   whose resume to use:
   - **Upload my resume** opens the file picker immediately. Pick a PDF and the conversation
     starts on the analysis screen — no intermediate page. Open the chooser a second time and
     the row now reads *"Use the resume you already gave me"* and skips the picker entirely.
   - **No PDF? Answer a few questions instead** goes straight into the guided Q&A.
   - **Or try it on a sample** runs the whole product on one of three fictional profiles, each
     named and described so "sample" is never mistaken for "yours".
   - Cancel the picker and nothing happens — the dialog is still there behind it.
   - *Edge cases*: a scanned-image PDF with no text layer is rejected with a clear error (there
     is no text to parse) and the paste box opens in place. Drop a non-PDF on the dropzone and it
     is refused locally, before a request is spent. Retry the exact same file after a failure —
     it works, which it did not before the input's value was reset between picks.
2. **Review the Hook**:
   - Hachi's first response is highly personalized. Verify it mentions a specific title transition, tenure duration, skill, or project present only in your profile, framing a genuine tension or opportunity.
3. **Engage in the Chat**:
   - Respond to Hachi's questions. Try testing edge cases:
     - *One-word answers* (e.g., *"Money"*): Hachi will gently call it out and probe deeper.
     - *Contradiction*: say you want startup ownership, then say you want to stay at your current corporate firm. Hachi will directly name the tension.
     - *Happy IC*: say *"Nothing is missing, I love my job"*. Hachi pivots to what next-level growth looks like.
     - *Deflection*: ask Hachi to "just write me a resume bullet" — it declines and re-asks its real question in plain terms instead of doing the task for you.
     - *"It's in my resume"*: answer a question that way. If the answer is in your profile Hachi says what it found and moves on; if not, it says it couldn't find it and asks once more; say it again and it moves on.
     - *Rudeness*: insult it. It stays calm and asks something simpler.
     - *Giving nothing*: answer "idk" three times in a row before any paths appear. Hachi closes the session honestly instead of inventing paths.
     - *Off-topic*: ask for film recommendations. It says it only does career coaching and closes the session.
4. **Multi-country resumes**: if your resume references more than one country, Hachi asks once which market to target before recommending anything.
5. **View Recommendations**:
   - Once Hachi has a concrete skill/domain and a real sense of direction from you, it transitions to recommending paths.
   - Look at the 3 cards. Confirm the **fit rationale** explicitly cites a fact from your resume/profile or a statement from the chat, and check the ambition-check note on each.
6. **Refine / Regenerate**:
   - Click **Show me different paths** to decline a deck and get a fresh, non-overlapping set (up to 3 decks total).
   - After declining 2 decks, Hachi asks directly what you'd change before generating the final, tailored deck.
7. **Choose a path**:
   - Click **Build my plan for this** on a path. Hachi streams a tailored closing reflection *and* builds the plan in parallel; phases appear as they are ready.
   - Review the phased, week-by-week plan at `/plan`. Keep chatting or ask for adjustments — the session stays open.
   - Alternatively, click **None of these fit** to end the session with an honest closing instead.
8. **Try the resume review** (a separate surface — **Resume review** in the header, the link in
   the chooser, or the link under the upload box):
   - Pick a sample profile again if you would rather not upload anything; if you already
     supplied a resume to the coach, it carries over.
   - Check the detected experience level at the top, and the reasoning behind it. When the call
     is close, the review pauses after step 1 and asks you to confirm the level before it runs —
     the expensive half never runs at a bar you had no chance to correct. Override it to
     `Student` and watch the whole review re-run at a different bar — project suggestions and
     internship platforms appear, and the tone of what counts as serious changes.
   - Look for a rewrite containing a blank like `[X%]`. That is the tool refusing to invent a
     number; the note beside it explains why. Copy a rewrite with the button on it.
   - Try the **student, no projects or internships** case by pasting a short student resume with
     only coursework: project suggestions and internship platforms move above the formatting
     notes, because at that stage they matter more.
   - Switch to **Review against a job** and paste a job description. It leads with what a
     recruiter sees in fifteen seconds, then walks the requirements one by one. Try a Greenhouse,
     Lever or Ashby link too; a LinkedIn link will fail on purpose, straight into the paste box.
9. **Inspect the Architecture**:
   - Click **How it works** in the header. Review the assumptions, the full step-by-step flow, the conversation state-machine diagram, and the section on how the resume review decides what to hold you to — all written for non-technical reviewers.

---

## License

[MIT](LICENSE). The link-preview font, Schibsted Grotesk, is under the SIL Open Font License
(`app/_og/OFL.txt`).
