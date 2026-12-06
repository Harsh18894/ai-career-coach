/**
 * Which model, at which reasoning effort, each call site uses. One table instead of thirteen
 * hard-coded ids, so a model change is a reviewed edit here and a benchmark can try a candidate
 * without touching call sites.
 *
 * PRODUCTION below is what the app runs. Prompts, schemas, output caps (output-limits.ts) and
 * timeouts (resilience.ts) are unchanged by anything in this file.
 *
 * Overrides, for benchmarks and staged rollouts:
 *   HACHI_MODEL_OVERRIDES='{"generation":{"model":"gpt-6-luna","reasoning_effort":"low"}}'
 * Keys are a call site, a group (extraction | conversation | generation | review) or "*".
 * The most specific wins: call site, then group, then "*". An invalid value throws at the first
 * call, so a mistyped benchmark config cannot quietly fall back to the defaults and be
 * reported as a candidate's result.
 */
import type OpenAI from 'openai';

export type ReasoningEffort = Exclude<OpenAI.ReasoningEffort, null | 'minimal'>;
export type ModelChoice = { model: string; reasoning_effort: ReasoningEffort };

export const CALL_SITE_GROUPS = {
  /** Structured extraction and classification into a fixed schema. */
  extraction: ['extractProfile', 'analyzeSignals', 'detectCareerSwitch', 'segmentResume'],
  /** Short conversational turns the user reads. */
  conversation: [
    'streamChatTurn',
    'generateOpeningMessage',
    'generateUnderstandingTurn',
    'nextGuidedProfileQuestion',
    'buildProfileFromAnswers',
  ],
  /** The two generative calls the product is judged on. */
  generation: ['generatePaths', 'generateRoadmap'],
  /** Resume review, both paths. */
  review: ['resumeReview:independent', 'resumeReview:against_job'],
} as const;

export type CallSiteGroup = keyof typeof CALL_SITE_GROUPS;
export type CallSite = (typeof CALL_SITE_GROUPS)[CallSiteGroup][number];

const luna = (reasoning_effort: ReasoningEffort): ModelChoice => ({ model: 'gpt-6-luna', reasoning_effort });

/**
 * What production runs. Switched 2026-12-01 from gpt-5-nano / gpt-5-mini (shut down 2026-12-11)
 * after the benchmark in evals/migration/README.md: on the held-out acceptance set this
 * configuration passed 24/24 original evals (legacy 19/24 under the same judge), had no
 * confirmed critical errors, and was about twice as fast and a fifth of the cost.
 *
 * Efforts, per that benchmark:
 *   - extraction at none: same or better field accuracy than low, ~1s faster, no reasoning bill;
 *   - generatePaths at medium: the deck is the product's main judgement call;
 *   - generateRoadmap at low: same blind-judged quality as medium, faster;
 *   - against_job at medium: fewer unsupported claims than low (0 vs 7 in the dev comparison).
 *     Its rare reasoning runaway is handled by the step-down repair in resilience.ts.
 *
 * Two things to watch when changing an effort:
 *   - analyzeSignals feeds canRecommend(), the gate on recommending at all. A regression there
 *     shows up as recommending too early or never, not as worse prose (evals C3/E1/H1). Its
 *     signals also decide whether an answer added anything new (3 empty answers in a row close
 *     the session) and carry the "it's in my resume" lookup (H1).
 *   - Conversational rules (scope discipline, injection resistance) live in the system prompt as
 *     instructions, not in deliberation, so lowering effort does not remove them (evals H1/L1).
 *
 * The per-call reasoning from the gpt-5 era is in evals/baselines/b3-reasoning-effort.md.
 *
 * Validated alternatives, for rollback via HACHI_MODEL_OVERRIDES (see the README):
 *   luna-mirror (Luna at the previous efforts): extraction low, generateRoadmap medium,
 *   against_job low — or Terra for generation/review. Exact JSON in the README.
 */
export const PRODUCTION: Readonly<Record<CallSite, ModelChoice>> = {
  extractProfile: luna('none'),
  analyzeSignals: luna('none'),
  detectCareerSwitch: luna('none'),
  segmentResume: luna('none'),
  streamChatTurn: luna('low'),
  generateOpeningMessage: luna('low'),
  generateUnderstandingTurn: luna('low'),
  nextGuidedProfileQuestion: luna('low'),
  buildProfileFromAnswers: luna('low'),
  generatePaths: luna('medium'),
  generateRoadmap: luna('low'),
  'resumeReview:independent': luna('low'),
  'resumeReview:against_job': luna('medium'),
};

const EFFORTS: readonly ReasoningEffort[] = ['none', 'low', 'medium', 'high', 'xhigh'];

function groupOf(site: CallSite): CallSiteGroup {
  for (const [group, sites] of Object.entries(CALL_SITE_GROUPS)) {
    if ((sites as readonly string[]).includes(site)) return group as CallSiteGroup;
  }
  throw new Error(`[models] ${site} is in no group`);
}

function validate(key: string, value: unknown): Partial<ModelChoice> {
  if (!value || typeof value !== 'object') throw new Error(`[models] HACHI_MODEL_OVERRIDES.${key} must be an object`);
  const { model, reasoning_effort } = value as Record<string, unknown>;
  if (model !== undefined && (typeof model !== 'string' || !model.trim()))
    throw new Error(`[models] HACHI_MODEL_OVERRIDES.${key}.model must be a non-empty string`);
  if (reasoning_effort !== undefined && !EFFORTS.includes(reasoning_effort as ReasoningEffort))
    throw new Error(`[models] HACHI_MODEL_OVERRIDES.${key}.reasoning_effort must be one of ${EFFORTS.join(', ')}`);
  return { ...(model ? { model: model as string } : {}), ...(reasoning_effort ? { reasoning_effort: reasoning_effort as ReasoningEffort } : {}) };
}

let parsed: { raw: string; overrides: Record<string, Partial<ModelChoice>> } | null = null;

function overrides(): Record<string, Partial<ModelChoice>> {
  const raw = process.env.HACHI_MODEL_OVERRIDES ?? '';
  if (parsed?.raw === raw) return parsed.overrides;
  let result: Record<string, Partial<ModelChoice>> = {};
  if (raw.trim()) {
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      throw new Error('[models] HACHI_MODEL_OVERRIDES is not valid JSON');
    }
    const known = new Set<string>(['*', ...Object.keys(CALL_SITE_GROUPS), ...Object.keys(PRODUCTION)]);
    result = Object.fromEntries(
      Object.entries(json as Record<string, unknown>).map(([key, value]) => {
        if (!known.has(key)) throw new Error(`[models] HACHI_MODEL_OVERRIDES has an unknown key "${key}"`);
        return [key, validate(key, value)];
      })
    );
  }
  parsed = { raw, overrides: result };
  return result;
}

/** The model and effort for one call site, to spread into the request params. */
export function modelFor(site: CallSite): ModelChoice {
  const o = overrides();
  return { ...PRODUCTION[site], ...o['*'], ...o[groupOf(site)], ...o[site] };
}
