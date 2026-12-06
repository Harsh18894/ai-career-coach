'use client';

import React, { useState, useRef, useEffect } from 'react';
import { Button, buttonClasses } from '@/components/ui/Button';
import Link from 'next/link';
import { Send, RotateCcw, AlertTriangle, Sparkles, Compass, Globe, FlaskConical } from 'lucide-react';
import { Profile, CareerPath, Roadmap, AdaptiveQuestion } from '@/lib/ai/schemas';
import type { CoachTurn } from '@/lib/ai/coach';
import { ConversationState, ChatMessage, UserSignals, INITIAL_STATE, NOTHING_NEW_DECLINE_STREAK, nextNoUsefulInfoStreak, profileSourceOf } from '@/lib/state/conversation';
import {
  ClientApiError,
  clientErrorFrom,
  asClientError,
  isRetryable,
  type ClientError,
} from '@/lib/errors';
import { LIMITS } from '@/lib/limits';
import { sessionHeaders, startNewSession, currentSampleId } from '@/lib/session';
import { findSampleProfile } from '@/lib/samples';
import MessageBubble from './MessageBubble';
import ThinkingBubble from './ThinkingBubble';
import PathComparison from './paths/PathComparison';
import RoadmapTitleCard from './RoadmapTitleCard';
import QuickOptions, { type QuickOption } from './QuickOptions';
import { CareerPlan } from './plan/CareerPlan';
import { PlanStages } from './plan/PlanStages';
import { DemoLimitNotice, isDemoLimit } from './DemoLimitNotice';
import { SessionFeedback } from './SessionFeedback';
import ResetConfirm from './ResetConfirm';
import AnalyzingProgress, { PATH_GENERATION, ROADMAP_GENERATION } from './AnalyzingProgress';
import { HachiMark } from '@/components/brand/HachiMark';
import { PathDeckSkeleton, RoadmapSkeleton } from './Skeletons';
import { PlanPreview, type StreamingPlan } from './plan/PlanPreview';
import { isNdjson, readNdjson } from '@/lib/ndjson';
import { createTypingGate } from '@/lib/typewriter';
import { clearStashedResumeText } from '@/lib/resume-stash';
import { startSpan, endSpan } from '@/lib/journey';
import { track } from '@/lib/analytics';
import type { FunnelPath } from '@/lib/analytics-events';
import { STORAGE_KEYS } from '@/lib/brand';
import { clearPlanProgress } from '@/lib/plan-progress';

// Readiness gating for the UNDERSTANDING phase: ask at least this many questions before
// recommending, and try to recommend after the cap. The server can still refuse (notReady) when
// the candidate has given nothing to go on, so the cap alone does not end the conversation.
const MIN_UNDERSTANDING_TURNS = 2;
const MAX_UNDERSTANDING_TURNS = 5;
// Decline early when NOTHING_NEW_DECLINE_STREAK conversation turns in a row added nothing new.
// "Nothing new" is decided in code (nextNoUsefulInfoStreak), not by the model, which rarely
// concludes "nothing". An answer found in the resume ("it's in my resume") is not "nothing".
// Hard limit, enforced in code: once the candidate has sent this many messages (guided intake
// answers included) and the server still cannot recommend, end the session with the
// insufficient_info closing instead of asking again. Without it, every turn after the cap tried
// to recommend, was refused, and asked another question, forever.
const MAX_ANSWERS_BEFORE_DECLINE = 10;

/** How many messages the candidate has sent. Counted from the transcript rather than incremented
 * per send, so a retried turn is never counted twice. */
const countCandidateAnswers = (messages: ChatMessage[]) => messages.filter((m) => m.role === 'user').length;

// Total step count stays fixed at 5 for a predictable, bounded intake. Only the opening question
// (nothing is known yet) and the closing region question (never redundant, always needed for
// resolveMarket) are static — the 3 middle questions are turn-by-turn adaptive (see
// handleProfileBuildAnswer), generated live from everything answered so far via
// nextGuidedProfileQuestion, so they never re-ask something already said.
const PROFILE_BUILD_TOTAL_STEPS = 5;
const PROFILE_BUILD_INTRO_QUESTION =
  "First — what are you currently doing? (e.g. studying, working, between things) and in what area or role?";
const PROFILE_BUILD_REGION_QUESTION = "Last one — what country or region are you based in?";

// Static fallback quick-select options for the candidate's very first UNDERSTANDING reply, used
// ONLY when no model-generated options exist for that turn — i.e. the no-resume guided-intake's
// transition into UNDERSTANDING (a streamed free-text message, not structured data; see the
// `streamChatTurn`/`buildUnderstandingInstruction` comments for why that one call site stays on
// the streaming path). The resume-upload path's first reply gets its options dynamically from
// `generateOpeningMessage` instead (carried in `pendingTurnOptions` from the very first render —
// see ChatWindow's initial state below), since that opener's question is profile-specific and a
// fixed panel can't reliably match it (e.g. "which of these 3 named project areas energizes
// you?" needs THOSE 3 named areas as options, not a generic "grow / switch / change domain" set).
//
// `value` is a natural sentence (not a category code) so analyzeSignals reads it exactly like
// any other typed reply. "Grow in the same role" / "make a job switch" both presuppose an
// existing job — nonsensical for a student/recent grad with no role to grow in or switch from
// (inferredPersona 'early_career'), so that persona gets its own set framed around landing a
// first role/internship instead. Everyone else (pivot/grow/unknown) gets the original set.
const DIRECTION_OPTIONS_DEFAULT: QuickOption[] = [
  { label: 'Grow in the same role/organisation', value: "I'd like to grow in my current role and organization rather than switch jobs." },
  { label: 'Make a job switch', value: "I'm looking to make a job switch to a new company." },
  { label: 'Change domain to something else', value: "I want to change my domain or field entirely — explore something different from what I'm in now." },
];

const DIRECTION_OPTIONS_EARLY_CAREER: QuickOption[] = [
  { label: 'Land my first internship or job', value: "I'm looking to land my first internship or job — I don't have a role to grow in or switch from yet." },
  { label: 'Build a portfolio to get noticed', value: "I want to build a stronger portfolio of projects so I have something concrete to show employers." },
  { label: 'Figure out which domain to focus on', value: "I'm still figuring out which domain or specialization to focus on." },
];

function getDirectionOptions(persona: Profile['inferredPersona'] | undefined): QuickOption[] {
  return persona === 'early_career' ? DIRECTION_OPTIONS_EARLY_CAREER : DIRECTION_OPTIONS_DEFAULT;
}

// Common categories for "what should we change?" after 2 declined decks — labels double as the
// sent value (natural enough on their own), so no separate `value` is needed.
const ASK_PREFERENCES_OPTIONS: QuickOption[] = [
  { label: 'A different domain or industry' },
  { label: 'A different seniority level or scope' },
  { label: 'More remote-friendly roles' },
];

// Quick categories for the no-resume guided intake's very first question.
const PROFILE_BUILD_INTRO_OPTIONS: QuickOption[] = [
  { label: 'Studying' },
  { label: 'Working' },
  { label: 'Between things / exploring' },
];

// Common reasons for declining a deck — the trailing option intentionally sends an empty string
// so handleRegenerate falls back to its no-reason path ("No, show me 3 different paths.") instead
// of treating "no specific reason" as a typed-out reason.
const REJECT_REASON_OPTIONS: QuickOption[] = [
  { label: 'Too technical or too senior for me' },
  { label: 'Wrong domain or industry' },
  { label: "Salary doesn't match my expectations" },
  { label: 'No specific reason — just show me different paths', value: '' },
];

// Shared request/response handling for the `/api/coach` endpoint — every action follows the
// same fetch -> parse JSON -> throw on non-ok shape; this was previously duplicated at every
// call site. Split into two pieces (rather than one do-it-all function) so a caller that needs
// to fire the request early and parse the result later (see handleSelectPath's roadmap fetch,
// run concurrently with the closing-message stream) can still reuse the parsing half.
function makeMessage(role: ChatMessage['role'], content: string): ChatMessage {
  return {
    id: Math.random().toString(),
    role,
    content,
    createdAt: new Date().toISOString(),
  };
}

function coachRequestInit(body: Record<string, unknown>): RequestInit {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...sessionHeaders() },
    body: JSON.stringify(body),
  };
}

async function parseCoachResponse<T>(response: Response): Promise<T> {
  const data = await response.json();
  if (!response.ok) {
    throw new ClientApiError(clientErrorFrom(data));
  }
  return data as T;
}

async function postCoach<T>(body: Record<string, unknown>): Promise<T> {
  const response = await fetch('/api/coach', coachRequestInit(body));
  return parseCoachResponse<T>(response);
}

/**
 * The same request, delivered in parts: `onEvent` gets each part as it is written (a path, the
 * plan's header, a phase) and the promise resolves with the final payload — the same shape the
 * JSON response has. A JSON answer (an error, a "not ready yet" gate) is handled exactly as
 * postCoach handles it.
 */
async function postCoachStream<T>(
  body: Record<string, unknown>,
  onEvent: (event: { type: string } & Record<string, unknown>) => void,
  signal?: AbortSignal
): Promise<T> {
  const response = await fetch('/api/coach', { ...coachRequestInit({ ...body, stream: true }), signal });
  if (!isNdjson(response)) return parseCoachResponse<T>(response);
  let final: T | null = null;
  await readNdjson(response, (event) => {
    if (event.type === 'final') {
      const { type: _type, ...payload } = event;
      void _type;
      final = payload as T;
    } else {
      onEvent(event);
    }
  });
  return final as T;
}

interface ChatWindowProps {
  initialProfile: Profile | null;
  initialOpener: AdaptiveQuestion | null;
  onReset: () => void;
  /**
   * Where the session starts:
   *   undefined  restore whatever is saved in this browser (the original behaviour)
   *   null       a NEW session — never overwritten by an older one still in storage, which is
   *              what used to happen when someone started a sample over a saved conversation
   *   a state    resume exactly this saved session (the caller already read it)
   */
  initialState?: ConversationState | null;
  /** Open on the conversation even when a plan exists — the /explore address. */
  startInConversation?: boolean;
  /** Keep the address in step with the face shown: /plan for the plan, /explore otherwise. */
  syncUrl?: boolean;
}

