import type { Cluster, Finding } from '../domain/contracts.ts';
import { highest, unique } from '../impact/mapping.ts';
import { hash } from '../util/hash.ts';
export const normalize = (text: string): string => text.replace(/\[UUID\]/g, '<uuid>')
  .replace(/\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z\b/g, '<timestamp>')
  .replace(/:\d+:\d+(?=\)?(?:\s|$))/g, ':<line>:<column>').replace(/\s+/g, ' ').trim();
export function fingerprint(f: Omit<Finding, 'fingerprint'>, environment: string): string {
  const frame = f.stack.split('\n').find(line => /^\s*at /.test(line) && !line.includes('node_modules')) ?? '';
  const erased = /\[(?:URL|EMAIL|IP|SECRET|REDACTED|LONG_NUMBER|HOME|TRUNCATED|JWT|ACCESS_KEY|ACCESS_TOKEN|PRIVATE_KEY)\]/.test(f.message + frame);
  return `v1:${hash({ environment, project: f.project, scope: f.impact.components.length ? f.impact.components : [f.file],
    category: f.classification.category, message: normalize(f.message), frame: normalize(frame),
    ambiguityScope: erased || f.message === 'No error message was captured.' ? f.testKey : '' })}`;
}
export function cluster(findings: Finding[]): Cluster[] {
  const groups = new Map<string, Finding[]>();
  for (const f of findings) { const group = groups.get(f.fingerprint) ?? []; group.push(f); groups.set(f.fingerprint, group); }
  return [...groups].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([fp, members]) => ({
    id: `cluster-${fp.slice(3, 27)}`, fingerprintVersion: 'v1', fingerprint: fp,
    findingIds: members.map(m => m.id).sort(), testKeys: unique(members.map(m => m.testKey)),
    category: members[0]!.classification.category, severity: highest(members.map(m => m.impact.severity)),
    owners: unique(members.flatMap(m => m.impact.owners)), hypothesisStatus: 'unvalidated'
  }));
}
