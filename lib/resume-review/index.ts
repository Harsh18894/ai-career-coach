import { getOpenAIClient } from '../ai/client';
import { modelFor } from '../ai/models';
import { structuredCompletion, TIMEOUTS } from '../ai/resilience';
import { completeItems, isFieldComplete, streamStructured } from '../ai/structured-stream';
import { updateTelemetryContext } from '../telemetry';
import { segmentResume } from './segment';
import { classifyPersona, type PersonaClassification } from './persona';
import { buildSystemPrompt, buildUserPrompt } from './prompt';
import { createCapTracker, createFindingValidator, postValidateReview, type DroppedItem } from './post-validate';
import {
  ReviewModelOutputSchema,
  type Finding,
  type ReviewModelOutput,
  type JobDescription,
  type ResumeSegment,
  type ReviewPath,
  type ReviewPersona,
  type ReviewResult,
} from './schemas';

/* =====================================================================================
 * The review pipeline, end to end.
 *
 *   1. segmentResume        gpt-5-nano   structured extraction, no judgement
 *   2. classifyPersona      gpt-5-nano   arithmetic in code + one judgement call
 *   3. review               gpt-5-mini   the review itself
 *   4. postValidateReview   code         the no-fabrication rule and persona gating
 *
 * Stage 3 can be streamed (reviewPreparedStream), but never raw. Showing findings as the model
 * writes them would put unvalidated — possibly fabricated — rewrites in front of the candidate,
 * which docs/resume-review-rubric.md §8 forbids. So each finding is shown only once it is
 * complete and has passed the same per-finding checks post-validation applies (a verbatim
 * quote, no invented number, no unsupported claim); the full post-validation still runs at the
 * end and its result replaces what was shown along the way.
 *
 * The pipeline is exposed in two halves so it can span two HTTP requests:
 *
 *   prepareReview()  stages 1-2   ~18s   also gives the UI the persona to confirm or override
 *   reviewPrepared() stages 3-4   ~40-50s
 *
 * Run back to back in one request they total 60-68s against a 60s serverless ceiling, so the
 * split is what keeps the heavy call inside its budget. runResumeReview() still composes both
 * for scripts and evals, where no such ceiling applies.
 * ===================================================================================== */

/** Arbitrary but fixed. The value does not matter; holding it constant does. */
const REVIEW_SEED = 20260811;

export type ReviewRequest = {
  resumeText: string;
  path: ReviewPath;
  /** Set when the caller has already classified (e.g. the user overrode the persona in the
   * UI). Skips stage 2 entirely and reviews at the given bar. */
  personaOverride?: ReviewPersona;
  jobDescription?: JobDescription | null;
};

export type ReviewOutcome =
  | { ok: true; result: ReviewResult; classification: PersonaClassification; segment: ResumeSegment; dropped: DroppedItem[] }
  | { ok: false; reason: 'not_a_resume' };

/** Stages 1-2. Cheap enough to run in its own request, and its output is what the UI needs to
 * show the detected persona before committing to a review. */
export async function prepareReview(
  resumeText: string
): Promise<{ ok: true; segment: ResumeSegment; classification: PersonaClassification } | { ok: false; reason: 'not_a_resume' }> {
  const segment = await segmentResume(resumeText);
  if (!segment) return { ok: false, reason: 'not_a_resume' };
  const classification = await classifyPersona(segment);
  return { ok: true, segment, classification };
}

export type PreparedReviewInput = {
  rawResumeText: string;
  segment: ResumeSegment;
  classification: PersonaClassification;
  path: ReviewPath;
  personaOverride?: ReviewPersona;
  jobDescription?: JobDescription | null;
};

/** Everything stage 3 needs, shared by the buffered and streamed versions so they cannot drift. */
function buildReviewCall(input: PreparedReviewInput) {
  const { rawResumeText, segment, classification, path, personaOverride, jobDescription } = input;

  // An explicit override is the user telling us we got it wrong. Trust it completely for the
  // bar, but keep the derived signals and region — those are observations about the document,
  // not the classification decision itself.
  const persona = personaOverride ?? classification.persona;
  const effective: PersonaClassification =
    personaOverride && personaOverride !== classification.persona
      ? {
          ...classification,
          persona: personaOverride,
          confidence: 1,
          signals: [...classification.signals, `Persona set to "${personaOverride}" by the candidate, overriding the detected value.`],
        }
      : classification;

  // Persona is only known now, but stage 3's llm_call record must carry it so cost per review
  // can be split by persona and path.
  updateTelemetryContext({ persona, reviewPath: path });

  const promptInput = {
    segment,
    persona,
    careerSwitcher: effective.careerSwitcher,
    path,
    region: effective.inferredRegion,
    jobDescription: jobDescription ?? null,
  };

  const params = {
    ...modelFor(`resumeReview:${path}`),
    // The rubric in the system prompt already carries the reasoning this task needs — which
    // dimensions apply, how severity escalates, what counts as fabrication. At default
    // effort this call timed out twice at 60s without returning a token. The structure is
    // supplied; the model's job is to apply it, not to rediscover it.
    // Model and reasoning effort: lib/ai/models.ts (PRODUCTION['resumeReview:*']).
    // A fixed seed is a product decision before it is an eval one: a candidate who re-runs a
    // review on an unchanged resume should not be told something different the second time,
    // and "the tool contradicted itself" destroys trust faster than any single weak finding.
    // Best-effort on OpenAI's side rather than a guarantee — measured stability is reported
    // by the R10 eval rather than assumed here.
    seed: REVIEW_SEED,
    messages: [
      { role: 'system' as const, content: buildSystemPrompt(promptInput) },
      { role: 'user' as const, content: buildUserPrompt(promptInput) },
    ],
  };

  const validationInput = {
    segment,
    rawResumeText,
    persona,
    careerSwitcher: effective.careerSwitcher,
    path,
    region: effective.inferredRegion,
    jobDescription: jobDescription ?? null,
  };

  return { params, effective, validationInput, call: `resumeReview:${path}` };
}

