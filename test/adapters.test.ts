import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playwright, cucumber } from '../src/adapters/index.ts';
import { analyze } from '../src/pipeline/analyze.ts';
import { config, fixture } from './helpers.ts';
const context = { runId: 'fixture', environment: 'qa' };
test('Playwright retains retries and excludes attachment paths', () => {
  const run = playwright.parse(fixture('examples/playwright-report.json'), context);
  assert.equal(run.attempts.length, 2); assert.equal(analyze(run, config()).summary.recoveredTests, 1);
  assert.equal(JSON.stringify(run).includes('private/trace.zip'), false);
});
test('Playwright global errors and singular errors are not dropped', () => {
  const run = playwright.parse({ suites: [{ title: 'test', specs: [{ title: 'fails', tests: [{ results: [{ status: 'failed', error: { message: 'HTTP 503' } }] }] }] }], errors: [{ message: "Executable doesn't exist" }] }, context);
  assert.equal(analyze(run, config()).findings.length, 2);
});
test('Cucumber hooks, undefined steps and duration conversion are captured', () => {
  const run = cucumber.parse([{ uri: 'a.feature', name: 'a', elements: [
    { name: 'hook', before: [{ result: { status: 'failed', error_message: 'HTTP 503', duration: 2000000 } }], steps: [{ result: { status: 'skipped' } }] },
    { name: 'undefined', steps: [{ result: { status: 'undefined' } }] }
  ] }], context);
  assert.equal(run.attempts[0]?.durationMs, 2); assert.equal(analyze(run, config()).findings.length, 2);
});
test('unsupported and incomplete formats fail closed', () => {
  assert.throws(() => playwright.parse({ arbitrary: 'data' }, context)); assert.throws(() => cucumber.parse({ messages: [] }, context));
  assert.throws(() => cucumber.parse([{ uri: 'a', name: 'a', elements: [{ name: 'incomplete', steps: [{}] }] }], context));
});
