import { describe, expect, it, vi } from 'vitest';
import { AppError, ClientApiError } from './errors';
import { isNdjson, ndjsonResponse, readNdjson } from './ndjson';

/* =====================================================================================
 * Delivering an answer in parts, end to end through a real Response.
 * ===================================================================================== */

describe('ndjson', () => {
  it('delivers each event in order, after a padding line Safari needs', async () => {
    const response = ndjsonResponse(async (send) => {
      send({ type: 'start' });
      send({ type: 'item', n: 1 });
      send({ type: 'final', ok: true });
    });
    expect(isNdjson(response)).toBe(true);
    const text = await response.clone().text();
    expect(text.indexOf('\n')).toBeGreaterThanOrEqual(1024);

    const events: unknown[] = [];
    await readNdjson(response, (e) => events.push(e));
    expect(events).toEqual([{ type: 'start' }, { type: 'item', n: 1 }, { type: 'final', ok: true }]);
  });

  it('turns a failure after the stream has started into an error event with the vetted copy', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const response = ndjsonResponse(async (send) => {
      send({ type: 'item', n: 1 });
      throw new AppError('UPSTREAM_TIMEOUT', { detail: 'internal detail that must not leak' });
    });
    const seen: unknown[] = [];
    const error = await readNdjson(response, (e) => seen.push(e)).catch((e) => e);
    expect(seen).toEqual([{ type: 'item', n: 1 }]);
    expect(error).toBeInstanceOf(ClientApiError);
    expect(error.code).toBe('UPSTREAM_TIMEOUT');
    expect(error.message).not.toMatch(/internal detail/);
  });

  it('treats a stream that ends without its final event as a dropped connection', async () => {
    const response = ndjsonResponse(async (send) => {
      send({ type: 'item', n: 1 });
    });
    const error = await readNdjson(response, () => {}).catch((e) => e);
    expect(error).toBeInstanceOf(ClientApiError);
    expect(error.code).toBe('UPSTREAM_ERROR');
  });

  it('reads an event split across network chunks', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const enc = new TextEncoder();
        controller.enqueue(enc.encode('{"type":"it'));
        controller.enqueue(enc.encode('em","n":2}\n{"type":"fi'));
        controller.enqueue(enc.encode('nal"}\n'));
        controller.close();
      },
    });
    const events: unknown[] = [];
    await readNdjson(new Response(body, { headers: { 'Content-Type': 'application/x-ndjson' } }), (e) => events.push(e));
    expect(events).toEqual([{ type: 'item', n: 2 }, { type: 'final' }]);
  });

  it('does not mistake a JSON response for a stream', () => {
    expect(isNdjson(new Response('{}', { headers: { 'Content-Type': 'application/json' } }))).toBe(false);
  });
});
