import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { ReviewIntake } from './ReviewIntake';

/* The homepage's "Check your resume against the job" links to /review?mode=job, which must open
 * on the job comparison rather than the general review. */

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

describe('ReviewIntake', () => {
  it('opens on the general review by default', () => {
    window.history.replaceState(null, '', '/review');
    render(<ReviewIntake onStart={vi.fn()} busy={false} />);
    expect(screen.getByRole('button', { name: /On its own/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('opens on the job comparison from /review?mode=job', async () => {
    window.history.replaceState(null, '', '/review?mode=job');
    render(<ReviewIntake onStart={vi.fn()} busy={false} />);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Against a specific job/ })).toHaveAttribute('aria-pressed', 'true')
    );
  });
});
