export type TestStatus = 'passed' | 'failed' | 'timedOut' | 'skipped' | 'interrupted';
export type Category = 'authentication' | 'locator' | 'assertion' | 'network' | 'timeout' | 'test-data' | 'environment' | 'unknown';
export type Severity = 'critical' | 'high' | 'medium' | 'low';
export interface Attempt {
  sourceTestId: string; project: string; file: string; title: string; tags: string[];
  attempt: number; status: TestStatus; expectedStatus: 'passed' | 'failed' | 'skipped'; durationMs: number;
  error?: { message: string; stack: string }; logs: string[];
}
export interface EvidenceRun {
  schemaVersion: '1.0'; runId: string; framework: string; environment: string; attempts: Attempt[];
}
export interface Condition { field: 'message' | 'stack' | 'logs' | 'title' | 'tags'; contains: string }
export interface Rule {
  id: string; priority: number; category: Exclude<Category, 'unknown'>; strength: number;
  explanation: string; all: Condition[]; any: Condition[];
}
export interface Mapping { tag: string; component: string; owner: string; journey: string; severity: Severity; rationale: string }
export interface Config {
  schemaVersion: '1.0'; privacy: { literals: string[]; maxTextLength: number }; rules: Rule[]; ownership: Mapping[];
}
export interface Classification {
  category: Category; strength: number; matchedRuleIds: string[]; conflicting: boolean;
  explanation: string; status: 'suspected';
}
export interface Impact {
  severity: Severity; owners: string[]; components: string[]; journeys: string[]; basis: string[];
  mappingStatus: 'mapped' | 'unmapped' | 'ambiguous'; assessment: 'potential-exposure';
}
export interface Finding {
  id: string; testKey: string; sourceTestId: string; project: string; file: string; title: string; tags: string[];
  attempt: number; observedStatus: TestStatus; message: string; stack: string; logs: string[];
  recoveredOnRetry: boolean; classification: Classification; impact: Impact; fingerprint: string;
  review: { state: 'pending'; required: boolean; reasons: string[] };
}
export interface Cluster {
  id: string; fingerprintVersion: 'v1'; fingerprint: string; findingIds: string[]; testKeys: string[];
  category: Category; severity: Severity; owners: string[]; hypothesisStatus: 'unvalidated';
}
export interface Report {
  schemaVersion: '1.0'; engineVersion: '0.1.0'; analysisId: string; generatedAt: string;
  run: Omit<EvidenceRun, 'attempts'>; configDigest: string;
  summary: { logicalTests: number; attempts: number; failureAttempts: number; testsWithFailures: number;
    recoveredTests: number; finalUnexpectedTests: number; expectedFailureAttempts: number;
    skippedTests: number; clusters: number; unknownFindings: number; criticalFindings: number; reviewRequiredFindings: number };
  findings: Finding[]; clusters: Cluster[];
  privacy: { policyVersion: 'v1'; redactions: number; truncations: number; binaryAttachments: 'excluded' };
  warnings: string[];
  intelligence?: import('../intelligence/contracts.ts').Intelligence;
}
declare const sanitized: unique symbol;
export type SanitizedRun = EvidenceRun & { readonly [sanitized]: true };
