import React from 'react';

/* =====================================================================================
 * Button — four roles, two sizes, one focus treatment.
 *
 *   primary    The one action a view is for. Action colour, white text (5.7:1). One per view.
 *   secondary  A real alternative. Ink text on a surface, with a findable 3:1 boundary.
 *   quiet      Low-stakes, in-line actions. Text only, underline on hover.
 *   strong     A decisive action that must NOT read as "the thing to do here" — confirming
 *              Start over, say. Ink fill, so it is unmistakable without borrowing the action
 *              colour's meaning.
 *
 * Sizes are minimum HEIGHTS, not paddings, so the target size is a guarantee rather than a
 * side effect of the label: md is 40px (comfortable for touch), sm is 32px. Both clear WCAG 2.2
 * 2.5.8's 24px minimum; components/ui/ui.test.tsx holds them to it.
 *
 * `buttonClasses` is exported for the cases that must be a link (next/link) but should look
 * like a button, so there is still one definition of what a button looks like.
 * ===================================================================================== */

export type ButtonVariant = 'primary' | 'secondary' | 'quiet' | 'strong';
export type ButtonSize = 'md' | 'sm';

/** Minimum heights in CSS pixels. The classes below must agree with these. */
export const BUTTON_MIN_HEIGHT_PX: Record<ButtonSize, number> = { md: 40, sm: 32 };

const SIZE: Record<ButtonSize, string> = {
  md: 'min-h-[40px] px-4 text-small',
  sm: 'min-h-[32px] px-3 text-small',
};

const VARIANT: Record<ButtonVariant, string> = {
  primary: 'bg-hachi text-white hover:bg-[color-mix(in_srgb,var(--hachi)_88%,black)]',
  secondary: 'border border-border-control bg-surface text-ink hover:bg-paper',
  quiet: 'text-ink underline-offset-4 hover:underline',
  strong: 'bg-ink text-paper hover:bg-ink/85',
};

const BASE =
  'inline-flex items-center justify-center gap-2 rounded-control font-semibold ' +
  'transition-[background-color,color,opacity] duration-[var(--duration-press)] ease-standard ' +
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi focus-visible:ring-offset-2 focus-visible:ring-offset-paper ' +
  'disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none';

export function buttonClasses(variant: ButtonVariant = 'primary', size: ButtonSize = 'md', extra = ''): string {
  return [BASE, SIZE[size], VARIANT[variant], extra].filter(Boolean).join(' ');
}

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  ref?: React.Ref<HTMLButtonElement>;
};

export function Button({ variant = 'primary', size = 'md', className = '', type = 'button', ref, ...rest }: ButtonProps) {
  return <button ref={ref} type={type} className={buttonClasses(variant, size, className)} {...rest} />;
}
