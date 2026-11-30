'use client';

import React, { useId } from 'react';

/* =====================================================================================
 * TextField and TextArea — always labelled, with a boundary you can find and a limit you can
 * see coming.
 *
 * The limit is the same number the server enforces (lib/limits.ts), passed in as maxLength.
 * The counter appears once the text is three-quarters of the way there: before that it is
 * noise, and after it the person should know a limit exists before the field stops accepting
 * characters. It is tied to the field with aria-describedby, so screen readers hear it too.
 *
 * The label is visible by default. `hideLabel` keeps it for screen readers only, for fields
 * whose purpose is already stated beside them (a chat composer).
 * ===================================================================================== */

const COUNTER_FROM = 0.75;

const CONTROL =
  'w-full rounded-control border border-border-control bg-surface px-3.5 py-2.5 text-body text-ink ' +
  'placeholder:text-ink-muted outline-none transition-shadow duration-[var(--duration-press)] ' +
  'focus:border-transparent focus:ring-2 focus:ring-hachi disabled:cursor-not-allowed disabled:bg-paper disabled:opacity-60';

type Common = {
  label: string;
  hideLabel?: boolean;
  /** One line under the field, e.g. what a good answer looks like. */
  hint?: string;
};

function Counter({ id, length, max }: { id: string; length: number; max?: number }) {
  if (!max || length < max * COUNTER_FROM) return null;
  return (
    <p id={id} className={`text-caption tabular-nums ${length >= max ? 'text-state-critical' : 'text-ink-muted'}`}>
      {length.toLocaleString()} / {max.toLocaleString()} characters
    </p>
  );
}

function Frame({
  id,
  label,
  hideLabel,
  hint,
  hintId,
  counter,
  children,
}: Common & { id: string; hintId: string; counter: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className={hideLabel ? 'sr-only' : 'text-small font-semibold text-ink'}>
        {label}
      </label>
      {children}
      {(hint || counter) && (
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          {hint ? <p id={hintId} className="text-caption text-ink-muted">{hint}</p> : <span />}
          {counter}
        </div>
      )}
    </div>
  );
}

function describedBy(...ids: (string | false | undefined)[]): string | undefined {
  const list = ids.filter(Boolean).join(' ');
  return list || undefined;
}

export function TextField({
  label,
  hideLabel,
  hint,
  className = '',
  value,
  maxLength,
  ...rest
}: Common & React.InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  const length = typeof value === 'string' ? value.length : 0;
  const showCounter = Boolean(maxLength && length >= maxLength * COUNTER_FROM);
  return (
    <Frame
      id={id}
      label={label}
      hideLabel={hideLabel}
      hint={hint}
      hintId={`${id}-hint`}
      counter={<Counter id={`${id}-count`} length={length} max={maxLength} />}
    >
      <input
        id={id}
        value={value}
        maxLength={maxLength}
        aria-describedby={describedBy(hint && `${id}-hint`, showCounter && `${id}-count`)}
        className={`${CONTROL} ${className}`}
        {...rest}
      />
    </Frame>
  );
}

export function TextArea({
  label,
  hideLabel,
  hint,
  className = '',
  value,
  maxLength,
  ...rest
}: Common & React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId();
  const length = typeof value === 'string' ? value.length : 0;
  const showCounter = Boolean(maxLength && length >= maxLength * COUNTER_FROM);
  return (
    <Frame
      id={id}
      label={label}
      hideLabel={hideLabel}
      hint={hint}
      hintId={`${id}-hint`}
      counter={<Counter id={`${id}-count`} length={length} max={maxLength} />}
    >
      <textarea
        id={id}
        value={value}
        maxLength={maxLength}
        aria-describedby={describedBy(hint && `${id}-hint`, showCounter && `${id}-count`)}
        className={`${CONTROL} resize-y ${className}`}
        {...rest}
      />
    </Frame>
  );
}
