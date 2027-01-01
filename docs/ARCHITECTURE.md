# QIE technical architecture

> This document preserves the original phase roadmap and contracts. For the implemented opt-in intelligence v1 pilot (including its narrower provider, history, review and benchmark contracts), see [INTELLIGENCE.md](INTELLIGENCE.md). Remaining enterprise architecture and acceptance criteria below are design targets, not completion claims.


Baseline: 0.1.0, 30 November 2026. A deterministic Phase 1 foundation is implemented; later-phase designs are explicitly identified below.

## Purpose and principles

Turn failed test evidence into a reviewable queue: what failed, which evidence looks related, what customer journey may be exposed, who should investigate and what supports each suggestion. Measure time saved without hiding regressions. A smaller cluster count is valuable only when grouping remains accurate.

Use a modular monolith: one TypeScript package, file-driven CLI, pure domain functions and replaceable infrastructure ports. Core analysis never imports a framework, Jenkins/Jira SDK, SQLite driver or model SDK. Zero runtime dependencies keep deterministic operation available in restricted environments. Node 24+ executes erasable TypeScript; separate strict typechecking remains mandatory for development.

Salesforce's AI-Assisted Test Failure Buddy inspired the separation of deterministic workflow control and AI interpretation. Its migration-specific reported savings are not a QIE performance promise. QIE uses no MCP and requires its own measured pilot.

```mermaid
flowchart TD
  A["Framework reports and metadata"] --> B["Adapters and contract validation"]
  B --> C["Privacy boundary"]
  C --> D["Rules and conservative clustering"]
  D --> E["Hypothesis validation"]
  H["Reviewed historical knowledge"] --> E
  D --> I["Optional investigation provider"]
  I --> E
  E --> F["Impact and human review policy"]
  F --> G["Reports and defect drafts"]
  F --> J["Human decision"]
  J --> H
```

The implemented path is adapters → privacy → rules → impact mappings → fingerprints/clusters → static artifacts. Future validation/provider/history stages cannot bypass review.

## Modules and dependency boundaries

| Module | Input / responsibility | Output and invariant | Status |
| --- | --- | --- | --- |
| `adapters/` | Explicitly selected report format | Canonical run; all attempts and approved text; no copied binaries | Implemented |
| `domain/` | Contracts and fixed runtime schemas | No coercion; canonical unknown fields rejected; bounded fields/arrays | Implemented |
| `security/` | Raw normalized evidence and masking policy | Every exported string sanitized; opaque source IDs; redaction counts | Baseline implemented |
| `classification/` | Sanitized evidence and configured conditions | All matched rules, winning symptom, conflict and unknown handling | Implemented |
| `clustering/` | Findings and context | Versioned conservative signatures; complete membership retained | Implemented |
| `impact/` | Exact tags and reviewed catalog | Candidate owners, highest criticality, journey and rationale | Illustrative catalog implemented |
| `pipeline/` | Canonical evidence and config | Deterministic analysis; retry/test reconciliation; pending review | Implemented |
| `reporting/` | Analysis report | Escaped offline HTML, JSON, manifest and staged publication | Implemented |
| `audit/` | Successful analysis events | Linked digests; fixed safe event data | Implemented; no immutable anchor |
| `knowledge/` | Sanitized analyses and reviewed records | Transactional history and applicable validated fixes | Phase 2 port/design |
| `investigation/` | Bounded sanitized evidence pack | Structured proposed hypotheses and provider provenance | Phase 2/3 port/design |
| `validation/` | Hypotheses, citations and counter-evidence | Supported/contradicted/insufficient-evidence state | Phase 3 design |
| `review/` | Authenticated reviewer and expected revision | Authorized append-only decisions | Phase 2 local / Phase 4 service |
| `drafts/` | Approved evidence and draft policy | Local Jira Markdown/JSON; separate publisher | Phase 2/4 design |
| `evaluation/` | Versioned reviewed dataset | Holdout metrics and safety gates | Seed tests now; framework Phase 3 |
| `feedback/` | Confirmed/rejected decisions | Approved knowledge updates and invalidation | Phase 2 design |
| `api/`, `prediction/`, `healing/` | Established contracts and permissions | Scoped dashboard, evaluated signals, reviewed patch proposals | Phases 4/5 design |

