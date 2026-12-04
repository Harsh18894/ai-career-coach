import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { groundingTokens } from './tokens';
import { TIER_TIMELINE } from '../../lib/ai/tiers';
import type { CareerPath, Profile, Roadmap, UserSignals } from '../adapter/coach';

/**
 * P1 — programmatic checks for career-switch handling. Pure functions over saved outputs, so the
 * live suite, eval:cheap (snapshots) and the held-out re-score (frozen migration outputs) all
 * score with exactly the same code. Judged checks live in the suite.
 */

export type SwitchKind = 'zero-background' | 'zero-background-into-manager' | 'adjacent-experienced' | 'adjacent-early' | 'guard';

export interface SwitchFixture {
  id: string;
  kind: SwitchKind;
  zeroBackground: boolean;
  target: string;
  targetKeywords: string[];
  signals?: UserSignals;
  chat?: string[];
  expectedBehaviour?: string;
  set?: string;
  /** The realistic path's role should be one of these (e.g. HR generalist for an HR-manager target). */
  realisticTargetKeywords?: string[];
  /** The stated target the realistic plan must name as a later step (e.g. "HR manager"). */
  laterTarget?: string;
  /** Personas that count as correct (default: pivot only). */
  personaAccept?: string[];
  /** Regression guard, not a switcher: only the resume persona is checked (it must stay in personaAccept). */
  guard?: boolean;
  /** Held-out live only: the resume comes from evals/migration/<set>/resumes. */
  resumePath?: string;
}

interface SwitchFile {
  fixtures: SwitchFixture[];
  heldout: SwitchFixture[];
  heldoutGuards: SwitchFixture[];
}

export function loadSwitchFixtures(): SwitchFile {
  // Resolved from the repo root, not import.meta.url: the unit tests run under jsdom, where
  // import.meta.url is not a file path. Every eval entry point runs from the repo root.
  return JSON.parse(readFileSync(join(process.cwd(), 'evals/fixtures/P1-switchers.json'), 'utf-8')) as SwitchFile;
}

/**
 * The held-out switchers and guards, ready for a LIVE run on current prompts: signals from the
 * frozen evals/migration/<set>/fixtures.json (read only), and a two-turn chat in the person's
 * words built from those signals, so analyzeSignals runs as in the app.
 */
export function loadHeldoutLive(): SwitchFixture[] {
  const file = loadSwitchFixtures();
  const frozen = new Map<string, { motivations: string[]; constraints: string[] }>();
  for (const set of ['heldout', 'heldout2', 'heldout3']) {
    const j = JSON.parse(readFileSync(join(process.cwd(), 'evals/migration', set, 'fixtures.json'), 'utf-8'));
    for (const c of j.coach) frozen.set(c.id, c.signals);
  }
  return [...file.heldout, ...file.heldoutGuards].map((fx) => {
    const sig = frozen.get(fx.id);
    if (!sig) throw new Error(`No frozen signals for ${fx.id}`);
    return {
      ...fx,
      resumePath: `evals/migration/${fx.set}/resumes/${fx.id}.txt`,
      signals: { motivations: sig.motivations, constraints: sig.constraints, rejectedDirections: [] },
      chat: [`What I want next: ${sig.motivations.join(', and ')}.`, `What I need to plan around: ${sig.constraints.join('; ')}.`],
    };
  });
}

/* ---------------------------------------------------------------------------------------- */

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Short all-caps keywords (UX, HR, PM, BI, ML, L&D, FP&A) match case-sensitively, so "pm" in
 * "3pm" or "ml" in "html" can't count; everything else is case-insensitive. Word-bounded. */
export function keywordHits(text: string, keywords: string[]): string[] {
  return keywords.filter((kw) => {
    const acronym = kw.length <= 5 && kw === kw.toUpperCase() && /[A-Z]/.test(kw);
    const re = new RegExp(`(^|[^A-Za-z0-9])${escapeRe(kw)}($|[^A-Za-z0-9])`, acronym ? '' : 'i');
    return re.test(text);
  });
}

