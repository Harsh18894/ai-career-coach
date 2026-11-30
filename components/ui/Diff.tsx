import React, { useMemo } from 'react';
import { wordDiff, addedWordCount } from '@/lib/word-diff';

/* =====================================================================================
 * Diff — a rewrite shown as the edit it is.
 *
 * The rewrite reads as normal text; words Hachi ADDED are underlined in the action colour, and
 * words it took out appear struck through and muted. That makes the one thing the person must
 * judge — "is everything Hachi added true of me?" — visible before they copy it, rather than
 * hidden inside fluent prose. See lib/word-diff.ts for why this matters more than it looks.
 *
 * <ins>/<del> are not announced by most screen readers, so each change also carries a short
 * spoken marker ("added", "removed").
 * ===================================================================================== */

export function Diff({
  before,
  after,
  className = '',
  renderText = (text) => text,
}: {
  before: string;
  after: string;
  className?: string;
  /** How a run of text is drawn — e.g. to keep [placeholders] highlighted inside the diff. */
  renderText?: (text: string) => React.ReactNode;
}) {
  const segments = useMemo(() => wordDiff(before, after), [before, after]);

  return (
    <p className={`leading-relaxed ${className}`}>
      {segments.map((segment, i) => {
        if (segment.type === 'added') {
          return (
            <ins key={i} className="underline decoration-hachi decoration-2 underline-offset-[3px]">
              <span className="sr-only">added: </span>
              {renderText(segment.text)}
            </ins>
          );
        }
        if (segment.type === 'removed') {
          return (
            <del key={i} className="text-ink-muted decoration-ink-muted">
              <span className="sr-only">removed: </span>
              {renderText(segment.text)}
            </del>
          );
        }
        return <span key={i}>{renderText(segment.text)}</span>;
      })}
    </p>
  );
}

/** How many words the person would be vouching for by copying this rewrite. */
export function useAddedWordCount(before: string, after: string): number {
  return useMemo(() => addedWordCount(wordDiff(before, after)), [before, after]);
}
