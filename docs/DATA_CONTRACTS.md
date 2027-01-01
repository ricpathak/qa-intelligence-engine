# Repository structure and data contracts

> This document preserves the original phase roadmap and contracts. For the implemented opt-in intelligence v1 pilot (including its narrower provider, history, review and benchmark contracts), see [INTELLIGENCE.md](INTELLIGENCE.md). Remaining enterprise architecture and acceptance criteria below are design targets, not completion claims.


## Repository map

| Location | Responsibility | State |
| --- | --- | --- |
| `src/domain/contracts.ts` | TypeScript evidence, findings, clusters and report contracts | Implemented |
| `src/domain/schema.ts` | Fixed runtime validation schemas and input parsers | Implemented |
| `src/domain/ports.ts` | Provider, review and repository extension ports | Contracts only |
| `src/adapters/` | Generic, Playwright JSON and legacy Cucumber JSON | Implemented |
| `src/security/` | Text masking and opaque source IDs | Baseline |
| `src/classification/` | Literal condition evaluation and conflicts | Implemented |
| `src/clustering/` | Fingerprint v1 and membership | Implemented |
| `src/impact/` | Exact tag mapping and severity | Implemented |
| `src/pipeline/` | Pure analysis and attempt/test reconciliation | Implemented |
| `src/reporting/`, `src/audit/` | Offline outputs and integrity | Implemented |
| `schemas/` | Generated input/config JSON Schema | Implemented |
| `examples/` | Synthetic inputs and sample report | Implemented |
| `evaluation/golden-seed.json` | Twelve synthetic behavior cases | Seed only |
| `test/` | Behavior, adapters, privacy, output and seed checks | Implemented |
| `design/sql/` | Proposed Phase 2 persistence schema | Design, not wired to runtime |
| `integrations/jenkins/` | Scripted pipeline template | Validate in your environment |
| `.github/workflows/` | Linux/Windows Node 24 CI | Configuration supplied |
| `docs/` | Architecture, contracts and acceptance backlog | Supplied |

Planned modules are knowledge, investigation, validation, review, drafts, feedback, API, prediction and healing. Avoid empty placeholder implementations that imply a capability exists.

## Schema ownership and versioning

TypeScript contracts live in `domain/contracts.ts`. Runtime input/config schemas live in `domain/schema.ts`; `npm run schemas` exports them. The decoder implements only the fixed subset used by the project. It is not a general JSON Schema engine and never accepts schemas from an input file. It performs no coercion, strips no unapproved canonical fields silently, rejects non-JSON prototypes and limits nesting.

The runtime additionally checks duplicate rule IDs, duplicate ownership tags and nonempty all/any conditions. Those cross-field constraints are not all represented by generated JSON Schema. Native TypeScript execution does not typecheck; CI invokes `tsc --noEmit` separately.

Version `1.0` identifies a contract independently of engine `0.1.0`. New required fields or changed semantics need a major contract version and explicit migrations. Unknown versions fail. External report and provider responses need full runtime import schemas before their features are enabled; the report currently is constructed internally from typed code.

## EvidenceRun and Attempt

| Run field | Contract |
| --- | --- |
| `schemaVersion` | Exactly `1.0` |
| `runId` | Nonempty string, max 1,000 |
| `framework`, `environment` | Nonempty strings, max 100 |
| `attempts` | Required array, max 100,000 |

| Attempt field | Requirement and default |
| --- | --- |
| `sourceTestId` | Nonempty stable source ID, max 2,000; exported as opaque hash |
| `project` | Max 1,000; defaults to `default` |
| `file` | Required string, max 4,000; use repository-relative paths |
| `title` | Nonempty string, max 4,000 |
| `tags` | Max 100 strings of max 1,000; defaults to empty |
| `attempt` | Safe integer 0–1,000; defaults to 0 |
| `status` | passed / failed / timedOut / skipped / interrupted |
| `expectedStatus` | passed / failed / skipped; defaults to passed |
| `durationMs` | Finite nonnegative number; defaults to 0 |
| `error` | Optional strict object; required message and optional/default-empty stack; each max 100,000 input characters |
| `logs` | Max 200 strings of max 100,000; defaults to empty |

The CLI limits evidence to 50 MiB and config to 1 MiB. Masking precedes configured text truncation. Generic envelopes own run/environment values; command context flags apply to framework adapters. Missing attempts are not inferred as passing cases.

```json
{
  "schemaVersion": "1.0",
  "runId": "build-100",
  "framework": "custom-bdd-pom",
  "environment": "qa",
  "attempts": [{
    "sourceTestId": "CASE-001",
    "file": "tests/example.spec.ts",
    "title": "Submit request",
    "tags": ["@servicing"],
    "status": "failed",
    "error": { "message": "HTTP 503 upstream unavailable" }
  }]
}
```

