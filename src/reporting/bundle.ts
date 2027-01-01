import { mkdir, mkdtemp, lstat, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import type { Report } from '../domain/contracts.ts';
import { createAudit } from '../audit/chain.ts';
import { byteHash } from '../util/hash.ts';
import { renderHtml } from './html.ts';
async function exists(path: string): Promise<boolean> {
  return lstat(path).then(() => true, (error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return false; throw error; });
}
export async function writeBundle(report: Report, destination: string): Promise<void> {
  const target = resolve(destination), parent = dirname(target);
  if (await exists(target)) throw new Error('Output directory already exists');
  await mkdir(parent, { recursive: true, mode: 0o700 });
  const staging = await mkdtemp(join(parent, '.qie-staging-'));
  try {
    const json = JSON.stringify(report, null, 2) + '\n', html = renderHtml(report);
    const audit = createAudit(report.analysisId, report.generatedAt, [
      { type: 'analysis.started', data: { configDigest: report.configDigest, engineVersion: report.engineVersion } },
      { type: 'privacy.applied', data: { redactions: report.privacy.redactions, truncations: report.privacy.truncations } },
      { type: 'classification.completed', data: { findings: report.findings.length, unknown: report.summary.unknownFindings } },
      { type: 'clustering.completed', data: { clusters: report.clusters.length } },
      ...(report.intelligence ? [{ type: 'investigation.completed', data: { investigations: report.intelligence.investigations.length,
        validAi: report.intelligence.investigations.filter(i=>i.source==='ai').length, requiredReview: report.intelligence.investigations.filter(i=>i.reviewRequired).length } }] : []),
      { type: 'analysis.completed', data: { reportDigest: byteHash(json), htmlDigest: byteHash(html) } }
    ]);
    const auditText = audit.map(e => JSON.stringify(e)).join('\n') + '\n';
    const manifest = JSON.stringify({ schemaVersion: '1.0', analysisId: report.analysisId,
      sha256: { 'report.json': byteHash(json), 'index.html': byteHash(html), 'audit.jsonl': byteHash(auditText) } }, null, 2) + '\n';
    for (const [name, content] of Object.entries({ 'report.json': json, 'index.html': html, 'audit.jsonl': auditText, 'manifest.json': manifest }))
      await writeFile(join(staging, name), content, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
    if (await exists(target)) throw new Error('Output directory was created concurrently');
    await rename(staging, target);
  } catch (error) {
    if (dirname(staging) === parent && staging.startsWith(join(parent, '.qie-staging-'))) await rm(staging, { recursive: true, force: true });
    throw error;
  }
}
