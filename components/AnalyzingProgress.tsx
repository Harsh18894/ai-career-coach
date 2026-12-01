'use client';

import React, { useEffect, useState } from 'react';
import { HachiMark } from '@/components/brand/HachiMark';

/* =====================================================================================
 * The waiting screen for a long model call — honest by construction.
 *
 * This replaced a component that rotated through five named "steps" on a 3.2-second timer and
 * looped back to the first one (`% steps.length`). Nothing drove those steps: each wait is ONE
 * model call that cannot report progress, so on a 40-second deck the user watched the same
 * sequence restart twice, and some lines named checks the code never ran. That is precisely the
 * fluent-but-hollow impression the rest of the product is built to avoid.
 *
 * So the rules now are:
 *   - A stage names only what is actually happening. A stage changes only when the caller's
 *     real work moves on (see the intake, which genuinely makes two calls in sequence).
 *   - The typical duration is stated, from measured call times (llm_call durationMs in the
 *     logs), so the wait has a known shape instead of an indefinite spinner.
 *   - Past 20 seconds the elapsed time is shown, so a slow call reads as slow, not as stalled.
 *   - Past the typical maximum, it says so plainly — the server's own timeouts end a stuck call,
 *     and the caller then offers a retry, so "it will stop on its own" is true.
 *
 * Screen readers hear the stage when it changes (role="status"), not a number every second:
 * the ticking counter is aria-hidden.
 * ===================================================================================== */

export interface WaitStage {
  /** What is happening, in the user's terms. */
  title: string;
  /** One line of context — never a claim about a check that does not run. */
  detail: string;
  /** Measured range for this call, in seconds. */
  typicalSeconds: [number, number];
}

/** extractProfile — measured 3.2–6.0 s on gpt-6-luna (2026-12-01; was 7.6–10.4 s on gpt-5-nano). */
export const INTAKE_READING: WaitStage = {
  title: 'Reading your resume',
  detail: 'Pulling out your roles, skills and dates.',
  typicalSeconds: [3, 10],
};

/** generateOpeningMessage — measured 3.4–6.9 s on gpt-6-luna (2026-12-01). */
export const INTAKE_OPENER: WaitStage = {
  title: 'Writing Hachi’s first question',
  detail: 'Based on what stood out in your resume.',
  typicalSeconds: [3, 10],
};

/** generatePaths — streamed; measured on gpt-6-luna in app sessions (2026-12-01): first token
 * 15.3 s median, whole deck 21.0 s median, 26.3 s worst of 6 (was 22.6–37.0 s on gpt-5-mini). */
export const PATH_GENERATION: WaitStage = {
  title: 'Writing your three paths',
  detail: 'From your background and everything you have said here.',
  typicalSeconds: [15, 30],
};

/** generateRoadmap — measured on gpt-6-luna in app sessions (2026-12-01): 16.2 s median, 23.1 s
 * worst of 6 (was 26.3–32.3 s on gpt-5-mini). */
export const ROADMAP_GENERATION: WaitStage = {
  title: 'Building your week-by-week plan',
  detail: 'Sized to where you are starting from on this path.',
  typicalSeconds: [10, 25],
};

const SHOW_ELAPSED_AFTER_S = 20;
/** How far past the typical maximum before the copy admits it is slow. */
const SLOW_MARGIN_S = 15;

interface AnalyzingProgressProps {
  stage: WaitStage;
  /** e.g. "Step 1 of 2" — only when the caller really has sequential steps. */
  stepLabel?: string;
}

/** The clock belongs to the stage: a new stage is a new wait, so the timer remounts with it.
 * Keyed on the title rather than the object, so a caller re-creating an equal stage object
 * does not reset the count. */
export default function AnalyzingProgress(props: AnalyzingProgressProps) {
  return <WaitClock key={props.stage.title} {...props} />;
}

function WaitClock({ stage, stepLabel }: AnalyzingProgressProps) {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const startedAt = Date.now();
    const id = setInterval(() => setElapsed(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => clearInterval(id);
  }, []);

  const [min, max] = stage.typicalSeconds;
  const typical = min <= 5 && max <= 10 ? `Usually under ${max} seconds.` : `Usually ${min}–${max} seconds.`;
  const slow = elapsed > max + SLOW_MARGIN_S;

  return (
    <div className="mx-auto flex max-w-sm flex-col items-center justify-center gap-4 text-center">
      <HachiMark size={40} state="thinking" className="text-ink" />
      <div role="status" className="space-y-1">
        {stepLabel && (
          <p className="text-caption font-semibold uppercase tracking-[0.14em] text-ink-muted">{stepLabel}</p>
        )}
        <p className="text-base font-medium text-ink">{stage.title}</p>
        <p className="text-sm text-ink-muted">{stage.detail}</p>
      </div>
      <p className="text-sm text-ink-muted">
        {slow ? (
          'Taking longer than usual. If something has gone wrong it will stop on its own, and you can try again.'
        ) : (
          <>
            {typical}
            {elapsed >= SHOW_ELAPSED_AFTER_S && (
              <span aria-hidden="true" className="tabular-nums"> {elapsed} seconds so far.</span>
            )}
          </>
        )}
      </p>
    </div>
  );
}