Dependencies point inward to domain contracts. The CLI is the composition root. A distributed event bus or microservice split is unnecessary until independent scaling is measured.

## Evidence integration

**Playwright/POM:** retain native HTML and add JSON reporting. Read JSON, never scrape embedded HTML assets. Preserve retry index and expected status. Global runner errors become explicitly tagged synthetic cases so setup failures do not disappear. POM changes are unnecessary.

**Cucumber:** the initial adapter handles legacy JSON, scenario steps, before/after hook failures, undefined/pending/ambiguous states and nanosecond duration conversion. Incomplete step results fail validation. Standalone background elements are excluded; validate your formatter's background representation against fixtures. Messages NDJSON and cross-file rerun aggregation require explicit future adapters.

**Excel Run Manager:** export a versioned metadata catalog keyed by stable case ID, not row number or mutable title. Include tags, component, journey, owner alias, criticality and business approver. Reject duplicate/unresolved IDs. Disable formula/macro execution. The extractor is planned, not a current dependency.

**Winston:** producer records should carry run ID, case ID, attempt, timestamp, level, event and correlation ID. A future adapter selects relevant log excerpts using those keys. The generic contract currently accepts already selected logs. Do not attach a whole Jenkins log to every failure. Suppress secrets at the producer too.

**Jenkins:** execute QIE after application tests even when those tests fail, preserve original exit status, use unique build/shard output paths, and archive only approved artifacts. Current CLI/template are usable building blocks; your actual pipeline and shard completeness still need validation.

## Deterministic classification

Categories describe symptoms: authentication, locator, assertion, network, timeout, test-data, environment and unknown. Locator timeout does not establish a selector bug; an outage, data or permission issue can produce it. Product-defect disposition is a separate reviewed conclusion.

Each rule has stable ID, numeric priority, category, explanation, heuristic strength and all/any literal conditions. Every all condition must match. At least one any condition must match when provided. At least one condition overall is mandatory. Lowest priority wins; equal priorities resolve by ID. All matches remain available. Conflicting categories cap strength at 0.49 and force review. Strength is not a calibrated probability.

Future expected-change presets need explicit affected operation/service, change ID, signatures, expiry, reviewer and counter-checks. Never suppress all HTTP 401 failures because one migration intentionally affects login.

## Fingerprints and retry reconciliation

Fingerprint v1 includes environment, project/browser, component scope (file fallback), category, normalized message and the first application frame. Mask UUIDs before long-number masking; deliberately normalize UUIDs, UTC timestamps and line/column positions. Preserve HTTP statuses, assertions, business codes and locator text.

Privacy redaction can erase differences between endpoints or accounts. When message/frame contains a masking or truncation placeholder, include test identity to avoid overmerging different tests. Missing-message findings also remain test-scoped. This favors precision over grouping coverage. Similarity search can later suggest merges for review, retaining lineage.

Source identity is hashed from source case ID, project and file before masking. Opaque IDs preserve uniqueness when names contain private values. Hashes are unkeyed correlation IDs, not proof of anonymity. Use producer-issued keyed pseudonyms if required. Repository-relative paths and stable case IDs are important for local/CI parity.

A logical test plus retry index identifies one attempt; duplicate identities fail closed. Every unexpected attempt remains a finding. The final attempt is the largest index. A later pass indicates recovery, not proof of a flaky test. Interrupted/timed-out attempts remain unexpected even for expected-failure tests. Unexpected passes are reported. Missing cases are outside the supplied denominator.

## Historical store and feedback — Phase 2

