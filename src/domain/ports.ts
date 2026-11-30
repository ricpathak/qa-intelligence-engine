import type { Category, Report, SanitizedRun } from './contracts.ts';
/** Future contracts only: no provider, persistence or action implementation is enabled. */
export interface Hypothesis {
  id: string; category: Category; statement: string; evidenceIds: string[];
  counterEvidenceIds: string[]; suggestedChecks: string[];
  status: 'proposed' | 'supported' | 'contradicted' | 'insufficient-evidence';
}
export interface InvestigationProvider {
  readonly id: string;
  investigate(request: { schemaVersion: '1.0'; evidence: SanitizedRun; findingIds: string[];
    deadlineMs: number; maxOutputTokens: number }, signal: AbortSignal): Promise<{
      hypotheses: Hypothesis[]; model: string; promptVersion: string;
    }>;
}
export interface ReviewDecision {
  analysisId: string; findingId: string; expectedRevision: number; actorId: string; timestamp: string;
  decision: 'confirm' | 'reject' | 'needs-more-evidence'; rationale: string;
}
export interface KnowledgeStore {
  saveAnalysis(report: Report): Promise<void>;
  findValidatedByFingerprint(fingerprint: string, limit: number): Promise<Hypothesis[]>;
  appendReview(decision: ReviewDecision): Promise<void>;
}
