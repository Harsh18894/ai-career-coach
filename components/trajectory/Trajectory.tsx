'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { TIER_COPY } from '@/lib/display';

/* =====================================================================================
 * The trajectory: one dot, branching lines, destinations.
 *
 * This is the product's actual shape — you are here, these are the directions, here is the
 * plan — so it carries the visual identity. It is built from real geometry rather than a stock
 * illustration, and it is reused at every scale: hero, path cards, roadmap, empty states.
 *
 * WHAT THE DESTINATIONS SHOW, AND WHAT THEY DELIBERATELY DO NOT.
 *
 * They show `tier` (safest step / aim here / biggest stretch) and the ambition check's verdict,
 * because those are the two calibration signals a real path actually carries — see
 * CareerPathSchema in lib/ai/schemas.ts. There is no "84% fit" here, and that is not an
 * oversight: the product has no fit score, and a fabricated percentage on the landing page would
 * advertise a capability that does not exist.
 * ===================================================================================== */

export type TrajectoryTier = 'conservative' | 'realistic' | 'ambitious';

export type Destination = {
  id: string;
  label: string;
  tier: TrajectoryTier;
  /** The ambition check's own words, shortened. Real copy, not a rating. */
  calibration: string;
  /** One concrete thing from the background this points at. */
  evidence: string;
};

/* -------------------------------------------------------------------------------------
 * Geometry
 *
 * One drawing at every width. The lines are SVG; the destinations are HTML buttons laid over
 * it, so their titles wrap instead of being cut off, scale with the reader's text size, and
 * are real hit targets (the whole row: dot, tier and title) rather than a 34px dot. Nothing
 * lives in a <foreignObject>, which Safari misplaces inside a scaled SVG.
 *
 * Up means further: the biggest stretch is the top branch, the safest step the bottom one, and
 * "aim here" runs straight ahead from where you are.
 * ----------------------------------------------------------------------------------- */
export const VIEW = { width: 480, height: 300, originX: 28, branchX: 112, destX: 200 } as const;

/** Top to bottom. */
export const TIER_ROWS: Record<TrajectoryTier, number> = { ambitious: 0.17, realistic: 0.5, conservative: 0.83 };

/** Trunk out, then a curve into the destination's row. One shared trunk keeps the "single
 * origin" reading: three lines from the dot would look like three unrelated options. */
export function branchPath(tier: TrajectoryTier): string {
  const { height, originX, branchX, destX } = VIEW;
  const originY = height / 2;
  const y = height * TIER_ROWS[tier];
  const span = destX - branchX;
  return `M ${originX} ${originY} H ${branchX} C ${branchX + span * 0.45} ${originY}, ${destX - span * 0.55} ${y}, ${destX} ${y}`;
}

const pct = (n: number, of: number) => `${(n / of) * 100}%`;

/** How long the pointer may be off every destination before the card goes back to "aim here".
 * Long enough to cross the gap between two rows without the card blinking in between. */
const LEAVE_DELAY_MS = 200;

/**
 * The hero trajectory.
 *
 * At rest it already says something: the "aim here" direction is shown, with why it is there.
 * Hovering, focusing or tapping another direction traces its branch from you to it and swaps the
 * card; moving away returns to "aim here". The card area is the height of the tallest card at
 * all times, so nothing on the page moves when it changes — the old version grew on hover and
 * re-centred the whole hero, headline included.
 */
