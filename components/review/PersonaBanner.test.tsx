import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PersonaBanner } from './PersonaBanner';
import type { PersonaClassification } from '@/lib/resume-review/persona';

const CLOSE_CALL: PersonaClassification = {
  persona: 'student',
  confidence: 0.4,
  signals: ['Graduated 14 months ago', 'No full-time role listed'],
  careerSwitcher: false,
  inferredRegion: null,
} as PersonaClassification;

describe('PersonaBanner, confirming a close call before the review runs', () => {
  it('lets the person pick a level without starting anything, then runs it on confirm', async () => {
    const onConfirm = vi.fn();
    const onOverride = vi.fn();
    render(
      <PersonaBanner
        classification={CLOSE_CALL}
        activePersona="student"
        needsConfirmation
        busy={false}
        onOverride={onOverride}
        confirming
        onConfirm={onConfirm}
      />
    );

    // The question is asked before the review, and the options are live — not disabled.
    expect(screen.getByText(/check it before the review runs/i)).toBeInTheDocument();
    const early = screen.getByRole('button', { name: /Early career/ });
    expect(early).toBeEnabled();

    // Selecting only selects. Nothing runs, and nothing is "overridden" yet.
    await userEvent.click(early);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onOverride).not.toHaveBeenCalled();
    expect(early).toHaveAttribute('aria-pressed', 'true');

    await userEvent.click(screen.getByRole('button', { name: 'Review at Early career level' }));
    expect(onConfirm).toHaveBeenCalledWith('early_career');
  });

  it('offers the detected level as the default answer', async () => {
    const onConfirm = vi.fn();
    render(
      <PersonaBanner
        classification={CLOSE_CALL}
        activePersona="student"
        needsConfirmation
        busy={false}
        onOverride={vi.fn()}
        confirming
        onConfirm={onConfirm}
      />
    );
    await userEvent.click(screen.getByRole('button', { name: 'Review at Student level' }));
    expect(onConfirm).toHaveBeenCalledWith('student');
  });
});

describe('PersonaBanner after the review', () => {
  it('re-runs at a new level straight away, as before', async () => {
    const onOverride = vi.fn();
    render(
      <PersonaBanner
        classification={CLOSE_CALL}
        activePersona="student"
        needsConfirmation={false}
        busy={false}
        onOverride={onOverride}
      />
    );
    await userEvent.click(screen.getByRole('button', { name: /Not right\?/ }));
    await userEvent.click(screen.getByRole('button', { name: /Mid level/ }));
    expect(onOverride).toHaveBeenCalledWith('mid_level');
  });
});