SQLite sits behind `KnowledgeStore`. Before shared storage, add application/repository scope and a runtime import schema for externally supplied reports. Store immutable runs, configuration-specific analyses, evidence/finding snapshots, cluster membership, hypotheses, append-only reviews and approved knowledge.

Use prepared statements, foreign keys, transactions, local-disk WAL, busy timeouts, one ingestion writer and consistent backup/restore. Do not share a live SQLite file over a network filesystem across Jenkins agents. Central ingestion owns the DB on one host. PostgreSQL is justified later by concurrent writers, tenancy, HA or multi-host requirements.

Imports are idempotent by application/run identity and evidence digest; changed content for an immutable source run is rejected. Analysis identity additionally includes engine/config/privacy versions. Finding IDs must be scoped by analysis when persisted. Retain cluster membership snapshots across analyses.

Reviewed retrieval filters by application, component, environment family, release compatibility, fingerprint version, age, expiry and invalidation. Exact fingerprints come first; bounded text similarity later. Unreviewed AI statements never become known causes. Rejection appends a decision and invalidates derived knowledge rather than rewriting evidence. Generated rule changes require code review and holdout evaluation.

## AI and hypothesis validation — Phases 2/3

Providers are none, human-mediated Copilot pack, approved SecureGPT or approved local model. No provider is mandatory. Copilot support exports a sanitized evidence pack and response template for an engineer in VS Code; it does not assume a public automation API or use MCP.

SecureGPT awaits enterprise approval and actual API documentation. Its adapter owns endpoint allowlisting, TLS, credential injection, deadlines, cancellation, bounded eligible retries, rate limits, output budgets and redacted errors. Credentials never enter prompts, config, arguments or reports. An outage leaves deterministic analysis usable.

Packs contain selected cluster representatives plus distinct member evidence, applicable reviewed fixes, approved change context and missing observations. Providers have no shell, Jira, database or filesystem tools. Evidence is quoted untrusted data, including hostile instructions in logs.

Before enablement, validate provider input/output at runtime. Reject invented evidence IDs, unapproved action fields and excessive/empty responses. A valid citation is necessary but not sufficient: verify that the content entails the claim, assess counter-evidence and consider alternative causes. Initial validators are read-only; live reruns require separately governed check runners.

```mermaid
stateDiagram-v2
  Proposed --> Insufficient: Missing evidence
  Proposed --> Supported: Supporting checks
  Proposed --> Contradicted: Counter evidence
  Insufficient --> Proposed: New evidence
  Supported --> HumanReview
  Contradicted --> HumanReview
  HumanReview --> Confirmed: Authorized decision
  HumanReview --> Rejected: Authorized decision
  Confirmed --> KnowledgeCandidate
```

Supported is a machine assessment. Confirmed is a human decision. Critical confirmation, rejection, downgrade, knowledge publication, Jira publication and healing require an authorized reviewer at the state transition. Phase 1 emits review markers and performs no actions; markers alone are not authorization enforcement.

## Business impact, Jira and dashboard

Exact tag mappings supply potential exposure: journey, component, candidate owner, severity and rationale. Multiple owners remain ambiguous; unmapped cases force review. Criticality derives from the catalog, not proof of an actual incident. QA failures alone cannot establish customer or financial loss. The claims/servicing mappings supplied here are synthetic illustrative examples requiring organizational approval.

Phase 2 generates local Jira Markdown/JSON drafts containing source IDs, expected/observed behavior, reproduction context, evidence, uncertainty, candidate owner and review state. Phase 4 can add a separately authorized publisher using approved content digests, an idempotent outbox and timeout reconciliation. Providers cannot submit or close defects.

The Phase 1 report is offline HTML/JSON. Phase 4 adds an authenticated API and interactive queues, recurrence/release views, critical journeys, owner workload, review latency and evaluated quality trends. Store decisions server-side with SSO/RBAC and optimistic concurrency; hidden controls are not access control.

## Security and reliability

