'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { X } from 'lucide-react';
import { buttonClasses } from '@/components/ui/Button';
import { readSession, sessionStatus } from '@/lib/session-store';

/* =====================================================================================
 * "Pick up where you left off", for someone landing on the home page with a session saved.
 *
 * Pinned to the bottom of the viewport rather than inserted above the hero. It can only be
 * known after hydration (it reads this browser's storage), and anything inserted into the flow
 * at that point pushes the whole fold down — a layout shift on exactly the page whose first
 * impression matters most. Overlaid, it moves nothing.
 *
 * Dismissible for this visit only. The landing page is still a landing page; this is a door,
 * not a redirect.
 * ===================================================================================== */

type Offer = { text: string; href: string; action: string };

export function ContinueBar() {
  const [offer, setOffer] = useState<Offer | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const session = readSession();
    const status = sessionStatus(session);
    let next: Offer | null = null;
    if (status === 'plan') {
      next = { text: `Your plan for ${session!.chosenPath!.title} is saved here.`, href: '/you', action: 'Open your plan' };
    } else if (status === 'plan_interrupted') {
      next = { text: 'Your plan didn’t finish building.', href: '/explore', action: 'Finish it' };
    } else if (status === 'conversation') {
      next = { text: 'You have a conversation in progress.', href: '/explore', action: 'Pick it up' };
    }
    // Deferred so no state update happens synchronously in the effect body.
    queueMicrotask(() => setOffer(next));
  }, []);

  if (!offer || dismissed) return null;

  return (
    <aside
      aria-label="Your saved session"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border-soft bg-paper/95 backdrop-blur-sm"
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      <div className="mx-auto flex max-w-[1280px] items-center gap-3 px-4 py-3 sm:px-6">
        <span aria-hidden="true" className="h-2 w-2 flex-shrink-0 rounded-full bg-signal" />
        <p className="min-w-0 flex-1 truncate text-small text-ink">{offer.text}</p>
        <Link href={offer.href} className={buttonClasses('strong', 'sm', 'flex-shrink-0')}>
          {offer.action}
        </Link>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="-mr-1 inline-flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-control text-ink-muted hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi"
        >
          <X aria-hidden="true" className="h-4 w-4" />
          <span className="sr-only">Dismiss</span>
        </button>
      </div>
    </aside>
  );
}
