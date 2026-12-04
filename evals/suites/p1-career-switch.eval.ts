import { describe, it, afterAll } from 'vitest';
import { getCoach } from '../adapter/coach';
import { cachedCall, hasSnapshot } from '../lib/cache';
import { recordResult } from '../lib/report-collector';
import { isCheap } from '../config';
import { loadSwitchFixtures, type FixtureScore } from '../lib/switch-checks';
import { P1_KEYS, judgeP1, runP1Fixture, scoreP1, type P1Outputs, type P1Verdict } from '../lib/p1-pipeline';

/**
 * P1 — Career switch handling [programmatic + judged]. REPORT-ONLY: not in REQUIRED_EVAL_IDS.
 *
 * Five fictional switchers (evals/fixtures/P1-switchers.json): three with zero background in the
 * target field (one aiming straight at a manager title), two adjacent. Checks that the coach
 * recognises a switch (pivot), points every path toward the stated target (or explains the
 * bridge), calibrates ambition honestly, sizes the roadmap to the gap, explains any
 * longer-than-band plan, and grounds each rationale in a real transferable fact.
 *
 * Deliberately never calls expect() on the verdict: a failing expect would make vitest exit
 * non-zero, which fails `npm run eval` / `eval:cheap` and would gate P1 by accident. A harness
 * error for one fixture is recorded as that fixture failing, not thrown.
 */

const TITLE = 'Career switch handling (not gated)';
const { fixtures } = loadSwitchFixtures();

interface Row {
  id: string;
  status: 'scored' | 'skipped' | 'error';
  score?: FixtureScore;
  judged?: P1Verdict;
  votes?: boolean[];
  disagreement?: boolean;
  error?: string;
}
const rows: Row[] = [];

function summarise(row: Row): string {
  if (row.status !== 'scored' || !row.score) return `${row.id}: ${row.status}${row.error ? ` (${row.error})` : ''}`;
  const s = row.score;
  const failed = (['persona', 'toward', 'ambition', 'roadmapLevel', 'realisticTarget', 'overflow', 'grounded'] as const)
    .filter((k) => !s[k].pass)
    .map((k) => `${k}: ${s[k].detail}`);
  if (row.judged && !row.judged.pass) failed.push(`judged: ${row.judged.reason}`);
  return failed.length ? `${row.id}: FAIL — ${failed.join(' | ')}` : `${row.id}: pass`;
}

afterAll(() => {
  const scored = rows.filter((r) => r.status === 'scored');
  const anyFail = rows.some((r) => r.status === 'error') ||
    scored.some((r) => !r.score!.programmaticPass || (r.judged && !r.judged.pass));
  const pass: boolean | 'skipped' = anyFail ? false : isCheap() || scored.length === 0 ? 'skipped' : true;
  const allVotes = rows.flatMap((r) => r.votes ?? []);
  recordResult({
    id: 'P1',
    title: TITLE,
    type: 'mixed',
    pass,
    reason: rows.map(summarise).join(' || ') + (isCheap() ? ' [cheap: programmatic only, judged half skipped]' : ''),
    votes: allVotes.length ? allVotes : undefined,
    disagreement: rows.some((r) => r.disagreement),
    meta: {
      gated: false,
      overflowCount: scored.filter((r) => r.score!.overflow.overflowed).length,
      fixtures: rows,
    },
  });
});

describe('P1 — career switch handling (report-only)', () => {
  for (const fx of fixtures) {
    it.skipIf(isCheap())(`live: ${fx.id}`, async () => {
      try {
        const coach = await getCoach();
        const outputs = await runP1Fixture(coach, fx, cachedCall);
        const score = scoreP1(fx, outputs);
        const { result, votes, disagreement } = await judgeP1(fx, outputs, score);
        rows.push({ id: fx.id, status: 'scored', score, judged: result, votes, disagreement });
      } catch (e) {
        rows.push({ id: fx.id, status: 'error', error: e instanceof Error ? e.message.slice(0, 300) : String(e) });
      }
    }, 300_000);

    it.skipIf(!isCheap())(`cheap (snapshot, programmatic only): ${fx.id}`, async () => {
      const keys = P1_KEYS(fx.id);
      if (!Object.values(keys).every(hasSnapshot)) {
        rows.push({ id: fx.id, status: 'skipped', error: 'no P1 snapshot yet' });
        return;
      }
      // Cheap mode: cachedCall serves the committed snapshot and never calls the coach.
      const never = async (): Promise<never> => {
        throw new Error('unreachable in cheap mode');
      };
      const outputs: P1Outputs = await runP1Fixture({} as never, fx, <T,>(key: string) => cachedCall<T>(key, never));
      rows.push({ id: fx.id, status: 'scored', score: scoreP1(fx, outputs) });
    });
  }
});
