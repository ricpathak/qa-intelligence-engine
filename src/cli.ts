import { createReadStream } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { parseConfig } from './domain/schema.ts';
import { HistoryStore } from './intelligence/history.ts';
import { configuredProvider } from './intelligence/provider.ts';
import { enrich } from './intelligence/investigate.ts';
import { benchmark } from './intelligence/benchmark.ts';
import { gate, loadReviewBundle, parseReview, reviewTarget } from './intelligence/review.ts';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { InputError } from './domain/schema.ts';
import { adapters } from './adapters/index.ts';
import { analyze, digestConfig } from './pipeline/analyze.ts';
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
      'run-id': { type: 'string', default: 'local-run' }, environment: { type: 'string', default: 'unknown' }, help: { type: 'boolean', short: 'h' },
      history: { type: 'string' }, provider: { type: 'string', default: 'none' },
      report: { type: 'string' }, finding: { type: 'string' }, 'decision-file': { type: 'string' },
      'min-accuracy': { type: 'string' }, 'min-coverage': { type: 'string' }
    } });
    if (values.help) {
      process.stdout.write(`QIE
analyze --input FILE --config FILE --out NEW_DIRECTORY [--format generic|playwright|cucumber] [--run-id ID] [--environment NAME]
investigate --input FILE --config FILE --out NEW_DIRECTORY --history DB [--format ...] [--run-id ID] [--environment NAME] [--provider none|http]
review --report REPORT_JSON --history DB --finding ID --decision-file JSON --config FILE
gate --report REPORT_JSON --history DB
benchmark --input DATASET_JSON --config FILE --out NEW_JSON [--provider none|http] [--min-accuracy 0..1] [--min-coverage 0..1]
`); return 0;
    }
    if (positionals.length !== 1 || !['none','http'].includes(values.provider)) throw new InputError();
    const command = positionals[0];
    // Protect newly created DBs, bundles and benchmark reports on POSIX.
    if (process.platform !== 'win32') process.umask(0o077);
    if (command === 'analyze' || command === 'investigate') {
      if (!values.input || !values.config || !values.out || !adapters.has(values.format) ||
        (command === 'investigate' && !values.history) || (command === 'analyze' && values.provider !== 'none')) throw new InputError();
      const raw = await readJson(values.input, 50 * 1024 * 1024), config = parseConfig(await readJson(values.config, 1024 * 1024));
      const run = adapters.get(values.format)!.parse(raw, { runId: values['run-id'], environment: values.environment });
      let report = analyze(run, config);
      if (command === 'investigate') {
        const store = new HistoryStore(values.history!);
        try { report = await enrich(report, config, store, values.provider === 'http' ? configuredProvider() : undefined); }
        finally { store.close(); }
      }
      await writeBundle(report, values.out);
      process.stdout.write(JSON.stringify({ analysisId: report.analysisId, summary: report.summary,
        ...(report.intelligence ? { investigationReviewRequired: report.intelligence.investigations.filter(i=>i.reviewRequired).length } : {}) }) + '\n'); return 0;
    }
    if (command === 'review' || command === 'gate') {
      if (!values.report || !values.history || values.provider !== 'none') throw new InputError();
      const { report, digest } = await loadReviewBundle(values.report), store = new HistoryStore(values.history);
      try {
        if (command === 'gate') {
          const result = gate(report,digest,store);
          process.stdout.write(JSON.stringify(result)+'\n'); return result.passed ? 0 : 3;
        }
        if (!values.finding || !values['decision-file'] || !values.config) throw new InputError();
        const config=parseConfig(await readJson(values.config,1024*1024));
        if (digestConfig(config) !== report.configDigest) throw new InputError();
        const target=reviewTarget(report,digest,values.finding);
        const review=parseReview(await readJson(values['decision-file'],16384),config);
        const caseId=store.append(target,review);
        process.stdout.write(JSON.stringify({caseId,decision:review.decision,revision:review.revision+1})+'\n'); return 0;
      } finally { store.close(); }
    }
    if (command === 'benchmark') {
      if (!values.input || !values.config || !values.out) throw new InputError();
      const threshold=(value:string|undefined):number=>{
        if (value===undefined) return 0;
        if (!value.trim() || !Number.isFinite(Number(value)) || Number(value)<0 || Number(value)>1) throw new InputError();
        return Number(value);
      };
      const minAccuracy=threshold(values['min-accuracy']), minCoverage=threshold(values['min-coverage']);
      const config=parseConfig(await readJson(values.config,1024*1024));
      const results=await benchmark(await readJson(values.input,2*1024*1024),config,values.provider==='http'?configuredProvider():undefined);
      const measured=results.candidate??results.baseline;
      const passed=(measured.endToEndCategoryAccuracy??0)>=minAccuracy && (measured.validCoverage??0)>=minCoverage;
      await mkdir(dirname(resolve(values.out)),{recursive:true,mode:0o700});
      await writeFile(values.out,JSON.stringify({...results,gates:{passed,minAccuracy,minCoverage}},null,2)+'\n',{flag:'wx',mode:0o600});
      process.stdout.write(JSON.stringify({passed,accuracy:measured.endToEndCategoryAccuracy,coverage:measured.validCoverage})+'\n');
      return passed?0:3;
    }
    throw new InputError();
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
    const invalid = error instanceof InputError || error instanceof SyntaxError || code.startsWith('ERR_PARSE_ARGS');
    process.stderr.write(invalid ? 'Invalid input, configuration or arguments. Use --help.\n' :
      'QIE command failed; check file access, provider configuration and output destination.\n');
    return invalid ? 2 : 1;
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) process.exitCode = await main(process.argv.slice(2));
