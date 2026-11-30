import { Redis } from '@upstash/redis';

/* =====================================================================================
 * The one Upstash client, shared by rate limiting, telemetry and the review cache.
 *
 * Every caller fails OPEN on a Redis error — a demo that is down is worse than a demo that is
 * briefly unmetered. That is only half a policy, though: failing open is useless if each failure
 * takes seconds to arrive. With the client's defaults (5 retries, exponential backoff, no
 * timeout) one failed command waited ~4.3s, and a single coaching turn issues several — so an
 * unreachable database turned into 15-20s of added latency per turn, against model timeouts of
 * 45-60s. On Upstash's free tier this is not hypothetical: an inactive database is archived
 * (see app/api/keepalive for the other half of the answer).
 *
 * So there are two bounds here:
 *
 *   1. Per command: one retry, and a hard time limit. The signal is passed as a FUNCTION, so
 *      the client mints one per command and shares it across that command's retry attempts —
 *      REDIS_TIMEOUT_MS bounds the whole command, not each attempt.
 *   2. Per process: a circuit breaker. After any failure, getRedis() returns null for
 *      BREAKER_COOLDOWN_MS, so every caller takes its existing "not configured" path at once
 *      instead of each paying the timeout again. A warm serverless instance therefore pays the
 *      timeout roughly once a minute while Redis is down, not once per command.
 *
 * Callers report failures with reportRedisFailure() from the catch blocks they already have.
 * ===================================================================================== */

/** Upstash REST from the same region answers in tens of milliseconds; a cold path in a few
 * hundred. Past this the database is effectively down for our purposes. */
const REDIS_TIMEOUT_MS = 1_500;

/** How long to stop trying after a failure. Long enough to stop paying the timeout on every
 * request; short enough that the limits and the budget are back within a minute of recovery. */
const BREAKER_COOLDOWN_MS = 60_000;

let client: Redis | null = null;
let initialized = false;
let unavailableUntil = 0;

function createClient(): Redis | null {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;

  if (!url || !token) {
    console.warn(
      '[redis] UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN are not set. ' +
        'Rate limiting and the daily spend cap are DISABLED — every request will be allowed. ' +
        'This is expected for local development; it is not safe for a public deployment.'
    );
    return null;
  }

  return new Redis({
    url,
    token,
    retry: { retries: 1, backoff: () => 100 },
    signal: () => AbortSignal.timeout(REDIS_TIMEOUT_MS),
  });
}

/**
 * The shared client, or null when Upstash is unconfigured OR currently considered down.
 *
 * Callers treat both the same way — skip the Redis work and carry on — which is what makes the
 * breaker free to add: there is no new code path, only an existing one taken sooner.
 */
export function getRedis(): Redis | null {
  if (!initialized) {
    initialized = true;
    client = createClient();
  }
  if (client && Date.now() < unavailableUntil) return null;
  return client;
}

/**
 * Records a failed Redis command and opens the breaker.
 *
 * Logged once per outage rather than once per failure: while the breaker is open nothing calls
 * Redis, so the first failure after each cooldown is the only one that reaches here — which is
 * also the line an operator wants, one per minute per instance saying it is still down.
 */
export function reportRedisFailure(source: string, error: unknown): void {
  unavailableUntil = Date.now() + BREAKER_COOLDOWN_MS;
  console.warn(
    JSON.stringify({
      event: 'redis_unavailable',
      timestamp: new Date().toISOString(),
      source,
      detail: error instanceof Error ? error.message : String(error),
      retryInMs: BREAKER_COOLDOWN_MS,
    })
  );
}

/** Test seam: forget the cached client and close the breaker. */
export function resetRedisForTests(): void {
  client = null;
  initialized = false;
  unavailableUntil = 0;
}
