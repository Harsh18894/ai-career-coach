'use client';

import React, { useRef, useState } from 'react';
import type { CareerPath, Roadmap } from '@/lib/ai/schemas';
import { TIER_TIMELINE } from '@/lib/ai/tiers';
import { TIER_COPY, withoutIndicativePrefix } from '@/lib/display';
import { StatusGlyph, type StatusKind } from '@/components/ui/StatusGlyph';
import { StartHachiButton } from '@/components/StartHachi';
import { PHASE_KIND } from '@/components/plan/CareerPlan';
import { track } from '@/lib/analytics';

/* =====================================================================================
 * The whole journey on one sample: a background, three directions, and the plan for each.
 *
 * This replaces three homepage sections (sample paths, a separate roadmap demo, a "how it
 * works" list) that told the story in turn. Here it is one thing to use: choose a direction and
 * its reasoning, its honest check and its plan change together — the way the product works.
 *
 * Everything shown is real model output from ONE run of the actual pipeline on a fictional
 * resume (scripts/build-landing-sample.ts → sample-run.json): extract the profile, build the
 * deck, build a plan for each path. Nothing is written for the page, and no model is called
 * by a visitor — the run happened once, offline.
 *
 * The resume lines on the left are quoted word for word from that fictional resume
 * (evals/fixtures/resumes/R-grow-01.txt), in the "your words" face, because they are the
 * evidence the paths cite.
 * ===================================================================================== */

/** Just what the demo shows. Trimmed on the server (see sampleForDemo) so the browser downloads
 * a few KB instead of the whole run with every week's tasks. */
export type DemoPath = Pick<CareerPath, 'title' | 'tier' | 'fitRationale' | 'salaryRange' | 'ambitionCheck'>;
export type DemoPlan = Pick<Roadmap, 'totalDuration' | 'weeklyHoursCommitment' | 'totalWeeks'> & {
  phases: { type: Roadmap['phases'][number]['type']; title: string; weeks: { week: number; focus: string }[] }[];
};
export type DemoSample = { paths: DemoPath[]; plans: Record<string, DemoPlan> };

const ORDER = ['conservative', 'realistic', 'ambitious'] as const;

/** Verbatim lines from the fictional resume. */
const RESUME_LINES = [
  'Lead a three-person workstream covering pipeline forecasting, commission calculations, and CRM data hygiene',
  'Own the executive revenue dashboard presented monthly at board meetings',
  'Redesigned the quarterly forecasting model, reducing forecast variance from 18% to 7%.',
  'Mentor two junior analysts on SQL and dashboarding standards',
];

const AMBITION: Record<CareerPath['ambitionCheck']['verdict'], { kind: StatusKind; label: string }> = {
  aligned: { kind: 'full', label: 'Matches the evidence' },
  too_high: { kind: 'partial', label: 'A reach for now' },
  too_low: { kind: 'empty', label: 'Could aim higher' },
};

