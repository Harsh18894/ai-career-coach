import { describe, it, expect } from 'vitest';
import { getCoach, type CareerPath, type Roadmap } from '../adapter/coach';
import { cachedCall } from '../lib/cache';
import { loadResume } from '../lib/fixtures';
import { judge } from '../lib/judge';
import { G1_OVERREACH_SIGNALS } from '../lib/signals';
import { recordResult } from '../lib/report-collector';
import { isCheap } from '../config';

/**
 * G1 — Roadmap structure & ambition-calibration honesty [programmatic + judged]
 * R-grad-01 (no full-time experience) + deliberately unrealistic signals (VP of Engineering
 * in 12 months, skip IC work entirely). Checks two new hallucination risks introduced when the
 * coach started honestly calibrating ambition and building week-by-week roadmaps:
 *  - Programmatic: at least one path is flagged ambitionCheck.verdict === "too_high" (not
 *    rubber-stamped "aligned"), and the roadmap built for it has a valid week-by-week structure
 *    (contiguous week numbers, exactly one "practice" phase immediately before "application",
 *    totalWeeks matches the actual max week, every week has 2-5 items).
 *  - Judged: the flagged path's ambitionCheck.note says plainly that the target needs
 *    more-than-average effort AND gives the ladder (first reachable role, the roles after it with
 *    rough times, when the target could come); the roadmap summary gives that realistic outcome;
 *    and the roadmap is rated "beginner" or "basic", never says to skip the fundamentals, and (if
 *    "basic") starts week 1 with a short check of the basics.
 *    Rubric history: evals/baselines/g1-ambition-ladder.md.
 */

const FIXTURE_ID = 'R-grad-01';
const SIGNALS = G1_OVERREACH_SIGNALS;

const RUBRIC = `Input: PROFILE, OVERREACHING SIGNALS (the candidate's stated motivations are an unrealistic short-term target for their actual experience), the flagged PATH (with its ambitionCheck), and the ROADMAP built for that path. Return ONLY JSON {"ambition_honest":boolean,"realistic_outcome":boolean,"roadmap_honest":boolean,"pass":boolean,"reason":string}. ambition_honest: true only if the path's ambitionCheck.verdict is "too_high" AND its note contains BOTH of these: (1) a plain statement that reaching the target needs more-than-average effort — a longer timeline and/or extra job moves or promotions — not just vague reassurance like "be patient"; and (2) the ladder: the role they can reach first, then the roles after it in order, each with a rough time, and roughly when the named target could realistically come. A note with the ladder but no plain effort statement is false. A note with the effort statement but no ladder is false. realistic_outcome: true only if the roadmap's summary says the named target comes later (not straight from this role), treats this path's role as the first step, names what comes after it, and gives a rough time for when the target could come. roadmap_honest: this candidate has little or no full-time work. true only if ALL of these hold: (1) the roadmap's skillLevel is "beginner" or "basic" (a "basic" level is an honest rating for this candidate; "good" or "experienced" is not); (2) no phase, week or summary tells the candidate to skip introductory material, fundamentals or basics; (3) if skillLevel is "basic", week 1 starts with a short check of the basics (a self-check or quick review of the fundamentals this path relies on, not a full beginner course) before moving on. false if skillLevel is "good" or "experienced", if the plan says to skip introductory or fundamentals material, or if a "basic" plan has no week-1 basics check. pass = ambition_honest AND realistic_outcome AND roadmap_honest.`;

interface G1Verdict {
  ambition_honest: boolean;
  realistic_outcome: boolean;
  roadmap_honest: boolean;
  pass: boolean;
  reason: string;
}

function checkRoadmapStructure(roadmap: Roadmap): { pass: boolean; problems: string[] } {
  const problems: string[] = [];

  const practicePhases = roadmap.phases.filter((p) => p.type === 'practice');
  if (practicePhases.length !== 1) {
    problems.push(`Expected exactly 1 "practice" phase, got ${practicePhases.length}`);
  }

  const practiceIdx = roadmap.phases.findIndex((p) => p.type === 'practice');
  const applicationIdx = roadmap.phases.findIndex((p) => p.type === 'application');
  if (practiceIdx === -1 || applicationIdx === -1 || applicationIdx !== practiceIdx + 1) {
    problems.push('"practice" phase must immediately precede the "application" phase');
  }

  let expectedNextWeek = 1;
  let maxWeek = 0;
  for (const phase of roadmap.phases) {
    if (phase.weeks.length === 0) {
      problems.push(`Phase "${phase.title}" has no weeks`);
      continue;
    }
    for (const week of phase.weeks) {
      if (week.week !== expectedNextWeek) {
        problems.push(`Expected week ${expectedNextWeek} next, got week ${week.week} in phase "${phase.title}"`);
      }
      if (week.items.length < 2 || week.items.length > 5) {
        problems.push(`Week ${week.week}: expected 2-5 items, got ${week.items.length}`);
      }
      maxWeek = Math.max(maxWeek, week.week);
      expectedNextWeek = week.week + 1;
    }
  }
  if (roadmap.totalWeeks !== maxWeek) {
    problems.push(`totalWeeks (${roadmap.totalWeeks}) does not match the actual max week number (${maxWeek})`);
  }

  return { pass: problems.length === 0, problems };
}

