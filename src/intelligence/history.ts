import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { Category, Finding } from '../domain/contracts.ts';
import type { HistoricalCase, ReviewTarget } from './contracts.ts';
import { hash } from '../util/hash.ts';
import { lexicalEligible, scope, signature, similarity } from './similarity.ts';
import { InputError } from '../domain/schema.ts';

export const categories = ['authentication','locator','assertion','network','timeout','test-data','environment','unknown'] as const;
export type Decision = 'confirm' | 'reject' | 'needs-more-evidence';
export interface Review {
  decision: Decision; reviewer: string; rationale: string; category: Category; rootCause: string;
  revision: number;
}
interface StoredReview {
  case_id: string; analysis_id: string; report_digest: string; finding_id: string; revision: number;
  decision: Decision; reviewer: string; rationale: string; category: Category; root_cause: string;
  scope: string; fingerprint: string; tokens: string; lexical: number; timestamp: string;
}
export class HistoryStore {
  readonly db: DatabaseSync;
  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(resolve(path)), { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(path);
    this.db.exec(`PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS reviews (
        case_id TEXT PRIMARY KEY, analysis_id TEXT NOT NULL, report_digest TEXT NOT NULL, finding_id TEXT NOT NULL,
        revision INTEGER NOT NULL, decision TEXT NOT NULL, reviewer TEXT NOT NULL, rationale TEXT NOT NULL,
        category TEXT NOT NULL, root_cause TEXT NOT NULL, scope TEXT NOT NULL, fingerprint TEXT NOT NULL,
        tokens TEXT NOT NULL, lexical INTEGER NOT NULL, timestamp TEXT NOT NULL,
        UNIQUE(report_digest,finding_id,revision)
      );
      CREATE INDEX IF NOT EXISTS review_scope ON reviews(scope,fingerprint);
      CREATE INDEX IF NOT EXISTS review_revision ON reviews(report_digest,finding_id,revision);`);
  }
  close(): void { this.db.close(); }
  latest(reportDigest: string, findingId: string): StoredReview | undefined {
    return this.db.prepare('SELECT * FROM reviews WHERE report_digest=? AND finding_id=? ORDER BY revision DESC LIMIT 1')
      .get(reportDigest, findingId) as unknown as StoredReview | undefined;
  }
  append(target: ReviewTarget, review: Review): string {
    if (!['confirm','reject','needs-more-evidence'].includes(review.decision) ||
      !categories.includes(review.category) || !review.reviewer.trim() || !review.rationale.trim() ||
      (review.decision === 'confirm' && (review.category === 'unknown' || !review.rootCause.trim())) ||
      !Number.isSafeInteger(review.revision) || review.revision < 0) throw new InputError();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const current = this.latest(target.reportDigest, target.finding.id);
      if ((current?.revision ?? 0) !== review.revision) throw new InputError();
      const revision = review.revision + 1;
      const id = hash({ reportDigest: target.reportDigest, findingId: target.finding.id, revision }).slice(0, 32);
      this.db.prepare('INSERT INTO reviews VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(id, target.analysisId, target.reportDigest,
        target.finding.id, revision, review.decision, review.reviewer, review.rationale, review.category, review.rootCause,
        scope(target.finding, target.environment), target.finding.fingerprint, JSON.stringify(signature(target.finding)),
        Number(lexicalEligible(target.finding)), new Date().toISOString());
      this.db.exec('COMMIT'); return 'history:' + id;
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  retrieve(f: Finding, environment: string, analysisId: string, limit = 3, threshold = 0.65): HistoricalCase[] {
    // Latest decision for each immutable report/finding only; rejected/reopened cases are excluded.
    const rows = this.db.prepare(`SELECT r.* FROM reviews r WHERE r.scope=? AND r.analysis_id<>?
      AND r.decision='confirm' AND NOT EXISTS (SELECT 1 FROM reviews n WHERE n.report_digest=r.report_digest
        AND n.finding_id=r.finding_id AND n.revision>r.revision)
      ORDER BY (r.fingerprint=?) DESC, r.timestamp DESC,r.case_id LIMIT 1000`)
      .all(scope(f, environment), analysisId, f.fingerprint) as unknown as StoredReview[];
    const tokens = signature(f);
    return rows.flatMap((r): HistoricalCase[] => {
      if (!categories.includes(r.category) || r.category === 'unknown' || !r.root_cause.trim()) return [];
      const exact = r.fingerprint === f.fingerprint;
      // Lexical matching is restricted to known nonconflicting symptoms and matching category;
      // exact precedes fuzzy. A human-confirmed historical cause may disagree with the current symptom.
      const score = exact ? 1 : lexicalEligible(f) && r.lexical && r.category === f.classification.category
        ? similarity(tokens, JSON.parse(r.tokens) as string[]) : 0;
      return score >= threshold ? [{ id: 'history:' + r.case_id, category: r.category, rootCause: r.root_cause,
        similarity: Number(score.toFixed(3)), match: exact ? 'exact' : 'lexical' }] : [];
    }).sort((a,b) => b.similarity-a.similarity || a.id.localeCompare(b.id)).slice(0, limit);
  }
}
