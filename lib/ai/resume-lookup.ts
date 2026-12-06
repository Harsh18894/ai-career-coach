import type { Profile } from './schemas';
import type { ResumeDeferral } from '../state/conversation';
import { findVerbatimSpan } from '../resume-review/post-validate';
import { redactInline } from '../redact';

/**
 * "It's in my resume" handling, decided in code.
 *
 * When the candidate hands a question back to their resume, analyzeSignals asks the model which
 * profile text (if any) answers it. Nothing the model says it found is trusted: the text must
 * actually be in the profile (the extractProfile output the coach already has), the same way the
 * resume review checks its quotes. Text that is not there is treated as "not found".
 *
 * The coach's own reply is checked the same way (checkResumeClaim), because the reply is what the
 * candidate reads: generateUnderstandingTurn retries as "not found" when it fails.
 */

export const NO_DEFERRAL: ResumeDeferral = { status: 'none', quote: null, missing: null };

/** What the model reports about the candidate's latest message (analyzeSignals' raw output). */
export interface RawResumeDeferral {
  deferred: boolean;
  quote: string | null;
  missing: string | null;
}

/** Every text value of the profile, the only place a "found in your resume" claim may come from. */
export function profileTexts(profile: Profile | null | undefined): string[] {
  if (!profile) return [];
  const out: string[] = [];
  const walk = (value: unknown) => {
    if (typeof value === 'string') {
      if (value.trim()) out.push(value);
    } else if (Array.isArray(value)) {
      value.forEach(walk);
    } else if (value && typeof value === 'object') {
      Object.values(value).forEach(walk);
    }
  };
  walk(profile);
  return out;
}

const words = (text: string) => text.trim().split(/\s+/).filter(Boolean);
const collapse = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * The exact profile text `quote` matches, or null if it is not in the profile.
 *
 * The quote must sit inside ONE profile value (whitespace and case ignored), and be either that
 * whole value (a skill like "SQL") or at least 3 words of it. Without that floor, a one-word quote
 * such as "led" would "verify" a claim the profile never makes.
 */
export function findInProfile(profile: Profile | null | undefined, quote: string | null | undefined): string | null {
  const needle = quote?.trim();
  if (!needle) return null;
  for (const text of profileTexts(profile)) {
    const span = findVerbatimSpan(text, needle);
    if (!span) continue;
    if (collapse(span) === collapse(text) || words(span).length >= 3) return span;
  }
  return null;
}

/**
 * Turns the model's raw report into the branch the coach follows. The quote is verified against
 * the profile here; a quote that is not there means "not found", whatever the model said.
 * A second "not found" dodge in a row is the same question asked again (after a "not found" the
 * coach re-asks it), so it becomes `not_found_again`, and the coach moves on.
 */
export function resolveResumeDeferral(
  profile: Profile | null | undefined,
  raw: RawResumeDeferral | null | undefined,
  previous: ResumeDeferral | null | undefined
): ResumeDeferral {
  if (!raw?.deferred) return NO_DEFERRAL;
  const quote = findInProfile(profile, raw.quote);
  if (quote) {
    const missing = raw.missing?.trim() || null;
    return { status: missing ? 'partial' : 'found', quote, missing };
  }
  return { status: previous?.status === 'not_found' ? 'not_found_again' : 'not_found', quote: null, missing: null };
}

/**
 * The deferral to act on in generateUnderstandingTurn. It arrives back from the browser, so a
 * found/partial quote is checked against the profile again before it reaches the prompt.
 */
export function trustedDeferral(profile: Profile | null | undefined, deferral: ResumeDeferral | null | undefined): ResumeDeferral {
  if (!deferral) return NO_DEFERRAL;
  if (deferral.status === 'found' || deferral.status === 'partial') {
    const quote = findInProfile(profile, deferral.quote);
    return quote ? { ...deferral, quote } : { status: 'not_found', quote: null, missing: null };
  }
  return { status: deferral.status, quote: null, missing: null };
}

const RESUME_WORD = /\b(resume|résumé|cv)\b/i;
const FINDING_VERB =
  /\b(says|said|mentions|mentioned|shows|showed|lists|listed|notes|noted|states|stated|includes|included|highlights|highlighted|describes|described|found|see|saw|spotted|according to|going by|from your)\b/i;
const NEGATION = /\b(no|not|nothing|never|without|any|none)\b|n['’]t\b/i;

/**
 * Whether a message tells the candidate something was found in their resume ("Your resume says
 * you led…", "I see from your resume that…"). Sentences with a negation ("I don't see a
 * leadership example in your resume") are the honest "not found" and do not count.
 * A heuristic backstop for a reply that makes a claim without citing it in `resumeQuote`.
 */
export function claimsResumeFinding(message: string): boolean {
  const sentences = message.match(/[^.!?]+[.!?]*/g) ?? [];
  return sentences.some((s) => RESUME_WORD.test(s) && FINDING_VERB.test(s) && !NEGATION.test(s));
}

/** Whether a message mentions a resume or CV at all (never allowed for a guided, no-resume candidate). */
export function mentionsResume(message: string): boolean {
  return RESUME_WORD.test(message);
}

/** `reason` is logged, so it never contains the candidate's or the model's text: a cited quote
 * appears only as a length and fingerprint (lib/redact.ts). */
export type ResumeClaimCheck = { ok: true } | { ok: false; reason: string };

/**
 * The check on the coach's reply: anything it says it found in the resume must be in the profile.
 * A cited `resumeQuote` must verify; a reply that claims a finding without citing one fails too.
 */
export function checkResumeClaim(
  turn: { message: string; resumeQuote?: string | null },
  profile: Profile | null | undefined
): ResumeClaimCheck {
  const quote = turn.resumeQuote?.trim();
  if (quote) {
    return findInProfile(profile, quote)
      ? { ok: true }
      : { ok: false, reason: `cited resume text is not in the profile: ${redactInline(quote)}` };
  }
  if (claimsResumeFinding(turn.message)) {
    return { ok: false, reason: 'reply says something was found in the resume but cites no profile text' };
  }
  return { ok: true };
}
