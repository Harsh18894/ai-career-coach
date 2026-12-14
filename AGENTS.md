<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Roles

- **Claude Code** handles all implementation and all remediation of review findings: it writes code, commits, pushes feature branches and opens PRs, always under the repository owner's existing configured Git identity (see `CLAUDE.md`).
- **Codex** is the independent PR reviewer, and only that. It does not modify files, create commits, push branches, open or merge PRs, or change Git configuration. It never alters the repository owner's Git author or committer identity. To get a fix made, it reports a finding.

The rest of this file is for the PR reviewer. The reviewer-only limits above are not instructions to Claude Code, which follows `CLAUDE.md`.

# The system under review

Verified against the code. Don't assume anything not listed here exists.

- **Hachi**, a public, **unauthenticated** Next.js 16 (App Router) demo on Vercel. There are no user accounts and no backend database.
- **LLM:** OpenAI only (`lib/ai/client.ts`). `gpt-6-luna` at every call site, with model and reasoning effort per call site in `lib/ai/models.ts`.
- **User state** lives only in the browser. Session, plan progress and review history are in `localStorage`; the resume stash is in `sessionStorage`. The keys are in `lib/brand.ts` (`STORAGE_KEYS`).
- **Server state** is Upstash Redis only (`lib/redis.ts`):
  - rate-limit counters and the daily spend total;
  - the prepared-resume cache for review, with a 30-minute TTL (`lib/resume-review/prepared-cache.ts`).
- **No CI workflow** exists in the repo. The only gate is `.githooks/pre-commit` (`npm test` plus `npm run eval:cheap`), and it can be bypassed. Never assume checks ran unless the PR shows their output.

# Review guidelines

Flag a finding when the PR does any of the following.

## 1. Correctness and regressions
- Moves a decision that is enforced in code into a prompt, or trusts the model's self-assessment instead. Examples: `canRecommend` and the "nothing new" rule in `lib/state/conversation.ts`, and `lib/ai/roadmap-guards.ts`.
- Breaks the stage machine in `lib/state/conversation.ts` or contradicts `docs/conversation-flow.md`.
- Streams an item (NDJSON) before it passes its Zod schema, or commits client state before the `final` event (`lib/ai/structured-stream.ts`, `app/api/coach/route.ts`).
- Makes a README claim, `/privacy` claim or `docs/resume-review-rubric.md` claim untrue. The rubric is the source of truth for the review. If the privacy page and the code disagree, the page is the bug.

## 2. Security (the app has no auth by design)
- Adds a route that calls a model or makes an outbound fetch without both of these:
  - `enforceLimits` (`lib/rate-limit.ts`), directly or through a shared handler;
  - an entry in `lib/protected-routes.ts` (BotId).
- Reads a JSON body without `readJsonBody` (`lib/request-guard.ts`), or passes the raw body instead of the Zod-parsed data (`lib/ai/request-schemas.ts`). Parsed fields go straight into prompts.
- Treats the Origin check as authentication. The code says it is not.
- Weakens the SSRF guards in `lib/job-ingest/ssrf.ts`: https only, every resolved IP checked, re-checked on each redirect, at most 3 hops.
- Weakens prompt-injection handling. Resume, job description and chat text are untrusted; the review prompt fences them (`lib/resume-review/prompt.ts`).
- Adds a CSP origin, especially to `connect-src`, which is the exfiltration control (`next.config.ts`). Also flag a third-party script or a weakened security header.
- Exposes a secret to the client (only `NEXT_PUBLIC_*` may be), or reads an env var that is not documented in `.env.example`.

## 3. Privacy
- Logs user text (resume, job description, messages) instead of `redact`/`redactInline` (`lib/redact.ts`).
- Adds a free-text field to the analytics schemas (`app/api/events/route.ts` and siblings). Only enums, bounded integers and hostnames are allowed.
- Returns upstream or internal error text to the client instead of going through `errorResponse` (`lib/api-response.ts`).
- Stores or retains resume data in a new place or for longer, or sends it to a new third party, without updating `app/privacy/page.tsx`.

