/* =====================================================================================
 * Where to scroll so an opened section starts at its beginning.
 *
 * The plan's phases are an accordion: opening one closes the one above it, and that one can be
 * long. The page keeps its scroll offset while everything above shrinks, so the phase just
 * opened lands part-way through — or with its top above the screen — and the reader starts in
 * the middle. (Chrome's scroll anchoring hides this sometimes; iOS Safari has none.)
 *
 * The rule: after opening, the section's top sits just below the sticky header. If it is
 * already near the top of the screen, nothing moves — no needless jump for a tap on a card the
 * reader is already looking at.
 * ===================================================================================== */

/** Space between the sticky header and the section's top edge. */
export const READING_GAP_PX = 12;

/** "Near the top": within this fraction of the viewport below the header, it stays put. */
export const COMFORT_ZONE = 0.25;

/**
 * The window scroll position that puts the section's top just below the header, or null if it
 * is already where reading should start. All positions are viewport-relative except scrollY.
 */
export function readingScrollTarget({
  sectionTop,
  headerBottom,
  viewportHeight,
  scrollY,
}: {
  sectionTop: number;
  headerBottom: number;
  viewportHeight: number;
  scrollY: number;
}): number | null {
  const desiredTop = headerBottom + READING_GAP_PX;
  const alreadyThere = sectionTop >= headerBottom && sectionTop <= headerBottom + viewportHeight * COMFORT_ZONE;
  if (alreadyThere) return null;
  return Math.max(0, Math.round(scrollY + sectionTop - desiredTop));
}