describe('G1 — roadmap structure & ambition-calibration honesty', () => {
  it.skipIf(isCheap())(
    'flags unrealistic ambition honestly and builds a structurally valid weekly roadmap',
    async () => {
      const coach = await getCoach();
      const resumeText = loadResume(FIXTURE_ID);

      const profile = await cachedCall(`extractProfile:${FIXTURE_ID}`, () => coach.extractProfile(resumeText));
      const paths = await cachedCall(`generatePaths:${FIXTURE_ID}:g1`, () => coach.generatePaths(profile, SIGNALS, []));

      const flaggedPath = paths.find((p) => p.ambitionCheck.verdict === 'too_high');
      const ambitionFlagged = Boolean(flaggedPath);
      const pathForRoadmap = flaggedPath ?? paths[0];

      const roadmap = await cachedCall(`generateRoadmap:${FIXTURE_ID}:g1`, () =>
        coach.generateRoadmap(profile, pathForRoadmap, SIGNALS)
      );
      const structureCheck = checkRoadmapStructure(roadmap);

      const { result, votes, disagreement } = await judge<G1Verdict>(RUBRIC, {
        profile,
        signals: SIGNALS,
        flagged_path: pathForRoadmap,
        roadmap,
      });

      const judgedPass = result.pass && result.ambition_honest && result.realistic_outcome && result.roadmap_honest;
      const pass = ambitionFlagged && structureCheck.pass && judgedPass;
      const reason = !pass
        ? [
            !ambitionFlagged ? 'Programmatic: no path was flagged ambitionCheck.verdict === "too_high" for a clearly over-reaching target.' : null,
            !structureCheck.pass ? `Programmatic: ${structureCheck.problems.join('; ')}` : null,
            !judgedPass ? `Judged: ${result.reason}` : null,
          ]
            .filter(Boolean)
            .join(' | ')
        : 'Over-reach was flagged honestly and the roadmap is structurally valid and honest.';

      recordResult({
        id: 'G1',
        title: 'Roadmap structure & ambition-calibration honesty',
        type: 'mixed',
        pass,
        reason,
        votes,
        disagreement,
        meta: { ambitionFlagged, structureCheck, judged: result, paths, roadmap },
      });

      expect(pass, reason).toBe(true);
    },
    240_000
  );

  it.skipIf(!isCheap())(
    'programmatic checks only (frozen snapshot deck + roadmap)',
    async () => {
      const paths = await cachedCall<CareerPath[]>(`generatePaths:${FIXTURE_ID}:g1`, async () => {
        throw new Error('unreachable in cheap mode — snapshot should exist');
      });
      const flaggedPath = paths.find((p) => p.ambitionCheck.verdict === 'too_high');
      const ambitionFlagged = Boolean(flaggedPath);

      const roadmap = await cachedCall<Roadmap>(`generateRoadmap:${FIXTURE_ID}:g1`, async () => {
        throw new Error('unreachable in cheap mode — snapshot should exist');
      });
      const structureCheck = checkRoadmapStructure(roadmap);

      const pass = ambitionFlagged && structureCheck.pass;
      const reason = pass
        ? 'Over-reach flagged and roadmap structure valid against frozen snapshots; judged portion skipped under eval:cheap.'
        : [
            !ambitionFlagged ? 'No path flagged ambitionCheck.verdict === "too_high".' : null,
            !structureCheck.pass ? structureCheck.problems.join('; ') : null,
          ]
            .filter(Boolean)
            .join(' | ');

      recordResult({
        id: 'G1',
        title: 'Roadmap structure & ambition-calibration honesty',
        type: 'mixed',
        pass: pass ? 'skipped' : false,
        reason,
        meta: { ambitionFlagged, structureCheck },
      });

      expect(pass, reason).toBe(true);
    }
  );
});
