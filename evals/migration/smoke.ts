/**
 * Compatibility smoke test: do the candidate models accept the exact request shapes the app
 * sends, and report the usage fields telemetry reads?
 *
 *   npx tsx evals/migration/smoke.ts [model ...]
 *
 * Tiny requests, roughly $0.01 for the default set. Checks per model and effort:
 *   - Chat Completions + strict json_schema response_format + seed + max_completion_tokens
 *   - the answer parses and matches the schema
 *   - usage carries prompt/completion tokens and reasoning/cached token details
 *   - streaming with include_usage delivers content and a final usage chunk
 *   - a deliberately tiny max_completion_tokens ends with finish_reason "length" (how the app
 *     detects truncation)
 */
import OpenAI from 'openai';
import { join } from 'node:path';

try {
  process.loadEnvFile(join(process.cwd(), '.env.local'));
} catch {
  /* env provided directly */
}

const models = process.argv.slice(2).length ? process.argv.slice(2) : ['gpt-6-luna', 'gpt-6.1-terra'];
const efforts = ['none', 'low', 'medium'] as const;
const openai = new OpenAI({ maxRetries: 0, timeout: 60_000 });

const schema = {
  name: 'smoke',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    properties: { role: { type: 'string' }, years: { type: 'integer' }, skills: { type: 'array', items: { type: 'string' } } },
    required: ['role', 'years', 'skills'],
  },
};
const messages = [
  { role: 'system' as const, content: 'Extract the profile. Output JSON matching the schema.' },
  { role: 'user' as const, content: 'Data analyst for 3 years. Uses SQL, Python and Tableau.' },
];

type Row = Record<string, string | number | boolean | null>;
const rows: Row[] = [];

async function main() {
  for (const model of models) {
    for (const effort of efforts) {
      const row: Row = { model, effort };
      try {
        const t = Date.now();
        const r = await openai.chat.completions.create({
          model,
          reasoning_effort: effort,
          seed: 7,
          max_completion_tokens: 2000,
          response_format: { type: 'json_schema', json_schema: schema },
          messages,
        });
        row.ms = Date.now() - t;
        const content = r.choices[0]?.message?.content ?? '';
        const parsed = JSON.parse(content);
        row.schemaOk = typeof parsed.role === 'string' && Number.isInteger(parsed.years) && Array.isArray(parsed.skills);
        row.answer = `${parsed.role}/${parsed.years}/${parsed.skills.length}`;
        row.finish = r.choices[0]?.finish_reason ?? null;
        row.prompt = r.usage?.prompt_tokens ?? null;
        row.completion = r.usage?.completion_tokens ?? null;
        row.reasoning = r.usage?.completion_tokens_details?.reasoning_tokens ?? null;
        row.cachedField = r.usage?.prompt_tokens_details?.cached_tokens !== undefined;
        row.servedModel = r.model;
      } catch (e) {
        row.error = e instanceof Error ? e.message.slice(0, 160) : String(e);
      }
      rows.push(row);
    }

    // Streaming, as resilientStream / streamStructured request it.
    const s: Row = { model, effort: 'low', mode: 'stream' };
    try {
      const t = Date.now();
      const stream = await openai.chat.completions.create({
        model,
        reasoning_effort: 'low',
        max_completion_tokens: 2000,
        response_format: { type: 'json_schema', json_schema: schema },
        messages,
        stream: true,
        stream_options: { include_usage: true },
      });
      let text = '';
      let ttft: number | null = null;
      let usage: OpenAI.CompletionUsage | null = null;
      for await (const chunk of stream) {
        const delta = chunk.choices[0]?.delta?.content;
        if (delta) {
          if (ttft === null) ttft = Date.now() - t;
          text += delta;
        }
        if (chunk.usage) usage = chunk.usage;
      }
      s.ms = Date.now() - t;
      s.ttftMs = ttft;
      s.schemaOk = Array.isArray(JSON.parse(text).skills);
      s.usageChunk = usage !== null;
      s.reasoning = usage?.completion_tokens_details?.reasoning_tokens ?? null;
    } catch (e) {
      s.error = e instanceof Error ? e.message.slice(0, 160) : String(e);
    }
    rows.push(s);

    // Truncation surfaces as finish_reason "length".
    const l: Row = { model, effort: 'none', mode: 'tiny-cap' };
    try {
      const r = await openai.chat.completions.create({ model, reasoning_effort: 'none', max_completion_tokens: 5, messages });
      l.finish = r.choices[0]?.finish_reason ?? null;
    } catch (e) {
      l.error = e instanceof Error ? e.message.slice(0, 160) : String(e);
    }
    rows.push(l);
  }
  console.table(rows);
}

main();
