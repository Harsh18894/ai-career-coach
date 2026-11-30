import { ClientApiError, clientErrorFrom, toAppError, type ErrorCode } from './errors';

/* =====================================================================================
 * Newline-delimited JSON: how a long answer is delivered in parts.
 *
 * One JSON object per line, each with a `type`. The server writes events as they become
 * available; the client hands each to a callback as its line completes.
 *
 * Failures before the stream starts (rate limits, a bad request, a gate like "not ready yet")
 * stay ordinary JSON responses with their usual status, so every existing error path is
 * unchanged. A failure after the stream has started cannot change the 200 that was already
 * sent, so it arrives as a final `{ type: "error", error: { code, message } }` event carrying
 * the same vetted copy an error response would.
 * ===================================================================================== */

export const NDJSON_CONTENT_TYPE = 'application/x-ndjson';

/** Safari/WebKit holds back the first 1024 bytes of a streamed response (Next's streaming
 * guide), which would delay the first event; a whitespace line gets past it. Readers skip
 * blank lines. */
const SAFARI_PADDING = `${' '.repeat(1024)}\n`;

export type NdjsonSend = (event: { type: string } & Record<string, unknown>) => void;

/**
 * A streaming response whose body is written by `run`. Errors thrown by `run` become an error
 * event (logged the same way errorResponse logs them).
 */
export function ndjsonResponse(run: (send: NdjsonSend) => Promise<void>): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send: NdjsonSend = (event) => controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      controller.enqueue(encoder.encode(SAFARI_PADDING));
      try {
        await run(send);
      } catch (error) {
        const appError = toAppError(error);
        console.error(
          JSON.stringify({
            event: 'api_error',
            timestamp: new Date().toISOString(),
            code: appError.code,
            detail: appError.detail ?? appError.message,
            streamed: true,
          })
        );
        send({ type: 'error', ...appError.toBody() });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(body, {
    headers: {
      'Content-Type': `${NDJSON_CONTENT_TYPE}; charset=utf-8`,
      'Cache-Control': 'no-store, no-transform',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

/** Tolerates a response without headers (test doubles); anything not NDJSON is read as JSON. */
export function isNdjson(response: Response): boolean {
  return (response.headers?.get?.('Content-Type') ?? '').includes(NDJSON_CONTENT_TYPE);
}

/**
 * Reads an NDJSON response, calling `onEvent` for each event. An `error` event rejects with a
 * ClientApiError, as a failed JSON request would. A stream that ends without `final` is a
 * dropped connection: it rejects with UPSTREAM_ERROR so the caller's retry path runs.
 */
export async function readNdjson(
  response: Response,
  onEvent: (event: { type: string } & Record<string, unknown>) => void
): Promise<void> {
  const reader = response.body?.getReader();
  if (!reader) throw new ClientApiError(clientErrorFrom(null, 'UPSTREAM_ERROR'));
  const decoder = new TextDecoder();
  let buffer = '';
  let finished = false;

  const handle = (line: string) => {
    if (!line.trim()) return;
    let event: { type: string } & Record<string, unknown>;
    try {
      event = JSON.parse(line);
    } catch {
      return;
    }
    if (event.type === 'error') throw new ClientApiError(clientErrorFrom(event, 'UNKNOWN'));
    if (event.type === 'final') finished = true;
    onEvent(event);
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let newline = buffer.indexOf('\n');
      while (newline !== -1) {
        handle(buffer.slice(0, newline));
        buffer = buffer.slice(newline + 1);
        newline = buffer.indexOf('\n');
      }
    }
    handle(buffer + decoder.decode());
  } catch (error) {
    if (error instanceof ClientApiError) throw error;
    throw new ClientApiError(clientErrorFrom(null, 'UPSTREAM_ERROR' satisfies ErrorCode));
  }
  if (!finished) throw new ClientApiError(clientErrorFrom(null, 'UPSTREAM_ERROR'));
}
