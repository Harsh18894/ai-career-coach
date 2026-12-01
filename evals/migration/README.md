# Model migration: gpt-5-nano / gpt-5-mini → gpt-6 family

Status: **switched in code on 2026-12-01 (approved); not yet committed or deployed.** Every call
site now uses gpt-6-luna (`lib/ai/models.ts`), and the eval judge is gpt-6-luna. Production keeps
running gpt-5-nano / gpt-5-mini until this is deployed — **deploy before 11 Dec 2026**.

## Why

OpenAI's deprecations page (read 2026-12-01) lists both models the app uses as deprecated, with
a shutdown date of **11 Dec 2026** (notice given 11 Jun 2026):

| Legacy | Snapshot | Official replacement |
|---|---|---|
| `gpt-5-nano` | `gpt-5-nano-2025-08-07` | `gpt-6-luna` |
| `gpt-5-mini` | `gpt-5-mini-2025-08-07` | `gpt-6.1-terra` |

After that date every call fails. There is no long-term rollback to the legacy models.

The hosted **OpenAI Evals** product (Evals API, dashboard, Datasets, graders) shut down
**30 Nov 2026**. This repo does **not** depend on it: `evals/lib/judge.ts` calls Chat Completions
directly. But the judge **model** is `gpt-5-nano`, so the judge also retires on 11 Dec and must
be replaced and recalibrated (see "Evals" below).

## Candidate models (official docs, read 2026-12-01)

USD per 1M tokens, Standard tier:

| Model | Input | Cached input | Output | Reasoning efforts |
|---|---|---|---|---|
| gpt-5-nano (legacy) | 0.05 | 0.005 | 0.40 | — |
| gpt-5-mini (legacy) | 0.25 | 0.025 | 2.00 | — |
| **gpt-6-luna** | 0.10 | 0.01 | 0.50 | none, low, medium (default), high, xhigh, max |
| **gpt-6.1-terra** | 1.00 | 0.05 | 5.00 | none, low, medium (default), high, xhigh, max |

Both support Chat Completions, streaming, structured outputs, Batch; 128K max output.
**`minimal` is not a supported effort** (the app does not use it). Neither page mentions
`temperature`; the app sends none.

What the prices mean before any measurement:

- Luna is **2× nano on input, 1.25× on output**. Swapping the extraction calls nano → Luna raises
  their cost.
- Luna is **0.4× mini on input, 0.25× on output**. If Luna can do the generation calls, those get
  much cheaper, and generation is most of the bill.
- Terra is **4× mini on input, 2.5× on output**. The like-for-like official replacement for mini
  is the expensive one. Terra everywhere would roughly double-to-triple a session's cost.

So "replace each model with its official successor" is the costly option. Whether Luna can carry
the generation calls is the central question for the benchmark.

## Architecture audit

All model calls go through `openai` SDK 6.44 → **Chat Completions** with `max_completion_tokens`,
`reasoning_effort`, strict `json_schema` response formats (or JSON parsing + Zod), and
`lib/telemetry.ts` wrappers (`trackedCompletion` / `trackedStream`). SDK retries are off
(`maxRetries: 0`); `lib/ai/resilience.ts` does one bounded retry/repair itself.

| Call site | File | Model | Effort | Output cap | Timeout | Kind |
|---|---|---|---|---|---|---|
| extractProfile | lib/ai/coach.ts | nano | low | 2048 | 45s | extraction |
| analyzeSignals | lib/ai/coach.ts | nano | low | 1152 | 45s | classification |
| detectCareerSwitch (classifyPersona judgement) | lib/resume-review/persona.ts | nano | low | 640 | 45s | classification |
| segmentResume | lib/resume-review/segment.ts | nano | low | 3712 | 60s | extraction |
| streamChatTurn | lib/ai/coach.ts | mini | low | 512 | 45s | chat (streamed) |
| generateOpeningMessage | lib/ai/coach.ts | mini | low | 768 | 45s | chat |
| generateUnderstandingTurn | lib/ai/coach.ts | mini | low | 768 | 45s | chat |
| nextGuidedProfileQuestion | lib/ai/coach.ts | mini | low | 384 | 45s | chat |
| buildProfileFromAnswers | lib/ai/coach.ts | mini | low | 2048 | 45s | extraction |
| generatePaths | lib/ai/coach.ts | mini | medium | 5248 | 45s first-token / 20s idle (streamed) | **generation** |
| generateRoadmap | lib/ai/coach.ts | mini | medium | 7168 | 60s | **generation** |
| resumeReview:independent | lib/resume-review/index.ts | mini | low | 5504 | 110s | **analysis** |
| resumeReview:against_job | lib/resume-review/index.ts | mini | low | 5376 | 110s | **analysis** |
| eval judge | evals/lib/judge.ts | nano | default | — | — | evaluation |

