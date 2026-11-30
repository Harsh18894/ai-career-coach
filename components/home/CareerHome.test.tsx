import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CareerHome } from './CareerHome';
import { saveReview } from '@/lib/review-history';
import { loadPlanProgress } from '@/lib/plan-progress';
import { readSession, sessionStatus } from '@/lib/session-store';
import type { ReviewResponse } from '@/lib/resume-review/client';

vi.mock('@/lib/analytics', () => ({ track: vi.fn() }));

/* =====================================================================================
 * /you has one job: put the most useful next thing first. These pin which thing that is in
 * each state, that ticking from home is the same tick the plan sees, and that "delete
 * everything" really does.
 * ===================================================================================== */

const ROADMAP = {
  skillLevel: 'basic',
  summary: 's',
  weeklyHoursCommitment: '4-6 hours/week',
  totalWeeks: 2,
  totalDuration: '2 weeks',
  phases: [
    {
      type: 'course',
      title: 'Foundations',
      description: null,
      weeks: [
        { week: 1, focus: 'SQL joins', items: ['Learn SQL joins', 'Read the dbt docs'] },
        { week: 2, focus: 'First model', items: ['Build a model'] },
      ],
    },
  ],
};

const PATH = {
  title: 'Analytics Engineer',
  tier: 'realistic',
  fitRationale: 'x',
  salaryRange: '₹20–30 LPA',
  upskills: [],
  firstMove: null,
  ambitionCheck: { verdict: 'aligned', note: 'x' },
};

function seed(over: Record<string, unknown>) {
  localStorage.setItem(
    'hachi:session',
    JSON.stringify({
      stage: 'UNDERSTANDING',
      profile: { name: 'Sam', skills: [] },
      messages: [{ id: 'm', role: 'assistant', content: 'hi', createdAt: '' }],
      deckCount: 0,
      shownPaths: [],
      chosenPath: null,
      roadmap: null,
      roadmapVersion: 0,
      ...over,
    })
  );
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

describe('CareerHome', () => {
  it('with nothing saved, offers the two ways in and says where things will be kept', async () => {
    render(<CareerHome />);
    expect(await screen.findByRole('heading', { name: 'Nothing saved here yet.' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Find your direction' })).toHaveAttribute('href', '/explore');
    expect(screen.getByRole('link', { name: 'Review your resume' })).toHaveAttribute('href', '/review');
  });

  it('with a plan, leads with this week — the first week with anything left', async () => {
    seed({ stage: 'ROADMAP', chosenPath: PATH, roadmap: ROADMAP, roadmapVersion: 1 });
    localStorage.setItem('hachi:session:plan-progress:v1', JSON.stringify({ v: 2, done: ['learn sql joins', 'read the dbt docs'] }));

    render(<CareerHome />);
    expect(await screen.findByRole('heading', { name: 'This week: First model' })).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuetext', '2 of 3 items done');
  });

  it('ticks from home are the same ticks the plan reads', async () => {
    seed({ stage: 'ROADMAP', chosenPath: PATH, roadmap: ROADMAP, roadmapVersion: 1 });
    render(<CareerHome />);

    await userEvent.click(await screen.findByRole('checkbox', { name: 'Learn SQL joins' }));

    expect(screen.getByRole('checkbox', { name: 'Learn SQL joins' })).toBeChecked();
    expect([...loadPlanProgress(localStorage, 1, ROADMAP as never)]).toEqual(['learn sql joins']);
  });

  it('sends an interrupted plan back to the conversation that can finish it', async () => {
    seed({ stage: 'ROADMAP', chosenPath: PATH, roadmap: null });
    render(<CareerHome />);
    expect(await screen.findByRole('heading', { name: /didn’t finish building/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Finish building it' })).toHaveAttribute('href', '/explore');
  });

  it('lists saved reviews and job matches, each opening the saved copy', async () => {
    const review = saveReview({
      path: 'against_job',
      jobTitle: 'Backend Engineer',
      company: 'Shannon Ledger',
      response: {
        result: { persona: 'mid_level', path: 'against_job', findings: [], requirementCoverage: [{ status: 'covered' }, { status: 'absent' }] },
        groups: [],
      } as unknown as ReviewResponse,
    });
    render(<CareerHome />);
    const link = await screen.findByRole('link', { name: 'Backend Engineer at Shannon Ledger' });
    expect(link).toHaveAttribute('href', `/review?saved=${review.id}`);
    expect(screen.getByText(/1 of 2 requirements shown/)).toBeInTheDocument();
  });

  it('deletes everything only after confirming, and then really has nothing', async () => {
    seed({ stage: 'ROADMAP', chosenPath: PATH, roadmap: ROADMAP, roadmapVersion: 1 });
    saveReview({ path: 'independent', jobTitle: null, company: null, response: { result: { persona: 'student', findings: [] }, groups: [] } as unknown as ReviewResponse });
    const user = userEvent.setup();
    render(<CareerHome />);

    await user.click(await screen.findByRole('button', { name: 'Delete everything stored here' }));
    expect(screen.getByRole('button', { name: 'Keep it' })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Delete everything' }));

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Nothing saved here yet.' })).toBeInTheDocument());
    expect(sessionStatus(readSession())).toBe('none');
    expect(localStorage.getItem('hachi:session:review-history')).toBeNull();
  });
});
