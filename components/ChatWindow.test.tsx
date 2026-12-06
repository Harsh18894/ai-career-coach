import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ChatWindow from './ChatWindow';
import { ERROR_MESSAGES, type ErrorCode } from '@/lib/errors';
import type { Profile, AdaptiveQuestion } from '@/lib/ai/schemas';
import { STORAGE_KEYS } from '@/lib/brand';

/* =====================================================================================
 * Failure-mode rendering.
 *
 * Every OpenAI call is behind fetch, so failures are injected by mocking fetch rather than the
 * client — same observable result for the UI, without reaching the network. What is asserted
 * here is exactly what a user would see: which sentence appears, whether a recovery action is
 * offered, and that the spinner always stops.
 * ===================================================================================== */

const PROFILE: Profile = {
  name: 'Sam Rivera',
  yearsExperience: 4,
  currentRole: 'Backend Engineer',
  currentLevel: 'IC',
  roleHistory: [{ title: 'Backend Engineer', company: 'Northwind Systems', durationMonths: 48 }],
  skills: ['Python', 'PostgreSQL'],
  domains: ['fintech'],
  region: null,
  country: 'India',
  countriesDetected: ['India'],
  notableTransitions: [],
  tensions: [],
  inferredPersona: 'grow',
};

// options: null mirrors an opener that proposed no quick replies, which is what makes
// ChatWindow fall back to the static direction options for the first reply.
const OPENER: AdaptiveQuestion = {
  message: 'Four years at Northwind on one backend stack. What is pulling at you?',
  options: null,
  allowMultiple: false,
  offTopic: false,
};

const SIGNALS = {
  intentGuess: 'grow',
  motivations: [],
  constraints: [],
  rejectedDirections: [],
  knownSkills: ['Python'],
  knownDomains: ['fintech'],
  country: 'India',
  notes: [],
  readyForRecommendation: false,
  hasUsableInfo: true,
};

/** The typed envelope every route returns on failure (lib/api-response.ts). */
function errorResponse(code: ErrorCode, status: number, message?: string) {
  return {
    ok: false,
    status,
    json: async () => ({ error: { code, message: message ?? ERROR_MESSAGES[code] } }),
  } as unknown as Response;
}

function jsonResponse(data: unknown) {
  return { ok: true, status: 200, json: async () => data } as unknown as Response;
}

/**
 * A streaming response that emits `chunks`, then either closes or fails. Modelled as a bare
 * object rather than a real Response because the component only ever touches `.ok`, `.json()`
 * and `.body.getReader()`, and jsdom's stream support is not worth fighting.
 */
function streamResponse(chunks: string[], { failAfter = false } = {}) {
  const encoder = new TextEncoder();
  let i = 0;
  return {
    ok: true,
    status: 200,
    body: {
      getReader: () => ({
        read: async () => {
          if (i < chunks.length) return { done: false, value: encoder.encode(chunks[i++]) };
          if (failAfter) throw new Error('socket hang up');
          return { done: true, value: undefined };
        },
      }),
    },
  } as unknown as Response;
}

/** Reads the `action` out of a mocked coach request. */
function actionOf(init?: RequestInit): string {
  if (!init?.body || typeof init.body !== 'string') return '';
  try {
    return (JSON.parse(init.body) as { action?: string }).action ?? '';
  } catch {
    return '';
  }
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

function renderChat() {
  return render(<ChatWindow initialProfile={PROFILE} initialOpener={OPENER} onReset={vi.fn()} />);
}

/**
 * The first UNDERSTANDING reply, sent by clicking one of the direction quick-options. (Typing
 * works too — the composer stays live beside the options; see "quick options are shortcuts".)
 */
const FIRST_REPLY_OPTION = 'Grow in the same role/organisation';
const FIRST_REPLY_TEXT = "I'd like to grow in my current role and organization rather than switch jobs.";

/** Text queries that look at the transcript only — Hachi's newest reply is also in the
 * screen-reader announcement, which would otherwise make every reply match twice. */
const IN_TRANSCRIPT = { ignore: 'script, style, [aria-live="polite"]' };

async function sendFirstReply() {
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: FIRST_REPLY_OPTION }));
  return user;
}

/**
 * Opens the conversation from the plan view.
 *
 * Once a roadmap exists the plan is the page and the transcript sits behind "Ask Hachi" — the
 * information architecture changed, so the tests that exercise chat behaviour on a ROADMAP-stage
 * session have to walk the same path a user does.
 */
async function openConversationFromPlan() {
  const user = userEvent.setup();
  // Exact name: the plan also has a "Read the conversation" control that opens the same drawer.
  await user.click(await screen.findByRole('button', { name: 'Ask Hachi' }));
  return user;
}

/** Sends through the free-text composer — valid once no options panel is showing. */
async function sendMessage(text: string) {
  const user = userEvent.setup();
  await user.type(screen.getByRole('textbox'), text);
  await user.click(screen.getByRole('button', { name: 'Send message' }));
  return user;
}

/* =====================================================================================
 * One failure mode per code
 * ===================================================================================== */