Private identifiers remain in the originating test system. Hashes are unkeyed and predictable source IDs can be guessed, so this is pseudonymous correlation rather than guaranteed anonymization. Shared historical storage must add application/repository scope before importing multiple projects.

## Config

`schemaVersion` and `rules` are required. Privacy defaults to empty literals and max text length 8,000. Literal count is bounded at 200, each 1–1,000 characters; configured text limit is 256–20,000.

Rules have unique lowercase/digit/hyphen IDs (max 80), priority integer 0–10,000, category excluding unknown, heuristic strength 0–1, explanation, and all/any condition arrays (max 20 each). Each condition selects message/stack/logs/title/tags and a nonempty literal of max 256. A rule must have at least one condition.

Ownership is a maximum 500 mappings with unique tags. Fields are tag, component, owner team alias, journey, severity (critical/high/medium/low), and rationale. Exact case-sensitive tag matching is deliberate. Multiple owner matches remain ambiguous. Protect configs containing sensitive masking literals; bundles contain only the config digest, never the original config or literal list.

## Finding, cluster and report

A finding includes its ID, logical test key, opaque source ID, project/file/title/tags, attempt/status, sanitized message/stack/logs, recovery flag, classification, impact, fingerprint and review.

| Nested contract | Meaning |
| --- | --- |
| Classification | Category, strength, all matched rule IDs, conflict, explanation, `status: suspected` |
| Impact | Highest mapped severity, all owners/components/journeys, basis, mapped/unmapped/ambiguous status, `assessment: potential-exposure` |
| Review | `state: pending`, mandatory flag, reasons |
| Cluster | Fingerprint and version, member finding IDs, unique test keys, category, severity, owners, `hypothesisStatus: unvalidated` |

Critical severity, unknown category, conflicting categories and unresolved/ambiguous ownership trigger mandatory review. A false mandatory flag does not validate a finding or authorize actions. No action or review update command exists in 0.1.0. Persist finding IDs together with analysis IDs; they can recur in different analyses.

The report includes format/engine version, stable analysis ID, generation timestamp, sanitized run metadata, config digest, summaries, findings, clusters, privacy counters and interpretation warnings. Analysis identity includes normalized sanitized evidence, sorted/canonical config digest and engine version. Timestamp is excluded. Reordering attempts or configured rules does not change it.

| Summary field | Definition |
| --- | --- |
| logicalTests / attempts | Present logical identities / all present attempts |
| failureAttempts | Unexpected attempts, equal to finding count |
| testsWithFailures | Logical tests with at least one unexpected attempt |
| recoveredTests | Tests with unexpected evidence and a final observed/expected pass |
| finalUnexpectedTests | Tests whose highest attempt is unexpected |
| expectedFailureAttempts | Observed failed attempts expected to fail |
| skippedTests | Tests whose final attempt is skipped |
| clusters | Signature groups, not confirmed incidents |
| unknownFindings / criticalFindings / reviewRequiredFindings | Finding counts, not unique customers or production incidents |

## Audit and manifest

Audit records include sequence, analysis ID, UTC timestamp, event type, ID/count/digest-only data, previous hash and current hash over canonical JSON. The first link is 64 zeroes. Successful bundles record start, privacy, classification, clustering and completion. Completion references report and HTML digests. Manifest hashes report JSON, HTML and audit bytes.

Verification checks file digests and sequence/hash links. A trusted external terminal anchor/signature is necessary against full-directory rewrite. This is not immutable auditing. Failed pre-publication analyses are not included in successful bundle audit records.

## Future contracts

`InvestigationProvider` receives a branded sanitized run, selected finding IDs, deadline, output token budget and AbortSignal; it returns hypotheses/model/prompt version. Before enablement, narrow to explicit slices and add strict provider I/O schemas, provenance and citation relevance checks. A type brand alone is not a security boundary.

Hypotheses have ID, category, statement, evidence IDs, counter-evidence IDs, suggested checks and proposed/supported/contradicted/insufficient-evidence status. Self-reported model confidence does not establish a probability or decision threshold.

`ReviewDecision` includes analysis/finding IDs, expected revision, actor ID, timestamp, confirm/reject/needs-more-evidence and rationale. A service verifies actor identity and role from host authentication; JSON actor text is not proof of identity. Add reviewed hypothesis/draft revision and policy provenance before persistent approvals. Stale revisions conflict atomically.

JiraDraft should contain source scope/IDs, revision, provisional summary, expected/observed behavior, reproduction context, journey/owner suggestions, evidence, uncertainty, approval state and content digest. Publish only the exact approved revision, with outbox/idempotency and timeout reconciliation.

EvaluationCase expands the synthetic seed with incident group, split, time scope, evidence sufficiency, validated root cause, owner/impact and cluster relationships. EvaluationResult retains dataset, engine, rule, prompt/provider versions, predictions/abstentions, latency, privacy and accuracy metrics. Holdout labels must never enter retrieval.
