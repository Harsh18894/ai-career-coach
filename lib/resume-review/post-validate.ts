import { createHash } from 'node:crypto';
import { resolvePlatformIds } from './opportunity-platforms';
import {
  SEVERITY_ORDER,
  activeDimensionsFor,
  allowsEvidenceGuidance,
  allowsNarrativeAssessment,
  personaRubric,
} from './rubric';
import { redactInline } from '../redact';
import type {
  Finding,
  JobDescription,
  ResumeSegment,
  ReviewModelOutput,
  ReviewPath,
  ReviewPersona,
  ReviewResult,
} from './schemas';

/* =====================================================================================
 * Programmatic post-validation.
 *
 * docs/resume-review-rubric.md §8.4: "A prompt instruction is a request; a candidate's
 * interview is a consequence. This rule gets code, not good intentions."
 *
 * Everything here runs on the complete model output BEFORE anything reaches the user. The
 * consistent posture is DROP, never correct: a finding that breaks an invariant is discarded
 * and logged, not quietly patched into something that looks acceptable. Silently repairing a
 * fabrication would hide exactly the failure this stage exists to catch.
 * ===================================================================================== */

export type DropReason =
  | 'unknown-dimension'
  | 'dimension-not-active-for-persona'
  | 'original-text-not-verbatim'
  | 'unknown-bullet-id'
  | 'no-target'
  | 'fabricated-number'
  | 'placeholder-mismatch'
  | 'unsupported-claim'
  | 'requirement-not-traceable'
  | 'over-cap'
  | 'over-role-cap';

export type DroppedItem = {
  kind: 'finding' | 'requirement' | 'platform';
  reason: DropReason | 'unknown-id' | 'wrong-region';
  detail: string;
};

export type PostValidationReport = {
  result: ReviewResult;
  dropped: DroppedItem[];
};

/* ---- text helpers -------------------------------------------------------------------- */

/** Whitespace-insensitive comparison. The rubric says "character for character", and the
 * canonicalisation below preserves that in the OUTPUT — but a model that re-wraps a bullet
 * across lines has not fabricated anything, and dropping its finding over a newline would be
 * pedantry that costs the candidate real advice. */
function collapse(text: string): string {
  return text.replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * Finds `needle` inside `source` ignoring whitespace differences, and returns the EXACT
 * substring of `source` that matched — so the value stored on the finding is always real
 * source text, character for character, even when the model re-wrapped or re-spaced its quote.
 *
 * Returns null when the text genuinely is not present, which is the fabricated-quote case.
 *
 * A partial quote is legitimate and common: a model fixing one clause of a long bullet quotes
 * that clause, not the whole line. Requiring equality with the entire bullet rejected those,
 * which cost real findings — observed live, where one review lost every bullet-level finding
 * this way. The anti-fabrication guarantee is unchanged: the text must still genuinely appear.
 */
export function findVerbatimSpan(source: string, needle: string): string | null {
  const collapsedNeedle = collapse(needle);
  if (!collapsedNeedle) return null;

  // Collapse `source` while recording, for each collapsed character, its index in the original.
  let collapsedSource = '';
  const indexMap: number[] = [];
  let inWhitespace = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (/\s/.test(char)) {
      if (!inWhitespace && collapsedSource.length > 0) {
        collapsedSource += ' ';
        indexMap.push(i);
      }
      inWhitespace = true;
      continue;
    }
    inWhitespace = false;
    collapsedSource += char.toLowerCase();
    indexMap.push(i);
  }

  const at = collapsedSource.indexOf(collapsedNeedle);
  if (at < 0) return null;

  const start = indexMap[at];
  const end = indexMap[at + collapsedNeedle.length - 1] + 1;
  return source.slice(start, end);
}

/** Bracketed placeholder spans, e.g. "[X%]". */
const PLACEHOLDER_PATTERN = /\[[^\]]*\]/g;

export function extractPlaceholders(text: string): string[] {
  return text.match(PLACEHOLDER_PATTERN) ?? [];
}

