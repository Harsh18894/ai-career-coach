import { describe, expect, it } from 'vitest';
import { relativeDay, withoutIndicativePrefix, withoutLeadingLevelLabel } from './display';

describe('withoutLeadingLevelLabel', () => {
  it('removes the label and dash the model echoes at the start (seen in a live run)', () => {
    expect(
      withoutLeadingLevelLabel('Good — you already own growth analytics as Marketing Manager.')
    ).toBe('You already own growth analytics as Marketing Manager.');
  });

  it.each(['Beginner:', 'basic -', 'Experienced,', 'GOOD –'])('handles "%s"', (prefix) => {
    expect(withoutLeadingLevelLabel(`${prefix} start with SQL.`)).toBe('Start with SQL.');
  });

  it('leaves a sentence that merely starts with the word alone', () => {
    const s = 'Good analysts write their queries down; you already do.';
    expect(withoutLeadingLevelLabel(s)).toBe(s);
  });

  it('leaves a summary with no label untouched', () => {
    const s = 'You have most of the core skills; the gap is proof.';
    expect(withoutLeadingLevelLabel(s)).toBe(s);
  });

  it('never returns an empty string', () => {
    expect(withoutLeadingLevelLabel('Good —')).toBe('Good —');
  });
});

describe('relativeDay', () => {
  const now = new Date(2026, 10, 30, 9, 0); // 30 Nov 2026, 9am local

  it('counts calendar days, the way a person does', () => {
    expect(relativeDay(new Date(2026, 10, 30, 1, 0).toISOString(), now)).toBe('today');
    expect(relativeDay(new Date(2026, 10, 29, 23, 0).toISOString(), now)).toBe('yesterday');
    expect(relativeDay(new Date(2026, 10, 27, 12, 0).toISOString(), now)).toBe('3 days ago');
  });

  it('falls back to a date after a week, and to nothing for garbage', () => {
    expect(relativeDay(new Date(2026, 10, 1).toISOString(), now)).toMatch(/1|Nov/);
    expect(relativeDay('not a date', now)).toBe('');
  });
});

describe('withoutIndicativePrefix', () => {
  it('drops the prefix the model adds, since the label already says it (seen in a live run)', () => {
    expect(withoutIndicativePrefix('Indicative: ₹14–20 LPA')).toBe('₹14–20 LPA');
  });

  it.each(['indicative -', 'Indicative pay:', 'INDICATIVE —', 'Indicative range:'])('handles "%s"', (prefix) => {
    expect(withoutIndicativePrefix(`${prefix} ₹20–30 LPA`)).toBe('₹20–30 LPA');
  });

  it('keeps a trailing qualifier and anything without the prefix', () => {
    expect(withoutIndicativePrefix('₹20–30 LPA (indicative)')).toBe('₹20–30 LPA (indicative)');
    expect(withoutIndicativePrefix('CAD 110,000 – 140,000')).toBe('CAD 110,000 – 140,000');
  });

  it('never returns an empty string', () => {
    expect(withoutIndicativePrefix('Indicative:')).toBe('Indicative:');
  });
});
