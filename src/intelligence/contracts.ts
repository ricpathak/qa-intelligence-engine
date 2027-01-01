import type { Category, Finding, Report } from '../domain/contracts.ts';

export interface HistoricalCase {
  id: string; category: Category; rootCause: string; similarity: number; match: 'exact' | 'lexical';
}
export interface InvestigationRequest {
  findingId: string;
  evidence: { id: 'current'; message: string; stack: string; logs: string[]; symptom: Category; ruleExplanation: string };
  history: HistoricalCase[];
}
export interface Hypothesis {
  category: Category; statement: string; citations: string[]; checks: string[];
}
export interface CandidateProvider {
  readonly id: string;
  readonly model: string;
  investigate(request: InvestigationRequest): Promise<unknown>;
}
export interface Investigation {
  findingId: string;
  source: 'baseline' | 'ai' | 'fallback';
  provider: string; model: string; promptVersion: 'qie-rca-v1';
  hypothesis: Hypothesis;
  history: HistoricalCase[];
  evaluation: { status: 'valid' | 'invalid' | 'unavailable' | 'not-requested'; reasons: string[] };
  confidence: { score: number; band: 'low' | 'medium' | 'high'; factors: Record<string, number> };
  reviewRequired: boolean;
}
export interface Intelligence {
  schemaVersion: '1.0'; investigations: Investigation[];
  relatedClusters: { left: string; right: string; similarity: number }[];
  policy: { scope: 'environment-project-component'; historyTopK: number; threshold: number };
}
export type EnhancedReport = Report & { intelligence: Intelligence };
export interface ReviewTarget {
  reportDigest: string; analysisId: string; finding: Finding; investigation: Investigation;
  environment: string;
}