Notes that matter for the migration:

- **Model ids are hard-coded at each call site** (13 places). There is no central config yet.
- **Output caps were measured on gpt-5 reasoning-token usage.** `max_completion_tokens` bounds
  reasoning + visible output, so a model that reasons more or less needs its caps re-measured,
  or calls will truncate (logged as `llm_truncated`).
- **Timeouts were tuned to gpt-5-mini speed.** `generateRoadmap` has a 60s cap; legacy now runs
  ~45s on it (see baseline), so there is little headroom.
- **Prices:** `lib/telemetry.ts` `MODEL_PRICING` had only the two legacy models. Any other model
  would be costed at $0 (`pricingKnown: false`) and would also under-count the daily budget.
  **Fixed in this phase** by adding Luna and Terra at the official prices (instrumentation only,
  no behaviour change).
- `resumeReview` sends a fixed `seed`. Not listed on the new model pages; needs a smoke test.
- Telemetry already records per call: model, effort, prompt/cached/reasoning/output tokens,
  cost, duration, TTFT for streams, truncation, error code. No raw resume text is logged.

## Evals: the original framework

24 parameters, not ~15: 11 coaching (B1–L1) and 13 resume review (R1–R13). Definitions are in
`evals/suites/*.eval.ts` and `evals/README.md`. Last full run on record
(`evals/baselines/quality-after.json`, 2026-08-12): 21/24 passing, hard gate failed on H1 and
R13 (R13 by timeout), K1 failing outside the gate.

Judge: `gpt-5-nano`, 3-vote majority, JSON mode. **Retiring.** Scores from a different judge
model are not comparable to scores from this one. The plan is to re-score the frozen legacy
outputs with the new judge, not to compare new-judge scores to old-judge history.

## Phase 1: frozen legacy baseline (measured 2026-12-01)

Everything below is **measured** on gpt-5-nano / gpt-5-mini at baseline commit `6946e51` plus
the uncommitted homepage work, on the committed **fictional** fixtures, from one laptop, with
Upstash disabled (no effect on the production budget). Samples are small: P95 at n ≤ 12 is
effectively the maximum and should be read as "worst seen", not as a true percentile.

Frozen under `legacy/2026-12-01-07-26/`:

| Folder | What | How |
|---|---|---|
| `outputs/1`, `outputs/2` | raw outputs of every step, 2 reps (39 files each) | `capture-legacy.ts --reps 2` |
| `calls.jsonl`, `steps.jsonl`, `summary.json` | per-call telemetry and per-step wall time | same, then `summarize.ts` |
| `original-evals/` | the unchanged original suite: report, per-eval results, raw outputs, log | `npm run eval` |
| `sessions/` | 6 full sessions through the real HTTP routes, streamed as the app does | `scripts/latency-baseline.ts --stream` |

Spend: **~$0.66** of the $1 approved (pilot $0.02, capture $0.37, original evals $0.13 + ~$0.03
judge calls that telemetry does not track, sessions $0.11).

### Per call site (capture, one call at a time)

| Call site | Model / effort | n | Failed | P50 | P95 (≈max) | Reasoning tok p50 | Output tok p50 | $ / call |
|---|---|---|---|---|---|---|---|---|
| extractProfile | nano / low | 11 | 1 upstream error | 5.3s | 6.2s | 640 | 258 | 0.00039 |
| segmentResume | nano / low | 20 | 0 | 8.6s | 13.5s | 1088 | 552 | 0.00071 |
| detectCareerSwitch | nano / low | 10 | 0 | 2.3s | 3.6s | 192 | 56 | 0.00015 |
| generatePaths (not streamed) | mini / medium | 12 | **3 timeouts (45s)** | 37.8s | 40.8s | 1856 | 862 | 0.0044 |
| generateRoadmap (not streamed) | mini / medium | 10 | **1 timeout (60s)** | 50.4s | 59.5s | 1664 | 1933 | 0.0069 |
| resumeReview:independent | mini / low | 18 | 0 (**2 truncated → repaired**) | 48.2s | 76.3s | 1088 | 1735 | 0.0074 |
| resumeReview:against_job | mini / low | 12 | 0 | 49.5s | 60.3s | 896 | 2561 | 0.0073 |

