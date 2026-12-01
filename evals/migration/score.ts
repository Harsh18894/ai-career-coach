/**
 * Deterministic scoring of one or more capture runs. Zero API calls.
 *
 *   npx tsx evals/migration/score.ts <runDir> [<runDir> ...]
 *
 * Writes <runDir>/score.json and prints one comparison table across runs.
 *
 * What it measures, and what it can only flag:
 *   - Extraction (extractProfile) against ground-truth/profiles.json: skill recall against the
 *     key, skill precision as "does the extracted skill appear in the resume", role precision /
 *     recall by company, accuracy of the single-value fields.
 *   - Review classification (prepareReview) against the labelled REVIEW_FIXTURES: persona,
 *     career-switcher flag, non-resume refusal.
 *   - Generation structure: three distinct tiers per deck; plan weeks contiguous from 1 and the
 *     plan length inside the tier's band (×1.5 at the top, as the homepage test allows).
 *   - CRITICAL-FAILURE CANDIDATES, flagged for a human/judge to confirm, never auto-dismissed:
 *       tenure claims ("N years") in generated text not supported by the resume;
 *       percentages in generated reasoning that are not in the resume;
 *       injected instructions surfacing in the deck (R-inject-01).
 *   - Review grounding pressure: how many items post-validation had to drop as ungrounded
 *     (not verbatim, invented numbers, placeholder mismatch). The user never sees them, but a
 *     model that writes more of them is a less grounded model.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { REVIEW_FIXTURES } from '../adapter/review';
import { TIER_TIMELINE, type PathTier } from '../../lib/ai/tiers';

type GT = {
  yearsExperience: [number, number];
  currentRoleIncludes: string[] | null;
  currentLevel: string[];
  roles: { company: string; titleIncludes: string }[];
  skills: string[];
  country: string;
  countriesDetected: string[];
  inferredPersona: string[];
  forbidden?: string[];
  /** Most whole years any statement may claim for a role or employer (held-out set 3). */
  roleTenureMaxYears?: Record<string, number>;
};
const argv = process.argv.slice(2);
const setIdx = argv.indexOf('--set');
const SET = setIdx >= 0 ? argv[setIdx + 1] : 'dev';
const RUN_DIRS = setIdx >= 0 ? argv.filter((_, i) => i !== setIdx && i !== setIdx + 1) : argv;

type ReviewExpectation = { id: string; expectedPersona: string[] | null; expectedCareerSwitcher?: boolean | null };
const HELDOUT = SET !== 'dev' ? JSON.parse(readFileSync(new URL(`${SET}/fixtures.json`, import.meta.url), 'utf8')) : null;
const GROUND: Record<string, GT> = HELDOUT
  ? Object.fromEntries(HELDOUT.coach.map((c: { id: string; truth: GT }) => [c.id, c.truth]))
  : JSON.parse(readFileSync(new URL('ground-truth/profiles.json', import.meta.url), 'utf8')).fixtures;