describe('ChatWindow failure handling', () => {
  it('explains the spent budget honestly instead of showing an error, and offers no Retry', async () => {
    // Not an alert and not red: a spend cap is the demo working as designed. A Reddit spike
    // means this is the only screen many visitors ever see, so it has to read as "free side
    // project, come back tomorrow" rather than as a fault.
    fetchMock.mockResolvedValue(errorResponse('BUDGET_EXCEEDED', 429));

    renderChat();
    await sendFirstReply();

    const notice = await screen.findByRole('status');
    expect(notice).toHaveTextContent(/today’s budget spent/i);
    expect(notice).toHaveTextContent(/resets at midnight/i);
    // The repo is offered as the thing to do instead — the point of the section.
    expect(screen.getByRole('link', { name: /read the code instead/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /retry/i })).not.toBeInTheDocument();
    // And it is not dressed as an error.
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('explains the rate limit as the reason the demo is free, and offers no Retry', async () => {
    fetchMock.mockResolvedValue(errorResponse('RATE_LIMITED', 429));

    renderChat();
    await sendFirstReply();

    const notice = await screen.findByRole('status');
    expect(notice).toHaveTextContent(/hourly limit/i);
    expect(notice).toHaveTextContent(/keeps this free/i);
    expect(screen.queryByRole('button', { name: /retry/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it.each<[ErrorCode, number]>([
    ['UPSTREAM_TIMEOUT', 504],
    ['UPSTREAM_ERROR', 502],
    ['INVALID_OUTPUT', 502],
  ])('shows the %s message and offers Retry', async (code, status) => {
    fetchMock.mockResolvedValue(errorResponse(code, status));

    renderChat();
    await sendFirstReply();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(ERROR_MESSAGES[code]);
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument();
  });

  it('never shows a raw upstream message, even when the server sends one', async () => {
    // A pre-taxonomy `{ error: "..." }` body, which is what a stale route would return.
    fetchMock.mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ error: 'Error: 429 Rate limit reached for gpt-6-luna in org-abc123' }),
    } as unknown as Response);

    renderChat();
    await sendFirstReply();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(ERROR_MESSAGES.UNKNOWN);
    expect(alert).not.toHaveTextContent(/gpt-6-luna|org-abc123|rate limit reached/i);
  });

  it('always stops the loading indicator when a turn fails', async () => {
    fetchMock.mockResolvedValue(errorResponse('UPSTREAM_ERROR', 502));

    const { container } = renderChat();
    await sendFirstReply();

    await screen.findByRole('alert');
    await waitFor(() => {
      expect(container.querySelector('.animate-bounce')).not.toBeInTheDocument();
    });
  });

  /* =================================================================================== */

  it('recovers the conversation when Retry succeeds', async () => {
    // Keyed on the request, not on call order. Analytics and journey pings share this mock and
    // fire at unpredictable moments, so a mockResolvedValueOnce queue would be consumed by
    // whichever telemetry ping happened to go first — which is exactly what it used to do.
    let analyzeCalls = 0;
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (typeof url === 'string' && (url.includes('/api/events') || url.includes('/api/journey'))) {
        return jsonResponse({ ok: true });
      }
      if (actionOf(init) === 'analyze') {
        analyzeCalls += 1;
        // Fail the first attempt only; the retry succeeds.
        if (analyzeCalls === 1) return errorResponse('UPSTREAM_ERROR', 502);
        return jsonResponse({ signals: SIGNALS });
      }
      return jsonResponse({ message: 'Say more about the platform side.', options: null, allowMultiple: false });
    });

    renderChat();
    const user = await sendFirstReply();

    await screen.findByRole('alert');
    await user.click(screen.getByRole('button', { name: /retry/i }));

    // The error clears and the retried turn's reply is rendered.
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    expect(await screen.findByText(/Say more about the platform side/, IN_TRANSCRIPT)).toBeInTheDocument();

    // The user's original message is still in the transcript — the turn was resent, not lost.
    expect(screen.getByText(FIRST_REPLY_TEXT)).toBeInTheDocument();
  });

  it('keeps the partial reply visible when the stream dies mid-answer, and can retry it', async () => {
    // A ROADMAP-stage session is the path that streams a free-text reply, so it is what
    // exercises a mid-stream failure. Seeded through localStorage, which ChatWindow restores.
    localStorage.setItem(
      STORAGE_KEYS.session,
      JSON.stringify({
        stage: 'ROADMAP',
        profile: PROFILE,
        signals: SIGNALS,
        messages: [{ id: 'opener', role: 'assistant', content: OPENER.message, createdAt: new Date().toISOString() }],
        deckCount: 1,
        shownPaths: ['Platform Engineer'],
        rejectedDirections: [],
        changeRequests: null,
        chosenPath: {
          title: 'Platform Engineer',
          tier: 'realistic',
          fitRationale: 'Four years of backend work at Northwind.',
          salaryRange: '₹20-30 LPA',
          upskills: ['Kubernetes'],
          firstMove: 'Ship one internal tool.',
          ambitionCheck: { verdict: 'aligned', note: 'Consistent with the evidence.' },
        },
        currentPaths: null,
        roadmap: {
          skillLevel: 'good',
          summary: 'Solid backend base.',
          weeklyHoursCommitment: '8-10 hours/week',
          totalWeeks: 12,
          totalDuration: '12 weeks (~3 months)',
          phases: [
            {
              type: 'course',
              title: 'Foundations',
              description: null,
              weeks: [{ week: 1, focus: 'Containers', items: ['Docker basics', 'Build an image'] }],
            },
          ],
        },
        roadmapVersion: 1,
        selectedPathIndex: 0,
        roadmapPanelOpen: false,
        understandingMessageCount: 3,
        noUsefulInfoStreak: 0,
        profileBuildStep: 0,
        profileBuildAnswers: [],
        profileBuildQuestions: [],
        pendingTurnOptions: null,
      })
    );

    let chatCalls = 0;
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
      const action = actionOf(init);
      if (action === 'analyze') return jsonResponse({ signals: SIGNALS });
      if (action === 'chat') {
        chatCalls += 1;
        // First attempt dies partway; the retry completes.
        return chatCalls === 1
          ? streamResponse(['Start with the Kubernetes'], { failAfter: true })
          : streamResponse(['Start with the Kubernetes module, then ship one internal tool.']);
      }
      return jsonResponse({});
    });

    renderChat();
    await openConversationFromPlan();
    await waitFor(() => expect(screen.getByText(OPENER.message)).toBeInTheDocument());

    const user = await sendMessage('How should I start week one?');

    // The partial text stays on screen, with an inline notice and a way forward.
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/cut off partway/i);
    expect(screen.getByText(/Start with the Kubernetes/, IN_TRANSCRIPT)).toBeInTheDocument();

    const retry = screen.getByRole('button', { name: /retry/i });
    await user.click(retry);

    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());

    // The completed reply replaces the truncated one rather than sitting below it.
    expect(await screen.findByText(/ship one internal tool/, IN_TRANSCRIPT)).toBeInTheDocument();
    expect(screen.queryByText('Start with the Kubernetes')).not.toBeInTheDocument();
    expect(chatCalls).toBe(2);
  });
});

/* =====================================================================================
 * Concurrent calls (B6)
 *
 * Locking a path fires the roadmap request and streams the closing reflection at the same
 * time. They are independent, and the failure handling has to treat them that way: for a while
 * both lived in one try block, so a stream failure jumped to catch and left the roadmap promise
 * unawaited — an unhandled rejection, and a roadmap that had already been generated and paid
 * for was thrown away.
 * ===================================================================================== */

const PATH = {
  title: 'Platform Engineer',
  tier: 'realistic' as const,
  fitRationale: 'Four years on backend systems at Northwind.',
  salaryRange: '₹18–24 LPA (indicative)',
  upskills: ['Kubernetes', 'Terraform'],
  firstMove: 'Ship one internal tool on the platform team this month.',
  ambitionCheck: { verdict: 'aligned' as const, note: 'Matches the backend depth already shown.' },
};

const ROADMAP = {
  skillLevel: 'good' as const,
  summary: 'Four years of backend work makes this a short hop.',
  weeklyHoursCommitment: '6-8 hours/week',
  totalWeeks: 12,
  totalDuration: '12 weeks (~3 months)',
  phases: [
    {
      type: 'course' as const,
      title: 'Foundations',
      description: null,
      weeks: [{ week: 1, focus: 'Kubernetes basics', items: ['Run a cluster locally', 'Deploy one service'] }],
    },
  ],
};

/** Drives the conversation to a rendered path deck, then locks the first path. */
async function lockInAPath(onCoach: (action: string) => Response | Promise<Response>) {
  fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => onCoach(actionOf(init)));

  renderChat();
  await sendFirstReply();
  await waitFor(() => expect(screen.getByRole('textbox')).not.toBeDisabled());
  await sendMessage('I want more ownership of systems end to end.');

  // The deck renders once `recommend` returns paths; each path has its own "build my plan".
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: /Build my plan for Platform Engineer/ }));
  return user;
}

