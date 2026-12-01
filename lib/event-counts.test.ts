import { afterEach, describe, expect, it, vi } from 'vitest';

/* Anonymous daily totals: one hash per day, a field per event (and per event:variant), expiring. */

const calls: [string, ...unknown[]][] = [];
let fail = false;
vi.mock('./redis', () => ({
  getRedis: () => ({
    pipeline: () => {
      const p = {
        hincrby: (...args: unknown[]) => (calls.push(['hincrby', ...args]), p),
        expire: (...args: unknown[]) => (calls.push(['expire', ...args]), p),
        exec: async () => {
          if (fail) throw new Error('down');
          return [];
        },
      };
      return p;
    },
  }),
  reportRedisFailure: vi.fn(),
}));

const { countEvent, eventCountKey, EVENT_COUNT_TTL_SECONDS } = await import('./event-counts');

afterEach(() => {
  calls.length = 0;
  fail = false;
});

describe('countEvent', () => {
  it('adds one to the event and its variant in today’s hash, and keeps it 60 days', async () => {
    await countEvent('cta_click', 'hero_review');
    const key = eventCountKey();
    expect(key).toMatch(/^hachi:stats:\d{4}-\d{2}-\d{2}$/);
    expect(calls).toEqual([
      ['hincrby', key, 'cta_click', 1],
      ['hincrby', key, 'cta_click:hero_review', 1],
      ['expire', key, EVENT_COUNT_TTL_SECONDS],
    ]);
    expect(EVENT_COUNT_TTL_SECONDS).toBe(60 * 24 * 60 * 60);
  });

  it('never throws when Redis is unavailable — a lost count is not a failed request', async () => {
    fail = true;
    await expect(countEvent('landing_view')).resolves.toBeUndefined();
  });
});