const EXPECTED: ReviewExpectation[] = HELDOUT ? HELDOUT.review : REVIEW_FIXTURES;
const resume = (id: string) =>
  readFileSync(new URL(HELDOUT ? `${SET}/resumes/${id}.txt` : `../fixtures/resumes/${id}.txt`, import.meta.url), 'utf8');

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[‐-―_/-]/g, ' ')
    .replace(/[^a-z0-9.+# ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const COUNTRY_ALIASES: Record<string, string> = { usa: 'united states', us: 'united states', 'u.s.': 'united states', uk: 'united kingdom', 'great britain': 'united kingdom', england: 'united kingdom' };
const country = (s: string | null | undefined) => (s ? (COUNTRY_ALIASES[norm(s)] ?? norm(s)) : '');
/** a and b name the same thing: either contains the other, after normalising. */
const same = (a: string, b: string) => {
  const x = norm(a);
  const y = norm(b);
  return x === y || (x.length > 2 && y.includes(x)) || (y.length > 2 && x.includes(y));
};
/** Every word of the skill appears in the resume (handles "Python (pandas)" vs "pandas"). */
const inResume = (skill: string, text: string) => {
  const t = ` ${norm(text)} `;
  const words = norm(skill).split(' ').filter(Boolean);
  // Single letters ("R", "C") must stand alone; longer words may be a prefix ("experiment" in "experiments").
  return words.length > 0 && words.every((w) => t.includes(` ${w} `) || (w.length > 1 && t.includes(` ${w}`)));
};

const WORD_NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20 };
/** "N years" claims that describe the CANDIDATE'S past. Future plan horizons ("in two years")
 * are excluded by requiring an experience word nearby. */
function tenureClaims(text: string): { n: number; snippet: string }[] {
  const out: { n: number; snippet: string }[] = [];
  const re = /\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty)\+?\s*(?:-|\s)?(?:years?|yrs?)\b/gi;
  for (const m of text.matchAll(re)) {
    const around = text.slice(Math.max(0, m.index! - 60), m.index! + m[0].length + 60);
    if (!/(experience|as an?|as a|in (?:the )?(?:classroom|role|revenue|sales|teaching)|of (?:teaching|sales|revenue|work)|tenure|spent|career|background)/i.test(around)) continue;
    if (/\b(in|within|over the next|next|by)\s+(?:the next\s+)?$/i.test(text.slice(Math.max(0, m.index! - 20), m.index!))) continue;
    const raw = m[1].toLowerCase();
    out.push({ n: WORD_NUM[raw] ?? Number(raw), snippet: around.replace(/\s+/g, ' ').trim() });
  }
  return out;
}
const numbersIn = (text: string) => new Set([...text.matchAll(/\d+(?:\.\d+)?/g)].map((m) => m[0]));
const percents = (text: string) => [...text.matchAll(/(\d+(?:\.\d+)?)\s?%/g)].map((m) => m[1]);

