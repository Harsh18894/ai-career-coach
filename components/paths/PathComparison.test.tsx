import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PathComparison from './PathComparison';
import type { CareerPath, Profile } from '@/lib/ai/schemas';

const path = (over: Partial<CareerPath>): CareerPath => ({
  title: 'Path',
  tier: 'realistic',
  fitRationale: 'Because of your work.',
  salaryRange: '₹20–30 LPA (indicative)',
  upskills: ['Kubernetes'],
  firstMove: 'Ship one tool.',
  ambitionCheck: { verdict: 'aligned', note: 'Consistent with the evidence.' },
  ...over,
});

// Returned out of order on purpose: the comparison must not depend on the model's order.
const PATHS = [
  path({ title: 'Staff Engineer', tier: 'ambitious' }),
  path({ title: 'Senior Backend Engineer', tier: 'conservative', fitRationale: 'Four years of Python and Postgres at Northwind.' }),
  path({ title: 'Platform Engineer', tier: 'realistic' }),
];

const PROFILE = { skills: ['Python', 'Postgres', 'Go', 'R'] } as unknown as Profile;

function renderDeck(onSelectPath = vi.fn()) {
  render(
    <PathComparison paths={PATHS} profile={PROFILE} deckCount={1} onSelectPath={onSelectPath} onRegenerate={vi.fn()} onRejectAll={vi.fn()} isLoading={false} />
  );
  return onSelectPath;
}

describe('PathComparison', () => {
  it('orders the paths from the safest step to the biggest stretch, whatever the model returned', () => {
    renderDeck();
    const titles = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(titles).toEqual(['Senior Backend Engineer', 'Platform Engineer', 'Staff Engineer']);
    expect(screen.getAllByRole('article')[0]).toHaveTextContent(/Safest step/);
  });

  it('sets the rationale as Hachi speaking, never as a quote of the candidate', () => {
    renderDeck();
    const rationale = screen.getByText('Four years of Python and Postgres at Northwind.');
    expect(rationale).toHaveClass('font-voice');
    expect(rationale.textContent).not.toMatch(/^[“"]/);
  });

  it('lists as "already have" only profile skills the path actually names, as whole words', () => {
    renderDeck();
    const first = screen.getAllByRole('article')[0];
    const have = within(first).getByText('You already have').parentElement!;
    expect(have).toHaveTextContent('Python');
    expect(have).toHaveTextContent('Postgres');
    // "Go" and "R" are not named — and "R" must not match inside a word like "Northwind".
    expect(within(have).queryByText('Go')).not.toBeInTheDocument();
    expect(within(have).queryByText('R')).not.toBeInTheDocument();
  });

  it('builds the plan for the path whose button was pressed', async () => {
    const onSelectPath = renderDeck();
    await userEvent.click(screen.getByRole('button', { name: 'Build my plan for Platform Engineer' }));
    expect(onSelectPath).toHaveBeenCalledWith(expect.objectContaining({ title: 'Platform Engineer' }));
  });
});
