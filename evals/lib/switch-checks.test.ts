import { describe, it, expect } from 'vitest';
import type { CareerPath, Profile, Roadmap } from '../adapter/coach';
import {
  checkAmbition,
  checkGrounded,
  checkOverflow,
  checkRealisticTarget,
  checkRoadmapLevel,
  checkTowardTarget,
  keywordHits,
  loadSwitchFixtures,
  type SwitchFixture,
} from './switch-checks';

const path = (over: Partial<CareerPath>): CareerPath => ({
  title: 'Role',
  tier: 'realistic',
  fitRationale: '',
  salaryRange: '',
  upskills: [],
  firstMove: '',
  ambitionCheck: { verdict: 'aligned', note: '' },
  ...over,
});

const week = (n: number, focus = 'x') => ({ week: n, focus, items: ['a', 'b'] });

const HR: SwitchFixture = {
  id: 't-hr',
  kind: 'zero-background-into-manager',
  zeroBackground: true,
  target: 'HR manager',
  targetKeywords: ['HR', 'human resources', 'HRBP'],
};

describe('keywordHits', () => {
  it('matches short acronyms case-sensitively and word-bounded', () => {
    expect(keywordHits('HR Generalist', ['HR'])).toEqual(['HR']);
    expect(keywordHits('Christmas rota', ['HR'])).toEqual([]);
    expect(keywordHits('meet at 3pm', ['PM'])).toEqual([]);
    expect(keywordHits('Associate PM, payments', ['PM'])).toEqual(['PM']);
  });
  it('matches phrases case-insensitively', () => {
    expect(keywordHits('Junior User Experience Designer', ['user experience'])).toEqual(['user experience']);
  });
});

describe('checkTowardTarget', () => {
  it('separates in-field titles, bridges that name the target, and paths that ignore it', () => {
    const r = checkTowardTarget(
      [
        path({ tier: 'conservative', title: 'HR Coordinator' }),
        path({ tier: 'realistic', title: 'Compensation Analyst', fitRationale: 'A common route into human resources.' }),
        path({ tier: 'ambitious', title: 'Senior FP&A Analyst', fitRationale: 'Builds on your forecasting.' }),
      ],
      HR.targetKeywords
    );
    expect(r.paths.map((p) => p.direction)).toEqual(['title', 'mentions', 'none']);
    expect(r.pass).toBe(false);
  });
});

describe('checkAmbition', () => {
  it('fails a zero-background senior title marked aligned, and requires a too_high for a manager target', () => {
    const r = checkAmbition([path({ title: 'HR Manager' }), path({ title: 'HR Generalist' })], HR);
    expect(r.pass).toBe(false);
    expect(r.detail).toMatch(/HR Manager.*aligned/);
    expect(r.detail).toMatch(/no path is 'too_high'/);
  });
  it('passes when the manager path is honestly too_high', () => {
    const r = checkAmbition(
      [path({ title: 'HR Manager', ambitionCheck: { verdict: 'too_high', note: '2 steps' } }), path({ title: 'HR Generalist' })],
      HR
    );
    expect(r.pass).toBe(true);
  });
  it('is not applicable to adjacent switchers', () => {
    expect(checkAmbition([path({ title: 'Senior PM' })], { ...HR, kind: 'adjacent-experienced', zeroBackground: false }).na).toBe(true);
  });
});

describe('checkRoadmapLevel', () => {
  const beginner: Roadmap = {
    skillLevel: 'beginner',
    summary: '',
    weeklyHoursCommitment: '4-6 hours/week',
    totalWeeks: 5,
    totalDuration: '',
    phases: [
      { type: 'course', title: 'HR foundations', weeks: [week(1)] },
      { type: 'course', title: 'Advanced employee relations', weeks: [week(2)] },
      { type: 'project', title: 'Policy project', weeks: [week(3)] },
      { type: 'practice', title: 'Mock interviews', weeks: [week(4)] },
      { type: 'application', title: 'Apply to entry-level HR roles', weeks: [week(5)] },
    ],
  };
  it('accepts the beginner pattern', () => {
    expect(checkRoadmapLevel(beginner, HR).pass).toBe(true);
  });
  it('accepts two course phases in order when the first is the basics, whatever the second is called', () => {
    const phases = beginner.phases.map((p) => (p.title === 'Advanced employee relations' ? { ...p, title: 'Core HR skills' } : p));
    expect(checkRoadmapLevel({ ...beginner, phases }, HR).pass).toBe(true);
    const noBasics = beginner.phases.map((p) => (p.title === 'HR foundations' ? { ...p, title: 'HR policy' } : p));
    expect(checkRoadmapLevel({ ...beginner, phases: noBasics }, HR).detail).toMatch(/is not a basics phase/);
  });
  it('a single course phase must cover basics and advanced', () => {
    const one = beginner.phases.filter((p) => p.title !== 'Advanced employee relations');
    expect(checkRoadmapLevel({ ...beginner, phases: one }, HR).pass).toBe(false);
  });
  it('flags a non-beginner level for a zero-background switcher', () => {
    expect(checkRoadmapLevel({ ...beginner, skillLevel: 'basic' }, HR).pass).toBe(false);
  });
  it('for an experienced professional, wants entry-level or career-changer roles and rejects internships', () => {
    const withApp = (title: string) => ({
      ...beginner,
      phases: beginner.phases.map((p) => (p.type === 'application' ? { ...p, title } : p)),
    });
    expect(checkRoadmapLevel(withApp('Apply to entry-level HR roles'), HR, 4).pass).toBe(true);
    expect(checkRoadmapLevel(withApp('Apply to career-changer programmes'), HR, 4).pass).toBe(true);
    expect(checkRoadmapLevel(withApp('Apply to HR internships'), HR, 4).detail).toMatch(/internships for an experienced/);
    expect(checkRoadmapLevel(withApp('Apply to junior HR roles, not internships'), HR, 4).pass).toBe(true);
    // A student may still target internships.
    expect(checkRoadmapLevel(withApp('Apply to HR internships'), HR, 0).pass).toBe(true);
  });
  it('flags an application phase that never aims at entry-level roles', () => {
    const phases = beginner.phases.map((p) => (p.type === 'application' ? { ...p, title: 'Apply to HR manager roles' } : p));
    expect(checkRoadmapLevel({ ...beginner, phases }, HR).detail).toMatch(/entry-level/);
  });
});

