'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { buttonClasses, Button } from '@/components/ui/Button';
import { PlanProgress } from '@/components/plan/PlanProgress';
import type { ConversationState } from '@/lib/state/conversation';
import { readSession, sessionStatus, type SessionStatus } from '@/lib/session-store';
import { clearPlanProgress, itemKey, loadPlanProgress, savePlanProgress, summarizeProgress } from '@/lib/plan-progress';
import { clearReviews, listReviews, removeReview, reviewCounts, type SavedReview } from '@/lib/review-history';
import { clearStashedResumeText } from '@/lib/resume-stash';
import { startNewSession } from '@/lib/session';
import { STORAGE_KEYS } from '@/lib/brand';
import { TIER_TIMELINE } from '@/lib/ai/tiers';
import { relativeDay, TIER_COPY } from '@/lib/display';
import { track } from '@/lib/analytics';

/* =====================================================================================
 * /you — the returning person's home.
 *
 * It answers one question: what is the most useful thing I can do today? So the top of the
 * page is exactly one thing — this week's items when there is a plan, otherwise whatever is
 * unfinished — and everything else is a quiet line underneath: the direction, the last resume
 * review, the last jobs compared. No charts, no streaks, no dashboard tiles. A career plan runs
 * weekly, and the page is honest about that.
 *
 * Everything here is read from this browser. Nothing new is fetched, and the bottom of the page
 * says where it all lives and deletes it on request.
 * ===================================================================================== */

const PERSONA_LABEL: Record<string, string> = {
  student: 'Student',
  early_career: 'Early career',
  mid_level: 'Mid level',
  senior: 'Senior',
};

type Snapshot = {
  session: ConversationState | null;
  status: SessionStatus;
  done: Set<string>;
  reviews: SavedReview[];
};

function readSnapshot(): Snapshot {
  const session = readSession();
  const status = sessionStatus(session);
  let done = new Set<string>();
  if (status === 'plan') {
    try {
      done = loadPlanProgress(localStorage, session!.roadmapVersion, session!.roadmap!);
    } catch {
      /* unreadable progress — show the plan unticked rather than fail */
    }
  }
  return { session, status, done, reviews: listReviews() };
}

