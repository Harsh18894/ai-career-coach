import { describe, it, expect } from 'vitest';
import { addedSomethingNew, INITIAL_STATE, type UserSignals } from './conversation';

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
