'use client';

import React from 'react';
import { track } from '@/lib/analytics';
import type { FaqId } from '@/lib/analytics-events';

/* =====================================================================================
 * The homepage questions — the doubts that stop someone trying it, answered in a line or two.
 *
 * Native <details>: every answer is in the server-rendered HTML (readable by search engines and
 * by anyone without JavaScript), keyboard and screen-reader support come with the element, and
 * opening one costs nothing. Opening is counted anonymously by question id, so the doubts that
 * matter most become visible. No FAQPage markup: Google no longer shows FAQ rich results for a
 * site like this one, and markup that earns nothing is noise.
 * ===================================================================================== */

export type FaqEntry = { id: FaqId; q: string; a: React.ReactNode };

export function Faq({ items }: { items: FaqEntry[] }) {
  return (
    <div className="divide-y divide-border-soft border-y border-border-soft">
      {items.map((item) => (
        <details
          key={item.id}
          className="group"
          onToggle={(e) => {
            if ((e.currentTarget as HTMLDetailsElement).open) track('faq_expanded', { faq: item.id });
          }}
        >
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 py-4 text-left text-body font-semibold text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi [&::-webkit-details-marker]:hidden">
            {item.q}
            <span
              aria-hidden="true"
              className="text-title-3 font-normal leading-none text-ink-muted transition-transform duration-200 group-open:rotate-45 motion-reduce:transition-none"
            >
              +
            </span>
          </summary>
          <div className="max-w-[68ch] pb-5 text-body leading-relaxed text-ink-muted">{item.a}</div>
        </details>
      ))}
    </div>
  );
}