export function CareerHome() {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const refresh = useCallback(() => setSnap(readSnapshot()), []);

  useEffect(() => {
    track('home_view');
    queueMicrotask(refresh);
  }, [refresh]);

  if (!snap) {
    return <div className="mx-auto min-h-[60vh] max-w-3xl px-5 py-12" aria-busy="true" />;
  }

  const { session, status, done, reviews } = snap;
  const resumeReviews = reviews.filter((r) => r.path === 'independent');
  const jobMatches = reviews.filter((r) => r.path === 'against_job');
  const nothingSaved = status === 'none' && reviews.length === 0;

  const toggle = (item: string) => {
    if (!session?.roadmap) return;
    const next = new Set(done);
    const key = itemKey(item);
    if (next.has(key)) next.delete(key);
    else {
      next.add(key);
      track('plan_item_done');
    }
    try {
      savePlanProgress(localStorage, session.roadmapVersion, next);
    } catch {
      /* non-fatal */
    }
    setSnap({ ...snap, done: next });
  };

  const deleteEverything = () => {
    try {
      localStorage.removeItem(STORAGE_KEYS.session);
      clearPlanProgress(localStorage);
      clearReviews();
    } catch {
      /* storage unavailable — nothing was stored either */
    }
    clearStashedResumeText();
    startNewSession();
    setConfirmingDelete(false);
    refresh();
  };

  return (
    <div className="mx-auto w-full max-w-3xl px-5 pb-20 pt-10 sm:px-8 sm:pt-14">
      <p className="text-caption font-semibold uppercase tracking-[0.16em] text-ink-muted">Your career file</p>

      {/* ---------------- The one thing ---------------- */}
      {status === 'plan' ? (
        <ThisWeek session={session!} done={done} onToggle={toggle} />
      ) : status === 'plan_interrupted' ? (
        <Unfinished
          title={`Your plan for ${session!.chosenPath!.title} didn’t finish building.`}
          body="The page was probably closed or reloaded while it was being written. Your chosen direction is saved."
          href="/explore"
          action="Finish building it"
        />
      ) : status === 'conversation' ? (
        <Unfinished
          title="You’re partway to a direction."
          body="Pick the conversation up where you left it — Hachi remembers what you said."
          href="/explore"
          action="Continue the conversation"
        />
      ) : (
        <section className="mt-3">
          <h1 className="text-title-1 font-semibold tracking-[-0.025em] text-ink">
            {nothingSaved ? 'Nothing saved here yet.' : 'Find a direction next.'}
          </h1>
          <p className="mt-3 max-w-xl text-body text-ink-muted">
            {nothingSaved
              ? 'When you talk to Hachi or review a resume, what comes out of it is kept here, in this browser — so you can come back to it.'
              : 'A short conversation gives you three directions to compare and a week-by-week plan for the one you pick.'}
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/explore" className={buttonClasses('primary')}>
              Find your direction
            </Link>
            {nothingSaved && (
              <Link href="/review" className={buttonClasses('secondary')}>
                Review your resume
              </Link>
            )}
          </div>
        </section>
      )}

      {/* ---------------- Everything else, quietly ---------------- */}
      {!nothingSaved && (
        <section aria-label="Also in your file" className="mt-14 grid gap-0 border-t border-ink sm:grid-cols-3">
          <Summary title="Direction">
            {session?.chosenPath ? (
              <>
                <p className="text-small font-semibold text-ink">{session.chosenPath.title}</p>
                <p className="text-small text-ink-muted">
                  {TIER_COPY[session.chosenPath.tier]?.name ?? 'Chosen'} · {TIER_TIMELINE[session.chosenPath.tier]?.monthsLabel}
                </p>
                {status === 'plan' && <SummaryLink href="/plan">Open the plan</SummaryLink>}
              </>
            ) : (
              <>
                <p className="text-small text-ink-muted">Not chosen yet.</p>
                <SummaryLink href="/explore">{status === 'conversation' ? 'Continue' : 'Start'}</SummaryLink>
              </>
            )}
          </Summary>

          <Summary title="Resume">
            {resumeReviews.length > 0 ? (
              resumeReviews.slice(0, 2).map((r) => (
                <SavedLine key={r.id} entry={r} onRemove={() => { removeReview(r.id); refresh(); }} />
              ))
            ) : (
              <>
                <p className="text-small text-ink-muted">Not reviewed yet.</p>
                <SummaryLink href="/review">Review your resume</SummaryLink>
              </>
            )}
          </Summary>

          <Summary title="Jobs compared">
            {jobMatches.length > 0 ? (
              jobMatches.slice(0, 3).map((r) => (
                <SavedLine key={r.id} entry={r} onRemove={() => { removeReview(r.id); refresh(); }} />
              ))
            ) : (
              <>
                <p className="text-small text-ink-muted">None yet.</p>
                <SummaryLink href="/review">Compare against a job</SummaryLink>
              </>
            )}
          </Summary>
        </section>
      )}

      {/* ---------------- Where it lives ---------------- */}
      {!nothingSaved && (
        <section className="mt-14 border-t border-border-soft pt-6">
          <p className="max-w-xl text-small text-ink-muted">
            All of this is kept in this browser only — nothing here is stored on a server. It stays until
            you delete it or clear this site’s data.{' '}
            <Link href="/privacy" className="font-semibold text-ink underline underline-offset-2">
              What is stored
            </Link>
          </p>
          {confirmingDelete ? (
            <div role="alertdialog" aria-labelledby="delete-all-title" className="mt-4 flex flex-wrap items-center gap-3">
              <p id="delete-all-title" className="text-small font-semibold text-ink">
                Delete your plan, your conversation and your saved reviews from this browser? This can’t be undone.
              </p>
              <Button variant="secondary" size="sm" onClick={() => setConfirmingDelete(false)} autoFocus>
                Keep it
              </Button>
              <Button variant="strong" size="sm" onClick={deleteEverything}>
                Delete everything
              </Button>
            </div>
          ) : (
            <Button variant="quiet" size="sm" className="mt-3 -ml-3" onClick={() => setConfirmingDelete(true)}>
              Delete everything stored here
            </Button>
          )}
        </section>
      )}
    </div>
  );
}

/* ----------------------------------------------------------------------------------- */

