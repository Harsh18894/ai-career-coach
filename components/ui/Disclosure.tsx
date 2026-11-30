'use client';

import React, { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';

/* =====================================================================================
 * Disclosure — a summary that opens to its detail, for long plans and long reviews.
 *
 * The panel animates by grid rows (0fr → 1fr), which grows to the content's real height
 * without measuring it, over the `disclose` duration. While closed it is `inert`, so its
 * links and buttons are neither focusable nor read out, even though it stays in the DOM to
 * animate. Under reduced motion it simply appears.
 *
 * Controlled or not: pass `open` and `onOpenChange` to drive it from outside (a plan that
 * opens the current week), or leave both off and it manages itself.
 * ===================================================================================== */

export function Disclosure({
  summary,
  children,
  defaultOpen = false,
  open: openProp,
  onOpenChange,
  className = '',
}: {
  summary: React.ReactNode;
  children: React.ReactNode;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
}) {
  const [openState, setOpenState] = useState(defaultOpen);
  const open = openProp ?? openState;
  const panelId = useId();

  const toggle = () => {
    const next = !open;
    if (openProp === undefined) setOpenState(next);
    onOpenChange?.(next);
  };

  return (
    <div className={className}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={toggle}
        className="flex min-h-[40px] w-full items-center justify-between gap-3 rounded-control text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
      >
        <span className="min-w-0 flex-1">{summary}</span>
        <ChevronDown
          aria-hidden="true"
          className={`h-4 w-4 shrink-0 text-ink-muted transition-transform duration-[var(--duration-disclose)] ease-standard motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
        />
      </button>
      <div
        id={panelId}
        inert={!open}
        className={`grid transition-[grid-template-rows] duration-[var(--duration-disclose)] ease-standard motion-reduce:transition-none ${open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}
      >
        <div className="min-h-0 overflow-hidden">{children}</div>
      </div>
    </div>
  );
}
