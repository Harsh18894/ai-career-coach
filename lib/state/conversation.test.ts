import { describe, it, expect } from 'vitest';
import { addedSomethingNew, INITIAL_STATE, NOTHING_NEW_DECLINE_STREAK, nextNoUsefulInfoStreak, profileSourceOf, type UserSignals } from './conversation';

const base: UserSignals = { ...INITIAL_STATE.signals, knownSkills: ['Excel'], motivations: ['more pay'] };

describe('addedSomethingNew', () => {
  it('is false when nothing changed, whatever the model said about usable info', () => {
    expect(addedSomethingNew(base, { ...base, hasUsableInfo: true, notes: ['user said yes'] })).toBe(false);
  });

  it.each(['knownSkills', 'knownDomains', 'motivations', 'constraints'] as const)('is true for a new entry in %s', (key) => {
    expect(addedSomethingNew(base, { ...base, [key]: [...base[key], 'something new'] })).toBe(true);
  });

  it('ignores case and surrounding spaces when deciding an entry is new', () => {
    expect(addedSomethingNew(base, { ...base, knownSkills: [' excel ', 'EXCEL'] })).toBe(false);
  });

  it('ignores blank entries', () => {
    expect(addedSomethingNew(base, { ...base, constraints: ['  '] })).toBe(false);
  });

  it('is true when the country goes from empty to a value, and false when it only changes', () => {
    expect(addedSomethingNew({ ...base, country: null }, { ...base, country: 'India' })).toBe(true);
    expect(addedSomethingNew({ ...base, country: 'India' }, { ...base, country: 'UAE' })).toBe(false);
  });

  it('does not count a dropped entry, or other fields like intentGuess, as new', () => {
    expect(addedSomethingNew(base, { ...base, knownSkills: [], intentGuess: 'pivot', readyForRecommendation: true })).toBe(false);
  });
});

describe('nextNoUsefulInfoStreak: an answer found in the resume is a real answer', () => {
  const base: UserSignals = INITIAL_STATE.signals;
  const found: UserSignals = { ...base, resumeDeferral: { status: 'found', quote: 'Led the 6-person onboarding team', missing: null } };

  it('three "it\'s in my resume" answers found in the profile never build a streak, so the session stays open', () => {
    let streak = 0;
    let signals = base;
    for (let i = 0; i < 3; i++) {
      streak = nextNoUsefulInfoStreak(streak, signals, found);
      signals = found;
    }
    expect(streak).toBe(0);
    expect(streak).toBeLessThan(NOTHING_NEW_DECLINE_STREAK);
  });

  it('a found answer restarts a streak of empty answers, like any real answer', () => {
    expect(nextNoUsefulInfoStreak(2, base, found)).toBe(0);
    expect(nextNoUsefulInfoStreak(2, base, { ...found, resumeDeferral: { status: 'partial', quote: 'x y z', missing: 'result' } })).toBe(0);
  });

  it('a dodge the resume cannot answer is still empty', () => {
    for (const status of ['not_found', 'not_found_again', 'none'] as const) {
      expect(nextNoUsefulInfoStreak(1, base, { ...base, resumeDeferral: { status, quote: null, missing: null } })).toBe(2);
    }
    expect(nextNoUsefulInfoStreak(1, base, base)).toBe(2);
  });
});

describe('profileSourceOf', () => {
  it('guided when the no-resume intake recorded answers, resume otherwise', () => {
    expect(profileSourceOf({ profileBuildAnswers: ['I study CS', 'Python'] })).toBe('guided');
    expect(profileSourceOf({ profileBuildAnswers: [] })).toBe('resume');
  });
});
