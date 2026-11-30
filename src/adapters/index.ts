import type { Attempt, EvidenceRun } from '../domain/contracts.ts';
import { InputError, parseRun } from '../domain/schema.ts';
export interface Adapter { format: string; parse(input: unknown, context: { runId: string; environment: string }): EvidenceRun }
type Row = Record<string, unknown>;
function row(input: unknown): Row {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new InputError();
  return input as Row;
}
function array(input: unknown, optional = false): unknown[] {
  if (input === undefined && optional) return [];
  if (!Array.isArray(input) || input.length > 100_000) throw new InputError();
  return input;
}
function text(input: unknown, fallback?: string): string {
  if (input === undefined && fallback !== undefined) return fallback;
  if (typeof input !== 'string') throw new InputError();
  return input;
}
function number(input: unknown, fallback = 0): number {
  if (input === undefined) return fallback;
  if (typeof input !== 'number' || !Number.isFinite(input) || input < 0) throw new InputError();
  return input;
}
const generic: Adapter = { format: 'generic', parse: input => parseRun(input) };
export const playwright: Adapter = {
  format: 'playwright',
  parse(input, context) {
    const root = row(input), attempts: unknown[] = [];
    const walk = (suites: unknown[], path: string[], depth: number): void => {
      if (depth > 40) throw new InputError();
      for (const s of suites) {
        const suite = row(s), ancestors = [...path, text(suite.title)];
        for (const item of array(suite.specs, true)) {
          const spec = row(item), file = text(spec.file, 'unknown').replaceAll('\\', '/'), title = text(spec.title);
          for (const t of array(spec.tests)) {
            const test = row(t);
            for (const resultItem of array(test.results)) {
              const result = row(resultItem), errors = array(result.errors, true);
              if (!errors.length && result.error !== undefined) errors.push(result.error);
              const parsedErrors = errors.map(item => row(item));
              attempts.push({ sourceTestId: text(spec.id, `${file}:${number(spec.line)}:${number(spec.column)}:${ancestors.join('/')}:${title}`),
                project: text(test.projectName, 'default'), file, title: [...ancestors, title].join(' > '),
                tags: array(spec.tags, true).map(t => text(t)), attempt: number(result.retry), status: result.status,
                expectedStatus: text(test.expectedStatus, 'passed'), durationMs: number(result.duration),
                ...(errors.length ? { error: { message: parsedErrors.map(e => text(e.message, text(e.stack, ''))).join('\n'),
                  stack: parsedErrors.map(e => text(e.stack, '')).join('\n') } } : {}),
                logs: [...array(result.stdout, true), ...array(result.stderr, true)].flatMap(item => {
                  const entry = row(item); return entry.text === undefined ? [] : [text(entry.text)];
                }) });
            }
          }
        }
        walk(array(suite.suites, true), ancestors, depth + 1);
      }
    };
    walk(array(root.suites), [], 0);
    array(root.errors, true).forEach((item, index) => {
      const error = row(item);
      attempts.push({ sourceTestId: `runner-error-${index}`, project: 'runner', file: 'runner', title: 'Playwright runner error',
        tags: ['@runner-error'], attempt: 0, status: 'failed', expectedStatus: 'passed', durationMs: 0,
        error: { message: text(error.message, text(error.stack, 'Runner failed')), stack: text(error.stack, '') }, logs: [] });
    });
    return parseRun({ schemaVersion: '1.0', ...context, framework: 'playwright', attempts });
  }
};
export const cucumber: Adapter = {
  format: 'cucumber',
  parse(input, context) {
    const attempts: Attempt[] = [];
    const tags = (input: unknown) => array(input, true).map(t => text(row(t).name));
    for (const f of array(input)) {
      const feature = row(f), file = text(feature.uri).replaceAll('\\', '/');
      for (const e of array(feature.elements)) {
        const scenario = row(e);
        if (text(scenario.type, 'scenario') === 'background') continue;
        const steps = [...array(scenario.before, true), ...array(scenario.steps, true), ...array(scenario.after, true)];
        const results = steps.map(step => row(row(step).result));
        for (const result of results)
          if (!['passed', 'failed', 'skipped', 'undefined', 'pending', 'ambiguous'].includes(text(result.status))) throw new InputError();
        const failed = results.filter(r => ['failed', 'undefined', 'pending', 'ambiguous'].includes(text(r.status)));
        const message = failed.map(r => text(r.error_message, `Cucumber step status: ${text(r.status)}`)).join('\n');
        const title = text(scenario.name);
        attempts.push({ sourceTestId: text(scenario.id, `${file}:${number(scenario.line)}:${title}`), project: 'cucumber', file,
          title: `${text(feature.name)} > ${title}`, tags: [...tags(feature.tags), ...tags(scenario.tags)], attempt: 0,
          status: failed.length ? 'failed' : !results.length || results.some(r => r.status === 'skipped') ? 'skipped' : 'passed',
          expectedStatus: 'passed', durationMs: results.reduce((sum, r) => sum + number(r.duration), 0) / 1_000_000,
          ...(failed.length ? { error: { message, stack: message } } : {}), logs: [] });
      }
    }
    return parseRun({ schemaVersion: '1.0', ...context, framework: 'cucumber', attempts });
  }
};
export const adapters: ReadonlyMap<string, Adapter> = new Map([generic, playwright, cucumber].map(a => [a.format, a]));
