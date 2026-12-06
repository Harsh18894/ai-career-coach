import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  streamChatTurn,
  generateUnderstandingTurn,
  analyzeSignals,
  generatePaths,
  generateRoadmap,
  buildProfileFromAnswers,
  nextGuidedProfileQuestion,
  resolveMarket,
  canRecommend,
} from '@/lib/ai/coach';
import {
  CoachAnalyzeBodySchema,
  CoachBuildProfileBodySchema,
  CoachChatBodySchema,
  CoachNextQuestionBodySchema,
  CoachRecommendBodySchema,
  CoachRoadmapBodySchema,
  CoachUnderstandingTurnBodySchema,
  isCoachAction,
} from '@/lib/ai/request-schemas';
import { enforceLimits } from '@/lib/rate-limit';
import { CareerPathSchema, RoadmapPhaseSchema, RoadmapSchema } from '@/lib/ai/schemas';
import { completeItems, isFieldComplete } from '@/lib/ai/structured-stream';
import { ndjsonResponse } from '@/lib/ndjson';

/** The part of a plan written before its phases. */
const RoadmapHeaderSchema = RoadmapSchema.omit({ phases: true });
import { readJsonBody, summarizeZodError } from '@/lib/request-guard';
import { withTelemetryContext, telemetryContextFromRequest } from '@/lib/telemetry';
import { errorResponse, failWith } from '@/lib/api-response';

export const maxDuration = 60; // Allow sufficient time for long stream operations / path generation

/**
 * Validates the body against the schema for its action.
 *
 * Returns the parsed value or a typed 400. The parsed value is what every handler below uses —
 * never the raw body — because Zod strips unknown keys, and `profile` and `signals` are
 * stringified straight into the system message. Passing the raw object through would mean
 * anything a caller added to it went into the prompt with it.
 */
function parseBody<T extends z.ZodTypeAny>(
  schema: T,
  body: unknown,
  action: string
): { ok: true; data: z.infer<T> } | { ok: false; response: ReturnType<typeof failWith> } {
  const parsed = schema.safeParse(body);
  if (parsed.success) return { ok: true, data: parsed.data };
  return {
    ok: false,
    response: failWith('INVALID_REQUEST', {
      detail: `coach/${action}: ${summarizeZodError(parsed.error.message)}`,
    }),
  };
}

