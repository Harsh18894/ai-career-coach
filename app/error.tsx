'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { HachiMark } from '@/components/brand/HachiMark';
import { buttonClasses } from '@/components/ui/Button';
import { track } from '@/lib/analytics';

/**
 * A page crashed while rendering. Says so without blame or jargon, keeps the site's header and
 * footer (this boundary sits inside the root layout), and offers a retry. The error itself is
 * counted by code only — never its message, which could carry what the visitor typed.
 */
export default function Error({ unstable_retry }: { error: Error & { digest?: string }; unstable_retry: () => void }) {
  useEffect(() => {
    track('client_error', { errorCode: 'UNKNOWN' });
  }, []);

  return (
    <div className="mx-auto flex max-w-xl flex-col items-center px-4 py-20 text-center sm:py-28">
      <HachiMark size={44} className="text-ink" />
      <h1 className="mt-6 text-[32px] font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-[40px]">
        Something went wrong on this page.
      </h1>
      <p className="mt-3 max-w-md text-body leading-relaxed text-ink-muted">
        It&rsquo;s on our side, not yours. Your plan and anything else saved in this browser are
        still there. Trying again usually works.
      </p>
      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <button type="button" onClick={() => unstable_retry()} className={buttonClasses('primary')}>
          Try again
        </button>
        <Link href="/" className={buttonClasses('secondary')}>
          Go to the homepage
        </Link>
      </div>
    </div>
  );
}