describe('ChatWindow concurrent roadmap + closing stream', () => {
  it('keeps the roadmap when the closing stream fails, instead of discarding it', async () => {
    await lockInAPath((action) => {
      if (action === 'analyze') return jsonResponse({ signals: { ...SIGNALS, readyForRecommendation: true } });
      if (action === 'recommend') return jsonResponse({ paths: [PATH], country: 'India' });
      if (action === 'roadmap') return jsonResponse({ roadmap: ROADMAP });
      // The closing reflection dies mid-stream.
      return streamResponse(['Good choice — '], { failAfter: true });
    });

    // The roadmap arrived and is shown, even though its concurrent partner failed.
    // getAllByText: the duration appears in both the summary card and the panel.
    await waitFor(() => expect(screen.getAllByText(/12 weeks/).length).toBeGreaterThan(0));
    // The stream's failure is still surfaced somewhere — asserted as "an error is shown"
    // rather than a specific code, because a mid-stream socket failure classifies differently
    // from an HTTP error envelope and pinning the code here would test the classifier, not the
    // concurrency behaviour this case is about.
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('surfaces the roadmap failure rather than the stream failure when both fail', async () => {
    await lockInAPath((action) => {
      if (action === 'analyze') return jsonResponse({ signals: { ...SIGNALS, readyForRecommendation: true } });
      if (action === 'recommend') return jsonResponse({ paths: [PATH], country: 'India' });
      if (action === 'roadmap') return errorResponse('UPSTREAM_TIMEOUT', 504);
      return streamResponse(['Good choice — '], { failAfter: true });
    });

    // The roadmap is the more valuable half, so its error is the one reported.
    await waitFor(() =>
      expect(screen.getByText(ERROR_MESSAGES.UPSTREAM_TIMEOUT)).toBeInTheDocument()
    );
  });

  it('stops both loading indicators once the concurrent pair settles', async () => {
    await lockInAPath((action) => {
      if (action === 'analyze') return jsonResponse({ signals: { ...SIGNALS, readyForRecommendation: true } });
      if (action === 'recommend') return jsonResponse({ paths: [PATH], country: 'India' });
      if (action === 'roadmap') return errorResponse('UPSTREAM_ERROR', 502);
      return streamResponse(['Good choice — '], { failAfter: true });
    });

    await waitFor(() => expect(screen.getByText(ERROR_MESSAGES.UPSTREAM_ERROR)).toBeInTheDocument());
    expect(screen.queryByText(/Building your roadmap/i)).not.toBeInTheDocument();
  });
});

/* =====================================================================================
 * Perceived latency (B7)
 * ===================================================================================== */

describe('ChatWindow start over', () => {
  it('asks before wiping the session, keeps it on "Keep it", and resets only on confirm', async () => {
    const onReset = vi.fn();
    render(<ChatWindow initialProfile={PROFILE} initialOpener={OPENER} onReset={onReset} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Start over' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Start over?' });
    expect(dialog).toHaveTextContent(/can’t be undone/);
    // Focus lands on the safe choice, so a stray Enter keeps the session.
    expect(screen.getByRole('button', { name: 'Keep it' })).toHaveFocus();

    await user.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(onReset).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Start over' }));
    const confirm = screen.getAllByRole('button', { name: 'Start over' }).find((b) => b.closest('[role="alertdialog"]'));
    await user.click(confirm!);
    expect(onReset).toHaveBeenCalledTimes(1);
  });
});

describe('ChatWindow quick options are shortcuts, not a gate', () => {
  it('keeps the composer usable while options show, and a typed answer goes through', async () => {
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
      if (actionOf(init) === 'analyze') return jsonResponse({ signals: SIGNALS });
      return jsonResponse({ message: 'What would you want to own?', options: null, allowMultiple: false });
    });

    renderChat();
    // The direction options are on screen…
    expect(screen.getByRole('button', { name: FIRST_REPLY_OPTION })).toBeInTheDocument();
    // …and the composer beside them is live, not a field that invites typing and refuses it.
    expect(screen.getByRole('textbox')).not.toBeDisabled();

    await sendMessage('Honestly, I want to switch into platform work.');

    await waitFor(() => {
      const analyze = fetchMock.mock.calls.find(([, init]) => actionOf(init) === 'analyze');
      expect(analyze).toBeDefined();
      const body = JSON.parse((analyze![1] as RequestInit).body as string);
      expect(body.messages.at(-1).content).toBe('Honestly, I want to switch into platform work.');
    });
  });
});

/** A saved session, as ChatWindow persists it, for the recovery tests below. */
function seedSession(overrides: Record<string, unknown>) {
  localStorage.setItem(
    STORAGE_KEYS.session,
    JSON.stringify({
      stage: 'UNDERSTANDING',
      profile: PROFILE,
      signals: SIGNALS,
      messages: [{ id: 'opener', role: 'assistant', content: OPENER.message, createdAt: new Date().toISOString() }],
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
      understandingMessageCount: 1,
      noUsefulInfoStreak: 0,
      profileBuildStep: 0,
      profileBuildAnswers: [],
      profileBuildQuestions: [],
      pendingTurnOptions: null,
      ...overrides,
    })
  );
}

describe('ChatWindow recovering work lost to a reload', () => {
  it('offers to build the plan when the page went away mid-build, and builds it', async () => {
    // Exactly what is persisted if the tab dies during the ~30 s plan build: a chosen path, no plan.
    seedSession({
      stage: 'ROADMAP',
      deckCount: 1,
      shownPaths: [PATH.title],
      chosenPath: PATH,
      messages: [
        { id: 'opener', role: 'assistant', content: OPENER.message, createdAt: new Date().toISOString() },
        { id: 'u1', role: 'user', content: `I've chosen: ${PATH.title}`, createdAt: new Date().toISOString() },
      ],
    });
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) =>
      actionOf(init) === 'roadmap' ? jsonResponse({ roadmap: ROADMAP }) : jsonResponse({})
    );

    renderChat();
    expect(await screen.findByText('Your plan didn’t finish building.')).toBeInTheDocument();

    await userEvent.setup().click(screen.getByRole('button', { name: 'Build my plan' }));

    // The plan replaces the conversation once it exists.
    expect(await screen.findByText(ROADMAP.phases[0].title)).toBeInTheDocument();
    expect(fetchMock.mock.calls.filter(([, init]) => actionOf(init) === 'roadmap')).toHaveLength(1);
  });

  it('offers to fetch a reply that never arrived, and answers the saved message', async () => {
    seedSession({
      messages: [
        { id: 'opener', role: 'assistant', content: OPENER.message, createdAt: new Date().toISOString() },
        { id: 'u1', role: 'user', content: 'I want to own a platform end to end.', createdAt: new Date().toISOString() },
      ],
    });
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
      if (actionOf(init) === 'analyze') return jsonResponse({ signals: SIGNALS });
      return jsonResponse({ message: 'Which part of the platform?', options: null, allowMultiple: false });
    });

    renderChat();
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Get Hachi’s reply' }));

    expect(await screen.findByText('Which part of the platform?')).toBeInTheDocument();
    // The saved message is answered as-is, not sent a second time.
    expect(screen.getAllByText('I want to own a platform end to end.')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Get Hachi’s reply' })).not.toBeInTheDocument();
  });

  it('offers nothing when the session is simply waiting on the person', async () => {
    seedSession({});
    renderChat();
    await screen.findByText(OPENER.message);
    expect(screen.queryByRole('button', { name: /Build my plan|Get Hachi’s reply|Show my paths/ })).not.toBeInTheDocument();
  });
});

