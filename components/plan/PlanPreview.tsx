'use client';

import React, { useState } from 'react';
import type { Roadmap } from '@/lib/ai/schemas';
import { HachiMark } from '@/components/brand/HachiMark';
import { TypeText, useOnceWhen, useRevealQueue } from '@/components/ui/Typewriter';
import { withoutLeadingLevelLabel } from '@/lib/display';

/* =====================================================================================
 * The plan while it is being written.
 *
 * Shown in the conversation in place of a skeleton: the plan's level and length as soon as
 * Hachi has settled them, then each phase as it is finished — its weeks and what each week is
 * for. It types out letter by letter, one part after another, and reports when everything shown
 * has finished, so the full plan opens at /plan without cutting a sentence off. A preview of the
 * plan, not a second copy to tick off.
 * ===================================================================================== */

export type StreamingPlan = {
  header: Omit<Roadmap, 'phases'> | null;
  phases: Roadmap['phases'];
};

type Phase = Roadmap['phases'][number];

function weekRange(phase: Phase): string {
  const weeks = phase.weeks.map((w) => w.week);
  const first = Math.min(...weeks);
  const last = Math.max(...weeks);
  return first === last ? `Week ${first}` : `Weeks ${first}–${last}`;
}

const phaseLength = (phase: Phase) => phase.title.length + phase.weeks.reduce((n, w) => n + w.focus.length + 10, 0);

/** One phase: its title, then each week's line, typed in turn. */
function PhaseItem({ phase, queuedChars, onDone }: { phase: Phase; queuedChars: number; onDone: () => void }) {
  // 0: title; 1..n: week lines; n+1: done.
  const [step, setStep] = useState(0);
  const next = (at: number) => () => {
    if (step !== at) return;
    setStep(at + 1);
    if (at === phase.weeks.length) onDone();
  };
  return (
    <li className="grid gap-1.5 border-t border-border-soft pt-3">
      <p className="text-caption font-semibold uppercase tracking-[0.12em] text-ink-muted">{weekRange(phase)}</p>
      <h3 className="text-body font-semibold text-ink">
        <TypeText text={phase.title} queuedChars={queuedChars} onDone={next(0)} />
      </h3>
      <ul className="grid gap-1 text-small text-ink-muted">
        {phase.weeks.map((week, i) =>
          step >= i + 1 ? (
            <li key={week.week}>
              <span className="tabular-nums text-ink">Week {week.week}</span> ·{' '}
              <TypeText text={week.focus} queuedChars={queuedChars} onDone={next(i + 1)} />
            </li>
          ) : null
        )}
      </ul>
    </li>
  );
}

export function PlanPreview({
  plan,
  pathTitle,
  onAllTyped,
}: {
  plan: StreamingPlan;
  pathTitle?: string | null;
  /** Everything shown so far has finished typing. */
  onAllTyped?: () => void;
}) {
  const { header, phases } = plan;
  // Item 0 is the summary; items 1..n are the phases.
  const count = (header ? 1 : 0) + phases.length;
  const queue = useRevealQueue(count);
  useOnceWhen(queue.allDone, onAllTyped);
  const firstPhase = header ? 1 : 0;
  const queuedAfter = (index: number) =>
    phases.slice(Math.max(0, index - firstPhase + 1)).reduce((n, p) => n + phaseLength(p), 0);
  const phasesShown = phases.filter((_, i) => queue.started(firstPhase + i)).length;

  return (
    <section aria-labelledby="plan-preview-title" className="my-8 grid gap-5 border-l-2 border-ink pl-5">
      <div className="flex items-center gap-3">
        <HachiMark size={22} state="thinking" className="text-ink" />
        <div>
          <h2 id="plan-preview-title" className="text-small font-semibold text-ink">
            Writing your plan{pathTitle ? ` for ${pathTitle}` : ''}
          </h2>
          <p className="text-small text-ink-muted" aria-live="polite">
            {phasesShown === 0
              ? 'Working out where you are starting from.'
              : `${phasesShown} ${phasesShown === 1 ? 'phase' : 'phases'} written so far. The full plan opens when it is done.`}
          </p>
        </div>
      </div>

      {header && (
        <div className="grid gap-1.5">
          <p className="max-w-[68ch] font-voice text-[17px] leading-[1.6] text-ink">
            <TypeText
              text={withoutLeadingLevelLabel(header.summary)}
              queuedChars={queuedAfter(0)}
              onDone={() => queue.markDone(0)}
            />
          </p>
          <p className="text-small text-ink-muted">
            {header.totalDuration} · {header.weeklyHoursCommitment}
          </p>
        </div>
      )}

      {phasesShown > 0 && (
        <ol className="grid gap-4">
          {phases.map((phase, i) => {
            const index = firstPhase + i;
            if (!queue.started(index)) return null;
            return (
              <PhaseItem
                key={`${i}-${phase.title}`}
                phase={phase}
                queuedChars={queuedAfter(index)}
                onDone={() => queue.markDone(index)}
              />
            );
          })}
        </ol>
      )}
    </section>
  );
}
