'use client';

import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { advance, cutForTyping } from '@/lib/typewriter';

/* =====================================================================================
 * Text that types itself out — see lib/typewriter.ts for the pace and why.
 *
 * Accessibility: the typed characters are aria-hidden and the whole text is always present for
 * screen readers (sr-only), so assistive tech reads sentences, never letters. Under
 * prefers-reduced-motion the text appears whole at once.
 * ===================================================================================== */

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

function subscribeReducedMotion(onChange: () => void) {
  const query = typeof window !== 'undefined' ? window.matchMedia?.(REDUCED_MOTION) : undefined;
  query?.addEventListener?.('change', onChange);
  return () => query?.removeEventListener?.('change', onChange);
}

export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => (typeof window !== 'undefined' ? Boolean(window.matchMedia?.(REDUCED_MOTION).matches) : false),
    () => false
  );
}

/**
 * The visible part of `text`, typed out over time. Keeps going smoothly when `text` grows (a
 * reply still streaming in) and starts again if it is replaced by something shorter (a retry).
 *
 *   start        false holds it at nothing (an item waiting its turn)
 *   animate      false shows it whole (e.g. a message restored from an earlier visit)
 *   queuedChars  text waiting behind this one; a backlog speeds typing up
 */
export function useTypewriter(
  text: string,
  { start = true, animate = true, queuedChars = 0 }: { start?: boolean; animate?: boolean; queuedChars?: number } = {}
): { visible: string; done: boolean } {
  const reduced = usePrefersReducedMotion();
  const instant = reduced || !animate;
  const [shown, setShown] = useState(0);
  const shownRef = useRef(0);
  const queuedRef = useRef(queuedChars);

  useEffect(() => {
    queuedRef.current = queuedChars;
  }, [queuedChars]);

  useEffect(() => {
    if (instant || !start) return;
    // Replaced by something shorter: type the new text from the beginning.
    if (shownRef.current > text.length) shownRef.current = 0;
    let frame = 0;
    let last = performance.now();
    const step = (now: number) => {
      const next = advance(shownRef.current, text.length, now - last, queuedRef.current);
      last = now;
      if (Math.floor(next) !== Math.floor(shownRef.current)) setShown(Math.floor(next));
      shownRef.current = next;
      if (next < text.length) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [text, start, instant]);

  if (instant) return { visible: text, done: true };
  if (!start) return { visible: '', done: false };
  const count = Math.min(shown, text.length);
  return { visible: cutForTyping(text, count), done: count >= text.length };
}

/** Calls `fn` (the latest one) once each time `when` turns true. */
function useOnceWhen(when: boolean, fn: (() => void) | undefined) {
  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  }, [fn]);
  useEffect(() => {
    if (when) fnRef.current?.();
  }, [when]);
}

export function TypeText({
  text,
  start = true,
  animate = true,
  queuedChars = 0,
  onDone,
  className,
  render,
}: {
  text: string;
  start?: boolean;
  animate?: boolean;
  queuedChars?: number;
  onDone?: () => void;
  className?: string;
  /** How the typed text is drawn (e.g. with [placeholders] highlighted). Defaults to plain text. */
  render?: (visible: string) => React.ReactNode;
}) {
  const { visible, done } = useTypewriter(text, { start, animate, queuedChars });
  useOnceWhen(start && done, onDone);
  // Finished (or not animated): the text once, as plain content.
  if (done) {
    const content = render ? render(text) : text;
    return className ? <span className={className}>{content}</span> : <>{content}</>;
  }
  // Typing: the typed letters for the eye, the whole text for screen readers.
  return (
    <span className={className}>
      <span aria-hidden="true">{render ? render(visible) : visible}</span>
      <span className="sr-only">{text}</span>
    </span>
  );
}

/**
 * Items that type one after another, in order: item i starts when item i−1 has finished, so a
 * list being written reads as one writer rather than several at once. An item not started yet
 * is not shown at all. `allDone` turns true once every one of `count` items has finished.
 */
export function useRevealQueue(count: number) {
  const [cursor, setCursor] = useState(0);
  const markDone = useCallback((index: number) => setCursor((c) => Math.max(c, index + 1)), []);
  return {
    /** Whether item `index` has started typing (and so should be on screen). */
    started: (index: number) => index <= cursor,
    markDone,
    allDone: count > 0 && cursor >= count,
    cursor,
  };
}

export { useOnceWhen };
