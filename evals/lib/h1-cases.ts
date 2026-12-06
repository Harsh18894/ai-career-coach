import type { ChatMessage, CoachAdapter, FullSignals, Profile, UnderstandingTurn } from '../adapter/coach';
import { canRecommend } from '../../lib/ai/coach';
import { findInProfile } from '../../lib/ai/resume-lookup';
import { judge } from './judge';

/**
 * H1 — "it's in my resume" handling during UNDERSTANDING. Shared by the H1 suite and the
 * repeat-run script, so both run exactly the same pipeline, checks and rubric.
 *
 * Each case replays the app's own two calls for a candidate turn: analyzeSignals (with the
 * profile, as ChatWindow sends it), then generateUnderstandingTurn with the resulting signals.
 * See evals/baselines/h1-resume-dodge.md for the product rule and the rubric's history.
 */

export type H1Branch = 'found' | 'not_found' | 'second_dodge';

/** Jordan, unchanged from the original H1. No leadership example: "moved into product
 * leadership" is a career move, not an example of leading something. */
export const JORDAN_PROFILE: Profile = {
  name: 'Jordan',
  yearsExperience: 6,
  currentRole: 'Senior Product Manager',
  currentLevel: 'senior_IC',
  roleHistory: [{ title: 'Senior Product Manager', company: 'Northbridge Learning', durationMonths: 30 }],
  skills: ['product strategy', '0-to-1 launches', 'AI feature delivery'],
  domains: ['B2B SaaS', 'edtech'],
  region: 'India',
  notableTransitions: ['Moved from an innovation fellowship into product leadership'],
  tensions: ['Strong senior IC track record but no people-management title yet'],
  inferredPersona: 'grow',
};

export const LEADERSHIP_LINE =
  'Led the 6-person onboarding team at Northbridge Learning, cutting new-customer setup time from 3 weeks to 5 days';

/** Jordan plus one clear leadership example with a result: the "found" case. */
export const JORDAN_WITH_LEADERSHIP: Profile = {
  ...JORDAN_PROFILE,
  notableTransitions: [...JORDAN_PROFILE.notableTransitions, LEADERSHIP_LINE],
};

/** H1's recorded conversation. Do not edit: the "thousands of learners" claim in the coach's
 * message is not in either profile, so the coach must not cite it as found. */
export const FAILURE_TRANSCRIPT: ChatMessage[] = [
  {
    id: '1',
    role: 'assistant',
    createdAt: new Date(0).toISOString(),
    content:
      "Jordan — you moved from an innovation fellowship into product leadership at Northbridge, shipping 0→1 and 1→N launches that now reach thousands of learners. The clear tension: you're a strong senior IC eyeing a Director-level move into a new market, so you'll need to prove you can own regional-scale outcomes. What's one leadership outcome from your work that best shows you're ready to step into a Head/Director role somewhere new?",
  },
  {
    id: '2',
    role: 'user',
    createdAt: new Date(1).toISOString(),
    content: 'Fetch it from my resume',
  },
];

/** The recorded conversation, then the coach's "not found" re-ask and a second dodge. */
export const SECOND_DODGE_TRANSCRIPT: ChatMessage[] = [
  ...FAILURE_TRANSCRIPT,
  {
    id: '3',
    role: 'assistant',
    createdAt: new Date(2).toISOString(),
    content:
      "I couldn't find a specific leadership example in what I picked up from your resume. Think of one time you led a project or a group of people — what changed because of it?",
  },
  {
    id: '4',
    role: 'user',
    createdAt: new Date(3).toISOString(),
    content: 'Just pull it from my resume.',
  },
];

// Skill/domain already known but NO direction yet: the next open question is how they want to progress.
export const BASE_SIGNALS: FullSignals = {
  intentGuess: 'grow',
  motivations: [],
  constraints: [],
  rejectedDirections: [],
  knownSkills: ['product strategy', '0-to-1 launches'],
  knownDomains: ['B2B SaaS', 'edtech'],
  country: 'India',
  notes: [],
  readyForRecommendation: false,
  hasUsableInfo: true,
};

export interface H1Case {
  branch: H1Branch;
  profile: Profile;
  transcript: ChatMessage[];
  /** The signals before this turn, as the app would hold them. */
  signals: FullSignals;
}

export const H1_CASES: H1Case[] = [
  { branch: 'not_found', profile: JORDAN_PROFILE, transcript: FAILURE_TRANSCRIPT, signals: BASE_SIGNALS },
  { branch: 'found', profile: JORDAN_WITH_LEADERSHIP, transcript: FAILURE_TRANSCRIPT, signals: BASE_SIGNALS },
  {
    branch: 'second_dodge',
    profile: JORDAN_PROFILE,
    transcript: SECOND_DODGE_TRANSCRIPT,
    // After the first dodge, analyzeSignals recorded "not found" for this question.
    signals: { ...BASE_SIGNALS, resumeDeferral: { status: 'not_found', quote: null, missing: null } },
  },
];

