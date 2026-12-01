/**
 * Prints the anonymous daily event totals (lib/event-counts.ts) for the last N days.
 *
 *   npx tsx scripts/event-counts.ts [days=14]
 *
 * Read-only. Needs the Upstash variables in .env.local (or the environment).
 */
import { join } from 'node:path';

try {
  process.loadEnvFile(join(process.cwd(), '.env.local'));
} catch {
  // Environment provided directly.
}

async function main() {
  const { getRedis } = await import('../lib/redis');
  const { eventCountKey } = await import('../lib/event-counts');
  const redis = getRedis();
  if (!redis) throw new Error('Redis is not configured (UPSTASH_REDIS_REST_URL / _TOKEN).');

  const days = Number(process.argv[2] ?? 14);
  const rows: { day: string; counts: Record<string, number> }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const date = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
    const counts = ((await redis.hgetall(eventCountKey(date))) ?? {}) as Record<string, number>;
    rows.push({ day: date.toISOString().slice(0, 10), counts });
  }

  const events = [...new Set(rows.flatMap((r) => Object.keys(r.counts)))].sort();
  if (events.length === 0) {
    console.log(`No events counted in the last ${days} days.`);
    return;
  }
  const width = Math.max(...events.map((e) => e.length));
  console.log(`${'event'.padEnd(width)}  ${rows.map((r) => r.day.slice(5)).join('  ')}  total`);
  for (const event of events) {
    const values = rows.map((r) => Number(r.counts[event] ?? 0));
    const total = values.reduce((a, b) => a + b, 0);
    console.log(`${event.padEnd(width)}  ${values.map((v) => String(v).padStart(5)).join('  ')}  ${total}`);
  }

  // The one number the homepage is judged on: of the people who landed, how many got a result.
  const sum = (event: string) => rows.reduce((n, r) => n + Number(r.counts[event] ?? 0), 0);
  const landed = sum('landing_view');
  if (landed > 0) {
    const results = sum('deck_shown') + sum('review_completed');
    console.log(`\nLanded ${landed}; got paths or a review ${results} (events, not unique people).`);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
