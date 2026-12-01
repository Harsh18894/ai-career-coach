import { BRAND } from './brand';
import { getRedis, reportRedisFailure } from './redis';

/* =====================================================================================
 * Anonymous daily event totals.
 *
 * Funnel events are written to the request log (app/api/events), which the host keeps only
 * briefly — so there was no baseline to compare a redesign against. This keeps one number per
 * event per day in the Redis the app already uses: no session ids, no visitors, no content, no
 * new service. Just "landing_view on 2026-12-01: 41".
 *
 *   hachi:stats:2026-12-01  →  { landing_view: 41, cta_click: 9, "cta_click:hero_review": 3, … }
 *
 * Kept 60 days. Read with scripts/event-counts.ts. Fails open like every other Redis use here:
 * a counter that cannot be written must never become a failed request.
 * ===================================================================================== */

export const EVENT_COUNT_TTL_SECONDS = 60 * 24 * 60 * 60;

export function eventCountKey(date = new Date()): string {
  return `${BRAND.slug}:stats:${date.toISOString().slice(0, 10)}`;
}

/** Adds one to the day's total for `event`, and for `event:variant` when a variant is given. */
export async function countEvent(event: string, variant?: string): Promise<void> {
  const redis = getRedis();
  if (!redis) return;
  const key = eventCountKey();
  try {
    const pipeline = redis.pipeline();
    pipeline.hincrby(key, event, 1);
    if (variant) pipeline.hincrby(key, `${event}:${variant}`, 1);
    pipeline.expire(key, EVENT_COUNT_TTL_SECONDS);
    await pipeline.exec();
  } catch (error) {
    reportRedisFailure('event-counts', error);
  }
}
