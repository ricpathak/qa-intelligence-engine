import { readFileSync } from 'node:fs';
import { parseConfig, parseRun } from '../src/domain/schema.ts';
export const fixture = (file: string): unknown => JSON.parse(readFileSync(file, 'utf8')) as unknown;
export const config = () => parseConfig(fixture('qie.config.json'));
export const demo = () => parseRun(fixture('examples/generic-run.json'));
export const runWith = (message: string, extra: Record<string, unknown> = {}) => parseRun({ schemaVersion: '1.0', runId: 'test-run',
  framework: 'generic', environment: 'qa', attempts: [{ sourceTestId: 'case-1', title: 'Synthetic test', file: 'tests/example.spec.ts',
    status: 'failed', error: { message }, ...extra }] });
