import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CareerPlan } from './CareerPlan';
import type { CareerPath, Roadmap } from '@/lib/ai/schemas';
import { READING_GAP_PX } from '@/lib/reading-scroll';

/* =====================================================================================
 * Opening a phase starts the reader at its beginning.
 *
 * The phases are an accordion: opening one closes the long one above it, and the page used to
 * land part-way through the phase just opened. jsdom has no layout, so positions are stubbed.
 * ===================================================================================== */

const PATH: CareerPath = {
  title: 'Platform Engineer',
  tier: 'realistic',
  fitRationale: 'Four years on backend systems.',
  salaryRange: '₹18–24 LPA',
  upskills: ['Kubernetes'],
  firstMove: 'Ship one internal tool.',
  ambitionCheck: { verdict: 'aligned', note: 'Matches the evidence.' },
};

const week = (n: number) => ({ week: n, focus: `Focus ${n}`, items: [`Item ${n}a`, `Item ${n}b`] });
const ROADMAP: Roadmap = {
  skillLevel: 'good',
  summary: 'A short hop from where you are.',
  weeklyHoursCommitment: '6-8 hours/week',
  totalWeeks: 6,
  totalDuration: '6 weeks',
  phases: [
    { type: 'course', title: 'Foundations', description: null, weeks: [week(1), week(2)] },
    { type: 'project', title: 'Build it', description: null, weeks: [week(3), week(4)] },
    { type: 'application', title: 'Apply', description: null, weeks: [week(5), week(6)] },
  ],
};

const HEADER_BOTTOM = 65;
let scrollTo: ReturnType<typeof vi.fn>;

beforeEach(() => {
  scrollTo = vi.fn();
  window.scrollTo = scrollTo as unknown as typeof window.scrollTo;
  Object.defineProperty(window, 'scrollY', { value: 1500, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: 900, configurable: true });
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

/** Stubs where the site header ends and where phase `index` starts on screen. */
function layout(index: number, top: number) {
  const header = document.createElement('header');
  header.getBoundingClientRect = () => ({ bottom: HEADER_BOTTOM }) as DOMRect;
  document.body.prepend(header);
  const card = document.getElementById(`phase-card-${index}`)!;
  card.getBoundingClientRect = () => ({ top }) as DOMRect;
}

function renderPlan() {
  return render(
    <CareerPlan
      profile={null}
      chosenPath={PATH}
      roadmap={ROADMAP}
      roadmapVersion={1}
      onAdjust={vi.fn()}
      onAskHachi={vi.fn()}
      isAdjusting={false}
    />
  );
}

describe('CareerPlan phases', () => {
  it('brings a phase whose top went above the screen back to its beginning when it is opened', async () => {
    renderPlan();
    // Phase 3 is closed; once phase 1 above it collapses, its top is 300px above the viewport.
    layout(2, -300);
    await userEvent.click(screen.getByRole('button', { name: /Apply/ }));
    expect(screen.getByRole('button', { name: /Apply/ })).toHaveAttribute('aria-expanded', 'true');
    expect(scrollTo).toHaveBeenCalledWith(
      expect.objectContaining({ top: 1500 - 300 - HEADER_BOTTOM - READING_GAP_PX })
    );
  });

  it('does not move the page when the opened phase already starts near the top', async () => {
    renderPlan();
    layout(1, 120);
    await userEvent.click(screen.getByRole('button', { name: /Build it/ }));
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('does not scroll when a phase is closed', async () => {
    renderPlan();
    layout(0, -300);
    // Phase 1 is open by default; closing it must not move the page.
    await userEvent.click(screen.getByRole('button', { name: /Foundations/ }));
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('scrolls without animation under reduced motion', async () => {
    renderPlan();
    layout(2, -300);
    await userEvent.click(screen.getByRole('button', { name: /Apply/ }));
    // The shared test setup reports reduced motion.
    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ behavior: 'auto' }));
  });
});