describe('ChatWindow perceived latency', () => {
  it('dismisses the typing indicator on the FIRST token, not at the end of the stream', async () => {
    // Two chunks with a gap: after the first arrives the reply is visibly on screen, so the
    // "still thinking" bubble must already be gone. It used to stay up for the whole stream.
    // Definite assignment: the resolver is set synchronously inside the executor, but TS's
    // control-flow analysis cannot see that and narrows a `| null` binding to `never`.
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    // A ROADMAP-stage session is the one whose replies stream free text, so it is what
    // exercises the first-token behaviour.
    localStorage.setItem(
      STORAGE_KEYS.session,
      JSON.stringify({
        stage: 'ROADMAP',
        profile: PROFILE,
        signals: SIGNALS,
        messages: [{ id: 'opener', role: 'assistant', content: OPENER.message, createdAt: new Date().toISOString() }],
        deckCount: 1,
        shownPaths: ['Platform Engineer'],
        rejectedDirections: [],
        changeRequests: null,
        chosenPath: {
          title: 'Platform Engineer',
          tier: 'realistic',
          fitRationale: 'Four years of backend work at Northwind.',
          salaryRange: '₹20-30 LPA',
          upskills: ['Kubernetes'],
          firstMove: 'Ship one internal tool.',
          ambitionCheck: { verdict: 'aligned', note: 'Consistent with the evidence.' },
        },
        currentPaths: null,
        roadmap: {
          skillLevel: 'good',
          summary: 'Solid backend base.',
          weeklyHoursCommitment: '8-10 hours/week',
          totalWeeks: 12,
          totalDuration: '12 weeks (~3 months)',
          phases: [
            {
              type: 'course',
              title: 'Foundations',
              description: null,
              weeks: [{ week: 1, focus: 'Containers', items: ['Docker basics', 'Build an image'] }],
            },
          ],
        },
        roadmapVersion: 1,
        selectedPathIndex: 0,
        roadmapPanelOpen: false,
        understandingMessageCount: 3,
        noUsefulInfoStreak: 0,
        profileBuildStep: 0,
        profileBuildAnswers: [],
        profileBuildQuestions: [],
        pendingTurnOptions: null,
      })
    );

    const encoder = new TextEncoder();
    let call = 0;
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
      if (actionOf(init) === 'analyze') return jsonResponse({ signals: SIGNALS });
      return {
        ok: true,
        status: 200,
        body: {
          getReader: () => ({
            read: async () => {
              call += 1;
              if (call === 1) return { done: false, value: encoder.encode('Here is the first part') };
              await gate;
              return { done: true, value: undefined };
            },
          }),
        },
      } as unknown as Response;
    });

    renderChat();
    await openConversationFromPlan();
    await sendMessage('How should I pace week three?');

    // The first chunk is rendered and the indicator is gone, while the stream is still open.
    await waitFor(() => expect(screen.getByText(/Here is the first part/)).toBeInTheDocument());
    expect(screen.queryByLabelText(/thinking/i)).not.toBeInTheDocument();

    release();
  });

  it('shows a sized skeleton and named steps during the long deck wait', async () => {
    let releaseRecommend!: () => void;
    const held = new Promise<void>((resolve) => {
      releaseRecommend = resolve;
    });

    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
      const action = actionOf(init);
      if (action === 'analyze') return jsonResponse({ signals: { ...SIGNALS, readyForRecommendation: true } });
      if (action === 'recommend') {
        await held;
        return jsonResponse({ paths: [PATH], country: 'India' });
      }
      return streamResponse(['ok']);
    });

    renderChat();
    await sendFirstReply();
    await waitFor(() => expect(screen.getByRole('textbox')).not.toBeDisabled());
    await sendMessage('I want more ownership of systems end to end.');

    // Names the one real step and its typical duration (PATH_GENERATION), not a bare spinner.
    await waitFor(() =>
      expect(screen.getByText(/Writing your three paths/i)).toBeInTheDocument()
    );

    releaseRecommend();
    await waitFor(() => expect(screen.getByRole('button', { name: /Platform Engineer/ })).toBeInTheDocument());

    // And the skeleton is gone once the real deck lands.
    expect(screen.queryByText(/Writing your three paths/i)).not.toBeInTheDocument();
  });
});

/* =====================================================================================
 * One plan, one place
 *
 * The conversation used to dock a second, older copy of the plan beside the transcript (a
 * drawer on phones, where even closed it pushed the page sideways). The plan is its own view
 * now; from the conversation there are two ways back to it and no copy of it.
 * ===================================================================================== */

describe('ChatWindow conversation with a plan', () => {
  function seedPlanSession() {
    localStorage.setItem(
      STORAGE_KEYS.session,
      JSON.stringify({
        stage: 'ROADMAP',
        profile: PROFILE,
        signals: SIGNALS,
        messages: [{ id: 'opener', role: 'assistant', content: OPENER.message, createdAt: new Date().toISOString() }],
        deckCount: 1,
        shownPaths: [PATH.title],
        rejectedDirections: [],
        changeRequests: null,
        chosenPath: PATH,
        currentPaths: null,
        roadmap: ROADMAP,
        roadmapVersion: 1,
        selectedPathIndex: 0,
        roadmapPanelOpen: true, // a session saved with the old drawer open still restores
        understandingMessageCount: 3,
        noUsefulInfoStreak: 0,
        profileBuildStep: 0,
        profileBuildAnswers: [],
        profileBuildQuestions: [],
        pendingTurnOptions: null,
      })
    );
  }

  it('shows no second copy of the plan beside the transcript', async () => {
    seedPlanSession();
    renderChat();
    await openConversationFromPlan();
    await waitFor(() => expect(screen.getByText(OPENER.message)).toBeInTheDocument());
    // The plan's week items belong to the plan view, not the conversation.
    expect(screen.queryByText('Run a cluster locally')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Back to chat' })).not.toBeInTheDocument();
  });

  it.each([
    ['the session bar', 'Back to your plan'],
    ['the plan card in the transcript', /Open plan/],
  ])('returns to the plan from %s', async (_where, name) => {
    seedPlanSession();
    renderChat();
    const user = await openConversationFromPlan();
    await user.click(await screen.findByRole('button', { name }));
    expect(await screen.findByRole('button', { name: 'Ask Hachi' })).toBeInTheDocument();
    expect(screen.getByText('Run a cluster locally')).toBeInTheDocument();
  });

  it('puts focus on the new face’s heading when the face changes, not back at the top of the page', async () => {
    seedPlanSession();
    renderChat();
    const user = await openConversationFromPlan();
    // "Ask Hachi" unmounted with the plan; focus would otherwise fall to <body>.
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'Your conversation with Hachi' })));
    await user.click(screen.getByRole('button', { name: 'Back to your plan' }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 })));
    expect(document.activeElement).toHaveTextContent(PATH.title);
  });

  it('reads Hachi’s reply out once it is whole, through a polite live region', async () => {
    seedPlanSession();
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) =>
      actionOf(init) === 'chat'
        ? streamResponse(['Start with the ', 'Kubernetes module, ', 'then ship one internal tool.'])
        : jsonResponse({})
    );
    const { container } = renderChat();
    await openConversationFromPlan();
    const live = container.querySelector('[aria-live="polite"][aria-atomic="true"]')!;
    expect(live).not.toBeNull();
    await sendMessage('How should I start week one?');
    await waitFor(() =>
      expect(live.textContent).toBe('Hachi said: Start with the Kubernetes module, then ship one internal tool.')
    );
  });
});

