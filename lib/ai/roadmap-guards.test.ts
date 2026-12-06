import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CareerPath, Profile, Roadmap } from './schemas';
import type { UserSignals } from '../state/conversation';
import { applyRoadmapGuards, capReadiness, computeTotalWeeks, formatTotalDuration } from './roadmap-guards';

/* Two things about a roadmap are decided in code, not trusted from the model: the readiness level
 * for a fresh candidate chasing an out-of-reach goal, and the plan's total length. */

const structuredCompletion = vi.fn();
vi.mock('./client', () => ({ getOpenAIClient: () => ({}) }));
vi.mock('./resilience', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./resilience')>();
  return { ...actual, structuredCompletion: (...args: unknown[]) => structuredCompletion(...args) };
});
const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

const { generateRoadmap } = await import('./coach');

const week = (n: number) => ({ week: n, focus: `Week ${n}`, items: ['a', 'b'] });

function plan(skillLevel: Roadmap['skillLevel'], weeks: number[][], totalWeeks: number, totalDuration = `${totalWeeks} weeks`): Roadmap {
  const types = ['project', 'practice', 'application'] as const;
  return {
    skillLevel,
    summary: 'Summary.',
    weeklyHoursCommitment: '10-12 hours/week',
    totalWeeks,
    totalDuration,
    phases: weeks.map((ws, i) => ({ type: types[i] ?? 'application', title: `Phase ${i + 1}`, description: null, weeks: ws.map(week) })),
  };
}

const EIGHT_WEEKS = [[1, 2, 3, 4], [5, 6], [7, 8]];

describe('capReadiness', () => {
  it('caps "good" and "experienced" at "basic" for a fresh candidate on a too_high path', () => {
    expect(capReadiness('good', 'fresh', 'too_high')).toEqual({ level: 'basic', cappedFrom: 'good' });
    expect(capReadiness('experienced', 'fresh', 'too_high')).toEqual({ level: 'basic', cappedFrom: 'experienced' });
  });

  it('leaves "basic" and "beginner" alone', () => {
    expect(capReadiness('basic', 'fresh', 'too_high').cappedFrom).toBeNull();
    expect(capReadiness('beginner', 'fresh', 'too_high').cappedFrom).toBeNull();
  });

  it('never caps an experienced person, or a fresh candidate whose goal is in reach', () => {
    for (const band of ['early', 'building', 'experienced', 'senior'] as const) {
      expect(capReadiness('good', band, 'too_high')).toEqual({ level: 'good', cappedFrom: null });
    }
    expect(capReadiness('good', 'fresh', 'aligned')).toEqual({ level: 'good', cappedFrom: null });
    expect(capReadiness('good', 'fresh', 'too_low')).toEqual({ level: 'good', cappedFrom: null });
  });
});

describe('computeTotalWeeks and formatTotalDuration', () => {
  it('is the highest week number across all phases', () => {
    expect(computeTotalWeeks(plan('good', EIGHT_WEEKS, 6).phases)).toBe(8);
    expect(computeTotalWeeks(plan('good', [[1, 2], [3]], 3).phases)).toBe(3);
    expect(computeTotalWeeks([])).toBe(0);
  });

  it('labels the length in weeks, with a rough month count from 6 weeks up', () => {
    expect(formatTotalDuration(1)).toBe('1 week');
    expect(formatTotalDuration(4)).toBe('4 weeks');
    expect(formatTotalDuration(8)).toBe('8 weeks (~2 months)');
    expect(formatTotalDuration(14)).toBe('14 weeks (~3 months)');
    expect(formatTotalDuration(26)).toBe('26 weeks (~6 months)');
  });
});

describe('applyRoadmapGuards', () => {
  beforeEach(() => warn.mockClear());
  const ctx = { band: 'senior' as const, ambitionVerdict: 'aligned', pathTitle: 'Engineer' };

  it('replaces a wrong totalWeeks (6 on an 8-week plan, as seen live) and rebuilds the label, with a log', () => {
    const out = applyRoadmapGuards(plan('good', EIGHT_WEEKS, 6, '6 weeks (~1.5 months)'), ctx);
    expect(out.totalWeeks).toBe(8);
    expect(out.totalDuration).toBe('8 weeks (~2 months)');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('totalWeeks corrected: model said 6, the plan\'s weeks run to 8'));
  });

  it('keeps the model\'s own label when its totalWeeks was right', () => {
    const out = applyRoadmapGuards(plan('good', EIGHT_WEEKS, 8, '8 weeks (about 2 months)'), ctx);
    expect(out.totalWeeks).toBe(8);
    expect(out.totalDuration).toBe('8 weeks (about 2 months)');
    expect(warn).not.toHaveBeenCalled();
  });
});

/* ---- Through generateRoadmap itself, with the model call mocked ---------------------------- */

const SIGNALS: UserSignals = {
  intentGuess: 'unknown',
  motivations: ['become a VP of Engineering within 12 months'],
  constraints: [],
  rejectedDirections: [],
  knownSkills: [],
  knownDomains: [],
  country: 'United States',
  notes: [],
  readyForRecommendation: true,
  hasUsableInfo: true,
};

