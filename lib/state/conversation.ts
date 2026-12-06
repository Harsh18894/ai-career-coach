import { Profile, CareerPath, Roadmap } from '../ai/schemas';

export type Stage =
  | 'PROFILE_BUILDING'
  | 'UNDERSTANDING'
  | 'ASK_COUNTRY'       // resume spans multiple countries — confirm market before recommending
  | 'RECOMMENDING'
  | 'ASK_PREFERENCES'   // two decks declined — ask what they'd change before a third
  | 'ROADMAP'           // path chosen, roadmap shown — session stays open until the user ends it
  | 'CLOSED';

export type ChatMessage = {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  createdAt: string;
};

export type UserSignals = {
  intentGuess: 'pivot' | 'grow' | 'early_career' | 'unknown';
  motivations: string[];
  constraints: string[];
  rejectedDirections: string[];
  knownSkills: string[];
  knownDomains: string[];
  country?: string | null; // resolved market country (from profile or user confirmation)
  notes: string[];
  readyForRecommendation: boolean; // enough real signal gathered to generate a meaningful, non-generic deck
  // No longer used to decide when to stop asking (see addedSomethingNew). Still produced by
  // analyzeSignals; follow-up: remove it from the schema and prompt.
  hasUsableInfo: boolean;
  // Whether the latest answer handed the question back to the resume ("it's in my resume"), and
  // what the profile holds for it. Set per turn by analyzeSignals, verified in code against the
  // profile (lib/ai/resume-lookup.ts). Absent on signals saved before this existed.
  resumeDeferral?: ResumeDeferral | null;
};

/** Where the profile came from: extracted from a resume, or built from the guided no-resume
 * questions. A guided candidate has no resume, so the coach must never mention one. */
export type ProfileSource = 'resume' | 'guided';

/** Decided from saved state, so it survives a restored session: only the guided intake records
 * answers in `profileBuildAnswers`. */
export function profileSourceOf(state: Pick<ConversationState, 'profileBuildAnswers'>): ProfileSource {
  return state.profileBuildAnswers.length > 0 ? 'guided' : 'resume';
}

/**
 * How the coach answers "it's in my resume":
 * - none: the latest answer was not a dodge.
 * - found: the profile answers the question. `quote` is the profile text, checked in code.
 * - partial: the profile answers part of it. `missing` names what is still needed.
 * - not_found: the profile does not answer it. The coach says so and asks once more, simpler.
 * - not_found_again: a second dodge of that same question. The coach moves on.
 */
export type ResumeDeferral = {
  status: 'none' | 'found' | 'partial' | 'not_found' | 'not_found_again';
  quote: string | null;
  missing: string | null;
};

export type ConversationState = {
  stage: Stage;
  profile: Profile | null;
  signals: UserSignals;
  messages: ChatMessage[];
  deckCount: number;
  shownPaths: string[]; // recommended path titles so far, deduped across decks
  rejectedDirections: string[]; // accumulated across decks, fed back into generation
  changeRequests: string | null; // what the user asked to change after declining 2 decks
  chosenPath: CareerPath | null;
  currentPaths: CareerPath[] | null; // currently showing deck of 3 paths
  roadmap: Roadmap | null; // execution roadmap for the chosen path
  roadmapVersion: number; // increments every time `roadmap` is (re)generated — keys/remounts the roadmap panel
  selectedPathIndex: number | null; // which path in currentPaths is selected/expanded in the accordion deck
  roadmapPanelOpen: boolean; // no longer read: the roadmap drawer is gone. Kept so saved sessions still parse.
  understandingMessageCount: number; // user messages sent since entering UNDERSTANDING
  noUsefulInfoStreak: number; // consecutive UNDERSTANDING turns that added nothing new (see addedSomethingNew)
  // Every message the candidate has sent before the first deck of paths: guided intake answers,
  // conversation answers and country answers alike. Drives the hard answer limit in ChatWindow.
  candidateAnswerCount: number;
  profileBuildStep: number; // index into the guided no-resume question sequence
  profileBuildAnswers: string[]; // answers collected so far during guided profile building
  // Actual question text asked at each step. The middle steps are turn-by-turn adaptive
  // (generated live, not a fixed array), so the asked text must be tracked alongside the
  // answers for both the next adaptive call and the final profile-synthesis call.
  profileBuildQuestions: string[];
  // Quick-reply options for the most recent dynamically-generated turn (ongoing UNDERSTANDING
  // follow-ups, guided-intake adaptive questions) — null when there are none (falls back to
  // free text) or once the candidate has replied (cleared synchronously on send).
  pendingTurnOptions: { options: string[]; allowMultiple: boolean } | null;
};

export const INITIAL_STATE: ConversationState = {
  stage: 'PROFILE_BUILDING',
  profile: null,
  signals: {
    intentGuess: 'unknown',
    motivations: [],
    constraints: [],
    rejectedDirections: [],
    knownSkills: [],
    knownDomains: [],
    country: null,
    notes: [],
    readyForRecommendation: false,
    hasUsableInfo: true, // unused: kept only because the schema still requires it (see UserSignals)
  },
  messages: [],
  deckCount: 0,
  shownPaths: [],
  rejectedDirections: [],
  changeRequests: null,
  chosenPath: null,
  currentPaths: null,
  roadmap: null,
  roadmapVersion: 0,
  selectedPathIndex: null,
  roadmapPanelOpen: false,
  understandingMessageCount: 0,
  noUsefulInfoStreak: 0,
  candidateAnswerCount: 0,
  profileBuildStep: 0,
  profileBuildAnswers: [],
  profileBuildQuestions: [],
  pendingTurnOptions: null,
};

/** The signal lists a turn can add to. A turn that adds to none of them (and sets no country)
 * gave nothing new, whatever the model thought of it. */
const PROGRESS_LISTS = ['knownSkills', 'knownDomains', 'motivations', 'constraints'] as const;

const normalise = (value: string) => value.trim().toLowerCase();

/**
 * Whether a turn added real information, decided in code by comparing the signals before and
 * after it, never by the model's own judgement. True only if a new entry appears in knownSkills,
 * knownDomains, motivations or constraints (ignoring case and surrounding spaces), or the country
 * goes from empty to a value.
 */
export function addedSomethingNew(before: UserSignals, after: UserSignals): boolean {
  for (const key of PROGRESS_LISTS) {
    const seen = new Set((before[key] ?? []).map(normalise));
    if ((after[key] ?? []).some((entry) => normalise(entry) !== '' && !seen.has(normalise(entry)))) return true;
  }
  return !before.country?.trim() && Boolean(after.country?.trim());
}

/** Three conversation answers in a row that add nothing new close the session (before the first deck). */
export const NOTHING_NEW_DECLINE_STREAK = 3;

/** An answer the coach found in the resume (in full or in part) is a real answer, not an empty one. */
export function answeredFromResume(signals: UserSignals): boolean {
  const status = signals.resumeDeferral?.status;
  return status === 'found' || status === 'partial';
}

/**
 * The "nothing new" streak after a turn. A turn that added a skill, domain, motivation,
 * constraint or country restarts it, and so does an answer found in the resume: "it's in my
 * resume" when it really is there never counts toward closing the session.
 */
export function nextNoUsefulInfoStreak(streak: number, before: UserSignals, after: UserSignals): number {
  return addedSomethingNew(before, after) || answeredFromResume(after) ? 0 : streak + 1;
}