/* =====================================================================================
 * Partial delivery: the deck and the plan arrive in parts as they are written, and the
 * "Aim here" plan is built while the person reads the deck.
 * ===================================================================================== */

const GATE = Symbol('gate');

/** A streamed (NDJSON) response that emits `events` one per read, pausing at GATE until
 * `release()` is called. */
function ndjsonStream(events: (Record<string, unknown> | typeof GATE)[]) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const encoder = new TextEncoder();
  let i = 0;
  const response = {
    ok: true,
    status: 200,
    headers: { get: (name: string) => (name.toLowerCase() === 'content-type' ? 'application/x-ndjson' : null) },
    body: {
      getReader: () => ({
        read: async () => {
          if (events[i] === GATE) {
            i += 1;
            await gate;
          }
          if (i >= events.length) return { done: true, value: undefined };
          return { done: false, value: encoder.encode(`${JSON.stringify(events[i++])}\n`) };
        },
      }),
    },
  } as unknown as Response;
  return { response, release };
}

const DECK = [
  { ...PATH, title: 'Senior Backend Engineer', tier: 'conservative' as const },
  PATH, // the realistic one: "Aim here"
  { ...PATH, title: 'Staff Engineer', tier: 'ambitious' as const },
];

function chosenTitleOf(init?: RequestInit): string | undefined {
  try {
    return (JSON.parse(String(init?.body)) as { chosenPath?: { title?: string } }).chosenPath?.title;
  } catch {
    return undefined;
  }
}

async function reachDeck() {
  renderChat();
  await sendFirstReply();
  await waitFor(() => expect(screen.getByRole('textbox')).not.toBeDisabled());
  await sendMessage('I want more ownership of systems end to end.');
}

describe('ChatWindow partial delivery', () => {
  it('fills the deck in path by path, and lets the person choose only once all three are in', async () => {
    const deck = ndjsonStream([
      { type: 'path', path: DECK[0] },
      { type: 'path', path: DECK[1] },
      GATE,
      { type: 'path', path: DECK[2] },
      { type: 'final', paths: DECK, country: 'India' },
    ]);
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
      const action = actionOf(init);
      if (action === 'analyze') return jsonResponse({ signals: { ...SIGNALS, readyForRecommendation: true } });
      if (action === 'recommend') return deck.response;
      if (action === 'roadmap') return jsonResponse({ roadmap: ROADMAP });
      return streamResponse(['Noted.']);
    });

    await reachDeck();

    // Two paths are on screen while the third is still being written; nothing can be chosen yet.
    expect(await screen.findByRole('heading', { name: 'Senior Backend Engineer' })).toBeInTheDocument();
    expect(screen.getByText(/Writing the last one/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Build my plan for Senior Backend Engineer' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /Show me different paths/ })).not.toBeInTheDocument();

    deck.release();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Build my plan for Staff Engineer' })).toBeEnabled());
    expect(screen.queryByText(/Writing the last one/)).not.toBeInTheDocument();
  });

  it('builds the "Aim here" plan while the deck is read, and opens it without asking again', async () => {
    const roadmapCalls: (string | undefined)[] = [];
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
      const action = actionOf(init);
      if (action === 'analyze') return jsonResponse({ signals: { ...SIGNALS, readyForRecommendation: true } });
      if (action === 'recommend') return jsonResponse({ paths: DECK, country: 'India' });
      if (action === 'roadmap') {
        roadmapCalls.push(chosenTitleOf(init));
        return jsonResponse({ roadmap: ROADMAP });
      }
      return streamResponse(['Good choice.']);
    });

    await reachDeck();
    const choose = await screen.findByRole('button', { name: `Build my plan for ${PATH.title}` });
    // Requested as soon as the deck arrived — before anything was chosen — for the realistic path only.
    await waitFor(() => expect(roadmapCalls).toEqual([PATH.title]));

    await userEvent.setup().click(choose);
    await waitFor(() => expect(screen.getAllByText(/12 weeks/).length).toBeGreaterThan(0));
    expect(roadmapCalls).toEqual([PATH.title]);
  });

  it('shows the plan for another path as it is written, then opens the full plan', async () => {
    const { phases, ...header } = ROADMAP;
    const plan = ndjsonStream([
      { type: 'header', header },
      { type: 'phase', index: 0, phase: phases[0] },
      GATE,
      { type: 'final', roadmap: ROADMAP },
    ]);
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
      const action = actionOf(init);
      if (action === 'analyze') return jsonResponse({ signals: { ...SIGNALS, readyForRecommendation: true } });
      if (action === 'recommend') return jsonResponse({ paths: DECK, country: 'India' });
      if (action === 'roadmap') {
        // The prefetch (realistic path) answers normally; the chosen conservative path streams.
        return chosenTitleOf(init) === PATH.title ? jsonResponse({ roadmap: ROADMAP }) : plan.response;
      }
      return streamResponse(['Good choice.']);
    });

    await reachDeck();
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Build my plan for Senior Backend Engineer' }));

    // The preview, mid-plan: its summary and the first phase, before the plan is complete.
    expect(await screen.findByRole('heading', { name: /Writing your plan for Senior Backend Engineer/ })).toBeInTheDocument();
    expect(screen.getByText('Foundations')).toBeInTheDocument();
    expect(screen.getByText(ROADMAP.summary)).toBeInTheDocument();

    plan.release();
    await waitFor(() => expect(screen.queryByRole('heading', { name: /Writing your plan/ })).not.toBeInTheDocument());
    expect(await screen.findByRole('button', { name: 'Ask Hachi' })).toBeInTheDocument();
  });

  it('choosing "Aim here" while its plan is still being written shows what is written and carries on live', async () => {
    const { phases, ...header } = ROADMAP;
    const prefetch = ndjsonStream([
      { type: 'header', header },
      { type: 'phase', index: 0, phase: phases[0] },
      GATE,
      { type: 'final', roadmap: ROADMAP },
    ]);
    const roadmapCalls: (string | undefined)[] = [];
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
      const action = actionOf(init);
      if (action === 'analyze') return jsonResponse({ signals: { ...SIGNALS, readyForRecommendation: true } });
      if (action === 'recommend') return jsonResponse({ paths: DECK, country: 'India' });
      if (action === 'roadmap') {
        roadmapCalls.push(chosenTitleOf(init));
        return prefetch.response;
      }
      return streamResponse(['Good choice.']);
    });

    await reachDeck();
    await userEvent.setup().click(await screen.findByRole('button', { name: `Build my plan for ${PATH.title}` }));

    // Already-written parts appear without a new request.
    expect(await screen.findByRole('heading', { name: new RegExp(`Writing your plan for ${PATH.title}`) })).toBeInTheDocument();
    expect(screen.getByText('Foundations')).toBeInTheDocument();
    expect(roadmapCalls).toEqual([PATH.title]);

    prefetch.release();
    expect(await screen.findByRole('button', { name: 'Ask Hachi' })).toBeInTheDocument();
    expect(roadmapCalls).toEqual([PATH.title]);
  });
});

