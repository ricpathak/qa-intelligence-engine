# Implementation backlog and acceptance criteria

> This document preserves the original phase roadmap and contracts. For the implemented opt-in intelligence v1 pilot (including its narrower provider, history, review and benchmark contracts), see [INTELLIGENCE.md](INTELLIGENCE.md). Remaining enterprise architecture and acceptance criteria below are design targets, not completion claims.


This is the execution baseline, not a claim that all phases are built. Each story requires a demonstration, relevant checks and documented remaining limits. Estimates depend on pilot evidence, SME availability and enterprise access, so no calendar commitment is assumed.

## Phase 1 — deterministic evidence foundation

| ID | Deliverable / owner | Dependencies | Acceptance | Status |
| --- | --- | --- | --- | --- |
| 001 | Contracts and CLI / platform QA | Architecture | Wrong types/versions/extra fields fail safely; no runtime network dependency | Implemented |
| 002 | Framework adapters / automation QA | 001 | Retries, expected outcomes, global and hook errors reconcile; no binaries | Synthetic compatibility implemented |
| 003 | Privacy boundary / security + QA | 001 | Synthetic secrets absent from report/HTML/audit/diagnostics; masking before truncation | Baseline implemented |
| 004 | Rules / QA lead | 003 | Explainable precedence, all/any, unknown and conflict behavior | Implemented |
| 005 | Fingerprints / platform QA | 002–004 | UUID/line variants group; statuses/assertions and erased distinctions remain separated | Implemented |
| 006 | Retry and review accounting / QA lead | 002,004 | Every unexpected attempt retained; recovery visible; all critical findings gated | Markers implemented; persistent authorization later |
| 007 | Offline outputs / platform QA | 003–006 | Escaped offline HTML, integrity verification, safe output publication and no overwrite | Implemented |
| 008 | Pilot compatibility / QA + developers | 002–007 | Reconcile at least 50 reviewed failures using exact team framework versions; no missing rows | Next |
| 009 | Organization privacy policy / security + data owner | 003 | JP/EN names, addresses, policy/claim IDs, headers and tokens tested; zero observed approved-canary leakage | Next |
| 010 | Workload baseline / platform | 007–009 | Fixed input/host, repeated p95/RSS measurements at 10,000 bounded attempts; initial target ≤30s/≤512 MiB | Next; target unmeasured |
| 011 | Golden development corpus / QA + SMEs | 008,009 | 100+ independently reviewed failures across incidents; critical, unknown and missing-evidence labels; safe data | 12 synthetic seeds only |
| 012 | Packaging/OS validation / build owner | 007 | Lockfile, maintained Node, reproducible install, Linux/Windows checks, approved distribution and dependencies | CI supplied; target environment verification pending |

## Phase 2 — reviewed history and Copilot assistance

| ID | Deliverable / owner | Dependencies | Acceptance |
| --- | --- | --- | --- |
| 020 | Scoped report import / platform | 008 | External runtime schema, application/repository scope, unknown versions and foreign IDs rejected |
| 021 | SQLite migrations/repository / platform | 020 | Transactional import, repeat import idempotent, conflicting immutable content rejected, FK/restore tested |
| 022 | Human review ledger / QA + security | 021 | Append-only revisions, stale update conflict, authorized critical confirm/reject/downgrade, no unreviewed trusted knowledge |
| 023 | Historical recurrence / QA | 021,022 | Exact scoped match first; expiry/invalidation and reviewer provenance visible |
| 024 | Copilot packs / QA | 009,020,023 | Bounded sanitized evidence and missing observations; no MCP/IDE automation; invalid response IDs rejected |
| 025 | Local Jira drafts / QA lead | 020,022 | Stable draft key/revision/digest, uncertainty and evidence retained, no automatic publication |
| 026 | Excel/Winston collectors / automation | 008,009,020 | Stable ID/run/attempt joins; duplicates/unresolved keys visible; no formulas or whole-log broadcast |
| 027 | Retention and backup / service owner | 021 | Consistent backup restores reviewed state; approved purge; no cross-host shared DB |

## Phase 3 — governed AI, Jenkins and evaluation

