'use client';

import './globals.css';

/**
 * Last resort, when the root layout itself fails: it replaces the whole document, so it brings
 * its own <html>, <body> and styles and stays dependency-free (no header, no fonts, no
 * analytics) so that it cannot fail the same way.
 */
export default function GlobalError({ unstable_retry }: { error: Error & { digest?: string }; unstable_retry: () => void }) {
  return (
    <html lang="en">
      <body className="min-h-dvh bg-paper font-sans text-ink antialiased">
        <title>Something went wrong — Hachi</title>
        <main className="mx-auto flex max-w-xl flex-col items-center px-4 py-24 text-center">
          <p className="text-caption font-semibold uppercase tracking-[0.14em] text-ink-muted">Hachi</p>
          <h1 className="mt-3 text-[32px] font-semibold leading-tight text-ink">Something went wrong.</h1>
          <p className="mt-3 text-body leading-relaxed text-ink-muted">
            It&rsquo;s on our side. Anything saved in this browser is still there.
          </p>
          <div className="mt-8 flex gap-3">
            <button
              type="button"
              onClick={() => unstable_retry()}
              className="min-h-10 rounded-control bg-hachi px-5 py-2.5 text-sm font-semibold text-white"
            >
              Try again
            </button>
            {/* A plain link, not next/link: the app around it may be what failed. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" className="min-h-10 rounded-control border border-border-control px-5 py-2.5 text-sm font-semibold text-ink">
              Homepage
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
