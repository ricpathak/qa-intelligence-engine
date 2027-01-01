import { readFile, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { Config, Finding } from '../domain/contracts.ts';
import type { EnhancedReport, Investigation, ReviewTarget } from './contracts.ts';
import { InputError } from '../domain/schema.ts';
import { byteHash } from '../util/hash.ts';
import { Sanitizer } from '../security/sanitize.ts';
import { categories, type HistoryStore, type Review } from './history.ts';

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown): v is string => typeof v === 'string';
const strs = (v: unknown): v is string[] => Array.isArray(v) && v.every(str);
export async function loadReviewBundle(path: string): Promise<{ report: EnhancedReport; digest: string }> {
  const manifestPath=join(dirname(path),'manifest.json');
  if ((await stat(path)).size>100*1024*1024 || (await stat(manifestPath)).size>16384) throw new InputError();
  const manifest = JSON.parse(await readFile(manifestPath,'utf8')) as unknown;
  const raw = await readFile(path,'utf8'), digest = byteHash(raw);
  if (Buffer.byteLength(raw) > 100*1024*1024 || !isObject(manifest) || !isObject(manifest.sha256) || manifest.sha256['report.json'] !== digest) throw new InputError();
  const r = JSON.parse(raw) as unknown;
  if (!isObject(r) || r.schemaVersion !== '1.0' || !str(r.configDigest) || !str(r.analysisId) || manifest.analysisId !== r.analysisId ||
    !isObject(r.run) || !str(r.run.environment) || !Array.isArray(r.findings) || !isObject(r.intelligence) ||
    r.intelligence.schemaVersion !== '1.0' || !Array.isArray(r.intelligence.investigations)) throw new InputError();
  for (const f of r.findings as unknown[]) {
    if (!isObject(f) || !str(f.id) || !str(f.fingerprint) || !str(f.project) || !str(f.file) || !str(f.message) || !str(f.stack) ||
      !isObject(f.classification) || typeof f.classification.conflicting !== 'boolean' || !categories.includes(f.classification.category as never) ||
      !isObject(f.impact) || !strs(f.impact.components) || !['critical','high','medium','low'].includes(f.impact.severity as string) ||
      !isObject(f.review) || typeof f.review.required !== 'boolean') throw new InputError();
  }
  const findings = r.findings as Finding[];
  const investigations = r.intelligence.investigations as unknown[];
  if (new Set(findings.map(f=>f.id)).size!==findings.length || investigations.length!==findings.length) throw new InputError();
  for (const i of investigations) {
    if (!isObject(i) || !str(i.findingId) || typeof i.reviewRequired !== 'boolean' || !['baseline','ai','fallback'].includes(i.source as string) ||
      !isObject(i.confidence) || !['low','medium','high'].includes(i.confidence.band as string) ||
      !isObject(i.hypothesis) || !categories.includes(i.hypothesis.category as never)) throw new InputError();
  }
  const ids=new Set((investigations as Investigation[]).map(i=>i.findingId));
  if (ids.size!==findings.length || findings.some(f=>!ids.has(f.id))) throw new InputError();
  return { report:r as unknown as EnhancedReport,digest };
}
export function reviewTarget(report: EnhancedReport, digest: string, findingId: string): ReviewTarget {
  const finding=report.findings.find(f=>f.id===findingId), investigation=report.intelligence.investigations.find(i=>i.findingId===findingId);
  if (!finding || !investigation) throw new InputError();
  return {reportDigest:digest,analysisId:report.analysisId,finding,investigation,environment:report.run.environment};
}
export function parseReview(input: unknown, config: Config): Review {
  if (!isObject(input) || Object.keys(input).some(k=>!['decision','reviewer','rationale','category','rootCause','revision'].includes(k)) ||
    !['confirm','reject','needs-more-evidence'].includes(input.decision as string) || !str(input.reviewer) || input.reviewer.length>200 ||
    !str(input.rationale) || input.rationale.length>2000 || !str(input.rootCause) || input.rootCause.length>2000 ||
    !categories.includes(input.category as never) || typeof input.revision!=='number' || !Number.isSafeInteger(input.revision) || input.revision<0) throw new InputError();
  const sanitized=new Sanitizer(config.privacy);
  return { decision:input.decision as Review['decision'], reviewer:sanitized.text(input.reviewer), rationale:sanitized.text(input.rationale),
    category:input.category as Review['category'], rootCause:sanitized.text(input.rootCause), revision:input.revision };
}
export function requiredFindings(report: EnhancedReport): string[] {
  return report.findings.filter(f=>{
    const i=report.intelligence.investigations.find(x=>x.findingId===f.id)!;
    return f.review.required || f.impact.severity==='critical' || i.reviewRequired || i.source!=='baseline' || i.confidence.band==='low';
  }).map(f=>f.id);
}
export function gate(report: EnhancedReport, digest: string, store: HistoryStore) {
  const required=requiredFindings(report);
  const pending=required.filter(id=>store.latest(digest,id)?.decision!=='confirm');
  return { required, pending, passed:pending.length===0 };
}
