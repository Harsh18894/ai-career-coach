import React from 'react';

/* =====================================================================================
 * StatusGlyph — a state shown three ways at once: a shape, a word, and a colour.
 *
 * Colour alone fails anyone who cannot tell the colours apart, and fails everyone on a washed
 * out screen, so the SHAPE carries the meaning (full / half / empty / tick) and the WORD
 * names it. Colour is the third, redundant cue. The word is always rendered — there is no
 * icon-only mode to forget a label in.
 *
 * Kinds are deliberately generic so one glyph set serves every place a state is shown:
 *   full     — present, shown, done well          (good)
 *   partial  — partly there                         (caution)
 *   empty    — not there / not on your resume       (muted: absent is not a failure)
 *   done     — completed, e.g. a plan item          (good)
 *   alert    — needs fixing first                   (critical)
 *   unknown  — can't tell from what is there          (muted, dashed: not the same as absent)
 * ===================================================================================== */

export type StatusKind = 'full' | 'partial' | 'empty' | 'done' | 'alert' | 'unknown';

const TONE: Record<StatusKind, string> = {
  full: 'text-state-good',
  partial: 'text-state-caution',
  empty: 'text-ink-muted',
  done: 'text-state-good',
  alert: 'text-state-critical',
  unknown: 'text-ink-muted',
};

function Glyph({ kind }: { kind: StatusKind }) {
  // 12px drawing in a 16px box; currentColor so the tone class sets it.
  const common = { width: 16, height: 16, viewBox: '0 0 16 16', 'aria-hidden': true } as const;
  switch (kind) {
    case 'full':
      return <svg {...common}><circle cx="8" cy="8" r="6" fill="currentColor" /></svg>;
    case 'partial':
      return (
        <svg {...common}>
          <circle cx="8" cy="8" r="5.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path d="M8 2.75 A5.25 5.25 0 0 1 8 13.25 Z" fill="currentColor" />
        </svg>
      );
    case 'empty':
      return <svg {...common}><circle cx="8" cy="8" r="5.25" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>;
    case 'done':
      return (
        <svg {...common}>
          <circle cx="8" cy="8" r="6" fill="currentColor" />
          <path d="M5.2 8.2 7.1 10 10.9 6" fill="none" stroke="white" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'unknown':
      return (
        <svg {...common}>
          <circle cx="8" cy="8" r="5.25" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2.2 2" />
          <circle cx="8" cy="8" r="1.4" fill="currentColor" />
        </svg>
      );
    case 'alert':
      return (
        <svg {...common}>
          <path d="M8 1.8 14.6 13.6H1.4Z" fill="currentColor" />
          <path d="M8 6v3.6M8 11.4v.1" stroke="white" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
  }
}

export function StatusGlyph({ kind, label, className = '' }: { kind: StatusKind; label: string; className?: string }) {
  return (
    <span className={`inline-flex min-h-6 items-center gap-1.5 text-small font-semibold ${TONE[kind]} ${className}`}>
      <Glyph kind={kind} />
      <span>{label}</span>
    </span>
  );
}
