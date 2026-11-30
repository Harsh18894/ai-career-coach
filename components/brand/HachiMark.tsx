import React from 'react';
import { BRAND } from '@/lib/brand';

/* =====================================================================================
 * Hachi's mark.
 *
 * A lowercase h drawn as one thin line: the stem is where you are, the shoulder branches off it
 * and comes down to the orange dot — the next move. It is the trajectory diagram on the landing
 * page reduced to a letter, and the dot is the same dot that punctuates the wordmark and means
 * "you" in that diagram. One stroke weight, round ends, nothing filled except the dot: light
 * enough to sit beside text, simple enough to survive at 16px.
 *
 * Three states, because the mark is also how Hachi shows it is working:
 *   idle      the mark at rest
 *   thinking  the branch draws itself in and out along the path, and the dot lands each time
 *   typing    a reply is arriving: the branch holds, the dot breathes
 * Both animations stop under prefers-reduced-motion (see globals.css), leaving the mark whole.
 *
 * The geometry lives in BRANCH / STEM / DOT so the favicon (app/icon.svg) can be checked against
 * it — a test asserts they match.
 * ===================================================================================== */

/** The drawing is made on a 24-unit grid; the viewBox is cropped square around the glyph (with
 * its line and dot) so that `size` is the size you see, not the size of an empty box around it. */
export const MARK_VIEWBOX = { x: 3, y: 2.6, size: 19 };
export const STEM = 'M7.5 4V20';
export const BRANCH = 'M7.5 13C7.5 10.2 9.6 8.5 12 8.5C14.6 8.5 16.5 10.3 16.5 13V15.6';
export const DOT = { cx: 16.5, cy: 19.2, r: 1.85 };

export type HachiMarkState = 'idle' | 'thinking' | 'typing';

export function HachiMark({
  size = 20,
  state = 'idle',
  weight,
  className = '',
  title,
}: {
  /** Rendered size in CSS pixels (square). */
  size?: number;
  state?: HachiMarkState;
  /** Line weight in CSS pixels at the rendered size. Defaults to a light 1.5px, 2px from 32px up. */
  weight?: number;
  className?: string;
  /** Give the mark a name only where it stands alone; beside the wordmark it is decorative. */
  title?: string;
}) {
  const px = weight ?? (size >= 32 ? 2 : 1.5);
  const strokeWidth = (px * MARK_VIEWBOX.size) / size;
  return (
    <svg
      width={size}
      height={size}
      viewBox={`${MARK_VIEWBOX.x} ${MARK_VIEWBOX.y} ${MARK_VIEWBOX.size} ${MARK_VIEWBOX.size}`}
      fill="none"
      className={`hachi-mark shrink-0 ${state !== 'idle' ? `hachi-mark--${state}` : ''} ${className}`}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      <path d={STEM} stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" />
      <path
        className="hachi-mark__branch"
        d={BRANCH}
        pathLength={1}
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle className="hachi-mark__dot" cx={DOT.cx} cy={DOT.cy} r={DOT.r} fill="var(--signal)" />
    </svg>
  );
}

/** The lockup: mark and name. Used in the header and footer. */
export function HachiLogo({ size = 20, className = '' }: { size?: number; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-ink ${className}`}>
      <HachiMark size={size} weight={1.75} />
      <span className="font-semibold tracking-[-0.015em]">{BRAND.name}</span>
    </span>
  );
}

/**
 * Hachi in the conversation: the mark on a light disc. Replaces a solid ink circle with a dot in
 * it — the same idea, at a fraction of the visual weight beside a column of serif text.
 * Decorative: who is speaking is said in words by the message itself.
 */
export function HachiAvatar({ state = 'idle' }: { state?: HachiMarkState }) {
  return (
    <span
      aria-hidden="true"
      className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full border border-border-soft bg-surface text-ink"
    >
      <HachiMark size={17} state={state} weight={1.5} />
    </span>
  );
}