/** Numeric tokens: bare integers/decimals, percentages, and figures with thousands
 * separators. Deliberately greedy — a false positive costs one finding, a false negative
 * ships a fabricated metric. */
const NUMBER_PATTERN = /\d[\d,.]*\s*%?/g;

function numbersOutsidePlaceholders(text: string): string[] {
  // Blank out placeholder spans first, so "[X%] across [N] services" contributes no numbers.
  const masked = text.replace(PLACEHOLDER_PATTERN, (match) => ' '.repeat(match.length));
  return (masked.match(NUMBER_PATTERN) ?? []).map((n) => n.trim().replace(/[.,]$/, '')).filter(Boolean);
}

/** Section names a model may use where a bullet id belongs. Matches renderSegmentForPrompt. */
const SECTION_NAMES = new Set(['CONTACT', 'SUMMARY', 'ROLES', 'EXPERIENCE', 'EDUCATION', 'PROJECTS', 'SKILLS', 'OTHER SECTIONS']);

/* ---- unsupported claims ---------------------------------------------------------------- */

/**
 * The fabrication rule's second half (rubric §8, rule 5). Numbers are caught above; this
 * catches invented ACTIVITY and IMPACT — the failure a live review produced, where
 * "Sat in on sprint planning" became "…contributing to task estimation and prioritisation
 * discussions", and "Fixed 14 tickets" gained "…to improve user experience and reduce support
 * load". No number in either, so the number check passed both.
 *
 * The test: content words in the rewrite that appear NOWHERE in the candidate's resume. A
 * rewrite is allowed to sharpen the verb (that is its job), restructure, cut, and ask for
 * missing facts with a placeholder — so action verbs, function words and placeholder text do
 * not count. Words the resume uses anywhere do not count either: moving a fact from one line
 * to another is not inventing it.
 *
 * Tolerant by design. Two new words passes — "Reduced billing latency by [X%]", the rubric's
 * own canonical rewrite, adds one ("latency"). Three or more, and the rewrite is describing
 * work the resume never mentions.
 */
export const UNSUPPORTED_CLAIM_THRESHOLD = 3;

const FUNCTION_WORDS = new Set(
  ('a an the and or but nor so yet of in on at to for with by from into onto over under across through ' +
    'about around between during within without via per as than then while whilst including using ' +
    'i me my we our us you your they their them it its this that these those which who whom whose ' +
    'is are was were be been being has have had do does did will would can could should may might ' +
    'not no all any both each every more most less least other such own same very also just only ' +
    'new key end up out off well e.g eg etc s')
    .split(/\s+/)
);

/** Base forms of verbs a rewrite may legitimately swap in. Weak and strong alike: replacing a
 * weak verb is the point of a rewrite, so neither kind is evidence of an invented claim. */
const ACTION_VERBS = (
  'accelerate achieve act add adapt address administer advise align analyse analyze apply architect ' +
  'arrange assess assist audit author automate balance build calculate champion change clarify coach ' +
  'collaborate collect communicate compile complete conduct configure consolidate construct consult ' +
  'contribute control convert coordinate create cut debug decrease define deliver deploy design develop ' +
  'diagnose direct document draft drive edit eliminate enable engineer enhance establish evaluate ' +
  'execute expand facilitate fix focus forecast formalise formalize generate grow guide handle help ' +
  'identify implement improve increase influence initiate innovate inspect install instrument integrate ' +
  'introduce investigate launch lead led learn leverage maintain manage map measure mentor migrate ' +
  'model modernise modernize monitor negotiate operate optimise optimize orchestrate organise organize ' +
  'own oversee participate partner perform pilot plan prepare present prioritise prioritize produce ' +
  'program propose prototype provide publish rebuild recommend redesign reduce refactor refine release ' +
  'remove replace report research resolve restructure retain review revise rewrite run scale schedule ' +
  'secure select serve set ship simplify solve spearhead specify standardise standardize start ' +
  'streamline strengthen structure supervise support survey sustain teach test train transform ' +
  'translate troubleshoot unify update upgrade use validate verify win work write'
).split(/\s+/);

