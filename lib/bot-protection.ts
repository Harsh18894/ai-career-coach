/**
 * "Is there a person on the other end of this?"
 *
 * Why this exists: the per-IP limiters assume a caller has one IP. A link on Reddit attracts
 * scripted traffic that does not — a residential proxy pool turns "5 sessions per hour" into
 * "5 sessions per hour, per address, times ten thousand addresses". This is the layer that asks
 * whether there is a browser on the other end at all, which is the question IP counting cannot
 * answer.
 *
 * VERCEL BOTID, on every request that costs money.
 *   Invisible and interaction-free: no token to mint, no challenge to solve, nothing on the
 *   critical path of a conversation. That is what makes it affordable to run on EVERY
 *   cost-bearing route rather than only on session creation. Runs on Vercel only (it needs the
 *   platform's request context and an OIDC token); everywhere else it degrades, see below.
 *
 * ========================== THE FAILURE MODES ==========================
 *
 * Deliberately asymmetric, and the asymmetry is the design:
 *
 *   Classified as a BOT       -> reject. Fail CLOSED. This is the signal the layer exists for.
 *   Provider UNREACHABLE, or  -> allow, and log it. Fail OPEN, degrading to the per-IP limiters
 *   not deployed on Vercel       and the daily budget. An outage on someone else's service must
 *                                not take this app down; the layers underneath still bound the
 *                                damage, which is what makes failing open affordable here.
 *
 * In development BotId returns `isHuman: true, bypassed: true` by design, so `npm run dev` is
 * unaffected and nothing here needs a local escape hatch.
 * ==============================================================================
 */

import { checkBotId } from 'botid/server';

/** Logged at warn level because it means protection is off right now, which an operator should
 * be able to find later when the traffic graph looks strange. */
function logDegraded(detail: string): void {
  console.warn(
    JSON.stringify({
      event: 'bot_check_degraded',
      timestamp: new Date().toISOString(),
      detail,
    })
  );
}

/* =====================================================================================
 * Vercel BotId
 * ===================================================================================== */

export type BotIdResult =
  | { ok: true; reason: 'human' | 'bypassed' | 'unavailable' }
  | { ok: false; reason: 'bot'; verifiedBotName?: string };

/**
 * Classifies the CURRENT request. Takes no argument: BotId reads the request out of the
 * platform's own context (falling back to `next/headers`), so it only works inside a request
 * scope — which every caller here is.
 *
 * Verified good bots are refused alongside bad ones. That is not an oversight: this runs only on
 * routes that spend money, all of them POST, and Googlebot has no business POSTing a resume.
 * Refusing them costs nothing in crawlability, because the pages worth crawling are GETs that
 * never reach this code.
 */
export async function checkBotSignal(): Promise<BotIdResult> {
  try {
    const result = await checkBotId();

    // Development, and any environment BotId decided not to judge. It said so explicitly rather
    // than failing, so this is a pass, not a degradation.
    if (result.bypassed) return { ok: true, reason: 'bypassed' };

    if (result.isBot || result.isVerifiedBot) {
      return {
        ok: false,
        reason: 'bot',
        verifiedBotName: 'verifiedBotName' in result ? result.verifiedBotName : undefined,
      };
    }

    return { ok: true, reason: 'human' };
  } catch (error) {
    // Thrown when there is no OIDC token — i.e. not deployed on Vercel, or the project's OIDC
    // setting is off. Also covers the API being unreachable. Fail open and say so loudly; the
    // rate limiters and the daily budget are still underneath.
    logDegraded(
      `botid unavailable: ${error instanceof Error ? error.message : String(error)}`
    );
    return { ok: true, reason: 'unavailable' };
  }
}
