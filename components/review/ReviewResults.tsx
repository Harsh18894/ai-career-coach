'use client';

import React from 'react';
import type { ReviewResult, ReviewDimension, Severity } from '@/lib/resume-review/schemas';
import { SEVERITY_ORDER } from '@/lib/resume-review/rubric';
import { Disclosure } from '@/components/ui/Disclosure';
import { StatusGlyph } from '@/components/ui/StatusGlyph';
import { FindingCard } from './FindingCard';
import { PlaceholderNote, SeverityChip, severityLabel } from './ReviewPrimitives';
import {
  BeforeYouApplySection,
  EvidenceGuidanceSection,
  NarrativeAssessmentSection,
  RecruiterScanSection,
  RequirementCoverageSection,
} from './ReviewSections';

/* =====================================================================================
 * A review, as a workspace rather than a report.
 *
 * Three things changed from the version that came before, each answering something seen in a
 * real run:
 *
 *  1. Line edits are grouped by KIND, not listed one card at a time. A mid-level review came
 *     back with five "Critical: Impact not quantified" cards in a row — the same advice five
 *     times. Now that is one group, "Lines that don't show an outcome · 5", which is also how
 *     the work is actually done: fix all of one kind of problem in one pass.
 *  2. There is an overview with jump links, and on wide screens it stays beside you as you read,
 *     so a 6,000-pixel review has a map.
 *  3. Severity is said as what to do ("Fix first"), with a shape and a word, and the page uses
 *     the design tokens instead of five tints of red, amber and green.
 *
 * Ordering is still the design decision: whatever matters most at this persona and path comes
 * first, and line edits — the least important output for a student with no projects, or a
 * senior whose career has no visible arc — come last.
 * ===================================================================================== */

export type FindingGroup = { id: string; label: string; bulletIds: string[] };

/** What each kind of finding is called when there are several of it. */
const KIND_TITLES: Record<ReviewDimension, string> = {
  quantified_impact: 'Lines that don’t show an outcome',
  action_verb_strength: 'Lines that open weakly',
  signal_to_length: 'Length and emphasis',
  ats_parse_safety: 'Things that may not parse',
  section_completeness: 'Missing or thin sections',
  narrative_coherence: 'How your career reads',
  evidence_portfolio: 'Evidence of your work',
  requirement_coverage: 'Gaps against this job',
};

type KindGroup = {
  dimension: ReviewDimension;
  title: string;
  /** The most urgent severity in the group — the group's own place in the order. */
  severity: Severity;
  findings: ReviewResult['findings'];
};

function groupByKind(findings: ReviewResult['findings']): KindGroup[] {
  const byDimension = new Map<ReviewDimension, ReviewResult['findings']>();
  for (const finding of findings) {
    const list = byDimension.get(finding.dimension) ?? [];
    list.push(finding);
    byDimension.set(finding.dimension, list);
  }
  const rank = (s: Severity) => SEVERITY_ORDER.indexOf(s);
  return [...byDimension.entries()]
    .map(([dimension, list]) => {
      const sorted = [...list].sort((a, b) => rank(a.severity) - rank(b.severity));
      return { dimension, title: KIND_TITLES[dimension] ?? dimension, severity: sorted[0].severity, findings: sorted };
    })
    .sort((a, b) => rank(a.severity) - rank(b.severity) || b.findings.length - a.findings.length);
}

function countBySeverity(findings: ReviewResult['findings']): Record<Severity, number> {
  return findings.reduce(
    (counts, finding) => ({ ...counts, [finding.severity]: counts[finding.severity] + 1 }),
    { critical: 0, improvement: 0, polish: 0 } as Record<Severity, number>
  );
}

/** Role or section label for a finding, since groups are by kind. */
export function contextFor(finding: ReviewResult['findings'][number], groupIndex: FindingGroup[]): string | undefined {
  if (finding.targetBulletId) {
    return groupIndex.find((group) => group.bulletIds.includes(finding.targetBulletId!))?.label;
  }
  if (finding.targetSection) {
    const section = finding.targetSection.toLowerCase();
    return section.charAt(0).toUpperCase() + section.slice(1);
  }
  return undefined;
}

