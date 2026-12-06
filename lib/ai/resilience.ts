import type OpenAI from 'openai';
import type { z } from 'zod';
import { AppError, classifyUpstreamError, isRetryableUpstream, toAppError } from '../errors';
import { trackedCompletion, trackedStream } from '../telemetry';
import { maxCompletionTokensFor } from './output-limits';
import { zodResponseFormat } from 'openai/helpers/zod';
import { redactInline } from '../redact';

/* =====================================================================================
 * Timeout, one bounded retry, and one structured-output repair attempt.
 *
 * Sits between lib/ai/coach.ts and lib/telemetry.ts: telemetry stays the innermost layer so
 * every HTTP attempt produces its own log line (a retried call logs twice, which is what you
 * want when reading the logs back).
 *
 * Deliberate limits:
 *  - Exactly ONE retry. Never a loop. A demo that fails fast is better than one that burns
 *    the daily budget grinding on a persistent fault.
 *  - Exactly ONE repair attempt on a schema violation, then INVALID_OUTPUT.
 *  - 400-class errors are never retried — those are our bug, and retrying hides them.
 * ===================================================================================== */

/**
 * Measured, not guessed (on gpt-5, before the Dec 2026 switch to gpt-6-luna, which is faster on
 * every call site — so these ceilings are now generous): the gpt-5 family spends most of its output budget on reasoning
 * tokens, and structured extraction is the slowest thing here — observed extractProfile runs
 * took 27s and 30s, so an even 30s ceiling times out on a healthy call.
 *
 * Note the interaction with the routes' `maxDuration = 60`: a call that times out and is
 * retried can exceed the platform's own function ceiling, in which case the request is
 * terminated and the client surfaces UPSTREAM_TIMEOUT with a Retry button. That is the
 * intended degradation, not a fault — but it is why these values are not raised further.
 */
export const TIMEOUTS = {
  /** Every call except the heavier extraction/generation calls below. */
  default: 45_000,
  /** Roadmap generation writes a phased, week-by-week plan and legitimately runs long. */
  roadmap: 60_000,
  /** Resume segmentation (lib/resume-review/segment.ts) extracts a much larger structured
   * shape than extractProfile — contact, every role's bullets, education, projects, skills,
   * plus per-role/education judgement flags — and measurably needs more time than the 45s
   * default; observed timing it out even after the one retry at that ceiling. */
  segmentation: 60_000,
  /**
   * The two resume-review calls. Sized from what the call is ALLOWED to produce, not from a
   * typical run: the output ceilings are 5,504 (independent) and 5,376 (against a job) tokens
   * (output-limits.ts), and the slowest measured throughput on these calls is ~75 tokens/s,
   * so a legitimate maximum-length review needs ~74s. These calls used to borrow the 60s
   * roadmap timeout, which cut off exactly the longer reviews: a senior resume against a job
   * timed out at 60.0s twice in a row, and an independent review was measured finishing at
   * 58.3s. 110s leaves ~50% headroom for slow periods and, with one repair attempt, still fits
   * inside the review routes' maxDuration of 300.
   */
  review: 110_000,
} as const;

/** Slowest output rate measured on the long gpt-5-mini calls, in tokens per second (gpt-6-luna
 * is faster, so this stays the conservative bound). Used to
 * check that a timeout can cover the output ceiling it is paired with (resilience.test.ts). */
export const SLOWEST_MEASURED_TOKENS_PER_SECOND = 75;

const RETRY_BASE_DELAY_MS = 500;
const RETRY_JITTER_MS = 400;