/* =====================================================================================
 * Career switchers: the two domain-change buttons
 *
 * Added on 22 June after a real user found Hachi had no plan for someone moving to a different
 * domain, and untested until now. Each button has to reach the deck request: the first through
 * analyzeSignals (its sentence is what the model reads), the second as the tailored third deck's
 * changeRequests.
 * ===================================================================================== */

describe('ChatWindow domain-change buttons', () => {
  const DOMAIN_CHANGE_TEXT = "I want to change my domain or field entirely — explore something different from what I'm in now.";
  const PIVOT_SIGNALS = {
    ...SIGNALS,
    intentGuess: 'pivot',
    motivations: ['change domain entirely', 'move into UX design'],
  };

  const bodyOf = (init?: RequestInit) => JSON.parse(String(init?.body ?? '{}'));
  const callsFor = (action: string) => fetchMock.mock.calls.filter(([, init]) => actionOf(init) === action);
  const deck = (n: number) => [
    { ...PATH, title: `Deck ${n} path`, tier: 'realistic' as const },
  ];

  it('"Change domain to something else" sends its sentence and leads to a deck request carrying the switch', async () => {
    let analyzeCalls = 0;
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
      const action = actionOf(init);
      if (action === 'analyze') {
        analyzeCalls += 1;
        // Ready only on the second turn: the client needs MIN_UNDERSTANDING_TURNS first.
        return jsonResponse({ signals: { ...PIVOT_SIGNALS, readyForRecommendation: analyzeCalls >= 2 } });
      }
      if (action === 'recommend') return jsonResponse({ paths: deck(1), country: 'India' });
      return streamResponse(['ok']);
    });

    renderChat();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Change domain to something else' }));

    // The button sends its full sentence, not its label, as the candidate's message.
    await waitFor(() => expect(callsFor('analyze')).toHaveLength(1));
    const firstAnalyze = bodyOf(callsFor('analyze')[0][1]);
    expect(firstAnalyze.messages.at(-1)).toMatchObject({ role: 'user', content: DOMAIN_CHANGE_TEXT });
    expect(screen.getByText(DOMAIN_CHANGE_TEXT, IN_TRANSCRIPT)).toBeInTheDocument();

    await waitFor(() => expect(screen.getByRole('textbox')).not.toBeDisabled());
    await sendMessage('I want to move into UX design.');

    // The deck request goes out with the pivot the analysis recorded from that sentence.
    await waitFor(() => expect(callsFor('recommend')).toHaveLength(1));
    const recommend = bodyOf(callsFor('recommend')[0][1]);
    expect(recommend.signals).toMatchObject({ intentGuess: 'pivot', motivations: PIVOT_SIGNALS.motivations });
    expect(bodyOf(callsFor('analyze')[1][1]).messages.map((m: { content: string }) => m.content)).toContain(DOMAIN_CHANGE_TEXT);
    expect(await screen.findByRole('button', { name: /Deck 1 path/ })).toBeInTheDocument();
  });

  it('"A different domain or industry", after two declined decks, asks for a third deck with that change', async () => {
    let recommendCalls = 0;
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
      const action = actionOf(init);
      if (action === 'analyze') return jsonResponse({ signals: { ...SIGNALS, readyForRecommendation: true } });
      if (action === 'recommend') {
        recommendCalls += 1;
        return jsonResponse({ paths: deck(recommendCalls), country: 'India' });
      }
      if (action === 'chat') return streamResponse(['What would you like me to change about these?']);
      return streamResponse(['ok']);
    });

    renderChat();
    await sendFirstReply();
    await waitFor(() => expect(screen.getByRole('textbox')).not.toBeDisabled());
    await sendMessage('I want more ownership of systems end to end.');

    // Deck 1 declined with a reason → deck 2.
    const user = userEvent.setup();
    await screen.findByRole('button', { name: /Deck 1 path/ });
    await user.click(screen.getByRole('button', { name: 'Show me different paths' }));
    await user.click(await screen.findByRole('button', { name: 'Wrong domain or industry' }));
    await screen.findByRole('button', { name: /Deck 2 path/ });

    // Deck 2 declined → no reshuffle; Hachi asks what to change instead.
    await user.click(screen.getByRole('button', { name: 'Show me different paths' }));
    await user.click(await screen.findByRole('button', { name: 'A different domain or industry' }));

    await waitFor(() => expect(callsFor('recommend')).toHaveLength(3));
    const third = bodyOf(callsFor('recommend')[2][1]);
    expect(third.changeRequests).toBe('A different domain or industry');
    // Both earlier decks are excluded, so the tailored deck cannot repeat them.
    expect(third.shownPaths).toEqual(expect.arrayContaining(['Deck 1 path', 'Deck 2 path']));
    expect(await screen.findByRole('button', { name: /Deck 3 path/ })).toBeInTheDocument();
  });
});

/* =====================================================================================
 * A candidate who gives nothing: the session must end, not loop.
 *
 * Every AI call is mocked. The analysis never adds a skill, domain, motivation, constraint or
 * country, and (as the real model tends to) keeps hasUsableInfo true. The server refuses to
 * recommend (notReady), as canRecommend() does with nothing to go on.
 * ===================================================================================== */

const EMPTY_PROFILE: Profile = {
  name: null,
  yearsExperience: 0,
  currentRole: null,
  currentLevel: null,
  roleHistory: [],
  skills: [],
  domains: [],
  region: null,
  country: null,
  countriesDetected: [],
  notableTransitions: [],
  tensions: [],
  inferredPersona: 'unknown',
} as unknown as Profile;

const NOTHING_NEW_SIGNALS = {
  intentGuess: 'unknown',
  motivations: [],
  constraints: [],
  rejectedDirections: [],
  knownSkills: [],
  knownDomains: [],
  country: null,
  notes: [],
  readyForRecommendation: false,
  hasUsableInfo: true,
};

