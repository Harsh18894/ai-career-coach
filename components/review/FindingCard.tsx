'use client';

import React from 'react';
import type { Finding } from '@/lib/resume-review/schemas';
import { EvidenceQuote } from '@/components/ui/EvidenceQuote';
import { Diff } from '@/components/ui/Diff';
import { CopyButton, FeedbackButtons, PlaceholderText, SeverityChip } from './ReviewPrimitives';

/* =====================================================================================
 * One finding: your line, Hachi's rewrite shown as the edit it is, and why.
 *
 * The rewrite is a DIFF against your own line, not a fresh paragraph. Words Hachi added are
 * underlined and words it removed are struck through, so the one judgement only the candidate
 * can make — "is everything it added true of me?" — happens before the Copy button, not after
 * an interviewer asks. When post-validation found terms the resume never mentions
 * (claimsToCheck), they are named outright.
 *
 * Three typefaces carry who is speaking: the resume line in the "your words" face, the
 * rewrite in the interface face, and the reason in Hachi's voice.
 * ===================================================================================== */

export function FindingCard({
  finding,
  context,
  onVote,
}: {
  finding: Finding;
  /** Where in the resume this is — the role or section — since findings are grouped by kind. */
  context?: string;
  onVote: (verdict: 'up' | 'down') => void;
}) {
  const rewrite = finding.suggestedText ?? '';
  const hasOriginal = finding.originalText.trim() !== '';
  const claims = finding.claimsToCheck ?? [];

  return (
    <article className="grid gap-3 border-t border-border-soft py-5 first:border-t-0 first:pt-1">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <SeverityChip severity={finding.severity} />
        {context && <span className="text-small text-ink-muted">{context}</span>}
      </header>

      {/* Verbatim by construction: post-validation canonicalises originalText to the resume's
          own text and drops any finding whose quote is not found there. */}
      {hasOriginal && (
        <EvidenceQuote source="Your line" block>
          {finding.originalText}
        </EvidenceQuote>
      )}

      {rewrite && (
        <div className="grid gap-2">
          <div className="flex items-center justify-between gap-3">
            <p className="text-caption font-semibold uppercase tracking-[0.08em] text-ink-muted">
              {hasOriginal ? 'Suggested rewrite' : 'Suggested'}
            </p>
            <CopyButton text={rewrite} />
          </div>
          {hasOriginal ? (
            <Diff
              before={finding.originalText}
              after={rewrite}
              className="text-body text-ink"
              renderText={(text) => <PlaceholderText text={text} />}
            />
          ) : (
            <p className="text-body leading-relaxed text-ink">
              <PlaceholderText text={rewrite} />
            </p>
          )}

          {claims.length > 0 && (
            <p className="border-l-2 border-state-caution py-0.5 pl-3 text-small text-ink">
              <span className="font-semibold">Check before you use this.</span> It mentions{' '}
              {claims.slice(0, 5).map((term, i) => (
                <React.Fragment key={term}>
                  {i > 0 && (i === Math.min(claims.length, 5) - 1 ? ' and ' : ', ')}
                  <span className="font-semibold">{term}</span>
                </React.Fragment>
              ))}
              , which your resume doesn’t. Keep those parts only if they’re true and you can talk about them.
            </p>
          )}
          {finding.addedPlaceholders.length > 0 && (
            <p className="text-small text-ink-muted">
              You fill in: <PlaceholderText text={finding.addedPlaceholders.join(' ')} />
            </p>
          )}
        </div>
      )}

      <footer className="flex flex-wrap items-start justify-between gap-3">
        <p className="min-w-0 flex-1 font-voice text-[15.5px] leading-relaxed text-ink-muted">{finding.reason}</p>
        <FeedbackButtons onVote={onVote} />
      </footer>
    </article>
  );
}
