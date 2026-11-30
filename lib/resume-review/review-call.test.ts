import { describe, expect, it, vi } from 'vitest';

/* =====================================================================================
 * How the review call is made: its timeout and its retry policy.
 *
 * A senior resume reviewed against a job timed out at 60.0s, was retried, and timed out at
 * 60.0s again — two minutes, then an error. The call borrowed the roadmap's 60s timeout while
 * being allowed ~5,400 tokens of output, which at the slowest measured rate takes ~74s. These
 * check the call is wired to its own sizing, for both review paths. No model is called.
 * ===================================================================================== */

const structuredCompletion = vi.fn();
vi.mock('../ai/client', () => ({ getOpenAIClient: () => ({}) }));
vi.mock('../telemetry', () => ({ updateTelemetryContext: () => {} }));
vi.mock('../ai/resilience', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../ai/resilience')>();
  return { ...actual, structuredCompletion: (...args: unknown[]) => structuredCompletion(...args) };
});
vi.mock('./prompt', () => ({ buildSystemPrompt: () => 'system', buildUserPrompt: () => 'user' }));
vi.mock('./post-validate', () => ({ postValidateReview: () => ({ result: {}, dropped: [] }) }));

const { reviewPrepared } = await import('./index');
const { TIMEOUTS } = await import('../ai/resilience');

const classification = {
  persona: 'senior',
  confidence: 'high',
  careerSwitcher: false,
  inferredRegion: null,
  signals: [],
} as unknown as Parameters<typeof reviewPrepared>[0]['classification'];

describe('the review call', () => {
  it.each(['independent', 'against_job'] as const)(
    '%s: uses the review timeout and does not retry a timeout',
    async (path) => {
      structuredCompletion.mockReset().mockResolvedValue({});
      await reviewPrepared({
        rawResumeText: 'resume',
        segment: {} as Parameters<typeof reviewPrepared>[0]['segment'],
        classification,
        path,
        jobDescription: path === 'against_job' ? ({ title: 'Engineer', text: 'job' } as never) : undefined,
      });
      expect(structuredCompletion).toHaveBeenCalledTimes(1);
      const options = structuredCompletion.mock.calls[0][2];
      expect(options).toMatchObject({ call: `resumeReview:${path}`, timeoutMs: TIMEOUTS.review, retryOnTimeout: false });
      expect(TIMEOUTS.review).toBeGreaterThan(TIMEOUTS.roadmap);
    }
  );
});
