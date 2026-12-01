import type { RoadmapPhase } from '@/lib/ai/schemas';
import { TIER_TIMELINE, type PathTier } from '@/lib/ai/tiers';

/* =====================================================================================
 * Small text clean-ups applied at render time to model output the user reads.
 *
 * These are display concerns, not prompt fixes: the stored data is left exactly as the model
 * returned it, and only what is put in front of a person is tidied.
 * ===================================================================================== */

/** The internal skillLevel values generateRoadmap classifies into (see RoadmapSchema). */
const SKILL_LEVEL_LABELS = ['beginner', 'basic', 'good', 'experienced'] as const;

const LEADING_LEVEL_LABEL = new RegExp(
  `^\\s*(?:${SKILL_LEVEL_LABELS.join('|')})\\s*(?:[—–:\\-,.]\\s*)+`,
  'i'
);

/**
 * Removes a skill-level label the model echoed at the start of a roadmap summary.
 *
 * The roadmap prompt asks for a classification AND a summary explaining it, and the model often
 * opens the summary with the classification itself ("Good — you already own…"). Read on its
 * own, "Good —" sounds like praise rather than a category, and it is the internal value leaking
 * into prose. Only a label followed by punctuation is removed, so a sentence that genuinely
 * starts with the word ("Good analysts…") is left alone.
 */
export function withoutLeadingLevelLabel(summary: string): string {
  const stripped = summary.replace(LEADING_LEVEL_LABEL, '');
  if (stripped === summary || stripped.length === 0) return summary;
  return stripped.charAt(0).toUpperCase() + stripped.slice(1);
}

/**
 * "today", "yesterday", "3 days ago", then a date — for "reviewed …" lines. Calendar days in
 * the viewer's own timezone, not 24-hour blocks: something reviewed at 11pm is "yesterday" at
 * 9am, which is how a person counts.
 */
export function relativeDay(iso: string, now: Date = new Date()): string {
  const then = new Date(iso);
  if (Number.isNaN(then.getTime())) return '';
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOf(now) - startOf(then)) / 86_400_000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;
  return then.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: then.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
}

/** How a path tier is said wherever it appears: as words and position, never as a colour.
 * `lead` opens the plan's one-line summary ("The safest step from where you are — …"). */
export const TIER_COPY: Record<'conservative' | 'realistic' | 'ambitious', { name: string; sentence: string; lead: string }> = {
  conservative: { name: 'Safest step', sentence: 'The smallest gap from where you are.', lead: 'The safest step' },
  realistic: { name: 'Aim here', sentence: 'A real stretch, and the one most worth aiming for.', lead: 'A real stretch' },
  ambitious: { name: 'Biggest stretch', sentence: 'The furthest reach, with the most upside.', lead: 'The biggest stretch' },
};

/** A pay range without the "Indicative:" the model sometimes opens it with — every place that
 * shows one already labels it "Indicative pay", so the prefix read "Indicative pay  Indicative: …".
 * Never returns an empty string. */
export function withoutIndicativePrefix(range: string): string {
  const stripped = range.replace(/^\s*indicative(?:ly)?\s*(?:pay|range|salary)?\s*[:\-–—]\s*/i, '').trim();
  return stripped || range;
}

/* =====================================================================================
 * Plan and tier labels shared by the plan page, the plan preview and the homepage sample.
 * Kept here, in a plain module, so the homepage does not pull in the whole plan component.
 * ===================================================================================== */


/** What each kind of plan phase is called, and what you have at the end of it. */
export const PHASE_KIND: Record<RoadmapPhase['type'], { label: string; youWillHave: string }> = {
  course: { label: 'Learn', youWillHave: 'The foundations covered' },
  project: { label: 'Build', youWillHave: 'Something you can show' },
  practice: { label: 'Practise', youWillHave: 'Reps under real conditions' },
  application: { label: 'Apply', youWillHave: 'Applications out the door' },
};

/** "Week 3" or "Weeks 3–6", from a phase's week numbers. */
export function weekRange(phase: { weeks: { week: number }[] }): string {
  const weeks = phase.weeks.map((w) => w.week);
  const first = Math.min(...weeks);
  const last = Math.max(...weeks);
  return first === last ? `Week ${first}` : `Weeks ${first}–${last}`;
}

/** A tier's timeline for reading ("3–4 months"); the prompts use TIER_TIMELINE's plain hyphen. */
export function tierMonthsLabel(tier: PathTier): string {
  return TIER_TIMELINE[tier].monthsLabel.replace('-', '–');
}
