import type { Finding, Report } from '../domain/contracts.ts';
import { normalize } from '../clustering/fingerprint.ts';
import { hash } from '../util/hash.ts';

/** Scope is deliberately conservative: never retrieve across environments/components/projects. */
export function scope(f: Finding, environment: string): string {
  return hash({ environment, project: f.project, components: f.impact.components.length ? [...f.impact.components].sort() : [f.file] });
}
export function signature(f: Finding): string[] {
  const frame = f.stack.split('\n').find(line => /^\s*at /.test(line) && !line.includes('node_modules')) ?? '';
  return [...new Set((normalize(f.message + ' ' + frame).toLowerCase().match(/[a-z0-9_]+|[\u3040-\u9fff]+/g) ?? []).filter(t => t.length > 1))].sort().slice(0, 120);
}
export function similarity(a: readonly string[], b: readonly string[]): number {
  const left = new Set(a), right = new Set(b);
  const union = new Set([...left, ...right]).size;
  return union ? [...left].filter(t => right.has(t)).length / union : 0;
}
export function lexicalEligible(f: Finding): boolean {
  return f.classification.category !== 'unknown' && !f.classification.conflicting &&
    !/\[(?:URL|EMAIL|IP|SECRET|REDACTED|LONG_NUMBER|HOME|TRUNCATED|JWT|ACCESS_KEY|ACCESS_TOKEN|PRIVATE_KEY|SENSITIVE_HEADER)\]/.test(f.message + f.stack);
}
/** Similar signatures are suggestions only, never merged or promoted to validated causes. */
export function relatedClusters(report: Report, threshold = 0.65) {
  const findings = new Map(report.findings.map(f => [f.id, f]));
  const candidates = report.clusters.slice(0, 500).map(c => ({ c, f: findings.get(c.findingIds[0]!)! }));
  const pairs: { left: string; right: string; similarity: number }[] = [];
  for (let i = 0; i < candidates.length; i++) for (let j = i + 1; j < candidates.length; j++) {
    const a = candidates[i]!, b = candidates[j]!;
    if (!lexicalEligible(a.f) || !lexicalEligible(b.f) || a.f.classification.category !== b.f.classification.category ||
      scope(a.f, report.run.environment) !== scope(b.f, report.run.environment)) continue;
    const score = similarity(signature(a.f), signature(b.f));
    if (score >= threshold) pairs.push({ left: a.c.id, right: b.c.id, similarity: Number(score.toFixed(3)) });
  }
  return pairs.sort((a, b) => b.similarity - a.similarity || a.left.localeCompare(b.left) || a.right.localeCompare(b.right)).slice(0, 100);
}