const NON_ANSWERS = ['yes', 'no', 'everything', 'all', 'nothing', 'yes', 'no', 'everything', 'all', 'nothing', 'yes', 'no'];
const GIBBERISH = ['asdbgoiae sung diga ibguert', 'qwpoeiru zmxnc bvlakj', 'hhhjjkk lpoiuy trewq', 'zzkq mmvb ploo', 'asdf ghjk'];
const CLOSED_TEXT = /mentoring session is closed/i;
const HONEST_TRANSITION = "I don't have much to go on yet, so I'll ask a few simpler questions.";
const PERFECT_TRANSITION = /Perfect — that gives me a real picture/;

type Signals = {
  [key: string]: unknown;
  knownSkills: string[];
  knownDomains: string[];
  motivations: string[];
  constraints: string[];
  readyForRecommendation: boolean;
};

/** Counts closing requests: `chat` calls whose turn is the insufficient_info decline. */
function insufficientInfoCalls() {
  return fetchMock.mock.calls.filter(([, init]) => {
    if (actionOf(init) !== 'chat') return false;
    return JSON.parse(String(init?.body ?? '{}')).turn?.kind === 'insufficient_info';
  });
}

/**
 * Mocks every coach call. `analyze(n)` returns the signals for the n-th analysis (1-based),
 * cumulative like the real one. `recommend` mirrors canRecommend(): paths only when the signals
 * are ready and hold a skill/domain and a motivation, notReady otherwise.
 */
function mockCoach({
  analyze = () => NOTHING_NEW_SIGNALS,
  builtProfile = EMPTY_PROFILE,
}: { analyze?: (n: number) => Signals; builtProfile?: Profile } = {}) {
  let analyzeCalls = 0;
  fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
    const action = actionOf(init);
    const body = JSON.parse(String(init?.body ?? '{}'));
    if (action === 'next-profile-question') {
      return jsonResponse({ message: 'Tell me a bit more?', options: null, allowMultiple: false, offTopic: false });
    }
    if (action === 'build-profile') return jsonResponse({ profile: builtProfile });
    if (action === 'analyze') {
      analyzeCalls += 1;
      return jsonResponse({ signals: analyze(analyzeCalls) });
    }
    if (action === 'understanding-turn') {
      return jsonResponse({ message: 'What would you like to do next?', options: null, allowMultiple: false, offTopic: false });
    }
    if (action === 'recommend') {
      const sig = body.signals as Signals;
      const ready = sig.readyForRecommendation && (sig.knownSkills.length > 0 || sig.knownDomains.length > 0) && sig.motivations.length > 0;
      return jsonResponse(ready ? { paths: [{ ...PATH, title: 'Deck 1 path' }], country: 'India' } : { notReady: true });
    }
    if (action === 'chat') {
      return streamResponse([body.turn?.kind === 'insufficient_info' ? 'Closing: nothing to go on.' : 'What would you like to do next?']);
    }
    return streamResponse(['ok']);
  });
}

/** Sends `answers` one by one, stopping as soon as the session closes. Returns how many were sent. */
async function sendUntilClosed(answers: string[]) {
  let sent = 0;
  for (const answer of answers) {
    await waitFor(() => {
      if (!screen.queryByText(CLOSED_TEXT)) expect(screen.getByRole('textbox')).not.toBeDisabled();
    });
    if (screen.queryByText(CLOSED_TEXT)) break;
    await sendMessage(answer);
    sent += 1;
  }
  return sent;
}

const renderGuided = () => render(<ChatWindow initialProfile={null} initialOpener={null} onReset={vi.fn()} />);

