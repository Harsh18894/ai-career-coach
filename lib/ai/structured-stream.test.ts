import { describe, expect, it, vi } from 'vitest';
import type OpenAI from 'openai';
import { z } from 'zod';
import { completeItems, drainStructured, isFieldComplete, streamStructured } from './structured-stream';
import { AppError } from '../errors';

/* =====================================================================================
 * Streamed structured output. The OpenAI client is always a mock here.
 * ===================================================================================== */

const Schema = z.object({ title: z.string(), items: z.array(z.object({ n: z.number(), label: z.string() })) });
const PARAMS = { model: 'gpt-6-luna', messages: [{ role: 'user' as const, content: 'hello' }] };

function chunk(content: string) {
  return { choices: [{ delta: { content }, finish_reason: null }] };
}

/** A client whose streaming create() yields `pieces` as visible content, then usage. `gapMs`
 * pauses before each piece; `create` is the non-streaming path used by the repair. */
function mockClient(pieces: string[], { gapMs = 0, repair }: { gapMs?: number; repair?: string } = {}) {
  const create = vi.fn(async (params: { stream?: boolean }, options?: { signal?: AbortSignal }) => {
    if (!params.stream) return { choices: [{ message: { content: repair ?? '{}' } }], usage: { prompt_tokens: 1, completion_tokens: 1 } };
    return (async function* () {
      for (const piece of pieces) {
        if (gapMs) {
          await new Promise((resolve, reject) => {
            const t = setTimeout(resolve, gapMs);
            options?.signal?.addEventListener('abort', () => {
              clearTimeout(t);
              reject(Object.assign(new Error('Request was aborted.'), { name: 'AbortError' }));
            });
          });
        }
        yield chunk(piece);
      }
      yield { choices: [], usage: { prompt_tokens: 10, completion_tokens: 5 } };
    })();
  });
  return { client: { chat: { completions: { create } } } as unknown as OpenAI, create };
}

const FULL = '{"title":"Plan","items":[{"n":1,"label":"one"},{"n":2,"label":"two"}]}';

describe('completeItems', () => {
  it('withholds the last element while the stream is open, since it may be cut off', () => {
    expect(completeItems([{ a: 1 }, { a: 2 }], false)).toEqual([{ a: 1 }]);
    expect(completeItems([{ a: 1 }, { a: 2 }], true)).toEqual([{ a: 1 }, { a: 2 }]);
  });

  it('treats anything that is not an array as nothing yet', () => {
    expect(completeItems(undefined, false)).toEqual([]);
    expect(completeItems('x', true)).toEqual([]);
  });
});

describe('isFieldComplete', () => {
  it('calls a field finished once the next field has started, or the stream has ended', () => {
    expect(isFieldComplete({ title: 'Pl' }, 'items', false)).toBe(false);
    expect(isFieldComplete({ title: 'Plan', items: [] }, 'items', false)).toBe(true);
    expect(isFieldComplete({ title: 'Plan' }, 'items', true)).toBe(true);
  });
});

describe('streamStructured', () => {
  it('yields partial objects as text arrives and returns the validated whole', async () => {
    const pieces = [FULL.slice(0, 20), FULL.slice(20, 45), FULL.slice(45)];
    const { client } = mockClient(pieces);
    const partials: unknown[] = [];
    const result = await drainStructured(streamStructured(client, PARAMS, { call: 'test', schema: Schema }), (p) => partials.push(p));
    expect(result).toEqual(JSON.parse(FULL));
    expect(partials.length).toBe(3);
    expect(partials[0]).toMatchObject({ title: 'Plan' });
  });

  it('asks for the stream with the call’s strict schema', async () => {
    const { client, create } = mockClient([FULL]);
    await drainStructured(streamStructured(client, PARAMS, { call: 'test', schema: Schema }), () => {});
    const sent = create.mock.calls[0][0] as { stream: boolean; response_format: { type: string } };
    expect(sent.stream).toBe(true);
    expect(sent.response_format.type).toBe('json_schema');
  });

  it('repairs once when the finished text does not validate, as the buffered call does', async () => {
    const { client, create } = mockClient(['{"title":"Plan","items":[{"n":"one"}]}'], { repair: FULL });
    const result = await drainStructured(streamStructured(client, PARAMS, { call: 'test', schema: Schema }), () => {});
    expect(result).toEqual(JSON.parse(FULL));
    expect(create).toHaveBeenCalledTimes(2);
  });

  it('fails with INVALID_OUTPUT when the repair does not validate either', async () => {
    const { client } = mockClient(['{"title":1}'], { repair: '{"title":2}' });
    await expect(drainStructured(streamStructured(client, PARAMS, { call: 'test', schema: Schema }), () => {})).rejects.toMatchObject({
      code: 'INVALID_OUTPUT',
    });
  });

  it('times out on silence, not on length: a stalled stream fails, a long one that keeps arriving does not', async () => {
    const stalled = mockClient([FULL.slice(0, 10), FULL.slice(10)], { gapMs: 80 });
    await expect(
      drainStructured(streamStructured(stalled.client, PARAMS, { call: 'test', schema: Schema, firstContentMs: 30, idleMs: 30 }), () => {})
    ).rejects.toMatchObject({ code: 'UPSTREAM_TIMEOUT' });

    const steady = mockClient(FULL.match(/.{1,6}/g)!, { gapMs: 10 });
    // ~13 pieces × 10ms ≈ 130ms in total, far past each 40ms deadline, but never silent that long.
    await expect(
      drainStructured(streamStructured(steady.client, PARAMS, { call: 'test', schema: Schema, firstContentMs: 40, idleMs: 40 }), () => {})
    ).resolves.toEqual(JSON.parse(FULL));
  });

  it('throws AppErrors only', async () => {
    const { client } = mockClient(['not json at all'], { repair: 'still not json' });
    const error = await drainStructured(streamStructured(client, PARAMS, { call: 'test', schema: Schema }), () => {}).catch((e) => e);
    expect(error).toBeInstanceOf(AppError);
  });
});
