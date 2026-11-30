'use client';

import React, { useMemo } from 'react';
import type { CareerPath, Profile } from '@/lib/ai/schemas';
import { TIER_ORDER, TIER_TIMELINE } from '@/lib/ai/tiers';
import { Button } from '@/components/ui/Button';
import { TIER_COPY, withoutIndicativePrefix } from '@/lib/display';
import { StatusGlyph, type StatusKind } from '@/components/ui/StatusGlyph';

/* =====================================================================================
 * Three directions, compared.
 *
 * This was an accordion: three cards, each opened one at a time, so comparing the paths — the
 * entire job of this screen — meant holding one in memory while reading another. Now they sit
 * side by side, and every row lines up across all three (CSS subgrid): why it fits, what you
 * already have, what you would need, how long, the pay, the honest ambition check, the first
 * move. On a phone they stack, in the same order.
 *
 * Tiers are said as words and position — safest step, aim here, biggest stretch — not as three
 * colours. The deck used to give them a green legend, an orange top rule and a black one.
 *
 * Provenance holds here too: the rationale is Hachi's interpretation, so it is set in Hachi's
 * voice and never in quotation marks (the old card quoted it, as if the candidate had said it).
 * "Already have" lists only profile skills this path actually mentions — an exact lookup, and
 * labelled as one — rather than a claim about what the path requires.
 * ===================================================================================== */


const AMBITION: Record<CareerPath['ambitionCheck']['verdict'], { kind: StatusKind; label: string }> = {
  aligned: { kind: 'full', label: 'Matches your evidence' },
  too_high: { kind: 'partial', label: 'A reach for your evidence' },
  too_low: { kind: 'empty', label: 'You could aim higher' },
};

/** Profile skills that this path's own text names, matched as whole words, case-insensitively. */
function skillsMentioned(path: CareerPath, profile: Profile | null): string[] {
  const text = `${path.title} ${path.fitRationale} ${path.upskills.join(' ')} ${path.firstMove ?? ''}`.toLowerCase();
  return (profile?.skills ?? []).filter((skill) => {
    const s = skill.trim().toLowerCase();
    if (s.length < 2) return false;
    const escaped = s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`).test(text);
  });
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid content-start gap-1 border-t border-border-soft py-3">
      <h4 className="text-caption font-semibold uppercase tracking-[0.08em] text-ink-muted">{label}</h4>
      {children}
    </div>
  );
}

export default function PathComparison({
  paths,
  profile,
  deckCount,
  onSelectPath,
  onRegenerate,
  onRejectAll,
  isLoading,
}: {
  paths: CareerPath[];
  profile: Profile | null;
  deckCount: number;
  onSelectPath: (path: CareerPath) => void;
  onRegenerate: () => void;
  onRejectAll: () => void;
  isLoading: boolean;
}) {
  const canRegenerate = deckCount < 3;

  // Always safest → stretch, whatever order the model returned them in.
  const ordered = useMemo(
    () => [...paths].sort((a, b) => TIER_ORDER.indexOf(a.tier) - TIER_ORDER.indexOf(b.tier)),
    [paths]
  );

  return (
    <section aria-labelledby="paths-title" className="my-8 animate-fade-in">
      <h2 id="paths-title" className="text-title-2 font-semibold tracking-[-0.02em] text-ink">
        Three directions, side by side
      </h2>
      <p className="mt-1 max-w-2xl text-body text-ink-muted">
        From the safest step to the biggest stretch, each built from your background. Pick one and Hachi
        builds a week-by-week plan for it. Pay figures are indicative, for the market named.
      </p>

      {/* Nine rows per path; subgrid lines each row up across the three columns. */}
      <div className="mt-6 grid gap-x-8 gap-y-10 lg:grid-cols-3 lg:gap-y-0">
        {ordered.map((path) => {
          const tier = TIER_COPY[path.tier] ?? TIER_COPY.realistic;
          const timeline = TIER_TIMELINE[path.tier] ?? TIER_TIMELINE.realistic;
          const ambition = AMBITION[path.ambitionCheck.verdict] ?? AMBITION.aligned;
          const have = skillsMentioned(path, profile);

          return (
            <article
              key={path.title}
              aria-labelledby={`path-${path.tier}`}
              className="grid content-start border-t-2 border-ink lg:row-span-9 lg:grid-rows-subgrid"
            >
              <header className="pb-3 pt-3">
                <p className="text-caption font-semibold uppercase tracking-[0.12em] text-ink-muted">
                  {tier.name} <span className="font-normal normal-case tracking-normal">· {timeline.monthsLabel}</span>
                </p>
                <h3 id={`path-${path.tier}`} className="mt-1.5 text-title-3 font-semibold leading-snug text-ink">
                  {path.title}
                </h3>
                <p className="mt-1 text-small text-ink-muted">{tier.sentence}</p>
              </header>

              <Row label="Why it fits you">
                <p className="font-voice text-[15.5px] leading-relaxed text-ink">{path.fitRationale}</p>
              </Row>

              <Row label="You already have">
                {have.length > 0 ? (
                  <>
                    <ul className="flex flex-wrap gap-1.5">
                      {have.map((skill) => (
                        <li key={skill} className="rounded-chip bg-evidence-tint px-1.5 py-0.5 font-yours text-[13px] text-evidence">
                          {skill}
                        </li>
                      ))}
                    </ul>
                    <p className="text-caption text-ink-muted">Skills from your profile that this path names.</p>
                  </>
                ) : (
                  <p className="text-small text-ink-muted">None of your listed skills is named for this path.</p>
                )}
              </Row>

              <Row label="You’d need">
                <ul className="grid list-disc gap-1 pl-5 text-small leading-relaxed text-ink marker:text-ink-muted">
                  {path.upskills.map((skill) => (
                    <li key={skill}>{skill}</li>
                  ))}
                </ul>
              </Row>

              <Row label="Time">
                <p className="text-small text-ink">{timeline.monthsLabel}, at about 4–6 hours a week</p>
              </Row>

              <Row label="Indicative pay">
                <p className="text-small tabular-nums text-ink">{withoutIndicativePrefix(path.salaryRange)}</p>
              </Row>

              <Row label="Honest check">
                <StatusGlyph kind={ambition.kind} label={ambition.label} />
                <p className="text-small leading-relaxed text-ink-muted">{path.ambitionCheck.note}</p>
              </Row>

              <Row label="First move">
                <p className="text-small leading-relaxed text-ink">{path.firstMove ?? '—'}</p>
              </Row>

              <div className="border-t border-border-soft pb-1 pt-4">
                <Button
                  onClick={() => onSelectPath(path)}
                  disabled={isLoading}
                  aria-label={`Build my plan for ${path.title}`}
                  className="w-full lg:w-auto"
                >
                  Build my plan for this
                </Button>
              </div>
            </article>
          );
        })}
      </div>

      <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-border-soft pt-5">
        {canRegenerate ? (
          <Button variant="secondary" onClick={onRegenerate} disabled={isLoading}>
            Show me different paths
          </Button>
        ) : (
          <p className="text-small text-ink-muted">You’ve seen all three sets of paths (nine in total).</p>
        )}
        <Button variant="quiet" onClick={onRejectAll} disabled={isLoading}>
          None of these fit
        </Button>
      </div>
    </section>
  );
}
