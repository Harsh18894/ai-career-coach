import type { Metadata } from 'next';
import { Schibsted_Grotesk, Source_Serif_4, IBM_Plex_Mono } from 'next/font/google';
import { BotIdClient } from 'botid/client';
import './globals.css';
import { SiteHeader } from '@/components/shell/SiteHeader';
import { SiteFooter } from '@/components/shell/SiteFooter';
import { BRAND } from '@/lib/brand';
import { SITE_URL } from '@/lib/site';
import { BOTID_PROTECTED_ROUTES } from '@/lib/protected-routes';

/* The three faces, and what each one means (see the token block in app/globals.css):
 *   interface  — Schibsted Grotesk. Everything the product itself says.
 *   voice      — Source Serif 4. Hachi's own words and interpretations.
 *   yours      — IBM Plex Mono. The user's verbatim words, quoted back. Nothing else.
 *
 * Self-hosted by next/font at build time, so there is no request to Google from the browser and
 * the CSP's font-src 'self' still holds. Only the interface face is preloaded: it is the one the
 * first paint needs. The other two appear deeper in a session, and preloading them would spend
 * the first connection's bandwidth on text that is not on screen yet. */
const uiFace = Schibsted_Grotesk({
  variable: '--font-face-ui',
  subsets: ['latin'],
  display: 'swap',
});

const voiceFace = Source_Serif_4({
  variable: '--font-face-voice',
  subsets: ['latin'],
  display: 'swap',
  preload: false,
});

const yoursFace = IBM_Plex_Mono({
  variable: '--font-face-yours',
  subsets: ['latin'],
  weight: ['400', '500'],
  display: 'swap',
  preload: false,
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: `${BRAND.name} — ${BRAND.titleTagline}`,
  description: BRAND.description,
  applicationName: BRAND.name,
  // Link previews are how this arrives in a Reddit comment thread, so they carry the same
  // concrete description as the page rather than a separate marketing line.
  openGraph: {
    title: `${BRAND.name} — ${BRAND.tagline}`,
    description: BRAND.description,
    siteName: BRAND.name,
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: `${BRAND.name} — ${BRAND.tagline}`,
    description: BRAND.description,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${uiFace.variable} ${voiceFace.variable} ${yoursFace.variable}`}>
      <head>
        {/*
          Arms Vercel BotId for the routes in lib/protected-routes.ts. Renders nothing and shows
          nothing — there is no challenge for a visitor to notice, which is what makes it
          affordable on every expensive route rather than only on session creation.

          In <head> and in the ROOT layout on purpose: the signal has to be collecting before the
          first protected request, and a visitor can reach one from any page (the header's "Try
          Hachi" chooser opens everywhere).
        */}
        <BotIdClient protect={BOTID_PROTECTED_ROUTES} />
      </head>
      <body className="min-h-dvh bg-paper text-ink antialiased">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-[60] focus:rounded-control focus:bg-ink focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-paper"
        >
          Skip to content
        </a>

        <SiteHeader />

        {/* Focusable (not tabbable) so "Skip to content" moves focus here, not just the scroll. */}
        <main id="main-content" tabIndex={-1} className="focus:outline-none">{children}</main>

        <SiteFooter />
      </body>
    </html>
  );
}