export async function POST(request: NextRequest) {
  try {
    // Origin, content-type, and a hard byte cap enforced while reading the stream — so an
    // oversized body is refused mid-upload rather than buffered, parsed, and only then judged.
    const body = await readJsonBody(request);

    const rawAction = (body as { action?: unknown })?.action;
    // An absent action has always meant `chat`. Anything else present but unrecognised is a
    // client bug, and is now named as one instead of falling through to the chat handler.
    const action = rawAction === undefined || rawAction === null ? 'chat' : rawAction;
    if (!isCoachAction(action)) {
      return failWith('INVALID_REQUEST', { detail: `coach: unrecognised action ${JSON.stringify(rawAction)}.` });
    }

    // The no-resume path never touches /api/parse-resume, so its first adaptive question is
    // that flow's real session start. Every other action is mid-session and only charges the
    // LLM-call quota.
    //
    // The bound is `<= 1`, not `=== 0`. Step 0's question is hardcoded client-side, so the
    // first request this route ever sees from that flow already carries one answer — meaning
    // the old `=== 0` check never fired for the real client, and no-resume sessions were
    // starting without ever charging the session-start quota. Both values are treated as a
    // start so the flow is covered however it is entered.
    const answers = (body as { answers?: unknown }).answers;
    const isSessionStart =
      action === 'next-profile-question' && Array.isArray(answers) && answers.length <= 1;

    const limited = await enforceLimits(request, { sessionStart: isSessionStart });
    if (limited) return limited;

    // Everything below runs inside the telemetry context, so each LLM call reached from any
    // of the actions is attributed to this session without threading a parameter through
    // lib/ai/coach.ts's signatures.
    return await withTelemetryContext(telemetryContextFromRequest(request, '/api/coach'), async () => {

      if (action === 'analyze') {
        const parsed = parseBody(CoachAnalyzeBodySchema, body, action);
        if (!parsed.ok) return parsed.response;
        const { messages, signals, profile, profileSource } = parsed.data;
        const updatedSignals = await analyzeSignals(messages, signals, profile ?? null, profileSource ?? 'resume');
        return NextResponse.json({ signals: updatedSignals });
      }

      if (action === 'recommend') {
        const parsed = parseBody(CoachRecommendBodySchema, body, action);
        if (!parsed.ok) return parsed.response;
        const { profile, signals, shownPaths, rejectedDirections, changeRequests, stream } = parsed.data;

        // Hard gate (canRecommend): never recommend without a concrete skill/domain, a stated
        // direction (a motivation or constraint) and the analysis's readiness flag.
        // The client should keep the conversation in UNDERSTANDING when this returns.
        if (!canRecommend(profile, signals)) {
          return NextResponse.json({ notReady: true });
        }

        // If the resume spans multiple countries and the user hasn't confirmed one,
        // ask before recommending so salaries/roles calibrate to the right market.
        const market = resolveMarket(profile, signals);
        if (market.needsCountryConfirmation && !signals.country) {
          const detectedCountries = Array.from(new Set<string>(profile.countriesDetected ?? []));
          return NextResponse.json({ needsCountry: true, detectedCountries });
        }

        if (stream) {
          // Path by path: each one the moment it is complete and well-formed. The deck is only
          // committed on `final`, after the whole set has passed validation (exactly three).
          return ndjsonResponse(async (send) => {
            let sent = 0;
            const paths = await generatePaths(profile, signals, shownPaths || [], rejectedDirections || [], {
              country: market.country,
              changeRequests: changeRequests || undefined,
              onPartial: (partial) => {
                const complete = completeItems((partial as { paths?: unknown })?.paths, false);
                for (; sent < complete.length; sent++) {
                  const path = CareerPathSchema.safeParse(complete[sent]);
                  if (path.success) send({ type: 'path', path: path.data });
                }
              },
            });
            // The last path is only known complete once the stream has ended; send it (and any
            // the partial parse never confirmed) before `final`, so every path arrives as a part.
            for (; sent < paths.length; sent++) send({ type: 'path', path: paths[sent] });
            send({ type: 'final', paths, country: market.country });
          });
        }

        const paths = await generatePaths(
          profile,
          signals,
          shownPaths || [],
          rejectedDirections || [],
          { country: market.country, changeRequests: changeRequests || undefined }
        );
        return NextResponse.json({ paths, country: market.country });
      }

      if (action === 'roadmap') {
        const parsed = parseBody(CoachRoadmapBodySchema, body, action);
        if (!parsed.ok) return parsed.response;
        const { profile, chosenPath, signals, feedback, stream } = parsed.data;
        if (stream) {
          // The plan's header (level, summary, hours, length) as soon as it is written, then each
          // phase as it completes; `final` carries the validated plan, which is what is kept.
          return ndjsonResponse(async (send) => {
            let headerSent = false;
            let phasesSent = 0;
            const roadmap = await generateRoadmap(profile, chosenPath, signals, feedback ?? undefined, (partial) => {
              if (!headerSent && isFieldComplete(partial, 'phases', false)) {
                const header = RoadmapHeaderSchema.safeParse(partial);
                if (header.success) {
                  headerSent = true;
                  send({ type: 'header', header: header.data });
                }
              }
              const complete = completeItems((partial as { phases?: unknown })?.phases, false);
              for (; phasesSent < complete.length; phasesSent++) {
                const phase = RoadmapPhaseSchema.safeParse(complete[phasesSent]);
                if (phase.success) send({ type: 'phase', index: phasesSent, phase: phase.data });
              }
            });
            // Likewise the header (if it never showed as complete) and the last phase.
            if (!headerSent) {
              const { phases: _phases, ...header } = roadmap;
              void _phases;
              send({ type: 'header', header });
            }
            for (; phasesSent < roadmap.phases.length; phasesSent++) {
              send({ type: 'phase', index: phasesSent, phase: roadmap.phases[phasesSent] });
            }
            send({ type: 'final', roadmap });
          });
        }
        const roadmap = await generateRoadmap(profile, chosenPath, signals, feedback ?? undefined);
        return NextResponse.json({ roadmap });
      }

      if (action === 'build-profile') {
        const parsed = parseBody(CoachBuildProfileBodySchema, body, action);
        if (!parsed.ok) return parsed.response;
        const profile = await buildProfileFromAnswers(parsed.data.answers);
        return NextResponse.json({ profile });
      }

      if (action === 'next-profile-question') {
        const parsed = parseBody(CoachNextQuestionBodySchema, body, action);
        if (!parsed.ok) return parsed.response;
        const nextQuestion = await nextGuidedProfileQuestion(parsed.data.answers);
        return NextResponse.json(nextQuestion);
      }

      if (action === 'understanding-turn') {
        const parsed = parseBody(CoachUnderstandingTurnBodySchema, body, action);
        if (!parsed.ok) return parsed.response;
        const { messages, profile, signals, profileSource } = parsed.data;
        const turn = await generateUnderstandingTurn(messages, profile ?? null, signals, profileSource ?? 'resume');
        return NextResponse.json(turn);
      }

      // `chat`, including the no-action default.
      const parsed = parseBody(CoachChatBodySchema, body, action);
      if (!parsed.ok) return parsed.response;
      const { messages, profile, signals, turn } = parsed.data;
      // `turn` is the discriminated CoachTurn the client built (see CoachTurn in lib/ai/coach.ts).
      const coachTurn = turn ?? { kind: 'understanding' as const };
      return await streamChatTurn(messages, profile ?? null, signals, coachTurn);
    });
  } catch (error) {
    return errorResponse(error);
  }
}
