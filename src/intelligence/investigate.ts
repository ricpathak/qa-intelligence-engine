import type { Config, Finding, Report } from '../domain/contracts.ts';
import { decode, type Schema } from '../domain/schema.ts';
import { Sanitizer } from '../security/sanitize.ts';
import type { CandidateProvider, EnhancedReport, HistoricalCase, Hypothesis, Investigation, InvestigationRequest } from './contracts.ts';
import { categories, type HistoryStore } from './history.ts';
import { relatedClusters } from './similarity.ts';

const string = (maxLength: number): Schema => ({ type: 'string', minLength: 1, maxLength });
const hypothesisSchema: Schema = { type: 'object', additionalProperties: false,
  required: ['category','statement','citations','checks'], properties: {
    category: { type: 'string', enum: categories }, statement: string(1500),
    citations: { type: 'array', items: string(100), maxItems: 5 },
    checks: { type: 'array', items: string(500), maxItems: 5 }
  } };
export function evaluateOutput(raw: unknown, history: HistoricalCase[]): { hypothesis?: Hypothesis; reasons: string[] } {
  let h: Hypothesis;
  try { h = decode(raw, hypothesisSchema) as Hypothesis; } catch { return { reasons: ['schema-invalid'] }; }
  const allowed = new Set(['current', ...history.map(c => c.id)]);
  const reasons = [
    ...(!h.statement.trim() || !h.checks.length || h.checks.some(c => !c.trim()) ? ['missing-verification'] : []),
    ...(!h.citations.includes('current') ? ['missing-current-evidence'] : []),
    ...(h.citations.some(c => !allowed.has(c)) || new Set(h.citations).size !== h.citations.length ? ['invalid-citations'] : [])
  ];
  return reasons.length ? { reasons } : { hypothesis: h, reasons };
}
function baseline(f: Finding): Hypothesis {
  return { category: f.classification.category, statement: f.classification.explanation,
    citations: ['current'], checks: ['Investigate the current sanitized failure evidence and verify the suspected category against the originating system.'] };
}
/** Heuristic support score, not P(correct). No self-reported model confidence is accepted. */
export function confidence(f: Finding, h: Hypothesis, history: HistoricalCase[], invalid: boolean): Investigation['confidence'] {
  const factors = {
    currentEvidence: f.message === 'No error message was captured.' ? 0 : 0.2,
    ruleAgreement: h.category === f.classification.category && h.category !== 'unknown' ? f.classification.strength * 0.4 : 0,
    retrievedSupport: Math.max(0, ...history.filter(c => c.category === h.category && h.category !== 'unknown' && h.citations.includes(c.id)).map(c => c.similarity * 0.25)),
    verificationPlan: h.checks.length ? 0.1 : 0
  };
  let value = Object.values(factors).reduce((a,b) => a+b,0);
  if (f.classification.conflicting || h.category === 'unknown' || invalid) value = Math.min(value, 0.39);
  if (h.category !== f.classification.category) value = Math.min(value, 0.49);
  const score = Number(Math.min(0.95, value).toFixed(3));
  return { score, band: score >= 0.75 ? 'high' : score >= 0.5 ? 'medium' : 'low', factors };
}
export async function enrich(report: Report, config: Config, store: HistoryStore, provider?: CandidateProvider): Promise<EnhancedReport> {
  const sanitizer = new Sanitizer(config.privacy);
  const investigations: Investigation[] = [];
  // Cap outbound requests per run; baseline and review still cover every finding.
  let calls = 0;
  for (const f of report.findings) {
    const history = store.retrieve(f, report.run.environment, report.analysisId).map(c => ({ ...c, rootCause: sanitizer.text(c.rootCause) }));
    const request: InvestigationRequest = { findingId: f.id, evidence: {
      id: 'current', message: f.message.slice(0, 4000), stack: f.stack.slice(0, 4000),
      logs: f.logs.slice(0, 5).map(l => l.slice(0, 1000)),
      symptom: f.classification.category, ruleExplanation: f.classification.explanation.slice(0, 1000)
    }, history };
    let hypothesis = baseline(f);
    let source: Investigation['source'] = 'baseline';
    let evaluation: Investigation['evaluation'] = { status: 'not-requested', reasons: [] };
    if (provider) {
      source = 'fallback';
      if (calls >= 20) evaluation = { status: 'unavailable', reasons: ['run-request-budget'] };
      else {
        calls++;
        try {
          const result = evaluateOutput(await provider.investigate(request), history);
          if (result.hypothesis) {
            hypothesis = { ...result.hypothesis, statement: sanitizer.text(result.hypothesis.statement),
              checks: result.hypothesis.checks.map(c => sanitizer.text(c)) };
            source = 'ai'; evaluation = { status: 'valid', reasons: [] };
          } else evaluation = { status: 'invalid', reasons: result.reasons };
        } catch { evaluation = { status: 'unavailable', reasons: ['provider-error'] }; }
      }
    }
    const score = confidence(f, hypothesis, history, source === 'fallback');
    investigations.push({ findingId: f.id, source, provider: sanitizer.text(provider?.id ?? 'deterministic'),
      model: sanitizer.text(provider?.model ?? 'rules-v1'), promptVersion: 'qie-rca-v1', hypothesis, history, evaluation,
      confidence: score, reviewRequired: f.review.required || source !== 'baseline' || score.band === 'low' });
  }
  return { ...report, intelligence: { schemaVersion: '1.0', investigations, relatedClusters: relatedClusters(report),
    policy: { scope: 'environment-project-component', historyTopK: 3, threshold: 0.65 } },
    warnings: [...report.warnings, 'Investigation confidence is heuristic evidence support, not calibrated probability. Valid AI output means schema/citation integrity, not factual proof.',
      'Related clusters are suggestions, not merged causes. Historical cases are reviewed precedents, not current causal proof.',
      'AI hypotheses and low-confidence findings require explicit review. No automated remediation or release decision is performed.'] };
}
