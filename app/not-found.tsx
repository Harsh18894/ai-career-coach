import Link from 'next/link';
import type { Metadata } from 'next';
import { HachiMark } from '@/components/brand/HachiMark';
import { buttonClasses } from '@/components/ui/Button';

export const metadata: Metadata = {
  title: 'Page not found — Hachi',
  robots: { index: false, follow: true },
};

/** Any URL that matches no page: say so plainly, and offer the three real ways in. */
export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center px-4 py-20 text-center sm:py-28">
      <HachiMark size={44} className="text-ink" />
      <p className="mt-6 text-caption font-semibold uppercase tracking-[0.14em] text-ink-muted">404</p>
      <h1 className="mt-2 text-[32px] font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-[40px]">
        This page doesn&rsquo;t exist.
      </h1>
      <p className="mt-3 max-w-md text-body leading-relaxed text-ink-muted">
        The link may be old or mistyped. Nothing you saved in this browser has been touched.
      </p>
      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <Link href="/" className={buttonClasses('primary')}>
          Go to the homepage
        </Link>
        <Link href="/review" className={buttonClasses('secondary')}>
          Review my resume
        </Link>
      </div>
    </div>
  );
}