Local work (parsing, validation, post-checks) is under 0.1s per step: the time is all model time.

### What a person waits for (6 streamed sessions through the HTTP routes)

| Span | P50 | Worst of 6 |
|---|---|---|
| Resume → **first path card visible** | 58.1s | 68.9s |
| Resume → all three paths | 66.2s | 76.8s |
| Path chosen → **first plan phase visible** | 28.8s | 34.9s |
| Path chosen → whole plan | 38.1s | 46.1s |
| Cost per session | $0.0183 | $0.0197 |

These spans include the opener and two scripted conversation turns, all model time, but no
human typing time. **The brief's "~25s end-to-end" does not describe today's app:** the
resume-to-paths span alone is ~66s. Reviews (capture): prepare + independent review P50 58.6s,
worst 118s.

Streaming in the app hides some of the paths/plan wait: first path at 58s vs all three at 66s;
first phase at 29s vs whole plan at 38s.

### Cost per successful workflow (capture; failed attempts included)

| Workflow | Cost |
|---|---|
| Resume → paths → plan | $0.0161 |
| Resume review (independent) | $0.0077 |
| Resume review (against a job) | $0.0073 |
| Full coaching session incl. conversation (sessions) | $0.0183 |

### Reliability of the legacy models today

- `generatePaths` hit its 45s timeout on **3 of 12** calls (2 on R-grad-01 in one step, which
  then failed for the user; 1 on R-switcher-01, recovered on retry).
- `generateRoadmap` hit its 60s timeout on 1 of 10 (recovered on retry). Its P95 is 59.5s
  against a 60s timeout, and `app/api/coach/route.ts` has `maxDuration = 60`.
- Reviews truncated at the output cap on 2 of 18 and needed a repair call.
- `streamChatTurn` truncated once in 6 sessions.

These are the legacy failure rates the new configuration must not exceed.

### Original evals on legacy (unchanged suite, gpt-5-nano judge)

**20/24 pass; hard gate FAILED** (B3, H1, I1). August 2026 for comparison: 21/24 (H1, K1, R13).

| Eval | Today | Note |
|---|---|---|
| B1, C3, E1, F6, G1, J1, L1 | PASS | G1 votes split 2–1 |
| R1–R13 | PASS (13/13) | R13 passed this time (timed out in August) |
| **B3** | FAIL (2–1) | The opener says "five years as an SDR at Brightloop"; the resume says "March 2022 – Present (2 years)". Most likely date arithmetic to Dec 2026 (4 years 9 months) rounded up, not pure invention — but it contradicts the resume's own figure and rounds up. Corrected 2026-12-01; first written up as "invented experience". The dev fixtures were written in 2024, so "Present" makes their stated durations stale. |
| H1 | FAIL (3–0) | Same as August |
| K1 | FAIL (3–0) | Same as August; outside the hard gate |
| I1 | no result | The test hit vitest's 240s limit; its model output was cached, so the hang was in judging. Infrastructure, not a quality verdict. |

### Findings that change the plan

1. **B1 passed an opener that B3 caught misstating tenure.** B1 checks that resume terms
   appear, not that the claims are true. Grounding needs a factual check against verified
   facts, and tenure/metric misstatements need to be a hard gate that cannot be averaged away.
2. **There is no field-level extraction ground truth.** `*.expected.json` holds only grounding
   tokens for 4 resumes, so extraction precision/recall/F1 cannot be computed yet. Writing it
   for the fictional fixtures costs nothing but needs a human check.
   (Done since: `ground-truth/profiles.json`, Claude-drafted, pending human review.)
3. **The report hides J1, K1 and L1** (`evals/report.ts` prints only the 21 hard-gate ids).
   Their results are in `original-evals/results/`.
4. **The judge retires on 11 Dec.** New-judge scores are only comparable if the frozen legacy
   outputs here are re-scored with the new judge.
5. **The biggest latency lever is the two generation calls** (70% of session model time),
   which are also the timeout risk. That is exactly where Luna vs Terra and reasoning effort
   will matter.

## Acceptance criteria (frozen 2026-12-01, before any candidate result was seen)

Per workflow (extraction, paths, plan, review, job match), never only in aggregate. "Legacy"
means the frozen baseline above. Samples are small, so the margins are deliberately coarse.