const tooHighPath = (title: string): CareerPath => ({
  title,
  tier: 'realistic',
  fitRationale: 'Cites a profile fact.',
  salaryRange: '$100k-$130k',
  upskills: ['System design', 'Testing'],
  firstMove: null,
  ambitionCheck: { verdict: 'too_high', note: 'Needs more-than-average effort; the ladder is ...' },
});

const GRADUATE: Profile = {
  name: 'Priya',
  yearsExperience: 0.7,
  currentRole: 'Recent Computer Science graduate',
  currentLevel: 'IC',
  roleHistory: [
    { title: 'Data Engineering Intern', company: 'Quill Analytics', durationMonths: 4 },
    { title: 'Frontend Engineering Intern', company: 'Marblewood Health', durationMonths: 4 },
  ],
  skills: ['React', 'TypeScript'],
  domains: ['software'],
  country: 'United States',
  countriesDetected: ['United States'],
  notableTransitions: [],
  tensions: [],
  inferredPersona: 'early_career',
};

const SENIOR_ENGINEER: Profile = {
  ...GRADUATE,
  name: 'Sam',
  yearsExperience: 11,
  currentRole: 'Senior Software Engineer',
  currentLevel: 'senior_IC',
  roleHistory: [{ title: 'Senior Software Engineer', company: 'Acme', durationMonths: 72 }],
  inferredPersona: 'grow',
};

const promptOf = (): string => structuredCompletion.mock.calls[0][1].messages[1].content;

describe('generateRoadmap: readiness cap and plan length decided in code', () => {
  beforeEach(() => {
    structuredCompletion.mockReset();
    warn.mockClear();
  });

  it('a fresh graduate aiming for VP is capped from "good" to "basic", and the cap is logged', async () => {
    structuredCompletion.mockResolvedValueOnce(plan('good', EIGHT_WEEKS, 8));

    const roadmap = await generateRoadmap(GRADUATE, tooHighPath('Junior Frontend Engineer'), SIGNALS);

    expect(roadmap.skillLevel).toBe('basic');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('readiness capped: "good" -> "basic"'));
    // The path title is logged as a length and fingerprint, never as text.
    expect(warn.mock.calls.flat().join('\n')).not.toContain('Junior Frontend Engineer');
    // The prompt also says so, so the plan is written for that level.
    expect(promptOf()).toContain('at most "basic"');
  });

  it('a senior engineer aiming for VP keeps "good": experienced people are never capped', async () => {
    structuredCompletion.mockResolvedValueOnce(plan('good', EIGHT_WEEKS, 8));

    const roadmap = await generateRoadmap(SENIOR_ENGINEER, tooHighPath('Engineering Manager'), SIGNALS);

    expect(roadmap.skillLevel).toBe('good');
    expect(warn).not.toHaveBeenCalledWith(expect.stringContaining('readiness capped'));
    expect(promptOf()).not.toContain('at most "basic"');
  });

  it('a fresh graduate whose goal is in reach is not capped', async () => {
    structuredCompletion.mockResolvedValueOnce(plan('good', EIGHT_WEEKS, 8));
    const aligned = { ...tooHighPath('Junior Frontend Engineer'), ambitionCheck: { verdict: 'aligned' as const, note: 'Fits.' } };

    const roadmap = await generateRoadmap(GRADUATE, aligned, SIGNALS);

    expect(roadmap.skillLevel).toBe('good');
  });

  it('a fresh candidate\'s "basic" plan starts week 1 with a basics check and is never told to skip the fundamentals', async () => {
    structuredCompletion.mockResolvedValueOnce(plan('basic', EIGHT_WEEKS, 8));

    await generateRoadmap(GRADUATE, tooHighPath('Junior Frontend Engineer'), SIGNALS);

    const prompt = promptOf();
    expect(prompt).toContain('week 1 starts with a short check of the basics');
    expect(prompt).toContain('never tell them to skip introductory material');
    expect(prompt).not.toContain('advanced-only (skip basics)');
  });

  it('an experienced candidate\'s "basic" plan keeps today\'s advanced-only wording', async () => {
    structuredCompletion.mockResolvedValueOnce(plan('basic', EIGHT_WEEKS, 8));

    await generateRoadmap(SENIOR_ENGINEER, tooHighPath('Engineering Manager'), SIGNALS);

    const prompt = promptOf();
    expect(prompt).toContain('advanced-only (skip basics)');
    expect(prompt).not.toContain('week 1 starts with a short check of the basics');
    expect(prompt).not.toContain('never tell them to skip introductory material');
  });

  it('totalWeeks comes from the plan\'s weeks, not the model\'s number', async () => {
    structuredCompletion.mockResolvedValueOnce(plan('good', EIGHT_WEEKS, 6, '6 weeks (~1.5 months)'));

    const roadmap = await generateRoadmap(SENIOR_ENGINEER, tooHighPath('Engineering Manager'), SIGNALS);

    expect(roadmap.totalWeeks).toBe(8);
    expect(roadmap.totalDuration).toBe('8 weeks (~2 months)');
  });
});
