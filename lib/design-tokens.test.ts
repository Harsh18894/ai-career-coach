import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/* =====================================================================================
 * The token block in app/globals.css is the design system's source of truth, so its promises
 * are checked against the file itself rather than restated in a second list:
 *
 *   1. Every pairing the interface relies on meets its WCAG 2.2 AA contrast threshold.
 *      This is how the brand orange ended up failing on every button: nothing checked it.
 *   2. The bright signal orange is never used for text or under text.
 *   3. Monospace has exactly one meaning — the user's own words — so the generic `font-mono`
 *      utility is not used anywhere.
 * ===================================================================================== */

const ROOT = process.cwd();
const css = readFileSync(join(ROOT, 'app', 'globals.css'), 'utf8');

/** Hex values declared on :root, by name. */
function rootTokens(): Record<string, string> {
  const block = css.match(/:root\s*\{([\s\S]*?)\n\}/);
  if (!block) throw new Error('No :root block found in app/globals.css');
  const tokens: Record<string, string> = {};
  for (const [, name, hex] of block[1].matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) {
    tokens[name] = hex;
  }
  return tokens;
}

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const t = rootTokens();
const WHITE = '#ffffff';

/** [foreground, background, minimum ratio, what it is used for] */
const PAIRS: [string, string, number, string][] = [
  ['ink', 'paper', 4.5, 'body text'],
  ['ink', 'surface', 4.5, 'text on inputs and overlays'],
  ['ink-muted', 'paper', 4.5, 'secondary text'],
  ['ink-muted', 'surface', 4.5, 'secondary text on surfaces'],
  ['hachi', 'paper', 4.5, 'links and labels in the action colour'],
  ['hachi', 'surface', 4.5, 'action-colour text on surfaces'],
  ['evidence', 'paper', 4.5, 'the user’s quoted words'],
  ['evidence', 'evidence-tint', 4.5, 'quoted words on their highlight'],
  ['state-good', 'paper', 4.5, 'good-state labels'],
  ['state-good', 'state-good-tint', 4.5, 'good-state labels on their tint'],
  ['state-caution', 'paper', 4.5, 'caution labels'],
  ['state-caution', 'state-caution-tint', 4.5, 'caution labels on their tint'],
  ['state-critical', 'paper', 4.5, 'critical labels'],
  ['state-critical', 'state-critical-tint', 4.5, 'critical labels on their tint'],
  ['border-control', 'paper', 3, 'input boundaries (1.4.11)'],
  ['border-control', 'surface', 3, 'input boundaries on surfaces (1.4.11)'],
  ['hachi', 'paper', 3, 'focus rings (1.4.11)'],
];

describe('design tokens: contrast', () => {
  it('declares every token the pairs below rely on', () => {
    for (const [fg, bg] of PAIRS) {
      expect(t[fg], `--${fg}`).toMatch(/^#/);
      expect(t[bg], `--${bg}`).toMatch(/^#/);
    }
  });

  it.each(PAIRS)('%s on %s is at least %s:1 (%s)', (fg, bg, min) => {
    expect(contrast(t[fg], t[bg])).toBeGreaterThanOrEqual(min);
  });

  it('carries white button text on the action colour at AA', () => {
    expect(contrast(WHITE, t.hachi)).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps the signal orange too light for text — which is why the next test exists', () => {
    expect(contrast(t.signal, t.paper)).toBeLessThan(4.5);
  });
});

/** Every .tsx under app/ and components/, excluding tests. */
function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return entry.name.endsWith('.tsx') && !entry.name.includes('.test.') ? [full] : [];
  });
}

const files = [...sourceFiles(join(ROOT, 'app')), ...sourceFiles(join(ROOT, 'components'))];

describe('design tokens: usage rules', () => {
  it('finds the source it is checking', () => {
    expect(files.length).toBeGreaterThan(30);
  });

  it('never uses the signal orange for text, a focus ring, or a fill under text', () => {
    const offences: string[] = [];
    for (const file of files) {
      readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
        if (/\b(text|ring|decoration|fill)-signal\b/.test(line) || /bg-signal\b[^"]*text-white|text-white[^"]*bg-signal\b/.test(line)) {
          offences.push(`${file.replace(ROOT, '')}:${i + 1}`);
        }
      });
    }
    expect(offences).toEqual([]);
  });

  it('uses tokens, never raw palette colours like red-600, amber-50 or slate-500', () => {
    // Raw palette classes are how the review ended up in five tints of red, amber and green, and
    // how the brand's old indigo survived the redesign in a hover state. The greys count too: a
    // slate card outlived the token sweep because this list only named the hues. Meaning-bearing colour
    // goes through --state-* (contrast-checked above); everything else is ink, paper or action.
    const raw = /\b(?:bg|text|border|ring|fill|stroke|decoration|outline|from|to|via|divide|placeholder|shadow)-(?:red|rose|amber|emerald|green|yellow|indigo|violet|purple|orange|sky|blue|lime|teal|cyan|pink|fuchsia|slate|gray|zinc|neutral|stone)-\d{2,3}\b/;
    const offences = files.filter((file) => raw.test(readFileSync(file, 'utf8')));
    expect(offences.map((f) => f.replace(ROOT, ''))).toEqual([]);
  });

  it('never fades text colour with an opacity modifier — that is how muted text fell below AA', () => {
    // ink-muted is chosen to sit just above 4.5:1 on paper. ink-muted/80 is 3.97:1, /70 lower
    // still; axe found five of these (the footer, the privacy table, two upload hints, placeholders).
    const offences: string[] = [];
    for (const file of files) {
      readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
        if (/(?:^|[\s"'`:])(?:placeholder:)?text-(?:ink|ink-muted)\/\d+\b/.test(line)) offences.push(`${file.replace(ROOT, '')}:${i + 1}`);
      });
    }
    expect(offences).toEqual([]);
  });

  it('uses the three radii and the one shadow, not Tailwind’s defaults', () => {
    // chip 2 / control 6 / sheet 10, and shadow-overlay for things that float. A sweep in the
    // validation phase found 112 lines of rounded-xl, rounded-2xl, shadow-sm and bg-white left
    // over from before the system existed — each fine alone, together a second visual language.
    const legacy = /\b(?:rounded-(?:md|lg|xl|2xl|3xl)|shadow-(?:sm|md|lg|xl|2xl)|bg-white)\b(?!\/)/;
    const offences: string[] = [];
    for (const file of files) {
      readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
        if (legacy.test(line)) offences.push(`${file.replace(ROOT, '')}:${i + 1}`);
      });
    }
    expect(offences).toEqual([]);
  });

  it('sets no text smaller than the 12px caption size', () => {
    const offences = files.filter((file) => /\btext-\[(?:[0-9]|1[01])(?:\.\d+)?px\]/.test(readFileSync(file, 'utf8')));
    expect(offences.map((f) => f.replace(ROOT, ''))).toEqual([]);
  });

  it('does not use generic font-mono: monospace means the user’s own words (font-yours)', () => {
    const offences = files.filter((file) => /\bfont-mono\b/.test(readFileSync(file, 'utf8')));
    expect(offences.map((f) => f.replace(ROOT, ''))).toEqual([]);
  });
});
