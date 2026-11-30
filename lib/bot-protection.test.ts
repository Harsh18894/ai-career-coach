import { afterEach, describe, expect, it, vi } from 'vitest';

const checkBotId = vi.fn();
vi.mock('botid/server', () => ({ checkBotId: () => checkBotId() }));

const { checkBotSignal } = await import('./bot-protection');

/* =====================================================================================
 * The whole value of this module is in WHICH failure fails closed and which fails open, so
 * that is what these test. Getting it backwards would either lock every user out during a
 * Vercel incident, or wave through every bot it was asked to classify.
 * ===================================================================================== */

afterEach(() => {
  checkBotId.mockReset();
  vi.restoreAllMocks();
});

describe('fail closed', () => {
  it('rejects a request BotId classifies as a bot', async () => {
    checkBotId.mockResolvedValue({ isBot: true, isHuman: false, isVerifiedBot: false, bypassed: false });
    expect(await checkBotSignal()).toEqual({ ok: false, reason: 'bot', verifiedBotName: undefined });
  });

  it('rejects a verified bot too — no crawler has a reason to POST a resume', async () => {
    checkBotId.mockResolvedValue({
      isBot: true,
      isHuman: false,
      isVerifiedBot: true,
      verifiedBotName: 'googlebot',
      bypassed: false,
    });
    expect(await checkBotSignal()).toEqual({ ok: false, reason: 'bot', verifiedBotName: 'googlebot' });
  });
});

describe('fail open', () => {
  it('allows the request, and logs it, when BotId is unavailable (off Vercel, no OIDC)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    checkBotId.mockRejectedValue(new Error('no OIDC token'));

    expect(await checkBotSignal()).toEqual({ ok: true, reason: 'unavailable' });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('bot_check_degraded'));
  });

  it('passes a request BotId explicitly bypassed (development)', async () => {
    checkBotId.mockResolvedValue({ isBot: false, isHuman: true, isVerifiedBot: false, bypassed: true });
    expect(await checkBotSignal()).toEqual({ ok: true, reason: 'bypassed' });
  });
});

describe('the happy path', () => {
  it('accepts a request BotId classifies as human', async () => {
    checkBotId.mockResolvedValue({ isBot: false, isHuman: true, isVerifiedBot: false, bypassed: false });
    expect(await checkBotSignal()).toEqual({ ok: true, reason: 'human' });
  });
});
