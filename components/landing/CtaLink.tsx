'use client';

import React from 'react';
import Link from 'next/link';
import { track } from '@/lib/analytics';
import type { CtaId } from '@/lib/analytics-events';

/** A link that counts which homepage call to action was used (anonymously, by a fixed id). */
export function CtaLink({
  href,
  cta,
  className,
  children,
}: {
  href: string;
  cta: CtaId;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Link href={href} className={className} onClick={() => track('cta_click', { cta })}>
      {children}
    </Link>
  );
}
