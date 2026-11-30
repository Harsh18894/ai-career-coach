'use client';

import React from 'react';
import type { Finding } from '@/lib/resume-review/schemas';
import { HachiMark } from '@/components/brand/HachiMark';
import { FindingCard } from './FindingCard';
import { contextFor, type FindingGroup } from './ReviewResults';
import { TypeText, useOnceWhen, useRevealQueue } from '@/components/ui/Typewriter';

/* =====================================================================================
 * The review while it is being written.
 *
 * The honest read appears as soon as Hachi has written it, then each fix as it is finished —
 * but only fixes that have already passed the same checks the final review applies (a quote
 * that is really in the resume, no invented number, no unsupported claim). Nothing unchecked is
 * ever on screen. When the review is complete, the full grouped view replaces this one; the
 * caps that need the whole set are applied only then, so the final list can be a little
 * shorter, and is in severity order rather than the order things were written.
 *
 * Everything types out letter by letter, one item after another (the read, then each fix), so
 * the review reads as being written rather than arriving in blocks. onAllTyped tells the page
 * when everything shown has finished typing, so the full review never cuts a sentence off.
 * ===================================================================================== */

type Item = { kind: 'overall'; text: string } | { kind: 'finding'; finding: Finding };

const lengthOf = (item: Item) =>
  item.kind === 'overall' ? item.text.length : (item.finding.suggestedText ?? '').length + item.finding.reason.length;

export function ReviewInProgress({
  overall,
  findings,
  groups,
  onAllTyped,
}: {
  overall: string | null;
  findings: Finding[];
  groups: FindingGroup[];
  /** Everything shown so far has finished typing (called again if more arrives and finishes). */
  onAllTyped?: () => void;
}) {
  const items: Item[] = [
    ...(overall ? [{ kind: 'overall' as const, text: overall }] : []),
    ...findings.map((finding) => ({ kind: 'finding' as const, finding })),
  ];
  const queue = useRevealQueue(items.length);
  useOnceWhen(queue.allDone, onAllTyped);
  const queuedAfter = (index: number) => items.slice(index + 1).reduce((n, item) => n + lengthOf(item), 0);
  const firstFinding = overall ? 1 : 0;
  const count = findings.filter((_, i) => queue.started(firstFinding + i)).length;
  return (
    <section aria-labelledby="review-progress-title" className="grid gap-6">
      <div className="flex items-center gap-3">
        <HachiMark size={26} state="thinking" className="text-ink" />
        <div>
          <h2 id="review-progress-title" className="text-small font-semibold text-ink">
            Still reviewing
          </h2>
          {/* Polite and only on a change of count, so a screen reader hears progress without a
              running commentary. */}
          <p className="text-small text-ink-muted" aria-live="polite">
            {count === 0 ? 'Reading it line by line.' : `${count} ${count === 1 ? 'fix' : 'fixes'} so far, each already checked against your resume.`}
          </p>
        </div>
      </div>

      {overall && (
        <div className="grid gap-2">
          <p className="text-caption font-semibold uppercase tracking-[0.12em] text-ink-muted">The honest read</p>
          <p className="max-w-[68ch] font-voice text-[19px] leading-[1.55] text-ink">
            <TypeText text={overall} queuedChars={queuedAfter(0)} onDone={() => queue.markDone(0)} />
          </p>
        </div>
      )}

      {count > 0 && (
        <div>
          {findings.map((finding, i) => {
            const index = firstFinding + i;
            if (!queue.started(index)) return null;
            return (
              <FindingCard
                key={finding.id}
                finding={finding}
                context={contextFor(finding, groups)}
                typing={{ onDone: () => queue.markDone(index), queuedChars: queuedAfter(index) }}
              />
            );
          })}
        </div>
      )}

      <p className="text-small text-ink-muted">
        The full review, grouped and in order of importance, replaces this when it is done.
      </p>
    </section>
  );
}
