# Investigation intelligence v1

The optional investigation layer extends (rather than replaces) the 0.1 deterministic engine and its report envelope. It needs Node 24+, including built-in SQLite. No new runtime dependency, MCP or mandatory paid model is introduced.

## Architecture and trust boundaries

```
Framework report → adapter → sanitize → deterministic findings + exact clusters
                                             ↓
Scoped approved SQLite history → lexical / fingerprint retrieval (top 3)
                                             ↓
                          optional model → strict output evaluation
                                             ↓
                     confidence + proposed cause + verification checks
                                             ↓
               immutable HTML/JSON/audit bundle → human decision ledger
                                             ↓                    ↓
                         review gate (exit 3 if blocked)   reviewed precedent
```

- Existing `analyze` is unchanged: deterministic-only, no database or network access. `investigate` adds the optional `intelligence` object and evidence-support metrics.
- Exact clustering retains conservative v1 signature semantics. Related signatures use Jaccard token overlap >= 0.65 within environment, project and mapped component (or file fallback), with matching known symptom categories, and exclude redacted/conflicting signatures. The first 500 exact clusters are compared, at most 100 suggested pairs emitted; suggestions never merge exact clusters or establish common cause.
- Historical retrieval ranks exact fingerprint precedents ahead of lexical overlap, threshold >= 0.65, top three, searching up to 1,000 newest scoped eligible cases (exact first). This is local lexical RAG, not vector embeddings. Only the latest **confirmed** revision of each report/finding is eligible; the current analysis is excluded. Separate database per application/repository or team is required: project/component names are not a multi-tenant security boundary.
- The provider receives only the current finding ID, bounded sanitized message/stack/log excerpts, deterministic symptom/explanation, and selected sanitized reviewed precedents. No raw artifacts, full suite, credentials/config literals, tools or actions. Max 20 model calls per investigation, 15-second deadline per request, 700 output tokens requested, 64 KiB response cap, no redirects. Any failure, malformed JSON, unexpected field or fabricated citation falls back safely; no raw provider error is published.
- Output must reference `current` and only supplied history IDs, give a proposed category and statement, and include one or more verification checks. Schema/citation evaluation is NOT a semantic entailment or correctness judge. All AI outputs and low-confidence, critical, conflicting, unknown or ambiguously mapped findings require review. Checks are suggestions, never executed.

## Local walkthrough

```bash
npm ci --ignore-scripts
npm run check
node src/cli.ts investigate --format generic --input examples/generic-run.json \
  --config qie.config.json --history .qie/history.db --out .qie/investigation-1
node src/cli.ts gate --report .qie/investigation-1/report.json --history .qie/history.db
```

Open the HTML; gate prints required and non-confirmed IDs, exits 3 until every required finding is confirmed. This is a **review completeness** gate only, never an application-test-pass or release decision. Use new output directory for every investigation.

Choose a finding ID from the report after independently verifying the root cause. Create a local decision JSON (never commit):

```json
{
  "decision": "confirm",
  "reviewer": "authorized-qa-reviewer",
  "category": "network",
  "rootCause": "Synthetic example: upstream outage confirmed through service evidence.",
  "rationale": "Synthetic example: incident record and service logs independently checked.",
  "revision": 0
}
```

```bash
node src/cli.ts review --report .qie/investigation-1/report.json \
  --history .qie/history.db --config qie.config.json \
  --finding FINDING_ID --decision-file .qie/decision.json
```

Decisions are append-only rows with optimistic concurrency: revision 0 for the first decision, 1 for the next, etc. `reject` and `needs-more-evidence` block the gate and invalidate this case's earlier history eligibility; confirmations require a known category and verified root cause. The exact report checksum binds the decision to a specific bundle; the original config digest must match. The immutable HTML remains a snapshot (pending); consult `gate` for current status. A new variant/re-run needs its own approval. The CLI actor identity is asserted, not authenticated: run only on a trusted account with correct OS ACLs. Jenkins can supply the authenticated input submitter via the template; Jenkins administrators remain privileged. Use local disk on one trusted host, not network-shared SQLite; protect DB, report bundles and config from unauthorized writes, backup/restore, and set retention. Checksums detect accidental corruption against trusted manifests, not malicious rewriting.