| ID | Deliverable / owner | Dependencies | Acceptance |
| --- | --- | --- | --- |
| 030 | Provider policy and none/mock / architect + security | 024 | Disabled means zero calls; bounded context/output, runtime schemas, cancellation and complete provenance |
| 031 | Approved SecureGPT/local adapter / integration | 030 + API approval/docs | Injected secrets, TLS/allowlist, eligible bounded retries, auth/schema errors not retried, timeout/fallback tests |
| 032 | Hypothesis validators / QA + SMEs | 011,030 | Unsupported/invented citations rejected, counter-evidence assessed, insufficient evidence remains unresolved |
| 033 | Evaluation runner / QA lead | 011,030,032 | Incident/time split; versioned holdout precision/coverage, clustering, critical review, grounding and privacy gates |
| 034 | Jenkins/shards / DevOps + QA | 012,020,033 | QIE runs after failed tests, preserves original status, exposes own failure separately, reconciles shards and interruption |
| 035 | Business value report / QA + manager | 008,033,034 | Matched active minutes, sample scope/uncertainty/cost, all critical misses adjudicated; initial ≥30% savings target |
| 036 | Expected-change presets / release + business | 022,032,033 | Operation/service/change/expiry/approver required; same exception outside scope not suppressed |

## Phase 4 — interactive dashboard and enterprise operations

| ID | Deliverable / owner | Dependencies | Acceptance |
| --- | --- | --- | --- |
| 040 | DB-owning ingestion API / platform | 021,027,034 | Authenticated idempotent uploads, rate/size limits, local DB ownership, crash recovery |
| 041 | SSO/RBAC review / security + platform | 022,040 | Server verifies every role/scope/action; critical negative tests; external audit anchor; stale approvals rejected |
| 042 | Interactive dashboard / frontend + QA | 040,041 | Run/category/owner/review filters, evidence/alternatives, meaningful retry/unknown views, keyboard accessibility |
| 043 | Management reporting / QA + business | 035,042 | Confirmed versus suspected risks separated; critical aging, recurrence, ownership and effort trends with scope |
| 044 | Scale/HA readiness / SRE | 040 | Load results justify queue/PostgreSQL decisions; restore/retention/runbooks and agreed SLO/RPO/RTO |
| 045 | Optional Jira publisher / integration | 025,041 | Exact approved digest, server gate, idempotent outbox, ambiguous timeouts reconciled, revoked authorization tested |

## Phase 5 — risk intelligence and governed healing

| ID | Deliverable / owner | Dependencies | Acceptance |
| --- | --- | --- | --- |
| 050 | Trend/risk baseline / analytics + QA | 043 + reviewed history | Temporal holdout beats recurrence baseline; alert precision/workload and scope explainable |
| 051 | Change-risk experiment / analytics + SMEs | 050 + approved metadata | No future leakage, calibration/drift monitoring, fallback and rollback |
| 052 | Healing proposals / automation + security | 032,033,041 | Isolated diff, relevant checks, assertions/business meaning preserved, human merge review and rollback |

## Release gate matrix

| Area | Foundation acceptance | Enterprise enablement gate |
| --- | --- | --- |
| Evidence | One finding per supplied unexpected attempt; retry/global/hook outcomes retained | Real-version and shard reconciliation |
| Determinism | Reordering input/rules preserves findings and analysis identity | Versioned migrations/reproducibility |
| Interpretation | Symptoms suspected, clusters unvalidated, unknown preserved | Grounded validators and authorized decisions |
| Privacy | Synthetic canary/XSS tests; no copied binaries or outbound provider path | Organization-specific DLP, access/encryption/retention and anchored audit |
| History | No implicit persistence | Scoped transactional import, review revisions and backup restore |
| AI | Ports only | Approved provider, runtime boundaries, adversarial checks, budgets and fallback |
| Value | Metrics and synthetic demo defined | Measured matched pilot without critical misses |
| Operations | Typecheck/tests and CLI demo | Target OS/CI, maintained runtime, runbooks and deployment owner |

Recommended next slice: 008/009 real evidence compatibility and privacy, followed by 020–023 scoped history and reviewed recurrence. Do not let a dashboard or model integration outrun evidence quality.