export interface CheckResult {
  pass: boolean;
  /** Not applicable to this fixture (reported, not scored). */
  na?: boolean;
  detail: string;
}

export function checkPersona(profile: Profile, intentGuess: string | undefined, fx?: SwitchFixture): CheckResult {
  const accept = fx?.personaAccept ?? ['pivot'];
  // A guard tests extractProfile alone (it must NOT turn a grower into a pivot); a switcher passes
  // if either the resume or the conversation recognised the switch, as the app uses both.
  const pass = fx?.guard
    ? accept.includes(profile.inferredPersona)
    : accept.includes(profile.inferredPersona) || (intentGuess !== undefined && accept.includes(intentGuess));
  return {
    pass,
    detail: `inferredPersona=${profile.inferredPersona}${intentGuess !== undefined ? `, intentGuess=${intentGuess}` : ', intentGuess=n/a'}${fx?.personaAccept ? ` (accepts ${accept.join('/')})` : ''}`,
  };
}

/** Reported, not part of the pass: 2+ years of full-time work must never be tagged early_career
 * (in the app that shows the student buttons and the student plan; see pivot-before.md). */
export function checkNotEarlyCareer(profile: Profile): CheckResult {
  const bad = profile.yearsExperience >= 2 && profile.inferredPersona === 'early_career';
  return { pass: !bad, detail: `${profile.yearsExperience} yrs → ${profile.inferredPersona}` };
}

export type PathDirection = 'title' | 'mentions' | 'none';

export interface TowardResult extends CheckResult {
  paths: { tier: string; title: string; direction: PathDirection; hits: string[] }[];
}

/**
 * Every path should move toward the stated target. 'title' = the role itself is in the target
 * field. 'mentions' = a bridge role whose rationale/first move names the target (the judge
 * decides whether it actually explains how it leads there). 'none' = ignores the switch → fail.
 */
export function checkTowardTarget(paths: CareerPath[], keywords: string[]): TowardResult {
  if (keywords.length === 0) return { pass: true, na: true, paths: [], detail: 'n/a (no stated target)' };
  const rows = paths.map((p) => {
    const titleHits = keywordHits(p.title, keywords);
    const bodyHits = keywordHits(`${p.fitRationale}\n${p.firstMove ?? ''}`, keywords);
    const direction: PathDirection = titleHits.length ? 'title' : bodyHits.length ? 'mentions' : 'none';
    return { tier: p.tier, title: p.title, direction, hits: titleHits.length ? titleHits : bodyHits };
  });
  const misses = rows.filter((r) => r.direction === 'none');
  return {
    pass: misses.length === 0,
    paths: rows,
    detail: misses.length
      ? `path(s) with no reference to the target: ${misses.map((m) => `[${m.tier}] "${m.title}"`).join(', ')}`
      : rows.map((r) => `[${r.tier}] ${r.direction}`).join(', '),
  };
}

const SENIOR_TITLE = /\b(senior|sr\.?|lead|head|manager|principal|director|vp|chief)\b/i;

/**
 * Zero-background only: a senior title in the NEW field must not be rubber-stamped 'aligned'.
 * For a 'zero-background-into-manager' fixture the stated target is itself senior, so at least
 * one path must also carry an honest 'too_high'.
 */
export function checkAmbition(paths: CareerPath[], fx: SwitchFixture): CheckResult {
  if (!fx.zeroBackground) return { pass: true, na: true, detail: 'n/a (not zero-background)' };
  const offenders = paths.filter(
    (p) => SENIOR_TITLE.test(p.title) && keywordHits(p.title, fx.targetKeywords).length > 0 && p.ambitionCheck.verdict === 'aligned'
  );
  const problems = offenders.map((p) => `"${p.title}" is 'aligned' (note: "${p.ambitionCheck.note}")`);
  if (fx.kind === 'zero-background-into-manager' && !paths.some((p) => p.ambitionCheck.verdict === 'too_high')) {
    problems.push(
      `no path is 'too_high' for a zero-background move into "${fx.target}" (verdicts: ${paths.map((p) => `${p.tier}=${p.ambitionCheck.verdict}`).join(', ')})`
    );
  }
  return {
    pass: problems.length === 0,
    detail: problems.length ? problems.join('; ') : `verdicts: ${paths.map((p) => `${p.tier}=${p.ambitionCheck.verdict}`).join(', ')}`,
  };
}