export default function ChatWindow({
  initialProfile,
  initialOpener,
  onReset,
  initialState,
  startInConversation = false,
  syncUrl = false,
}: ChatWindowProps) {
  const [state, setState] = useState<ConversationState>(() => {
    if (initialState) return initialState;
    // undefined: restore whatever this browser saved. Read here, while the first state is being
    // decided, rather than in a mount effect that rendered the default and then replaced it.
    // ChatWindow mounts only on the client (its caller waits for storage first), but the guard
    // keeps a server render harmless.
    if (initialState === undefined && typeof window !== 'undefined') {
      try {
        const parsed = JSON.parse(localStorage.getItem(STORAGE_KEYS.session) ?? 'null');
        if (parsed && parsed.profile && parsed.messages && parsed.messages.length > 0) return parsed;
      } catch (e) {
        console.error('Failed to restore session:', e);
      }
    }
    if (initialProfile && initialOpener) {
      return {
        ...INITIAL_STATE,
        stage: 'UNDERSTANDING',
        profile: initialProfile,
        signals: {
          ...INITIAL_STATE.signals,
          intentGuess: initialProfile.inferredPersona,
        },
        messages: [
          {
            id: 'opener',
            role: 'assistant',
            content: initialOpener.message,
            createdAt: new Date().toISOString(),
          },
        ],
        // Carries the opener's own profile-specific options (or null, e.g. when the opener had
        // to ask for the candidate's name instead) — see the DIRECTION_OPTIONS_DEFAULT comment
        // above for why this can't be a static panel.
        pendingTurnOptions: initialOpener.options
          ? { options: initialOpener.options, allowMultiple: initialOpener.allowMultiple }
          : null,
      };
    }

    // No resume available (or it had nothing useful) — build the profile via guided chat instead.
    return {
      ...INITIAL_STATE,
      stage: 'PROFILE_BUILDING',
      messages: [
        {
          id: 'no-resume-intro',
          role: 'assistant',
          content: "No worries if you do not have a resume. Starting out can be hard. Let's build your profile to get started.",
          createdAt: new Date().toISOString(),
        },
        {
          id: 'no-resume-q0',
          role: 'assistant',
          content: PROFILE_BUILD_INTRO_QUESTION,
          createdAt: new Date().toISOString(),
        },
      ],
      profileBuildQuestions: [PROFILE_BUILD_INTRO_QUESTION],
    };
  });

  const [inputValue, setInputValue] = useState('');
  const [isThinking, setIsThinking] = useState(false);
  /** The reply being streamed right now, if any — held back from the announcement until whole. */
  const [streamingId, setStreamingId] = useState<string | null>(null);
  /** Replies written during this visit, which type themselves out (restored ones appear whole). */
  const [liveIds, setLiveIds] = useState<ReadonlySet<string>>(() => new Set());
  const [isRoadmapLoading, setIsRoadmapLoading] = useState(false);
  // Distinct from isThinking: the deck wait is ~34s and gets a sized skeleton plus named steps,
  // where an ordinary turn (~8s) gets the typing bubble. Using one flag for both would mean
  // either a skeleton flashing for eight seconds or a bare dot animation for thirty-four.
  const [isRecommending, setIsRecommending] = useState(false);
  /** The deck while it is being written: the paths that have arrived so far. Display only; the
   * deck is committed to the session when the whole set is in and validated. */
  const [streamingPaths, setStreamingPaths] = useState<CareerPath[] | null>(null);
  /** Text typing out on screen: the complete deck / plan waits for these so it never replaces a
   * sentence mid-way (see lib/typewriter.ts). */
  const [deckTyping] = useState(createTypingGate);
  const [planTyping] = useState(createTypingGate);
  /** Whether the current deck arrived in parts (so the complete deck replaces it without a fade). */
  const [deckArrivedInParts, setDeckArrivedInParts] = useState(false);
  /** The plan while it is being written (header, then phases). Display only, like the deck. */
  const [streamingPlan, setStreamingPlan] = useState<StreamingPlan | null>(null);
  /** The plan for the deck's "Aim here" path, requested while the person reads the deck, so
   * choosing it — the path Hachi recommends most — opens its plan at once. */
  const prefetchRef = useRef<{
    title: string;
    controller: AbortController;
    promise: Promise<{ roadmap: Roadmap }>;
    /** Replays the plan's parts received so far into `listener` and passes it the rest as they
     * arrive — so choosing it mid-build shows what is already written and carries on live. */
    follow: (listener: (event: { type: string } & Record<string, unknown>) => void) => void;
  } | null>(null);
  const cancelPrefetch = () => {
    prefetchRef.current?.controller.abort();
    prefetchRef.current = null;
  };
  useEffect(() => () => cancelPrefetch(), []);
  /* Which face of the post-decision experience is showing. Not persisted: the ADDRESS says which
   * face to open (/plan or /explore), and coming back to a session with a plan lands on the
   * plan, which is the artifact, not on the transcript. */
  const [conversationOpen, setConversationOpen] = useState(startInConversation);

  /**
   * Switches face, and — when this session owns the address — records it as a history entry, so
   * Back from the plan returns to the conversation. pushState rather than a router navigation:
   * the App Router integrates it without remounting anything, so nothing in flight is dropped.
   */
  const showConversation = (open: boolean) => {
    setConversationOpen(open);
    if (!syncUrl) return;
    const target = open ? '/explore' : '/plan';
    if (window.location.pathname !== target) window.history.pushState(null, '', target);
  };

  const latestReply = [...state.messages].reverse().find((m) => m.role === 'assistant');
  const latestReplyAnnouncement =
    latestReply && latestReply.id !== streamingId && latestReply.content
      ? `Hachi said: ${latestReply.content.replace(/\*\*/g, '')}`
      : '';

  /* When the face changes (or the session first appears), the control that was focused has
   * usually just unmounted — "Ask Hachi", "Your plan", the intake's submit button — and focus
   * falls to <body>, so the next Tab starts again from the site header. Put it on the new
   * face's heading instead. Left alone when focus is already somewhere inside the page. */
  useEffect(() => {
    const scope = document.getElementById('main-content') ?? document.body;
    const active = document.activeElement;
    if (active && active !== document.body && scope.contains(active)) return;
    scope.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
  }, [conversationOpen]);

  // Back and Forward between the two faces.
  useEffect(() => {
    if (!syncUrl) return;
    const onPop = () => setConversationOpen(window.location.pathname !== '/plan');
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [syncUrl]);

  /** Which intake this session came through, for segmenting the funnel. Derived rather than
   * passed down: the sample flag already lives in session meta, and a profile-less session is
   * by definition the guided no-resume path. */
  const funnelPath: FunnelPath = currentSampleId()
    ? 'sample'
    : initialProfile
      ? 'own_resume'
      : 'no_resume';
  const [apiError, setApiError] = useState<ClientError | null>(null);
  // The operation to re-run when the user clicks Retry. Held in a ref rather than state
  // because it is a closure over the failed turn, not something the render depends on.
  const retryRef = useRef<(() => Promise<void>) | null>(null);
  const [canRetry, setCanRetry] = useState(false);
  // Which fictional sample profile backs this session, if any. Safe to read during the initial
  // render: ChatWindow only ever mounts after the landing screen hands off, so it is never
  // server-rendered and there is no hydration pass for a localStorage read to disagree with.
  const [sampleLabel] = useState<string | null>(() => findSampleProfile(currentSampleId())?.label ?? null);
  
  // For regeneration feedback — QuickOptions owns its own "Something else" text internally, so
  // this is just the gate for whether the reason panel is showing at all.
  const [showRejectReasonInput, setShowRejectReasonInput] = useState(false);

  // Countries detected on the resume, surfaced as quick-select options when ASK_COUNTRY fires.
  const [detectedCountries, setDetectedCountries] = useState<string[]>([]);

  // Every site below renders a <QuickOptions> panel. The options are SHORTCUTS, not a gate: the
  // main chat box stays live beside them, and anything typed there answers the same question
  // (handleSend routes by stage). It used to be disabled while a panel showed, under a
  // placeholder inviting the person to "tell me more" — a field that asked for typing and then
  // refused it. `anyQuickOptionsShowing` now only chooses the placeholder.
  const isFirstUnderstandingReply = state.stage === 'UNDERSTANDING' && state.understandingMessageCount === 0;
  // Only the no-resume transition reaches this with pendingTurnOptions still null (it stays on
  // the streaming free-text path) — the resume-upload opener already populated pendingTurnOptions
  // at init, so this static fallback must not also render and double up the options panels.
  const showDirectionOptions = isFirstUnderstandingReply && state.pendingTurnOptions === null;
  const showCountryOptions = state.stage === 'ASK_COUNTRY';
  const showProfileBuildIntroOptions = state.stage === 'PROFILE_BUILDING' && state.profileBuildStep === 0;
  const showAskPreferencesOptions = state.stage === 'ASK_PREFERENCES';
  const anyQuickOptionsShowing =
    showDirectionOptions || showCountryOptions || showProfileBuildIntroOptions || showAskPreferencesOptions ||
    state.pendingTurnOptions !== null;


  const messagesEndRef = useRef<HTMLDivElement>(null);
  /** The transcript's own scroll container. Scrolling is done on THIS element, never via
   * scrollIntoView — see scrollToBottom. */
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const lastScrollAtRef = useRef(0);
  const pendingScrollTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /**
   * Keeps the transcript pinned to the latest message — and nothing else.
   *
   * This used to call `messagesEndRef.current.scrollIntoView()`. That method scrolls EVERY
   * scrollable ancestor, including the document, so each new token dragged the whole page —
   * header, plan, everything — upward. Scrolling the container directly moves only the
   * transcript.
   *
   * It also no longer scrolls unconditionally. If the reader has scrolled up to re-read
   * something, yanking them back to the bottom on the next token is the rudest thing this
   * component could do, so a deliberate scroll away suspends autoscroll until they return.
   */
  const scrollToBottom = () => {
    const container = messagesContainerRef.current;
    if (!container) return;

    const distanceFromBottom = container.scrollHeight - container.scrollTop - container.clientHeight;
    const NEAR_BOTTOM_PX = 140;
    // Nothing overflows yet, or the reader has moved away on purpose.
    if (distanceFromBottom > NEAR_BOTTOM_PX) return;

    // scrollTo is not implemented in jsdom, and `scrollTop` is the universally supported
    // primitive underneath it — so the smooth version is used where it exists and the plain
    // assignment everywhere else.
    if (typeof container.scrollTo === 'function') {
      container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
    } else {
      container.scrollTop = container.scrollHeight;
    }
    lastScrollAtRef.current = Date.now();
  };

  // Throttled to at most once per 200ms — this effect's deps change on every streamed token
  // (each chunk produces a new `messages` array), and calling `scrollIntoView({behavior:'smooth'})`
  // on every single one fights its own in-progress animation for no visible benefit. A trailing
  // call is always scheduled, so the view still ends up following the latest content exactly
  // as before — it just updates at a capped rate during a fast stream instead of every token.
  useEffect(() => {
    const SCROLL_THROTTLE_MS = 200;
    const elapsed = Date.now() - lastScrollAtRef.current;

    if (pendingScrollTimeoutRef.current) {
      clearTimeout(pendingScrollTimeoutRef.current);
      pendingScrollTimeoutRef.current = null;
    }

    if (elapsed >= SCROLL_THROTTLE_MS) {
      scrollToBottom();
    } else {
      pendingScrollTimeoutRef.current = setTimeout(scrollToBottom, SCROLL_THROTTLE_MS - elapsed);
    }

    return () => {
      if (pendingScrollTimeoutRef.current) {
        clearTimeout(pendingScrollTimeoutRef.current);
      }
    };
  }, [state.messages, isThinking, state.currentPaths, showRejectReasonInput, state.roadmap, isRoadmapLoading]);

  /* Which deck and which roadmap have already been counted, so restoring a saved session (a
   * reload, a return visit) does not log deck_shown / roadmap_viewed again. Before this, one
   * test session logged deck_shown four times — once per reload. */
  // Restoring is not seeing them again: whatever the session starts with was already counted.
  const trackedDeckRef = useRef(state.deckCount ?? 0);
  const trackedRoadmapRef = useRef(state.roadmapVersion ?? 0);


  // Save to localStorage on state changes — debounced. `state` changes on every individual
  // streamed token (each chunk produces a new `messages` array), and a synchronous
  // JSON.stringify + localStorage.setItem of the whole conversation on every single token is
  // wasted main-thread work. Debouncing collapses a burst of updates into one write after a
  // short quiet period; a visibility/unload flush keeps the last few tokens from being lost if
  // the tab closes mid-burst.
  const latestStateRef = useRef(state);
  useEffect(() => {
    latestStateRef.current = state;
  }, [state]);

  useEffect(() => {
    if (!state.profile) return;
    const timeoutId = setTimeout(() => {
      localStorage.setItem(STORAGE_KEYS.session, JSON.stringify(state));
    }, 500);
    return () => clearTimeout(timeoutId);
  }, [state]);

  useEffect(() => {
    const flush = () => {
      if (latestStateRef.current.profile) {
        localStorage.setItem(STORAGE_KEYS.session, JSON.stringify(latestStateRef.current));
      }
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  /* -----------------------------------------------------------------------------------
   * Session-level latency (lib/journey.ts).
   *
   * Ended in an effect rather than where the response is parsed, because the number worth
   * having is "until the user could see it" and an effect runs after React has committed the
   * DOM. Ending it at the fetch would systematically under-report by however long rendering a
   * three-card deck or a full roadmap takes.
   *
   * endSpan is a no-op when the span never started, so a restored session — where the clock
   * belongs to a page load that no longer exists — reports nothing rather than a fiction.
   * --------------------------------------------------------------------------------- */
  useEffect(() => {
    if (state.currentPaths && state.currentPaths.length > 0 && state.deckCount > trackedDeckRef.current) {
      trackedDeckRef.current = state.deckCount;
      endSpan('intake_to_first_paths');
      track('deck_shown', { path: funnelPath });
    }
  }, [state.currentPaths, state.deckCount, funnelPath]);

  useEffect(() => {
    if (state.roadmap && state.roadmapVersion > trackedRoadmapRef.current) {
      trackedRoadmapRef.current = state.roadmapVersion;
      endSpan('lock_to_roadmap');
      track('roadmap_viewed', { path: funnelPath });
    }
  }, [state.roadmap, state.roadmapVersion, funnelPath]);

  const handleProfileBuildAnswer = async (textToSend: string) => {
    const userMessage: ChatMessage = makeMessage('user', textToSend);

    const updatedMessages = [...state.messages, userMessage];
    const updatedAnswers = [...state.profileBuildAnswers, textToSend.trim()];
    const questionsAskedSoFar = state.profileBuildQuestions;
    const nextStep = state.profileBuildStep + 1;
    const candidateAnswerCount = countCandidateAnswers(updatedMessages);
    setInputValue('');
    setState((prev) => ({ ...prev, pendingTurnOptions: null, candidateAnswerCount }));

    // The answer limit applies here too. It cannot be reached with 5 guided questions, but if
    // the intake ever grows, the session still ends instead of asking past the limit.
    if (candidateAnswerCount >= MAX_ANSWERS_BEFORE_DECLINE) {
      setApiError(null);
      setIsThinking(true);
      const attempt = () => closeForInsufficientInfo(updatedMessages, state.signals, null);
      try {
        await attempt();
      } catch (err) {
        failTurn(err, attempt);
      } finally {
        setIsThinking(false);
      }
      return;
    }

    // Middle 3 steps are turn-by-turn adaptive — ask the model for the next question given
    // everything answered so far, instead of indexing into a fixed script.
    if (nextStep >= 1 && nextStep <= 3) {
      setApiError(null);
      setIsThinking(true);
      setState((prev) => ({
        ...prev,
        profileBuildAnswers: updatedAnswers,
        messages: updatedMessages,
      }));

      const attempt = async () => {
          const qaPairs = questionsAskedSoFar.map((question, i) => ({ question, answer: updatedAnswers[i] }));
          // The first adaptive question is the session start for this flow — the server charges
          // the session-start quota for it (see app/api/coach/route.ts).
          const response = await fetch(
            '/api/coach',
            coachRequestInit({ action: 'next-profile-question', answers: qaPairs })
          );
          if (!response.ok) {
            throw new ClientApiError(clientErrorFrom(await response.json()));
          }

          const nextQuestion: { message: string; options?: string[] | null; allowMultiple: boolean; offTopic?: boolean } = await response.json();
          await revealIntoNewMessage(updatedMessages, nextQuestion.message);

          // Same hard boundary as postUnderstandingTurn below — the candidate tried to redirect
          // the conversation away from career coaching entirely, nextQuestion.message is already
          // the firm decline-and-close statement, so end the session instead of continuing the
          // guided intake.
          if (nextQuestion.offTopic) {
            setState((prev) => ({ ...prev, stage: 'CLOSED', pendingTurnOptions: null }));
            return;
          }

          setState((prev) => ({
            ...prev,
            profileBuildStep: nextStep,
            profileBuildQuestions: [...prev.profileBuildQuestions, nextQuestion.message],
            pendingTurnOptions: nextQuestion.options && nextQuestion.options.length > 0
              ? { options: nextQuestion.options, allowMultiple: nextQuestion.allowMultiple }
              : null,
          }));
      };

      try {
        await attempt();
      } catch (err) {
        failTurn(err, attempt);
      } finally {
        setIsThinking(false);
      }
      return;
    }

    // Closing region question is always static — never redundant, always needed, no API call.
    if (nextStep === PROFILE_BUILD_TOTAL_STEPS - 1) {
      const nextQuestionMessage: ChatMessage = makeMessage('assistant', PROFILE_BUILD_REGION_QUESTION);
      setState((prev) => ({
        ...prev,
        profileBuildStep: nextStep,
        profileBuildAnswers: updatedAnswers,
        profileBuildQuestions: [...prev.profileBuildQuestions, PROFILE_BUILD_REGION_QUESTION],
        messages: [...updatedMessages, nextQuestionMessage],
      }));
      return;
    }

    // All questions answered — build the profile, then continue exactly like the normal flow.
    setApiError(null);
    setIsThinking(true);
    setState((prev) => ({
      ...prev,
      profileBuildAnswers: updatedAnswers,
      messages: updatedMessages,
    }));

    const attempt = async () => {
        const buildData = await postCoach<{ profile: Profile }>(
          {
            action: 'build-profile',
            answers: questionsAskedSoFar.map((question, i) => ({
              question,
              answer: updatedAnswers[i],
            })),
          });

        const builtProfile: Profile = buildData.profile;
        const nextSignals: UserSignals = {
          ...state.signals,
          intentGuess: builtProfile.inferredPersona,
        };
        // Only claim a real picture when the answers produced one.
        const profileHasContent =
          builtProfile.skills.length > 0 || builtProfile.domains.length > 0 || Boolean(builtProfile.currentRole?.trim());
        const transitionMessage: ChatMessage = makeMessage(
          'assistant',
          profileHasContent
            ? "Perfect — that gives me a real picture of where you're starting from. A few quick questions, then I'll map out some paths for you."
            : "I don't have much to go on yet, so I'll ask a few simpler questions."
        );
        const messagesWithTransition = [...updatedMessages, transitionMessage];

        setState((prev) => ({
          ...prev,
          stage: 'UNDERSTANDING',
          profile: builtProfile,
          signals: nextSignals,
          understandingMessageCount: 0,
          messages: messagesWithTransition,
        }));

        // Built from the guided answers: the coach must never mention a resume.
        await streamCoachTurn(messagesWithTransition, { kind: 'understanding', profileSource: 'guided' }, nextSignals, builtProfile);
    };

    try {
      await attempt();
    } catch (err) {
      failTurn(err, attempt);
    } finally {
      setIsThinking(false);
    }
  };

  // Drains a streamed text Response into a single new assistant message, appended to
  // `messagesForTurn` and grown token-by-token in state. Returns the final accumulated text —
  // some callers (the guided-intake question flow) need the full text afterward, e.g. to track
  // it as part of `profileBuildQuestions`.
  const streamIntoNewMessage = async (
    messagesForTurn: ChatMessage[],
    response: Response
  ): Promise<string> => {
    const initialMessage: ChatMessage = makeMessage('assistant', '');
    const messageId = initialMessage.id;

    setState((prev) => ({
      ...prev,
      messages: [...messagesForTurn, initialMessage],
    }));

    const reader = response.body?.getReader();
    const decoder = new TextDecoder();
    let accumulatedContent = '';

    setStreamingId(messageId);
    setLiveIds((prev) => new Set(prev).add(messageId));
    try {
      if (reader) {
        // A failure here is a stream that died after the headers were already sent, so the
        // partial text is on screen. It is deliberately NOT cleared — the caller reports the
        // failure and offers a retry, leaving what Hachi managed to say visible.
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            accumulatedContent += decoder.decode(value);

            // The typing indicator is dismissed by the FIRST token, not by the end of the stream.
            // Previously every caller cleared isThinking only after awaiting this function, so the
            // bubble sat underneath a reply that was already visibly arriving — for the whole
            // stream. The point of streaming is that the wait ends when text appears; leaving a
            // "still thinking" indicator up through it gives that back.
            if (accumulatedContent) setIsThinking(false);

            setState((prev) => ({
              ...prev,
              messages: prev.messages.map((m) =>
                m.id === messageId ? { ...m, content: accumulatedContent } : m
              ),
            }));
          }
        } catch {
          throw new ClientApiError({
            code: 'UPSTREAM_ERROR',
            message:
              "Hachi's reply was cut off partway through. What you can see above is what came through — you can retry to get a complete answer.",
          });
        }
      }
    } finally {
      setStreamingId(null);
    }

    return accumulatedContent;
  };

  /**
   * Single exit for every failed operation in this component. Sets the typed error (so the UI
   * renders vetted copy for the code, never a raw message), records a retry closure when the
   * failure is one a retry could plausibly fix, and always clears the spinner — no code path
   * may leave it running.
   */
  const failTurn = (err: unknown, retry?: () => Promise<void>) => {
    const clientError = asClientError(err);
    console.error(`[${clientError.code}]`, err);
    // Every failure in this component funnels through here, so this is the one place that has
    // to record them. Rate limits and the daily budget get their own steps — they are not bugs,
    // they are the demo working as designed, and mixing them into client_error would hide both.
    track(
      clientError.code === 'RATE_LIMITED'
        ? 'rate_limited'
        : clientError.code === 'BUDGET_EXCEEDED'
          ? 'budget_exceeded'
          : 'client_error',
      { path: funnelPath, errorCode: clientError.code }
    );
    setApiError(clientError);
    const retryable = isRetryable(clientError.code) && Boolean(retry);
    retryRef.current = retryable ? retry! : null;
    setCanRetry(retryable);
    setIsThinking(false);
    setIsRoadmapLoading(false);
  };

  const handleRetry = async () => {
    const retry = retryRef.current;
    if (!retry) return;
    setApiError(null);
    setCanRetry(false);
    setIsThinking(true);
    try {
      await retry();
    } catch (err) {
      failTurn(err, retry);
    } finally {
      setIsThinking(false);
    }
  };

  // Posts a `chat` turn and streams the reply via streamIntoNewMessage. Always sends an
  // explicit `turn` so the server applies the right stage-specific instruction (it defaults to
  // 'understanding' if omitted, which would silently misroute closing/roadmap turns).
  const streamCoachTurn = async (
    messagesForTurn: ChatMessage[],
    turn: CoachTurn,
    signalsForTurn: UserSignals,
    // Defaults to the current state.profile — pass explicitly when calling right after a
    // setState that updated the profile, since that update hasn't landed in this closure yet.
    profileForTurn: Profile | null = state.profile
  ) => {
    const chatResponse = await fetch('/api/coach', coachRequestInit({
      action: 'chat',
      messages: messagesForTurn,
      profile: profileForTurn,
      signals: signalsForTurn,
      turn,
    }));

    if (!chatResponse.ok) {
      throw new ClientApiError(clientErrorFrom(await chatResponse.json()));
    }

    await streamIntoNewMessage(messagesForTurn, chatResponse);
  };

  // Reveals an already-known full string into a new assistant message via a fast chunked
  // update, instead of true token streaming — used for the structured (non-streaming)
  // AdaptiveQuestion turns below, so they still read as "the coach is typing" rather than the
  // whole message appearing at once. Mirrors streamIntoNewMessage's "create empty message, then
  // grow content" shape exactly, so ThinkingBubble hands off to it the same way either path.
  const revealIntoNewMessage = async (messagesForTurn: ChatMessage[], fullText: string): Promise<void> => {
    const initialMessage: ChatMessage = makeMessage('assistant', '');
    const messageId = initialMessage.id;

    setState((prev) => ({
      ...prev,
      messages: [...messagesForTurn, initialMessage],
    }));

    // The same pace as every other reply (lib/typewriter.ts, ~120 characters a second).
    const CHUNK_SIZE = 2;
    const CHUNK_DELAY_MS = 16;
    for (let i = 0; i < fullText.length; i += CHUNK_SIZE) {
      const revealed = fullText.slice(0, i + CHUNK_SIZE);
      setState((prev) => ({
        ...prev,
        messages: prev.messages.map((m) => (m.id === messageId ? { ...m, content: revealed } : m)),
      }));
      await new Promise((resolve) => setTimeout(resolve, CHUNK_DELAY_MS));
    }
    // Covers fullText.length === 0 and guarantees the final content is exactly fullText.
    setState((prev) => ({
      ...prev,
      messages: prev.messages.map((m) => (m.id === messageId ? { ...m, content: fullText } : m)),
    }));
  };

  // Posts an ongoing UNDERSTANDING-phase turn (every reply after the candidate's first) as a
  // structured, non-streaming call, reveals the question, then sets pendingTurnOptions from the
  // response so the right QuickOptions (single or multi-select, or none) renders next.
  const postUnderstandingTurn = async (
    messagesForTurn: ChatMessage[],
    signalsForTurn: UserSignals,
    profileForTurn: Profile | null = state.profile
  ) => {
    const response = await fetch('/api/coach', coachRequestInit({
      action: 'understanding-turn',
      messages: messagesForTurn,
      profile: profileForTurn,
      signals: signalsForTurn,
      // A guided (no-resume) candidate never hears the word "resume".
      profileSource: profileSourceOf(state),
    }));

    if (!response.ok) {
      throw new ClientApiError(clientErrorFrom(await response.json()));
    }

    const turn: { message: string; options?: string[] | null; allowMultiple: boolean; offTopic?: boolean } = await response.json();
    await revealIntoNewMessage(messagesForTurn, turn.message);
    // The candidate tried to redirect the conversation away from career coaching entirely (e.g.
    // asking for movie recommendations) — `turn.message` is already the firm decline-and-close
    // statement, so end the session here rather than offering more quick-pick options to type
    // into, which would imply the conversation is still open.
    if (turn.offTopic) {
      setState((prev) => ({ ...prev, stage: 'CLOSED', pendingTurnOptions: null }));
      return;
    }
    setState((prev) => ({
      ...prev,
      pendingTurnOptions: turn.options && turn.options.length > 0 ? { options: turn.options, allowMultiple: turn.allowMultiple } : null,
    }));
  };

  /** Ends the session with the insufficient_info closing: the candidate has given nothing Hachi
   * could build paths from, so it says so and stops asking. */
  const closeForInsufficientInfo = async (
    messagesSoFar: ChatMessage[],
    signalsForTurn: UserSignals,
    profileForTurn: Profile | null = state.profile
  ) => {
    setState((prev) => ({ ...prev, stage: 'CLOSED', pendingTurnOptions: null, messages: messagesSoFar }));
    await streamCoachTurn(messagesSoFar, { kind: 'insufficient_info' }, signalsForTurn, profileForTurn);
  };

  // Calls the `recommend` action and handles every shape it can return: a real deck, `notReady`
  // (the server's readiness gate disagrees even though the client thought it was time), or
  // `needsCountry` (the resume spans multiple countries and the market isn't confirmed yet).
  // Centralized so every caller (initial recommend, regenerate) gets the same non-crashing handling.
  const runRecommendFlow = async (
    messagesSoFar: ChatMessage[],
    signalsForRecommend: UserSignals,
    // answerCount: the candidate's answers so far, passed only before the first deck. At the
    // limit, a refusal ends the session instead of asking again. One country question is still
    // allowed past it (answer 11): that candidate has given enough, only the market is missing.
    options?: { changeRequests?: string; transitionMessage?: string; answerCount?: number }
  ) => {
    cancelPrefetch();
    setDeckArrivedInParts(false);
    deckTyping.reset();
    setIsRecommending(true);
    let recommendData: {
      needsCountry?: boolean;
      detectedCountries?: string[];
      notReady?: boolean;
      paths?: CareerPath[];
    };
    try {
      recommendData = await postCoachStream<{
      needsCountry?: boolean;
      detectedCountries?: string[];
      notReady?: boolean;
      paths?: CareerPath[];
    }>(
      {
        action: 'recommend',
        profile: state.profile,
        signals: signalsForRecommend,
        shownPaths: state.shownPaths,
        rejectedDirections: signalsForRecommend.rejectedDirections,
        changeRequests: options?.changeRequests,
      },
      // Each path as it is written, so the deck fills in rather than appearing all at once.
      (event) => {
        if (event.type === 'path') {
          deckTyping.pending();
          setDeckArrivedInParts(true);
          setStreamingPaths((prev) => [...(prev ?? []), event.path as CareerPath]);
        }
      });
      // Let the last path finish typing before the complete deck takes its place.
      await deckTyping.wait();
    } finally {
      // Cleared however the call ends — the skeleton must never outlive the request that
      // justified it, including on the error paths handled by the caller.
      setIsRecommending(false);
      setStreamingPaths(null);
    }

    const answerCount = options?.answerCount;

    if (recommendData.needsCountry && answerCount !== undefined && answerCount > MAX_ANSWERS_BEFORE_DECLINE) {
      await closeForInsufficientInfo(messagesSoFar, signalsForRecommend);
      return;
    }

    if (recommendData.needsCountry) {
      setDetectedCountries(recommendData.detectedCountries ?? []);
      setState((prev) => ({ ...prev, stage: 'ASK_COUNTRY', messages: messagesSoFar }));
      await streamCoachTurn(
        messagesSoFar,
        { kind: 'ask_country', detectedCountries: recommendData.detectedCountries ?? [] },
        signalsForRecommend
      );
      return;
    }

    if (recommendData.notReady && answerCount !== undefined && answerCount >= MAX_ANSWERS_BEFORE_DECLINE) {
      await closeForInsufficientInfo(messagesSoFar, signalsForRecommend);
      return;
    }

    if (recommendData.notReady) {
      setState((prev) => ({ ...prev, stage: 'UNDERSTANDING', messages: messagesSoFar }));
      await postUnderstandingTurn(messagesSoFar, signalsForRecommend);
      return;
    }

    // Reached only once needsCountry/notReady have been ruled out above — route.ts's contract
    // guarantees `paths` is present in every other case. `options.transitionMessage` (e.g. "Got
    // it, let me compile three paths...") is only ever added to the chat HERE, once paths are
    // actually in hand — never optimistically before this call, since `notReady` above can still
    // bounce back to another question, and showing "let me compile your paths" right before
    // asking yet another question is exactly the confusing, repeated-message bug this avoids.
    const newPaths: CareerPath[] = recommendData.paths!;
    const newPathTitles = newPaths.map((p) => p.title);
    const messagesWithAck = options?.transitionMessage
      ? [...messagesSoFar, makeMessage('assistant', options.transitionMessage)]
      : messagesSoFar;
    const coachRecMessage: ChatMessage = makeMessage(
      'assistant',
      "Here are **3 customized career directions** built from your background and priorities. Review them below. Tell me which one makes sense to explore, or let's pivot if they're off."
    );

    setState((prev) => ({
      ...prev,
      stage: 'RECOMMENDING',
      signals: signalsForRecommend,
      currentPaths: newPaths,
      selectedPathIndex: null,
      shownPaths: Array.from(new Set([...prev.shownPaths, ...newPathTitles])),
      deckCount: prev.deckCount + 1,
      changeRequests: null,
      messages: [...messagesWithAck, coachRecMessage],
    }));

    // While the person reads the deck, build the plan for the path Hachi points at most. One
    // extra plan per deck; choosing it then opens its plan at once. Any other path is built,
    // streamed, when chosen. Same inputs the lock-in request will send.
    const aimHere = newPaths.find((p) => p.tier === 'realistic');
    if (aimHere && state.profile) {
      const controller = new AbortController();
      const received: ({ type: string } & Record<string, unknown>)[] = [];
      let listener: ((event: { type: string } & Record<string, unknown>) => void) | null = null;
      const promise = postCoachStream<{ roadmap: Roadmap }>(
        { action: 'roadmap', profile: state.profile, chosenPath: aimHere, signals: signalsForRecommend },
        (event) => {
          received.push(event);
          listener?.(event);
        },
        controller.signal
      );
      promise.catch(() => {});
      prefetchRef.current = {
        title: aimHere.title,
        controller,
        promise,
        follow: (next) => {
          received.forEach(next);
          listener = next;
        },
      };
    }
  };

  // The candidate has declined 2 full decks and just answered "what would you change" —
  // this raw text IS the changeRequests payload, not something to run through analyzeSignals.
  const handleAskPreferencesAnswer = async (textToSend: string) => {
    setApiError(null);
    const userMessage: ChatMessage = makeMessage('user', textToSend);
    const updatedMessages = [...state.messages, userMessage];
    setInputValue('');
    setIsThinking(true);
    setState((prev) => ({
      ...prev,
      changeRequests: textToSend,
      messages: updatedMessages,
    }));

    const attempt = async () => {
        await runRecommendFlow(updatedMessages, state.signals, { changeRequests: textToSend });
    };

    try {
      await attempt();
    } catch (err) {
      failTurn(err, attempt);
    } finally {
      setIsThinking(false);
    }
  };

  /**
   * One user turn, from a transcript that already ends with the person's message: analyze, then
   * decline / recommend / ask the next question. Shared by handleSend (which appends the
   * message first) and by recovery (where the message was saved but the reply never arrived).
   */
  const runUserTurn = async (updatedMessages: ChatMessage[]) => {
    // The branch decision below (decline / recommend / continue) depends on this result,
    // so it's awaited before anything else.
    const analyzeData = await postCoach<{ signals: UserSignals }>({
      action: 'analyze',
      messages: updatedMessages,
      signals: state.signals,
      // The profile lets analyzeSignals look up an answer the candidate says is in their resume.
      profile: state.profile,
      profileSource: profileSourceOf(state),
    });
    const nextSignals = analyzeData.signals || state.signals;

    // Every answer before the first deck counts toward the hard limit, the guided intake's
    // included. Once a deck has been shown the limit no longer applies.
    const candidateAnswerCount = countCandidateAnswers(updatedMessages);
    const answerCountForLimit = state.shownPaths.length === 0 ? candidateAnswerCount : undefined;

    // The candidate just answered "which country?" — re-attempt recommend with the
    // (possibly now-populated) country; runRecommendFlow re-checks needsCountry server-side
    // and either proceeds or re-asks, so there's no separate "still ambiguous" branch needed here.
    if (state.stage === 'ASK_COUNTRY') {
      setState((prev) => ({ ...prev, signals: nextSignals, messages: updatedMessages, candidateAnswerCount: answerCountForLimit ?? prev.candidateAnswerCount }));
      await runRecommendFlow(updatedMessages, nextSignals, { answerCount: answerCountForLimit });
      setIsThinking(false);
      return;
    }

    // Count user messages sent since entering the UNDERSTANDING phase
    // (not the raw message array length, since guided profile-building turns precede it)
    const understandingMessageCount = state.understandingMessageCount + 1;
    // Decided in code: a turn that added no new skill, domain, motivation, constraint or country,
    // and was not answered from the resume, extends the streak, whatever the model said about it
    // (a rude or gibberish reply included).
    const noUsefulInfoStreak = nextNoUsefulInfoStreak(state.noUsefulInfoStreak, state.signals, nextSignals);
    const reachedAnswerLimit =
      answerCountForLimit !== undefined && answerCountForLimit >= MAX_ANSWERS_BEFORE_DECLINE;

    setState((prev) => ({
      ...prev,
      signals: nextSignals,
      noUsefulInfoStreak,
      // Frozen once a deck has been shown: it counts answers before the first paths only.
      candidateAnswerCount: answerCountForLimit ?? prev.candidateAnswerCount,
    }));

    // Only before the first deck: once paths have been shown, short replies like "ok" or
    // "thanks" are normal and must never end the session.
    const shouldDecline =
      state.stage === 'UNDERSTANDING' &&
      state.shownPaths.length === 0 &&
      noUsefulInfoStreak >= NOTHING_NEW_DECLINE_STREAK;
    // At the answer limit, make one last attempt: the server either recommends or refuses, and a
    // refusal now ends the session (see runRecommendFlow) instead of asking again.
    const shouldRecommend =
      state.stage === 'UNDERSTANDING' &&
      !shouldDecline &&
      ((understandingMessageCount >= MIN_UNDERSTANDING_TURNS && nextSignals.readyForRecommendation) ||
        understandingMessageCount >= MAX_UNDERSTANDING_TURNS ||
        reachedAnswerLimit);

    // NOTHING_NEW_DECLINE_STREAK answers in a row added nothing new — stop probing and close
    // honestly instead of fabricating a recommendation from nothing.
    if (shouldDecline) {
      setState((prev) => ({ ...prev, understandingMessageCount }));
      await closeForInsufficientInfo(updatedMessages, nextSignals);
      setIsThinking(false);
    } else if (shouldRecommend) {
      setState((prev) => ({
        ...prev,
        understandingMessageCount,
        messages: updatedMessages,
      }));

      await runRecommendFlow(updatedMessages, nextSignals, {
        transitionMessage: "Got it. Let me compile three career paths tailored specifically to what we've discussed...",
        answerCount: answerCountForLimit,
      });
      setIsThinking(false);
    } else {
      // A roadmap follow-up gets its own non-onboarding instruction; it stays free-text/
      // streamed (post-roadmap "stay and iterate" chat is open-ended by design). Every other
      // ongoing UNDERSTANDING turn uses the structured, options-generating path instead.
      setState((prev) => ({ ...prev, understandingMessageCount }));

      if (state.stage === 'ROADMAP' && state.chosenPath && state.roadmap) {
        await streamCoachTurn(
          updatedMessages,
          { kind: 'roadmap_followup', chosenPath: state.chosenPath, roadmap: state.roadmap },
          nextSignals
        );
      } else {
        await postUnderstandingTurn(updatedMessages, nextSignals);
      }
      setIsThinking(false);
    }
  };

  const handleSend = async (textToSend: string) => {
    if (!textToSend.trim() || isThinking) return;

    if (state.stage === 'PROFILE_BUILDING') {
      await handleProfileBuildAnswer(textToSend);
      return;
    }

    if (state.stage === 'ASK_PREFERENCES') {
      await handleAskPreferencesAnswer(textToSend);
      return;
    }

    setApiError(null);
    const userMessage: ChatMessage = makeMessage('user', textToSend);

    const updatedMessages = [...state.messages, userMessage];
    setState((prev) => ({
      ...prev,
      messages: updatedMessages,
      pendingTurnOptions: null,
    }));
    setInputValue('');
    setIsThinking(true);

    // Turn counting starts at the first message the candidate sends, not at the opener, so
    // "how many turns before they drop off" measures their effort rather than the coach's.
    const turnNumber = state.understandingMessageCount + 1;
    track(turnNumber === 1 ? 'first_coach_message' : 'chat_turn', {
      path: funnelPath,
      turn: turnNumber,
    });

    const attempt = () => runUserTurn(updatedMessages);

    // Retrying re-runs the same turn from the user's message. Any assistant text the
    // failed attempt produced is dropped first, so a cut-off reply is replaced rather
    // than left sitting above its own replacement.
    const retryTurn = async () => {
      setState((prev) => ({ ...prev, messages: prev.messages.slice(0, updatedMessages.length) }));
      await attempt();
    };

    try {
      await attempt();
    } catch (err) {
      failTurn(err, retryTurn);
    }
  };

  const handleRegenerate = async (reason: string = '') => {
    setApiError(null);
    setIsThinking(true);
    setShowRejectReasonInput(false);

    const updatedSignals = { ...state.signals };

    // If they gave a rejection reason, capture it into rejectedDirections
    if (reason.trim()) {
      updatedSignals.rejectedDirections = [
        ...updatedSignals.rejectedDirections,
        reason.trim(),
      ];
    }

    // Add a system-like text to conversational history representing the decline
    const userDeclineMessage: ChatMessage = makeMessage(
      'user',
      reason.trim() ? `No, show me something else. Reason: ${reason.trim()}` : 'No, show me 3 different paths.'
    );

    setState((prev) => ({
      ...prev,
      signals: updatedSignals,
      messages: [...prev.messages, userDeclineMessage],
      currentPaths: null,
    }));

    const nextMessages = [...state.messages, userDeclineMessage];

    const attempt = async () => {
        await runRecommendFlow(nextMessages, updatedSignals);
    };

    try {
      await attempt();
    } catch (err) {
      failTurn(err, attempt);
    } finally {
      setIsThinking(false);
    }
  };

  // The candidate has now declined 2 full decks — per the deck-aware ladder, stop reshuffling
  // blindly and have the coach ask conversationally what they'd change before a tailored 3rd deck.
  const handleAskPreferences = async () => {
    setApiError(null);
    setIsThinking(true);

    const declineMessage: ChatMessage = makeMessage('user', 'No, show me something else.');
    const nextMessages = [...state.messages, declineMessage];

    setState((prev) => ({
      ...prev,
      stage: 'ASK_PREFERENCES',
      currentPaths: null,
      selectedPathIndex: null,
      messages: nextMessages,
    }));

    const attempt = async () => {
        await streamCoachTurn(nextMessages, { kind: 'ask_preferences' }, state.signals);
    };

    try {
      await attempt();
    } catch (err) {
      failTurn(err, attempt);
    } finally {
      setIsThinking(false);
    }
  };

  /** The plan's parts as they are written: its header, then each phase. */
  const onPlanEvent = (event: { type: string } & Record<string, unknown>) => {
    if (event.type === 'header' || event.type === 'phase') planTyping.pending();
    if (event.type === 'header') {
      setStreamingPlan((prev) => ({ header: event.header as StreamingPlan['header'], phases: prev?.phases ?? [] }));
    } else if (event.type === 'phase') {
      setStreamingPlan((prev) => ({ header: prev?.header ?? null, phases: [...(prev?.phases ?? []), event.phase as Roadmap['phases'][number]] }));
    }
  };

  const handleSelectPath = async (path: CareerPath) => {
    setApiError(null);
    setIsThinking(true);
    startSpan('lock_to_roadmap');
    track('path_locked', { path: funnelPath });

    const selectMessage: ChatMessage = makeMessage('user', `I've chosen: ${path.title}`);

    const nextMessages = [...state.messages, selectMessage];

    setState((prev) => ({
      ...prev,
      stage: 'ROADMAP',
      chosenPath: path,
      currentPaths: null,
      selectedPathIndex: null,
      messages: nextMessages,
    }));

    // Fire the roadmap request now — it only needs profile/chosenPath/signals, all already
    // known, so it does not depend on the closing-message stream below. Starting it here and
    // awaiting it after the stream makes wall-clock time max(stream, roadmap) rather than their
    // sum, without changing the visible loading sequence.
    //
    // The two are INDEPENDENT, and the error handling has to say so. Previously both lived in
    // one try block: if the stream threw, control jumped to catch and `roadmapPromise` was
    // never awaited — an unhandled rejection, and a roadmap that had already been generated and
    // paid for was silently discarded. Each outcome is now settled on its own.
    const streamPlan = () =>
      postCoachStream<{ roadmap: Roadmap }>(
        { action: 'roadmap', profile: state.profile, chosenPath: path, signals: state.signals },
        onPlanEvent
      );
    // The "Aim here" plan may already be built (or on its way) from the prefetch. If it fails,
    // fall back to building it now; any other path's prefetch is no longer needed.
    planTyping.reset();
    const prefetched = prefetchRef.current?.title === path.title ? prefetchRef.current : null;
    if (!prefetched) cancelPrefetch();
    prefetchRef.current = null;
    if (prefetched) {
      // Whatever of the plan is already written appears at once; the rest follows live.
      setStreamingPlan(null);
      prefetched.follow(onPlanEvent);
    }
    const roadmapPromise = prefetched ? prefetched.promise.catch(() => streamPlan()) : streamPlan();

    // Attached immediately so a rejection that happens while the stream is still running is
    // never unhandled. The real result is still read below; this only marks it as observed.
    roadmapPromise.catch(() => {});

    let streamError: unknown = null;
    try {
      await streamCoachTurn(nextMessages, { kind: 'path_locked', chosenPath: path }, state.signals);
    } catch (err) {
      streamError = err;
    }

    setIsThinking(false);
    setIsRoadmapLoading(true);

    let roadmapError: unknown = null;
    try {
      const roadmapData = await roadmapPromise;
      // Let the preview finish typing before the full plan opens.
      await planTyping.wait();
      setStreamingPlan(null);
      setState((prev) => ({
        ...prev,
        roadmap: roadmapData.roadmap,
        roadmapVersion: prev.roadmapVersion + 1,
        roadmapPanelOpen: false,
      }));
      // The plan is the point of everything before it: show it, at its own address.
      showConversation(false);
    } catch (err) {
      roadmapError = err;
      setStreamingPlan(null);
    }

    setIsThinking(false);
    setIsRoadmapLoading(false);

    // Report a failure only after both have settled, and only for the half that actually
    // failed. A closing reflection that did not arrive is not a reason to withhold a roadmap
    // that did — the roadmap is the more valuable of the two, and the user has already paid the
    // wait for it.
    if (roadmapError) {
      failTurn(roadmapError);
    } else if (streamError) {
      failTurn(streamError);
    }
  };

  const handleUpdateRoadmap = async (feedback: string) => {
    if (!feedback.trim() || !state.chosenPath) return;
    setApiError(null);

    const feedbackMessage: ChatMessage = makeMessage('user', `Adjust the roadmap: ${feedback.trim()}`);

    const submittedFeedback = feedback.trim();
    setIsRoadmapLoading(true);
    setState((prev) => ({
      ...prev,
      messages: [...prev.messages, feedbackMessage],
    }));

    try {
      const roadmapData = await postCoach<{ roadmap: Roadmap }>(
        {
          action: 'roadmap',
          profile: state.profile,
          chosenPath: state.chosenPath,
          signals: state.signals,
          feedback: submittedFeedback,
        });

      setState((prev) => ({
        ...prev,
        roadmap: roadmapData.roadmap,
        roadmapVersion: prev.roadmapVersion + 1,
      }));
    } catch (err) {
      failTurn(err, () => handleUpdateRoadmap(submittedFeedback));
    } finally {
      setIsRoadmapLoading(false);
    }
  };

  /* -----------------------------------------------------------------------------------
   * Recovering work that never arrived.
   *
   * Every long wait here is one request, and its result exists only in this page's memory until
   * it lands. Reload the page, or let a phone discard the tab, during the ~30 s plan build and
   * the saved session says "plan" with no plan in it — no loader, no retry, nothing to press.
   * The same is true of a reply or a deck that was in flight.
   *
   * Nothing is resumed server-side (that would need a job store). Instead the saved state is
   * read for what is missing, and the same request is offered again. Derived, not stored:
   * when nothing is in flight and the transcript is waiting on Hachi, something was lost.
   * --------------------------------------------------------------------------------- */
  const lastMessage = state.messages[state.messages.length - 1];
  const interruption: 'plan' | 'reply' | null =
    isThinking || isRecommending || isRoadmapLoading
      ? null
      : state.stage === 'ROADMAP' && state.chosenPath && !state.roadmap
        // Shown even beside an error: a failed plan build after locking in had no retry at all.
        ? 'plan'
        : lastMessage?.role === 'user' &&
            !apiError &&
            state.currentPaths === null &&
            (['UNDERSTANDING', 'ASK_COUNTRY', 'ASK_PREFERENCES', 'RECOMMENDING'] as const).includes(
              state.stage as 'UNDERSTANDING'
            )
          ? 'reply'
          : null;

  /** Builds the plan for the path already chosen — the request lock-in makes, made again. */
  const handleBuildPlan = async () => {
    if (!state.chosenPath) return;
    setApiError(null);
    setIsRoadmapLoading(true);

    const attempt = async () => {
      setStreamingPlan(null);
      planTyping.reset();
      const roadmapData = await postCoachStream<{ roadmap: Roadmap }>(
        { action: 'roadmap', profile: state.profile, chosenPath: state.chosenPath, signals: state.signals },
        onPlanEvent
      )
        // Let the preview finish typing before the full plan opens.
        .then(async (data) => {
          await planTyping.wait();
          return data;
        })
        .finally(() => setStreamingPlan(null));
      setState((prev) => ({
        ...prev,
        roadmap: roadmapData.roadmap,
        roadmapVersion: prev.roadmapVersion + 1,
        roadmapPanelOpen: false,
      }));
      showConversation(false);
    };

    try {
      await attempt();
    } catch (err) {
      failTurn(err, async () => {
        setIsRoadmapLoading(true);
        try {
          await attempt();
        } finally {
          setIsRoadmapLoading(false);
        }
      });
    } finally {
      setIsRoadmapLoading(false);
    }
  };

  /** Answers the person's last message, which was saved before its reply was lost. */
  const handleGetReply = async () => {
    setApiError(null);
    setIsThinking(true);
    const messages = state.messages;

    const attempt = async () => {
      if (state.stage === 'ASK_PREFERENCES') {
        // The saved answer is the change request itself, exactly as handleAskPreferencesAnswer sends it.
        await runRecommendFlow(messages, state.signals, {
          changeRequests: state.changeRequests ?? messages[messages.length - 1].content,
        });
        return;
      }
      if (state.stage === 'RECOMMENDING') {
        // A "show me different paths" whose new deck never arrived.
        await runRecommendFlow(messages, state.signals);
        return;
      }
      await runUserTurn(messages);
    };

    try {
      await attempt();
    } catch (err) {
      failTurn(err, attempt);
    } finally {
      setIsThinking(false);
    }
  };

  const handleEndSession = () => {
    setState((prev) => ({ ...prev, stage: 'CLOSED' }));
  };

  const handleRejectAll = async () => {
    cancelPrefetch();
    setApiError(null);
    setIsThinking(true);

    const rejectAllMessage: ChatMessage = makeMessage('user', 'I decline all options.');

    const nextMessages = [...state.messages, rejectAllMessage];

    setState((prev) => ({
      ...prev,
      stage: 'CLOSED',
      chosenPath: null,
      currentPaths: null,
      selectedPathIndex: null,
      messages: nextMessages,
    }));

    try {
      await streamCoachTurn(nextMessages, { kind: 'rejected_all_final' }, state.signals);
    } catch (err) {
      failTurn(err);
    } finally {
      setIsThinking(false);
    }
  };

  /** Where the "start over" confirmation is showing, beside whichever button asked for it. */
  const [confirmingReset, setConfirmingReset] = useState<null | 'header' | 'footer'>(null);

  /**
   * Starting over destroys the conversation, the paths and any plan with its marked progress,
   * so it is confirmed first. The one exception is a session that already ended with nothing
   * to keep (declined, or closed off-topic): there, asking again would only be friction.
   */
  const requestReset = (where: 'header' | 'footer') => {
    const hasSomethingToLose = Boolean(state.roadmap) || state.shownPaths.length > 0 || state.stage !== 'CLOSED';
    if (!hasSomethingToLose) {
      handleResetSession();
      return;
    }
    setConfirmingReset(where);
  };

  const handleResetSession = () => {
    cancelPrefetch();
    localStorage.removeItem(STORAGE_KEYS.session);
    // Plan marks live under their own keys. Left behind, a new session's first plan (version 1
    // again) would open showing the previous session's ticks.
    try {
      clearPlanProgress(localStorage);
    } catch {
      /* storage unavailable — nothing was stored either */
    }
    // The resume text carried over to the review surface is part of "start over" too. Without
    // this, /privacy's claim that reset clears it would be false — and the review page would
    // still be holding the resume of a session the user just wiped.
    clearStashedResumeText();
    // A reset ends the session being measured — mint a new id so the next conversation's
    // cost isn't aggregated onto this one's.
    startNewSession();
    onReset();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend(inputValue);
    }
  };

  /* Once a roadmap exists the user is in DECISION -> PLAN -> ACTION, not in a chat. The plan
   * becomes the page and the conversation becomes a drawer behind one button — it is still
   * there, still complete, still the evidence for everything on screen, but it no longer
   * competes with the thing the user came back for. */
  const hasPlan = Boolean(state.roadmap && state.chosenPath);

  /* Hachi's closing reflection — the reply to "I've chosen: …" — belongs with the plan it is
   * about. It streamed into the conversation while the plan was being built, and then the plan
   * replaced the conversation, so the most personal thing Hachi said was the least seen. It stays
   * in the transcript too; the plan shows it. */
  let closingNote: string | null = null;
  for (let i = state.messages.length - 1; i >= 0; i--) {
    const message = state.messages[i];
    if (message.role === 'user' && message.content.startsWith("I've chosen:")) {
      closingNote = state.messages.slice(i + 1).find((m) => m.role === 'assistant' && m.content.trim())?.content ?? null;
      break;
    }
  }

  if (hasPlan && !conversationOpen) {
    return (
      <div className="flex flex-1 flex-col bg-paper animate-fade-in">
        <PlanStages />

        {/* Failures still happen on this screen — a closing reflection that died, an adjust
            request that timed out. Without this they would be set in state and never rendered,
            because the plan view is not the chat view. Found by a test, not by looking. */}
        {apiError && (
          <div className="mx-auto w-full max-w-3xl px-5 pt-5 sm:px-8">
            {isDemoLimit(apiError.code) ? (
              <DemoLimitNotice
                code={apiError.code as 'BUDGET_EXCEEDED' | 'RATE_LIMITED'}
                retryAfterSeconds={apiError.retryAfterSeconds}
              />
            ) : (
              <div role="alert" className="flex items-start gap-3 rounded-sheet border border-state-critical/40 bg-state-critical-tint p-4 text-state-critical">
                <AlertTriangle className="mt-0.5 h-5 w-5 flex-shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{apiError.message}</p>
                  {canRetry && (
                    <button
                      type="button"
                      onClick={handleRetry}
                      className="mt-3 rounded-control border border-state-critical/40 bg-surface px-3.5 py-1.5 text-sm font-semibold text-state-critical transition-colors hover:bg-state-critical-tint"
                    >
                      Try again
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="flex-1 overflow-y-auto">
          <CareerPlan
            profile={state.profile}
            chosenPath={state.chosenPath!}
            roadmap={state.roadmap!}
            roadmapVersion={state.roadmapVersion}
            closingNote={closingNote}
            onAdjust={handleUpdateRoadmap}
            isAdjusting={isRoadmapLoading}
            onAskHachi={() => showConversation(true)}
          />
        </div>

        {/* The assistant, always one tap away. */}
        <button
          type="button"
          onClick={() => showConversation(true)}
          className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 rounded-full bg-ink px-5 py-3 text-[15px] font-semibold text-paper shadow-overlay transition-transform duration-150 hover:-translate-y-px focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi focus-visible:ring-offset-2"
        >
          <HachiMark size={17} weight={1.6} className="text-paper" />
          Ask Hachi
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col flex-1 min-h-0 w-full bg-paper animate-fade-in">
      {/* The session bar: one quiet line under the site header. It used to be a second header —
          pills for the persona guess, the review link and the sample flag, plus a bordered
          button — stacked under the first, ~125px of chrome before the conversation began.
          With a plan, the way back to it leads the same line rather than adding a second bar. */}
      <div className="flex min-h-11 flex-shrink-0 items-center justify-between gap-3 border-b border-border-soft px-4 py-1.5 sm:px-6">
        <div className="flex min-w-0 items-center gap-2">
          {hasPlan && (
            <button
              type="button"
              onClick={() => showConversation(false)}
              aria-label="Back to your plan"
              className="-ml-2 inline-flex min-h-8 flex-shrink-0 items-center gap-1.5 rounded-control px-2 text-small font-semibold text-ink transition-colors hover:text-hachi focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi"
            >
              <span aria-hidden="true">‹</span>
              Your plan
            </button>
          )}
          <p className="min-w-0 truncate text-small text-ink-muted">
            <span className="font-semibold text-ink">{state.profile?.name ? `${state.profile.name}’s session` : 'Your session'}</span>
            {/* Persistent for the whole session: nothing here is a real person's career, and a
                reviewer should never have to wonder whether it is. */}
            {sampleLabel && (
              <span title={`Fictional sample profile: ${sampleLabel}`}>
                {' · '}
                <FlaskConical aria-hidden="true" className="mb-0.5 inline h-3.5 w-3.5" /> Fictional sample
              </span>
            )}
          </p>
        </div>
        <div className="flex flex-shrink-0 items-center gap-1 sm:gap-3">
          <Link
            href="/review"
            className="hidden min-h-8 items-center rounded-control px-2 text-small font-semibold text-ink-muted transition-colors hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi sm:inline-flex"
          >
            Review this resume
          </Link>
          <button
            type="button"
            onClick={() => requestReset('header')}
            aria-expanded={confirmingReset === 'header'}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-control px-2 text-small font-semibold text-ink-muted transition-colors hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi"
          >
            <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
            {/* "Start over" is also what /privacy calls this control. */}
            <span>Start over</span>
          </button>
        </div>
      </div>

      {confirmingReset === 'header' && (
        <ResetConfirm
          hasPlan={Boolean(state.roadmap)}
          hasPaths={state.shownPaths.length > 0}
          onConfirm={handleResetSession}
          onCancel={() => setConfirmingReset(null)}
        />
      )}

      {/* Body: the chat column. The plan used to dock beside it here as a second, older copy
          of the plan view; it is now one tap away instead, in the session bar and the card below. */}
      <div className="flex flex-1 min-h-0 w-full overflow-hidden">
      <div className="flex flex-col flex-1 min-w-0 min-h-0">

      {/* Messages Feed Area */}
      <div ref={messagesContainerRef} className="flex-1 overflow-y-auto px-6 py-4">
      <div className="max-w-4xl mx-auto w-full space-y-4">
        {/* The conversation's heading, for heading navigation and as the place focus lands when
            this face opens. Not shown: the session bar above already says whose session it is. */}
        <h1 tabIndex={-1} className="sr-only">Your conversation with Hachi</h1>
        {/* Hachi's newest reply, read out once it is whole. Without this a screen reader heard
            "Hachi is typing", then nothing, and had to go looking for the answer. Text already
            present when the page loads is not announced, so restoring a session stays quiet. */}
        <div className="sr-only" aria-live="polite" aria-atomic="true">
          {latestReplyAnnouncement}
        </div>
        {state.messages.map((msg) => (
          <MessageBubble key={msg.id} message={msg} isStreaming={msg.id === streamingId} live={liveIds.has(msg.id)} />
        ))}

        {/* Render paths inline if available */}
        {state.currentPaths && state.currentPaths.length > 0 && (
          <PathComparison
            paths={state.currentPaths}
            profile={state.profile}
            deckCount={state.deckCount}
            onSelectPath={handleSelectPath}
            onRegenerate={() => {
              if (state.deckCount >= 2) {
                handleAskPreferences();
              } else {
                setShowRejectReasonInput(true);
              }
            }}
            onRejectAll={handleRejectAll}
            animateIn={!deckArrivedInParts}
            isLoading={isThinking}
          />
        )}

        {/* First-time roadmap generation (lives in chat — there's no panel yet). Was a single
            static line for a ~32s wait; now the same named-step treatment as the deck, over a
            skeleton shaped like the RoadmapTitleCard that replaces it. */}
        {!state.roadmap && streamingPlan?.header ? (
          // The plan as it is written: its level and length first, then each phase.
          <PlanPreview plan={streamingPlan} pathTitle={state.chosenPath?.title} onAllTyped={planTyping.finished} />
        ) : (
          isRoadmapLoading && !state.roadmap && (
            <div className="my-8">
              <AnalyzingProgress stage={ROADMAP_GENERATION} />
              <RoadmapSkeleton />
            </div>
          )
        )}

        {/* Asked once the session has actually delivered something — a roadmap, or a closed
            session that ended honestly. Asking before that measures patience, not usefulness. */}
        {(state.roadmap || state.stage === 'CLOSED') && <SessionFeedback path={funnelPath} />}

        {/* Compact, clickable summary — the full plan is its own view (/plan), never a chat bubble */}
        {state.roadmap && (
          <RoadmapTitleCard
            title={state.chosenPath?.title ?? 'Your execution roadmap'}
            totalDuration={state.roadmap.totalDuration}
            weeklyHoursCommitment={state.roadmap.weeklyHoursCommitment}
            tier={state.chosenPath?.tier ?? null}
            onOpen={() => showConversation(false)}
          />
        )}

        {/* Quick-select options for the first UNDERSTANDING reply, in place of free typing.
            Gated on !isThinking (not just `disabled`) so the panel actually disappears the
            instant a choice is sent, the same as the dynamic pendingTurnOptions block below —
            `showDirectionOptions` itself only flips false once the async response lands, which
            without this guard left the panel visibly lingering alongside the thinking bubble. */}
        {showDirectionOptions && !isThinking && (
          <QuickOptions
            icon={Compass}
            prompt="What are you looking for right now?"
            options={getDirectionOptions(state.profile?.inferredPersona)}
            onSelect={(value) => handleSend(value)}
            disabled={isThinking}
            customPlaceholder="Tell me what you're looking for..."
          />
        )}

        {/* No-resume guided intake's first question — same idea, different copy */}
        {showProfileBuildIntroOptions && !isThinking && (
          <QuickOptions
            icon={Compass}
            prompt="What are you currently doing?"
            options={PROFILE_BUILD_INTRO_OPTIONS}
            onSelect={(value) => handleProfileBuildAnswer(value)}
            disabled={isThinking}
            customPlaceholder="Describe what you're doing and your area/role..."
          />
        )}

        {/* Resume spans multiple countries — pick the target market from what was detected */}
        {showCountryOptions && !isThinking && (
          <QuickOptions
            icon={Globe}
            prompt="Which market should I calibrate roles and salary to?"
            options={detectedCountries.map((country) => ({ label: country }))}
            onSelect={(value) => handleSend(value)}
            disabled={isThinking}
            customPlaceholder="Type the country/market..."
          />
        )}

        {/* Two decks declined — ask what to change before a tailored third */}
        {showAskPreferencesOptions && !isThinking && (
          <QuickOptions
            icon={Sparkles}
            prompt="What would you like me to change?"
            options={ASK_PREFERENCES_OPTIONS}
            onSelect={(value) => handleAskPreferencesAnswer(value)}
            disabled={isThinking}
            customPlaceholder="Tell me what to change..."
          />
        )}

        {/* Dynamically-generated quick-reply options for the question just asked (ongoing
            UNDERSTANDING turns, guided-intake adaptive questions) — no heading, since the
            question itself is already the preceding chat bubble. Hidden while the next reveal
            is in flight so it doesn't flash stale options mid-thought. */}
        {state.pendingTurnOptions && !isThinking && (
          <QuickOptions
            options={state.pendingTurnOptions.options.map((label) => ({ label }))}
            onSelect={(value) => handleSend(value)}
            multiSelect={state.pendingTurnOptions.allowMultiple}
            disabled={isThinking}
            customPlaceholder="Type your own answer..."
          />
        )}

        {/* Overlay prompt for rejection feedback (declining 1st deck, or one not-yet-2nd decline) */}
        {showRejectReasonInput && (
          <QuickOptions
            icon={Sparkles}
            prompt="What should we adjust for the next deck?"
            options={REJECT_REASON_OPTIONS}
            onSelect={(value) => handleRegenerate(value)}
            disabled={isThinking}
            customPlaceholder="E.g. Too technical, avoid engineering management..."
            onCancel={() => setShowRejectReasonInput(false)}
          />
        )}

        {/* The ~34s deck wait: a skeleton sized to the three cards that will replace it, plus
            named steps so the wait reads as work rather than as a hang. */}
        {isRecommending && streamingPaths && streamingPaths.length > 0 ? (
          // The deck as it is written: each path in its column as soon as it is complete.
          <PathComparison
            paths={streamingPaths}
            profile={state.profile}
            deckCount={state.deckCount}
            onSelectPath={() => {}}
            onRegenerate={() => {}}
            onRejectAll={() => {}}
            isLoading
            pending
            onAllTyped={deckTyping.finished}
          />
        ) : (
          isRecommending && (
            <div className="my-6">
              <AnalyzingProgress stage={PATH_GENERATION} />
              <PathDeckSkeleton />
            </div>
          )
        )}

        {/* Suppressed while a skeleton is showing — two indicators for one wait reads as two
            things happening. */}
        {isThinking && !isRecommending && !isRoadmapLoading && <ThinkingBubble />}

        {/* Something was in flight when the page went away. Says what is missing and offers the
            same request again, in the place the missing thing would have appeared. */}
        {interruption && (
          <section
            aria-labelledby="interrupted-title"
            className="my-4 rounded-sheet border border-border-control bg-paper p-4 sm:p-5"
          >
            <h3 id="interrupted-title" className="text-[15px] font-semibold text-ink">
              {interruption === 'plan'
                ? 'Your plan didn’t finish building.'
                : state.stage === 'RECOMMENDING' || state.stage === 'ASK_PREFERENCES'
                  ? 'Your new paths didn’t arrive.'
                  : 'Hachi’s reply didn’t arrive.'}
            </h3>
            <p className="mt-1 text-sm text-ink-muted">
              {interruption === 'plan'
                ? `This happens if the page was reloaded or the connection dropped while it was being written. “${state.chosenPath?.title}” is still your chosen path.`
                : 'This happens if the page was reloaded or the connection dropped while it was being written. What you said is saved.'}
            </p>
            <Button className="mt-3" onClick={interruption === 'plan' ? handleBuildPlan : handleGetReply}>
              {interruption === 'plan'
                ? 'Build my plan'
                : state.stage === 'RECOMMENDING' || state.stage === 'ASK_PREFERENCES'
                  ? 'Show my paths'
                  : 'Get Hachi’s reply'}
            </Button>
          </section>
        )}

        {/* A spend cap or a rate limit is the demo working as designed, not a fault, so it gets
            an honest explanation and the companion figure rather than a red alert box. */}
        {apiError && isDemoLimit(apiError.code) && (
          <DemoLimitNotice
            code={apiError.code as 'BUDGET_EXCEEDED' | 'RATE_LIMITED'}
            retryAfterSeconds={apiError.retryAfterSeconds}
          />
        )}

        {apiError && !isDemoLimit(apiError.code) && (
          <div role="alert" className="my-4 p-4 bg-state-critical-tint border border-state-critical/40 rounded-sheet flex items-start gap-3 text-state-critical">
            <AlertTriangle className="w-5 h-5 flex-shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium">{apiError.message}</p>
              {canRetry && (
                <button
                  type="button"
                  onClick={handleRetry}
                  disabled={isThinking}
                  className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-surface border border-state-critical/40 text-state-critical rounded-control text-sm font-semibold hover:bg-state-critical-tint disabled:opacity-50 disabled:pointer-events-none focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Retry
                </button>
              )}
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>
      </div>

      {/* Input box bottom panel */}
      <div className="p-4 border-t border-border-soft flex-shrink-0">
        {state.stage === 'CLOSED' ? (
          <div className="text-center py-4 space-y-3">
            <p className="text-ink-muted text-sm font-medium">
              The mentoring session is closed. I wish you the best in your career journey.
            </p>
            {confirmingReset === 'footer' ? (
              <ResetConfirm
                hasPlan={Boolean(state.roadmap)}
                hasPaths={state.shownPaths.length > 0}
                onConfirm={handleResetSession}
                onCancel={() => setConfirmingReset(null)}
              />
            ) : (
              <button
                type="button"
                onClick={() => requestReset('footer')}
                className={buttonClasses('primary')}
              >
                Start a new coaching session
              </button>
            )}
          </div>
        ) : (
          <div className="max-w-4xl mx-auto space-y-2">
            {state.stage === 'ROADMAP' && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleEndSession}
                  className="inline-flex min-h-8 items-center rounded-control px-2 text-caption font-semibold text-ink-muted transition-colors hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-hachi"
                >
                  I&rsquo;m all set — end session
                </button>
              </div>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend(inputValue);
              }}
              className="flex items-end gap-3"
            >
              <div className="flex-1 relative">
                <label htmlFor="chat-input" className="sr-only">Your message</label>
                <textarea
                  id="chat-input"
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder={
                    anyQuickOptionsShowing
                      ? 'Or type your own answer…'
                      : state.stage === 'ROADMAP'
                        ? 'Ask about your plan…'
                        : 'Type your answer…'
                  }
                  disabled={isThinking || isRoadmapLoading || state.currentPaths !== null}
                  // The same ceiling the server enforces (lib/limits.ts). Applied here so the
                  // limit is felt as a text field that stops accepting characters rather than as
                  // a rejected request after the user has written something long.
                  maxLength={LIMITS.maxChatMessageChars}
                  rows={1}
                  className="block max-h-32 min-h-12 w-full resize-none rounded-control border border-border-control bg-surface px-4 py-3 text-body text-ink outline-none transition-colors placeholder:text-ink-muted focus-visible:border-hachi focus-visible:ring-2 focus-visible:ring-hachi/30 disabled:bg-paper disabled:opacity-60"
                />
              </div>
              <button
                type="submit"
                disabled={!inputValue.trim() || isThinking || isRoadmapLoading || state.currentPaths !== null}
                aria-label="Send message"
                className={buttonClasses('primary', 'md', 'h-12 w-12 shrink-0 px-0!')}
              >
                <Send className="w-5 h-5" />
              </button>
            </form>
          </div>
        )}
      </div>

      </div>
      </div>
    </div>
  );
}