## Optional AI (approved endpoint only)

Set the environment variables in your secure shell or Jenkins credentials facility:
- `QIE_AI_URL`: complete approved OpenAI-compatible chat completions endpoint; HTTPS required except explicit loopback HTTP for local inference.
- `QIE_AI_MODEL`: deployment/model name.
- `QIE_AI_TOKEN`: optional token, not written to the report.
- Pass `--provider http` to `investigate` or `benchmark`. Default `none` makes no requests.

Do not send real enterprise evidence until approval, privacy canaries, endpoint allowlisting/egress controls and retention policies are verified. SecureGPT integration requires confirmation that its internal API matches this protocol, or a separate adapter implementing `CandidateProvider`. GitHub Copilot remains usable for development, not assumed to have an automated inference API. A model may still give unsupported or unsafe suggestions; critical and AI-generated results remain provisional, and no remediation/issue publication is automated.

## Confidence rationale

The score is a transparent heuristic, **not probability of correctness**. Components: current error evidence (0.20), matching known deterministic rule (up to 0.40), strongest cited historical precedent of matching category (up to 0.25), verification plan (0.10). Cap at 0.95; unknown/conflicting/fallback at 0.39; category disagreement at 0.49. Low < 0.50, medium < 0.75, high otherwise. A high score does not change mandatory review.

## AI output evaluation and model benchmark

```bash
node src/cli.ts benchmark --input evaluation/golden-seed.json \
  --config qie.config.json --out .qie/baseline.json --min-accuracy 1 --min-coverage 1
# After approved endpoint configuration:
node src/cli.ts benchmark --input evaluation/golden-seed.json \
  --config qie.config.json --out .qie/model-a.json --provider http \
  --min-accuracy 0.8 --min-coverage 0.9
```

Run independently with another approved deployment to compare model B on the same dataset/config digest. JSON captures benchmark identity, model/provider/prompt version, category-label accuracy across all examples (invalid/fallback counts incorrect), valid coverage, accuracy restricted to valid outputs, review-required recall, per-category precision/recall/F1, per-case output evaluation reasons and observed accuracy by confidence band. Missing-denominator rates are null. Exit 3 when explicitly configured accuracy/coverage thresholds are unmet. The baseline uses the deterministic path; candidate metrics count only accepted model outputs. Benchmark history is empty, never seeded with evaluation labels. `golden-seed.json` is **synthetic plumbing only** (12 curated symptom cases), not business-approved ground truth, nor a measure of free-text RCA factual accuracy. Model accuracy is assisted classification agreement, because the model receives rules and symptom context. Before production benchmarking prepare a separate SME-reviewed, incident/time-disjoint holdout with verified categories and causal explanations; assess semantic correctness independently with human evidence rubrics. The current runner accepts the seed contract (up to 200 cases) and makes at most one candidate request per case. Do not tune on the holdout; compare thresholds, abstentions, calibration and latency on representative data.

## Jenkins adoption

Use [Jenkinsfile.example](../integrations/jenkins/Jenkinsfile.example) as a template for the existing scripted pipeline. It preserves the application exit, runs investigation afterward, archives only sanitized report artifacts, pauses required reviews with submitter restriction, records reviewer decisions, enforces review status and executes the synthetic benchmark smoke gate. Configure Node 24, Pipeline Utility Steps, persistent access-controlled local DB storage, unique workspaces, approved reviewers and credentials injection. The sample has not been executed against a real Jenkins controller; adapt the app checkout/test command, job paths and organization RBAC. For scheduled model benchmarking, run a separate job with approved dataset/provider and explicit thresholds; archive the JSON result only.

## Operational limitations

This increment is a functional local/CI pilot, not a production security certification. No externally signed audit anchor, SSO API, centralized multi-host store, vector index, confirmed causal validator, model calibration, or automated Jira/production action. Baseline masking misses organization-specific data. Approval events and history are stored in SQLite; the original bundle audit contains investigation counts, not the later reviewer events. The database ledger is not tamper-proof. Lock down the workspace/files, audit reviewer identity and validate retention and backup before enterprise use.
