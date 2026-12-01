import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TrajectoryHero, VIEW, TIER_ROWS, branchPath } from './Trajectory';
import { HERO_DIRECTIONS } from '@/components/landing/HeroDirections';
import sampleRun from '@/components/landing/sample-run.json';
import { TIER_TIMELINE } from '@/lib/ai/tiers';

/* =====================================================================================
 * The hero trajectory.
 *
 * What used to make it feel broken, and what is held here:
 *   - hovering a destination grew the card under the diagram and re-centred the whole hero,
 *     headline included (measured: up to 32px on desktop, the next section up to 94px on a
 *     phone) → every card is always rendered, so the card area never changes size;
 *   - moving between destinations passed through "nothing selected", so the card blinked out
 *     to a sentence and back → there is always a card, and leaving waits a moment;
 *   - only a 34px dot responded, not its title → each whole row is the button.
 * ===================================================================================== */

afterEach(() => {
  vi.useRealTimers();
});

const byTier = (tier: string) => HERO_DIRECTIONS.find((d) => d.tier === tier)!;
const aimHere = byTier('realistic');
const stretch = byTier('ambitious');
const safest = byTier('conservative');

/** The card currently shown (the one not hidden). */
function shownCard(container: HTMLElement) {
  return [...container.querySelectorAll('[id*="-card-"]')].find((c) => c.getAttribute('aria-hidden') === 'false');
}

describe('TrajectoryHero', () => {
  it('lists the directions top to bottom as biggest stretch, aim here, safest step', () => {
    render(<TrajectoryHero destinations={HERO_DIRECTIONS} />);
    const names = screen.getAllByRole('button').map((b) => b.textContent);
    expect(names).toEqual([
      `Biggest stretch${stretch.label}`,
      `Aim here${aimHere.label}`,
      `Safest step${safest.label}`,
    ]);
  });

  it('already explains a direction at rest — the one Hachi points at — rather than an empty prompt', () => {
    const { container } = render(<TrajectoryHero destinations={HERO_DIRECTIONS} />);
    expect(shownCard(container)).toHaveTextContent(aimHere.label);
    expect(screen.getByRole('button', { name: new RegExp(aimHere.label) })).toHaveAttribute('aria-pressed', 'true');
  });

  it('keeps every card rendered, so changing it never changes the page layout', () => {
    const { container } = render(<TrajectoryHero destinations={HERO_DIRECTIONS} />);
    const cards = container.querySelectorAll('[id*="-card-"]');
    expect(cards).toHaveLength(3);
    // All in one grid cell: the area is as tall as the tallest card at all times.
    for (const card of cards) expect(card.className).toContain('[grid-area:1/1]');
  });

  it('swaps the card on hover, and on leaving returns to "aim here" without blinking through nothing', async () => {
    vi.useFakeTimers();
    const { container } = render(<TrajectoryHero destinations={HERO_DIRECTIONS} />);
    const stretchButton = screen.getByRole('button', { name: new RegExp(stretch.label) });
    const safestButton = screen.getByRole('button', { name: new RegExp(safest.label) });

    fireEvent.mouseEnter(stretchButton);
    expect(shownCard(container)).toHaveTextContent(stretch.label);

    // Crossing the gap to the next row: the card does not drop back in between.
    fireEvent.mouseLeave(stretchButton);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });
    expect(shownCard(container)).toHaveTextContent(stretch.label);
    fireEvent.mouseEnter(safestButton);
    expect(shownCard(container)).toHaveTextContent(safest.label);

    fireEvent.mouseLeave(safestButton);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(shownCard(container)).toHaveTextContent(aimHere.label);
  });

  it('keeps a tapped or focused direction chosen', async () => {
    const { container } = render(<TrajectoryHero destinations={HERO_DIRECTIONS} />);
    await userEvent.click(screen.getByRole('button', { name: new RegExp(safest.label) }));
    expect(shownCard(container)).toHaveTextContent(safest.label);
  });

  it('describes each direction to assistive tech through its own card', () => {
    render(<TrajectoryHero destinations={HERO_DIRECTIONS} />);
    for (const d of [stretch, aimHere, safest]) {
      const button = screen.getByRole('button', { name: new RegExp(d.label) });
      const card = document.getElementById(button.getAttribute('aria-describedby')!)!;
      expect(card).toHaveTextContent(d.calibration);
    }
  });

  it('draws each branch forward from you to its row, never doubling back', () => {
    for (const tier of ['ambitious', 'realistic', 'conservative'] as const) {
      // M x y H x C x1 y1, x2 y2, x y
      const m = branchPath(tier).match(
        /^M ([\d.]+) ([\d.]+) H ([\d.]+) C ([\d.]+) ([\d.]+), ([\d.]+) ([\d.]+), ([\d.]+) ([\d.]+)$/
      )!;
      const [, mx, , hx, c1x, , c2x, , ex, ey] = m.map(Number);
      const xs = [mx, hx, c1x, c2x, ex];
      for (let i = 1; i < xs.length; i++) expect(xs[i]).toBeGreaterThanOrEqual(xs[i - 1]);
      expect(ey).toBeCloseTo(VIEW.height * TIER_ROWS[tier]);
    }
  });

  it('speaks to any field: no sample job title appears on the homepage illustration', () => {
    render(<TrajectoryHero destinations={HERO_DIRECTIONS} />);
    const text = document.body.textContent ?? '';
    for (const sample of sampleRun.paths) {
      expect(text).not.toContain(sample.title.split(/\s[—–(]|\s\(/)[0].trim());
    }
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Biggest stretchChange direction',
      'Aim hereStep up',
      'Safest stepGrow where you are',
    ]);
  });

  it('promises the same timelines the plan generator works to', () => {
    for (const d of HERO_DIRECTIONS) {
      expect(d.detail).toContain(TIER_TIMELINE[d.tier].monthsLabel.replace('-', '–'));
    }
  });
});
