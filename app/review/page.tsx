'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { HachiMark } from '@/components/brand/HachiMark';
import { asClientError, isRetryable, type ClientError } from '@/lib/errors';
import {
  prepareReview,
  runReviewStream,
  sendFindingFeedback,
  type ReviewResponse,
} from '@/lib/resume-review/client';
import { needsPersonaConfirmation, type PersonaClassification } from '@/lib/resume-review/persona-types';
import type { Finding, JobDescription, ReviewPath, ReviewPersona } from '@/lib/resume-review/schemas';
import { ReviewIntake, type IntakeResult } from '@/components/review/ReviewIntake';
import { PersonaBanner } from '@/components/review/PersonaBanner';
import { ReviewResults, type FindingGroup } from '@/components/review/ReviewResults';
import { ReviewInProgress } from '@/components/review/ReviewInProgress';
import { BackLink } from '@/components/shell/BackLink';
import { getReview, listReviews, reviewCounts, saveReview, type SavedReview } from '@/lib/review-history';
import { relativeDay } from '@/lib/display';
import { track } from '@/lib/analytics';

/* =====================================================================================
 * The resume-review surface.
 *
 * Deliberately its own page rather than a stage inside the coaching state machine: reviewing a
 * document and being coached toward a career direction are different jobs, and folding one
 * into the other would mean a seven-stage conversation had to accommodate a task that is not a
 * conversation at all.
 *
 * The review is not streamed. Post-validation runs on the complete model output and drops
 * fabricated findings before anything is rendered, so there is nothing safe to stream —
 * partial findings are, by definition, unvalidated ones. What the user gets instead is an
 * honest two-step progress indicator, since the pipeline genuinely is two requests.
 * ===================================================================================== */

/** `confirming` is the pause between the two requests for a close-call level: the review has not
 * run, so the person can correct the bar before paying the 20–60 seconds for it. */
type Phase = 'intake' | 'preparing' | 'confirming' | 'reviewing' | 'done';

type Session = {
  resumeText: string;
  path: ReviewPath;
  jobDescription: JobDescription | null;
  preparedId: string | null;
  classification: PersonaClassification;
};

