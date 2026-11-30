'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';
import ResumeUpload from '@/components/ResumeUpload';
import ChatWindow from '@/components/ChatWindow';
import AnalyzingProgress, { INTAKE_READING, INTAKE_OPENER } from '@/components/AnalyzingProgress';
import { buttonClasses } from '@/components/ui/Button';
import { Profile, AdaptiveQuestion } from '@/lib/ai/schemas';
import type { ConversationState } from '@/lib/state/conversation';
import { asClientError, type ClientError } from '@/lib/errors';
import { isSampleSession, startNewSession } from '@/lib/session';
import { findSampleProfile, type SampleProfile } from '@/lib/samples';
import { runIntake, beginSampleSession, type IntakeSource, type IntakeStage } from '@/lib/intake';
import { takePendingIntake } from '@/lib/pending-intake';
import type { FunnelPath } from '@/lib/analytics-events';
import { startSpan } from '@/lib/journey';
import { readSession, sessionStatus } from '@/lib/session-store';
import { START_EVENT, type StartDetail } from '@/components/StartHachi';

/**
 * A real session starting on top of a sample run has to shed the sample tag, or every request
 * for the rest of the visit is filtered out of usage metrics as demo traffic.
 *
 * Deliberately conditional: re-minting on every start would hand out a fresh per-session
 * ceiling each time, and those ceilings are what stop a runaway client (see lib/limits.ts).
 */
function shedSampleTag(): void {
  if (isSampleSession()) startNewSession();
}

/* =====================================================================================
 * The coaching session — behind two addresses.
 *
 *   /explore  the conversation: intake, questions, the three paths
 *   /plan     the plan for the path chosen
 *
 * Both render this component, and both faces live in the one ChatWindow underneath, so moving
 * between them never remounts the conversation or drops a request in flight. The address is
 * kept truthful with history.pushState (which the App Router integrates with), so Back from the
 * plan returns to the conversation and a reload lands on the same face.
 *
 * This used to be the home page itself — the landing page swapped out for the product in
 * place. That served a first visit well and a return visit badly: someone coming back to their
 * plan had to get past a marketing page to reach it. The landing page is now only a landing
 * page, and a returning person's home is /you.
 *
 * Arriving here:
 *   ?start=<sampleId> | own | questions   the "Try Hachi" chooser, from any other page
 *   a saved session                       picks it up, on the face the address asks for
 *   nothing saved                         the intake screen (or, at /plan, "no plan yet")
 * ===================================================================================== */