/** Stages 3-4, against an already-segmented resume. */
export async function reviewPrepared(
  input: PreparedReviewInput
): Promise<Extract<ReviewOutcome, { ok: true }>> {
  const { params, effective, validationInput, call } = buildReviewCall(input);

  const output = await structuredCompletion(
    getOpenAIClient(),
    params,
    // Sized to this call's own output ceiling, and a timeout is not retried: see TIMEOUTS.review.
    { call, schema: ReviewModelOutputSchema, timeoutMs: TIMEOUTS.review, retryOnTimeout: false }
  );

  const { result, dropped } = postValidateReview({ output, ...validationInput });
  return { ok: true, result, classification: effective, segment: input.segment, dropped };
}

/** What a streamed review sends before its final result. */
export type ReviewStreamEvent =
  | { type: 'overall'; text: string }
  | { type: 'finding'; finding: Finding };

const ModelFindingSchema = ReviewModelOutputSchema.shape.findings.element;

/**
 * Stages 3-4, streamed. Yields the honest read as soon as it is written, then each finding the
 * moment it is complete AND has passed the same per-finding checks post-validation applies —
 * a finding that fails them is never yielded, so nothing unchecked is ever shown. Returns the
 * full post-validated outcome, which is authoritative: the caps that need the whole set (the
 * persona cap, the per-role cap) are applied only there, so the final list can be shorter than
 * what was shown along the way.
 */
export async function* reviewPreparedStream(
  input: PreparedReviewInput
): AsyncGenerator<ReviewStreamEvent, Extract<ReviewOutcome, { ok: true }>, void> {
  const { params, effective, validationInput, call } = buildReviewCall(input);
  const validateFinding = createFindingValidator(validationInput);
  const withinCaps = createCapTracker(validationInput);

  let overallSent = false;
  let findingsSeen = 0;
  function* emitNew(partial: unknown, ended: boolean): Generator<ReviewStreamEvent> {
    const value = (partial ?? {}) as Partial<ReviewModelOutput>;
    if (!overallSent && typeof value.overallRead === 'string' && value.overallRead.trim() && isFieldComplete(partial, 'dimensionNotes', ended)) {
      overallSent = true;
      yield { type: 'overall', text: value.overallRead };
    }
    const complete = completeItems(value.findings, ended);
    for (; findingsSeen < complete.length; findingsSeen++) {
      const parsed = ModelFindingSchema.safeParse(complete[findingsSeen]);
      if (!parsed.success) continue;
      const verdict = validateFinding(parsed.data);
      if (verdict.ok && withinCaps(verdict.finding)) yield { type: 'finding', finding: verdict.finding };
    }
  }

  const stream = streamStructured(getOpenAIClient(), params, { call, schema: ReviewModelOutputSchema });
  let output: ReviewModelOutput;
  while (true) {
    const next = await stream.next();
    if (next.done) {
      output = next.value;
      break;
    }
    yield* emitNew(next.value, false);
  }
  yield* emitNew(output, true);

  const { result, dropped } = postValidateReview({ output, ...validationInput });
  return { ok: true, result, classification: effective, segment: input.segment, dropped };
}

/** Both halves in one call. Used by scripts and evals, which have no request timeout to fit
 * inside; the API routes use the two halves separately. */
export async function runResumeReview(request: ReviewRequest): Promise<ReviewOutcome> {
  const prepared = await prepareReview(request.resumeText);
  if (!prepared.ok) return prepared;

  return reviewPrepared({
    rawResumeText: request.resumeText,
    segment: prepared.segment,
    classification: prepared.classification,
    path: request.path,
    personaOverride: request.personaOverride,
    jobDescription: request.jobDescription,
  });
}

export { segmentResume } from './segment';
export { classifyPersona, needsPersonaConfirmation } from './persona';
export * from './schemas';
