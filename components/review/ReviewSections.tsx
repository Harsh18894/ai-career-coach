'use client';

import React from 'react';
import { ExternalLink } from 'lucide-react';
import type {
  InternshipGuidance,
  NarrativeAssessment,
  ProjectSuggestion,
  RecruiterScan,
  RequirementCoverage,
  ResolvedPlatform,
} from '@/lib/resume-review/schemas';
import { StatusGlyph } from '@/components/ui/StatusGlyph';
import { CoverageChip } from './ReviewPrimitives';

/* =====================================================================================
 * The sections that sit ABOVE the line-level findings, because at their respective personas
 * and paths they are the more important output.
 *
 * Each is a titled section on the page — a rule above, a heading, a line on what it is — not a
 * tinted card. The previous version gave each its own accent (peach, green, violet) with cards
 * inside the card; hierarchy now comes from type and spacing, and colour only ever means state.
 * Every section takes an `id`, so the review's overview can link to it.
 * ===================================================================================== */

function Section({
  id,
  title,
  subtitle,
  children,
}: {
  id: string;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="border-t border-ink pt-4">
      <h2 id={`${id}-title`} className="text-title-3 font-semibold text-ink">
        {title}
      </h2>
      {subtitle && <p className="mt-1 max-w-2xl text-small text-ink-muted">{subtitle}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

/** A small uppercase label over a block of text. */
function Label({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <h3 className={`text-caption font-semibold uppercase tracking-[0.08em] text-ink-muted ${className}`}>{children}</h3>;
}

/* ---- student / early-career evidence ---------------------------------------------------- */

export function EvidenceGuidanceSection({
  id,
  projectSuggestions,
  internshipGuidance,
  platforms,
}: {
  id: string;
  projectSuggestions?: ProjectSuggestion[] | null;
  internshipGuidance?: InternshipGuidance | null;
  platforms?: ResolvedPlatform[] | null;
}) {
  if (!projectSuggestions?.length && !internshipGuidance) return null;

  return (
    <Section
      id={id}
      title="Start here: build evidence"
      subtitle="At this stage, projects and internships move the needle far more than any wording change below."
    >
      {projectSuggestions && projectSuggestions.length > 0 && (
        <div className="grid gap-4">
          <Label>Projects worth building</Label>
          {projectSuggestions.map((project, index) => (
            <article key={index} className="border-l-2 border-border-control pl-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h4 className="text-body font-semibold text-ink">{project.title}</h4>
                <span className="text-small text-ink-muted">{project.estimatedEffort}</span>
              </div>
              <p className="mt-1 font-voice text-[15.5px] leading-relaxed text-ink">{project.scope}</p>
              <dl className="mt-2 grid gap-1 text-small text-ink-muted">
                <div className="flex gap-1.5">
                  <dt className="font-semibold text-ink">Shows:</dt>
                  <dd>{project.skillDemonstrated}</dd>
                </div>
                <div className="flex gap-1.5">
                  {/* Grounding is shown, not just enforced — it is how the candidate can tell
                      this was written for their resume rather than pasted from a list. */}
                  <dt className="font-semibold text-ink">Suggested because:</dt>
                  <dd>{project.groundedIn}</dd>
                </div>
              </dl>
            </article>
          ))}
        </div>
      )}

      {internshipGuidance && (
        <div className={projectSuggestions?.length ? 'mt-8' : ''}>
          <Label>Finding an internship</Label>
          {internshipGuidance.leverageExisting && (
            <p className="mt-2 font-voice text-[15.5px] leading-relaxed text-ink">{internshipGuidance.leverageExisting}</p>
          )}
          {internshipGuidance.approach.length > 0 && (
            <ol className="mt-3 grid list-decimal gap-1.5 pl-5 text-body text-ink marker:text-ink-muted">
              {internshipGuidance.approach.map((step, index) => (
                <li key={index} className="leading-relaxed">
                  {step}
                </li>
              ))}
            </ol>
          )}

          {platforms && platforms.length > 0 && (
            <div className="mt-5">
              <Label>Where to look</Label>
              <ul className="mt-2 grid gap-x-6 sm:grid-cols-2">
                {platforms.map((platform) => (
                  <li key={platform.id} className="border-t border-border-soft py-2.5">
                    <a
                      href={platform.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-6 items-center gap-1.5 font-semibold text-ink underline-offset-2 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi"
                    >
                      {platform.name}
                      <ExternalLink aria-hidden="true" className="h-3 w-3 text-ink-muted" />
                      <span className="sr-only">(opens in a new tab)</span>
                    </a>
                    <span className="mt-0.5 block text-small leading-relaxed text-ink-muted">{platform.notes}</span>
                  </li>
                ))}
              </ul>
              {/* Attribution is the point: these are the only URLs in the product, and they are
                  hand-checked rather than model-generated. */}
              <p className="mt-2 text-caption text-ink-muted">
                These come from a small hand-checked list kept in this app, filtered to your region — not
                generated by the model, so they cannot be made up.
              </p>
            </div>
          )}
        </div>
      )}
    </Section>
  );
}

/* ---- senior narrative -------------------------------------------------------------------- */

export function NarrativeAssessmentSection({ id, narrative }: { id: string; narrative: NarrativeAssessment }) {
  const rows: { label: string; value: string }[] = [
    { label: 'Progression', value: narrative.progression },
    { label: 'Scope growth', value: narrative.scopeGrowth },
    { label: 'Where the space goes', value: narrative.spaceAllocation },
    { label: 'Influence beyond delivery', value: narrative.influenceBeyondDelivery },
  ];

  return (
    <Section
      id={id}
      title="The story your resume tells"
      subtitle="At this level this matters more than any single bullet. A tidy resume is not automatically a good senior resume."
    >
      <p className="font-voice text-lead text-ink">{narrative.overall}</p>
      <dl className="mt-5 grid gap-4 sm:grid-cols-2">
        {rows.map((row) => (
          <div key={row.label} className="border-t border-border-soft pt-2">
            <dt className="text-caption font-semibold uppercase tracking-[0.08em] text-ink-muted">{row.label}</dt>
            <dd className="mt-1 font-voice text-[15.5px] leading-relaxed text-ink">{row.value}</dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}

/* ---- against-job ------------------------------------------------------------------------- */

export function RecruiterScanSection({ id, scan }: { id: string; scan: RecruiterScan }) {
  return (
    <Section id={id} title="The 10–15 second scan" subtitle="What a recruiter sees before deciding whether to keep reading.">
      <p className="font-voice text-lead text-ink">{scan.fifteenSecondVerdict}</p>

      <div className="mt-5 grid gap-5 sm:grid-cols-2">
        <div className="border-t border-border-soft pt-2">
          <Label>Lands first</Label>
          <p className="mt-1 text-body leading-relaxed text-ink">{scan.whatLandsFirst}</p>
        </div>
        <div className="border-t border-border-soft pt-2">
          <Label>Missing up top</Label>
          <p className="mt-1 text-body leading-relaxed text-ink">{scan.whatIsMissingUpTop}</p>
        </div>
      </div>

      {(scan.worksWell.length > 0 || scan.worksAgainst.length > 0) && (
        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          {scan.worksWell.length > 0 && (
            <div>
              <StatusGlyph kind="full" label="Works for you" />
              <ul className="mt-2 grid gap-1.5 pl-6">
                {scan.worksWell.map((item, index) => (
                  <li key={index} className="list-disc text-body leading-relaxed text-ink marker:text-state-good">
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {scan.worksAgainst.length > 0 && (
            <div>
              <StatusGlyph kind="alert" label="Works against you" />
              <ul className="mt-2 grid gap-1.5 pl-6">
                {scan.worksAgainst.map((item, index) => (
                  <li key={index} className="list-disc text-body leading-relaxed text-ink marker:text-state-critical">
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Section>
  );
}

export function RequirementCoverageSection({ id, coverage }: { id: string; coverage: RequirementCoverage[] }) {
  if (coverage.length === 0) return null;
  const shown = coverage.filter((item) => item.status === 'covered').length;

  return (
    <Section
      id={id}
      title="What the job asks for"
      subtitle="Whether your resume already shows each requirement — a surface match, not a judgement of whether you would get the job. Not being on your resume is not the same as not having it."
    >
      <p className="text-small tabular-nums text-ink-muted">
        Your resume shows {shown} of {coverage.length} {coverage.length === 1 ? 'requirement' : 'requirements'} clearly.
      </p>
      <ul className="mt-3">
        {coverage.map((item, index) => (
          <li key={index} className="grid gap-2 border-t border-border-soft py-4">
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
              <p className="min-w-0 flex-1 text-body font-semibold text-ink">{item.requirement}</p>
              <CoverageChip status={item.status} />
            </div>
            {/* Hachi's summary of where the resume shows this — NOT a quote. Unlike a finding's
                originalText, this field is never checked against the resume, and in practice it
                paraphrases ("Backend engineer with 4 years… (~52 months)"). It used to sit in
                quotation marks, presenting a summary as the person's own words; it is now set
                as Hachi speaking, in Hachi's face. */}
            {item.evidenceInResume && (
              <p className="font-voice text-[15.5px] leading-relaxed text-ink-muted">
                <span className="sr-only">Where your resume shows this: </span>
                {item.evidenceInResume}
              </p>
            )}
            <p className="text-small leading-relaxed text-ink">
              <span className="font-semibold">To show it: </span>
              {item.howToAddress}
            </p>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/**
 * The few changes most worth making before applying — taken straight from the requirement map,
 * so nothing here is new advice: the requirements the resume does not clearly show, in the job's
 * own order, with what the review already said to do about each.
 */
export function BeforeYouApplySection({ id, coverage }: { id: string; coverage: RequirementCoverage[] }) {
  const gaps = coverage.filter((item) => item.status !== 'covered').slice(0, 3);
  if (gaps.length === 0) {
    return (
      <Section id={id} title="Before you apply">
        <p className="flex items-start gap-2 text-body text-ink">
          <StatusGlyph kind="full" label="" className="mt-1" />
          Your resume clearly shows every requirement the posting states. The line edits below are polish.
        </p>
      </Section>
    );
  }
  return (
    <Section
      id={id}
      title="Before you apply"
      subtitle={`The ${gaps.length === 1 ? 'one change' : `${gaps.length} changes`} most worth making for this job — only where they are true of you.`}
    >
      <ol className="grid gap-4">
        {gaps.map((item, index) => (
          <li key={index} className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-2">
            <span className="text-title-3 font-semibold tabular-nums text-ink-muted">{index + 1}</span>
            <div>
              <p className="text-body font-semibold text-ink">{item.requirement}</p>
              <p className="mt-1 font-voice text-[15.5px] leading-relaxed text-ink">{item.howToAddress}</p>
            </div>
          </li>
        ))}
      </ol>
    </Section>
  );
}
