import React from 'react';
import Link from 'next/link';
import { BRAND } from '@/lib/brand';
import { TrajectoryHero, TrajectoryMark } from '@/components/trajectory/Trajectory';
import { HERO_DIRECTIONS } from '@/components/landing/HeroDirections';
import { SampleJourney } from '@/components/landing/SampleJourney';
import { sampleForDemo } from '@/components/landing/sample-for-demo';
import { Faq, type FaqEntry } from '@/components/landing/Faq';
import { LandingView } from '@/components/landing/LandingTracking';
import { CtaLink } from '@/components/landing/CtaLink';
import { StartHachiButton } from '@/components/StartHachi';
import type { CtaId } from '@/lib/analytics-events';

/* =====================================================================================
 * The homepage.
 *
 * Four sections, down from eight. The old page explained Hachi in turn — sample paths, then a
 * separate roadmap demo, a three-step "how it works", four trust cards, a "what it doesn't do"
 * list, a privacy section and a founder story — 727 words and 5.7 desktop screens before the
 * last call to action. Now:
 *
 *   1. Hero      what it is, what you get, the three ways in (paths, resume, job fit)
 *   2. Sample    the whole journey on one real sample run, to use rather than read
 *   3. Questions the doubts that stop people trying it, answered in a line or two
 *   4. Close     one outcome, one action
 *
 * Nothing that explained the product was simply deleted: the method lives on /about, privacy
 * on /privacy (and at the moment of upload), the founder note on /about, the limits in the
 * questions. Every claim here is checked against the code — "free" has fair-use limits, and
 * the resume is held for a review for up to 30 minutes, not "never stored".
 *
 * Server component: the fold paints from HTML. The client islands are the diagram, the sample,
 * the questions (for an open count) and the buttons.
 * ===================================================================================== */

const primaryButton =
  'group inline-flex min-h-12 items-center justify-center gap-2 rounded-control bg-hachi px-6 py-3.5 text-[15px] font-semibold text-white transition-colors duration-150 hover:bg-[color-mix(in_srgb,var(--hachi)_88%,black)] focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi focus-visible:ring-offset-2 focus-visible:ring-offset-paper';

function PrimaryCta({ cta, label = 'Find my career paths', className = '' }: { cta: CtaId; label?: string; className?: string }) {
  return (
    <StartHachiButton cta={cta} className={`${primaryButton} ${className}`}>
      {label}
      <span aria-hidden="true" className="transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none">
        →
      </span>
    </StartHachiButton>
  );
}

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-center gap-2.5 text-caption font-semibold uppercase tracking-[0.16em] text-ink-muted">
      <TrajectoryMark className="h-3 w-11" />
      {children}
    </p>
  );
}

const inlineLink =
  'font-semibold text-ink underline decoration-border-control underline-offset-4 transition-colors hover:decoration-hachi focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi rounded';

const FAQ: FaqEntry[] = [
  {
    id: 'free',
    q: `Is ${BRAND.name} free?`,
    a: 'Yes. There is no account and nothing to pay. Fair-use limits keep it free to run.',
  },
  {
    id: 'resume_needed',
    q: 'Do I need a resume?',
    a: 'No. You can paste your experience as text, answer a few questions instead, or try it on a fictional sample first.',
  },
  {
    id: 'how_paths',
    q: `How does ${BRAND.name} suggest career paths?`,
    a: (
      <>
        It reads your background and asks a few questions about where you want to go, then suggests
        three directions: the safest step, the one to aim for, and the biggest stretch. Each has to
        point at something you have actually done, and an honest check says when a path is a reach.{' '}
        <Link href="/about" className={inlineLink}>
          How it works
        </Link>
      </>
    ),
  },
  {
    id: 'job_match',
    q: 'Can it check my resume against a specific job?',
    a: (
      <>
        Yes. Paste the job posting and you will see which of its requirements your resume shows,
        partly shows or does not show, and what to change. There is no made-up match score.{' '}
        <Link href="/review?mode=job" className={inlineLink}>
          Check a job match
        </Link>
      </>
    ),
  },
  {
    id: 'invent',
    q: 'Will it add achievements I don’t have?',
    a: 'No. Every rewrite is checked against your resume before you see it. Where a number would help but you have not given one, it leaves a blank like [X%] for you to fill in.',
  },
  {
    id: 'data',
    q: 'What happens to my resume?',
    a: (
      <>
        It is sent to OpenAI to produce your results, and OpenAI does not train on it. There are no
        accounts: your plan stays in your browser, and for a resume review the server keeps your
        resume for up to 30 minutes, then deletes it.{' '}
        <Link href="/privacy" className={inlineLink}>
          All the details
        </Link>
      </>
    ),
  },
  {
    id: 'guarantee',
    q: 'Can it guarantee I’ll get a job?',
    a: 'No. It suggests directions and a plan grounded in your experience, and pay figures are indicative. The decision, and the work, stay yours.',
  },
];

