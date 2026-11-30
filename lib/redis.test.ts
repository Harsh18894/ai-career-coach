import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getRedis, reportRedisFailure, resetRedisForTests } from './redis';

/* =====================================================================================
 * The breaker is what keeps an archived or unreachable Upstash database from adding a timeout
 * to every request. These pin its two promises: it opens on a failure, and it closes again on
 * its own — a breaker that never closes would leave the spend cap off for good.
 * ===================================================================================== */

beforeEach(() => {
  resetRedisForTests();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
  vi.restoreAllMocks();
  resetRedisForTests();
});

describe('when Upstash is unconfigured', () => {
  it('returns null, and warns once rather than per call', () => {
    vi.stubEnv('UPSTASH_REDIS_REST_URL', '');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '');

    expect(getRedis()).toBeNull();
    expect(getRedis()).toBeNull();
    expect(console.warn).toHaveBeenCalledTimes(1);
  });
});

describe('the circuit breaker', () => {
  beforeEach(() => {
    vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://example.upstash.io');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'test-token');
    vi.useFakeTimers();
  });

  it('hands out the one shared client while Redis is healthy', () => {
    const first = getRedis();
    expect(first).not.toBeNull();
    expect(getRedis()).toBe(first);
  });

  it('opens on a failure, so callers skip Redis instead of each waiting out the timeout', () => {
    expect(getRedis()).not.toBeNull();
    reportRedisFailure('test', new Error('fetch failed'));
    expect(getRedis()).toBeNull();
  });

  it('logs the failure with its source, so an outage is findable in the logs', () => {
    reportRedisFailure('rate-limit', new Error('fetch failed'));
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('"event":"redis_unavailable"'));
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('"source":"rate-limit"'));
  });

  it('closes again after the cooldown, restoring the limits without a redeploy', () => {
    const client = getRedis();
    reportRedisFailure('test', new Error('fetch failed'));

    vi.advanceTimersByTime(59_000);
    expect(getRedis()).toBeNull();

    vi.advanceTimersByTime(1_000);
    expect(getRedis()).toBe(client);
  });
});
