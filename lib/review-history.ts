import { STORAGE_KEYS } from './brand';
import type { ReviewResponse } from './resume-review/client';

/* =====================================================================================
 * The last few resume reviews and job matches, kept in this browser so a 40–80 second review is
 * not lost to a refresh, and so the home screen can say "reviewed two days ago".
 *
 * What is stored is the review RESULT — findings, rewrites, the requirement map — not the
 * resume. Findings quote resume lines verbatim, so this is still the person's own text and is
 * treated that way: it never leaves the browser, /privacy says it is here, and the home screen
 * offers to delete each entry or all of it.
 *
 * Bounded twice: a small count, and a byte ceiling well inside the ~5 MB localStorage quota,
 * dropping the oldest first. A write that still fails (private mode, a full quota) is skipped —
 * history is a convenience, never something a review can fail on.
 * ===================================================================================== */

const KEY = `${STORAGE_KEYS.session}:review-history`;
const MAX_ENTRIES = 6;
const MAX_BYTES = 1_500_000;

export type SavedReview = {
  id: string;
  savedAt: string;
  path: 'independent' | 'against_job';
  /** Shown in lists; null when the posting did not state them. */
  jobTitle: string | null;
  company: string | null;
  response: ReviewResponse;
};

function read(storage: Storage): SavedReview[] {
  try {
    const raw = storage.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as SavedReview[]) : [];
  } catch {
    return [];
  }
}

function write(storage: Storage, entries: SavedReview[]): void {
  let kept = entries.slice(0, MAX_ENTRIES);
  let json = JSON.stringify(kept);
  while (json.length > MAX_BYTES && kept.length > 1) {
    kept = kept.slice(0, -1);
    json = JSON.stringify(kept);
  }
  try {
    storage.setItem(KEY, json);
  } catch {
    /* quota or private mode — history is optional */
  }
}

function newId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `r-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Most recent first. */
export function listReviews(storage: Storage = localStorage): SavedReview[] {
  return read(storage);
}

export function getReview(id: string, storage: Storage = localStorage): SavedReview | null {
  return read(storage).find((entry) => entry.id === id) ?? null;
}

export function saveReview(
  entry: Omit<SavedReview, 'id' | 'savedAt'>,
  storage: Storage = localStorage,
  now: Date = new Date()
): SavedReview {
  const saved: SavedReview = { ...entry, id: newId(), savedAt: now.toISOString() };
  write(storage, [saved, ...read(storage)]);
  return saved;
}

export function removeReview(id: string, storage: Storage = localStorage): void {
  write(storage, read(storage).filter((entry) => entry.id !== id));
}

export function clearReviews(storage: Storage = localStorage): void {
  storage.removeItem(KEY);
}

/** Counts for a one-line summary. */
export function reviewCounts(entry: SavedReview): {
  findings: number;
  fixFirst: number;
  requirements: { shown: number; total: number } | null;
} {
  const findings = entry.response.result.findings;
  const coverage = entry.response.result.requirementCoverage ?? null;
  return {
    findings: findings.length,
    fixFirst: findings.filter((f) => f.severity === 'critical').length,
    requirements: coverage
      ? { shown: coverage.filter((c) => c.status === 'covered').length, total: coverage.length }
      : null,
  };
}
