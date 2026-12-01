import { describe, expect, it, vi } from 'vitest';

vi.mock('./client', () => ({ getOpenAIClient: () => ({}) }));
const { tenureLabel, profileForPrompt, TENURE_RULE, MENTOR_SYSTEM_PROMPT } = await import('./coach');

/* Tenure is put into words in code, so a model is never the one rounding 50 months to
 * "five years" (it did, on the held-out set). */

describe('tenureLabel', () => {
  it('never rounds up', () => {
    expect(tenureLabel(50)).toBe('4 years 2 months');
    expect(tenureLabel(59)).toBe('4 years 11 months');
    expect(tenureLabel(11)).toBe('11 months');
  });
  it('reads naturally at the edges', () => {
    expect(tenureLabel(12)).toBe('1 year');
    expect(tenureLabel(13)).toBe('1 year 1 month');
    expect(tenureLabel(24)).toBe('2 years');
    expect(tenureLabel(1)).toBe('1 month');
    expect(tenureLabel(0)).toBe('0 months');
  });
});

describe('profileForPrompt', () => {
  const profile = {
    yearsExperience: 8,
    currentLevel: 'IC' as const,
    roleHistory: [
      { title: 'Group Reporting Specialist', company: 'Nordhafen Shipping', durationMonths: 50 },
      { title: 'Intern', company: null, durationMonths: null },
    ],
    skills: [],
    domains: [],
    countriesDetected: [],
    notableTransitions: [],
    tensions: [],
    inferredPersona: 'grow' as const,
  };

  it('adds the tenure in words to each role with a known duration, and leaves the rest alone', () => {
    const shown = JSON.parse(profileForPrompt(profile));
    expect(shown.roleHistory[0]).toMatchObject({ durationMonths: 50, tenure: '4 years 2 months' });
    expect(shown.roleHistory[1]).not.toHaveProperty('tenure');
    expect(profile.roleHistory[0]).not.toHaveProperty('tenure'); // the stored profile is untouched
  });

  it('can be compact for the chat prompt', () => {
    expect(profileForPrompt(profile, 0)).not.toContain('\n');
  });
});

describe('TENURE_RULE', () => {
  it('is in the system prompt the paths, opener and chat use', () => {
    expect(MENTOR_SYSTEM_PROMPT).toContain(TENURE_RULE);
  });
});
