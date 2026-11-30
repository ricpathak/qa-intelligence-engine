import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../src/pipeline/analyze.ts';
import { parseConfig, parseRun } from '../src/domain/schema.ts';
import { normalize } from '../src/clustering/fingerprint.ts';
import { config, demo, runWith } from './helpers.ts';
const now = new Date('2026-11-30T00:00:00.000Z');
test('demo reconciles attempts, recovery, clusters and critical review', () => {
  const r = analyze(demo(), config(), now);
  assert.deepEqual(r.summary, { logicalTests: 7, attempts: 8, failureAttempts: 5, testsWithFailures: 5, recoveredTests: 1,
    finalUnexpectedTests: 4, expectedFailureAttempts: 1, skippedTests: 0, clusters: 4, unknownFindings: 1, criticalFindings: 3, reviewRequiredFindings: 4 });
  assert.ok(r.findings.filter(f => f.impact.severity === 'critical').every(f => f.review.required && f.review.state === 'pending'));
  assert.equal(r.clusters.find(c => c.findingIds.length === 2)?.category, 'network');
  assert.ok(r.findings.find(f => f.classification.category === 'locator')?.recoveredOnRetry);
  for (const s of ['SYNTHETIC_PRIVATE_TOKEN', 'alice@example.test', 'DEMO-CUSTOMER', 'DEMO-POLICY-123', 'internal.example.test']) assert.equal(JSON.stringify(r).includes(s), false);
});
test('attempt and rule ordering do not affect identity or findings', () => {
  const input = demo(), c = config(), first = analyze(input, c, now);
  const second = analyze({ ...input, attempts: [...input.attempts].reverse() }, { ...c, rules: [...c.rules].reverse() }, now);
  assert.equal(first.analysisId, second.analysisId); assert.deepEqual(first.findings, second.findings);
});
test('duplicate attempts are rejected', () => {
  const input = runWith('HTTP 503'); input.attempts.push(input.attempts[0]!); assert.throws(() => analyze(input, config()));
});
test('conflicting rules retain all matches and require review', () => {
  const f = analyze(runWith('HTTP 401 and HTTP 503', { tags: ['@login'] }), config()).findings[0]!;
  assert.equal(f.classification.category, 'authentication'); assert.equal(f.classification.conflicting, true);
  assert.ok(f.classification.strength <= 0.49); assert.ok(f.review.reasons.includes('conflicting-rules'));
});
test('status codes and assertion values remain distinct', () => {
  assert.notEqual(normalize('HTTP 401'), normalize('HTTP 403'));
  assert.notEqual(normalize('Expected 400 Received 500'), normalize('Expected 400 Received 0'));
});
test('masking source identifiers cannot collapse logical tests', () => {
  const input = runWith('Unknown'); input.attempts = ['alice@example.test', 'bob@example.test'].map(sourceTestId => ({ ...input.attempts[0]!, sourceTestId }));
  assert.equal(analyze(input, config()).summary.logicalTests, 2);
});
test('expected failures are separate and unexpected passes remain findings', () => {
  assert.equal(analyze(runWith('Expected', { expectedStatus: 'failed' }), config()).summary.expectedFailureAttempts, 1);
  const r = analyze(runWith('', { status: 'passed', expectedStatus: 'failed' }), config());
  assert.equal(r.findings.length, 1); assert.match(r.findings[0]!.message, /expected to fail/);
});
test('missing evidence and redacted endpoint differences do not overmerge', () => {
  for (const message of ['', 'HTTP 503 from https://one.internal.test']) {
    const input = runWith(message, { tags: ['@claims'] }); input.attempts.push({ ...input.attempts[0]!, sourceTestId: 'case-2' });
    assert.equal(analyze(input, config()).clusters.length, 2);
  }
});
test('multiple owners stay ambiguous with highest severity', () => {
  const f = analyze(runWith('HTTP 503', { tags: ['@claims', '@servicing'] }), config()).findings[0]!;
  assert.equal(f.impact.mappingStatus, 'ambiguous'); assert.equal(f.impact.severity, 'critical'); assert.equal(f.impact.owners.length, 2);
});
test('canonical validation rejects wrong fields, types and configuration collisions', () => {
  assert.throws(() => parseRun({ ...demo(), extra: 'unapproved' }));
  assert.throws(() => runWith('x', { attempt: -1 })); assert.throws(() => runWith('x', { status: 'success' }));
  assert.throws(() => runWith('x', { durationMs: '12' }));
  const c = config(); c.rules.push(c.rules[0]!); assert.throws(() => parseConfig(c));
  assert.throws(() => parseConfig({ ...config(), rules: [{ ...config().rules[0], all: [], any: [] }] }));
});
