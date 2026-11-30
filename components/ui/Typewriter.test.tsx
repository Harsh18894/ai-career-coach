import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { TypeText } from './Typewriter';
import { ReviewInProgress } from '@/components/review/ReviewInProgress';
import type { Finding } from '@/lib/resume-review/schemas';

/* =====================================================================================
 * Typing, with motion on. The shared setup reports reduced motion (so other tests see text
 * whole); these replace it and drive animation frames with fake timers.
 * ===================================================================================== */

const originalMatchMedia = window.matchMedia;

function motion(reduced: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: reduced && query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
}

beforeEach(() => {
  motion(false);
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout'] });
});

afterEach(() => {
  vi.useRealTimers();
  window.matchMedia = originalMatchMedia;
});

const TEXT = 'Solid engineering, under-quantified. Most bullets describe duties rather than results.';

/** Advances the clock in small steps, letting React run effects between them (as real frames do). */
async function runFor(ms: number) {
  for (let t = 0; t < ms; t += 50) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });
  }
}

/** The letters on screen (the typed, aria-hidden part, or the whole text once finished). */
function onScreen(container: HTMLElement): string {
  const typed = container.querySelector('[aria-hidden="true"]');
  return (typed ?? container).textContent ?? '';
}

describe('TypeText', () => {
  it('types the text out over time, about 120 characters a second', async () => {
    const onDone = vi.fn();
    const { container } = render(<TypeText text={TEXT} onDone={onDone} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });
    const early = onScreen(container).length;
    expect(early).toBeGreaterThan(0);
    expect(early).toBeLessThan(TEXT.length);
    expect(TEXT.startsWith(onScreen(container))).toBe(true);
    expect(onDone).not.toHaveBeenCalled();

    await runFor(2000);
    expect(onScreen(container)).toBe(TEXT);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('gives screen readers the whole text while the letters are still typing', async () => {
    render(<TypeText text={TEXT} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });
    expect(screen.getByText(TEXT)).toHaveClass('sr-only');
  });

  it('shows the text whole under reduced motion', () => {
    motion(true);
    const onDone = vi.fn();
    const { container } = render(<TypeText text={TEXT} onDone={onDone} />);
    expect(container.textContent).toBe(TEXT);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('does not start until it is its turn', async () => {
    const { container } = render(<TypeText text={TEXT} start={false} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(onScreen(container)).toBe('');
  });
});

const finding = (id: string, reason: string): Finding => ({
  id,
  dimension: 'quantified_impact',
  severity: 'improvement',
  targetBulletId: null,
  targetSection: 'EXPERIENCE',
  originalText: '',
  suggestedText: null,
  reason,
  addedPlaceholders: [],
  claimsToCheck: null,
});

describe('ReviewInProgress typing', () => {
  it('types the read, then each fix in turn, and says when everything shown has been typed', async () => {
    const onAllTyped = vi.fn();
    render(
      <ReviewInProgress
        overall="A solid base with room to show results."
        findings={[finding('f1', 'First fix reason.'), finding('f2', 'Second fix reason.')]}
        groups={[]}
        onAllTyped={onAllTyped}
      />
    );
    // The read starts first; the fixes wait their turn and are not on screen yet.
    expect(screen.queryByText('First fix reason.')).not.toBeInTheDocument();
    expect(screen.queryByText('Second fix reason.')).not.toBeInTheDocument();

    await runFor(3000);
    expect(screen.getByText('First fix reason.')).toBeInTheDocument();
    expect(screen.getByText('Second fix reason.')).toBeInTheDocument();
    expect(onAllTyped).toHaveBeenCalledTimes(1);
  });
});
