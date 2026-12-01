import { afterEach, describe, expect, it } from 'vitest';
import { CALL_SITE_GROUPS, PRODUCTION, modelFor, type CallSite } from './models';
import { OUTPUT_LIMITS_TABLE } from './output-limits';

/* The model table: production stays exactly what it was until a reviewed change, and a
 * benchmark override can never silently fall back to it. */

afterEach(() => {
  delete process.env.HACHI_MODEL_OVERRIDES;
});

const ALL = Object.values(CALL_SITE_GROUPS).flat() as CallSite[];

describe('modelFor', () => {
  it('returns the production choice with no override', () => {
    for (const site of ALL) expect(modelFor(site)).toEqual(PRODUCTION[site]);
  });

  it('runs nothing on a model that has been shut down', () => {
    // gpt-5-nano and gpt-5-mini are removed from the API on 2026-12-11.
    for (const site of ALL) expect(PRODUCTION[site].model, site).not.toMatch(/^gpt-5-(nano|mini)/);
  });

  it('pins the benchmarked production configuration (evals/migration/README.md)', () => {
    expect(PRODUCTION.generatePaths).toEqual({ model: 'gpt-6-luna', reasoning_effort: 'medium' });
    expect(PRODUCTION.generateRoadmap).toEqual({ model: 'gpt-6-luna', reasoning_effort: 'low' });
    expect(PRODUCTION['resumeReview:against_job']).toEqual({ model: 'gpt-6-luna', reasoning_effort: 'medium' });
    expect(PRODUCTION.extractProfile).toEqual({ model: 'gpt-6-luna', reasoning_effort: 'none' });
  });

  it('covers every call site exactly once, and each has a measured output cap', () => {
    expect(new Set(ALL).size).toBe(ALL.length);
    expect(Object.keys(PRODUCTION).sort()).toEqual([...ALL].sort());
    for (const site of ALL) expect(OUTPUT_LIMITS_TABLE[site], site).toBeGreaterThan(0);
  });

  it('applies the most specific override: call site, then group, then "*"', () => {
    process.env.HACHI_MODEL_OVERRIDES = JSON.stringify({
      '*': { model: 'gpt-6-luna', reasoning_effort: 'none' },
      generation: { reasoning_effort: 'low' },
      generateRoadmap: { model: 'gpt-6.1-terra' },
    });
    expect(modelFor('extractProfile')).toEqual({ model: 'gpt-6-luna', reasoning_effort: 'none' });
    expect(modelFor('generatePaths')).toEqual({ model: 'gpt-6-luna', reasoning_effort: 'low' });
    expect(modelFor('generateRoadmap')).toEqual({ model: 'gpt-6.1-terra', reasoning_effort: 'low' });
  });

  it('refuses a malformed override rather than quietly running production', () => {
    process.env.HACHI_MODEL_OVERRIDES = '{not json';
    expect(() => modelFor('extractProfile')).toThrow(/not valid JSON/);
    process.env.HACHI_MODEL_OVERRIDES = JSON.stringify({ generatPaths: { model: 'gpt-6-luna' } });
    expect(() => modelFor('generatePaths')).toThrow(/unknown key "generatPaths"/);
    process.env.HACHI_MODEL_OVERRIDES = JSON.stringify({ '*': { reasoning_effort: 'minimal' } });
    expect(() => modelFor('generatePaths')).toThrow(/reasoning_effort/);
  });
});