/** Jittered so simultaneous failures from many clients don't retry in lockstep. */
function backoffDelayMs(): number {
  return RETRY_BASE_DELAY_MS + Math.floor(Math.random() * RETRY_JITTER_MS);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Runs `attempt`, retrying at most once on a transient upstream failure.
 * Non-transient failures propagate immediately.
 */
export async function withSingleRetry<T>(
  attempt: () => Promise<T>,
  label: string,
  { retryOnTimeout = true }: { retryOnTimeout?: boolean } = {}
): Promise<T> {
  try {
    return await attempt();
  } catch (error) {
    if (!isRetryableUpstream(error)) throw toAppError(error);
    // On a call that is long by nature, a timeout says the work is long, not that the network
    // blipped: the retry repeats the same minute-plus generation from the start and times out
    // the same way, doubling the wait before the person sees an error.
    if (!retryOnTimeout && classifyUpstreamError(error) === 'UPSTREAM_TIMEOUT') {
      console.error(`[resilience] ${label} timed out; not retrying a timeout on this call.`);
      throw toAppError(error);
    }

    const delay = backoffDelayMs();
    console.warn(
      `[resilience] ${label} failed with a transient error; retrying once in ${delay}ms.`,
      error instanceof Error ? error.message : error
    );
    await sleep(delay);

    try {
      return await attempt();
    } catch (retryError) {
      console.error(
        `[resilience] ${label} failed again after retry; giving up.`,
        retryError instanceof Error ? retryError.message : retryError
      );
      throw toAppError(retryError);
    }
  }
}

/* =====================================================================================
 * Structured (JSON) completions
 * ===================================================================================== */

type StructuredOptions<TSchema extends z.ZodType> = {
  /** Coach function name, for telemetry and logs. */
  call: string;
  schema: TSchema;
  timeoutMs?: number;
  /**
   * Inspects the raw parsed JSON before validation. Return true to abandon validation and
   * resolve to null — used by extractProfile's `hasSufficientInfo: false` escape hatch, which
   * is a legitimate outcome rather than a failure.
   */
  bailIf?: (raw: unknown) => boolean;
  /**
   * Whether a timeout gets the one retry. Default true. Set false on calls whose timeout is
   * sized to their own maximum output, where hitting it means the work is long, not flaky —
   * 429s, 5xx and dropped connections are still retried.
   */
  retryOnTimeout?: boolean;
};

/**
 * Applies the call site's measured output ceiling.
 *
 * Applied HERE rather than at the call sites, for two reasons. A cap written inline is a magic
 * number nobody can trace back to a measurement, and — more practically — every model call in
 * this app already routes through this module, so doing it here means a new call site cannot
 * quietly ship without one. An explicit max_completion_tokens already on the params wins, so a
 * caller with a genuine reason can still override.
 */
/**
 * Turns the caller's Zod schema into a STRICT structured-output response format.
 *
 * Before this, every structured call used `response_format: { type: 'json_object' }` — JSON
 * mode, which guarantees syntactically valid JSON and nothing else. The model could and did
 * return valid JSON with a missing field or a wrong enum, which failed Zod validation, burned a
 * repair round trip (measured at 19-25s on generatePaths), and occasionally failed twice and
 * surfaced as INVALID_OUTPUT to the user.
 *
 * Strict mode makes the schema a constraint on decoding rather than a request in a prompt, so
 * that class of failure stops being possible. The repair path below is deliberately KEPT: it
 * costs nothing when it never fires, and it still covers a refusal or a truncation.
 *
 * Falls back to JSON mode if a schema cannot be expressed strictly (unions of differing shapes,
 * unsupported types). That degrades to exactly the previous behaviour rather than throwing —
 * a schema this cannot express is a reason to keep working, not to fail the request.
 */
export function strictResponseFormat(
  schema: z.ZodType,
  call: string
): OpenAI.Chat.Completions.ChatCompletionCreateParams['response_format'] {
  try {
    return zodResponseFormat(schema, 'result');
  } catch (error) {
    if (!warnedSchemas.has(call)) {
      warnedSchemas.add(call);
      console.warn(
        `[resilience] ${call}: schema could not be expressed as strict structured output; ` +
          `falling back to JSON mode. ${error instanceof Error ? error.message : String(error)}`
      );
    }
    return { type: 'json_object' };
  }
}

const warnedSchemas = new Set<string>();

export function withOutputLimit<T extends { max_completion_tokens?: number | null }>(params: T, call: string): T {
  if (params.max_completion_tokens != null) return params;
  const limit = maxCompletionTokensFor(call);
  return limit === undefined ? params : { ...params, max_completion_tokens: limit };
}

export async function structuredCompletion<TSchema extends z.ZodType>(
  openai: OpenAI,
  params: OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming,
  options: StructuredOptions<TSchema> & { bailIf: (raw: unknown) => boolean }
): Promise<z.infer<TSchema> | null>;
export async function structuredCompletion<TSchema extends z.ZodType>(
  openai: OpenAI,
  params: OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming,
  options: StructuredOptions<TSchema>
): Promise<z.infer<TSchema>>;
/**
 * Timeout + one retry + JSON parse + schema validation + one repair attempt.
 *
 * The repair re-sends the original messages with the model's own bad output and the exact
 * validation errors appended, asking for a corrected object. That is a genuinely different
 * prompt, so it is worth one shot — unlike a blind retry, which would likely reproduce the
 * same malformed output.
 */
export async function structuredCompletion<TSchema extends z.ZodType>(
  openai: OpenAI,
  params: OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming,
  options: StructuredOptions<TSchema>
): Promise<z.infer<TSchema> | null> {
  const { call, schema, timeoutMs = TIMEOUTS.default, bailIf, retryOnTimeout = true } = options;

  const requestOptions = {
    timeout: timeoutMs,
    // The SDK retries twice by default. Disabled so "one retry" means one, and so the retry
    // that does happen is the one that gets logged and counted here.
    maxRetries: 0,
  };

  const rawText = await withSingleRetry(async () => {
    const response = await trackedCompletion(
      openai,
      withOutputLimit({ ...params, response_format: strictResponseFormat(schema, call) }, call),
      call,
      requestOptions
    );
    return response.choices[0]?.message?.content || '{}';
  }, call, { retryOnTimeout });

  // bailIf is checked against the raw JSON BEFORE schema validation, not just on a validation
  // failure: a legitimate "I have nothing to extract" response (e.g. extractProfile's
  // hasSufficientInfo: false) is typically filled out with syntactically valid empty defaults
  // (0, "unknown", []) precisely because the prompt tells the model those fields "will be
  // ignored" — which means they satisfy the schema's types and would validate successfully.
  // Checking bailIf only after a validation failure would then never fire for exactly the
  // case it exists to catch.
  let earlyRawJson: unknown;
  try {
    earlyRawJson = JSON.parse(rawText);
  } catch {
    earlyRawJson = undefined;
  }
  if (bailIf && earlyRawJson !== undefined && bailIf(earlyRawJson)) return null;

  const firstParse = parseAndValidate(rawText, schema);
  if (firstParse.ok) return firstParse.value;

  console.warn(
    `[resilience] ${call} returned output that failed validation; attempting one repair. Issues: ${firstParse.issues}`
  );

  const repairedText = await requestRepair(openai, params, call, rawText, firstParse.issues, requestOptions, retryOnTimeout);

  const secondParse = parseAndValidate(repairedText, schema);
  if (secondParse.ok) {
    console.warn(`[resilience] ${call} repair succeeded on the second attempt.`);
    return secondParse.value;
  }

  if (bailIf && secondParse.rawJson !== undefined && bailIf(secondParse.rawJson)) return null;

  console.error(
    `[resilience] ${call} failed validation twice; giving up. Second-attempt issues: ${secondParse.issues}`
  );
  throw new AppError('INVALID_OUTPUT', {
    detail: `${call}: schema validation failed on both the initial and repaired responses.`,
  });
}

/**
 * One repair round trip: the original request, the model's rejected output, and the exact
 * validation errors, asking for the same content corrected. Shared by structuredCompletion and
 * the streaming variant (structured-stream.ts), which both end in the same place when the
 * output does not validate.
 */
export async function requestRepair(
  openai: OpenAI,
  params: OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming,
  call: string,
  rawText: string,
  issues: string,
  requestOptions: { timeout?: number; maxRetries?: number },
  retryOnTimeout = true
): Promise<string> {
  // Nothing came back: the model spent its whole output budget reasoning (finish_reason
  // "length" with zero visible tokens). There is no output to correct, and repeating the request
  // at the same effort repeats the runaway. Measured on gpt-6-luna at medium effort: a job match
  // used all 5,376 tokens on reasoning, twice. So ask the original question again one effort step
  // lower — when there is a lower step; otherwise this falls through to the ordinary repair.
  const stripped = rawText.trim();
  const lowerEffort = STEP_DOWN[params.reasoning_effort ?? ''];
  const repairParams: OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming =
    (!stripped || stripped === '{}') && lowerEffort
      ? { ...params, reasoning_effort: lowerEffort }
      : {
          ...params,
          messages: [
            ...params.messages,
            { role: 'assistant', content: rawText },
            {
              role: 'user',
              content:
                'That response did not match the required schema and was rejected by validation.\n\n' +
                `Validation errors:\n${issues}\n\n` +
                'Return the SAME content corrected to satisfy every requirement above. ' +
                'Output a single valid JSON object and nothing else — no commentary, no code fences.',
            },
          ],
        };

  return withSingleRetry(async () => {
    const response = await trackedCompletion(openai, withOutputLimit(repairParams, `${call}:repair`), `${call}:repair`, requestOptions);
    return response.choices[0]?.message?.content || '{}';
  }, `${call}:repair`, { retryOnTimeout });
}

/** One reasoning-effort step down for an empty response. Floored at 'low': 'none' turns reasoning
 * off entirely, and some models (the gpt-5 family, a possible override) reject it. */
const STEP_DOWN: Record<string, 'low' | 'medium' | 'high'> = { medium: 'low', high: 'medium', xhigh: 'high' };

type ParseResult<T> =
  | { ok: true; value: T; rawJson: unknown }
  | { ok: false; issues: string; rawJson: unknown | undefined };

/**
 * Where JSON.parse gave up, without any of the text. Its error message can quote a few
 * characters of the reply ('Unexpected token \'x\', "…" is not valid JSON'), so only the
 * position (or "it ended early") is kept.
 */
function jsonFailurePoint(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const position = /position (\d+)/.exec(message)?.[1];
  if (position) return `parsing failed at character ${position}`;
  if (/end of (JSON )?input|Unterminated/i.test(message)) return 'it ends before the JSON is complete';
  return 'it could not be parsed';
}

/**
 * JSON.parse and schema validation share a failure path: both mean "unusable output".
 *
 * `issues` is logged (resilience.ts, structured-stream.ts) and sent back in the repair prompt, so
 * it never contains any of the model's reply, which can echo the resume: broken JSON is described
 * by length, fingerprint and failure point (lib/redact.ts). Schema issues are field paths and
 * zod's own messages.
 */
export function parseAndValidate<TSchema extends z.ZodType>(
  text: string,
  schema: TSchema
): ParseResult<z.infer<TSchema>> {
  let rawJson: unknown;
  try {
    rawJson = JSON.parse(text);
  } catch (error) {
    return {
      ok: false,
      issues: `Response was not valid JSON ${redactInline(text)}: ${jsonFailurePoint(error)}.`,
      rawJson: undefined,
    };
  }

  const result = schema.safeParse(rawJson);
  if (result.success) return { ok: true, value: result.data, rawJson };

  return { ok: false, issues: formatIssues(result.error), rawJson };
}

/** Compact, model-readable rendering of the validation failures. */
function formatIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => {
      const path = issue.path.length ? issue.path.join('.') : '(root)';
      return `- ${path}: ${issue.message}`;
    })
    .join('\n');
}

/* =====================================================================================
 * Streaming completions
 * ===================================================================================== */

/**
 * Timeout + one retry on ESTABLISHING the stream only.
 *
 * A failure after the first token cannot be retried here: the client is already rendering
 * that text, so a silent re-run would duplicate or contradict what the user is reading. Those
 * failures surface to the client, which keeps the partial text and offers an explicit Retry.
 */
export async function resilientStream(
  openai: OpenAI,
  params: OpenAI.Chat.Completions.ChatCompletionCreateParamsStreaming,
  call: string,
  timeoutMs: number = TIMEOUTS.default
): Promise<AsyncIterable<OpenAI.Chat.Completions.ChatCompletionChunk>> {
  return withSingleRetry(
    () => trackedStream(openai, withOutputLimit(params, call), call, { timeout: timeoutMs, maxRetries: 0 }),
    call
  );
}
