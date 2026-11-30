'use client';

import React, { useEffect, useRef } from 'react';
import { Button } from '@/components/ui/Button';

/**
 * The one confirmation in the product, because starting over is the one action that destroys
 * something the person cannot get back: the conversation, the paths and — most of all — a plan
 * with weeks of ticked-off progress. It used to happen on a single click of a small header
 * button, with no undo.
 *
 * Inline rather than a modal: it appears where the button was pressed, says exactly what will
 * be lost, and puts focus on the safe choice so an accidental Enter keeps the session.
 */
export default function ResetConfirm({
  hasPlan,
  hasPaths,
  onConfirm,
  onCancel,
}: {
  hasPlan: boolean;
  hasPaths: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const keepRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    keepRef.current?.focus();
  }, []);

  const lost = hasPlan
    ? 'your conversation, your paths and your plan, including the progress you have marked'
    : hasPaths
      ? 'your conversation and the paths Hachi suggested'
      : 'this conversation';

  return (
    <div
      role="alertdialog"
      aria-labelledby="reset-confirm-title"
      aria-describedby="reset-confirm-body"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onCancel();
      }}
      className="border-b border-border-soft bg-paper px-6 py-4"
    >
      <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p id="reset-confirm-title" className="text-sm font-semibold text-ink">
            Start over?
          </p>
          <p id="reset-confirm-body" className="text-sm text-ink-muted">
            This clears {lost} from this browser. It can’t be undone.
          </p>
        </div>
        <div className="flex gap-2">
          <Button ref={keepRef} variant="secondary" size="sm" onClick={onCancel}>
            Keep it
          </Button>
          {/* Deliberately not the action colour: destroying the session is not the step this
              moment is for, so it does not get the colour that means "do this". */}
          <Button variant="strong" size="sm" onClick={onConfirm}>
            Start over
          </Button>
        </div>
      </div>
    </div>
  );
}
