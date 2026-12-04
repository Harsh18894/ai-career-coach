#!/usr/bin/env tsx
/**
 * Re-applies the CURRENT programmatic checks to saved P1 / held-out runs, from their saved
 * outputs. Keeps each run's judge verdicts (the rubric is unchanged), makes no API calls.
 * Used when a check is calibrated, so every run (baseline included) is scored by the same code.
 * The first time a run is re-scored its original scores are kept as scores.v1.json.
 *
 *   npx tsx evals/scripts/p1-rescore-run.ts <runDir> [<runDir> ...]
 */
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadHeldoutLive, loadSwitchFixtures, scoreFixture, roadmapPath, type SwitchFixture } from '../lib/switch-checks';

const byId = new Map<string, SwitchFixture>([...loadSwitchFixtures().fixtures, ...loadHeldoutLive()].map((f) => [f.id, f]));
const read = (dir: string, rep: number, id: string, step: string) =>
  JSON.parse(readFileSync(join(dir, 'outputs', String(rep), `${id}.${step}.json`), 'utf8'));

for (const rel of process.argv.slice(2)) {
  const dir = join(process.cwd(), rel);
  const file = join(dir, 'scores.json');
  if (!existsSync(join(dir, 'scores.v1.json'))) copyFileSync(file, join(dir, 'scores.v1.json'));
  const rows = JSON.parse(readFileSync(file, 'utf8')) as { id: string; rep: number; error?: string; score?: unknown }[];
  // A --from re-judge has no outputs of its own; its manifest points at the run that does.
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  const outDir = manifest.from ? join(process.cwd(), manifest.from) : dir;
  let changed = 0;
  for (const r of rows) {
    if (r.error) continue;
    const fx = byId.get(r.id)!;
    const profile = read(outDir, r.rep, r.id, 'extractProfile');
    const analyzed = read(outDir, r.rep, r.id, 'analyzeSignals');
    const paths = read(outDir, r.rep, r.id, 'generatePaths');
    const roadmap = read(outDir, r.rep, r.id, 'generateRoadmap');
    const next = scoreFixture(fx, profile, analyzed.intentGuess, paths, roadmap, roadmapPath(paths).tier);
    if (JSON.stringify(next) !== JSON.stringify(r.score)) changed++;
    r.score = next;
  }
  writeFileSync(file, `${JSON.stringify(rows, null, 2)}\n`);
  console.log(`${rel}: ${rows.length} rows, ${changed} changed`);
}