export function SessionExperience({ entry }: { entry: 'explore' | 'plan' }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [opener, setOpener] = useState<AdaptiveQuestion | null>(null);
  /** The saved session this visit resumed, handed to ChatWindow as-is. */
  const [restored, setRestored] = useState<ConversationState | null>(null);
  const [noResumeMode, setNoResumeMode] = useState(false);
  const [isInitializing, setIsInitializing] = useState(true);
  const [isIntakeLoading, setIsIntakeLoading] = useState(false);
  /** Which of the intake's two real requests is running — drives the waiting screen. */
  const [intakeStage, setIntakeStage] = useState<IntakeStage>('reading');
  const [intakeError, setIntakeError] = useState<ClientError | null>(null);
  /** Latest runIntakeFlow, for the mount-only deep-link effect and the chooser's event to call. */
  const submitRef = useRef<((source: IntakeSource, path: FunnelPath) => Promise<void>) | null>(null);
  /** Latest handleStartWithoutResume, for the same reason submitRef exists. */
  const guidedRef = useRef<(() => void) | null>(null);
  /** Identifies the newest run, so a superseded one cannot write stale state on the way out. */
  const intakeRunIdRef = useRef(0);

  useEffect(() => {
    // Deep link from the "Try Hachi" chooser on another page: ?start=<sampleId> begins that
    // sample straight away, ?start=own carries a resume the chooser already collected,
    // ?start=questions opens the guided intake. Read once and stripped from the URL, so a
    // refresh does not silently start a second session and charge the quota again.
    const params = new URLSearchParams(window.location.search);
    const start = params.get('start');
    if (start) window.history.replaceState(null, '', '/explore');

    if (start === 'questions') {
      queueMicrotask(() => {
        setIsInitializing(false);
        guidedRef.current?.();
      });
      return;
    }
    if (start === 'own') {
      // Taken outside the microtask, and take-once, so StrictMode's second invocation of this
      // effect finds nothing and cannot upload the same resume twice. An empty holder means a
      // hard reload lost the file — the intake screen is the right place to land then.
      const pending = takePendingIntake();
      queueMicrotask(() => {
        setIsInitializing(false);
        if (pending) void submitRef.current?.(pending, 'own_resume');
      });
      return;
    }
    const sample = findSampleProfile(start);
    if (sample) {
      const source = beginSampleSession(sample);
      // Deferred to a microtask so no state update happens synchronously inside the effect
      // body, and so this does not pull runIntakeFlow into the dependency array of a mount-only
      // effect (which would re-run it on every render of a changed closure).
      queueMicrotask(() => {
        setIsInitializing(false);
        void submitRef.current?.(source, 'sample');
      });
      return;
    }

    const saved = readSession();
    // /plan without a plan to show: the conversation is where the person actually is — and
    // where an interrupted plan offers to finish building.
    if (entry === 'plan' && saved && sessionStatus(saved) !== 'plan') {
      window.history.replaceState(null, '', '/explore');
    }
    queueMicrotask(() => {
      if (saved) setRestored(saved);
      setIsInitializing(false);
    });
  }, [entry]);

  /**
   * The guided path: no resume at all, profile built by answering questions in the conversation.
   * Reached from the chooser's "answer a few questions" link and from the intake screen's own.
   */
  const handleStartWithoutResume = () => {
    setIntakeError(null);
    shedSampleTag();
    setRestored(null);
    // The no-resume flow reaches paths through the guided intake instead of an upload, but it
    // is the same span: "from committing to this, how long until I see recommendations".
    startSpan('intake_to_first_paths');
    setNoResumeMode(true);
  };

  /**
   * The one place a resume becomes a conversation, whichever door it came through: the chooser's
   * file picker, the intake screen's dropzone, a pasted block of text, or a sample profile.
   * lib/intake.ts owns the requests; this owns the screen.
   */
  const runIntakeFlow = async (source: IntakeSource, path: FunnelPath) => {
    const runId = ++intakeRunIdRef.current;

    // Keyed on the funnel path, not the source kind: pasting your own resume after trying a
    // sample is just as much a real session as uploading one, and keying on `kind === 'file'`
    // left that case tagged as demo traffic for the rest of the visit.
    if (path === 'own_resume') shedSampleTag();

    setRestored(null);
    setIsIntakeLoading(true);
    setIntakeError(null);

    try {
      const result = await runIntake(source, {
        path,
        // Ignored once a newer run has superseded this one, like every other write below.
        onStage: (stage) => {
          if (runId === intakeRunIdRef.current) setIntakeStage(stage);
        },
      });
      if (runId !== intakeRunIdRef.current) return;

      if (result.status === 'insufficient') {
        handleStartWithoutResume();
        return;
      }

      setProfile(result.profile);
      setOpener(result.opener);
    } catch (err) {
      if (runId !== intakeRunIdRef.current) return;
      const clientError = asClientError(err);
      console.error(`[${clientError.code}]`, err);
      setIntakeError(clientError);
    } finally {
      if (runId === intakeRunIdRef.current) setIsIntakeLoading(false);
    }
  };

  const handleFileSubmit = (file: File) => {
    void runIntakeFlow({ kind: 'file', file }, 'own_resume');
  };

  /** The visitor's own resume, pasted as text rather than uploaded. */
  const handleManualTextSubmit = (text: string) => {
    void runIntakeFlow({ kind: 'text', text }, 'own_resume');
  };

  /**
   * A fictional sample. Distinct from the paste path despite both sending text: the session has
   * to be tagged as a demo run, and the funnel has to be able to tell the two apart — that is
   * the entire point of segmenting by intake path.
   */
  const handleSampleSubmit = (sample: SampleProfile) => {
    void runIntakeFlow(beginSampleSession(sample), 'sample');
  };

  // Assigned in an effect, not during render — a ref written during render is a lint error and
  // a correctness hazard under concurrent rendering.
  useEffect(() => {
    submitRef.current = runIntakeFlow;
    guidedRef.current = handleStartWithoutResume;
  });

  /* The chooser cannot navigate to start a session when the visitor is already here — the URL
   * would change without remounting anything. It dispatches instead, and this is the ear. */
  useEffect(() => {
    const onStart = (event: Event) => {
      const detail = (event as CustomEvent<StartDetail>).detail;

      if (detail?.mode === 'questions') {
        guidedRef.current?.();
        return;
      }

      const sample = findSampleProfile(detail?.sampleId);
      if (!sample) {
        // "Upload my resume": the chooser parked the file (or this browser's resume) for us. An
        // empty holder means it was lost, and the intake screen is the right place for that.
        const pending = takePendingIntake();
        if (pending) void submitRef.current?.(pending, 'own_resume');
        else {
          setRestored(null);
          setProfile(null);
          setOpener(null);
          setNoResumeMode(false);
        }
        return;
      }

      void submitRef.current?.(beginSampleSession(sample), 'sample');
    };

    window.addEventListener(START_EVENT, onStart);
    return () => window.removeEventListener(START_EVENT, onStart);
  }, []);

  /** After Start over: back to the beginning, at the address for the beginning. */
  const handleReset = () => {
    setProfile(null);
    setOpener(null);
    setRestored(null);
    setNoResumeMode(false);
    if (window.location.pathname !== '/explore') window.history.replaceState(null, '', '/explore');
  };

  const newSession = Boolean(profile && opener) || noResumeMode;
  const inSession = newSession || restored !== null;

  /* Bounded height so the conversation's pinned composer has something to sit against. */
  return (
    <div className="flex min-h-[calc(100dvh-3.5rem)] flex-col sm:min-h-[calc(100dvh-4rem)]">
      {isInitializing ? (
        <div className="flex w-full flex-1 flex-col items-center justify-center gap-4 px-4 py-8 sm:py-12" role="status">
          <Loader2 aria-hidden="true" className="h-8 w-8 animate-spin text-hachi motion-reduce:animate-none" />
          <p className="text-sm font-medium text-ink-muted">Loading your session…</p>
        </div>
      ) : isIntakeLoading ? (
        <div className="flex w-full flex-1 flex-col items-center justify-center px-4 py-8 sm:py-12">
          <AnalyzingProgress
            stage={intakeStage === 'reading' ? INTAKE_READING : INTAKE_OPENER}
            stepLabel={intakeStage === 'reading' ? 'Step 1 of 2' : 'Step 2 of 2'}
          />
        </div>
      ) : inSession ? (
        <ChatWindow
          // Distinct keys, so switching from a resumed session to a new one remounts rather than
          // carrying state across. (A second intake unmounts this while it loads anyway.)
          key={newSession ? 'new' : 'restored'}
          initialProfile={newSession ? profile : null}
          initialOpener={newSession ? opener : null}
          // `null`: a new session must not be overwritten by an older one still in storage.
          initialState={newSession ? null : restored}
          startInConversation={entry === 'explore' || sessionStatus(restored) !== 'plan'}
          syncUrl
          onReset={handleReset}
        />
      ) : entry === 'plan' ? (
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 px-5 py-12">
          <h1 className="text-title-2 font-semibold tracking-[-0.02em] text-ink">You don’t have a plan yet.</h1>
          <p className="text-body text-ink-muted">
            A plan comes from a short conversation: Hachi asks where you want to go, suggests three
            directions, and builds a week-by-week plan for the one you pick.
          </p>
          <Link href="/explore" className={buttonClasses('primary', 'md', 'self-start')}>
            Find your direction
          </Link>
        </div>
      ) : (
        <div className="flex w-full flex-1 flex-col items-center justify-center px-4 py-8 sm:py-12">
          <ResumeUpload
            onFileSubmit={handleFileSubmit}
            onManualTextSubmit={handleManualTextSubmit}
            onSampleSubmit={handleSampleSubmit}
            onStartWithoutResume={handleStartWithoutResume}
            error={intakeError}
          />
        </div>
      )}
    </div>
  );
}