Input is untrusted. The CLI caps evidence at 50 MiB, config at 1 MiB and applies field/array bounds. Files are parsed in memory; establish realistic load limits before raising ceilings. Fixed safe diagnostics avoid echoing evidence or arguments. Output sanitizes strings, escapes HTML, uses no script/remote resources and includes a restrictive CSP.

Baseline text masking covers common tokens/headers, private keys, URLs, email, IP, UUID, long numbers, home paths and configured literals. It does not detect every Japanese/English name, address or business identifier. Organization-specific canaries and producer suppression are required before sensitive use. Traces, screenshots and binary payloads are not opened, linked or copied.

Output is staged in a private sibling directory and published with a rename. Existing destinations are rejected; unique output paths are required for concurrent runs. POSIX modes do not replace Windows ACLs or host encryption policies. Hash manifests/audit chains are not signed or immutable; a full-directory attacker can rewrite them. Failed pre-publication analyses currently have safe diagnostics, not a durable operational audit sink.

Later telemetry should capture stage latency, bytes, privacy counters, rule/unknown rates, retrieval hits, provider token/latency/error budgets and review latency. Avoid raw prompts/errors and high-cardinality test names as metric labels. Approve retention, access, encryption, audit anchoring and operational ownership with the organization.

## Evaluation and business value

The synthetic golden seed validates plumbing only. Build a reviewed historical dataset with QA, developers, infrastructure owners and business SMEs. Label symptom, confirmed cause, owner, impact, evidence sufficiency, criticality and same-cause relationships separately. Include expected changes hiding real regressions, retries, unknowns, missing evidence, privacy and adversarial inputs.

Split by incident and time so related failures never leak across development/holdout. Keep unknown a valid answer and holdout labels out of retrieval. Record dataset, engine, rules, prompt/provider versions and uncertainty.

| Metric | Initial pilot hypothesis |
| --- | --- |
| Reviewed classification precision | ≥90%, with coverage reported |
| Pairwise cluster precision | ≥95%, inspect large groups separately |
| Critical review recall | 100% on release corpus; any miss blocks release |
| Invented evidence IDs | Zero accepted |
| Approved privacy canary leakage | Zero observed across outputs and diagnostics |
| Active triage effort reduction | ≥30% on matched samples without critical misses |
| Performance | Establish p95/RSS; initial target ≤30s/≤512 MiB for 10,000 bounded attempts on a fixed host |

Targets are not current measured guarantees. Track unknown/recall rather than forcing categories. Measure report processing separately from active human investigation. Hours saved = matched reviewed minutes saved / 60; avoid double-counting cluster work. Report sample sizes, scope and intervals with outcomes.

## Scalability and healing

Phases 1–3 remain standalone/local with optional central ingestion. Phase 4 adds a DB-owning service, authenticated API and workers. A queue, PostgreSQL and tenants follow measured needs. Phase 5 begins with simple temporal recurrence/risk signals compared against baselines. Predictive rankings require drift and calibration checks.

Healing is an isolated patch proposal with evidence, diff, checks, preserved assertion semantics and human merge approval. Never autonomously weaken assertions, change expected business values, remove tests or hide regressions. Retain provenance and rollback.

Open pilot decisions: exact report versions, stable case IDs, business catalog approval, privacy canaries, baseline sample, reviewer roles, retention/location rules, provider approval and deployment ownership.

## Primary references

- [Salesforce inspiration](https://engineering.salesforce.com/how-ai-slashed-600-test-failure-triage-from-days-to-90-minutes/)
- [Playwright reporters](https://playwright.dev/docs/test-reporters)
- [Cucumber legacy JSON schemas and Messages distinction](https://github.com/cucumber/cucumber-json-schema)
- [SQLite WAL constraints](https://www.sqlite.org/wal.html)
- [SQLite network considerations](https://www.sqlite.org/useovernet.html)
- [Node TypeScript execution](https://nodejs.org/api/typescript.html)