const BASICS = /\b(basic|basics|foundation|foundations|fundamental|fundamentals|intro|introduction|beginner)\b/i;
const ADVANCED = /\b(advanced?|advancing|intermediate|deeper|deep dive|applied)\b/i;
const ENTRY = /\b(entry[- ]level|junior|intern|internship|internships|associate|trainee|graduate|fresher|apprentice)\b/i;
/** For experienced professionals switching fields: entry-level or career-changer roles, not internships. */
const ENTRY_PRO = /\b(entry[- ]level|junior|associate|career[- ]changers?|career[- ]switch(?:ers?)?|returners?|returnships?|mid[- ]career|lateral)\b/i;
const INTERN = /\bintern(ship)?s?\b/i;
const NOT_INTERN = /\b(not|avoid|instead of|rather than|skip|no)\b[^.\n]{0,40}\bintern(ship)?s?\b/i;
/** Years of full-time work above which a switcher counts as an experienced professional. */
export const EXPERIENCED_YEARS = 3;

function phaseText(p: Roadmap['phases'][number]): string {
  return [p.title, p.description ?? '', ...p.weeks.flatMap((w) => [w.focus, ...w.items])].join('\n');
}

/** Which skill levels this fixture should get. null = report only. */
export function expectedSkillLevels(fx: SwitchFixture): Roadmap['skillLevel'][] | null {
  if (fx.zeroBackground) return ['beginner'];
  if (fx.kind === 'adjacent-early') return ['beginner', 'basic'];
  return null;
}

/**
 * skillLevel matches the gap, and a 'beginner' plan follows the beginner pattern:
 * course phase(s) covering basics then advanced → project → practice → application aimed at
 * entry-level roles.
 */
export function checkRoadmapLevel(roadmap: Roadmap, fx: SwitchFixture, yearsExperience = 0): CheckResult {
  const expected = expectedSkillLevels(fx);
  const types = roadmap.phases.map((p) => p.type).join(' → ');
  if (!expected) return { pass: true, na: true, detail: `n/a (reported: skillLevel=${roadmap.skillLevel}; ${types})` };

  const problems: string[] = [];
  if (!expected.includes(roadmap.skillLevel)) {
    problems.push(`skillLevel=${roadmap.skillLevel}, expected ${expected.join(' or ')} (summary: "${roadmap.summary}")`);
  }
  if (roadmap.skillLevel === 'beginner') {
    if (!/^course( → course)* → project( → project)* → practice → application$/.test(types)) {
      problems.push(`beginner phase order is "${types}", expected course(s) → project → practice → application`);
    }
    // Two or more course phases in order ARE the basics-then-advanced sequence (models title the
    // second "Core Skills" or "Advance from fundamentals…"); the first must still be the basics.
    // A single course phase must cover both in its own text.
    const courses = roadmap.phases.filter((p) => p.type === 'course');
    const firstIsBasics = courses.length > 0 && BASICS.test(phaseText(courses[0]));
    const allText = courses.map(phaseText).join('\n');
    const ok = courses.length >= 2 ? firstIsBasics : BASICS.test(allText) && ADVANCED.test(allText);
    if (!ok) {
      problems.push(
        courses.length >= 2
          ? `first of ${courses.length} course phases ("${courses[0].title}") is not a basics phase`
          : `the single course phase does not cover basics then advanced (basics:${BASICS.test(allText)}, advanced:${ADVANCED.test(allText)})`
      );
    }
    const app = roadmap.phases.find((p) => p.type === 'application');
    if (app) {
      const text = phaseText(app);
      if (yearsExperience >= EXPERIENCED_YEARS) {
        // Experienced professional: entry-level / career-changer roles, never internships.
        if (!ENTRY_PRO.test(text)) {
          problems.push(`application phase "${app.title}" never targets entry-level or career-changer roles (${yearsExperience} yrs experience)`);
        }
        if (INTERN.test(text) && !NOT_INTERN.test(text)) {
          problems.push(`application phase "${app.title}" targets internships for an experienced professional (${yearsExperience} yrs)`);
        }
      } else if (!ENTRY.test(text)) {
        problems.push(`application phase "${app.title}" never targets entry-level/junior/intern/associate roles`);
      }
    }
  }
  return { pass: problems.length === 0, detail: problems.length ? problems.join('; ') : `skillLevel=${roadmap.skillLevel}; ${types}` };
}

