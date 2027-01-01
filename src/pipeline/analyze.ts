import type { Attempt, Finding, Report } from '../domain/contracts.ts';
import { parseRun, parseConfig, InputError } from '../domain/schema.ts';
import { Sanitizer } from '../security/sanitize.ts';
import { classify } from '../classification/rules.ts';
import { mapImpact } from '../impact/mapping.ts';
import { cluster, fingerprint } from '../clustering/fingerprint.ts';
import { hash } from '../util/hash.ts';
export const unexpected = (a: Attempt): boolean => a.status === 'interrupted' || a.status === 'timedOut' ||
  (a.status !== 'skipped' && a.status !== a.expectedStatus);
export function digestConfig(settings: unknown): string {
  const originalConfig = parseConfig(settings);
  return hash({ ...originalConfig,
    privacy: { ...originalConfig.privacy, literals: [...originalConfig.privacy.literals].sort() },
    rules: [...originalConfig.rules].sort((a, b) => a.id.localeCompare(b.id, 'en')),
    ownership: [...originalConfig.ownership].sort((a, b) => a.tag.localeCompare(b.tag, 'en')) });
}
export function analyze(raw: unknown, settings: unknown, now = new Date()): Report {
  const input = parseRun(raw), originalConfig = parseConfig(settings), privacy = new Sanitizer(originalConfig.privacy);
  const run = privacy.run(input), config = privacy.value(originalConfig);
  run.attempts.sort((a, b) => a.sourceTestId.localeCompare(b.sourceTestId, 'en') || a.project.localeCompare(b.project, 'en') || a.attempt - b.attempt);
  const configDigest = digestConfig(originalConfig);
  const analysisId = `analysis-${hash({ run, configDigest, engineVersion: '0.1.0' }).slice(0, 24)}`;
  const groups = new Map<string, Attempt[]>(), seen = new Set<string>();
  for (const a of run.attempts) {
    const key = hash({ sourceTestId: a.sourceTestId, project: a.project }), id = `${key}:${a.attempt}`;
    if (seen.has(id)) throw new InputError();
    seen.add(id); const group = groups.get(key) ?? []; group.push(a); groups.set(key, group);
  }
  const findings: Finding[] = [];
  let testsWithFailures = 0, recoveredTests = 0, finalUnexpectedTests = 0, skippedTests = 0;
  for (const [testKey, group] of [...groups].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) {
    group.sort((a, b) => a.attempt - b.attempt);
    const last = group.at(-1)!, failures = group.filter(unexpected);
    const recovered = failures.length > 0 && last.status === 'passed' && last.expectedStatus === 'passed';
    if (failures.length) testsWithFailures++;
    if (recovered) recoveredTests++;
    if (unexpected(last)) finalUnexpectedTests++;
    if (last.status === 'skipped') skippedTests++;
    for (const a of failures) {
      const classification = classify(a, config.rules), impact = mapImpact(a.tags, config);
      const reasons = [...(impact.severity === 'critical' ? ['critical-business-exposure'] : []),
        ...(classification.category === 'unknown' ? ['unknown-classification'] : []),
        ...(classification.conflicting ? ['conflicting-rules'] : []), ...(impact.mappingStatus !== 'mapped' ? [`ownership-${impact.mappingStatus}`] : [])];
      const f: Omit<Finding, 'fingerprint'> = {
        id: `finding-${hash({ testKey, attempt: a.attempt }).slice(0, 24)}`, testKey, sourceTestId: a.sourceTestId,
        project: a.project, file: a.file, title: a.title, tags: a.tags, attempt: a.attempt, observedStatus: a.status,
        message: a.error?.message || (a.status === 'passed' ? 'Test passed but was expected to fail.' : 'No error message was captured.'),
        stack: a.error?.stack ?? '', logs: a.logs, recoveredOnRetry: recovered, classification, impact,
        review: { state: 'pending', required: reasons.length > 0, reasons }
      };
      findings.push({ ...f, fingerprint: fingerprint(f, run.environment) });
    }
  }
  const clusters = cluster(findings);
  return { schemaVersion: '1.0', engineVersion: '0.1.0', analysisId, generatedAt: now.toISOString(), configDigest,
    run: { schemaVersion: '1.0', runId: run.runId, framework: run.framework, environment: run.environment },
    summary: { logicalTests: groups.size, attempts: run.attempts.length, failureAttempts: findings.length,
      testsWithFailures, recoveredTests, finalUnexpectedTests, skippedTests, clusters: clusters.length,
      expectedFailureAttempts: run.attempts.filter(a => a.status === 'failed' && a.expectedStatus === 'failed').length,
      unknownFindings: findings.filter(f => f.classification.category === 'unknown').length,
      criticalFindings: findings.filter(f => f.impact.severity === 'critical').length,
      reviewRequiredFindings: findings.filter(f => f.review.required).length }, findings, clusters,
    privacy: { policyVersion: 'v1', redactions: privacy.redactions, truncations: privacy.truncations, binaryAttachments: 'excluded' },
    warnings: ['Categories describe symptoms; root causes and business exposure remain unvalidated.',
      'All findings are provisional. Critical findings require human review before downstream action.',
      'Text masking is a baseline; validate organization-specific PII policies before sensitive use.',
      'Binary attachments, screenshots, traces and network payloads were excluded.',
      'Counts refer only to supplied evidence. Completed analysis does not indicate a passing test run.'] };
}
