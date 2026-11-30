import { STORAGE_KEYS } from './brand';
import type { Roadmap } from './ai/schemas';

/* =====================================================================================
 * Plan progress: which items of the plan the person has ticked, kept in this browser only.
 *
 * Per ITEM, not per phase. A phase is weeks of work, and "In progress" on a six-week phase says
 * nothing about where someone is; ticking the item they just did does, and it is what lets the
 * home screen show THIS week rather than a phase label.
 *
 * Ticks are keyed by the item's text, not its position. "Change the plan" produces a new roadmap
 * version whose items may be reordered, reworded or replaced; a tick carries into the new version
 * exactly when the same item is still there — a rule simple enough to say in one sentence to the
 * person, which a positional match was not.
 *
 * Stored per roadmap version. Older formats are still read for their own version:
 *   v0  { [phaseIndex]: 'not_started' | 'in_progress' | 'done' }       (what production stores)
 *   v1  { statuses: {…}, types: [...] }                                  (Phase 0, briefly)
 * A phase marked 'done' in either becomes every one of its items ticked. 'in_progress' has no
 * item-level meaning and is dropped rather than guessed at.
 *
 * clearPlanProgress() is part of starting over: a new session's first plan is version 1 again,
 * and must not open showing the previous session's ticks.
 * ===================================================================================== */

type StoredV2 = { v: 2; done: string[] };

const PREFIX = `${STORAGE_KEYS.session}:plan-progress:v`;

export function progressKey(version: number): string {
  return `${PREFIX}${version}`;
}

/** The identity of an item across plan versions: its text, normalised for case and spacing. */
export function itemKey(item: string): string {
  return item.trim().toLowerCase().replace(/\s+/g, ' ');
}

function allItemKeys(roadmap: Roadmap): Set<string> {
  return new Set(roadmap.phases.flatMap((phase) => phase.weeks.flatMap((w) => w.items.map(itemKey))));
}

/** Done item keys stored for one version, in any format. Legacy phase marks need the roadmap
 * they were made against, so they are only expanded when `roadmap` is that version's. */
function readDone(storage: Storage, version: number, roadmap: Roadmap | null): Set<string> | null {
  const raw = storage.getItem(progressKey(version));
  if (!raw) return null;
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object') return null;

  if ((parsed as StoredV2).v === 2 && Array.isArray((parsed as StoredV2).done)) {
    return new Set((parsed as StoredV2).done);
  }

  const statuses = ('statuses' in parsed ? (parsed as { statuses: unknown }).statuses : parsed) as Record<string, string>;
  const done = new Set<string>();
  if (!roadmap) return done;
  roadmap.phases.forEach((phase, index) => {
    if (statuses?.[index] === 'done') phase.weeks.forEach((w) => w.items.forEach((item) => done.add(itemKey(item))));
  });
  return done;
}

/**
 * Ticked items for this version of the plan. With nothing stored for it yet, starts from the
 * previous version's ticks for every item that is still in this plan.
 */
export function loadPlanProgress(storage: Storage, version: number, roadmap: Roadmap): Set<string> {
  const present = allItemKeys(roadmap);
  const own = readDone(storage, version, roadmap);
  if (own) {
    const kept = new Set([...own].filter((key) => present.has(key)));
    // Rewrite a legacy entry in the current format, so it is expanded only once.
    if (storage.getItem(progressKey(version))?.includes('"v":2') !== true) savePlanProgress(storage, version, kept);
    return kept;
  }

  const previous = version > 1 ? readDone(storage, version - 1, null) : null;
  if (!previous) return new Set();

  const carried = new Set([...previous].filter((key) => present.has(key)));
  if (carried.size > 0) savePlanProgress(storage, version, carried);
  return carried;
}

export function savePlanProgress(storage: Storage, version: number, done: Set<string>): void {
  const value: StoredV2 = { v: 2, done: [...done] };
  storage.setItem(progressKey(version), JSON.stringify(value));
}

/** Removes every version's ticks. Part of starting over. */
export function clearPlanProgress(storage: Storage): void {
  const doomed: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key?.startsWith(PREFIX)) doomed.push(key);
  }
  doomed.forEach((key) => storage.removeItem(key));
}

/* ------------------------------------------------------------------------------------
 * Reading progress back
 * ---------------------------------------------------------------------------------- */

export type PlanProgressSummary = {
  done: number;
  total: number;
  /** 0–1, for the moving dot. */
  fraction: number;
  /** The first week with anything left to do — "this week" — or null when all is done. */
  current: { phaseIndex: number; weekIndex: number } | null;
  /** Per phase: how many of its items are ticked, out of how many. */
  phases: { done: number; total: number }[];
};

export function summarizeProgress(roadmap: Roadmap, done: Set<string>): PlanProgressSummary {
  let doneCount = 0;
  let total = 0;
  let current: PlanProgressSummary['current'] = null;
  const phases = roadmap.phases.map((phase, phaseIndex) => {
    let phaseDone = 0;
    let phaseTotal = 0;
    phase.weeks.forEach((week, weekIndex) => {
      const weekDone = week.items.filter((item) => done.has(itemKey(item))).length;
      phaseDone += weekDone;
      phaseTotal += week.items.length;
      if (!current && weekDone < week.items.length) current = { phaseIndex, weekIndex };
    });
    doneCount += phaseDone;
    total += phaseTotal;
    return { done: phaseDone, total: phaseTotal };
  });
  return { done: doneCount, total, fraction: total === 0 ? 0 : doneCount / total, current, phases };
}
