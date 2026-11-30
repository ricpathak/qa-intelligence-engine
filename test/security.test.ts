import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Sanitizer } from '../src/security/sanitize.ts';
import { renderHtml } from '../src/reporting/html.ts';
import { analyze } from '../src/pipeline/analyze.ts';
import { config, runWith } from './helpers.ts';
test('baseline masks secrets, URLs, PII, private keys and literal metacharacters', () => {
  const s = new Sanitizer({ literals: ['CUSTOM+VALUE'], maxTextLength: 8000 });
  const result = s.text(['Bearer super-secret-token', 'password=hunter2', '"token": "private value with spaces"',
    "api_key='private with spaces'", 'Cookie: session=private', 'https://user:password@internal.test?value=private',
    'alice@example.com', 'eyJabcdef.abcdefgh.ijklmnop', 'AKIA1234567890ABCDEF', 'ghp_abcdef123456',
    'CUSTOM+VALUE', '4111 1111 1111 1111', 'C:\\Users\\alice\\project', '/home/alice/work',
    '-----BEGIN PRIVATE KEY-----\nprivate\n-----END PRIVATE KEY-----'].join('\n'));
  for (const forbidden of ['super-secret-token', 'hunter2', 'private value', 'private with', 'session=private', 'internal.test', 'alice', 'eyJabcdef', 'AKIA1234', 'ghp_abcdef', 'CUSTOM+VALUE', '4111', '\nprivate\n']) assert.equal(result.includes(forbidden), false, forbidden);
});
test('redaction precedes truncation and digit-only UUID normalization', () => {
  const s = new Sanitizer({ literals: [], maxTextLength: 256 });
  assert.equal(s.text('x'.repeat(250) + ' password=do-not-leak ' + 'y'.repeat(200)).includes('do-not'), false);
  assert.ok(s.truncations); assert.equal(s.text('11111111-1111-4111-8111-111111111111'), '[UUID]');
});
test('hostile HTML is escaped and report has no active or remote resources', () => {
  const html = renderHtml(analyze(runWith('<script>alert(1)</script><img src=x onerror=alert(2)>', { title: '<svg onload=alert(3)>', logs: ['<iframe src=evil>'] }), config()));
  for (const forbidden of ['<script', '<img', '<svg', '<iframe']) assert.equal(html.includes(forbidden), false);
  assert.ok(html.includes('&lt;script&gt;')); assert.ok(html.includes("default-src 'none'"));
});