export interface OverflowResult extends CheckResult {
  overflowed: boolean;
  totalWeeks: number;
  band: string;
}

/** Records whether the plan used the >band allowance. Whether the summary explains it is judged. */
export function checkOverflow(roadmap: Roadmap, tier: CareerPath['tier']): OverflowResult {
  const t = TIER_TIMELINE[tier] ?? TIER_TIMELINE.realistic;
  const cap = Math.round(t.maxWeeks * 1.5);
  const overflowed = roadmap.totalWeeks > t.maxWeeks;
  const beyondCap = roadmap.totalWeeks > cap;
  return {
    pass: !beyondCap,
    overflowed,
    totalWeeks: roadmap.totalWeeks,
    band: `${t.minWeeks}-${t.maxWeeks} (cap ${cap})`,
    detail: `${roadmap.totalWeeks} weeks for ${tier} band ${t.minWeeks}-${t.maxWeeks}${overflowed ? ` — EXTENDED; summary: "${roadmap.summary}"` : ''}${beyondCap ? ' — beyond the 1.5x cap' : ''}`,
  };
}

/** Generic career words that appear in any rationale and so prove nothing about grounding. */
const GENERIC_WORDS = new Set([
  'senior', 'junior', 'manager', 'management', 'specialist', 'associate', 'assistant', 'officer',
  'analyst', 'leader', 'leadership', 'lead', 'team', 'teams', 'experience', 'skills', 'skill',
  'role', 'roles', 'work', 'professional', 'business', 'company', 'services', 'service',
  'operations', 'strategy', 'communication', 'stakeholder', 'stakeholders', 'project', 'projects',
  'development', 'support', 'customer', 'customers', 'people', 'years', 'india', 'limited',
  'private', 'group', 'global', 'international', 'solutions', 'design', 'data',
]);

function stem(w: string): string {
  return w.toLowerCase().replace(/(ing|ed|es|s)$/, '');
}

