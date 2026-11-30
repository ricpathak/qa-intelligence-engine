-- Phase 2 DESIGN ONLY. No runtime applies or uses this schema in 0.1.0.
-- Migration/repository acceptance must be completed before enabling persistence.
PRAGMA foreign_keys = ON;
BEGIN;
CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL);
CREATE TABLE runs (
  run_key TEXT PRIMARY KEY,
  application_key TEXT NOT NULL,
  source_run_id TEXT NOT NULL,
  evidence_digest TEXT NOT NULL,
  environment TEXT NOT NULL,
  framework TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(application_key, source_run_id)
);
CREATE TABLE analyses (
  analysis_id TEXT PRIMARY KEY,
  run_key TEXT NOT NULL REFERENCES runs(run_key),
  config_digest TEXT NOT NULL,
  engine_version TEXT NOT NULL,
  privacy_version TEXT NOT NULL,
  report_json TEXT NOT NULL CHECK(json_valid(report_json)),
  created_at TEXT NOT NULL,
  UNIQUE(run_key, config_digest, engine_version, privacy_version)
);
CREATE TABLE findings (
  analysis_id TEXT NOT NULL REFERENCES analyses(analysis_id),
  finding_id TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  evidence_json TEXT NOT NULL CHECK(json_valid(evidence_json)),
  critical INTEGER NOT NULL CHECK(critical IN (0,1)),
  PRIMARY KEY(analysis_id, finding_id)
);
CREATE INDEX finding_fingerprint ON findings(fingerprint);
CREATE TABLE cluster_memberships (
  analysis_id TEXT NOT NULL,
  cluster_id TEXT NOT NULL,
  finding_id TEXT NOT NULL,
  PRIMARY KEY(analysis_id, cluster_id, finding_id),
  FOREIGN KEY(analysis_id, finding_id) REFERENCES findings(analysis_id, finding_id)
);
CREATE TABLE hypotheses (
  analysis_id TEXT NOT NULL,
  finding_id TEXT NOT NULL,
  hypothesis_id TEXT NOT NULL,
  content_json TEXT NOT NULL CHECK(json_valid(content_json)),
  PRIMARY KEY(analysis_id, finding_id, hypothesis_id),
  FOREIGN KEY(analysis_id, finding_id) REFERENCES findings(analysis_id, finding_id)
);
CREATE TABLE reviews (
  analysis_id TEXT NOT NULL,
  finding_id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision > 0),
  actor_id TEXT NOT NULL,
  decision TEXT NOT NULL CHECK(decision IN ('confirm','reject','needs-more-evidence')),
  rationale TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY(analysis_id, finding_id, revision),
  FOREIGN KEY(analysis_id, finding_id) REFERENCES findings(analysis_id, finding_id)
);
CREATE TABLE knowledge_records (
  knowledge_id TEXT PRIMARY KEY,
  analysis_id TEXT NOT NULL,
  finding_id TEXT NOT NULL,
  review_revision INTEGER NOT NULL,
  application_key TEXT NOT NULL,
  scope_json TEXT NOT NULL CHECK(json_valid(scope_json)),
  expires_at TEXT,
  invalidated_at TEXT,
  content_json TEXT NOT NULL CHECK(json_valid(content_json)),
  FOREIGN KEY(analysis_id, finding_id, review_revision) REFERENCES reviews(analysis_id, finding_id, revision)
);
-- Application service must additionally verify review decision/authorization/scope
-- before publishing knowledge. A foreign key alone does not enforce approval.
INSERT INTO schema_migrations VALUES(1, strftime('%Y-%m-%dT%H:%M:%fZ','now'));
COMMIT;
