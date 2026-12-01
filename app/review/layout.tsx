import React from 'react';
import { AppShell } from '@/components/shell/AppShell';

export const metadata = {
  title: 'Free AI resume review and job match — Hachi',
  description:
    'Get a line-by-line review of your resume, or check it against a job posting: which requirements it shows, what is missing, and rewrites that never invent achievements. Free, no signup.',
  alternates: { canonical: '/review' },
};

/** See components/shell/AppShell.tsx — the interactive surfaces need a bounded height that the
 * landing and prose pages must not have. */
export default function ReviewLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
