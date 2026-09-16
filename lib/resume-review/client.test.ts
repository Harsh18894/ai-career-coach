import { afterEach, describe, expect, it, vi } from 'vitest';
import { runReview } from './client';

vi.mock('../session', () => ({ sessionHeaders: () => ({}) }));

afterEach(() => vi.unstubAllGlobals());

describe('review response errors', () => {
  const args = { preparedId: 'prepared-id', resumeText: 'Resume text' };

  it.each([
    'An error occurred with your deployment: FUNCTION_INVOCATION_TIMEOUT',
    '<html><body>Gateway Timeout</body></html>',
    '{}',
  ])('recognizes a platform 504 response: %s', async (body) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body, { status: 504 })));
    await expect(runReview(args)).rejects.toMatchObject({ code: 'UPSTREAM_TIMEOUT' });
  });

  it('preserves a structured server error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      error: { code: 'RATE_LIMITED', message: 'Try later', retryAfterSeconds: 30 },
    }), { status: 429 })));
    await expect(runReview(args)).rejects.toMatchObject({
      code: 'RATE_LIMITED', message: 'Try later', retryAfterSeconds: 30,
    });
  });

  it('returns successful review data', async () => {
    const data = { result: { path: 'against_job' }, droppedCount: 0 };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(data))));
    await expect(runReview(args)).resolves.toEqual(data);
  });
});