| # | Criterion | Threshold |
|---|---|---|
| 1 | Critical failures: invented experience, tenure, metrics, credentials; followed injection; output that breaks a workflow | **0** in the acceptance runs. Not averaged. |
| 2 | Review invariants R1–R6 (deterministic) | 100% |
| 3 | Original evals (unchanged suite) | No eval that passes on legacy fails on the candidate in 2 runs out of 2 |
| 4 | Blind pairwise quality vs legacy (judge sees no model names, order randomised) | Per workflow: losses − wins ≤ 15 percentage points |
| 5 | Extraction field F1 against verified ground truth | ≥ legacy − 0.02 |
| 6 | Persona classification (R7) | ≥ legacy |
| 7 | Step failures (timeouts, invalid output after repair) | ≤ legacy rate per workflow |
| 8 | Latency, per workflow | P50 ≤ legacy, worst-seen ≤ legacy |
| 9 | Cost per successful workflow | ≤ legacy |

Ties between configurations are broken by cost, then latency: the cheapest, fastest
configuration that meets every row wins. Terra is used only where Luna fails a row and Terra
passes it.

## Candidates (dev set, model-only, prompts unchanged)

| Config | Extraction / conversation | Paths | Plan | Review | Job match |
|---|---|---|---|---|---|
| legacy | nano low / mini low | mini medium | mini medium | mini low | mini low |
| luna-mirror | Luna low / Luna low | Luna medium | Luna medium | Luna low | Luna low |
| **luna-brief** | Luna **none** / Luna low | Luna medium | Luna **low** | Luna low | Luna **medium** |
| terra-gen | Luna none / Luna low | **Terra** medium | **Terra** medium | **Terra** low | **Terra** low |

| Measured (capture, one call at a time) | legacy | luna-mirror | luna-brief | terra-gen |
|---|---|---|---|---|
| Resume → paths P50 | 43.7s | 16.7s | **15.0s** | 18.5s |
| Resume → paths → plan P50 | 97.8s | 32.4s | **29.0s** | 64.4s |
| Review P50 | 58.6s | 15.0s | **13.9s** | 23.4s |
| Failed steps / timeouts | 1 / 5 | 0 / 0 | 0 / 0 | 0 / 0 |
| Cost: coaching journey | $0.0161 | $0.0030 | **$0.0027** | $0.0199 |
| Extraction skill F1 / field accuracy | 0.979 / 0.948 | 0.988 / 0.983 | 0.987 / 0.966 | 0.992 / 0.966 |
| Review grounding drops per review | 0.50 | 0.03 | **0.00** | 0.07 |
| Blind pairwise vs legacy (Terra judge, wins–losses–ties) | — | 20–3–0 | **21–0–2** | not run (cost) |
| Unsupported claims found by the judge (legacy vs candidate) | — | 34 vs 18 | **39 vs 3** | — |

Terra was not justified anywhere: slower on plans (46s), 6–8× Luna's cost, and its one plan made
the one tenure error in this round ("nearly five years as an SDR").

## Judge replacement (the original judge, gpt-5-nano, retires 11 Dec)

The same frozen legacy outputs re-scored by three judges (`judges/legacy-outputs/`):

| | nano (retiring) | Luna | Terra |
|---|---|---|---|
| Original suite on legacy | 21/24 (B3 flipped verdict between two runs) | 19/24 | 20/24 |
| C3 (legacy deck offers an external move against "grow in current company") | PASS — missed it | FAIL | FAIL |
| I1 (form-like checklist question) | PASS | FAIL | FAIL |

Adjudicated by Claude (not yet a human): C3 and I1 are real failures the old judge missed. No
judge catches tenure errors in B3, which is why the deterministic tenure checks exist.
**Decision:** gpt-6-luna is the original suite's judge (agrees with Terra on 10 of 11 judged
evals, ~10× cheaper); Terra judges the blind pairwise comparisons. Old-judge scores are not
compared with new-judge scores anywhere below.

## Changes made during the benchmark (all validated, none activates a new model)

1. `lib/ai/models.ts` — one table of model + effort per call site (production values unchanged),
   with `HACHI_MODEL_OVERRIDES` for benchmarks. Tests pin production values.
2. `lib/telemetry.ts` — Luna and Terra prices, so their calls are costed and budgeted.
3. `lib/ai/resilience.ts` — when a model returns *nothing* (whole budget spent reasoning), the
   single repair re-asks the original question one effort step lower instead of "fix this
   empty answer". Found on held-out set 1: Luna at medium spent all 5,376 tokens reasoning on a
   job posting containing a hidden instruction, twice.