function ThisWeek({
  session,
  done,
  onToggle,
}: {
  session: ConversationState;
  done: Set<string>;
  onToggle: (item: string) => void;
}) {
  const roadmap = session.roadmap!;
  const path = session.chosenPath!;
  const progress = summarizeProgress(roadmap, done);
  const week = progress.current ? roadmap.phases[progress.current.phaseIndex].weeks[progress.current.weekIndex] : null;

  return (
    <section className="mt-3">
      <h1 className="text-title-1 font-semibold tracking-[-0.025em] text-ink">
        {week ? `This week: ${week.focus}` : 'Every item in your plan is done.'}
      </h1>
      <p className="mt-2 text-small text-ink-muted tabular-nums">
        {week ? `Week ${week.week} of ${roadmap.totalWeeks}` : `${roadmap.totalWeeks} weeks`} · {path.title}
      </p>

      <PlanProgress className="mt-6" done={progress.done} total={progress.total} destination={path.title} />

      {week ? (
        <ul className="mt-6 border-t border-ink">
          {week.items.map((item) => {
            const checked = done.has(itemKey(item));
            return (
              <li key={item} className="border-b border-border-soft">
                <label className="flex cursor-pointer gap-3 py-3 text-body leading-relaxed">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onToggle(item)}
                    className="mt-[5px] h-4 w-4 flex-shrink-0 cursor-pointer accent-[var(--hachi)]"
                  />
                  <span className={checked ? 'text-ink-muted line-through decoration-border-control' : 'text-ink'}>{item}</span>
                </label>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-6 max-w-xl font-voice text-lead text-ink">
          That is the whole plan. If the direction still fits, keep applying; if it has moved, ask Hachi to re-check it.
        </p>
      )}

      <div className="mt-6 flex flex-wrap gap-3">
        <Link href="/plan" className={buttonClasses('primary')}>
          Open the full plan
        </Link>
      </div>
    </section>
  );
}

function Unfinished({ title, body, href, action }: { title: string; body: string; href: string; action: string }) {
  return (
    <section className="mt-3">
      <h1 className="text-title-1 font-semibold tracking-[-0.025em] text-ink">{title}</h1>
      <p className="mt-3 max-w-xl text-body text-ink-muted">{body}</p>
      <Link href={href} className={buttonClasses('primary', 'md', 'mt-6')}>
        {action}
      </Link>
    </section>
  );
}

function Summary({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="grid content-start gap-1.5 border-b border-border-soft py-5 last:border-b-0 sm:border-b-0 sm:py-6 sm:pr-5 sm:[&+&]:border-l sm:[&+&]:pl-5">
      <h2 className="text-caption font-semibold uppercase tracking-[0.12em] text-ink-muted">{title}</h2>
      {children}
    </div>
  );
}

function SummaryLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="inline-flex min-h-6 items-center self-start text-small font-semibold text-hachi underline-offset-2 hover:underline">
      {children}
    </Link>
  );
}

/** One saved review or job match: what it was, when, the one number that matters, open/remove. */
function SavedLine({ entry, onRemove }: { entry: SavedReview; onRemove: () => void }) {
  const counts = reviewCounts(entry);
  const when = relativeDay(entry.savedAt);
  const name =
    entry.path === 'against_job'
      ? [entry.jobTitle, entry.company].filter(Boolean).join(' at ') || 'A job description'
      : `Reviewed at ${PERSONA_LABEL[entry.response.result.persona] ?? 'your'} level`;
  const detail =
    entry.path === 'against_job' && counts.requirements
      ? `${counts.requirements.shown} of ${counts.requirements.total} requirements shown`
      : counts.fixFirst > 0
        ? `${counts.fixFirst} to fix first`
        : 'Nothing urgent';

  return (
    <div className="grid gap-0.5 py-1">
      <Link
        href={`/review?saved=${entry.id}`}
        className="inline-flex min-h-6 items-center self-start text-small font-semibold text-ink underline-offset-2 hover:underline"
      >
        {name}
      </Link>
      <p className="text-caption text-ink-muted">
        {when} · {detail}
        <span aria-hidden="true"> · </span>
        <button
          type="button"
          onClick={onRemove}
          className="inline-flex min-h-6 items-center text-caption text-ink-muted underline underline-offset-2 hover:text-ink"
        >
          Remove<span className="sr-only">: {name}, {when}</span>
        </button>
      </p>
    </div>
  );
}
