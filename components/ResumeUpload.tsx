'use client';

import React, { useState, useRef } from 'react';
import Link from 'next/link';
import {
  Upload,
  AlertCircle,
  Link2,
  ChevronDown,
  FlaskConical,
  ClipboardPaste,
  MessagesSquare,
  FileSearch,
  ArrowUpRight,
  type LucideIcon,
} from 'lucide-react';
import { offersPasteFallback, type ClientError } from '@/lib/errors';
import { SAMPLE_PROFILES, type SampleProfile } from '@/lib/samples';
import { LIMITS, formatBytes } from '@/lib/limits';
import { validateResumeFile } from '@/lib/intake';
import { Button } from '@/components/ui/Button';

/**
 * The intake screen: a dropzone, a paste box, and the two ways out of both.
 *
 * Purely presentational as far as the network is concerned. The parse-resume/generate-opener
 * sequence used to live here and again in HomeExperience; it now lives once in lib/intake.ts,
 * called by whichever surface is showing. That also means the analysis spinner is the page's,
 * not this component's — so an upload started from the header chooser and one started from this
 * dropzone look identical.
 */
interface ResumeUploadProps {
  onFileSubmit: (file: File) => void;
  onManualTextSubmit: (text: string) => void;
  onSampleSubmit: (sample: SampleProfile) => void;
  onStartWithoutResume: () => void;
  /** Raised by the hoisted intake runner. Rendered here so there is one error surface. */
  error?: ClientError | null;
}

function TileIcon({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span
      aria-hidden="true"
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-hachi/8 text-hachi transition-colors group-hover:bg-hachi group-hover:text-white"
    >
      <Icon className="h-[18px] w-[18px]" />
    </span>
  );
}

function TileText({ title, hint }: { title: string; hint: string }) {
  return (
    <span className="min-w-0">
      <span className="block text-small font-semibold text-ink">{title}</span>
      <span className="mt-0.5 block text-caption text-ink-muted">{hint}</span>
    </span>
  );
}