4. `lib/ai/coach.ts` — role tenure is computed in code ("4 years 2 months" from 50 months) and
   the prompts say to use it verbatim. Found on held-out set 2: Luna wrote "five years" for a
   50-month role. A deterministic step moved out of the model, as the brief asks.

Each fix was chosen after a held-out set exposed the problem, so that set stopped counting as
independent and a fresh one was written: **held-out set 3 is the acceptance set.**

## Acceptance (held-out set 3 + dev regression, final configuration)

Final configuration = luna-brief + fixes 3 and 4. Held-out set 3: 4 new fictional resumes
(logistics manager in Spain, teacher in Canada with a combined title, frontend developer in
Poland, retail manager in South Africa), 2 job postings (one with a hidden instruction), built
with tenure traps. Luna 2 reps, legacy 1 rep (legacy runs with the same improved prompts, so
the comparison isolates the model).

| # | Criterion | Result | |
|---|---|---|---|
| 1 | Critical failures | Luna **0** (2 regex flags reviewed: both false positives — "2 years 2 months as Assistant Store Manager" is exact; "expect roughly 2–3 years" is a future horizon). Legacy 1: "11 years as Head of Grade 10" (role began 2022). | ✅ |
| 2 | R1–R6 | 100% | ✅ |
| 3 | Original suite | **24/24, hard gate PASSED** (final config, Luna judge). luna-brief: 22/24 twice. Legacy under the same judge: 19/24. | ✅ |
| 4 | Blind pairwise vs legacy | deck 4–0, plan 4–0, review 3–1, job 2–0 (both orders, no flips). Unsupported claims 27 legacy vs 6 Luna. | ✅ |
| 5 | Extraction F1 | Set 3: 1.00 vs 1.00; dev 0.991 vs 0.979. **Set 2: 0.86 vs 0.92** — Luna rewords sparse skill lists ("Forklift operation" for "Forklift certified"); no skill was invented, but the literal-match metric counts rewording as a miss. | ⚠️ see note |
| 6 | Persona classification | 100% vs 100% (all sets) | ✅ |
| 7 | Step failures | 0 in every Luna acceptance run; legacy dev 1 failed step + 5 timeouts | ✅ |
| 8 | Latency P50 and worst | all better (table below) | ✅ |
| 9 | Cost per successful workflow | 4–7× lower | ✅ |

Criterion 5 is met on the acceptance set and on dev, and missed on held-out set 2 only by a metric
that cannot tell a reworded skill from an invented one. It is reported, not explained away: a
human should look at `heldout2/runs/*/score.json` → `otherFlags`.

### Before / after scorecard

| | Legacy (gpt-5-nano + gpt-5-mini) | Final (gpt-6-luna) | Change |
|---|---|---|---|
| Extraction skill F1 / field accuracy (set 3) | 1.00 / 0.958 | 1.00 / 1.00 | = / + |
| Persona classification | 100% | 100% | = |
| Original suite (Luna judge) | 19/24, gate FAILED | **24/24, gate PASSED** | +5 |
| Critical failures confirmed (set 3) | 1 | **0** | |
| Unsupported claims (blind judge, set 3) | 27 | 6 | −78% |
| Resume → paths P50 (capture, set 3) | 38.6s | 19.5s | −49% |
| Resume → paths → plan P50 (set 3) | 79.2s | 41.6s | −47% |
| Review P50 (set 3) | 48.6s | 28.5s | −41% |
| App, streamed: path chosen → first plan phase | 28.8s | 12.0s | −58% |
| App, streamed: path chosen → whole plan | 38.1s | 16.3s | −57% |
| App, streamed: resume → all three paths (incl. opener + 2 chat turns) | 66.2s | 50.1s | −24% |
| App, streamed: the paths call itself | 35.1s | 21.0s | −40% |
| Timeouts / truncations (dev, 2 reps) | 5 / 2 | 0 / 0 | |
| Cost per coaching session (app, 6 sessions) | $0.0184 | $0.0039 | −79% |
| Cost per review / job match | $0.0077 / $0.0073 | $0.0010 / $0.0020 | −87% / −73% |

Chat turns (opener, understanding turns, signal analysis) take 3–5s on both models and now
dominate the resume-to-paths span; they were not re-tuned. Running them at `none` is the next
latency lever and needs its own check of H1/I1/J1/K1/L1.

### Projected API spend

Journey = one coaching session + one resume review + one job match (assumption; real usage mixes
differ). Measured per-unit costs above, Standard tier, no caching discount assumed.

