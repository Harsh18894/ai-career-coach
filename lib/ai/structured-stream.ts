import type OpenAI from 'openai';
import type { z } from 'zod';
import { partialParse } from 'openai/_vendor/partial-json-parser/parser.mjs';
import { AppError, toAppError } from '../errors';
import { trackedStream } from '../telemetry';
import { parseAndValidate, requestRepair, strictResponseFormat, withOutputLimit, withSingleRetry } from './resilience';

/* =====================================================================================
 * Structured output, streamed — so the person sees each part of a long answer as it is
 * written instead of nothing for half a minute.
 *
 * Every long wait in this app is the model writing (~75-100 tokens/s): a review, a path deck,
 * a plan. structuredCompletion waits for the whole object; this yields a partial parse of the
 * object after every chunk, and the caller decides which parts are finished and safe to show
 * (see completeItems). The final object is validated exactly as structuredCompletion does it,
 * with the same single repair attempt, so the end state is identical — only the waiting changes.
 *
 * Timeouts are about silence, not length. The SDK's own timeout stops at the response headers,
 * which arrive at once; the body is unbounded. So two deadlines here:
 *   firstContentMs  nothing visible yet (reasoning) — the call is stuck, not long
 *   idleMs          visible output stopped mid-answer
 * A long answer that keeps arriving is never cut off for being long: its length is bounded by
 * the call's output ceiling, and the route's maxDuration bounds the rest.
 * ===================================================================================== */

export const STREAM_DEADLINES = {
  /** Reasoning happens before the first visible token. Measured: gpt-5-mini at medium effort
   * ~15-20s; gpt-6-luna (Dec 2026) 15.3s median for generatePaths at medium, 7.9s for
   * generateRoadmap at low, ~23s for the job comparison at medium. */
  firstContentMs: 45_000,
  /** Between visible chunks. Normal gaps are milliseconds. */
  idleMs: 20_000,
} as const;

export type StructuredStreamOptions<TSchema extends z.ZodType> = {
  call: string;
  schema: TSchema;
  firstContentMs?: number;
  idleMs?: number;
};

/**
 * Yields a partial parse of the object after each chunk of visible output, and returns the final,
 * validated object. Throws an AppError on failure (UPSTREAM_TIMEOUT for a silent stream,
 * INVALID_OUTPUT when the result fails validation even after one repair).
 */
export async function* streamStructured<TSchema extends z.ZodType>(
  openai: OpenAI,
  params: OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming,
  options: StructuredStreamOptions<TSchema>
): AsyncGenerator<unknown, z.infer<TSchema>, void> {
  const { call, schema, firstContentMs = STREAM_DEADLINES.firstContentMs, idleMs = STREAM_DEADLINES.idleMs } = options;

  const controller = new AbortController();
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const arm = (ms: number) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, ms);
  };

  const streamParams = {
    ...withOutputLimit({ ...params, response_format: strictResponseFormat(schema, call) }, call),
    stream: true as const,
  } as OpenAI.Chat.Completions.ChatCompletionCreateParamsStreaming;

  let text = '';
  arm(firstContentMs);
  try {
    // Establishing the stream gets the usual one retry. Once text is flowing, a failure surfaces
    // instead: the person may already be reading parts of this answer.
    const stream = await withSingleRetry(
      () => trackedStream(openai, streamParams, call, { timeout: firstContentMs, maxRetries: 0, signal: controller.signal }),
      call,
      { retryOnTimeout: false }
    );

    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta?.content;
      if (!delta) continue;
      arm(idleMs);
      text += delta;
      let partial: unknown;
      try {
        partial = partialParse(text);
      } catch {
        continue; // mid-token (e.g. inside a number); the next chunk will parse
      }
      yield partial;
    }
  } catch (error) {
    if (timedOut) {
      throw new AppError('UPSTREAM_TIMEOUT', {
        detail: `${call}: no ${text ? 'further ' : ''}output within ${text ? idleMs : firstContentMs}ms.`,
      });
    }
    throw toAppError(error);
  } finally {
    if (timer) clearTimeout(timer);
  }

  const first = parseAndValidate(text, schema);
  if (first.ok) return first.value;

  console.warn(`[structured-stream] ${call} output failed validation; attempting one repair. Issues: ${first.issues}`);
  const repaired = parseAndValidate(
    await requestRepair(openai, params, call, text, first.issues, { timeout: firstContentMs + 60_000, maxRetries: 0 }, false),
    schema
  );
  if (repaired.ok) return repaired.value;
  throw new AppError('INVALID_OUTPUT', {
    detail: `${call}: schema validation failed on both the streamed and repaired responses.`,
  });
}

/**
 * The finished elements of an array that is still being written. While the stream is open,
 * the last element may be cut off mid-string by the partial parse, so it is withheld until a
 * later element starts (proving it closed) or the stream ends.
 */
export function completeItems<T = unknown>(value: unknown, ended: boolean): T[] {
  if (!Array.isArray(value)) return [];
  return (ended ? value : value.slice(0, -1)) as T[];
}

/**
 * Whether a field of a streamed object is finished: structured outputs are written in schema
 * order, so a field is complete once the next field has started (or the stream has ended).
 */
export function isFieldComplete(partial: unknown, nextKey: string, ended: boolean): boolean {
  return ended || (typeof partial === 'object' && partial !== null && nextKey in partial);
}

/**
 * Runs a structured stream to completion, handing each partial snapshot to `onPartial`, and
 * resolves with the final validated object. For call sites that take an optional callback
 * rather than exposing a generator.
 */
export async function drainStructured<T>(
  stream: AsyncGenerator<unknown, T, void>,
  onPartial: (partial: unknown) => void
): Promise<T> {
  while (true) {
    const next = await stream.next();
    if (next.done) return next.value;
    onPartial(next.value);
  }
}