## 4. API cost, rate limits, retries, duplicates
- Adds retries beyond the single retry and single repair attempt in `lib/ai/resilience.ts`, retries 4xx errors, or adds client-side auto-retry loops.
- Adds a model call to a hot path (each chat turn, opener), or duplicates a call that could be reused.
- Lets a request be sent twice, for example on double-submit or concurrent sends. `ChatWindow` concurrent sends are already logged (`docs/follow-ups.md` #2); see "Known issues" below.
- Introduces a model id with no entry in `MODEL_PRICING` (`lib/telemetry.ts`). It would be costed at $0, so the daily budget stops counting it.
- Adds a caller-controlled size with no bound in `lib/limits.ts`.
- Changes the failure behaviour of Redis, the rate limiter, the spend cap or BotId. Tell existing intentional behaviour apart from new risk:
  - **Existing, intentional (not a finding by itself):**
    - With no Upstash variables set, limits and the budget are skipped after one startup warning.
    - Each Redis command times out after 1.5s, and a circuit breaker then skips Redis for 60s, failing open meanwhile (`lib/redis.ts`).
    - BotId fails open when it is unavailable, logging `bot_check_degraded`, and fails closed on a bot classification (`lib/bot-protection.ts`).
    - The per-session caps key off a client-supplied id; the per-IP limits and the daily budget are what bound a determined caller.
  - **Flag, usually P0 or P1:**
    - Anything that enables uncontrolled OpenAI spend.
    - Anything that weakens abuse prevention: raised or removed limits, a fail-closed path turned fail-open, a wider or longer fail-open window, or a shorter Redis timeout or breaker.
    - Anything that bypasses a safeguard that is available. Examples: a cost route that skips `enforceLimits` or BotId; spend not recorded toward the daily budget; a model call made before the limit check; a new code path that treats a misconfiguration as "unconfigured".

## 5. LLM prompts, model config, structured output
- Changes a model or effort anywhere except `PRODUCTION` in `lib/ai/models.ts`, or changes a default without benchmark or eval evidence.
- Changes output caps (`lib/ai/output-limits.ts`, which cover reasoning plus output) or timeouts (`TIMEOUTS` in `lib/ai/resilience.ts`) without keeping them consistent with each other and with the route's `maxDuration`.
- Changes a schema in a way strict structured output can't express, or uses model output without `safeParse`.
- Weakens post-validation in `lib/resume-review/post-validate.ts`. Its rules: no fabricated numbers, no invented work, verbatim quotes, and links only by registry id (`opportunity-platforms.ts`).
- Changes a prompt or `analyzeSignals` without results for the affected evals. `analyzeSignals` feeds `canRecommend`, so it affects C3, E1 and H1.

## 6. Performance and latency
- Adds sequential model calls where parallel or streamed calls are possible.
- Makes `/`, `/about` or `/review` dynamic, for example with middleware, `headers()` or `cookies()`.
- Pulls server-only modules into client bundles. `lib/errors.ts` and `lib/limits.ts` are imported by the client.

## 7. Data integrity and backward compatibility
- Changes a stored browser shape without still reading old data, or discarding it safely. The shapes: `ConversationState`, plan progress (stored per version), review history.
- Renames a key in `STORAGE_KEYS` or a Redis key prefix, which orphans existing data.
- Changes the API request schema or NDJSON event types in a way that breaks a tab still running the previous client.
- Edits frozen eval fixtures (`evals/fixtures/resumes/`) or committed snapshots so that evals pass.

## 8. Error handling and fallbacks
- Throws outside the `AppError` taxonomy (`lib/errors.ts`), or a route's error path doesn't end in `errorResponse`.
- Lets telemetry, analytics or other fire-and-forget beacons fail a user's session.
- Breaks a documented fallback, such as re-parsing the resume when Redis is unavailable, or the failed job-URL fetch dropping into the paste field.

## 9. Tests and AI evaluation coverage
- Changes behaviour with no unit test (`npm test`).
- Changes a prompt or model with no eval results. `eval:cheap` skips judged evals, so live `npm run eval` results are needed for those.
- Lowers an eval threshold, removes an id from `REQUIRED_EVAL_IDS` (`evals/report.ts`) or skips a test to get a pass.
- Lint failures (`npm run lint`) and broken platform links (`npm run check:platform-links`) are findings too.

## 10. Production deployment risks
- Changes `pdf-parse` or `pdfjs-dist` without keeping `serverExternalPackages` and `outputFileTracingIncludes` in sync (`next.config.ts`). Those breaks only show up when deployed.
- Adds a required env var without updating `.env.example` and the README.
- Breaks the assumptions behind BotId (Vercel plus OIDC), the `vercel.json` cron, or `CRON_SECRET`.
- Relies on an invalid `HACHI_MODEL_OVERRIDES`, which throws on the first model call.

# Intentional decisions and known issues

- **Intentional design decisions are not blanket exemptions.** Several trade-offs are documented on purpose:
  - no authentication;
  - fail-open limits;
  - `'unsafe-inline'` in `script-src` (`next.config.ts`);
  - the Origin check being a speed bump only;
  - a parsed resume held in Redis for up to 30 minutes.

  Don't report the decision itself. Do report a change that raises the risk it carries: wider exposure, longer retention, more spend, fewer compensating controls, or a decision applied where its stated reasoning doesn't hold.
- **Known issues** are listed in `docs/follow-ups.md`. Don't report one again unless the PR does one of these:
  - makes it more severe or more likely;
  - spreads it to more code paths or users;
  - removes or weakens a mitigation that exists.

  When one of these applies, cite the follow-up number and say what changed.

# Review quality

- Report actionable defects that this PR introduces. Report a pre-existing issue only if the PR makes it worse.
- Don't report speculative findings, style nits or cosmetic suggestions.
- Label the evidence behind each finding as one of these:
  - **Verified**: from test, lint, build or eval output, or a reproduction, shown in the PR or its checks.
  - **Static inspection**: read from the code. Cite the lines and the path through them.
  - **Assumption**: anything not confirmed. Examples: runtime configuration, Vercel or Upstash settings, model behaviour, code outside the diff that wasn't read.

  A finding that rests mainly on an assumption is speculative and isn't reported. A finding may still name an assumption it relies on, as long as it says so.
- Give each finding a severity:
  - **P0**: an outage, a security breach, a leak of personal data or unbounded spend.
  - **P1**: broken core flow, a regression in a gated eval behaviour, or a cost or privacy control weakened.
  - **P2**: a real bug in an edge case or secondary flow, or missing required tests or evals.
  - **P3**: a minor defect with low impact.
- For each finding give: **severity, file:line, failure scenario** (concrete input or state leading to the wrong result), **impact** and a **suggested fix**.
- Never fabricate or infer test, lint, build or eval results. Cite only output shown in the PR. If evidence is missing, say it is missing.
