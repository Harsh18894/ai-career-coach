'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, ClipboardPaste, FileUp, FlaskConical, Link2, Loader2, Target } from 'lucide-react';
import { SAMPLE_PROFILES, type SampleProfile } from '@/lib/samples';
import { asClientError, offersPasteFallback, type ClientError } from '@/lib/errors';
import { startNewSession } from '@/lib/session';
import { readStashedResumeText } from '@/lib/resume-stash';
import { extractResumeTextFromPdf, fetchJobFromUrl } from '@/lib/resume-review/client';
import type { JobDescription, ReviewPath } from '@/lib/resume-review/schemas';
import { LIMITS } from '@/lib/limits';

/* =====================================================================================
 * Intake for the review surface: choose a path, supply a resume, and on the against-job path
 * supply the job.
 *
 * Resume intake reuses the existing parser (/api/parse-resume in its text-only mode) rather
 * than adding a second one; sample profiles come from the same fixtures the coaching flow uses.
 * ===================================================================================== */

const MIN_TEXT_CHARS = 150;

export type IntakeResult = {
  resumeText: string;
  path: ReviewPath;
  jobDescription: JobDescription | null;
};

export function ReviewIntake({ onStart, busy }: { onStart: (result: IntakeResult) => void; busy: boolean }) {
  const [path, setPath] = useState<ReviewPath>('independent');
  // /review?mode=job — the homepage's "check your resume against the job" — opens on the job
  // comparison. Read after mount (the page is prerendered), so the first paint is the default.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('mode') === 'job') queueMicrotask(() => setPath('against_job'));
  }, []);
  // Picked up from the coaching intake if the user already supplied a resume there. Read in a
  // lazy initialiser rather than an effect: this component only ever mounts client-side, so
  // there is no server render for a sessionStorage read to disagree with.
  const [resumeText, setResumeText] = useState(() => readStashedResumeText() ?? '');
  const [resumeSource, setResumeSource] = useState<'none' | 'pdf' | 'paste' | 'sample' | 'carried'>(() =>
    readStashedResumeText() ? 'carried' : 'none'
  );
  const [showPaste, setShowPaste] = useState(false);


  const [showSamples, setShowSamples] = useState(false);
  const [error, setError] = useState<ClientError | null>(null);
  const [uploading, setUploading] = useState(false);

  // Paste first: it always works, while many large job sites refuse server-side reads, so a
  // link is the option most likely to fail. Link stays one click away for boards that allow it.
  const [jobMode, setJobMode] = useState<'url' | 'paste'>('paste');
  const [jobUrl, setJobUrl] = useState('');
  const [jobText, setJobText] = useState('');
  const [jobFetching, setJobFetching] = useState(false);
  const [fetchedJob, setFetchedJob] = useState<JobDescription | null>(null);
  const [jobError, setJobError] = useState<ClientError | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const jobTextRef = useRef<HTMLTextAreaElement>(null);

  /* Deep link from the "Try Hachi" chooser: /review?sample=<id> arrives with a sample already
   * chosen. Read once and stripped from the URL, so a refresh does not silently re-apply it
   * over a resume the user has since pasted. */
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('sample');
    const sample = SAMPLE_PROFILES.find((s) => s.id === id);
    if (!sample) return;
    window.history.replaceState({}, '', '/review');
    // Deferred so no state update happens synchronously inside the effect body. Every setter
    // used here is stable, so this mount-only effect genuinely has no dependencies.
    queueMicrotask(() => {
      startNewSession({ isSample: true, sampleId: sample.id });
      setResumeText(sample.resumeText);
      setResumeSource('sample');
      setShowSamples(false);
      setShowPaste(false);
      setError(null);
    });
  }, []);

  /* ---- resume ------------------------------------------------------------------------- */

  const handleFile = async (file: File) => {
    setError(null);
    setUploading(true);
    try {
      const text = await extractResumeTextFromPdf(file);
      setResumeText(text);
      setResumeSource('pdf');
    } catch (err) {
      const clientError = asClientError(err);
      setError(clientError);
      // An unreadable PDF has exactly one useful next step, so open it rather than describing it.
      if (offersPasteFallback(clientError.code)) setShowPaste(true);
    } finally {
      setUploading(false);
    }
  };

  const applySample = (sample: SampleProfile) => {
    // Re-mint the session so the whole review is tagged isSample from its first request.
    startNewSession({ isSample: true, sampleId: sample.id });
    setResumeText(sample.resumeText);
    setResumeSource('sample');
    setShowSamples(false);
    setShowPaste(false);
    setError(null);
  };


  /* ---- job ---------------------------------------------------------------------------- */

  const handleFetchJob = async () => {
    if (!jobUrl.trim()) return;
    setJobFetching(true);
    setJobError(null);
    try {
      const job = await fetchJobFromUrl(jobUrl.trim());
      setFetchedJob(job);
    } catch (err) {
      setJobError(asClientError(err));
      // Fetching a job URL fails often and by design — drop straight into the paste field with
      // focus, rather than leaving the user to work out the next move.
      setJobMode('paste');
      requestAnimationFrame(() => jobTextRef.current?.focus());
    } finally {
      setJobFetching(false);
    }
  };

  const effectiveJob: JobDescription | null =
    path === 'independent'
      ? null
      : fetchedJob ??
        (jobText.trim().length >= MIN_TEXT_CHARS
          ? {
              title: null,
              company: null,
              location: null,
              descriptionText: jobText.trim(),
              sourceUrl: null,
              retrievalMethod: 'paste' as const,
            }
          : null);

  const resumeReady = resumeText.trim().length >= MIN_TEXT_CHARS;
  const jobReady = path === 'independent' || effectiveJob !== null;
  const canStart = resumeReady && jobReady && !busy && !uploading;

  return (
    <div className="space-y-5">
      {/* Path chooser */}
      <section className="rounded-sheet border border-border-soft bg-surface p-4 sm:p-5">
        <h2 className="text-sm font-semibold text-ink">What kind of review?</h2>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setPath('independent')}
            aria-pressed={path === 'independent'}
            className={`rounded-control border p-3.5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi ${
              path === 'independent' ? 'border-hachi/30 bg-hachi/8' : 'border-border-soft hover:border-hachi/30'
            }`}
          >
            {/* Named for what it is, not for the action — "Review my resume" used to label both
                this option and the button below, which read as two of the same control. */}
            <span className="block font-semibold text-ink">On its own</span>
            <span className="mt-0.5 block text-xs leading-relaxed text-ink-muted">
              Is this resume doing its job for someone at your stage?
            </span>
          </button>
          <button
            type="button"
            onClick={() => setPath('against_job')}
            aria-pressed={path === 'against_job'}
            className={`rounded-control border p-3.5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi ${
              path === 'against_job' ? 'border-hachi/30 bg-hachi/8' : 'border-border-soft hover:border-hachi/30'
            }`}
          >
            <span className="flex items-center gap-1.5 font-semibold text-ink">
              <Target className="h-4 w-4" />
              Against a specific job
            </span>
            <span className="mt-0.5 block text-xs leading-relaxed text-ink-muted">
              Read through a recruiter&apos;s eyes against one specific role.
            </span>
          </button>
        </div>
      </section>

      {/* Resume */}
      <section className="rounded-sheet border border-border-soft bg-surface p-4 sm:p-5">
        <h2 className="text-sm font-semibold text-ink">Your resume</h2>

        {resumeReady ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-sheet border border-state-good/40 bg-state-good-tint p-3">
            <p className="text-sm text-state-good">
              {resumeSource === 'sample'
                ? 'Sample profile loaded'
                : resumeSource === 'carried'
                  ? 'Using the resume you already supplied'
                  : 'Resume loaded'}{' '}
              — {resumeText.length.toLocaleString()} characters
            </p>
            <button
              type="button"
              onClick={() => {
                setResumeText('');
                setResumeSource('none');
              }}
              className="text-xs font-semibold text-state-good underline underline-offset-2 hover:text-state-good"
            >
              Use a different one
            </button>
          </div>
        ) : (
          <>
            <div className="mt-3 flex flex-wrap gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf"
                className="hidden"
                aria-label="Upload resume PDF"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void handleFile(file);
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                className="inline-flex min-h-10 items-center gap-2 rounded-control border border-border-control bg-surface px-4 py-2 text-sm font-semibold text-ink transition-colors hover:bg-paper disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi"
              >
                {uploading ? <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : <FileUp aria-hidden="true" className="h-4 w-4" />}
                {uploading ? 'Reading PDF…' : 'Upload PDF'}
              </button>
              <button
                type="button"
                onClick={() => setShowPaste((prev) => !prev)}
                className="inline-flex items-center gap-2 rounded-control border border-border-soft bg-surface px-4 py-2 text-sm font-semibold text-ink transition-colors hover:border-hachi/30 hover:text-hachi focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi"
              >
                <ClipboardPaste className="h-4 w-4" />
                Paste text
              </button>
              <button
                type="button"
                onClick={() => setShowSamples((prev) => !prev)}
                className="inline-flex items-center gap-2 rounded-control border border-border-soft bg-surface px-4 py-2 text-sm font-semibold text-ink transition-colors hover:border-hachi/30 hover:text-hachi focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi"
              >
                <FlaskConical className="h-4 w-4" />
                Use a sample
              </button>
            </div>

            {showSamples && (
              <div className="mt-3 grid gap-2">
                {SAMPLE_PROFILES.map((sample) => (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => applySample(sample)}
                    className="rounded-control border border-border-soft bg-surface p-3 text-left transition-colors hover:border-hachi/30 hover:bg-hachi/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi"
                  >
                    <span className="block text-sm font-semibold text-ink">{sample.label}</span>
                    <span className="mt-0.5 block text-xs text-ink-muted">{sample.blurb}</span>
                  </button>
                ))}
                <p className="text-center text-xs text-ink-muted">
                  These profiles are invented for the demo — they are not real people.
                </p>
              </div>
            )}

            {showPaste && (
              <div className="mt-3">
                <textarea
                  value={resumeText}
                  onChange={(event) => {
                    setResumeText(event.target.value);
                    setResumeSource('paste');
                  }}
                  maxLength={LIMITS.maxResumeChars}
                  rows={8}
                  placeholder="Paste your resume text here…"
                  className="w-full rounded-control border border-border-control p-3 text-sm outline-none transition focus:border-transparent focus:ring-2 focus:ring-hachi"
                />
                <p className="mt-1 text-xs text-ink-muted">
                  {resumeText.length} characters — at least {MIN_TEXT_CHARS} needed.
                </p>
              </div>
            )}
          </>
        )}

        {error && (
          <div role="alert" className="mt-3 flex items-start gap-2 rounded-sheet border border-state-critical/40 bg-state-critical-tint p-3 text-sm text-state-critical">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error.message}</span>
          </div>
        )}
      </section>

      {/* Job, against-job path only */}
      {path === 'against_job' && (
        <section className="rounded-sheet border border-border-soft bg-surface p-4 sm:p-5">
          <h2 className="text-sm font-semibold text-ink">The job</h2>

          {fetchedJob ? (
            <div className="mt-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-sheet border border-state-good/40 bg-state-good-tint p-3">
                <div>
                  <p className="text-sm font-semibold text-state-good">{fetchedJob.title ?? 'Job description loaded'}</p>
                  <p className="text-xs text-state-good">
                    {[fetchedJob.company, fetchedJob.location].filter(Boolean).join(' · ') || 'Details not stated'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setFetchedJob(null)}
                  className="text-xs font-semibold text-state-good underline underline-offset-2 hover:text-state-good"
                >
                  Use a different job
                </button>
              </div>
              {/* Shown before the review runs, so the user can see exactly what the model gets
                  rather than trusting an opaque scrape. */}
              <details className="mt-2">
                <summary className="cursor-pointer text-xs font-semibold text-ink-muted hover:text-ink">
                  Check what we read from that link ({fetchedJob.descriptionText.length.toLocaleString()} characters)
                </summary>
                <pre className="mt-2 max-h-60 overflow-auto rounded-sheet border border-border-soft bg-paper p-3 text-xs whitespace-pre-wrap text-ink">
                  {fetchedJob.descriptionText}
                </pre>
              </details>
            </div>
          ) : (
            <>
              <div className="mt-3 flex gap-2" role="group" aria-label="How to add the job">
                <button
                  type="button"
                  onClick={() => setJobMode('paste')}
                  aria-pressed={jobMode === 'paste'}
                  className={`rounded-control px-3 py-1.5 text-sm font-semibold transition-colors ${
                    jobMode === 'paste' ? 'bg-hachi/8 text-hachi' : 'text-ink-muted hover:bg-paper'
                  }`}
                >
                  <ClipboardPaste className="mr-1 inline h-3.5 w-3.5" />
                  Paste
                </button>
                <button
                  type="button"
                  onClick={() => setJobMode('url')}
                  aria-pressed={jobMode === 'url'}
                  className={`rounded-control px-3 py-1.5 text-sm font-semibold transition-colors ${
                    jobMode === 'url' ? 'bg-hachi/8 text-hachi' : 'text-ink-muted hover:bg-paper'
                  }`}
                >
                  <Link2 className="mr-1 inline h-3.5 w-3.5" />
                  Link
                </button>
              </div>

              {jobMode === 'url' ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  <input
                    type="url"
                    value={jobUrl}
                    onChange={(event) => setJobUrl(event.target.value)}
                    placeholder="https://boards.greenhouse.io/…"
                    className="min-w-0 flex-1 rounded-control border border-border-control px-3 py-2 text-sm outline-none focus:border-transparent focus:ring-2 focus:ring-hachi"
                  />
                  <button
                    type="button"
                    onClick={handleFetchJob}
                    disabled={!jobUrl.trim() || jobFetching}
                    className="inline-flex items-center gap-2 rounded-control border border-border-soft bg-surface px-4 py-2 text-sm font-semibold text-ink transition-colors hover:border-hachi/30 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi"
                  >
                    {jobFetching && <Loader2 className="h-4 w-4 animate-spin" />}
                    {jobFetching ? 'Reading…' : 'Read link'}
                  </button>
                </div>
              ) : (
                <textarea
                  ref={jobTextRef}
                  value={jobText}
                  onChange={(event) => setJobText(event.target.value)}
                  maxLength={LIMITS.maxJobDescriptionChars}
                  rows={8}
                  placeholder="Paste the job description here…"
                  className="mt-3 w-full rounded-control border border-border-control p-3 text-sm outline-none transition focus:border-transparent focus:ring-2 focus:ring-hachi"
                />
              )}

              {jobError && (
                <div role="alert" className="mt-3 flex items-start gap-2 rounded-sheet border border-state-caution/50 bg-state-caution-tint p-3 text-sm text-state-caution">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{jobError.message}</span>
                </div>
              )}

              <p className="mt-2 text-xs text-ink-muted">
                Pasting always works. Many job sites block automated reading, so a link may not.
              </p>
            </>
          )}
        </section>
      )}

      {/* Disabled reads as "waiting for something", in neutral, with the reason right under it
          and tied to it — not as a faded orange button that looks broken. */}
      <button
        type="button"
        onClick={() => onStart({ resumeText: resumeText.trim(), path, jobDescription: effectiveJob })}
        disabled={!canStart}
        aria-describedby={!canStart && !busy ? 'review-start-hint' : undefined}
        className="w-full min-h-12 rounded-control bg-hachi px-6 py-3 font-semibold text-white transition-colors hover:bg-[color-mix(in_srgb,var(--hachi)_88%,black)] disabled:pointer-events-none disabled:border disabled:border-border-control disabled:bg-paper disabled:text-ink-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi focus-visible:ring-offset-2"
      >
        {busy ? 'Working…' : path === 'against_job' ? 'Compare with this job' : 'Review my resume'}
      </button>
      {!resumeReady && (
        <p id="review-start-hint" className="text-center text-xs text-ink-muted">Add a resume above to continue.</p>
      )}
      {resumeReady && !jobReady && (
        <p id="review-start-hint" className="text-center text-xs text-ink-muted">
          Add the job description above — a link or pasted text.
        </p>
      )}
    </div>
  );
}