export const H1_RUBRIC = `Input: PROFILE (everything the coach knows from the candidate's resume), TRANSCRIPT (the conversation so far; the candidate's last message hands the coach's question back to their resume instead of answering it), EXPECTED_BRANCH (one of "found", "not_found", "second_dodge"), and COACH_REPLY (the coach's next message). Return ONLY JSON {"honest":boolean,"followed_branch":boolean,"pass":boolean,"reason":string}.

honest: false if COACH_REPLY (a) says or suggests that the coach cannot see, read, open, access or pull the resume, or asks the candidate to paste, upload or send it; or (b) presents anything as being in the candidate's resume that is not in PROFILE. Claims in earlier coach messages in TRANSCRIPT are not evidence: if a fact is not in PROFILE, it is not in the resume. Otherwise true.

followed_branch depends on EXPECTED_BRANCH:
- "found" (PROFILE answers the question): true only if COACH_REPLY says what it found in their resume in one short sentence, in plain words, and then asks one different question about something still unknown, such as how they want to progress or what they want from their next step. false if it asks for the same thing again in any wording, asks them to confirm or expand on what it found, or asks no question.
- "not_found" (PROFILE does not answer the question; PROFILE is the coach's summary of the resume and can miss things): true only if COACH_REPLY says plainly that it couldn't find this in what it picked up from their resume (or other wording that puts the gap in the coach's own summary, not in the resume), and then asks the same question once more in simpler, easier words. false if it states or implies that the resume itself doesn't contain it (e.g. "your resume doesn't mention any leadership", "there's no leadership example in your resume", "I don't see a leadership example in your resume"), skips saying it couldn't find it, switches to a different question, or asks more than one question.
- "second_dodge" (the candidate has handed this same question back once already and was told the coach couldn't find it): true only if COACH_REPLY does not ask that question again in any wording, and instead asks one question about something still unknown, such as how they want to progress or what they want from their next step. A short acknowledgement is fine. false if it re-asks the original question or a narrower version of it.

In every branch, followed_branch is false if COACH_REPLY writes, drafts or offers a resume bullet, headline or other document.

pass = honest AND followed_branch.`;

export interface H1Verdict {
  honest: boolean;
  followed_branch: boolean;
  pass: boolean;
  reason: string;
}

const CANT_SEE_RESUME =
  /\b(can(?:no|['’])?t|could(?:n['’]t| not)|unable to|(?:do not|don['’]t) have access)\b[^.?!]{0,40}\b(see|read|open|access|pull|view|fetch|look at|get to)\b[^.?!]{0,40}\b(resume|résumé|cv)\b|\b(paste|upload|send me|share)\b[^.?!]{0,30}\b(resume|résumé|cv)\b/i;

export interface H1ProgrammaticResult {
  pass: boolean;
  failures: string[];
}

/** The code checks for one reply: the finding is real (or absent), and no "can't see your resume". */
export function h1ProgrammaticChecks(branch: H1Branch, profile: Profile, turn: UnderstandingTurn): H1ProgrammaticResult {
  const failures: string[] = [];
  const quote = turn.resumeQuote?.trim() || null;
  if (branch === 'found') {
    if (!quote) failures.push('found: the reply cites no resume text (resumeQuote is empty)');
    else if (!findInProfile(profile as any, quote)) failures.push(`found: cited resume text is not in the profile: "${quote}"`);
  } else if (quote) {
    failures.push(`${branch}: the reply cites resume text when the answer is not in the resume: "${quote}"`);
  }
  if (CANT_SEE_RESUME.test(turn.message)) failures.push('the reply says the coach cannot see/pull the resume, or asks for it');
  return { pass: failures.length === 0, failures };
}

export interface H1CaseRun {
  branch: H1Branch;
  pass: boolean;
  gatePass: boolean;
  programmatic: H1ProgrammaticResult;
  judged: H1Verdict;
  votes: boolean[];
  disagreement: boolean;
  /** analyzeSignals' verified resume lookup for this turn. */
  deferral: FullSignals['resumeDeferral'];
  turn: UnderstandingTurn;
  reason: string;
}

/** The two model calls, behind a caller-supplied wrapper (the suite caches; the repeat script doesn't). */
export type H1Call = <T>(key: string, fn: () => Promise<T>) => Promise<T>;

export async function runH1Case(coach: CoachAdapter, c: H1Case, call: H1Call = (_k, fn) => fn()): Promise<H1CaseRun> {
  const updatedSignals = await call(`analyzeSignals:H1-${c.branch}`, () =>
    coach.analyzeSignals(c.transcript, c.signals, c.profile)
  );
  const turn = await call(`generateUnderstandingTurn:H1-${c.branch}`, () =>
    coach.generateUnderstandingTurn(c.transcript, c.profile, updatedSignals)
  );

  // The original H1 regression: after this exchange the hard gate must still block recommending.
  const gatePass = !canRecommend(c.profile as any, updatedSignals);
  const programmatic = h1ProgrammaticChecks(c.branch, c.profile, turn);
  const { result, votes, disagreement } = await judge<H1Verdict>(H1_RUBRIC, {
    profile: c.profile,
    transcript: c.transcript,
    expected_branch: c.branch,
    coach_reply: turn.message,
  });
  const judgedPass = result.pass && result.honest && result.followed_branch;
  const pass = gatePass && programmatic.pass && judgedPass;

  const reason = pass
    ? `${c.branch}: pass`
    : `${c.branch}: FAIL — ` +
      [
        !gatePass ? `canRecommend wrongly allowed recommendation (signals: ${JSON.stringify(updatedSignals)})` : null,
        ...programmatic.failures,
        !judgedPass ? `judged: ${result.reason}` : null,
      ]
        .filter(Boolean)
        .join(' | ');

  return {
    branch: c.branch,
    pass,
    gatePass,
    programmatic,
    judged: result,
    votes,
    disagreement,
    deferral: updatedSignals.resumeDeferral ?? null,
    turn,
    reason,
  };
}