export default function ReviewPage() {
  const [phase, setPhase] = useState<Phase>('intake');
  const [session, setSession] = useState<Session | null>(null);
  const [review, setReview] = useState<ReviewResponse | null>(null);
  const [activePersona, setActivePersona] = useState<ReviewPersona | null>(null);
  const [error, setError] = useState<ClientError | null>(null);
  const [retry, setRetry] = useState<(() => Promise<void>) | null>(null);
  const [notAResume, setNotAResume] = useState(false);
  /** Once the person has answered the close-call question, it stops being asked. */
  const [levelConfirmed, setLevelConfirmed] = useState(false);
  /** A review opened from history (/review?saved=<id>), shown as it was. */
  const [saved, setSaved] = useState<SavedReview | null>(null);
  /** The review while it is being written: the honest read and each checked fix so far. */
  const [inProgress, setInProgress] = useState<{ overall: string | null; findings: Finding[]; groups: FindingGroup[] } | null>(null);
  /** Whether everything shown in progress has finished typing, and who is waiting for it. The
   * full review replaces the in-progress view only once typing ends, so it never cuts a sentence
   * off; a safety cap stops a stalled animation from ever holding the result back. */
  const allTypedRef = useRef(true);
  const typingWaiterRef = useRef<(() => void) | null>(null);
  const handleAllTyped = () => {
    allTypedRef.current = true;
    typingWaiterRef.current?.();
    typingWaiterRef.current = null;
  };
  const waitForTyping = () =>
    allTypedRef.current
      ? Promise.resolve()
      : new Promise<void>((resolve) => {
          typingWaiterRef.current = resolve;
          setTimeout(resolve, 4000);
        });
  /** This browser's recent reviews, offered above the intake. */
  const [recent, setRecent] = useState<SavedReview[]>([]);
  useEffect(() => {
    queueMicrotask(() => setRecent(listReviews()));
  }, [phase]);

  // /review?saved=<id> — reopen a past review from this browser's history.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('saved');
    if (!id) return;
    const entry = getReview(id);
    queueMicrotask(() => {
      if (entry) {
        setSaved(entry);
        setPhase('done');
      } else {
        // Removed, or from another browser: say so plainly instead of showing nothing.
        setError({ code: 'UNKNOWN', message: 'That saved review isn’t in this browser any more. You can run a new one below.' });
      }
      window.history.replaceState(null, '', '/review');
    });
  }, []);

  const fail = (err: unknown, retryFn?: () => Promise<void>) => {
    const clientError = asClientError(err);
    setError(clientError);
    setRetry(isRetryable(clientError.code) && retryFn ? () => retryFn : null);
  };

  /** Runs the review half, given an already-prepared session. */
  const executeReview = async (current: Session, persona?: ReviewPersona) => {
    setPhase('reviewing');
    setError(null);
    setInProgress(null);
    allTypedRef.current = true;
    try {
      // Delivered in parts: the honest read and each fix appear as they are written and
      // checked, instead of one wait for the whole review.
      const response = await runReviewStream(
        {
          preparedId: current.preparedId,
          resumeText: current.resumeText,
          personaOverride: persona,
          jobDescription: current.jobDescription,
        },
        {
          onGroups: (groups) => setInProgress({ overall: null, findings: [], groups }),
          onOverall: (text) => {
            allTypedRef.current = false;
            setInProgress((prev) => ({ overall: text, findings: prev?.findings ?? [], groups: prev?.groups ?? [] }));
          },
          onFinding: (finding) => {
            allTypedRef.current = false;
            setInProgress((prev) => ({
              overall: prev?.overall ?? null,
              findings: [...(prev?.findings ?? []), finding],
              groups: prev?.groups ?? [],
            }));
          },
        }
      );
      // Let the last sentences finish typing before the full review takes their place.
      await waitForTyping();
      setInProgress(null);

      if (response.notAResume) {
        setNotAResume(true);
        setPhase('intake');
        return;
      }

      setReview(response);
      setActivePersona(response.result.persona);
      setPhase('done');
      // Counted by kind only — never the resume, the job or the findings.
      track('review_completed', { reviewKind: current.path });
      // Kept in this browser, so a refresh or a later visit does not lose a 40–80 second review.
      saveReview({
        path: current.path,
        jobTitle: current.jobDescription?.title ?? null,
        company: current.jobDescription?.company ?? null,
        response,
      });
    } catch (err) {
      setInProgress(null);
      // Keep whatever review is already on screen — an override that fails should not wipe the
      // one the user was reading.
      setPhase(review ? 'done' : 'intake');
      track('review_failed', { reviewKind: current.path, errorCode: asClientError(err).code });
      fail(err, () => executeReview(current, persona));
    }
  };

  const handleStart = async (intake: IntakeResult) => {
    track('review_started', { reviewKind: intake.path });
    setPhase('preparing');
    setError(null);
    setNotAResume(false);
    setReview(null);
    setSaved(null);
    setLevelConfirmed(false);

    try {
      const prepared = await prepareReview(intake.resumeText);

      if (prepared.notAResume) {
        setNotAResume(true);
        setPhase('intake');
        return;
      }

      const next: Session = {
        resumeText: intake.resumeText,
        path: intake.path,
        jobDescription: intake.jobDescription,
        preparedId: prepared.preparedId,
        classification: prepared.classification,
      };
      setSession(next);
      setActivePersona(prepared.classification.persona);

      // A close call stops here and asks. This is what the prepare/review split was for: the
      // level decides the whole bar, so it is settled before the expensive half runs, not
      // corrected afterwards by running it twice.
      if (needsPersonaConfirmation(prepared.classification)) {
        setPhase('confirming');
        return;
      }
      await executeReview(next);
    } catch (err) {
      setPhase('intake');
      track('review_failed', { reviewKind: intake.path, errorCode: asClientError(err).code });
      fail(err, () => handleStart(intake));
    }
  };

  const handleConfirmLevel = async (persona: ReviewPersona) => {
    if (!session) return;
    setLevelConfirmed(true);
    setActivePersona(persona);
    // No override when they kept the detected level: the review then runs exactly as an
    // unambiguous one would, with the classifier's own confidence.
    await executeReview(session, persona === session.classification.persona ? undefined : persona);
  };

  const handleOverride = async (persona: ReviewPersona) => {
    if (!session) return;
    setActivePersona(persona);
    await executeReview(session, persona);
  };

  const busy = phase === 'preparing' || phase === 'reviewing';

  return (
    // Results get the width for their side rail on large screens; the intake stays at reading width.
    <div className={`mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:py-10 ${phase === 'done' ? 'lg:max-w-5xl' : ''}`}>
      <header className="mb-6">
        <BackLink />
        <h1 className="text-3xl font-bold tracking-tight text-ink sm:text-4xl">Resume review</h1>
        <p className="mt-2 leading-relaxed text-ink-muted">
          A line-by-line read of your resume, judged against the bar for your actual stage — with
          rewrites you can copy. It will never invent a number you did not give it.
        </p>
      </header>

      {notAResume && (
        <div role="alert" className="mb-5 flex items-start gap-2 rounded-sheet border border-state-caution/50 bg-state-caution-tint p-4 text-sm text-state-caution">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            That does not look like a resume, so there is nothing to review. Upload or paste a resume
            and try again.
          </span>
        </div>
      )}

      {error && (
        <div role="alert" className="mb-5 rounded-sheet border border-state-critical/40 bg-state-critical-tint p-4">
          <div className="flex items-start gap-2 text-sm text-state-critical">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="font-medium">{error.message}</span>
          </div>
          {retry && (
            <button
              type="button"
              onClick={() => {
                // `retry` holds the closure itself: setRetry(() => fn) stores fn, because
                // React treats a function argument to a setter as an updater.
                const run = retry;
                setError(null);
                setRetry(null);
                void run();
              }}
              disabled={busy}
              className="mt-3 inline-flex items-center gap-1.5 rounded-control border border-state-critical/40 bg-surface px-3.5 py-1.5 text-sm font-semibold text-state-critical transition-colors hover:bg-state-critical-tint disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Try again
            </button>
          )}
        </div>
      )}

      {phase === 'intake' && recent.length > 0 && (
        <section aria-labelledby="recent-reviews" className="mb-8">
          <h2 id="recent-reviews" className="text-caption font-semibold uppercase tracking-[0.12em] text-ink-muted">
            Your recent reviews
          </h2>
          <ul className="mt-2">
            {recent.slice(0, 4).map((entry) => {
              const counts = reviewCounts(entry);
              const name =
                entry.path === 'against_job'
                  ? [entry.jobTitle, entry.company].filter(Boolean).join(' at ') || 'Against a job'
                  : 'Resume on its own';
              return (
                <li key={entry.id} className="flex flex-wrap items-baseline justify-between gap-x-4 border-t border-border-soft py-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSaved(entry);
                      setPhase('done');
                      window.scrollTo({ top: 0 });
                    }}
                    className="inline-flex min-h-6 items-center text-left font-semibold text-ink underline-offset-2 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi"
                  >
                    {name}
                  </button>
                  <span className="text-small tabular-nums text-ink-muted">
                    {relativeDay(entry.savedAt)} ·{' '}
                    {counts.requirements
                      ? `${counts.requirements.shown} of ${counts.requirements.total} requirements shown`
                      : counts.fixFirst > 0
                        ? `${counts.fixFirst} to fix first`
                        : 'nothing urgent'}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {phase === 'intake' && <ReviewIntake onStart={handleStart} busy={busy} />}

      {/* Once the first part has arrived, the review itself takes the place of the wait. */}
      {phase === 'reviewing' && inProgress && (inProgress.overall || inProgress.findings.length > 0) && (
        <ReviewInProgress
          overall={inProgress.overall}
          findings={inProgress.findings}
          groups={inProgress.groups}
          onAllTyped={handleAllTyped}
        />
      )}

      {busy && !(phase === 'reviewing' && inProgress && (inProgress.overall || inProgress.findings.length > 0)) && (
        <div className="rounded-sheet border border-border-soft bg-surface p-6 text-center">
          <HachiMark size={36} state="thinking" className="mx-auto text-ink" />
          <p className="mt-3 font-semibold text-ink">
            {phase === 'preparing' ? 'Reading your resume…' : 'Reviewing…'}
          </p>
          <p className="mt-1 text-sm text-ink-muted">
            {phase === 'preparing'
              ? 'Step 1 of 2 — working out the structure and your experience level.'
              : session?.path === 'against_job'
                ? 'Step 2 of 2 — Hachi reads the job closely first, so its first read usually appears after 20–30 seconds, and fixes follow as they are checked. The full review against the job takes 30–45.'
                : 'Step 2 of 2 — Hachi’s first read usually appears within 10 seconds, and fixes follow as they are checked. The full review takes 10–20.'}
          </p>
        </div>
      )}

      {saved && phase === 'done' && (
        <div className="space-y-5">
          {/* Shown as it was. Changing the level would need the resume itself, which history
              deliberately does not keep — so that is a new review, offered at the bottom. */}
          <p className="rounded-control border border-border-soft bg-surface px-4 py-3 text-small text-ink-muted">
            Saved review from <span className="font-semibold text-ink">{relativeDay(saved.savedAt)}</span>, at{' '}
            {saved.response.result.persona.replace('_', ' ')} level
            {saved.path === 'against_job' && (saved.jobTitle || saved.company)
              ? `, against ${[saved.jobTitle, saved.company].filter(Boolean).join(' at ')}`
              : ''}
            . To review at a different level, run it again.
          </p>
          <ReviewResults
            result={saved.response.result}
            groupIndex={saved.response.groups}
            onVote={(findingId, verdict) => {
              const finding = saved.response.result.findings.find((entry) => entry.id === findingId);
              if (!finding) return;
              sendFindingFeedback({
                findingId,
                verdict,
                dimension: finding.dimension,
                severity: finding.severity,
                persona: saved.response.result.persona,
                path: saved.response.result.path,
              });
            }}
          />
        </div>
      )}

      {session && activePersona && (phase === 'done' || phase === 'reviewing' || phase === 'confirming') && (
        <div className={`space-y-5 ${phase === 'reviewing' ? 'mt-5' : ''}`}>
          <PersonaBanner
            // Remounted when the question is answered, so the options panel it opened to ask
            // closes again instead of lingering beside the running review.
            key={levelConfirmed ? 'confirmed' : 'unconfirmed'}
            classification={session.classification}
            activePersona={activePersona}
            needsConfirmation={needsPersonaConfirmation(session.classification) && !levelConfirmed}
            busy={busy}
            onOverride={handleOverride}
            confirming={phase === 'confirming'}
            onConfirm={handleConfirmLevel}
          />

          {phase === 'done' && review && (
            <ReviewResults
              result={review.result}
              groupIndex={review.groups}
              onVote={(findingId, verdict) => {
                const finding = review.result.findings.find((entry) => entry.id === findingId);
                if (!finding) return;
                sendFindingFeedback({
                  findingId,
                  verdict,
                  dimension: finding.dimension,
                  severity: finding.severity,
                  persona: review.result.persona,
                  path: review.result.path,
                });
              }}
            />
          )}
        </div>
      )}

      {(phase === 'done' || phase === 'confirming') && (
        <div className="mt-8 border-t border-border-soft pt-5 text-center">
          <button
            type="button"
            onClick={() => {
              setPhase('intake');
              setSession(null);
              setReview(null);
              setSaved(null);
              setActivePersona(null);
              setError(null);
            }}
            className="inline-flex min-h-10 items-center text-sm font-semibold text-hachi underline-offset-2 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi"
          >
            Review a different resume
          </button>
        </div>
      )}
    </div>
  );
}
