import React from 'react';
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen } from '@testing-library/react';
import { BRANCH, DOT, HachiAvatar, HachiLogo, HachiMark, STEM } from './HachiMark';
import ThinkingBubble from '@/components/ThinkingBubble';
import MessageBubble from '@/components/MessageBubble';

const ROOT = process.cwd();

describe('Hachi’s mark', () => {
  it('is the same drawing in the browser tab as on the page', () => {
    // Two copies of one shape drift unless something holds them together.
    const icon = readFileSync(join(ROOT, 'app', 'icon.svg'), 'utf8');
    expect(icon).toContain(`d="${STEM}"`);
    expect(icon).toContain(`d="${BRANCH}"`);
    expect(icon).toContain(`cx="${DOT.cx}" cy="${DOT.cy}" r="${DOT.r}"`);
  });

  it('keeps the dot in the signal orange and the line in the surrounding text colour', () => {
    const { container } = render(<HachiMark />);
    expect(container.querySelector('circle')).toHaveAttribute('fill', 'var(--signal)');
    container.querySelectorAll('path').forEach((p) => expect(p).toHaveAttribute('stroke', 'currentColor'));
  });

  it('draws a light line at any size: the stroke is scaled to a fixed pixel weight', () => {
    const small = render(<HachiMark size={16} />).container.querySelector('path')!;
    const large = render(<HachiMark size={48} />).container.querySelector('path')!;
    // 1.5px at 16px and 2px at 48px, in a 19-unit viewBox.
    expect(Number(small.getAttribute('stroke-width'))).toBeCloseTo((1.5 * 19) / 16);
    expect(Number(large.getAttribute('stroke-width'))).toBeCloseTo((2 * 19) / 48);
  });

  it('is decorative unless it is given a name', () => {
    const { container } = render(<HachiMark />);
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    render(<HachiMark title="Hachi" />);
    expect(screen.getByRole('img', { name: 'Hachi' })).toBeInTheDocument();
  });

  it('carries the state it is in, for the thinking and typing animations', () => {
    expect(render(<HachiMark state="thinking" />).container.querySelector('svg')).toHaveClass('hachi-mark--thinking');
    expect(render(<HachiMark state="typing" />).container.querySelector('svg')).toHaveClass('hachi-mark--typing');
    expect(render(<HachiMark />).container.querySelector('svg')!.getAttribute('class')).not.toMatch(/--(thinking|typing)/);
  });

  it('stops moving under reduced motion, and comes to rest whole', () => {
    const css = readFileSync(join(ROOT, 'app', 'globals.css'), 'utf8');
    const reduced = css.slice(css.indexOf('.hachi-mark--typing .hachi-mark__dot'));
    expect(reduced).toMatch(/prefers-reduced-motion: reduce[\s\S]*\.hachi-mark__branch,\s*\.hachi-mark__dot\s*\{\s*animation: none/);
    expect(reduced).toMatch(/\.hachi-mark \.hachi-mark__branch\s*\{\s*stroke-dasharray: none/);
  });

  it('pairs with the name in the logo', () => {
    render(<HachiLogo />);
    expect(screen.getByText('Hachi')).toBeInTheDocument();
  });
});

describe('Hachi’s mark in the conversation', () => {
  const base = { id: 'm1', createdAt: new Date().toISOString(), role: 'assistant' as const, content: 'Which part?' };

  it('thinks while Hachi is preparing a reply', () => {
    const { container } = render(<ThinkingBubble />);
    expect(screen.getByRole('status', { name: 'Hachi is typing' })).toBeInTheDocument();
    expect(container.querySelector('.hachi-mark')).toHaveClass('hachi-mark--thinking');
  });

  it('types while a reply is streaming in, and rests once it is whole', () => {
    const streaming = render(<MessageBubble message={base} isStreaming />).container;
    expect(streaming.querySelector('.hachi-mark')).toHaveClass('hachi-mark--typing');
    const done = render(<MessageBubble message={{ ...base, id: 'm2' }} />).container;
    expect(done.querySelector('.hachi-mark')!.getAttribute('class')).not.toMatch(/--typing/);
  });

  it('sits on a light disc, not a solid ink one', () => {
    const { container } = render(<HachiAvatar />);
    const disc = container.firstElementChild!;
    expect(disc).toHaveClass('bg-surface');
    expect(disc).not.toHaveClass('bg-ink');
  });
});
