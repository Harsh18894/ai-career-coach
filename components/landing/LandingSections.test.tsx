import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LandingSections } from './LandingSections';
import sampleRun from './sample-run.json';
import { TIER_TIMELINE } from '@/lib/ai/tiers';
import type { CareerPath } from '@/lib/ai/schemas';

/* =====================================================================================
 * The homepage: every way in leads somewhere real, the sample costs nothing to explore, and
 * the questions are readable without opening them.
 * ===================================================================================== */

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/' }));
const track = vi.fn();
vi.mock('@/lib/analytics', () => ({ track: (...args: unknown[]) => track(...args) }));

const fetchMock = vi.fn();
beforeEach(() => {
  track.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('homepage', () => {
  it('says what it is in one heading', () => {
    render(<LandingSections />);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('See where your experience can take you.');
    expect(screen.getByText('Free AI career coach')).toBeInTheDocument();
  });

  it('gives each intent its own way in, each leading to the right place', () => {
    render(<LandingSections />);
    expect(screen.getAllByRole('button', { name: /Find my career paths/ }).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole('link', { name: 'Review my resume' })).toHaveAttribute('href', '/review');
    expect(screen.getByRole('link', { name: 'Check your resume against the job' })).toHaveAttribute('href', '/review?mode=job');
    expect(screen.getByRole('link', { name: 'How your data is handled' })).toHaveAttribute('href', '/privacy');
  });

  it('counts which call to action was used, by a fixed id', async () => {
    render(<LandingSections />);
    await userEvent.click(screen.getByRole('link', { name: 'Review my resume' }));
    expect(track).toHaveBeenCalledWith('cta_click', { cta: 'hero_review' });
  });

  it('has every question’s answer in the page before it is opened', () => {
    const { container } = render(<LandingSections />);
    const details = container.querySelectorAll('details');
    expect(details.length).toBeGreaterThanOrEqual(5);
    for (const d of details) expect(d.open).toBe(false);
    // Readable without a click: present in the document (search engines, no-JS readers).
    expect(container.textContent).toContain('keeps your resume for up to 30 minutes, then deletes it');
    expect(container.textContent).toContain('There is no made-up match score');
  });

  it('lets the sample be explored without a single model call', async () => {
    render(<LandingSections />);
    const tabs = screen.getAllByRole('tab');
    await userEvent.click(tabs[2]);
    await userEvent.click(tabs[0]);
    for (const phase of screen.getAllByRole('button', { pressed: false })) await userEvent.click(phase);
    // Nothing went to the coach or the review — only (mocked) analytics, if anything.
    expect(fetchMock.mock.calls.filter(([url]) => String(url).includes('/api/coach') || String(url).includes('/api/resume-review'))).toEqual([]);
  });
});

describe('the sample journey', () => {
  const paths = sampleRun.paths as unknown as CareerPath[];
  const plans = sampleRun.plans as Record<string, { totalWeeks: number; phases: unknown[] }>;

  it('is one coherent run: three tiers, and a plan for every path', () => {
    expect(paths.map((p) => p.tier).sort()).toEqual(['ambitious', 'conservative', 'realistic']);
    for (const p of paths) expect(plans[p.title]?.phases.length).toBeGreaterThan(0);
  });

  it('has plans whose length fits their tier, as the product promises', () => {
    for (const p of paths) {
      const { minWeeks, maxWeeks } = TIER_TIMELINE[p.tier];
      expect(plans[p.title].totalWeeks).toBeGreaterThanOrEqual(minWeeks);
      expect(plans[p.title].totalWeeks).toBeLessThanOrEqual(Math.round(maxWeeks * 1.5));
    }
  });

  it('opens on "Aim here", and choosing another direction changes its reasoning and its plan together', async () => {
    render(<LandingSections />);
    const realistic = paths.find((p) => p.tier === 'realistic')!;
    const ambitious = paths.find((p) => p.tier === 'ambitious')!;
    const panel = screen.getByRole('tabpanel');
    expect(within(panel).getByRole('heading', { level: 3 })).toHaveTextContent(realistic.title);

    // Keyboard, as a tablist should: arrow to the next direction.
    screen.getAllByRole('tab')[1].focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(within(screen.getByRole('tabpanel')).getByRole('heading', { level: 3 })).toHaveTextContent(ambitious.title);
    expect(screen.getByRole('tabpanel')).toHaveTextContent(`${plans[ambitious.title].totalWeeks} weeks`);
    expect(track).toHaveBeenCalledWith('demo_interacted');
  });
});
