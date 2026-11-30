import { describe, expect, it } from 'vitest';
import { READING_GAP_PX, readingScrollTarget } from './reading-scroll';

const base = { headerBottom: 65, viewportHeight: 900, scrollY: 2000 };

describe('readingScrollTarget', () => {
  it('brings a section whose top went above the screen back to just below the header', () => {
    // The phase above collapsed and this one's top is now 400px above the viewport.
    expect(readingScrollTarget({ ...base, sectionTop: -400 })).toBe(2000 - 400 - 65 - READING_GAP_PX);
  });

  it('brings a section that opened far down the screen up to the top', () => {
    expect(readingScrollTarget({ ...base, sectionTop: 700 })).toBe(2000 + 700 - 65 - READING_GAP_PX);
  });

  it('leaves a section alone when it already starts near the top', () => {
    expect(readingScrollTarget({ ...base, sectionTop: 80 })).toBeNull();
    expect(readingScrollTarget({ ...base, sectionTop: 65 + 900 * 0.25 })).toBeNull();
  });

  it('treats a top hidden under the sticky header as off screen', () => {
    expect(readingScrollTarget({ ...base, sectionTop: 30 })).toBe(2000 + 30 - 65 - READING_GAP_PX);
  });

  it('never scrolls above the page', () => {
    expect(readingScrollTarget({ ...base, scrollY: 0, sectionTop: 20 })).toBe(0);
  });
});