export default function ResumeUpload({
  onFileSubmit,
  onManualTextSubmit,
  onSampleSubmit,
  onStartWithoutResume,
  error: intakeError = null,
}: ResumeUploadProps) {
  const [dragActive, setDragActive] = useState(false);
  const [localError, setLocalError] = useState<ClientError | null>(null);
  const [showTextFallback, setShowTextFallback] = useState(false);
  const [manualText, setManualText] = useState('');
  const [showLinkedinHelp, setShowLinkedinHelp] = useState(false);
  const [showSamplePicker, setShowSamplePicker] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    const file = e.dataTransfer.files?.[0];
    if (file) submitFile(file);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Cleared before anything else, so choosing the same filename again after a failure still
    // fires a change event. Without this, the second attempt at a file that failed to parse
    // silently did nothing.
    e.target.value = '';
    if (file) submitFile(file);
  };

  /**
   * Checked here rather than left to the runner, so a wrong file type answers instantly instead
   * of flashing the analysis screen on its way to the same message.
   */
  const submitFile = (file: File) => {
    const invalid = validateResumeFile(file);
    if (invalid) {
      setLocalError(invalid);
      setShowTextFallback(true);
      return;
    }
    setLocalError(null);
    setShowTextFallback(false);
    onFileSubmit(file);
  };

  const onButtonClick = () => {
    fileInputRef.current?.click();
  };

  /**
   * Hands a chosen sample up rather than starting it here.
   *
   * This used to mint the session, stash the text and call `onManualTextSubmit` itself — which
   * made a demo run indistinguishable from a real pasted resume by the time it reached the
   * funnel, and put session-minting in a component that otherwise touches nothing global.
   * `beginSampleSession` in lib/intake.ts is now the single owner of that ordering.
   */
  const handleUseSample = (sample: SampleProfile) => {
    setLocalError(null);
    setShowSamplePicker(false);
    onSampleSubmit(sample);
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualText.trim() || manualText.trim().length < 150) {
      setLocalError({ code: 'RESUME_PARSE_FAILED', message: 'That is too short to work with — paste at least 150 characters of your resume or career history.' });
      return;
    }
    setLocalError(null);
    onManualTextSubmit(manualText);
  };

  // Derived, not stored: this component stays mounted across a failed run, so a lazy useState
  // initialiser would go stale, and an effect that copied the prop into state would trip the
  // set-state-in-effect rule.
  const shownError = localError ?? intakeError;
  const pasteVisible =
    showTextFallback || (intakeError ? offersPasteFallback(intakeError.code) : false);

  // One treatment for every secondary way in: plain, underlined, a full-size target.
  const altClass =
    'inline-flex min-h-10 items-center gap-1.5 rounded-control text-left text-small font-semibold text-ink underline decoration-border-control underline-offset-4 transition-colors hover:decoration-hachi focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi';

  // The four other ways in, as equal-weight tiles: icon, a short title, one line of what it means.
  const tileClass =
    'group flex h-full w-full items-start gap-3 rounded-sheet border border-border-soft bg-surface p-4 text-left transition-colors hover:border-border-control hover:bg-hachi/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi';

  return (
    <div className="mx-auto w-full max-w-2xl">
      {/* Says what happens, in the same words as the chooser the header opens — this is the
          same decision, reached by address instead of by button. It used to be a second hero:
          "unlock your personalized career paths", in a gradient. */}
      <h1 className="text-title-1 font-semibold tracking-[-0.025em] text-ink">Start with your resume</h1>
      <p className="mt-2 max-w-xl text-lead leading-relaxed text-ink-muted">
        Hachi reads it, asks a few questions about where you want to go, then shows you three
        directions and a week-by-week plan for the one you pick.
      </p>

      <div
        className={`mt-8 flex flex-col gap-4 rounded-sheet border border-dashed p-6 transition-colors duration-[var(--duration-press)] sm:flex-row sm:items-center sm:justify-between sm:p-8 ${
          dragActive ? 'border-hachi bg-surface' : 'border-border-control bg-surface'
        }`}
        onDragEnter={handleDrag}
        onDragOver={handleDrag}
        onDragLeave={handleDrag}
        onDrop={handleDrop}
      >
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          accept="application/pdf,.pdf"
          onChange={handleChange}
          aria-label="Upload resume PDF"
        />
        <div className="flex items-start gap-3">
          <Upload aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-ink-muted" />
          <div>
            <p className="text-body font-semibold text-ink">Drop your resume PDF here</p>
            <p className="mt-0.5 text-small text-ink-muted">PDF, up to {formatBytes(LIMITS.maxUploadBytes)}</p>
          </div>
        </div>
        <Button onClick={onButtonClick} className="shrink-0 self-start sm:self-auto">
          Choose a PDF
        </Button>
      </div>

      <div className="mt-6">
        <button
          type="button"
          onClick={() => setShowSamplePicker((prev) => !prev)}
          aria-expanded={showSamplePicker}
          className={altClass}
        >
          <FlaskConical aria-hidden="true" className="h-4 w-4" />
          Try with a sample resume
          <ChevronDown
            aria-hidden="true"
            className={`h-3.5 w-3.5 transition-transform duration-[var(--duration-disclose)] motion-reduce:transition-none ${showSamplePicker ? 'rotate-180' : ''}`}
          />
        </button>
        <p className="text-small text-ink-muted">Prefer not to upload anything? Start from one of three fictional profiles.</p>

        {showSamplePicker && (
          <div className="mt-3 animate-fade-in">
            <ul className="grid gap-2">
              {SAMPLE_PROFILES.map((sample) => (
                <li key={sample.id}>
                  <button
                    type="button"
                    onClick={() => handleUseSample(sample)}
                    className="flex w-full items-baseline justify-between gap-4 rounded-control border border-border-soft bg-surface px-4 py-3 text-left transition-colors hover:border-border-control focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi"
                  >
                    <span>
                      <span className="block text-small font-semibold text-ink">{sample.label}</span>
                      <span className="mt-0.5 block text-small text-ink-muted">{sample.blurb}</span>
                    </span>
                    <span aria-hidden="true" className="text-ink-muted">→</span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-caption text-ink-muted">
              These profiles are invented for the demo — they are not real people.
            </p>
          </div>
        )}
      </div>

      {/* Every other way in, as one quiet list rather than four centred sentences. The paste box
          is always reachable, not only after a parse failure: offersPasteFallback is false for a
          network or rate-limit error, which used to hide the one workaround when it was needed. */}
      <ul className="mt-6 grid grid-cols-1 gap-3 border-t border-border-soft pt-6 sm:grid-cols-2">
        <li>
          <button
            type="button"
            onClick={() => setShowTextFallback(true)}
            aria-expanded={pasteVisible}
            className={tileClass}
          >
            <TileIcon icon={ClipboardPaste} />
            <TileText title="Paste your resume text" hint="Skip the PDF and paste it in." />
          </button>
        </li>
        <li>
          <button type="button" onClick={onStartWithoutResume} className={tileClass}>
            <TileIcon icon={MessagesSquare} />
            <TileText title="No resume? Build it in chat" hint="Answer a few questions instead." />
          </button>
        </li>
        <li>
          <button
            type="button"
            onClick={() => setShowLinkedinHelp((prev) => !prev)}
            aria-expanded={showLinkedinHelp}
            className={tileClass}
          >
            <TileIcon icon={Link2} />
            <TileText title="Use your LinkedIn profile" hint="Save it as a PDF in four clicks." />
            <ChevronDown
              aria-hidden="true"
              className={`ml-auto mt-1 h-4 w-4 shrink-0 text-ink-muted transition-transform duration-[var(--duration-disclose)] motion-reduce:transition-none ${showLinkedinHelp ? 'rotate-180' : ''}`}
            />
          </button>
        </li>
        <li>
          <Link href="/review" className={tileClass}>
            <TileIcon icon={FileSearch} />
            <TileText title="Just get your resume checked" hint="A line-by-line review, no plan." />
            <ArrowUpRight
              aria-hidden="true"
              className="ml-auto mt-1 h-4 w-4 shrink-0 text-ink-muted transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 motion-reduce:transition-none"
            />
          </Link>
        </li>
      </ul>

      {showLinkedinHelp && (
        <div className="mt-3 animate-fade-in rounded-sheet border border-border-soft bg-surface p-5 text-small text-ink-muted">
          <p className="mb-2 font-semibold text-ink">LinkedIn can save your profile as a PDF, which works here:</p>
          <ol className="list-decimal space-y-1.5 pl-5">
            <li>
              <span className="font-medium text-ink">Log in</span> to LinkedIn on a desktop browser.
            </li>
            <li>
              Click the <span className="font-medium text-ink">Me</span> icon at the top and select <span className="font-medium text-ink">View Profile</span>.
            </li>
            <li>
              Click <span className="font-medium text-ink">More</span> (or <span className="font-medium text-ink">Resources</span>) below your photo and headline.
            </li>
            <li>
              Select <span className="font-medium text-ink">Save to PDF</span>.
            </li>
            <li>Choose the downloaded PDF above.</li>
          </ol>
        </div>
      )}

      {/* Placed at the point of decision rather than only in the footer: the question
          "where does my resume go" occurs to people as they are about to hand it over. */}
      <p className="mt-4 text-caption text-ink-muted">
        <Link
          href="/privacy"
          className="inline-flex min-h-6 items-center rounded underline underline-offset-2 hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi"
        >
          What happens to your resume
        </Link>
      </p>

      {shownError && (
        <div role="alert" className="mt-4 flex items-start gap-3 rounded-control border border-state-critical/40 bg-state-critical-tint p-4 text-state-critical">
          <AlertCircle aria-hidden="true" className="mt-0.5 h-5 w-5 flex-shrink-0" />
          <p className="flex-1 text-small">{shownError.message}</p>
        </div>
      )}

      {pasteVisible && (
        <form onSubmit={handleManualSubmit} className="mt-6 rounded-sheet border border-border-soft bg-surface p-5 sm:p-6">
          <label htmlFor="manual-resume-text" className="mb-2 block text-small font-semibold text-ink">
            Paste your resume contents, professional experience, and career history here:
          </label>
          <textarea
            id="manual-resume-text"
            value={manualText}
            onChange={(e) => setManualText(e.target.value)}
            maxLength={LIMITS.maxResumeChars}
            rows={6}
            placeholder="Titles, what you did, skills, and dates…"
            className="block w-full rounded-control border border-border-control bg-surface p-4 font-yours text-[14px] leading-relaxed text-ink outline-none transition-colors placeholder:font-sans placeholder:text-ink-muted focus-visible:border-hachi focus-visible:ring-2 focus-visible:ring-hachi/30"
          />
          <div className="mt-4 flex items-center justify-between gap-4">
            <span className="text-caption tabular-nums text-ink-muted">
              {manualText.length < 150 ? `${150 - manualText.length} more characters needed` : `${manualText.length} characters`}
            </span>
            <Button type="submit" disabled={manualText.length < 150} className="whitespace-nowrap">
              Start with this text
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
