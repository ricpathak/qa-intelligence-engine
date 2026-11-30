import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { byteHash } from '../src/util/hash.ts';
import { analyze } from '../src/pipeline/analyze.ts';
import { writeBundle } from '../src/reporting/bundle.ts';
import { verifyAudit, type AuditEvent } from '../src/audit/chain.ts';
import { readJson } from '../src/cli.ts';
import { config, demo } from './helpers.ts';
test('bundle checksums and audit chain verify and existing output is preserved', async () => {
  const root = await mkdtemp(join(tmpdir(), 'qie-test-'));
  try {
    const out = join(root, 'report'); await writeBundle(analyze(demo(), config()), out);
    assert.deepEqual((await readdir(out)).sort(), ['audit.jsonl', 'index.html', 'manifest.json', 'report.json']);
    const manifest = JSON.parse(await readFile(join(out, 'manifest.json'), 'utf8')) as { sha256: Record<string, string> };
    for (const [file, digest] of Object.entries(manifest.sha256)) assert.equal(byteHash(await readFile(join(out, file), 'utf8')), digest);
    const audit = (await readFile(join(out, 'audit.jsonl'), 'utf8')).trim().split('\n').map(line => JSON.parse(line) as AuditEvent);
    assert.ok(verifyAudit(audit)); audit[2]!.data.findings = 999; assert.equal(verifyAudit(audit), false);
    await assert.rejects(writeBundle(analyze(demo(), config()), out)); assert.equal((await readdir(root)).length, 1);
  } finally { await rm(root, { recursive: true, force: true }); }
});
test('input reader rejects oversized content', async () => { await assert.rejects(readJson('examples/generic-run.json', 10)); });
test('CLI diagnostics do not echo untrusted arguments and expose distinct exit status', () => {
  const r = spawnSync(process.execPath, ['src/cli.ts', '--private=DO_NOT_ECHO'], { encoding: 'utf8' });
  assert.equal(r.status, 2); assert.equal(r.stderr.includes('DO_NOT_ECHO'), false);
});
