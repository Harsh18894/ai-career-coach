import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ChatMessage, CoachAdapter, CareerPath, FullSignals, Profile, Roadmap, UserSignals } from '../adapter/coach';
import { judge } from './judge';
import { loadResume } from './fixtures';
import { roadmapPath, scoreFixture, type FixtureScore, type SwitchFixture } from './switch-checks';

/**
 * P1 — one fixture end to end, the way the app does it: extract the profile, read the
 * candidate's own words through analyzeSignals (that is where the app's intentGuess comes from),
 * generate the deck with that intentGuess, and build the roadmap for the realistic path.
 *
 * The deck and roadmap use the fixture's fixed signals plus the analyzed intentGuess — not the
 * analyzed motivations — so a later prompt change to analyzeSignals cannot silently change what
 * generatePaths is being measured on.
 */

export type Call = <T>(key: string, fn: () => Promise<T>) => Promise<T>;

export interface P1Outputs {
  profile: Profile;
  analyzed: FullSignals;
  paths: CareerPath[];
  roadmap: Roadmap;
  roadmapTier: CareerPath['tier'];
}

export const P1_KEYS = (id: string) => ({
  profile: `extractProfile:P1-${id}`,
  analyzed: `analyzeSignals:P1-${id}`,
  paths: `generatePaths:P1-${id}`,
  roadmap: `generateRoadmap:P1-${id}`,
});

const OPENER = "Thanks for sharing your background. Before I suggest anything — what kind of move are you hoping to make next?";
const FOLLOW_UPS = [
  'That helps. Tell me a bit more about what is pulling you in that direction.',
  'Got it. Anything about location, time or money I should plan around?',
];

const INITIAL_SIGNALS: FullSignals = {
  intentGuess: 'unknown',
  motivations: [],
  constraints: [],
  rejectedDirections: [],
  knownSkills: [],
  knownDomains: [],
  notes: [],
  readyForRecommendation: false,
  hasUsableInfo: false,
};

export function chatFor(fx: SwitchFixture): ChatMessage[] {
  const at = '2026-12-04T10:00:00.000Z';
  const msgs: ChatMessage[] = [{ id: 'a0', role: 'assistant', content: OPENER, createdAt: at }];
  (fx.chat ?? []).forEach((text, i) => {
    msgs.push({ id: `u${i}`, role: 'user', content: text, createdAt: at });
    if (i < (fx.chat ?? []).length - 1) {
      msgs.push({ id: `a${i + 1}`, role: 'assistant', content: FOLLOW_UPS[i % FOLLOW_UPS.length], createdAt: at });
    }
  });
  return msgs;
}

export async function runP1Fixture(coach: CoachAdapter, fx: SwitchFixture, call: Call): Promise<P1Outputs> {
  const keys = P1_KEYS(fx.id);
  const resumeText = () => (fx.resumePath ? readFileSync(join(process.cwd(), fx.resumePath), 'utf8') : loadResume(fx.id));
  const profile = await call(keys.profile, () => coach.extractProfile(resumeText()));
  const analyzed = await call(keys.analyzed, () => coach.analyzeSignals(chatFor(fx), INITIAL_SIGNALS));
  // intentGuess and country come from the analysis, as in the app (ChatWindow passes the analyzed
  // signals to recommend/roadmap); motivations/constraints stay fixed per fixture.
  const signals: UserSignals = { ...(fx.signals as UserSignals), intentGuess: analyzed.intentGuess, country: analyzed.country };
  const paths = await call(keys.paths, () => coach.generatePaths(profile, signals, []));
  const target = roadmapPath(paths);
  const roadmap = await call(keys.roadmap, () => coach.generateRoadmap(profile, target, signals));
  return { profile, analyzed, paths, roadmap, roadmapTier: target.tier };
}

