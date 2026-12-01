/**
 * Re-scores FROZEN outputs with the unchanged original eval suite and a chosen judge model.
 *
 *   npx tsx evals/migration/rejudge.ts --outputs <dir of cached outputs> --judge gpt-6-luna --out <dir>
 *
 * The suite's full mode reads evals/.cache/run/<key>.json before generating anything, so
 * filling that cache with a frozen run's outputs means only the judge is called. Used for:
 *   - judge replacement: the same legacy outputs scored by the retiring judge (gpt-5-nano) and
 *     by each candidate judge, so judges are compared on identical inputs;
 *   - fair comparison: candidate outputs scored by the same new judge as legacy outputs.
 *
 * If a key is missing from <outputs>, the suite generates it live with whatever models are
 * configured; the run prints a warning listing those keys first.
 *
 * Writes <out>/results/*.json, <out>/report.json and <out>/vitest.log. Run with Upstash unset.
 */
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { argOf } from './shared';

const outputs = argOf('outputs');
const judgeModel = argOf('judge');
const out = argOf('out');
if (!outputs || !judgeModel || !out) {
  console.error('usage: rejudge.ts --outputs <dir> --judge <model> --out <dir> [--expected <outputs dir>]');
  process.exit(2);
}
if (process.env.UPSTASH_REDIS_REST_URL) {
  console.error('Refusing to run with Upstash configured (production budget). Set it empty.');
  process.exit(2);
}

const root = process.cwd();
const runCache = join(root, 'evals/.cache/run');
const results = join(root, 'evals/.results');
rmSync(runCache, { recursive: true, force: true });
rmSync(results, { recursive: true, force: true });
mkdirSync(runCache, { recursive: true });
cpSync(outputs, runCache, { recursive: true });

// Keys the suite asks for: by default those of the legacy run, which exercised every suite. Pass
// --expected <outputs dir> from a newer full run if the suite gains or renames a key.
const expected = readdirSync(argOf('expected', join(root, 'evals/migration/legacy/2026-12-01-07-26/original-evals/outputs')));
const missing = expected.filter((k) => !existsSync(join(runCache, k)));
if (missing.length) console.warn(`WARNING: ${missing.length} outputs missing, will be generated live: ${missing.join(', ')}`);

const run = spawnSync('npx', ['vitest', 'run', '--config', 'evals/vitest.config.ts'], {
  cwd: root,
  env: { ...process.env, JUDGE_MODEL: judgeModel },
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
});
mkdirSync(join(out, 'results'), { recursive: true });
writeFileSync(join(out, 'vitest.log'), `${run.stdout}\n${run.stderr}`);
if (existsSync(results)) cpSync(results, join(out, 'results'), { recursive: true });

const report = spawnSync('npx', ['tsx', '-e', "import('./evals/report.ts').then(m => m.buildAndPrintReport())"], { cwd: root, encoding: 'utf8' });
if (existsSync(join(root, 'evals/report.json'))) cpSync(join(root, 'evals/report.json'), join(out, 'report.json'));
console.log(report.stdout.split('\n').filter((l) => /^[A-Z]\d+\s|Hard gate|Failing/.test(l)).join('\n'));
console.log(`\nJudge ${judgeModel}: results in ${out}`);
