import React from 'react';

/* =====================================================================================
 * EvidenceQuote — the user's own words, verbatim, set in the face that means exactly that.
 *
 * Hachi's whole promise is that recommendations point at something real. This is where the
 * real thing is shown: a resume line, or something they said. It is the only component that
 * uses `font-yours`, and it never paraphrases — if the text is not verbatim, it is Hachi's
 * interpretation and belongs in the voice face instead.
 *
 * `source` names where the words came from ("Your resume", "You said") — visible as a small
 * label in block form, and spoken by screen readers in both forms, since the typeface is a
 * visual cue only.
 * ===================================================================================== */

export function EvidenceQuote({
  children,
  source,
  block = false,
  className = '',
}: {
  children: React.ReactNode;
  source: string;
  /** A standalone quote (e.g. a resume line under review) rather than one inside a sentence. */
  block?: boolean;
  className?: string;
}) {
  if (block) {
    return (
      <figure className={`m-0 grid gap-1 ${className}`}>
        <figcaption className="text-caption font-semibold uppercase tracking-[0.08em] text-ink-muted">{source}</figcaption>
        <blockquote className="m-0 rounded-chip bg-evidence-tint px-3 py-2 font-yours text-small leading-relaxed text-evidence">
          {children}
        </blockquote>
      </figure>
    );
  }
  return (
    <q className={`rounded-chip bg-evidence-tint px-1 font-yours text-[0.9em] text-evidence [quotes:none] ${className}`}>
      <span className="sr-only">{source}: </span>
      {children}
    </q>
  );
}
