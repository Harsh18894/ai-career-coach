'use client';

import React from 'react';
import type { PathTier } from '@/lib/ai/tiers';
import { TIER_COPY } from '@/lib/display';

interface RoadmapTitleCardProps {
  title: string;
  totalDuration: string;
  weeklyHoursCommitment: string;
  tier: PathTier | null;
  onOpen: () => void;
}

/** The plan, as it appears in the conversation once it exists: one line saying what it is and a
 * way to it. The plan itself is its own view (/plan), never a chat bubble. This used to open a
 * drawer holding an older copy of that view; now it simply goes there. */
export default function RoadmapTitleCard({ title, totalDuration, weeklyHoursCommitment, tier, onOpen }: RoadmapTitleCardProps) {
  const tierName = tier ? TIER_COPY[tier]?.name : null;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group my-6 flex w-full max-w-xl items-center gap-4 rounded-sheet border border-border-soft bg-surface px-5 py-4 text-left transition-colors duration-[var(--duration-press)] hover:border-border-control focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
    >
      <div className="min-w-0 flex-1">
        <p className="text-caption font-semibold uppercase tracking-[0.12em] text-ink-muted">Your plan</p>
        <p className="mt-1 text-lead font-semibold leading-snug text-ink">{title}</p>
        <p className="mt-1 text-small text-ink-muted">
          {[tierName, totalDuration, weeklyHoursCommitment].filter(Boolean).join(' · ')}
        </p>
      </div>
      <span className="shrink-0 whitespace-nowrap text-small font-semibold text-hachi group-hover:underline">
        Open plan <span aria-hidden="true">→</span>
      </span>
    </button>
  );
}