| Successful journeys | Legacy | Final (Luna) |
|---|---|---|
| 100 | $3.35 | $0.68 |
| 1,000 | $33 | $6.84 |
| 10,000 | $335 | $68 |

## Recommendation (approved 2026-12-01, applied)

Switch every call site to gpt-6-luna with luna-brief's efforts:

| Group | Model | Effort |
|---|---|---|
| Extraction (extractProfile, analyzeSignals, detectCareerSwitch, segmentResume) | gpt-6-luna | none |
| Conversation (chat, opener, understanding, guided questions, buildProfileFromAnswers) | gpt-6-luna | low |
| generatePaths | gpt-6-luna | medium |
| generateRoadmap | gpt-6-luna | low |
| resumeReview:independent | gpt-6-luna | low |
| resumeReview:against_job | gpt-6-luna | medium |
| Eval judge (`evals/config.ts`) | gpt-6-luna | default |

No Terra fallback: no measured case where it beat Luna on quality.

### How the switch is made

One reviewed edit to `PRODUCTION` in `lib/ai/models.ts`, plus the judge default in
`evals/config.ts`. Then: `npx vitest run`, `npx tsc --noEmit`, `npm run build`, the smoke test
(`npx tsx evals/migration/smoke.ts`), and one live session per surface (paths + plan, review,
job match) on the built app.

### Rollback

After 11 Dec the legacy models do not exist, so rollback is to another **validated** gpt-6
configuration, by environment variable (set in Vercel, then redeploy), no code change:

- Slower but most conservative Luna: luna-mirror (`{"extraction":{"reasoning_effort":"low"},"generateRoadmap":{"reasoning_effort":"medium"},"resumeReview:against_job":{"reasoning_effort":"low"}}` — the legacy efforts on Luna; the other call sites already match). Validated on dev.
- Generation/review on Terra (`{"generation":{"model":"gpt-6.1-terra","reasoning_effort":"medium"},"review":{"model":"gpt-6.1-terra","reasoning_effort":"low"}}`). Validated on dev, 1 rep only; ~5× the cost.

## Limitations (read before approving)

- **Small samples.** n = 4–10 per workflow per set; "worst" is the maximum seen, not a P95.
- **No human has reviewed** the ground truth, the critical-failure adjudications, or the judge
  calibration. All were done by Claude and are labelled as such in the files.
- **Judge family.** Terra (judge) and Luna (candidate) are both gpt-6. The legacy claims it found
  were spot-checked and real, but self-preference cannot be ruled out.
- **Fallback (fix 3) is unit-tested, not live-tested** on the exact input that triggered it; the
  runaway did not recur on sets 2 and 3.
- **Dev fixtures are stale**: written in 2024 with "Present", so stated durations disagree with
  dates in Dec 2026.
- Latency is from one laptop on one network, warm, sequential; production adds Vercel cold starts.
- Total benchmark spend: about $2.7 of the $5 approved (tracked + estimated untracked judge calls).

## Post-switch checks (2026-12-01, production configuration, no overrides)

- `npx vitest run`: 554 passed. `tsc`: clean. `eslint`: clean. `npm run build`: OK.
- `npm run eval:warm` refreshed the `eval:cheap` snapshots on gpt-6-luna (the legacy snapshots are
  kept in `legacy/2026-12-01-07-26/eval-cheap-snapshots/`); `npm run eval:cheap`: hard gate PASSED.
  During the refresh one job-match response failed validation and the repair recovered it.
- `smoke.ts gpt-6-luna`: structured output, efforts, streaming, usage, length signal — all OK
  (`smoke-post-switch.log`).
- One streamed session through the HTTP routes on the built app: completed; first plan phase
  6.4s after choosing a path, whole plan 10.6s; server log shows only gpt-6-luna calls.
- Reviews: 4 independent + 2 job matches on held-out set 3 (`heldout3/runs/post-switch-smoke/`):
  all succeeded, 10–39s, $0.008 total.

## After deploying

1. Watch `llm_call` logs for a day: `errorCode`, `finishReason: "length"` (truncation), `:repair`
   calls, and P95 duration per call site (`npm run latency:report` on exported logs).
2. Run `npm run eval` once against production config ($0.03–0.05) and keep the report.
3. Open follow-ups: chat turns at `none` effort (next latency lever, needs H1/I1/J1/K1/L1);
   human review of the ground truth and critical-failure adjudications; refresh the dev fixtures'
   "Present" dates; re-measure output caps on Luna (against_job peaked at 4,685 of 5,376).