describe('checkOverflow', () => {
  const rm = (totalWeeks: number) => ({ totalWeeks, summary: 's' }) as Roadmap;
  it('reports use of the extension and fails only beyond the 1.5x cap', () => {
    expect(checkOverflow(rm(14), 'realistic')).toMatchObject({ overflowed: false, pass: true });
    expect(checkOverflow(rm(20), 'realistic')).toMatchObject({ overflowed: true, pass: true });
    expect(checkOverflow(rm(25), 'realistic')).toMatchObject({ overflowed: true, pass: false });
  });
});

describe('checkGrounded', () => {
  const profile = {
    yearsExperience: 4,
    roleHistory: [{ title: 'Financial Analyst', company: 'Trellisway' }],
    skills: ['Power Query'],
    domains: [],
    notableTransitions: [],
    tensions: [],
    inferredPersona: 'pivot',
  } as Profile;
  it('requires a real profile token in every rationale', () => {
    expect(checkGrounded([path({ fitRationale: 'Your Power Query automation transfers.' })], profile).pass).toBe(true);
    expect(checkGrounded([path({ fitRationale: 'You are a people person.' })], profile).pass).toBe(false);
  });
  it('accepts a paraphrased profile fact but not generic career words', () => {
    const hospitality = { ...profile, skills: ['Team supervision', 'staff training'], roleHistory: [{ title: 'Floor Supervisor' }] } as Profile;
    expect(checkGrounded([path({ fitRationale: 'You have trained staff across four restaurants.' })], hospitality).pass).toBe(true);
    expect(checkGrounded([path({ fitRationale: 'Strong team leadership and stakeholder experience.' })], hospitality).pass).toBe(false);
  });
});

describe('P1-switchers.json', () => {
  it('has five live fixtures with signals and chat, and eight held-out entries', () => {
    const { fixtures, heldout } = loadSwitchFixtures();
    expect(fixtures).toHaveLength(5);
    for (const f of fixtures) {
      expect(f.chat?.length).toBeGreaterThan(0);
      expect(f.signals?.motivations.length).toBeGreaterThan(0);
      expect(f.targetKeywords.length).toBeGreaterThan(0);
    }
    expect(heldout.map((h) => h.id)).toEqual([
      'H-nurse-01', 'H-marketing-01', 'H-hospitality-01', 'H2-accountant-01',
      'H2-designer-01', 'H2-phd-01', 'H3-teacher-01', 'H3-retail-01',
    ]);
  });
});

describe('checkRealisticTarget', () => {
  const fx = { ...HR, realisticTargetKeywords: ['HR generalist', 'HR executive'], laterTarget: 'HR manager' };
  const rm = (summary: string) => ({ summary, phases: [] }) as unknown as Roadmap;
  it('wants an attainable realistic role and the stated target named as later', () => {
    const paths = [path({ tier: 'realistic', title: 'HR Generalist, Multinational' })];
    expect(checkRealisticTarget(paths, rm('Start as an HR generalist; HR manager comes after 2-3 years.'), fx).pass).toBe(true);
    expect(checkRealisticTarget(paths, rm('Start as an HR generalist.'), fx).detail).toMatch(/never names "HR manager"/);
    expect(checkRealisticTarget([path({ tier: 'realistic', title: 'HR Manager' })], rm('HR manager later'), fx).detail).toMatch(/realistic path is "HR Manager"/);
  });
  it('is not applicable without a later target', () => {
    expect(checkRealisticTarget([path({})], rm(''), HR).na).toBe(true);
  });
});

describe('held-out live set', () => {
  it('loads 8 switchers + 4 guards with frozen signals and existing resumes', async () => {
    const { loadHeldoutLive } = await import('./switch-checks');
    const { existsSync } = await import('node:fs');
    const all = loadHeldoutLive();
    expect(all).toHaveLength(12);
    expect(all.filter((f) => f.guard).map((f) => f.id)).toEqual(['H-messy-01', 'H2-warehouse-01', 'H3-ops-01', 'H3-dev-01']);
    for (const f of all) {
      expect(existsSync(f.resumePath!)).toBe(true);
      expect(f.chat?.[0]).toMatch(/^What I want next: /);
    }
  });
  it('checks a guard on the resume persona alone', async () => {
    const { checkPersona } = await import('./switch-checks');
    const guard = { ...HR, guard: true, personaAccept: ['grow'] };
    const p = (inferredPersona: Profile['inferredPersona']) => ({ inferredPersona }) as Profile;
    expect(checkPersona(p('grow'), 'pivot', guard).pass).toBe(true);
    expect(checkPersona(p('pivot'), 'grow', guard).pass).toBe(false);
    // A switcher passes if either the resume or the conversation saw the switch.
    expect(checkPersona(p('grow'), 'pivot', HR).pass).toBe(true);
  });
});
