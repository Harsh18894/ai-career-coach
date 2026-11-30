/* =====================================================================================
 * Word-level diff between a resume line and Hachi's rewrite of it.
 *
 * Exists for one reason: a rewrite must not be able to slip in claims the candidate never
 * made. The server's validator stops invented NUMBERS; it does not stop invented activity or
 * impact ("…contributing to task estimation", "…to reduce support load"), which a live run
 * produced. Showing exactly which words Hachi added puts that judgement where it belongs —
 * with the person who knows whether it is true — before they copy anything.
 *
 * Tokens are words with their trailing whitespace attached, so the output re-joins to the
 * exact original strings. Comparison ignores case and edge punctuation, so "Fixed" vs "fixed,"
 * is not reported as a change: a capital letter is not a claim.
 *
 * Plain LCS. A resume bullet is a few dozen tokens, so the quadratic table is tiny, and a
 * dependency would be more code than this.
 * ===================================================================================== */

export type DiffSegment = { type: 'same' | 'added' | 'removed'; text: string };

function tokenize(text: string): string[] {
  return text.match(/\S+\s*/g) ?? [];
}

function comparable(token: string): string {
  return token.trim().toLowerCase().replace(/^[^\p{L}\p{N}[]+|[^\p{L}\p{N}\]%]+$/gu, '');
}

export function wordDiff(before: string, after: string): DiffSegment[] {
  const a = tokenize(before);
  const b = tokenize(after);
  const ka = a.map(comparable);
  const kb = b.map(comparable);

  // lcs[i][j] = length of the longest common subsequence of a[i..] and b[j..].
  const lcs: number[][] = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i][j] = ka[i] === kb[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }

  const raw: DiffSegment[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (ka[i] === kb[j]) {
      // The rewrite's own spelling and punctuation are what the person will copy.
      raw.push({ type: 'same', text: b[j] });
      i++;
      j++;
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
      raw.push({ type: 'removed', text: a[i++] });
    } else {
      raw.push({ type: 'added', text: b[j++] });
    }
  }
  while (i < a.length) raw.push({ type: 'removed', text: a[i++] });
  while (j < b.length) raw.push({ type: 'added', text: b[j++] });

  return cleanup(merge(raw));
}

/** Joins adjacent segments of the same type, so the UI marks phrases, not single words. */
function merge(segments: DiffSegment[]): DiffSegment[] {
  const merged: DiffSegment[] = [];
  for (const segment of segments) {
    const last = merged[merged.length - 1];
    if (last && last.type === segment.type) last.text += segment.text;
    else merged.push({ ...segment });
  }
  return merged;
}

const STOPWORDS = new Set(['a', 'an', 'the', 'to', 'of', 'in', 'on', 'for', 'with', 'by', 'at', 'as', 'and', 'or']);

/**
 * Semantic cleanup. A pure LCS happily matches a lone "to" or "and" between two edits — the
 * original said "end to end", the rewrite "contributing to task estimation" — which splits an
 * added phrase around a word that only coincidentally appears in both. A short unchanged run
 * made only of stopwords, with changes on both sides, is treated as part of the change, so the
 * whole invented phrase is marked as one.
 */
function cleanup(segments: DiffSegment[]): DiffSegment[] {
  const isTrivial = (text: string) => {
    const words = text.trim().split(/\s+/).map(comparable).filter(Boolean);
    return words.length > 0 && words.length <= 2 && words.every((w) => STOPWORDS.has(w));
  };

  const out: DiffSegment[] = [];
  segments.forEach((segment, k) => {
    const between = k > 0 && k < segments.length - 1;
    if (segment.type === 'same' && between && isTrivial(segment.text)) {
      // It was in both, so it is part of both sides of the edit.
      out.push({ type: 'removed', text: segment.text }, { type: 'added', text: segment.text });
    } else {
      out.push(segment);
    }
  });

  // Collapse each run of changes into one removal followed by one addition, keeping order
  // within each side — the shape a reader expects: what went, then what replaced it.
  const collapsed: DiffSegment[] = [];
  let removed = '';
  let added = '';
  const flush = () => {
    if (removed) collapsed.push({ type: 'removed', text: removed });
    if (added) collapsed.push({ type: 'added', text: added });
    removed = '';
    added = '';
  };
  for (const segment of out) {
    if (segment.type === 'same') {
      flush();
      collapsed.push(segment);
    } else if (segment.type === 'removed') removed += segment.text;
    else added += segment.text;
  }
  flush();
  return merge(collapsed);
}

/** Words in the rewrite that are not in the original — what the person must vouch for. */
export function addedWordCount(segments: DiffSegment[]): number {
  return segments
    .filter((s) => s.type === 'added')
    .reduce((n, s) => n + s.text.trim().split(/\s+/).filter(Boolean).length, 0);
}
