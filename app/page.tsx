import React from 'react';
import { BRAND } from '@/lib/brand';
import { SITE_URL } from '@/lib/site';
import { LandingSections } from '@/components/landing/LandingSections';
import { ContinueBar } from '@/components/home/ContinueBar';

/* =====================================================================================
 * The landing page — and only the landing page.
 *
 * The session lives at /explore and /plan, and a returning person's home is /you; the
 * "continue" bar below takes them there. Still a server component, so the fold arrives as HTML.
 * ===================================================================================== */

const TITLE = `${BRAND.name} — Free AI career coach and resume review`;
const DESCRIPTION =
  'See career paths that fit your experience, get a week-by-week plan for the one you pick, and check your resume against any job. Free, no signup.';

export const metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: '/' },
  openGraph: { title: TITLE, description: DESCRIPTION, url: '/', siteName: BRAND.name, type: 'website' },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION },
};

/**
 * What the site is, for search engines and AI assistants. Only facts the page itself states:
 * a free web app, no ratings, no reviews, no counts — none of those exist, so none are claimed.
 */
const JSON_LD = {
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'WebSite', '@id': `${SITE_URL}/#website`, url: `${SITE_URL}/`, name: BRAND.name },
    {
      '@type': 'WebApplication',
      '@id': `${SITE_URL}/#app`,
      name: BRAND.name,
      url: `${SITE_URL}/`,
      description: DESCRIPTION,
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Any (web browser)',
      isAccessibleForFree: true,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      featureList: [
        'Career paths grounded in your experience',
        'Week-by-week career plan',
        'AI resume review',
        'Resume check against a job description',
      ],
    },
  ],
};

export default function HomePage() {
  return (
    <>
      <script
        type="application/ld+json"
        // Escaped as the Next.js JSON-LD guide recommends, so no string can close the tag.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD).replace(/</g, '\\u003c') }}
      />
      <LandingSections />
      <ContinueBar />
    </>
  );
}
