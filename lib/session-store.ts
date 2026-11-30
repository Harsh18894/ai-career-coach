import { STORAGE_KEYS } from './brand';
import type { ConversationState } from './state/conversation';

/* =====================================================================================
 * Read access to the saved coaching session, for every surface that is NOT the conversation:
 * the home screen, the header, the landing page's "continue" line.
 *
 * ChatWindow stays the only writer — it owns the state machine and persists it. Everything
 * here only reads, so a page that merely wants to know "is there a plan?" never has to mount
 * the conversation to find out.
 * ===================================================================================== */

export function readSession(storage: Storage = localStorage): ConversationState | null {
  try {
    const raw = storage.getItem(STORAGE_KEYS.session);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ConversationState;
    // The same test ChatWindow restores against: a profile and at least one message.
    if (!parsed?.profile || !Array.isArray(parsed.messages) || parsed.messages.length === 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Where the saved session stands, in the terms the rest of the product routes on:
 *   none                nothing saved
 *   conversation        exploring — no direction chosen yet
 *   plan                a chosen direction with its plan
 *   plan_interrupted    a direction was chosen but its plan never arrived (see ChatWindow's
 *                       recovery): the place to send someone is the conversation, which offers
 *                       to build it
 */
export type SessionStatus = 'none' | 'conversation' | 'plan' | 'plan_interrupted';

export function sessionStatus(state: ConversationState | null): SessionStatus {
  if (!state) return 'none';
  if (state.chosenPath && state.roadmap) return 'plan';
  if (state.chosenPath && state.stage === 'ROADMAP') return 'plan_interrupted';
  return 'conversation';
}
