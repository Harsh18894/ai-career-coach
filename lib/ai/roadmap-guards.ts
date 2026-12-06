import type { Roadmap } from './schemas';
import type { ExperienceBand } from './coach';
import { redactInline } from '../redact';

/**
 * Code checks on a generated roadmap, applied after the model answers (generateRoadmap). The
 * model's own numbers are not trusted for these two things:
 *
 * 1. Readiness for an out-of-reach goal. A candidate with little or no full-time work (band
 *    `fresh`) whose chosen path is flagged `too_high` is not "good" or "experienced" for it,
 *    whatever the model said. Their level is capped at "basic". Other bands are never capped: a
 *    senior engineer aiming for VP can honestly be "good" for the path in front of them.
 * 2. Plan length. `totalWeeks` is the highest week number in the plan, worked out from the
 *    weeks themselves, not written by the model (it once wrote 6 for an 8-week plan).
 */

type SkillLevel = Roadmap['skillLevel'];

const ABOVE_CAP: ReadonlySet<SkillLevel> = new Set(['good', 'experienced']);

export interface ReadinessCap {
  level: SkillLevel;
  /** The model's level, when the cap changed it. */
  cappedFrom: SkillLevel | null;
}

/** The readiness level after the cap. Capped only for a `fresh` candidate on a `too_high` path. */
export function capReadiness(level: SkillLevel, band: ExperienceBand, ambitionVerdict: string | null | undefined): ReadinessCap {
  if (band === 'fresh' && ambitionVerdict === 'too_high' && ABOVE_CAP.has(level)) {
    return { level: 'basic', cappedFrom: level };
  }
  return { level, cappedFrom: null };
}

/** The highest week number used anywhere in the plan (week numbers run across all phases). */
export function computeTotalWeeks(phases: Roadmap['phases']): number {
  let max = 0;
  for (const phase of phases) for (const week of phase.weeks) max = Math.max(max, week.week);
  return max;
}

/** "14 weeks (~3 months)"; short plans get no month estimate ("4 weeks", "1 week"). */
export function formatTotalDuration(weeks: number): string {
  const weeksLabel = `${weeks} ${weeks === 1 ? 'week' : 'weeks'}`;
  if (weeks < 6) return weeksLabel;
  const months = Math.round((weeks / 4.345) * 2) / 2;
  return `${weeksLabel} (~${months} ${months === 1 ? 'month' : 'months'})`;
}

export interface RoadmapGuardContext {
  band: ExperienceBand;
  ambitionVerdict: string | null | undefined;
  pathTitle: string;
}

/**
 * Applies both checks and logs whenever one changes the model's answer. The log names the path by
 * length and fingerprint only (lib/redact.ts), because a path title can echo the candidate's own
 * words. `totalDuration` is kept when the model's `totalWeeks` was right and its label starts with
 * that number; otherwise it is rebuilt from the computed weeks.
 */
export function applyRoadmapGuards(roadmap: Roadmap, ctx: RoadmapGuardContext): Roadmap {
  const { level, cappedFrom } = capReadiness(roadmap.skillLevel, ctx.band, ctx.ambitionVerdict);
  if (cappedFrom) {
    console.warn(
      `[generateRoadmap] readiness capped: "${cappedFrom}" -> "${level}" for a fresh candidate on a too_high path (path ${redactInline(ctx.pathTitle)}).`
    );
  }

  const totalWeeks = computeTotalWeeks(roadmap.phases);
  const weeksRight = roadmap.totalWeeks === totalWeeks;
  if (!weeksRight) {
    console.warn(
      `[generateRoadmap] totalWeeks corrected: model said ${roadmap.totalWeeks}, the plan's weeks run to ${totalWeeks} (path ${redactInline(ctx.pathTitle)}).`
    );
  }
  const durationMatches = weeksRight && new RegExp(`^\\s*${totalWeeks}\\s+weeks?\\b`, 'i').test(roadmap.totalDuration);

  return {
    ...roadmap,
    skillLevel: level,
    totalWeeks,
    totalDuration: durationMatches ? roadmap.totalDuration : formatTotalDuration(totalWeeks),
  };
}