export function TrajectoryHero({ destinations }: { destinations: Destination[] }) {
  const uid = useId().replace(/:/g, '');
  const items = [...destinations.slice(0, 3)].sort((a, b) => TIER_ROWS[a.tier] - TIER_ROWS[b.tier]);
  const resting = items.find((d) => d.tier === 'realistic')?.id ?? items[0]?.id ?? null;

  const [hovered, setHovered] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const active = hovered ?? chosen ?? resting;

  // The first trace waits for the branches to finish drawing; later ones start at once.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSettled(true), 1300);
    return () => {
      clearTimeout(t);
      if (leaveTimer.current) clearTimeout(leaveTimer.current);
    };
  }, []);

  const enter = (id: string) => {
    if (leaveTimer.current) clearTimeout(leaveTimer.current);
    setHovered(id);
  };
  const leave = () => {
    if (leaveTimer.current) clearTimeout(leaveTimer.current);
    leaveTimer.current = setTimeout(() => setHovered(null), LEAVE_DELAY_MS);
  };

  const originY = VIEW.height / 2;
  const cardId = (id: string) => `${uid}-card-${id}`;

  return (
    <div
      className="relative w-full"
      role="group"
      aria-label={`A career branching from where you are into ${items.length} directions: ${items.map((d) => d.label).join(', ')}.`}
    >
      <div className="relative w-full" style={{ aspectRatio: `${VIEW.width} / ${VIEW.height}` }}>
        <svg
          viewBox={`0 0 ${VIEW.width} ${VIEW.height}`}
          className="absolute inset-0 h-full w-full overflow-visible"
          aria-hidden="true"
          focusable="false"
        >
          {/* The branches. The active one recedes into the trace drawn over it; the others
              step back so the chosen direction reads at a glance. */}
          {items.map((dest, i) => (
            <path
              key={dest.id}
              d={branchPath(dest.tier)}
              pathLength={1}
              fill="none"
              strokeWidth={1.75}
              strokeLinecap="round"
              className="trajectory-line trajectory-branch"
              data-state={active === dest.id ? 'active' : 'idle'}
              style={{ animationDelay: `${0.15 + i * 0.12}s` }}
            />
          ))}

          {/* The chosen direction, traced from you to it. Keyed on the destination so every
              change redraws it from the start: the hover animation is the path being taken. */}
          {active && (
            <path
              key={`trace-${active}`}
              d={branchPath(items.find((d) => d.id === active)!.tier)}
              pathLength={1}
              fill="none"
              stroke="var(--hachi)"
              strokeWidth={2.5}
              strokeLinecap="round"
              className="trajectory-trace"
              style={{ animationDelay: settled ? '0s' : '1.05s' }}
            />
          )}

          {/* You. The only continuously moving element on the page. */}
          <circle cx={VIEW.originX} cy={originY} r="12" fill="var(--signal)" opacity="0.14" />
          <circle cx={VIEW.originX} cy={originY} r="6" fill="var(--signal)" className="trajectory-you" />
          <text
            x={VIEW.originX}
            y={originY + 30}
            textAnchor="middle"
            className="fill-ink-muted text-caption font-semibold tracking-[0.14em]"
          >
            YOU
          </text>

          {/* Destination dots. The active one fills with the action colour and grows a halo. */}
          {items.map((dest, i) => {
            const y = VIEW.height * TIER_ROWS[dest.tier];
            const isActive = active === dest.id;
            return (
              <g key={dest.id} className="trajectory-node" style={{ animationDelay: `${0.75 + i * 0.12}s` }}>
                <circle
                  cx={VIEW.destX}
                  cy={y}
                  r="12"
                  fill="var(--hachi)"
                  className="trajectory-halo"
                  data-state={isActive ? 'active' : 'idle'}
                />
                <circle
                  cx={VIEW.destX}
                  cy={y}
                  r="5"
                  className="trajectory-dest"
                  data-state={isActive ? 'active' : 'idle'}
                />
              </g>
            );
          })}
        </svg>

        {/* The destinations themselves: whole-row buttons laid over the drawing. */}
        {items.map((dest, i) => {
          const isActive = active === dest.id;
          return (
            <button
              key={dest.id}
              type="button"
              aria-pressed={isActive}
              aria-describedby={cardId(dest.id)}
              onMouseEnter={() => enter(dest.id)}
              onMouseLeave={leave}
              onFocus={() => setChosen(dest.id)}
              // iOS Safari does not focus a button on tap, so a tap chooses it explicitly.
              onClick={() => setChosen(dest.id)}
              className="rise-in absolute right-0 flex min-h-11 -translate-y-1/2 items-center rounded-control py-1.5 pl-9 pr-2 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi"
              style={{
                left: `calc(${pct(VIEW.destX, VIEW.width)} - 18px)`,
                top: pct(VIEW.height * TIER_ROWS[dest.tier], VIEW.height),
                animationDelay: `${0.85 + i * 0.12}s`,
              }}
            >
              <span className="grid">
                <span
                  className={`text-caption font-semibold uppercase tracking-[0.12em] transition-colors duration-200 ${
                    isActive ? 'text-hachi' : 'text-ink-muted'
                  }`}
                >
                  {TIER_COPY[dest.tier].name}
                </span>
                <span
                  className={`text-[15px] font-semibold leading-snug transition-colors duration-200 sm:text-small ${
                    isActive ? 'text-ink' : 'text-ink-muted'
                  }`}
                >
                  {dest.label}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {/*
        Why the direction is there. Every card is always rendered, stacked in one grid cell, and
        only the active one is visible — so this area is always the height of the tallest card,
        and changing the card never changes the page's layout. The inactive ones are hidden from
        assistive tech too; each button points at its own card as its description.
      */}
      <div className="mt-4 grid">
        {items.map((dest) => {
          const isActive = active === dest.id;
          return (
            <div
              key={dest.id}
              id={cardId(dest.id)}
              aria-hidden={!isActive}
              className={`rounded-sheet border border-border-soft bg-surface p-4 transition-[opacity,transform,visibility] duration-200 ease-out [grid-area:1/1] motion-reduce:transition-none ${
                isActive ? 'visible translate-y-0 opacity-100' : 'invisible translate-y-1 opacity-0'
              }`}
            >
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <p className="font-semibold text-ink">{dest.label}</p>
                <span className="text-caption font-semibold uppercase tracking-[0.12em] text-hachi">
                  {TIER_COPY[dest.tier].name}
                </span>
              </div>
              <p className="mt-1.5 text-small leading-relaxed text-ink-muted">{dest.calibration}</p>
              <p className="mt-2 flex gap-2 text-small leading-relaxed text-ink">
                <span aria-hidden="true" className="mt-[7px] h-1.5 w-1.5 flex-shrink-0 rounded-full bg-signal" />
                <span>{dest.evidence}</span>
              </p>
            </div>
          );
        })}
      </div>
      <p className="mt-2 px-1 text-caption text-ink-muted">Hover or tap a direction to see why it is there.</p>
    </div>
  );
}

/**
 * The small inline version: a dot, a short line, a node. Used as a section marker and inside
 * cards, so the motif recurs without repeating the whole diagram.
 */
export function TrajectoryMark({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 44 12" className={className} aria-hidden="true" focusable="false">
      <circle cx="5" cy="6" r="4" fill="var(--signal)" />
      <path d="M11 6 H33" stroke="var(--border-soft)" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="38" cy="6" r="3.5" fill="var(--ink)" />
    </svg>
  );
}