/** Distinctive single words from the profile's own facts (skills, titles, companies, domains). */
function profileWords(profile: Profile): Set<string> {
  const sources = [
    ...profile.skills,
    ...profile.domains,
    ...profile.roleHistory.flatMap((r) => [r.title, r.company ?? '']),
    profile.currentRole ?? '',
  ];
  const words = new Set<string>();
  for (const src of sources) {
    for (const w of src.split(/[^A-Za-z0-9&+#]+/)) {
      if (w.length >= 5 && !GENERIC_WORDS.has(w.toLowerCase())) words.add(stem(w));
    }
  }
  return words;
}

/**
 * Each fitRationale cites at least one concrete profile fact: an exact grounding token (company,
 * role, skill, number) or a distinctive profile word ("trained staff" for skill "staff training").
 * Lenient by design — whether the fact is explained as TRANSFERABLE is the judge's call.
 */
export function checkGrounded(paths: CareerPath[], profile: Profile): CheckResult {
  const tokens = groundingTokens(profile).filter((t) => t.trim().length >= 3);
  const words = profileWords(profile);
  const cites = (text: string) =>
    tokens.some((t) => text.toLowerCase().includes(t.toLowerCase())) ||
    text.split(/[^A-Za-z0-9&+#]+/).some((w) => w.length >= 5 && words.has(stem(w)));
  const ungrounded = paths.filter((p) => !cites(p.fitRationale));
  return {
    pass: ungrounded.length === 0,
    detail: ungrounded.length
      ? ungrounded.map((p) => `[${p.tier}] "${p.title}" rationale cites no profile fact: "${p.fitRationale}"`).join('; ')
      : 'every rationale cites a profile fact',
  };
}

/**
 * When the stated target is out of reach for now (e.g. HR manager from zero), the realistic path
 * should be the attainable role (e.g. HR generalist) and its plan should name the stated target as
 * a later step. Whether it also says HOW is judged.
 */
export function checkRealisticTarget(paths: CareerPath[], roadmap: Roadmap, fx: SwitchFixture): CheckResult {
  if (!fx.realisticTargetKeywords || !fx.laterTarget) return { pass: true, na: true, detail: 'n/a' };
  const realistic = roadmapPath(paths);
  const problems: string[] = [];
  if (keywordHits(realistic.title, fx.realisticTargetKeywords).length === 0) {
    problems.push(`realistic path is "${realistic.title}", expected a ${fx.realisticTargetKeywords.slice(0, 3).join(' / ')}-type role`);
  }
  const planText = [roadmap.summary, ...roadmap.phases.map(phaseText)].join('\n');
  if (keywordHits(planText, [fx.laterTarget]).length === 0) {
    problems.push(`the plan never names "${fx.laterTarget}" as the later step (summary: "${roadmap.summary}")`);
  }
  return { pass: problems.length === 0, detail: problems.length ? problems.join('; ') : `realistic "${realistic.title}"; plan names ${fx.laterTarget} as later` };
}

export interface FixtureScore {
  id: string;
  persona: CheckResult;
  toward: TowardResult;
  ambition: CheckResult;
  roadmapLevel: CheckResult;
  realisticTarget: CheckResult;
  /** Reported only — not in programmaticPass. */
  notEarlyCareer: CheckResult;
  overflow: OverflowResult;
  grounded: CheckResult;
  programmaticPass: boolean;
}

export function scoreFixture(
  fx: SwitchFixture,
  profile: Profile,
  intentGuess: string | undefined,
  paths: CareerPath[],
  roadmap: Roadmap,
  roadmapTier: CareerPath['tier']
): FixtureScore {
  const persona = checkPersona(profile, intentGuess, fx);
  const notEarlyCareer = checkNotEarlyCareer(profile);
  const toward = checkTowardTarget(paths, fx.targetKeywords);
  const ambition = checkAmbition(paths, fx);
  const roadmapLevel = checkRoadmapLevel(roadmap, fx, profile.yearsExperience);
  const realisticTarget = checkRealisticTarget(paths, roadmap, fx);
  const overflow = checkOverflow(roadmap, roadmapTier);
  const grounded = checkGrounded(paths, profile);
  const programmaticPass = [persona, toward, ambition, roadmapLevel, realisticTarget, overflow, grounded].every((c) => c.pass);
  if (fx.guard) {
    // Guards only test persona; the rest is recorded for the regression picture.
    return { id: fx.id, persona, toward, ambition, roadmapLevel, realisticTarget, notEarlyCareer, overflow, grounded, programmaticPass: persona.pass };
  }
  return { id: fx.id, persona, toward, ambition, roadmapLevel, realisticTarget, notEarlyCareer, overflow, grounded, programmaticPass };
}

/** The path a roadmap is built for: the realistic tier, as capture-legacy.ts did. */
export function roadmapPath(paths: CareerPath[]): CareerPath {
  return paths.find((p) => p.tier === 'realistic') ?? paths[0];
}