export function ReviewResults({
  result,
  groupIndex,
  onVote,
}: {
  result: ReviewResult;
  groupIndex: FindingGroup[];
  onVote: (findingId: string, verdict: 'up' | 'down') => void;
}) {
  const kinds = groupByKind(result.findings);
  const counts = countBySeverity(result.findings);
  const hasPlaceholders = result.findings.some((finding) => finding.addedPlaceholders.length > 0);
  const hasCoverage = Boolean(result.requirementCoverage && result.requirementCoverage.length > 0);
  const hasEvidence = Boolean(result.projectSuggestions?.length || result.internshipGuidance);

  // The map. Only sections this review actually has.
  const contents: { id: string; label: string }[] = [
    { id: 'review-overview', label: 'Overview' },
    ...(result.recruiterScan ? [{ id: 'review-scan', label: 'The 15-second scan' }] : []),
    ...(hasCoverage ? [{ id: 'review-requirements', label: 'Requirements' }, { id: 'review-before-applying', label: 'Before you apply' }] : []),
    ...(hasEvidence ? [{ id: 'review-evidence', label: 'Build evidence' }] : []),
    ...(result.narrativeAssessment ? [{ id: 'review-story', label: 'Your story' }] : []),
    ...kinds.map((kind) => ({ id: `review-kind-${kind.dimension}`, label: kind.title })),
  ];

  return (
    <div className="lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-10">
      {/* The rail: beside you on wide screens, a plain list under the overview on narrow ones. */}
      <nav aria-label="This review" className="hidden lg:block">
        <ol className="sticky top-24 grid gap-1 border-l border-border-soft pl-4 text-small">
          {contents.map((item) => (
            <li key={item.id}>
              <a href={`#${item.id}`} className="inline-flex min-h-6 items-center text-ink-muted underline-offset-2 hover:text-ink hover:underline">
                {item.label}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <div className="grid min-w-0 gap-10">
        {/* ---------------- Overview ---------------- */}
        <section id="review-overview">
          <h2 className="text-caption font-semibold uppercase tracking-[0.12em] text-ink-muted">The honest read</h2>
          <p className="mt-3 font-voice text-lead text-ink">{result.overallRead}</p>

          <ul className="mt-5 flex flex-wrap gap-x-6 gap-y-2" aria-label="Findings by priority">
            {(['critical', 'improvement', 'polish'] as Severity[]).map((severity) => (
              <li key={severity} className="inline-flex items-center gap-2 text-small">
                <SeverityChip severity={severity} />
                <span className="tabular-nums text-ink">{counts[severity]}</span>
              </li>
            ))}
          </ul>

          {/* The strong-resume state: said plainly, with nothing padded to fill the space.
              Rubric §5 — manufacturing criticism to look useful is a failure. */}
          {counts.critical === 0 && (
            <p className="mt-5 flex items-start gap-2 border-l-2 border-state-good py-0.5 pl-3 text-small text-ink">
              <StatusGlyph kind="full" label="" className="mt-0.5" />
              <span>
                Nothing here is likely to cost you an interview at this level. That is a genuine result,
                not an empty list — anything below is worth doing, but none of it is urgent.
              </span>
            </p>
          )}

          {/* Narrow screens get the map inline. */}
          <nav aria-label="This review" className="mt-6 lg:hidden">
            <ol className="flex flex-wrap gap-x-4 gap-y-1 text-small">
              {contents.slice(1).map((item) => (
                <li key={item.id}>
                  <a href={`#${item.id}`} className="inline-flex min-h-6 items-center font-semibold text-hachi underline-offset-2 hover:underline">
                    {item.label}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        </section>

        {/* Path- and persona-specific sections, ahead of line edits by design. */}
        {result.recruiterScan && <RecruiterScanSection id="review-scan" scan={result.recruiterScan} />}
        {hasCoverage && (
          <>
            <RequirementCoverageSection id="review-requirements" coverage={result.requirementCoverage!} />
            <BeforeYouApplySection id="review-before-applying" coverage={result.requirementCoverage!} />
          </>
        )}
        <EvidenceGuidanceSection
          id="review-evidence"
          projectSuggestions={result.projectSuggestions}
          internshipGuidance={result.internshipGuidance}
          platforms={result.resolvedPlatforms}
        />
        {result.narrativeAssessment && <NarrativeAssessmentSection id="review-story" narrative={result.narrativeAssessment} />}

        {/* ---------------- Line edits, by kind ---------------- */}
        {kinds.length > 0 && (
          <section aria-labelledby="review-lines" className="grid gap-5">
            <div className="grid gap-2">
              <h2 id="review-lines" className="text-title-3 font-semibold text-ink">
                Line by line
              </h2>
              <p className="text-small text-ink-muted">
                Each rewrite is shown as an edit of your line:{' '}
                <ins className="underline decoration-hachi decoration-2 underline-offset-[3px]">underlined words</ins> are
                Hachi’s, <del className="decoration-ink-muted">struck-through words</del> are yours that it would remove.
              </p>
            </div>

            {hasPlaceholders && <PlaceholderNote />}

            {kinds.map((kind) => (
              <section
                key={kind.dimension}
                id={`review-kind-${kind.dimension}`}
                className="border-t border-ink pt-3"
              >
                <Disclosure
                  // Open what needs doing first; a long review stays scannable.
                  defaultOpen={kind.severity === 'critical' || result.findings.length <= 4}
                  summary={
                    <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span className="text-body font-semibold text-ink">{kind.title}</span>
                      <span className="text-small tabular-nums text-ink-muted">
                        {kind.findings.length} {kind.findings.length === 1 ? 'line' : 'lines'} · {severityLabel(kind.severity)}
                      </span>
                    </span>
                  }
                >
                  <div className="pt-2">
                    {kind.findings.map((finding) => (
                      <FindingCard
                        key={finding.id}
                        finding={finding}
                        context={contextFor(finding, groupIndex)}
                        onVote={(verdict) => onVote(finding.id, verdict)}
                      />
                    ))}
                  </div>
                </Disclosure>
              </section>
            ))}
          </section>
        )}

        {result.dimensionNotes.length > 0 && (
          <section className="border-t border-border-soft pt-3">
            <Disclosure summary={<span className="text-body font-semibold text-ink">What was checked</span>}>
              <dl className="grid gap-3 pb-2 pt-2">
                {result.dimensionNotes.map((note) => (
                  <div key={note.dimension}>
                    <dt className="text-small font-semibold text-ink">{KIND_TITLES[note.dimension] ?? note.dimension}</dt>
                    <dd className="font-voice text-[15.5px] leading-relaxed text-ink-muted">{note.note}</dd>
                  </div>
                ))}
              </dl>
            </Disclosure>
          </section>
        )}
      </div>
    </div>
  );
}
