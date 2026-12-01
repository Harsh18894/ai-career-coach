import React from 'react';
import Link from 'next/link';
import { Wordmark } from './SiteHeader';

/* One row on desktop, stacked on mobile. Everything that was explanatory copy in the old
 * footer now lives in the sections that earn it. */
export function SiteFooter() {
  return (
    <footer className="border-t border-border-soft bg-paper">
      <div className="mx-auto max-w-[1280px] px-4 py-8 sm:px-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <Wordmark className="text-[15px]" size={18} />

          <nav aria-label="Footer" className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-ink-muted">
            <Link href="/explore" className="inline-flex min-h-6 items-center rounded transition-colors hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi">
              Career paths
            </Link>
            <Link href="/review" className="inline-flex min-h-6 items-center rounded transition-colors hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi">
              Resume review
            </Link>
            <Link href="/review?mode=job" className="inline-flex min-h-6 items-center rounded transition-colors hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi">
              Job match
            </Link>
            <Link href="/about" className="inline-flex min-h-6 items-center rounded transition-colors hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi">
              How it works
            </Link>
            <Link href="/privacy" className="inline-flex min-h-6 items-center rounded transition-colors hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi">
              Privacy
            </Link>
            <a
              href="https://github.com/Harsh18894/ai-career-coach"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-6 items-center rounded transition-colors hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi"
            >
              GitHub
            </a>
          </nav>

          <Link
            href="/about#built-by"
            className="inline-flex min-h-6 items-center rounded text-sm text-ink-muted transition-colors hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi"
          >
            Built by Harsh
          </Link>
        </div>

        <p className="mt-6 text-xs text-ink-muted">© {new Date().getFullYear()} Hachi</p>
      </div>
    </footer>
  );
}
