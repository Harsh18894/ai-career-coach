'use client';

import React, { useState } from 'react';
import { Check, Copy, ThumbsDown, ThumbsUp } from 'lucide-react';
import type { Severity } from '@/lib/resume-review/schemas';
import { StatusGlyph, type StatusKind } from '@/components/ui/StatusGlyph';

/* =====================================================================================
 * Small shared pieces of the review UI.
 * ===================================================================================== */

/**
 * Renders a suggested rewrite with its [bracketed placeholders] visually distinct.
 *
 * This is the visible half of the no-fabrication rule. The candidate has to be able to see at
 * a glance which parts are their own words and which are blanks they need to fill — a rewrite
 * that quietly reads as finished would invite them to paste a sentence containing "[X%]" into
 * a real resume.
 */
export function PlaceholderText({ text }: { text: string }) {
  const parts = text.split(/(\[[^\]]*\])/g);
  return (
    <>
      {parts.map((part, index) =>
        /^\[[^\]]*\]$/.test(part) ? (
          <mark
            key={index}
            className="mx-0.5 rounded-chip bg-state-caution-tint px-1 py-0.5 font-semibold text-state-caution ring-1 ring-state-caution/40 ring-inset"
          >
            {part}
          </mark>
        ) : (
          <React.Fragment key={index}>{part}</React.Fragment>
        )
      )}
    </>
  );
}

/** The standing explanation of why the tool leaves blanks. Shown in the interface itself, not
 * only in the README — a user who never reads the docs still needs to understand it. */
export function PlaceholderNote() {
  return (
    <div className="border-l-2 border-state-caution py-1 pl-4 text-small text-ink">
      <p className="font-semibold">
        Why some rewrites contain blanks like{' '}
        <span className="rounded-chip bg-state-caution-tint px-1 text-state-caution ring-1 ring-state-caution/40 ring-inset">[X%]</span>
      </p>
      <p className="mt-1.5 leading-relaxed text-ink-muted">
        Only you know your real numbers. This tool will not invent one for you — a metric you cannot
        defend in an interview is worse than no metric at all. Fill each blank in with the figure you
        can actually stand behind, and delete the bracket if you genuinely do not have one.
      </p>
    </div>
  );
}

/* ---- severity and coverage --------------------------------------------------------------
 * Both are a shape, a word and a colour (StatusGlyph) — never colour alone.
 *
 * Severity says what to DO, not how bad it is. "Critical" on a student's missing metric read as
 * a verdict on the person; "Fix first" says the same thing as an instruction.
 * ------------------------------------------------------------------------------------------ */

const SEVERITY: Record<Severity, { kind: StatusKind; label: string }> = {
  critical: { kind: 'alert', label: 'Fix first' },
  improvement: { kind: 'partial', label: 'Worth doing' },
  polish: { kind: 'empty', label: 'Polish' },
};

export function severityLabel(severity: Severity): string {
  return SEVERITY[severity].label;
}

export function SeverityChip({ severity }: { severity: Severity }) {
  const { kind, label } = SEVERITY[severity];
  return <StatusGlyph kind={kind} label={label} />;
}

/**
 * What the resume shows against one requirement. "Not on your resume" rather than "missing":
 * the resume not mentioning something is not the candidate lacking it, and the wording must not
 * turn one into the other. "Can't tell" is for when even absence is not the honest reading.
 */
const COVERAGE: Record<string, { kind: StatusKind; label: string }> = {
  covered: { kind: 'full', label: 'Shown' },
  partial: { kind: 'partial', label: 'Partly shown' },
  absent: { kind: 'empty', label: 'Not on your resume' },
  unclear: { kind: 'unknown', label: 'Can’t tell from your resume' },
};

export function CoverageChip({ status }: { status: string }) {
  const { kind, label } = COVERAGE[status] ?? COVERAGE.absent;
  return <StatusGlyph kind={kind} label={label} className="shrink-0" />;
}

/* ---- copy ------------------------------------------------------------------------------- */

export function CopyButton({ text, label = 'Copy rewrite' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard access can be denied; the text is selectable on screen either way.
    }
  };

  return (
    <button
      type="button"
      onClick={copy}
      className="inline-flex min-h-8 items-center gap-1.5 rounded-control border border-border-control bg-surface px-2.5 text-caption font-semibold text-ink transition-colors hover:bg-paper focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi"
      aria-label={label}
    >
      {copied ? <Check aria-hidden="true" className="h-3.5 w-3.5 text-state-good" /> : <Copy aria-hidden="true" className="h-3.5 w-3.5" />}
      {copied ? 'Copied' : 'Copy'}
    </button>
  );
}

/* ---- feedback --------------------------------------------------------------------------- */

export function FeedbackButtons({ onVote }: { onVote: (verdict: 'up' | 'down') => void }) {
  const [voted, setVoted] = useState<'up' | 'down' | null>(null);

  const vote = (verdict: 'up' | 'down') => {
    if (voted) return;
    setVoted(verdict);
    onVote(verdict);
  };

  if (voted) {
    return <span className="text-xs text-ink-muted">Thanks — noted.</span>;
  }

  return (
    <span className="inline-flex items-center gap-1">
      <span className="mr-1 text-caption text-ink-muted">Useful?</span>
      <button
        type="button"
        onClick={() => vote('up')}
        aria-label="This finding was useful"
        className="inline-flex h-8 w-8 items-center justify-center rounded-control text-ink-muted transition-colors hover:bg-state-good-tint hover:text-state-good focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi"
      >
        <ThumbsUp className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onClick={() => vote('down')}
        aria-label="This finding was not useful"
        className="inline-flex h-8 w-8 items-center justify-center rounded-control text-ink-muted transition-colors hover:bg-state-critical-tint hover:text-state-critical focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi"
      >
        <ThumbsDown className="h-3.5 w-3.5" />
      </button>
    </span>
  );
}
