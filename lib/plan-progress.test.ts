import { beforeEach, describe, expect, it } from 'vitest';
import type { Roadmap } from './ai/schemas';
import {
  clearPlanProgress,
  itemKey,
  loadPlanProgress,
  progressKey,
  savePlanProgress,
  summarizeProgress,
} from './plan-progress';

beforeEach(() => localStorage.clear());

function roadmap(phases: { type: 'course' | 'project' | 'practice' | 'application'; weeks: string[][] }[]): Roadmap {
  let week = 0;
  return {
    skillLevel: 'basic',
    summary: 's',
    weeklyHoursCommitment: '4-6 hours/week',
    totalWeeks: phases.reduce((n, p) => n + p.weeks.length, 0),
    totalDuration: 'x',
    phases: phases.map((p) => ({
      type: p.type,
      title: p.type,
      description: null,
      weeks: p.weeks.map((items) => ({ week: ++week, focus: `focus ${week}`, items })),
    })),
  };
}

const V1 = roadmap([
  { type: 'course', weeks: [['Learn SQL joins', 'Read the dbt docs'], ['Build a model']] },
  { type: 'project', weeks: [['Ship the dashboard', 'Write the README']] },
]);

describe('plan progress', () => {
  it('reads back the ticked items for the same version', () => {
    savePlanProgress(localStorage, 1, new Set([itemKey('Learn SQL joins')]));
    expect([...loadPlanProgress(localStorage, 1, V1)]).toEqual(['learn sql joins']);
  });

  it('carries a tick into a changed plan exactly when the same item is still there', () => {
    savePlanProgress(localStorage, 1, new Set(['learn sql joins', 'ship the dashboard']));
    const v2 = roadmap([
      // Reordered, one item reworded, one kept verbatim (modulo case and spacing).
      { type: 'project', weeks: [['ship  the Dashboard', 'Write a short case study']] },
      { type: 'course', weeks: [['Learn window functions']] },
    ]);
    expect([...loadPlanProgress(localStorage, 2, v2)]).toEqual(['ship the dashboard']);
    expect(localStorage.getItem(progressKey(2))).toContain('"v":2');
  });

  it('expands production’s old per-phase marks: a phase marked done ticks all its items', () => {
    localStorage.setItem(progressKey(1), JSON.stringify({ 0: 'done', 1: 'in_progress' }));
    const done = loadPlanProgress(localStorage, 1, V1);
    expect([...done].sort()).toEqual(['build a model', 'learn sql joins', 'read the dbt docs']);
    // …and stores the expansion, so it happens once.
    expect(localStorage.getItem(progressKey(1))).toContain('"v":2');
  });

  it('expands the brief Phase 0 format the same way', () => {
    localStorage.setItem(progressKey(1), JSON.stringify({ statuses: { 1: 'done' }, types: ['course', 'project'] }));
    expect([...loadPlanProgress(localStorage, 1, V1)].sort()).toEqual(['ship the dashboard', 'write the readme']);
  });

  it('clears every version on start over, so a new session never inherits old ticks', () => {
    savePlanProgress(localStorage, 1, new Set(['learn sql joins']));
    savePlanProgress(localStorage, 2, new Set(['build a model']));
    localStorage.setItem('unrelated', 'kept');
    clearPlanProgress(localStorage);
    expect(loadPlanProgress(localStorage, 1, V1).size).toBe(0);
    expect(localStorage.getItem('unrelated')).toBe('kept');
  });
});

describe('summarizeProgress', () => {
  it('finds this week as the first one with anything left, and the fraction for the dot', () => {
    const s = summarizeProgress(V1, new Set(['learn sql joins', 'read the dbt docs']));
    expect(s).toMatchObject({ done: 2, total: 5, fraction: 0.4, current: { phaseIndex: 0, weekIndex: 1 } });
    expect(s.phases).toEqual([{ done: 2, total: 3 }, { done: 0, total: 2 }]);
  });

  it('reports no current week once everything is done', () => {
    const all = new Set(V1.phases.flatMap((p) => p.weeks.flatMap((w) => w.items.map(itemKey))));
    expect(summarizeProgress(V1, all)).toMatchObject({ fraction: 1, current: null });
  });
});
