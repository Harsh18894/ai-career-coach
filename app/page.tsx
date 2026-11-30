import React from 'react';
import { BRAND } from '@/lib/brand';
import { LandingSections } from '@/components/landing/LandingSections';
import { ContinueBar } from '@/components/home/ContinueBar';

/* =====================================================================================
 * The landing page — and only the landing page.
 *
 * It used to be the product as well: starting a session swapped these sections out for the
 * conversation, in place, with no address of its own. That served a first visit and failed a
 * return one — someone coming back to their plan had to get past a marketing page to reach it.
 * The session now lives at /explore and /plan, and a returning person's home is /you.
 *
 * Still a server component, so the fold arrives as HTML and the LCP work holds. The only client
 * piece is the "continue" bar, overlaid so it shifts nothing.
 * ===================================================================================== */

export const metadata = {
  title: `${BRAND.name} — ${BRAND.tagline}`,
  description: BRAND.description,
};

export default function HomePage() {
  return (
    <>
      <LandingSections />
      <ContinueBar />
    </>
  );
}