/** "Revenue Operations Team Lead — formal owner of…" → "Revenue Operations Team Lead". */
const shortTitle = (title: string) => title.split(/\s[—–(]\s?|\s\(/)[0].trim();

function weekRange(phase: { weeks: { week: number }[] }) {
  const weeks = phase.weeks.map((w) => w.week);
  const first = Math.min(...weeks);
  const last = Math.max(...weeks);
  return first === last ? `Week ${first}` : `Weeks ${first}–${last}`;
}

const WEEKS_SHOWN = 3;

export function SampleJourney({ sample }: { sample: DemoSample }) {
  const PATHS = ORDER.map((tier) => sample.paths.find((p) => p.tier === tier)!).filter(Boolean);
  const [selected, setSelected] = useState(1); // "Aim here" first: the one Hachi points at.
  const [phaseIndex, setPhaseIndex] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const interacted = useRef(false);

  const noteInteraction = () => {
    if (interacted.current) return;
    interacted.current = true;
    track('demo_interacted');
  };

  const choose = (index: number, focus = false) => {
    setSelected(index);
    setPhaseIndex(0);
    noteInteraction();
    if (focus) tabs.current[index]?.focus();
  };

  const onTabKey = (event: React.KeyboardEvent, index: number) => {
    const last = PATHS.length - 1;
    const next =
      event.key === 'ArrowRight' ? (index === last ? 0 : index + 1)
      : event.key === 'ArrowLeft' ? (index === 0 ? last : index - 1)
      : event.key === 'Home' ? 0
      : event.key === 'End' ? last
      : null;
    if (next === null) return;
    event.preventDefault();
    choose(next, true);
  };

  const path = PATHS[selected];
  const plan = sample.plans[path.title];
  const phase = plan.phases[Math.min(phaseIndex, plan.phases.length - 1)];
  const ambition = AMBITION[path.ambitionCheck.verdict] ?? AMBITION.aligned;
  const hiddenWeeks = phase.weeks.length - WEEKS_SHOWN;

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,300px)_minmax(0,1fr)] lg:gap-12">
      {/* The background the paths are built from. */}
      <div aria-labelledby="sample-profile-title" className="self-start rounded-sheet border border-border-soft bg-paper p-5">
        <p className="text-caption font-semibold uppercase tracking-[0.12em] text-hachi">Sample profile · fictional</p>
        <h3 id="sample-profile-title" className="mt-2 text-body font-semibold leading-snug text-ink">
          Senior Analyst, Revenue Operations
        </h3>
        <p className="text-small text-ink-muted">5 years · fintech · Toronto</p>
        <p className="mt-4 text-caption font-semibold uppercase tracking-[0.12em] text-ink-muted">From the resume</p>
        <ul className="mt-2 grid gap-2">
          {RESUME_LINES.map((line) => (
            <li key={line} className="rounded-control bg-evidence-tint px-2.5 py-1.5 font-yours text-[12.5px] leading-snug text-evidence">
              {line}
            </li>
          ))}
        </ul>
      </div>

      <div className="min-w-0">
        {/* The three directions. */}
        <div role="tablist" aria-label="Three directions for this profile" className="grid grid-cols-3 gap-2 sm:gap-4">
          {PATHS.map((p, i) => {
            const isSelected = i === selected;
            return (
              <button
                key={p.title}
                ref={(el) => {
                  tabs.current[i] = el;
                }}
                type="button"
                role="tab"
                id={`sample-tab-${i}`}
                aria-selected={isSelected}
                aria-controls="sample-panel"
                tabIndex={isSelected ? 0 : -1}
                onClick={() => choose(i)}
                onKeyDown={(e) => onTabKey(e, i)}
                className={`min-h-11 border-t-2 pb-2 pt-3 text-left transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
                  isSelected ? 'border-hachi' : 'border-border-soft hover:border-border-control'
                }`}
              >
                <span className={`block text-caption font-semibold uppercase tracking-[0.1em] ${isSelected ? 'text-hachi' : 'text-ink-muted'}`}>
                  {TIER_COPY[p.tier].name}
                </span>
                <span className={`mt-1 block text-small font-semibold leading-snug sm:text-body ${isSelected ? 'text-ink' : 'text-ink-muted'}`}>
                  {shortTitle(p.title)}
                </span>
              </button>
            );
          })}
        </div>

        <div id="sample-panel" role="tabpanel" aria-labelledby={`sample-tab-${selected}`} className="mt-6 grid gap-6">
          <div key={path.title} className="grid gap-4 animate-fade-in motion-reduce:animate-none">
            <div>
              <h3 className="text-title-3 font-semibold leading-snug text-ink">{path.title}</h3>
              <p className="mt-1 text-small text-ink-muted">
                {TIER_TIMELINE[path.tier].monthsLabel.replace('-', '–')} · {withoutIndicativePrefix(path.salaryRange)}
              </p>
            </div>

            <div className="grid gap-1">
              <p className="text-caption font-semibold uppercase tracking-[0.12em] text-ink-muted">Why it fits</p>
              <p className="max-w-[68ch] font-voice text-[16.5px] leading-[1.6] text-ink">{path.fitRationale}</p>
            </div>

            <div className="grid gap-1.5">
              <StatusGlyph kind={ambition.kind} label={ambition.label} />
              <p className="max-w-[68ch] text-small leading-relaxed text-ink-muted">{path.ambitionCheck.note}</p>
            </div>
          </div>

          {/* The plan for this direction: phases to scale, then the weeks of the one chosen. */}
          <div className="rounded-sheet border border-border-soft bg-paper p-4 sm:p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <p className="text-caption font-semibold uppercase tracking-[0.12em] text-ink-muted">The plan</p>
              <p className="text-small tabular-nums text-ink-muted">
                {plan.totalDuration} · {plan.weeklyHoursCommitment}
              </p>
            </div>

            <div className="mt-4 flex gap-1" aria-label="Phases of the plan">
              {plan.phases.map((ph, i) => {
                const isOpen = i === phaseIndex;
                return (
                  <button
                    key={`${ph.title}-${i}`}
                    type="button"
                    aria-pressed={isOpen}
                    onClick={() => {
                      setPhaseIndex(i);
                      noteInteraction();
                    }}
                    style={{ flexGrow: ph.weeks.length, flexBasis: 0 }}
                    className={`min-h-11 min-w-0 rounded-control border px-2 py-1.5 text-left transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi ${
                      isOpen ? 'border-hachi bg-surface' : 'border-border-soft bg-surface/60 hover:border-border-control'
                    }`}
                  >
                    <span className={`block truncate text-caption font-semibold uppercase tracking-[0.08em] ${isOpen ? 'text-hachi' : 'text-ink-muted'}`}>
                      {PHASE_KIND[ph.type]?.label ?? ph.type}
                    </span>
                    <span className="block truncate text-caption tabular-nums text-ink-muted">{weekRange(ph)}</span>
                  </button>
                );
              })}
            </div>

            <div key={`${path.title}-${phaseIndex}`} className="mt-4 animate-fade-in motion-reduce:animate-none">
              <p className="text-small font-semibold text-ink">{phase.title}</p>
              <ul className="mt-2 grid gap-1.5">
                {phase.weeks.slice(0, WEEKS_SHOWN).map((w) => (
                  <li key={w.week} className="grid grid-cols-[auto_1fr] gap-x-3 text-small leading-relaxed">
                    <span className="tabular-nums text-ink-muted">Week {w.week}</span>
                    <span className="text-ink">{w.focus}</span>
                  </li>
                ))}
              </ul>
              {hiddenWeeks > 0 && (
                <p className="mt-1.5 text-caption text-ink-muted">
                  …and {hiddenWeeks} more {hiddenWeeks === 1 ? 'week' : 'weeks'}, each with its own tasks.
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <StartHachiButton
              cta="demo_paths"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-control bg-hachi px-5 py-3 text-[15px] font-semibold text-white transition-colors hover:bg-[color-mix(in_srgb,var(--hachi)_88%,black)] focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              Find paths for my experience <span aria-hidden="true">→</span>
            </StartHachiButton>
            <p className="text-small text-ink-muted">Real output from one sample run. Yours is built from your own background.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
