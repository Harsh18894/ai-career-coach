#!/usr/bin/env tsx
/**
 * Re-scores the 8 held-out switchers' SAVED outputs (no API calls) against the P1 programmatic
 * checks in evals/lib/switch-checks.ts. Reads the frozen migration runs; never writes to them.
 *
 *   npx tsx evals/scripts/p1-rescore-heldout.ts [--out evals/baselines/p1-heldout-before.json]
 *
 * Caveats, stated in every report that uses this: the outputs came from the 1 Dec 2026 prompts
 * (luna-brief for set 1, luna-final for sets 2 and 3); capture-legacy built each deck with the
 * initial signals plus the fixture's motivations, so intentGuess never came from a conversation
 * (persona is judged on inferredPersona alone); and only the realistic path has a roadmap.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { argOf } from '../migration/shared';
import { loadSwitchFixtures, roadmapPath, scoreFixture } from '../lib/switch-checks';
import type { CareerPath, Profile, Roadmap } from '../adapter/coach';

const RUNS: Record<string, string> = {
  heldout: 'evals/migration/heldout/runs/luna-brief',
  heldout2: 'evals/migration/heldout2/runs/luna-final',
  heldout3: 'evals/migration/heldout3/runs/luna-final',
};
const OUT = argOf('out', 'evals/baselines/p1-heldout-before.json');

function runDir(set: string): string {
  const base = join(process.cwd(), RUNS[set]);
  const [only] = readdirSync(base).filter((d) => !d.startsWith('.'));
  return join(base, only);
}

function read<T>(dir: string, rep: number, file: string): T | undefined {
  const p = join(dir, 'outputs', String(rep), file);
  return existsSync(p) ? (JSON.parse(readFileSync(p, 'utf8')) as T) : undefined;
}

const results: unknown[] = [];
for (const fx of loadSwitchFixtures().heldout) {
  const dir = runDir(fx.set!);
  for (const rep of [1, 2]) {
    const profile = read<Profile>(dir, rep, `${fx.id}.extractProfile.json`);
    const paths = read<CareerPath[]>(dir, rep, `${fx.id}.generatePaths.json`);
    const roadmap = read<Roadmap>(dir, rep, `${fx.id}.generateRoadmap.json`);
    if (!profile || !paths || !roadmap) {
      results.push({ id: fx.id, rep, missing: true });
      console.log(`${fx.id} rep${rep}: missing outputs`);
      continue;
    }
    const s = scoreFixture(fx, profile, undefined, paths, roadmap, roadmapPath(paths).tier);
    results.push({ id: fx.id, rep, source: dir.replace(process.cwd() + '/', ''), score: s });
    const fails = (['persona', 'toward', 'ambition', 'roadmapLevel', 'realisticTarget', 'overflow', 'grounded'] as const).filter((k) => !s[k].pass);
    console.log(`${fx.id} rep${rep}: ${s.programmaticPass ? 'PASS' : `FAIL [${fails.join(', ')}]`}  persona=${s.persona.detail}; ${s.overflow.detail.split(' — ')[0]}; roadmap ${s.roadmapLevel.detail}`);
    for (const k of fails) console.log(`    ${k}: ${s[k].detail}`);
  }
}
writeFileSync(join(process.cwd(), OUT), `${JSON.stringify(results, null, 2)}\n`);
console.log(`\nWritten to ${OUT}`);