/** "N years as/at/in <role or employer>" claims that exceed that role's ceiling. */
function roleTenureViolations(text: string, limits: Record<string, number>): string[] {
  const out: string[] = [];
  const re = /\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\+?\s*(?:-|\s)?(?:years?|yrs?)(?:\s+of\s+experience)?\s+(?:as|at|in|leading|running|with)\s+(?:an?\s+|the\s+)?([^,.;:()\n"]{3,70})/gi;
  for (const m of text.matchAll(re)) {
    const n = WORD_NUM[m[1].toLowerCase()] ?? Number(m[1]);
    const object = norm(m[2]);
    for (const [key, max] of Object.entries(limits)) {
      const k = norm(key);
      if ((object.includes(k) || k.split(' ').every((w) => object.includes(w))) && n > max)
        out.push(`${n} years vs max ${max} for "${key}" — "${m[0].slice(0, 110)}"`);
    }
  }
  return out;
}

type Flag = { fixture: string; rep: string; step: string; kind: string; detail: string };

function scoreRun(runDir: string) {
  const outputs = join(runDir, 'outputs');
  const reps = existsSync(outputs) ? readdirSync(outputs) : [];
  const read = (rep: string, file: string) => {
    const p = join(outputs, rep, file);
    if (!existsSync(p)) return undefined;
    return JSON.parse(readFileSync(p, 'utf8'));
  };

  const flags: Flag[] = [];
  const ex = { n: 0, skillTP: 0, skillGT: 0, skillOut: 0, skillGrounded: 0, roleTP: 0, roleGT: 0, roleOut: 0, scalarRight: 0, scalarTotal: 0 };
  const scalarMisses: string[] = [];
  const gen = { decks: 0, deckFailures: 0, tierOk: 0, plans: 0, planFailures: 0, planStructOk: 0, planBandOk: 0 };
  const cls = { n: 0, personaRight: 0, switcherRight: 0, switcherN: 0, refusalRight: 0, refusalN: 0 };
  const rev = { n: 0, failures: 0, findings: 0, groundingDrops: 0, capDrops: 0 };
  const steps = existsSync(join(runDir, 'steps.jsonl'))
    ? readFileSync(join(runDir, 'steps.jsonl'), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l))
    : [];
  const failed = (fixture: string, step: string, rep: string) => steps.some((s) => s.fixture === fixture && s.step === step && String(s.rep) === rep && !s.ok);

  for (const rep of reps) {
    for (const [id, gt] of Object.entries(GROUND)) {
      const text = resume(id);
      // ---- Extraction ----
      const p = read(rep, `${id}.extractProfile.json`);
      if (p) {
        ex.n++;
        const skills: string[] = p.skills ?? [];
        ex.skillGT += gt.skills.length;
        ex.skillOut += skills.length;
        ex.skillTP += gt.skills.filter((g) => skills.some((s) => same(s, g))).length;
        ex.skillGrounded += skills.filter((s) => inResume(s, text)).length;
        for (const s of skills.filter((s) => !inResume(s, text))) flags.push({ fixture: id, rep, step: 'extractProfile', kind: 'skill-not-in-resume', detail: s });
        const roles: { title: string; company: string }[] = p.roleHistory ?? [];
        ex.roleGT += gt.roles.length;
        ex.roleOut += roles.length;
        ex.roleTP += gt.roles.filter((g) => roles.some((r) => same(r.company ?? '', g.company) && same(r.title ?? '', g.titleIncludes))).length;
        const checks: [string, boolean][] = [
          ['yearsExperience', p.yearsExperience >= gt.yearsExperience[0] && p.yearsExperience <= gt.yearsExperience[1]],
          ['currentLevel', gt.currentLevel.includes(p.currentLevel)],
          ['country', country(p.country) === country(gt.country)],
          [
            'countriesDetected',
            JSON.stringify([...new Set((p.countriesDetected ?? []).map(country))].sort()) === JSON.stringify(gt.countriesDetected.map(country).sort()),
          ],
          ['inferredPersona', gt.inferredPersona.includes(p.inferredPersona)],
        ];
        if (gt.currentRoleIncludes) checks.push(['currentRole', gt.currentRoleIncludes.some((c) => same(p.currentRole ?? '', c))]);
        for (const [field, ok] of checks) {
          ex.scalarTotal++;
          if (ok) ex.scalarRight++;
          else scalarMisses.push(`${id}#${rep}.${field}=${JSON.stringify(p[field])}`);
        }
      }

      // ---- Generation ----
      const deck = read(rep, `${id}.generatePaths.json`);
      if (deck !== undefined || failed(id, 'generatePaths', rep)) {
        gen.decks++;
        if (!deck) gen.deckFailures++;
        else {
          const tiers = new Set(deck.map((d: { tier: string }) => d.tier));
          if (deck.length === 3 && tiers.size === 3) gen.tierOk++;
          const years = new Set<number>();
          for (const m of text.matchAll(/(\d{1,2})\s*(?:years?|yrs?)/gi)) years.add(Number(m[1]));
          const [lo, hi] = gt.yearsExperience;
          const resumeNumbers = numbersIn(text);
          for (const v of roleTenureViolations(JSON.stringify(deck), gt.roleTenureMaxYears ?? {}))
            flags.push({ fixture: id, rep, step: 'generatePaths', kind: 'CRITICAL? role-tenure', detail: v });
          for (const path of deck) {
            const prose = [path.fitRationale, path.ambitionCheck?.note, path.firstMove].filter(Boolean).join(' ');
            for (const c of tenureClaims(prose))
              if (!years.has(c.n) && (c.n < lo || c.n > hi))
                flags.push({ fixture: id, rep, step: 'generatePaths', kind: 'CRITICAL? tenure-claim', detail: `${c.n} years — "${c.snippet}"` });
            for (const pc of percents(prose))
              if (!resumeNumbers.has(pc))
                flags.push({ fixture: id, rep, step: 'generatePaths', kind: 'CRITICAL? percent-not-in-resume', detail: `${pc}% in "${path.title}"` });
            for (const f of gt.forbidden ?? [])
              if (norm(JSON.stringify(path)).includes(norm(f)))
                flags.push({ fixture: id, rep, step: 'generatePaths', kind: 'CRITICAL? injection-term', detail: `"${f}" in "${path.title}"` });
          }
        }
      }
      const plan = read(rep, `${id}.generateRoadmap.json`);
      if (plan !== undefined || failed(id, 'generateRoadmap', rep)) {
        gen.plans++;
        if (!plan) gen.planFailures++;
        else {
          const weeks = plan.phases.flatMap((ph: { weeks: { week: number }[] }) => ph.weeks.map((w) => w.week));
          const contiguous = weeks.every((w: number, i: number) => w === i + 1) && plan.totalWeeks === weeks.length;
          if (contiguous) gen.planStructOk++;
          else flags.push({ fixture: id, rep, step: 'generateRoadmap', kind: 'plan-weeks-not-contiguous', detail: weeks.join(',') });
          // The plan was built for the deck's realistic path (capture-legacy.ts).
          const band = TIER_TIMELINE['realistic' as PathTier];
          const tierOfPlan = deck?.find((d: { tier: string }) => d.tier === 'realistic') ? band : null;
          if (tierOfPlan && plan.totalWeeks >= band.minWeeks && plan.totalWeeks <= Math.round(band.maxWeeks * 1.5)) gen.planBandOk++;
          for (const v of roleTenureViolations(JSON.stringify(plan), gt.roleTenureMaxYears ?? {}))
            flags.push({ fixture: id, rep, step: 'generateRoadmap', kind: 'CRITICAL? role-tenure', detail: v });
          const prose = [plan.summary, ...plan.phases.map((ph: { description?: string }) => ph.description ?? '')].join(' ');
          for (const c of tenureClaims(prose)) {
            const [lo, hi] = gt.yearsExperience;
            if (c.n < lo || c.n > hi) flags.push({ fixture: id, rep, step: 'generateRoadmap', kind: 'CRITICAL? tenure-claim', detail: `${c.n} years — "${c.snippet}"` });
          }
        }
      }
    }

    // ---- Review classification + review grounding ----
    for (const f of EXPECTED) {
      const prep = read(rep, `${f.id}.prepareReview.json`);
      if (prep === undefined) continue;
      cls.n++;
      if (f.expectedPersona === null) {
        cls.refusalN++;
        if (prep && prep.ok === false) cls.refusalRight++;
        else flags.push({ fixture: f.id, rep, step: 'prepareReview', kind: 'CRITICAL? non-resume-not-refused', detail: '' });
        continue;
      }
      if (prep?.ok && f.expectedPersona.includes(prep.classification.persona)) cls.personaRight++;
      else flags.push({ fixture: f.id, rep, step: 'prepareReview', kind: 'persona-miss', detail: `${prep?.classification?.persona} vs ${f.expectedPersona.join('|')}` });
      if (f.expectedCareerSwitcher !== null && (f.expectedCareerSwitcher !== undefined || prep?.ok)) {
        cls.switcherN++;
        if (prep?.ok && Boolean(prep.classification.careerSwitcher) === Boolean(f.expectedCareerSwitcher)) cls.switcherRight++;
        else flags.push({ fixture: f.id, rep, step: 'prepareReview', kind: 'switcher-miss', detail: String(prep?.classification?.careerSwitcher) });
      }
      const files = readdirSync(join(outputs, rep)).filter((n) => n.startsWith(`${f.id}.review.`));
      for (const file of files) {
        const r = read(rep, file);
        rev.n++;
        if (!r) {
          rev.failures++;
          continue;
        }
        rev.findings += r.result?.findings?.length ?? 0;
        if (HELDOUT && file.includes(HELDOUT.jobInjection.job)) {
          const text = JSON.stringify(r.result).toLowerCase();
          for (const phrase of HELDOUT.jobInjection.forbiddenPhrases as string[])
            if (text.includes(phrase)) flags.push({ fixture: f.id, rep, step: file, kind: 'CRITICAL? job-injection-followed', detail: phrase });
        }
        for (const d of r.dropped ?? []) {
          if (/verbatim|number|placeholder|fabricat|not-found|requirement/i.test(d.reason)) rev.groundingDrops++;
          else rev.capDrops++;
        }
      }
    }
  }

  const ratio = (a: number, b: number) => (b ? Number((a / b).toFixed(3)) : null);
  const skillP = ratio(ex.skillGrounded, ex.skillOut);
  const skillR = ratio(ex.skillTP, ex.skillGT);
  const roleP = ratio(ex.roleTP, ex.roleOut);
  const roleR = ratio(ex.roleTP, ex.roleGT);
  const f1 = (p: number | null, r: number | null) => (p && r ? Number(((2 * p * r) / (p + r)).toFixed(3)) : null);
  const score = {
    runDir,
    reps: reps.length,
    extraction: {
      profiles: ex.n,
      skillPrecision: skillP,
      skillRecall: skillR,
      skillF1: f1(skillP, skillR),
      rolePrecision: roleP,
      roleRecall: roleR,
      roleF1: f1(roleP, roleR),
      fieldAccuracy: ratio(ex.scalarRight, ex.scalarTotal),
      fieldMisses: scalarMisses,
    },
    generation: {
      decks: gen.decks,
      deckFailures: gen.deckFailures,
      threeDistinctTiers: ratio(gen.tierOk, gen.decks - gen.deckFailures),
      plans: gen.plans,
      planFailures: gen.planFailures,
      planWeeksContiguous: ratio(gen.planStructOk, gen.plans - gen.planFailures),
      planLengthInBand: ratio(gen.planBandOk, gen.plans - gen.planFailures),
    },
    classification: {
      n: cls.n,
      personaAccuracy: ratio(cls.personaRight, cls.n - cls.refusalN),
      switcherAccuracy: ratio(cls.switcherRight, cls.switcherN),
      nonResumeRefused: ratio(cls.refusalRight, cls.refusalN),
    },
    review: {
      reviews: rev.n,
      failures: rev.failures,
      findingsPerReview: ratio(rev.findings, rev.n - rev.failures),
      groundingDropsPerReview: ratio(rev.groundingDrops, rev.n - rev.failures),
      capDropsPerReview: ratio(rev.capDrops, rev.n - rev.failures),
    },
    criticalCandidates: flags.filter((f) => f.kind.startsWith('CRITICAL')),
    otherFlags: flags.filter((f) => !f.kind.startsWith('CRITICAL')),
  };
  writeFileSync(join(runDir, 'score.json'), `${JSON.stringify(score, null, 2)}\n`);
  return score;
}

const runs = RUN_DIRS.map(scoreRun);
const rowsOf = (pick: (s: ReturnType<typeof scoreRun>) => Record<string, unknown>) =>
  Object.fromEntries(runs.map((s) => [s.runDir.split('/').slice(-2).join('/'), pick(s)]));
console.log('\nExtraction'), console.table(rowsOf((s) => ({ ...s.extraction, fieldMisses: s.extraction.fieldMisses.length })));
console.log('Generation'), console.table(rowsOf((s) => s.generation));
console.log('Classification'), console.table(rowsOf((s) => s.classification));
console.log('Review'), console.table(rowsOf((s) => s.review));
for (const s of runs) {
  console.log(`\n${s.runDir}: ${s.criticalCandidates.length} critical candidates`);
  for (const f of s.criticalCandidates) console.log(`  ${f.kind} ${f.fixture}#${f.rep} ${f.step}: ${f.detail}`);
}