export function LandingSections() {
  return (
    <>
      <LandingView />

      {/* ================================ HERO ================================ */}
      <section className="mx-auto max-w-[1280px] px-4 pb-14 pt-10 sm:px-6 sm:pb-20 sm:pt-16">
        <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,520px)] lg:gap-16">
          <div>
            <Eyebrow>Free AI career coach</Eyebrow>

            <h1 className="mt-5 text-[40px] font-semibold leading-[1.05] tracking-[-0.03em] text-ink sm:text-[56px] lg:text-[64px]">
              See where your experience can take you.
            </h1>

            <p className="mt-5 max-w-lg text-[17px] leading-relaxed text-ink-muted sm:text-[19px]">
              {`${BRAND.name} reads your resume, shows three realistic directions, and builds a week-by-week plan for the one you pick.`}
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <PrimaryCta cta="hero_paths" />
              <CtaLink
                href="/review"
                cta="hero_review"
                className="inline-flex min-h-12 items-center justify-center rounded-control border border-border-control px-6 py-3.5 text-[15px] font-semibold text-ink transition-colors hover:bg-surface focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
              >
                Review my resume
              </CtaLink>
            </div>

            <p className="mt-4 text-small text-ink-muted">
              Applying somewhere?{' '}
              <CtaLink href="/review?mode=job" cta="hero_job_match" className={inlineLink}>
                Check your resume against the job
              </CtaLink>
            </p>

            {/* Every claim checked against the code; the privacy link says exactly what is kept. */}
            <p className="mt-6 text-small text-ink-muted">
              Free · No signup · Never invents achievements ·{' '}
              <Link href="/privacy" className="underline decoration-border-control underline-offset-2 hover:text-ink">
                How your data is handled
              </Link>
            </p>
          </div>

          {/* The idea at a glance: three kinds of move, for any field. */}
          <div className="lg:pl-4">
            <TrajectoryHero destinations={HERO_DIRECTIONS} />
          </div>
        </div>
      </section>

      {/* ============================ THE SAMPLE ============================ */}
      <section aria-labelledby="sample-title" className="border-y border-border-soft bg-surface">
        <div className="mx-auto max-w-[1280px] px-4 py-16 sm:px-6 sm:py-20">
          <div className="max-w-2xl">
            <Eyebrow>See it on a real sample</Eyebrow>
            <h2 id="sample-title" className="mt-4 text-[32px] font-semibold leading-[1.1] tracking-[-0.025em] text-ink sm:text-[44px]">
              One background, three directions, a plan for each.
            </h2>
          </div>
          <div className="mt-10">
            <SampleJourney sample={sampleForDemo()} />
          </div>
        </div>
      </section>

      {/* ============================= QUESTIONS ============================= */}
      <section aria-labelledby="faq-title" className="mx-auto max-w-[1280px] px-4 py-16 sm:px-6 sm:py-20">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)] lg:gap-16">
          <div>
            <Eyebrow>Questions</Eyebrow>
            <h2 id="faq-title" className="mt-4 text-[32px] font-semibold leading-[1.1] tracking-[-0.025em] text-ink sm:text-[40px]">
              Before you start
            </h2>
          </div>
          <Faq items={FAQ} />
        </div>
      </section>

      {/* =============================== CLOSE =============================== */}
      <section className="border-t border-border-soft bg-ink">
        <div className="mx-auto max-w-[1280px] px-4 py-20 text-center sm:px-6 sm:py-24">
          <h2 className="mx-auto max-w-2xl text-[32px] font-semibold leading-[1.1] tracking-[-0.025em] text-paper sm:text-[48px]">
            Your next move doesn&rsquo;t have to be a guess.
          </h2>
          <div className="mt-9 flex flex-col items-center gap-4">
            <PrimaryCta cta="final_paths" />
            <CtaLink
              href="/review"
              cta="final_review"
              className="inline-flex min-h-10 items-center rounded text-small font-semibold text-paper/80 underline underline-offset-4 transition-colors hover:text-paper focus:outline-none focus-visible:ring-2 focus-visible:ring-paper"
            >
              Or review my resume
            </CtaLink>
          </div>
        </div>
      </section>
    </>
  );
}
