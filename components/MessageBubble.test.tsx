import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import MessageBubble from './MessageBubble';

/* =====================================================================================
 * These exist because of a real, shipped defect.
 *
 * The palette sweep stripped a gradient background off the user's message bubble and left
 * `text-white` behind, so every message a person typed rendered as white text on a white
 * background — an empty outlined box with a timestamp in it. The build passed, the type check
 * passed, 292 tests passed, and the single most important element in the product was unreadable.
 *
 * Colour is not usually worth asserting. A foreground with no matching background is, because
 * it is invisible rather than merely ugly, and nothing else in the suite can see it.
 * ===================================================================================== */

const base = { id: 'm1', createdAt: new Date().toISOString() };

/** The element that carries the message text's colour and face. */
function textBlockFor(role: 'user' | 'assistant', content = 'Backend, Python and SQL.') {
  const { container } = render(<MessageBubble message={{ ...base, role, content }} />);
  return container.querySelector(role === 'user' ? '.font-yours' : '.font-voice') as HTMLElement;
}

describe('MessageBubble', () => {
  it('renders the text of a user message', () => {
    render(<MessageBubble message={{ ...base, role: 'user', content: 'Backend, Python and SQL.' }} />);
    expect(screen.getByText(/Backend, Python and SQL/)).toBeInTheDocument();
  });

  it('gives the user’s message a foreground and background that are a contrast-checked pair', () => {
    // The original defect: text-white left behind with no dark background. The pairing used now —
    // evidence on evidence-tint — is one lib/design-tokens.test.ts holds to WCAG AA.
    const cls = textBlockFor('user').className;
    expect(cls).toContain('text-evidence');
    expect(cls).toContain('bg-evidence-tint');
    expect(cls).not.toContain('text-white');
  });

  it('keeps Hachi’s message legible: ink text on the page, never white', () => {
    const cls = textBlockFor('assistant').className;
    expect(cls).toContain('text-ink');
    expect(cls).not.toContain('text-white');
  });

  it('distinguishes the two speakers by more than nothing', () => {
    // Whatever the treatment is, the two must not render identically — otherwise a transcript
    // reads as one voice talking to itself. Now: different faces as well as different sides.
    expect(textBlockFor('user')).not.toBeNull();
    expect(textBlockFor('assistant')).not.toBeNull();
    expect(textBlockFor('user').className).not.toBe(textBlockFor('assistant').className);
  });

  it('says who is speaking in words, since the visual cues are not read out', () => {
    render(<MessageBubble message={{ ...base, role: 'assistant', content: 'Which part?' }} />);
    expect(screen.getByText('Hachi said:', { exact: false })).toBeInTheDocument();
  });
});