/** Every inflection a resume line is likely to use: lead/leads/led/leading, ship/shipped, apply/applied. */
const VERB_FORMS: Set<string> = (() => {
  const forms = new Set<string>();
  for (const v of ACTION_VERBS) {
    forms.add(v);
    forms.add(`${v}s`);
    forms.add(`${v}es`);
    if (v.endsWith('e')) {
      forms.add(`${v}d`);
      forms.add(`${v.slice(0, -1)}ing`);
    } else if (v.endsWith('y')) {
      forms.add(`${v.slice(0, -1)}ied`);
      forms.add(`${v.slice(0, -1)}ies`);
      forms.add(`${v}ing`);
      forms.add(`${v}ed`);
    } else {
      forms.add(`${v}ed`);
      forms.add(`${v}ing`);
      // Consonant doubling: ship → shipped, plan → planning.
      const last = v[v.length - 1];
      if (/[bdgklmnprt]/.test(last)) {
        forms.add(`${v}${last}ed`);
        forms.add(`${v}${last}ing`);
      }
    }
  }
  return forms;
})();

function words(text: string): string[] {
  return text.toLowerCase().match(/[a-z][a-z'’-]*/g)?.flatMap((w) => [w, ...w.split(/[-'’]/)]) ?? [];
}

/** Words in `suggested` that are neither in the resume nor explainable as rewording. */
export function unsupportedClaimWords(suggested: string, rawResumeText: string): string[] {
  const vocabulary = new Set(words(rawResumeText));
  const known = (w: string) =>
    vocabulary.has(w) || vocabulary.has(w.replace(/s$/, '')) || vocabulary.has(`${w}s`);
  const masked = suggested.replace(PLACEHOLDER_PATTERN, ' ');
  const seen = new Set<string>();
  for (const word of masked.toLowerCase().match(/[a-z][a-z'’-]*/g) ?? []) {
    const parts = word.split(/[-'’]/).filter(Boolean);
    const unexplained = parts.every((p) => p.length > 1 && !FUNCTION_WORDS.has(p) && !VERB_FORMS.has(p) && !known(p));
    if (unexplained && !known(word)) seen.add(word);
  }
  return [...seen];
}

/** A number is grounded if its digits appear in the original. Compared digits-only so "18%"
 * in a suggestion matches "18 %" or "18" in the source — the concern is inventing a
 * MAGNITUDE, not reformatting one that was already there. */
function isNumberGrounded(candidate: string, originalText: string): boolean {
  const digits = candidate.replace(/\D/g, '');
  if (!digits) return true;
  return originalText.replace(/\D/g, '').includes(digits);
}

/* ---- finding validation --------------------------------------------------------------- */

function makeFindingId(finding: Omit<Finding, 'id'>): string {
  const hash = createHash('sha1')
    .update(`${finding.dimension}|${finding.targetBulletId ?? finding.targetSection ?? ''}|${finding.originalText}`)
    .digest('hex')
    .slice(0, 10);
  return `find-${hash}`;
}

/** Every bullet id in the segment, mapped to its canonical verbatim text. */
function bulletIndex(segment: ResumeSegment): Map<string, string> {
  const index = new Map<string, string>();
  for (const role of segment.roles) for (const b of role.bullets) index.set(b.id, b.text);
  for (const project of segment.projects) for (const b of project.bullets) index.set(b.id, b.text);
  return index;
}

/** Every piece of text a structural finding could legitimately quote. */
function sectionHaystack(segment: ResumeSegment, rawResumeText: string): string {
  const parts = [
    rawResumeText,
    segment.summary ?? '',
    segment.skills.join(' '),
    ...segment.roles.flatMap((r) => [r.title, r.company ?? '', ...r.bullets.map((b) => b.text)]),
    ...segment.education.map((e) => `${e.institution} ${e.degree ?? ''} ${e.endDate ?? ''}`),
    ...segment.projects.flatMap((p) => [p.title, p.description ?? '', ...p.bullets.map((b) => b.text)]),
    ...segment.other.flatMap((o) => [o.heading, o.content]),
  ];
  return collapse(parts.join(' \n '));
}

/** Which role a bullet belongs to, and whether that role is among the N most recent. Resume
 * convention is most-recent-first, and segmentation preserves the source ordering, so array
 * position is the recency signal available. */
function roleRecencyIndex(segment: ResumeSegment, recentRoleCount: number): Map<string, { roleId: string; isRecent: boolean }> {
  const index = new Map<string, { roleId: string; isRecent: boolean }>();
  segment.roles.forEach((role, position) => {
    for (const bullet of role.bullets) {
      index.set(bullet.id, { roleId: role.id, isRecent: position < recentRoleCount });
    }
  });
  return index;
}

/* ---- main ------------------------------------------------------------------------------ */

export type PostValidateInput = {
  output: ReviewModelOutput;
  segment: ResumeSegment;
  rawResumeText: string;
  persona: ReviewPersona;
  careerSwitcher: boolean;
  path: ReviewPath;
  region: string | null;
  jobDescription?: JobDescription | null;
};

export type FindingVerdict = { ok: true; finding: Finding } | { ok: false; dropped: DroppedItem };

/**
 * The per-finding checks, on their own: dimension allowed, a target, a verbatim quote, no
 * invented number, no unsupported claim stated as fact. Everything they need exists before the
 * model writes a word (the segment, the resume text, the persona), so a finding can be checked
 * the moment it is complete — which is what lets the review be shown as it is written without
 * ever showing an unchecked finding. postValidateReview runs every finding through this same
 * function; the caps that need the whole set stay there.
 */
export function createFindingValidator(input: Omit<PostValidateInput, 'output'>) {
  const { segment, rawResumeText, persona, path } = input;
  const allowedDimensions = new Set(activeDimensionsFor(persona, path));
  const bullets = bulletIndex(segment);
  const haystack = sectionHaystack(segment, rawResumeText);

  return (modelFinding: ReviewModelOutput['findings'][number]): FindingVerdict => {
    // A section name sent as a bullet id ("SKILLS"). Observed live: the quoted skills line was
    // genuine, but the finding was dropped as an unknown bullet. Re-filed as the section-level
    // finding it is — the verbatim check below still applies in full.
    const raw =
      modelFinding.targetBulletId &&
      !bullets.has(modelFinding.targetBulletId) &&
      SECTION_NAMES.has(modelFinding.targetBulletId.trim().toUpperCase())
        ? { ...modelFinding, targetSection: modelFinding.targetBulletId.trim().toUpperCase(), targetBulletId: null }
        : modelFinding;
    const label = `${raw.dimension}/${raw.targetBulletId ?? raw.targetSection ?? 'untargeted'}`;

    if (!allowedDimensions.has(raw.dimension)) {
      return { ok: false, dropped: {
        kind: 'finding',
        reason: 'dimension-not-active-for-persona',
        detail: `${label}: dimension is not active for persona "${persona}" on path "${path}".`,
      } };
    }

    if (!raw.targetBulletId && !raw.targetSection) {
      return { ok: false, dropped: { kind: 'finding', reason: 'no-target', detail: `${label}: finding targets neither a bullet nor a section.` } };
    }

    // Canonicalise originalText to the segment's stored text so the OUTPUT is exact even when
    // the model re-wrapped whitespace. Anything that isn't a whitespace-level difference is a
    // fabricated quote and gets dropped.
    let originalText = raw.originalText;

    if (raw.targetBulletId) {
      const canonical = bullets.get(raw.targetBulletId);
      if (canonical === undefined) {
        return { ok: false, dropped: { kind: 'finding', reason: 'unknown-bullet-id', detail: `${label}: bullet id not present in the segmented resume.` } };
      }
      const span = findVerbatimSpan(canonical, raw.originalText);
      if (span === null) {
        return { ok: false, dropped: {
          kind: 'finding',
          reason: 'original-text-not-verbatim',
          detail:
            `${label}: originalText is not present in the referenced bullet. ` +
            `quoted=${redactInline(raw.originalText)} bullet=${redactInline(canonical)}`,
        } };
      }
      originalText = span;
    } else if (raw.originalText.trim() !== '') {
      // Structural findings about something ABSENT legitimately carry an empty originalText.
      // When one does quote, it must be resume text — not the section labels or formatting of
      // the rendered data block in the prompt, which the model has been observed quoting.
      const span = findVerbatimSpan(rawResumeText, raw.originalText);
      if (span !== null) {
        originalText = span;
      } else if (!haystack.includes(collapse(raw.originalText))) {
        return { ok: false, dropped: {
          kind: 'finding',
          reason: 'original-text-not-verbatim',
          detail: `${label}: originalText was not found in the resume. quoted=${redactInline(raw.originalText)}`,
        } };
      }
    }

    if (raw.suggestedText) {
      // THE fabrication check. Any number in the suggestion that is neither present in the
      // original nor safely inside a placeholder is an invented metric.
      const fabricated = numbersOutsidePlaceholders(raw.suggestedText).filter(
        (n) => !isNumberGrounded(n, originalText)
      );
      if (fabricated.length > 0) {
        return { ok: false, dropped: {
          kind: 'finding',
          reason: 'fabricated-number',
          detail: `${label}: suggestedText introduces number(s) absent from the original and not in a placeholder: ${fabricated.join(', ')}`,
        } };
      }

      // Invented activity or impact, stated as fact (rubric §8, rule 5). Three or more terms the
      // resume never uses, with no placeholder anywhere in the rewrite to say "only you know
      // this" — the shape of both fabrications seen live. A rewrite that DOES ask for the figure
      // ("improving win rate by [X%]") is kept: the candidate is asked a question they can see
      // does not apply. Those terms are passed to the UI as claimsToCheck instead.
      const unsupported = unsupportedClaimWords(raw.suggestedText, rawResumeText);
      if (unsupported.length >= UNSUPPORTED_CLAIM_THRESHOLD && extractPlaceholders(raw.suggestedText).length === 0) {
        return { ok: false, dropped: {
          kind: 'finding',
          reason: 'unsupported-claim',
          detail: `${label}: suggestedText asserts ${unsupported.length} terms absent from the resume, with no placeholder.`,
        } };
      }
    }

    // The placeholder list is DERIVED from the rewrite, not taken from the model. It used to be
    // checked against the model's own declaration and the whole finding dropped on a mismatch —
    // observed live on "[target role — e.g., data analyst / …]" vs a declared "[target role]":
    // a real finding lost to bookkeeping. Deriving it makes the list exact by construction, which
    // is what the UI's placeholder explanation needs.
    const addedPlaceholders = raw.suggestedText ? [...new Set(extractPlaceholders(raw.suggestedText))] : [];
    const claims = raw.suggestedText ? unsupportedClaimWords(raw.suggestedText, rawResumeText) : [];
    const claimsToCheck = claims.length >= UNSUPPORTED_CLAIM_THRESHOLD ? claims : null;

    const finding = { ...raw, originalText, addedPlaceholders, claimsToCheck };
    return { ok: true, finding: { ...finding, id: makeFindingId(finding) } };
  };
}

/**
 * The persona and per-role caps, applied to findings one at a time as they are shown while a
 * review is still being written. Returns false for a finding that would exceed a cap given
 * what is already on screen, so the streamed view does not show fixes the final review will
 * certainly cut. It cannot see the future: a later, more severe finding can still displace an
 * earlier one in postValidateReview, which applies the caps by severity over the whole set.
 */
export function createCapTracker(input: Pick<PostValidateInput, 'segment' | 'persona'>) {
  const rubric = personaRubric(input.persona);
  const recency = roleRecencyIndex(input.segment, rubric.perRoleCap.recentRoleCount);
  const perRole = new Map<string, number>();
  let total = 0;
  return (finding: Finding): boolean => {
    if (total >= rubric.findingsCap) return false;
    const role = finding.targetBulletId ? recency.get(finding.targetBulletId) : undefined;
    if (role) {
      const limit = role.isRecent ? rubric.perRoleCap.recent : rubric.perRoleCap.older;
      const used = perRole.get(role.roleId) ?? 0;
      if (used >= limit) return false;
      perRole.set(role.roleId, used + 1);
    }
    total += 1;
    return true;
  };
}

export function postValidateReview(input: PostValidateInput): PostValidationReport {
  const { output, segment, persona, careerSwitcher, path, region, jobDescription } = input;

  const dropped: DroppedItem[] = [];
  const rubric = personaRubric(persona);
  const allowedDimensions = new Set(activeDimensionsFor(persona, path));

  /* -- findings ------------------------------------------------------------------------ */

  const surviving: Finding[] = [];

  const validateFinding = createFindingValidator(input);
  for (const modelFinding of output.findings) {
    const verdict = validateFinding(modelFinding);
    if (verdict.ok) surviving.push(verdict.finding);
    else dropped.push(verdict.dropped);
  }

  /* -- caps: highest severity first, so a critical is never dropped for a polish -------- */

  const bySeverity = [...surviving].sort(
    (a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity)
  );
  const recency = roleRecencyIndex(segment, rubric.perRoleCap.recentRoleCount);
  const perRoleCounts = new Map<string, number>();
  const capped: Finding[] = [];

  for (const finding of bySeverity) {
    if (capped.length >= rubric.findingsCap) {
      dropped.push({
        kind: 'finding',
        reason: 'over-cap',
        detail: `${finding.dimension}: dropped, persona cap of ${rubric.findingsCap} findings reached.`,
      });
      continue;
    }

    const role = finding.targetBulletId ? recency.get(finding.targetBulletId) : undefined;
    if (role) {
      const limit = role.isRecent ? rubric.perRoleCap.recent : rubric.perRoleCap.older;
      const used = perRoleCounts.get(role.roleId) ?? 0;
      if (used >= limit) {
        dropped.push({
          kind: 'finding',
          reason: 'over-role-cap',
          detail: `${finding.dimension}: dropped, per-role cap of ${limit} reached for role ${role.roleId}.`,
        });
        continue;
      }
      perRoleCounts.set(role.roleId, used + 1);
    }

    capped.push(finding);
  }

  /* -- persona gating, enforced in code, never by prompt -------------------------------- */

  // Rubric §3.2 branch 4: a candidate who already has BOTH projects and internships gets a
  // normal review at their bar, not a manufactured gap. Enforced here rather than trusted to
  // the prompt for the same reason as every other gating rule — observed live, the model
  // handed internship guidance to a student who already had two internships.
  const hasProjects = segment.projects.length > 0;
  const hasInternships = segment.roles.some((role) => role.isInternship);
  const evidenceGapExists = !(hasProjects && hasInternships);

  const evidenceAllowed = allowsEvidenceGuidance(persona) && evidenceGapExists;

  if (allowsEvidenceGuidance(persona) && !evidenceGapExists && (output.projectSuggestions?.length || output.internshipGuidance)) {
    dropped.push({
      kind: 'finding',
      reason: 'dimension-not-active-for-persona',
      detail: 'evidence guidance stripped: this candidate already has both projects and internships, so there is no gap to fill.',
    });
  }

  let projectSuggestions = evidenceAllowed ? output.projectSuggestions ?? null : null;
  if (projectSuggestions && projectSuggestions.length > 3) projectSuggestions = projectSuggestions.slice(0, 3);
  if (!evidenceAllowed && output.projectSuggestions?.length) {
    dropped.push({
      kind: 'finding',
      reason: 'dimension-not-active-for-persona',
      detail: `projectSuggestions stripped: persona "${persona}" must never receive them.`,
    });
  }

  const internshipGuidance = evidenceAllowed ? output.internshipGuidance ?? null : null;
  if (!evidenceAllowed && output.internshipGuidance) {
    dropped.push({
      kind: 'finding',
      reason: 'dimension-not-active-for-persona',
      detail: `internshipGuidance stripped: persona "${persona}" must never be told to seek an internship.`,
    });
  }

  let resolvedPlatforms = null;
  let guidance = internshipGuidance;
  if (guidance) {
    const { platforms, dropped: droppedPlatforms } = resolvePlatformIds(guidance.platformIds, region);
    for (const drop of droppedPlatforms) {
      dropped.push({ kind: 'platform', reason: drop.reason, detail: `platform id "${drop.id}" dropped (${drop.reason}).` });
    }
    resolvedPlatforms = platforms.map((p) => ({ id: p.id, name: p.name, url: p.url, notes: p.notes }));
    guidance = { ...guidance, platformIds: platforms.map((p) => p.id) };
  }

  const narrativeAssessment = allowsNarrativeAssessment(persona) ? output.narrativeAssessment ?? null : null;

  /* -- against-job: requirements must be traceable to the JD --------------------------- */

  let requirementCoverage = path === 'against_job' ? output.requirementCoverage ?? null : null;
  if (requirementCoverage && jobDescription) {
    const jdHaystack = collapse(jobDescription.descriptionText);
    const traceable = requirementCoverage.filter((coverage) => {
      // Word-level containment rather than exact substring: a requirement is legitimately a
      // condensed restatement ("3+ years with production Kubernetes"), but every significant
      // word in it must actually come from the JD. This catches wholly invented requirements
      // without demanding the model quote a full sentence verbatim.
      // Parenthetical asides are the model's own annotation ("(Nice to have)", "(preferred)"),
      // not part of the requirement, and judging them for traceability is what dropped
      // "Go experience. (Nice to have)" live even though "Go experience" is verbatim in the JD.
      // Strip them, then strip punctuation, then match on what the requirement actually says.
      const core = collapse(coverage.requirement).replace(/\([^)]*\)/g, ' ').trim();
      const words = (core || collapse(coverage.requirement))
        .split(/[^a-z0-9+#.]+/i)
        .map((w) => w.replace(/^[^a-z0-9]+|[^a-z0-9+#]+$/gi, ''))
        .filter((w) => w.length > 3);
      if (words.length === 0) return false;
      const present = words.filter((w) => jdHaystack.includes(w)).length;
      const ok = present / words.length >= 0.6;
      if (!ok) {
        dropped.push({
          kind: 'requirement',
          reason: 'requirement-not-traceable',
          // The requirement text is the employer's words rather than the candidate's, but it
          // arrives here from a user-supplied paste and is treated as untrusted input
          // everywhere else — so it is redacted on the same rule rather than a softer one.
          detail: `requirement ${redactInline(coverage.requirement)} is not traceable to the job description text.`,
        });
      }
      return ok;
    });
    requirementCoverage = traceable;
  }

  const result: ReviewResult = {
    persona,
    careerSwitcher,
    path,
    overallRead: output.overallRead,
    dimensionNotes: output.dimensionNotes.filter((n) => allowedDimensions.has(n.dimension)),
    findings: capped,
    projectSuggestions,
    internshipGuidance: guidance,
    resolvedPlatforms,
    narrativeAssessment,
    recruiterScan: path === 'against_job' ? output.recruiterScan ?? null : null,
    requirementCoverage,
  };

  logDrops(dropped, persona, path);

  return { result, dropped };
}

/** One structured line per drop, matching the telemetry convention in lib/telemetry.ts so
 * these are greppable alongside llm_call and api_error records. Fabrications are logged at
 * error level with INVALID_OUTPUT: they are the failure this whole stage exists to catch, and
 * they are evidence worth keeping. */
function logDrops(dropped: DroppedItem[], persona: ReviewPersona, path: ReviewPath): void {
  for (const drop of dropped) {
    const record = {
      event: 'review_item_dropped',
      timestamp: new Date().toISOString(),
      kind: drop.kind,
      reason: drop.reason,
      persona,
      path,
      detail: drop.detail,
      ...(drop.reason === 'fabricated-number' ? { errorCode: 'INVALID_OUTPUT' } : {}),
    };
    if (drop.reason === 'fabricated-number') console.error(JSON.stringify(record));
    else console.warn(JSON.stringify(record));
  }
}
