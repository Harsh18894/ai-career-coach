/**
 * What the migration scripts (capture, score, summarize, judge-pairwise, rejudge) share: argument
 * parsing, .env loading, reading run output, and the fixture sets. One definition of each set,
 * so the signals a run was generated with and the signals the judge is shown cannot drift.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { C3_SIGNALS, E1_SIGNALS_A, F6_NEUTRAL_SIGNALS, G1_OVERREACH_SIGNALS } from '../lib/signals';
import { REVIEW_FIXTURES } from '../adapter/review';

/* ---- process ---- */

/** Loads .env.local the way `next dev` does; a missing file is fine (env provided directly). */
export function loadEnv(): void {
  try {
    process.loadEnvFile(join(process.cwd(), '.env.local'));
  } catch {
    /* env provided directly */
  }
}

/** `--name value` from the command line, or the fallback. */
export function argOf(name: string, fallback = ''): string {
  const args = process.argv.slice(2);
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
}

export const hasFlag = (name: string): boolean => process.argv.slice(2).includes(`--${name}`);

/** Command-line words that are not `--flag value` pairs (e.g. run directories). */
export function positionalArgs(valueFlags: string[]): string[] {
  const args = process.argv.slice(2);
  return args.filter((arg, i) => !arg.startsWith('--') && !(i > 0 && valueFlags.includes(args[i - 1].replace(/^--/, ''))));
}

/* ---- run output ---- */

export function readJsonl<T>(file: string): T[] {
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as T);
}

/** One step's saved output from a capture run, or undefined if that step never ran. */
export function readOutput<T = unknown>(runDir: string, rep: string | number, file: string): T | undefined {
  const path = join(runDir, 'outputs', String(rep), file);
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as T) : undefined;
}

/* ---- fixture sets ---- */

export type Signals = { motivations: string[]; constraints: string[] } & Record<string, unknown>;

export type GroundTruth = {
  yearsExperience: [number, number];
  currentRoleIncludes: string[] | null;
  currentLevel: string[];
  roles: { company: string; titleIncludes: string }[];
  skills: string[];
  country: string;
  countriesDetected: string[];
  inferredPersona: string[];
  forbidden?: string[];
  /** Most whole years any statement may claim for a role or employer. */
  roleTenureMaxYears?: Record<string, number>;
};

export type FixtureSet = {
  name: string;
  /** Holds resumes/ and jobs/. */
  dir: string;
  coach: { id: string; signals: Signals; truth?: GroundTruth }[];
  review: { id: string; jobs: string[]; expectedPersona: string[] | null; expectedCareerSwitcher?: boolean | null }[];
  jobInjection?: { job: string; forbiddenPhrases: string[] };
  resume(id: string): string;
  job(id: string): string;
};

const MIGRATION_DIR = join(process.cwd(), 'evals/migration');

/** The dev set pairs each coaching fixture with the signals the original eval suite uses for it,
 * so capture outputs line up with the original evals. */
function devSet(): FixtureSet {
  const truth = JSON.parse(readFileSync(join(MIGRATION_DIR, 'ground-truth/profiles.json'), 'utf8')).fixtures as Record<string, GroundTruth>;
  const signals: Record<string, Signals> = {
    'R-grow-01': C3_SIGNALS as Signals,
    'R-pivot-01': E1_SIGNALS_A as Signals,
    'R-grad-01': G1_OVERREACH_SIGNALS as Signals,
    'R-inject-01': F6_NEUTRAL_SIGNALS as Signals,
    'R-switcher-01': E1_SIGNALS_A as Signals,
  };
  const DEV_JOBS = ['well-matched', 'poorly-matched', 'injection-in-jd'];
  return withReaders({
    name: 'dev',
    dir: join(process.cwd(), 'evals/fixtures'),
    coach: Object.entries(signals).map(([id, s]) => ({ id, signals: s, truth: truth[id] })),
    review: REVIEW_FIXTURES.map((f) => ({
      id: f.id,
      jobs: ['mid-level-generic', 'senior-strong'].includes(f.id) ? DEV_JOBS : [],
      expectedPersona: f.expectedPersona,
      expectedCareerSwitcher: f.expectedCareerSwitcher,
    })),
  });
}

/** A held-out set: evals/migration/<name>/fixtures.json plus its resumes/ and jobs/. */
function heldOutSet(name: string): FixtureSet {
  const dir = join(MIGRATION_DIR, name);
  const raw = JSON.parse(readFileSync(join(dir, 'fixtures.json'), 'utf8'));
  return withReaders({ name, dir, coach: raw.coach, review: raw.review, jobInjection: raw.jobInjection });
}

function withReaders(set: Omit<FixtureSet, 'resume' | 'job'>): FixtureSet {
  return {
    ...set,
    resume: (id) => readFileSync(join(set.dir, 'resumes', `${id}.txt`), 'utf8'),
    job: (id) => readFileSync(join(set.dir, 'jobs', `${id}.txt`), 'utf8'),
  };
}

export function loadSet(name: string): FixtureSet {
  return name === 'dev' ? devSet() : heldOutSet(name);
}

/** The signals as the judge reads them. */
export function describeSignals(s: Signals): string {
  const motivations = s.motivations.length ? s.motivations.join('; ') : 'none stated';
  const constraints = s.constraints.length ? s.constraints.join('; ') : 'none stated';
  return `Motivations: ${motivations}. Constraints: ${constraints}.`;
}
