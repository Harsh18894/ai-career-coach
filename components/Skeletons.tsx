'use client';

import React from 'react';

/* =====================================================================================
 * Skeletons for the two long non-streamed waits.
 *
 * generatePaths (~34s) and generateRoadmap (~32s) are the only places left in the app where
 * something takes half a minute and cannot stream. B3 removed the reasoning waste everywhere it
 * was safe to; what remains at those two call sites is the model genuinely working, so the
 * honest response is to make the wait legible rather than to keep shaving it.
 *
 * Sized to the real content on purpose. A skeleton smaller than what replaces it produces a jump
 * at the exact moment the user starts reading, which is worse than no skeleton — the layout
 * moves under their eyes. Each block below mirrors the padding and line count of the component
 * that takes its place, so the swap is a fill rather than a reflow:
 *
 *   PathDeckSkeleton  -> PathComparison: a heading, then three columns of labelled rows
 *                        (stacked on narrow screens), each topped by a heavy rule
 *   RoadmapSkeleton   -> RoadmapTitleCard (p-5, title line, two meta chips)
 *
 * aria-hidden throughout: the loading state is announced once by the live region alongside it,
 * and a screen reader reading out a dozen empty placeholder boxes is noise, not information.
 * ===================================================================================== */

/** One shimmering block. `animate-pulse` is Tailwind's built-in; no custom keyframes needed. */
function Bar({ className = '' }: { className?: string }) {
  return <div className={`rounded bg-border-soft animate-pulse ${className}`} />;
}

/** Mirrors one column of PathComparison: tier line, title, sentence, then labelled rows. */
export function PathColumnSkeleton({ className = '' }: { className?: string }) {
  return (
    <div className={`border-t-2 border-border-soft pt-3 ${className}`}>
      <Bar className="h-3 w-28" />
      <Bar className="mt-2.5 h-6 w-4/5" />
      <Bar className="mt-2 h-4 w-3/5" />
      {[0, 1, 2, 3].map((row) => (
        <div key={row} className="mt-4 border-t border-border-soft pt-3">
          <Bar className="h-3 w-20" />
          <Bar className="mt-2 h-4 w-full" />
          <Bar className="mt-1.5 h-4 w-2/3" />
        </div>
      ))}
    </div>
  );
}

/** Three columns, because the deck is always exactly three. */
export function PathDeckSkeleton() {
  return (
    <div aria-hidden="true" className="my-8">
      {/* The comparison's heading and its one-line introduction. */}
      <Bar className="h-7 w-80 max-w-full" />
      <Bar className="mt-2 h-4 w-full max-w-xl" />
      <div className="mt-6 grid gap-x-8 gap-y-10 lg:grid-cols-3">
        <PathColumnSkeleton />
        <PathColumnSkeleton />
        <PathColumnSkeleton />
      </div>
    </div>
  );
}

/** Mirrors RoadmapTitleCard, which is what replaces it. */
export function RoadmapSkeleton() {
  return (
    <div aria-hidden="true" className="my-8 rounded-sheet border border-border-soft bg-surface p-5">
      <div className="flex items-start gap-4">
        <Bar className="h-10 w-10 rounded-sheet flex-shrink-0" />
        <div className="flex-1 min-w-0">
          <Bar className="h-5 w-1/2" />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Bar className="h-5 w-28" />
            <Bar className="h-5 w-36" />
          </div>
        </div>
      </div>
    </div>
  );
}