describe('ChatWindow candidate who gives nothing', () => {
  it('1. guided path: non-answers close the session by answer 10, with exactly one closing', async () => {
    mockCoach();
    renderGuided();

    const sent = await sendUntilClosed(NON_ANSWERS);

    expect(await screen.findByText(CLOSED_TEXT)).toBeInTheDocument();
    expect(sent).toBeLessThanOrEqual(10);
    expect(insufficientInfoCalls()).toHaveLength(1);
  }, 30000);

  it('2. resume path: non-answers close the session by answer 10 at the latest', async () => {
    mockCoach();
    renderChat();

    const sent = await sendUntilClosed(NON_ANSWERS);

    expect(await screen.findByText(CLOSED_TEXT)).toBeInTheDocument();
    expect(sent).toBeLessThanOrEqual(10);
    expect(insufficientInfoCalls()).toHaveLength(1);
  }, 30000);

  it('3. three conversation answers in a row that add nothing close the session early, at answer 3', async () => {
    mockCoach();
    renderChat();

    const sent = await sendUntilClosed(NON_ANSWERS);

    expect(sent).toBe(3);
    expect(await screen.findByText(CLOSED_TEXT)).toBeInTheDocument();
    expect(insufficientInfoCalls()).toHaveLength(1);
  }, 30000);

  it('4. a real skill and a real goal by answer 4 get paths, with no decline', async () => {
    const skill = { ...NOTHING_NEW_SIGNALS, knownSkills: ['Python'] };
    const goal = { ...skill, motivations: ['more ownership of systems'], readyForRecommendation: true };
    mockCoach({ analyze: (n) => (n === 1 ? NOTHING_NEW_SIGNALS : n === 2 ? skill : goal) });
    renderChat();

    // The goal lands on answer 3 and the deck follows; the composer then waits on the deck.
    await sendUntilClosed(['no', 'I write Python', 'I want more ownership of systems']);

    expect(await screen.findByRole('button', { name: /Deck 1 path/ })).toBeInTheDocument();
    expect(insufficientInfoCalls()).toHaveLength(0);
    expect(screen.queryByText(CLOSED_TEXT)).toBeNull();
  }, 30000);

  it('5. one real detail at answer 3 restarts the streak, and the session still closes by answer 10', async () => {
    const skill = { ...NOTHING_NEW_SIGNALS, knownSkills: ['Excel'] };
    mockCoach({ analyze: (n) => (n < 3 ? NOTHING_NEW_SIGNALS : skill) });
    renderChat();

    const sent = await sendUntilClosed(['no', 'nothing', 'I use Excel', 'yes', 'no', 'all', 'nothing', 'yes', 'no', 'all', 'no']);

    // Without the restart it would have closed at answer 3; with it, 3 more empty answers (4-6).
    expect(sent).toBe(6);
    expect(await screen.findByText(CLOSED_TEXT)).toBeInTheDocument();
    expect(insufficientInfoCalls()).toHaveLength(1);
  }, 30000);

  it('5b. three "it\'s in my resume" answers found in the profile are real answers: the session stays open', async () => {
    const foundInResume = {
      ...NOTHING_NEW_SIGNALS,
      resumeDeferral: { status: 'found', quote: 'Led the 6-person onboarding team', missing: null },
    };
    mockCoach({ analyze: () => foundInResume });
    renderChat();

    const sent = await sendUntilClosed(["it's in my resume", 'pull it from my resume', "it's in my resume"]);
    await waitFor(() => expect(screen.getByRole('textbox')).not.toBeDisabled());

    expect(sent).toBe(3);
    expect(screen.queryByText(CLOSED_TEXT)).toBeNull();
    expect(insufficientInfoCalls()).toHaveLength(0);
    // The analysis gets the profile, so it can look the answer up.
    const analyzeBodies = fetchMock.mock.calls
      .filter(([, init]) => actionOf(init) === 'analyze')
      .map(([, init]) => JSON.parse(String(init?.body ?? '{}')));
    expect(analyzeBodies).toHaveLength(3);
    for (const body of analyzeBodies) {
      expect(body.profile).toEqual(PROFILE);
      expect(body.profileSource).toBe('resume');
    }
  }, 30000);

  it('5d. a guided (no-resume) profile is sent as "guided", so the coach never mentions a resume', async () => {
    mockCoach();
    renderGuided();

    await sendUntilClosed([...NON_ANSWERS.slice(0, 5), "it's in my resume"]);
    await waitFor(() => expect(fetchMock.mock.calls.filter(([, init]) => actionOf(init) === 'understanding-turn')).toHaveLength(1));

    const bodiesOf = (action: string) =>
      fetchMock.mock.calls
        .filter(([, init]) => actionOf(init) === action)
        .map(([, init]) => JSON.parse(String(init?.body ?? '{}')));
    expect(bodiesOf('analyze').map((b) => b.profileSource)).toEqual(['guided']);
    expect(bodiesOf('understanding-turn').map((b) => b.profileSource)).toEqual(['guided']);
    // The first coach message after the guided intake, too.
    const understandingChat = bodiesOf('chat').filter((b) => b.turn?.kind === 'understanding');
    expect(understandingChat.map((b) => b.turn.profileSource)).toEqual(['guided']);
  }, 30000);

  it('5c. the same three dodges with nothing in the resume still close the session at answer 3', async () => {
    mockCoach({ analyze: () => ({ ...NOTHING_NEW_SIGNALS, resumeDeferral: { status: 'not_found', quote: null, missing: null } }) });
    renderChat();

    const sent = await sendUntilClosed(["it's in my resume", 'pull it from my resume', "it's in my resume", 'yes']);

    expect(sent).toBe(3);
    expect(await screen.findByText(CLOSED_TEXT)).toBeInTheDocument();
    expect(insufficientInfoCalls()).toHaveLength(1);
  }, 30000);

  it('the hard limit: something new every turn but never enough to recommend ends the session at exactly answer 10', async () => {
    mockCoach({ analyze: (n) => ({ ...NOTHING_NEW_SIGNALS, constraints: Array.from({ length: n }, (_, i) => `constraint ${i + 1}`) }) });
    renderGuided();

    const sent = await sendUntilClosed(NON_ANSWERS);

    expect(sent).toBe(10);
    expect(await screen.findByText(CLOSED_TEXT)).toBeInTheDocument();
    expect(insufficientInfoCalls()).toHaveLength(1);
  }, 30000);

  it('6. an empty guided profile gets the honest transition, not "Perfect"', async () => {
    mockCoach();
    renderGuided();

    await sendUntilClosed(NON_ANSWERS.slice(0, 5));

    expect(await screen.findByText(HONEST_TRANSITION, IN_TRANSCRIPT)).toBeInTheDocument();
    expect(screen.queryByText(PERFECT_TRANSITION, IN_TRANSCRIPT)).toBeNull();
  }, 30000);

  it('6b. a guided profile with real content still gets "Perfect"', async () => {
    mockCoach({ builtProfile: { ...EMPTY_PROFILE, skills: ['Excel'] } });
    renderGuided();

    await sendUntilClosed(['I work in a shop', 'retail', 'I use Excel daily', 'more pay', 'India']);

    expect(await screen.findByText(PERFECT_TRANSITION, IN_TRANSCRIPT)).toBeInTheDocument();
    expect(screen.queryByText(HONEST_TRANSITION, IN_TRANSCRIPT)).toBeNull();
  }, 30000);

  it('7. once the session closes, there is no way to send another message', async () => {
    mockCoach();
    renderChat();

    await sendUntilClosed(NON_ANSWERS);
    await screen.findByText(CLOSED_TEXT);
    await waitFor(() => expect(screen.getByText('Closing: nothing to go on.', IN_TRANSCRIPT)).toBeInTheDocument());

    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Send message' })).toBeNull();
    const callsAtClose = fetchMock.mock.calls.length;
    await new Promise((r) => setTimeout(r, 50));
    expect(fetchMock.mock.calls.length).toBe(callsAtClose);
  }, 30000);

  it('after paths are shown, short replies that add nothing never close the session, even past 10 answers', async () => {
    // A deck was shown and the conversation went back to questions (e.g. a refused re-deck).
    // The candidate has already sent 10 messages, so both the streak and the answer limit would
    // fire if they still applied after paths.
    const earlier = Array.from({ length: 10 }, (_, i) => [
      { id: `u${i}`, role: 'user', content: `earlier answer ${i + 1}`, createdAt: new Date().toISOString() },
      { id: `a${i}`, role: 'assistant', content: `earlier question ${i + 1}`, createdAt: new Date().toISOString() },
    ]).flat();
    seedSession({
      shownPaths: [PATH.title],
      deckCount: 1,
      understandingMessageCount: 0,
      candidateAnswerCount: 10,
      messages: earlier,
    });
    mockCoach({ analyze: () => ({ ...SIGNALS }) as unknown as Signals });
    renderChat();

    const sent = await sendUntilClosed(['ok', 'thanks', 'ok', 'sure']);
    await waitFor(() => expect(screen.getByRole('textbox')).not.toBeDisabled());

    expect(sent).toBe(4);
    expect(screen.queryByText(CLOSED_TEXT)).toBeNull();
    expect(insufficientInfoCalls()).toHaveLength(0);
  }, 30000);

  it('in the plan chat after a path is chosen, "ok" and "thanks" never close the session', async () => {
    seedSession({
      stage: 'ROADMAP',
      shownPaths: [PATH.title],
      deckCount: 1,
      chosenPath: PATH,
      roadmap: ROADMAP,
      roadmapVersion: 1,
      selectedPathIndex: 0,
      understandingMessageCount: 3,
    });
    mockCoach({ analyze: () => ({ ...SIGNALS }) as unknown as Signals });
    renderChat();
    await openConversationFromPlan();

    const sent = await sendUntilClosed(['ok', 'thanks', 'ok']);
    await waitFor(() => expect(screen.getByRole('textbox')).not.toBeDisabled());

    expect(sent).toBe(3);
    expect(screen.queryByText(CLOSED_TEXT)).toBeNull();
    expect(insufficientInfoCalls()).toHaveLength(0);
  }, 30000);

  it('8. gibberish on 3 answers in a row closes early, exactly like "nothing"', async () => {
    mockCoach();
    renderChat();

    const sent = await sendUntilClosed(GIBBERISH);

    expect(sent).toBe(3);
    expect(await screen.findByText(CLOSED_TEXT)).toBeInTheDocument();
    expect(insufficientInfoCalls()).toHaveLength(1);
  }, 30000);
});
