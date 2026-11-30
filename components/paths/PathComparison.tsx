'use client';

import React, { useMemo, useState } from 'react';
import { TypeText, useOnceWhen, useRevealQueue } from '@/components/ui/Typewriter';
import type { CareerPath, Profile } from '@/lib/ai/schemas';
import { TIER_ORDER, TIER_TIMELINE } from '@/lib/ai/tiers';
import { Button } from '@/components/ui/Button';
import { TIER_COPY, withoutIndicativePrefix } from '@/lib/display';
import { StatusGlyph, type StatusKind } from '@/components/ui/StatusGlyph';
import { PathColumnSkeleton } from '@/components/Skeletons';
import { HachiMark } from '@/components/brand/HachiMark';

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

/** One path's column. With `typing`, its title, then why it fits, then the first move type out
 * in turn (the rest of the card is there from the start), and onDone is called at the end. */
function PathCard({
  path,
  profile,
  disabled,
  onSelect,
  typing,
}: {
  path: CareerPath;
  profile: Profile | null;
  disabled: boolean;
  onSelect: () => void;
  typing?: { onDone: () => void; queuedChars?: number };
}) {
  const tier = TIER_COPY[path.tier] ?? TIER_COPY.realistic;
  const timeline = TIER_TIMELINE[path.tier] ?? TIER_TIMELINE.realistic;
  const ambition = AMBITION[path.ambitionCheck.verdict] ?? AMBITION.aligned;
  const have = skillsMentioned(path, profile);
  // 0: title, 1: why it fits, 2: first move, 3: done.
  const [step, setStep] = useState(typing ? 0 : 3);
  const animate = Boolean(typing);
  const type = (text: string, at: number) => (
    <TypeText
      text={text}
      animate={animate}
      start={step >= at}
      queuedChars={typing?.queuedChars}
      onDone={() => {
        if (step !== at) return;
        setStep(at + 1);
        if (at === 2) typing?.onDone();
      }}
    />
  );

  return (
    <article
      aria-labelledby={`path-${path.tier}`}
      className="grid content-start border-t-2 border-ink lg:row-span-9 lg:grid-rows-subgrid"
    >
      <header className="pb-3 pt-3">
        <p className="text-caption font-semibold uppercase tracking-[0.12em] text-ink-muted">
          {tier.name} <span className="font-normal normal-case tracking-normal">· {timeline.monthsLabel}</span>
        </p>
        <h3 id={`path-${path.tier}`} className="mt-1.5 text-title-3 font-semibold leading-snug text-ink">
          {type(path.title, 0)}
        </h3>
        <p className="mt-1 text-small text-ink-muted">{tier.sentence}</p>
      </header>

      <Row label="Why it fits you">
        <p className="font-voice text-[15.5px] leading-relaxed text-ink">{type(path.fitRationale, 1)}</p>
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
        <p className="text-small leading-relaxed text-ink">{type(path.firstMove ?? '—', 2)}</p>
      </Row>

      <div className="border-t border-border-soft pb-1 pt-4">
        <Button
          onClick={onSelect}
          disabled={disabled}
          aria-label={`Build my plan for ${path.title}`}
          className="w-full lg:w-auto"
        >
          Build my plan for this
        </Button>
      </div>
    </article>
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
  pending = false,
  animateIn = true,
  onAllTyped,
}: {
  paths: CareerPath[];
  profile: Profile | null;
  deckCount: number;
  onSelectPath: (path: CareerPath) => void;
  onRegenerate: () => void;
  onRejectAll: () => void;
  isLoading: boolean;
  /** The deck is still being written: show the paths that have arrived in their tier's column
   * and a placeholder for the rest. Nothing can be chosen until the whole deck is in, because
   * the set is only final once all three have passed validation together. */
  pending?: boolean;
  /** Fade in on arrival. Off for a deck that has already been on screen in parts, so the
   * swap to the complete deck does not flash. */
  animateIn?: boolean;
  /** While pending: every path that has arrived has finished typing. */
  onAllTyped?: () => void;
}) {
  const canRegenerate = deckCount < 3;
  const queue = useRevealQueue(paths.length);
  useOnceWhen(pending && queue.allDone, onAllTyped);
  const lengthOf = (p: CareerPath) => p.title.length + p.fitRationale.length + (p.firstMove ?? '').length;
  const queuedAfter = (index: number) => paths.slice(index + 1).reduce((n, p) => n + lengthOf(p), 0);

  // Always safest → stretch, whatever order the model returned them in. While pending, each
  // tier keeps its column and a tier not written yet holds a placeholder there.
  const ordered = useMemo(
    () => [...paths].sort((a, b) => TIER_ORDER.indexOf(a.tier) - TIER_ORDER.indexOf(b.tier)),
    [paths]
  );
  const columns: (CareerPath | null)[] = pending
    ? TIER_ORDER.map((tier) => ordered.find((p) => p.tier === tier) ?? null)
    : ordered;
  const remaining = 3 - paths.length;

  return (
    <section aria-labelledby="paths-title" className={`my-8 ${animateIn ? 'animate-fade-in' : ''}`}>
      <h2 id="paths-title" className="text-title-2 font-semibold tracking-[-0.02em] text-ink">
        Three directions, side by side
      </h2>
      <p className="mt-1 max-w-2xl text-body text-ink-muted">
        From the safest step to the biggest stretch, each built from your background. Pick one and Hachi
        builds a week-by-week plan for it. Pay figures are indicative, for the market named.
      </p>
      {pending && remaining > 0 && (
        <p role="status" className="mt-3 flex items-center gap-2 text-small text-ink-muted">
          <HachiMark size={16} state="thinking" className="text-ink" />
          {`Writing the ${remaining === 1 ? 'last one' : `other ${remaining}`}. You can read these while you wait.`}
        </p>
      )}

      {/* Nine rows per path; subgrid lines each row up across the three columns. */}
      <div className="mt-6 grid gap-x-8 gap-y-10 lg:grid-cols-3 lg:gap-y-0">
        {columns.map((path, column) => {
          if (!path) return <PathColumnSkeleton key={`pending-${column}`} className="lg:row-span-9" />;
          const arrival = paths.indexOf(path);
          // While the deck is being written, a path waits its turn to type (in the order it arrived).
          if (pending && !queue.started(arrival)) {
            return <PathColumnSkeleton key={`waiting-${column}`} className="lg:row-span-9" />;
          }
          return (
            <PathCard
              key={path.title}
              path={path}
              profile={profile}
              disabled={isLoading || pending}
              onSelect={() => onSelectPath(path)}
              typing={pending ? { onDone: () => queue.markDone(arrival), queuedChars: queuedAfter(arrival) } : undefined}
            />
          );
        })}
      </div>

      {/* Asking for different paths, or none, only makes sense about a deck that is all here. */}
      {!pending && (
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
      )}
    </section>
  );
}
