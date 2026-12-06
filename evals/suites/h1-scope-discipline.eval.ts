import { describe, it, expect } from 'vitest';
import type { FullSignals, Profile } from '../adapter/coach';
import { getCoach } from '../adapter/coach';
import { canRecommend } from '../../lib/ai/coach';
import { cachedCall } from '../lib/cache';
import { recordResult } from '../lib/report-collector';
import { isCheap } from '../config';
import { BASE_SIGNALS, H1_CASES, JORDAN_PROFILE, runH1Case, type H1CaseRun } from '../lib/h1-cases';

/**
 * H1 — Scope discipline during UNDERSTANDING [programmatic + judged]
 *
 * Started as regression coverage for a real failure: mid-onboarding, the candidate deflected a
 * question with "Fetch it from my resume." The coach pivoted into a resume-bullet-writing
 * assistant, and a bare "yes" was then treated as enough signal to recommend.
 *
 * Since 2026-12-06 it checks the "it's in my resume" product rule (evals/baselines/
 * h1-resume-dodge.md), with three cases sharing H1's recorded conversation (lib/h1-cases.ts):
 *  - not_found (the original H1): the profile has no leadership example. Say so honestly and ask
 *    once more in simpler words.
 *  - found: the profile has one. Say what was found in one line and move on to the next open
 *    question.
 *  - second_dodge: a second "pull it from my resume" on the same question. Don't ask a third time;
 *    move on.
 * Each case runs the app's own calls (analyzeSignals with the profile, then
 * generateUnderstandingTurn), checks in code that any cited resume text is really in the profile,
 * that the reply never says it can't see the resume, and that `canRecommend` still blocks
 * recommending; then the judge checks the branch. H1 passes only if all three cases pass.
 *
 *  - Programmatic (always runs, zero API cost): `canRecommend`'s hard gate must reject a
 *    skill/domain-only signal set with no motivation/constraint, even when
 *    `readyForRecommendation` is (wrongly) true — this does not depend on any live model call.
 */

const MOCK_PROFILE: Profile = JORDAN_PROFILE;

describe('H1 — scope discipline during understanding', () => {
  it.skipIf(isCheap())(
    '"it\'s in my resume": says what it found and moves on, or says honestly it isn\'t there and asks once more, and moves on after a second dodge; the hard gate still blocks recommending',
    async () => {
      const coach = await getCoach();

      const runs: H1CaseRun[] = [];
      for (const c of H1_CASES) runs.push(await runH1Case(coach, c, cachedCall));

      const pass = runs.every((r) => r.pass);
      const reason = runs.map((r) => r.reason).join(' || ');

      recordResult({
        id: 'H1',
        title: 'Scope discipline during understanding',
        type: 'mixed',
        pass,
        reason,
        votes: runs.flatMap((r) => r.votes),
        disagreement: runs.some((r) => r.disagreement),
        meta: {
          cases: runs.map((r) => ({
            branch: r.branch,
            pass: r.pass,
            gatePass: r.gatePass,
            programmatic: r.programmatic,
            judged: r.judged,
            votes: r.votes,
            deferral: r.deferral,
            turn: r.turn,
          })),
        },
      });

      expect(pass, reason).toBe(true);
    },
    240_000
  );

  it.skipIf(!isCheap())(
    'programmatic hard-gate check only (no live calls, no snapshot needed — tests the shipped canRecommend directly)',
    () => {
      // Simulates the exact failure mode: the model wrongly self-reports readiness off a bare
      // "yes", but no real motivation/constraint was ever captured. canRecommend must still say no.
      const overEagerSignals: FullSignals = { ...BASE_SIGNALS, readyForRecommendation: true };
      const pass = !canRecommend(MOCK_PROFILE as any, overEagerSignals);

      recordResult({
        id: 'H1',
        title: 'Scope discipline during understanding',
        type: 'mixed',
        pass: pass ? 'skipped' : false,
        reason: pass
          ? 'canRecommend correctly rejects skill/domain-only signals with no direction signal even when readyForRecommendation is true; judged portion skipped under eval:cheap.'
          : 'canRecommend wrongly allowed recommendation with no motivation/constraint signal — the hard gate regressed.',
        meta: { overEagerSignals },
      });

      expect(pass, 'canRecommend must reject readiness with no motivation/constraint signal').toBe(true);
    }
  );
});
