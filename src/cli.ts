import { createReadStream } from 'node:fs';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { InputError } from './domain/schema.ts';
import { adapters } from './adapters/index.ts';
import { analyze } from './pipeline/analyze.ts';
import { writeBundle } from './reporting/bundle.ts';
export async function readJson(path: string, maxBytes: number): Promise<unknown> {
  const chunks: Buffer[] = []; let bytes = 0;
  for await (const chunk of createReadStream(path, { highWaterMark: 64 * 1024 })) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk); bytes += buffer.length;
    if (bytes > maxBytes) throw new InputError();
    chunks.push(buffer);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/, '')) as unknown;
}
export async function main(args: string[]): Promise<number> {
  try {
    const { values, positionals } = parseArgs({ args, allowPositionals: true, strict: true, options: {
      input: { type: 'string' }, config: { type: 'string' }, out: { type: 'string' }, format: { type: 'string', default: 'generic' },
      'run-id': { type: 'string', default: 'local-run' }, environment: { type: 'string', default: 'unknown' }, help: { type: 'boolean', short: 'h' }
    } });
    if (values.help) { process.stdout.write('QIE 0.1.0\nnode src/cli.ts analyze --input FILE --config FILE --out NEW_DIRECTORY [--format generic|playwright|cucumber] [--run-id ID] [--environment NAME]\n'); return 0; }
    if (positionals.length !== 1 || positionals[0] !== 'analyze' || !values.input || !values.config || !values.out || !adapters.has(values.format)) throw new InputError();
    const raw = await readJson(values.input, 50 * 1024 * 1024), config = await readJson(values.config, 1024 * 1024);
    const run = adapters.get(values.format)!.parse(raw, { runId: values['run-id'], environment: values.environment });
    const report = analyze(run, config); await writeBundle(report, values.out);
    process.stdout.write(JSON.stringify({ analysisId: report.analysisId, summary: report.summary }) + '\n'); return 0;
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
    const invalid = error instanceof InputError || error instanceof SyntaxError || code.startsWith('ERR_PARSE_ARGS');
    process.stderr.write(invalid ? 'Invalid input, configuration or arguments; no new report was published. Use --help.\n' :
      'Analysis failed; check file access and choose a new output directory. No new report was published.\n');
    return invalid ? 2 : 1;
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) process.exitCode = await main(process.argv.slice(2));
