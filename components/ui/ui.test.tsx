import React, { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Button, BUTTON_MIN_HEIGHT_PX, buttonClasses } from './Button';
import { TextArea, TextField } from './Field';
import { Disclosure } from './Disclosure';
import { StatusGlyph } from './StatusGlyph';
import { EvidenceQuote } from './EvidenceQuote';
import { Diff } from './Diff';

/* =====================================================================================
 * The shared components' promises — the things a screen built from them can rely on without
 * re-checking: target sizes, labels, announced state, and never meaning-by-colour-alone.
 * ===================================================================================== */

describe('Button', () => {
  it.each(Object.entries(BUTTON_MIN_HEIGHT_PX))('size %s guarantees a %ipx target, above WCAG 2.2’s 24px', (size, px) => {
    expect(px).toBeGreaterThanOrEqual(24);
    expect(buttonClasses('primary', size as 'md' | 'sm')).toContain(`min-h-[${px}px]`);
  });

  it('defaults to type="button", so it never submits a form by accident', () => {
    render(<form><Button>Go</Button></form>);
    expect(screen.getByRole('button', { name: 'Go' })).toHaveAttribute('type', 'button');
  });

  it('has a visible focus treatment in every variant', () => {
    for (const variant of ['primary', 'secondary', 'quiet', 'strong'] as const) {
      expect(buttonClasses(variant)).toMatch(/focus-visible:ring-2/);
    }
  });
});

describe('TextField and TextArea', () => {
  it('are always labelled, even when the label is visually hidden', () => {
    render(<TextField label="Job link" hideLabel value="" onChange={() => {}} />);
    expect(screen.getByRole('textbox', { name: 'Job link' })).toBeInTheDocument();
  });

  it('show the limit only once it is near, and tie it to the field for screen readers', async () => {
    function Harness() {
      const [v, setV] = useState('');
      return <TextArea label="Your answer" value={v} maxLength={20} onChange={(e) => setV(e.target.value)} />;
    }
    render(<Harness />);
    const field = screen.getByRole('textbox', { name: 'Your answer' });
    expect(screen.queryByText(/characters/)).not.toBeInTheDocument();

    await userEvent.type(field, 'fifteen chars..');
    const counter = screen.getByText('15 / 20 characters');
    expect(field.getAttribute('aria-describedby')).toContain(counter.id);
  });

  it('describe the field with its hint', () => {
    render(<TextField label="Country" hint="Where you want to work" value="" onChange={() => {}} />);
    expect(screen.getByRole('textbox', { name: 'Country' })).toHaveAccessibleDescription('Where you want to work');
  });
});

describe('Disclosure', () => {
  it('announces its state, and keeps closed content out of the tab order', async () => {
    render(
      <Disclosure summary="Week 2">
        <a href="#x">Lesson link</a>
      </Disclosure>
    );
    const toggle = screen.getByRole('button', { name: 'Week 2' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    const panel = document.getElementById(toggle.getAttribute('aria-controls')!)!;
    expect(panel).toHaveAttribute('inert');

    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(panel).not.toHaveAttribute('inert');
  });

  it('can be driven from outside', async () => {
    const onOpenChange = vi.fn();
    render(<Disclosure summary="Phase 1" open onOpenChange={onOpenChange}>Body</Disclosure>);
    await userEvent.click(screen.getByRole('button', { name: 'Phase 1' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    // Controlled: it does not close itself.
    expect(screen.getByRole('button', { name: 'Phase 1' })).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('StatusGlyph', () => {
  it.each(['full', 'partial', 'empty', 'done', 'alert', 'unknown'] as const)('%s always shows its word, not just a colour', (kind) => {
    render(<StatusGlyph kind={kind} label={`label-${kind}`} />);
    expect(screen.getByText(`label-${kind}`)).toBeVisible();
  });
});

describe('EvidenceQuote', () => {
  it('says where the words came from, inline and as a block', () => {
    const { rerender } = render(<EvidenceQuote source="Your resume">Led the Postgres migration</EvidenceQuote>);
    expect(screen.getByText(/Your resume:/)).toBeInTheDocument();
    rerender(<EvidenceQuote source="Your resume" block>Led the Postgres migration</EvidenceQuote>);
    expect(screen.getByText('Your resume')).toBeInTheDocument();
    expect(screen.getByText('Led the Postgres migration').closest('blockquote')).not.toBeNull();
  });
});

describe('Diff', () => {
  it('marks what Hachi added, in a way a screen reader also hears', () => {
    const { container } = render(
      <Diff before="Sat in on sprint planning." after="Participated in sprint planning, contributing to task estimation." />
    );
    const added = Array.from(container.querySelectorAll('ins')).map((n) => n.textContent).join(' ');
    expect(added).toMatch(/contributing to task estimation/);
    expect(container.querySelector('ins')?.textContent).toMatch(/^added: /);
  });

  it('marks nothing when the rewrite only changes case or punctuation', () => {
    const { container } = render(<Diff before="fixed the bug" after="Fixed the bug." />);
    expect(container.querySelectorAll('ins, del')).toHaveLength(0);
  });
});
