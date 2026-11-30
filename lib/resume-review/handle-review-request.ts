import { NextRequest, NextResponse } from 'next/server';
import { enforceLimits } from '../rate-limit';
import { withTelemetryContext, telemetryContextFromRequest, currentContextCostUsd } from '../telemetry';
import { errorResponse, failWith } from '../api-response';
import { prepareReview, reviewPrepared, reviewPreparedStream } from './index';
import { ndjsonResponse } from '../ndjson';
import { loadPreparedReview } from './prepared-cache';
import { readJsonBody, summarizeZodError } from '../request-guard';
import { ReviewRequestBodySchema, buildGroupIndex, serializeOutcome } from './route-helpers';
import type { JobDescription, ReviewPath } from './schemas';

/* =====================================================================================
 * Shared handler for the two review routes, which differ only in their path and whether a
 * job description comes with them.
 * ===================================================================================== */

export type ReviewRouteOptions = {
  path: ReviewPath;
  routeName: string;
  /** Parses and validates the path-specific part of the body. Returning a string is a
   * rejection with that message as the logged detail. */
  extract?: (body: unknown) => JobDescription | string;
};

export async function handleReviewRequest(request: NextRequest, options: ReviewRouteOptions) {
  const startedAt = Date.now();
  try {
    const limited = await enforceLimits(request);
    if (limited) return limited;

    const body = await readJsonBody(request);
    const parsed = ReviewRequestBodySchema.safeParse(body);
    if (!parsed.success) {
      return failWith('INVALID_REQUEST', {
        detail: `${options.routeName}: ${summarizeZodError(parsed.error.message)}`,
      });
    }
    if (!parsed.data.preparedId && !parsed.data.resumeText) {
      return failWith('INVALID_REQUEST', {
        detail: `${options.routeName}: neither preparedId nor resumeText was supplied.`,
      });
    }

    let jobDescription: JobDescription | null = null;
    if (options.extract) {
      const extracted = options.extract(body);
      if (typeof extracted === 'string') {
        return failWith('INVALID_REQUEST', { detail: `${options.routeName}: ${extracted}` });
      }
      jobDescription = extracted;
    }

    const context = telemetryContextFromRequest(request, options.routeName);

    return await withTelemetryContext(context, async () => {
      // Normal path: the segment is already server-side from /prepare.
      const cached = parsed.data.preparedId
        ? await loadPreparedReview(parsed.data.preparedId, context.sessionId)
        : null;

      let rawResumeText: string;
      let segment;
      let classification;
      let priorCostUsd = 0;

      if (cached) {
        ({ rawResumeText, segment, classification } = cached);
        priorCostUsd = cached.prepareCostUsd ?? 0;
      } else {
        // Fallback: no cache configured, or the prepared entry expired. Re-derive rather than
        // accepting a client-supplied segment — post-validation checks findings against this
        // text, so it must be text the server produced.
        if (!parsed.data.resumeText) {
          return failWith('UNKNOWN', {
            detail: `${options.routeName}: prepared review not found and no resumeText fallback was supplied.`,
          });
        }
        const prepared = await prepareReview(parsed.data.resumeText);
        if (!prepared.ok) return NextResponse.json({ notAResume: true });
        rawResumeText = parsed.data.resumeText;
        segment = prepared.segment;
        classification = prepared.classification;
        // Re-derived in this request, so its cost is already in this scope's accumulator.
      }

      const reviewInput = {
        rawResumeText,
        segment,
        classification,
        path: options.path,
        personaOverride: parsed.data.personaOverride ?? undefined,
        jobDescription,
      };

      // One line per completed review, so cost per review can be reported separately from
      // cost per coaching session and split by the two things that actually move it.
      const logCompleted = (outcome: Awaited<ReturnType<typeof reviewPrepared>>) =>
        console.log(
          JSON.stringify({
            event: 'review_completed',
            timestamp: new Date().toISOString(),
            sessionId: context.sessionId,
            isSample: context.isSample,
            path: outcome.result.path,
            persona: outcome.result.persona,
            careerSwitcher: outcome.result.careerSwitcher,
            personaOverridden: Boolean(parsed.data.personaOverride),
            findings: outcome.result.findings.length,
            dropped: outcome.dropped.length,
            // prepare + review, whichever request each half was paid for in.
            estimatedCostUsd: priorCostUsd + currentContextCostUsd(),
            prepareCostUsd: priorCostUsd,
            durationMs: Date.now() - startedAt,
            streamed: Boolean(parsed.data.stream),
          })
        );

      if (parsed.data.stream) {
        // In parts: the role labels first (known before the model writes a word), then the
        // honest read, then each finding once it has passed its checks, then the authoritative
        // result. The stream is pumped inside this telemetry scope, so its llm_call record and
        // cost still land on this request.
        return ndjsonResponse(async (send) => {
          send({ type: 'start', groups: buildGroupIndex({ segment }) });
          const stream = reviewPreparedStream(reviewInput);
          while (true) {
            const next = await stream.next();
            if (next.done) {
              logCompleted(next.value);
              send({ type: 'final', review: serializeOutcome(next.value) });
              return;
            }
            send(next.value);
          }
        });
      }

      const outcome = await reviewPrepared(reviewInput);
      logCompleted(outcome);
      return NextResponse.json(serializeOutcome(outcome));
    });
  } catch (error) {
    return errorResponse(error);
  }
}
