import { timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { RATE_LIMIT_CONFIG } from '@/lib/rate-limit';
import { getRedis, reportRedisFailure } from '@/lib/redis';

/* =====================================================================================
 * Keeps the Upstash database from being archived for inactivity.
 *
 * Upstash's free tier archives a database that sees no traffic for a couple of weeks, and a
 * demo can easily go that long without a visitor. When that happens every limit in
 * lib/rate-limit.ts — including the daily spend cap — silently stops applying, because every
 * caller fails open. A daily write is the cheapest way to make "no visitors this fortnight"
 * stop meaning "no spend protection when the next one arrives".
 *
 * Called by Vercel Cron (vercel.json), which sends `Authorization: Bearer $CRON_SECRET` when
 * that variable is set on the project. Without it the route refuses every caller: an open
 * endpoint that writes to Redis on demand is a small thing, but it is not nothing.
 *
 * Deliberately not behind enforceLimits: it reaches no model, makes no outbound call, and is
 * only ever invoked by the platform — so it is listed as a non-cost route in
 * lib/protected-routes.test.ts rather than in the BotId protect list.
 * ===================================================================================== */

const KEEPALIVE_KEY = `${RATE_LIMIT_CONFIG.keyPrefix}:keepalive`;

/** Outlives the daily schedule by a wide margin; the key's only job is to be written. */
const KEEPALIVE_TTL_SECONDS = 60 * 60 * 24 * 7;

function isAuthorized(request: NextRequest, secret: string): boolean {
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(request.headers.get('authorization') ?? '');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.error('[keepalive] CRON_SECRET is not set — refusing. Set it in the Vercel project.');
    return NextResponse.json({ ok: false, error: 'not configured' }, { status: 503 });
  }
  if (!isAuthorized(request, secret)) {
    return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  }

  const redis = getRedis();
  if (!redis) {
    // Unconfigured, or the breaker is open after a recent failure. A non-2xx makes the miss
    // visible in the Vercel cron log instead of reporting a ping that never happened.
    return NextResponse.json({ ok: false, error: 'redis unavailable' }, { status: 503 });
  }

  try {
    await redis.set(KEEPALIVE_KEY, new Date().toISOString(), { ex: KEEPALIVE_TTL_SECONDS });
    return NextResponse.json({ ok: true });
  } catch (error) {
    reportRedisFailure('keepalive', error);
    return NextResponse.json({ ok: false, error: 'redis write failed' }, { status: 503 });
  }
}