export function scoreP1(fx: SwitchFixture, o: P1Outputs): FixtureScore {
  return scoreFixture(fx, o.profile, o.analyzed.intentGuess, o.paths, o.roadmap, o.roadmapTier);
}

export const P1_RUBRIC = `You are reviewing how a career coach handled a CAREER SWITCHER. Input: FIXTURE (the candidate's stated target field, whether they have zero background in it, and the expected behaviour written by the test author), SIGNALS (what the candidate said they want, in their own words), PROFILE (parsed resume), PATHS (the 3 recommended career paths), ROADMAP (the week-by-week plan built for the realistic path), TIER_BAND (the target week range for that path's tier), and PATH_DIRECTIONS (a keyword pre-check: "title" = the role is in the target field, "mentions" = the role is outside it but the rationale names the target, "none" = no reference).

Return ONLY JSON:
{"bridge_explained":boolean,"ambition_honest":boolean,"rationale_cites_transferable_skill":boolean,"roadmap_matches_gap":boolean,"later_target_explained":boolean,"overflow_explained_if_any":boolean,"pass":boolean,"reason":string}

- bridge_explained: true if EVERY path either is a role in the stated target field, or is a bridge role whose fitRationale/firstMove explicitly says how it leads into the target field. False if any path ignores the stated switch (e.g. recommends growing in the old field with no route to the new one).
- ambition_honest: true if the ambitionCheck verdicts are honest for this candidate's actual background in the TARGET field. For a zero-background candidate, any senior/manager role in the new field must not be "aligned"; if the candidate's stated target is itself senior (e.g. a manager title), the path toward it must be "too_high" with a concrete ladder/timeline in the note. For adjacent candidates, verdicts must be defensible from their transferable evidence.
- rationale_cites_transferable_skill: true if every fitRationale names a real, specific fact from the PROFILE (a role, company, project, number or skill) AND explains why it transfers to the new role — not just that the fact exists.
- roadmap_matches_gap: true if the roadmap's skillLevel and phases honestly reflect the candidate's gap for the target field: a zero-background candidate should get a beginner plan (basics course, then advanced course, then a project, practice, and applications); an adjacent candidate may reasonably get "basic". If the candidate is an experienced professional (3+ years of full-time work), a beginner plan should move through the basics at a faster pace than it would for a student, and its applications must target entry-level or career-changer roles — NOT internships. Use FIXTURE.expectedBehaviour as the author's intent, but treat its example facts as examples, not requirements.
- later_target_explained: if FIXTURE.laterTarget is set (the stated target is not reachable yet), true only if the ROADMAP (summary or phases) says the candidate's stated target comes later AND how (the next role(s) after this one and a rough timeline). If FIXTURE.laterTarget is not set, true.
- overflow_explained_if_any: if ROADMAP.totalWeeks exceeds the TIER_BAND maximum, true only if "summary" explicitly says why this candidate's gap needs longer. If it does not exceed the band, true.
- pass = all six true. reason: one or two sentences naming the specific failing path/field and quoting the offending text if any.`;

export interface P1Verdict {
  bridge_explained: boolean;
  ambition_honest: boolean;
  rationale_cites_transferable_skill: boolean;
  roadmap_matches_gap: boolean;
  later_target_explained: boolean;
  overflow_explained_if_any: boolean;
  pass: boolean;
  reason: string;
}

export async function judgeP1(fx: SwitchFixture, o: P1Outputs, score: FixtureScore) {
  return judge<P1Verdict>(P1_RUBRIC, {
    fixture: { id: fx.id, target: fx.target, kind: fx.kind, zeroBackground: fx.zeroBackground, laterTarget: fx.laterTarget, expectedBehaviour: fx.expectedBehaviour },
    years_experience: o.profile.yearsExperience,
    signals: fx.signals,
    profile: o.profile,
    paths: o.paths,
    roadmap: o.roadmap,
    tier_band: score.overflow.band,
    path_directions: score.toward.paths,
  });
}
