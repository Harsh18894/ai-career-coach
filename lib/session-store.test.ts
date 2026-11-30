import { beforeEach, describe, expect, it } from 'vitest';
import { readSession, sessionStatus } from './session-store';
import type { ConversationState } from './state/conversation';

beforeEach(() => localStorage.clear());

const base = {
  stage: 'UNDERSTANDING',
  profile: { name: 'Sam' },
  messages: [{ id: 'm', role: 'assistant', content: 'hi', createdAt: '' }],
  chosenPath: null,
  roadmap: null,
} as unknown as ConversationState;

describe('session store', () => {
  it('reads nothing when nothing usable is saved', () => {
    expect(readSession()).toBeNull();
    localStorage.setItem('hachi:session', '{broken');
    expect(readSession()).toBeNull();
    localStorage.setItem('hachi:session', JSON.stringify({ ...base, messages: [] }));
    expect(readSession()).toBeNull();
  });

  it.each([
    ['none', null],
    ['conversation', base],
    ['plan_interrupted', { ...base, stage: 'ROADMAP', chosenPath: { title: 'x' } }],
    ['plan', { ...base, stage: 'ROADMAP', chosenPath: { title: 'x' }, roadmap: { phases: [] } }],
  ])('reports %s', (expected, state) => {
    expect(sessionStatus(state as ConversationState | null)).toBe(expected);
  });
});
