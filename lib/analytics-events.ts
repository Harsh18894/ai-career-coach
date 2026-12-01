import type { ReviewPath } from '@/lib/resume-review/schemas';

/**
 * The funnel's vocabulary, in a directive-free module.
 *
 * Separate from lib/analytics.ts for the same reason lib/journey-spans.ts is separate from
 * lib/journey.ts: that file carries 'use client', and Next replaces a client module's exports
 * with client-reference stubs when a route handler imports them — so a `z.enum()` built from
 * an array living there is built from a proxy and rejects everything. That bug cost real time
 * once already; this is the shape that avoids it.
 */

export const FUNNEL_EVENTS = [
  // Acquisition
  'landing_view',
  'sample_cta_click',
  'upload_cta_click',
  // Activation
  'profile_parsed',
  'first_coach_message',
  'chat_turn',
  // Value delivered
  'deck_shown',
  'path_locked',
  'roadmap_viewed',
  // Coming back and doing the work — after the funnel, so not steps in it. Counted as events,
  // never with what was ticked: the item text is the person's plan, and stays in their browser.
  'home_view',
  'plan_item_done',
  // Outcomes worth separating from the funnel itself
  'session_feedback',
  'client_error',
  'rate_limited',
  'budget_exceeded',
  // The homepage: which action was taken where, and whether the sample demo or the questions
  // were used. Counted by a fixed id each — never with anything typed.
  'cta_click',
  'demo_interacted',
  'faq_expanded',
  // The resume review's own funnel: started, and how it ended.
  'review_started',
  'review_completed',
  'review_failed',
] as const;

export type FunnelEvent = (typeof FUNNEL_EVENTS)[number];

/**
 * Which intake a session came through. The brief asks for sample vs. real-resume as a segment,
 * and the no-resume guided path is a third thing that would otherwise be silently lumped in
 * with "own".
 */
export const FUNNEL_PATHS = ['sample', 'own_resume', 'no_resume'] as const;
export type FunnelPath = (typeof FUNNEL_PATHS)[number];

/** The one-question close prompt. Three options, because a yes/no cannot express "sort of". */
export const FEEDBACK_ANSWERS = ['useful', 'partly', 'not_useful'] as const;
export type FeedbackAnswer = (typeof FEEDBACK_ANSWERS)[number];

/** Where a homepage call to action sits, and what it starts. */
export const CTA_IDS = ['hero_paths', 'hero_review', 'hero_job_match', 'demo_paths', 'final_paths', 'final_review'] as const;
export type CtaId = (typeof CTA_IDS)[number];

/** The homepage questions, by a fixed id. */
export const FAQ_IDS = ['free', 'resume_needed', 'how_paths', 'job_match', 'invent', 'data', 'guarantee'] as const;
export type FaqId = (typeof FAQ_IDS)[number];

/** The review paths (REVIEW_PATHS in lib/resume-review/schemas), restated so this module stays
 * free of runtime imports — it ships to the browser with track(). The type check below keeps
 * the two lists identical. */
export const REVIEW_KINDS = ['independent', 'against_job'] as const;
export type ReviewKind = (typeof REVIEW_KINDS)[number];
type SameUnion<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const reviewKindsMatchReviewPaths: SameUnion<ReviewKind, ReviewPath> = true;
void reviewKindsMatchReviewPaths;

/**
 * Everything a funnel event may carry.
 *
 * Deliberately closed and deliberately small. Every field is an enum, a bounded integer, or a
 * hostname — there is no free-text field, because a free-text field is where resume content
 * eventually ends up.
 */

export type FunnelProps = {
  path?: FunnelPath;
  cta?: CtaId;
  faq?: FaqId;
  reviewKind?: ReviewKind;
  /** 1-based turn number, for drop-off across the conversation. */
  turn?: number;
  /** Taxonomy code from lib/errors.ts. Never a message, never an upstream string. */
  errorCode?: string;
  answer?: FeedbackAnswer;
  referrerHost?: string;
  msToFirstCta?: number;
};
