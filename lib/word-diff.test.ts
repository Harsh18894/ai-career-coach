import { describe, expect, it } from 'vitest';
import { addedWordCount, wordDiff } from './word-diff';

const join = (segments: { type: string; text: string }[], keep: string[]) =>
  segments.filter((s) => keep.includes(s.type)).map((s) => s.text).join('');

describe('wordDiff', () => {
  it('surfaces the invented claim from a real review run', () => {
    const before = 'Sat in on sprint planning; did not own a feature end to end.';
    const after = 'Participated in sprint planning and ceremonies, contributing to task estimation and prioritisation discussions.';
    const added = join(wordDiff(before, after), ['added']);
    expect(added).toMatch(/contributing to task estimation/);
    expect(added).toMatch(/ceremonies/);
  });

  it('re-joins to exactly the rewrite (what the person copies) and exactly the original', () => {
    const before = 'Fixed 14 tickets from the backlog, mostly small UI and validation bugs.';
    const after = 'Fixed 14 backlog tickets, focusing on UI and validation issues; prioritised and resolved defects to improve user experience and reduce support load.';
    const segments = wordDiff(before, after);
    expect(join(segments, ['same', 'added'])).toBe(after);
    // Original words are recoverable too (with the rewrite's spelling where they matched).
    expect(join(segments, ['same', 'removed']).replace(/\s+/g, ' ').toLowerCase()).toContain('fixed 14');
  });

  it('does not report case or edge punctuation as a change', () => {
    const segments = wordDiff('fixed the billing bug', 'Fixed the billing bug.');
    expect(segments).toEqual([{ type: 'same', text: 'Fixed the billing bug.' }]);
  });

  it('keeps a placeholder blank as an addition, so it is visible', () => {
    const segments = wordDiff('Reduced billing latency.', 'Reduced billing latency by [X%].');
    expect(join(segments, ['added'])).toBe('by [X%].');
  });

  it('merges adjacent changes into phrases', () => {
    const segments = wordDiff('a b c', 'a x y c');
    expect(segments).toEqual([
      { type: 'same', text: 'a ' },
      { type: 'removed', text: 'b ' },
      { type: 'added', text: 'x y ' },
      { type: 'same', text: 'c' },
    ]);
  });

  it('handles empty input on either side', () => {
    expect(wordDiff('', 'new line')).toEqual([{ type: 'added', text: 'new line' }]);
    expect(wordDiff('old line', '')).toEqual([{ type: 'removed', text: 'old line' }]);
  });
});

describe('addedWordCount', () => {
  it('counts the words the person would have to vouch for', () => {
    expect(addedWordCount(wordDiff('a b c', 'a x y c'))).toBe(2);
    expect(addedWordCount(wordDiff('same words', 'same words'))).toBe(0);
  });
});
