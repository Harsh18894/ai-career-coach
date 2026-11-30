import { beforeEach, describe, expect, it } from 'vitest';
import { clearReviews, getReview, listReviews, removeReview, reviewCounts, saveReview } from './review-history';
import type { ReviewResponse } from './resume-review/client';

beforeEach(() => localStorage.clear());

function response(over: { findings?: { severity: string }[]; coverage?: { status: string }[] | null } = {}): ReviewResponse {
  return {
    result: {
      persona: 'mid_level',
      path: over.coverage ? 'against_job' : 'independent',
      findings: (over.findings ?? []).map((f, i) => ({ id: `f${i}`, ...f })),
      requirementCoverage: over.coverage ?? null,
    },
    classification: {},
    groups: [],
    droppedCount: 0,
  } as unknown as ReviewResponse;
}

describe('review history', () => {
  it('keeps reviews most recent first, and finds one by id', () => {
    const a = saveReview({ path: 'independent', jobTitle: null, company: null, response: response() }, localStorage, new Date(2026, 0, 1));
    const b = saveReview({ path: 'against_job', jobTitle: 'Backend Engineer', company: 'Shannon Ledger', response: response() }, localStorage, new Date(2026, 0, 2));
    expect(listReviews().map((r) => r.id)).toEqual([b.id, a.id]);
    expect(getReview(a.id)?.savedAt).toBe(new Date(2026, 0, 1).toISOString());
  });

  it('keeps only the last few', () => {
    for (let i = 0; i < 10; i++) saveReview({ path: 'independent', jobTitle: null, company: null, response: response() });
    expect(listReviews()).toHaveLength(6);
  });

  it('removes one, or all', () => {
    const a = saveReview({ path: 'independent', jobTitle: null, company: null, response: response() });
    saveReview({ path: 'independent', jobTitle: null, company: null, response: response() });
    removeReview(a.id);
    expect(listReviews()).toHaveLength(1);
    clearReviews();
    expect(listReviews()).toEqual([]);
  });

  it('survives corrupt storage rather than failing a page', () => {
    localStorage.setItem('hachi:session:review-history', '{not json');
    expect(listReviews()).toEqual([]);
  });

  it('summarises a review in the numbers the home screen shows', () => {
    const entry = saveReview({
      path: 'against_job',
      jobTitle: null,
      company: null,
      response: response({
        findings: [{ severity: 'critical' }, { severity: 'polish' }],
        coverage: [{ status: 'covered' }, { status: 'partial' }, { status: 'covered' }],
      }),
    });
    expect(reviewCounts(entry)).toEqual({ findings: 2, fixFirst: 1, requirements: { shown: 2, total: 3 } });
  });
});
