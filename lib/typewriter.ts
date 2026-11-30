/* =====================================================================================
 * How fast Hachi's words type onto the screen.
 *
 * Text arrives in uneven bursts (a network chunk, a whole checked finding, a phase of a plan).
 * Shown as it lands, that reads as paragraphs popping in. Typed out at a steady pace, it reads
 * as someone writing — which is what the person is waiting on anyway.
 *
 * The pace is a floor, not a constant: when text piles up faster than ~120 characters a second
 * (a long finding arrives in one piece, or several queue up), typing speeds up so it is never
 * more than ~1.5 seconds behind what has actually arrived. Typing must never become the wait.
 * ===================================================================================== */

export const TYPEWRITER = {
  charsPerSecond: 120,
  maxLagSeconds: 1.5,
} as const;

/**
 * The number of characters to show after `dtMs` more milliseconds, given `shown` of `total`
 * already on screen and `queuedChars` waiting behind this text (other items not started yet).
 */
export function advance(shown: number, total: number, dtMs: number, queuedChars = 0): number {
  if (shown >= total) return total;
  const pending = total - shown + Math.max(0, queuedChars);
  const rate = Math.max(TYPEWRITER.charsPerSecond, pending / TYPEWRITER.maxLagSeconds);
  return Math.min(total, shown + (rate * Math.max(0, dtMs)) / 1000);
}

/** Visible text cut at `count` characters, without leaving half of a `**bold**` marker or a
 * lone surrogate on screen while it types. */
export function cutForTyping(text: string, count: number): string {
  let cut = text.slice(0, Math.floor(count));
  // Never end on the first half of a surrogate pair (an emoji typed in two halves).
  const last = cut.charCodeAt(cut.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) cut = cut.slice(0, -1);
  // Half of a "**" marker: hold it back until its second star is typed.
  if (cut.endsWith('*') && !cut.endsWith('**') && text[cut.length] === '*') cut = cut.slice(0, -1);
  // An odd number of ** means a bold run is open: close it for display, so the words being typed
  // show in bold as they appear instead of as literal asterisks. An opener with nothing after it
  // yet is held back.
  const markers = cut.match(/\*\*/g)?.length ?? 0;
  if (markers % 2 === 1) cut = cut.endsWith('**') ? cut.slice(0, -2) : `${cut}**`;
  return cut;
}

/**
 * A gate the caller can wait on until text on screen has finished typing — so a finished
 * result never replaces an in-progress view mid-sentence. `wait` resolves at once if nothing is
 * typing, and never later than `capMs` (a stalled animation must not hold a result back).
 */
export function createTypingGate() {
  let done = true;
  let waiter: (() => void) | null = null;
  const release = () => {
    waiter?.();
    waiter = null;
  };
  return {
    /** Something new is on screen and typing. */
    pending() {
      done = false;
    },
    /** Everything on screen has finished typing. */
    finished() {
      done = true;
      release();
    },
    wait(capMs = 4000): Promise<void> {
      if (done) return Promise.resolve();
      return new Promise<void>((resolve) => {
        waiter = resolve;
        setTimeout(() => {
          if (waiter === resolve) release();
        }, capMs);
      });
    },
    /** Forget anything pending (a new request is starting). */
    reset() {
      done = true;
      release();
    },
  };
}
