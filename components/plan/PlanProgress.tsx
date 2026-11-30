import React from 'react';

/* =====================================================================================
 * The moving dot — the landing page's "you are here" made literal.
 *
 * The same orange dot that means "you" in the hero trajectory, sitting on the line between
 * today and the chosen direction, at the fraction of the plan actually ticked off. Ticking an
 * item moves it, over the `progress` duration; under reduced motion it is simply in its new
 * place. It is the only reward in the product, and it is a true one: it says how far along you
 * are, and nothing else — no points, no streaks.
 *
 * A real progressbar for assistive tech ("5 of 23 items done"); the drawing is decoration.
 * ===================================================================================== */

export function PlanProgress({
  done,
  total,
  destination,
  className = '',
}: {
  done: number;
  total: number;
  /** The chosen direction, named at the end of the line. */
  destination: string;
  className?: string;
}) {
  const fraction = total === 0 ? 0 : Math.min(1, done / total);
  const position = `${(fraction * 100).toFixed(2)}%`;
  const motion = 'transition-[left,width] duration-[var(--duration-progress)] ease-standard motion-reduce:transition-none';

  return (
    <div className={className}>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
        aria-valuetext={`${done} of ${total} items done`}
        aria-label={`Progress toward ${destination}`}
        className="relative h-6"
      >
        {/* The line from today to the destination. */}
        <span aria-hidden="true" className="absolute left-0 right-0 top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-border-soft" />
        {/* The distance covered. */}
        <span
          aria-hidden="true"
          className={`absolute left-0 top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-ink ${motion}`}
          style={{ width: position }}
        />
        {/* The destination. */}
        <span aria-hidden="true" className="absolute right-0 top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full bg-ink" />
        {/* You: the dot, over a soft halo. The halo is its own layer rather than a `ring`, because
            rings are how focus is drawn here and the signal orange is never a focus colour. */}
        <span
          aria-hidden="true"
          className={`absolute top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full bg-signal/20 ${motion}`}
          style={{ left: position }}
        />
        <span
          aria-hidden="true"
          className={`absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-signal ${motion}`}
          style={{ left: position }}
        />
      </div>
      <p className="mt-1.5 flex justify-between gap-3 text-caption text-ink-muted" aria-hidden="true">
        <span className="shrink-0 whitespace-nowrap tabular-nums">
          {done} of {total} done
        </span>
        <span className="min-w-0 truncate">{destination}</span>
      </p>
    </div>
  );
}
