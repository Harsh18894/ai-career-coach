#!/usr/bin/env tsx
/**
 * Tallies P1 / held-out results across saved runs, so each Phase 4 change is compared to the
 * baseline the same way. No API calls.
 *
 *   npx tsx evals/scripts/p1-compare.ts <name>=<runDir>[,<runDir>...] [<name>=...]
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const CHECKS = ['persona', 'notEarlyCareer', 'toward', 'ambition', 'roadmapLevel', 'realisticTarget', 'overflow', 'grounded'] as const;
const JUDGED = ['bridge_explained', 'ambition_honest', 'rationale_cites_transferable_skill', 'roadmap_matches_gap', 'later_target_explained', 'overflow_explained_if_any'] as const;

type Check = { pass: boolean; na?: boolean; detail: string };
type Row = { id: string; rep: number; error?: string; score?: Record<string, Check> & { programmaticPass: boolean; overflow: Check & { totalWeeks: number; overflowed: boolean } }; judged?: Record<string, boolean | string>; skillLevel?: string };

function load(dirs: string): Row[] {
  return dirs.split(',').flatMap((d) => {
    const f = join(process.cwd(), d, 'scores.json');
    if (!existsSync(f)) throw new Error(`no scores.json in ${d}`);
    return JSON.parse(readFileSync(f, 'utf8')) as Row[];
  });
}

const groups = process.argv.slice(2).map((arg) => {
  const [name, dirs] = arg.split('=');
  return { name, rows: load(dirs) };
});

const pct = (n: number, d: number) => (d ? `${n}/${d}` : '–');
const header = ['check', ...groups.map((g) => g.name)];
const lines: string[][] = [];
const row = (label: string, f: (rows: Row[]) => string) => lines.push([label, ...groups.map((g) => f(g.rows))]);
const scored = (rows: Row[]) => rows.filter((r) => r.score);

row('runs (errors)', (rs) => `${scored(rs).length} (${rs.filter((r) => r.error).length})`);
row('P1 overall', (rs) => {
  const s = scored(rs);
  return pct(s.filter((r) => r.score!.programmaticPass && (r.judged ? r.judged.pass === true : true)).length, s.length);
});
row('programmatic', (rs) => pct(scored(rs).filter((r) => r.score!.programmaticPass).length, scored(rs).length));
for (const c of CHECKS) {
  row(`  ${c}`, (rs) => {
    const s = scored(rs).filter((r) => r.score![c] && !r.score![c].na);
    return pct(s.filter((r) => r.score![c].pass).length, s.length);
  });
}
row('  plans extended', (rs) => `${scored(rs).filter((r) => r.score!.overflow.overflowed).length}`);
row('  weeks (min-max)', (rs) => {
  const w = scored(rs).map((r) => r.score!.overflow.totalWeeks);
  return w.length ? `${Math.min(...w)}-${Math.max(...w)}` : '–';
});
for (const j of JUDGED) {
  row(`  judge: ${j}`, (rs) => {
    const s = scored(rs).filter((r) => r.judged);
    return pct(s.filter((r) => r.judged![j] === true).length, s.length);
  });
}

const widths = header.map((h, i) => Math.max(h.length, ...lines.map((l) => l[i].length)));
const fmt = (cells: string[]) => `| ${cells.map((c, i) => c.padEnd(widths[i])).join(' | ')} |`;
console.log(fmt(header));
console.log(`|${widths.map((w) => '-'.repeat(w + 2)).join('|')}|`);
for (const l of lines) console.log(fmt(l));
