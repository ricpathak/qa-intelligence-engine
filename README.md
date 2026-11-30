# QA Intelligence Engine

**QIE** is a standalone, deterministic-first test failure investigation foundation. It groups failure evidence, suggests symptom categories, maps potential business exposure and produces an offline investigation report. AI remains optional. No MCP server or external paid LLM is required.

## Start here

- [Technical architecture and module design](docs/ARCHITECTURE.md)
- [Repository structure and data contracts](docs/DATA_CONTRACTS.md)
- [Implementation backlog and acceptance criteria](docs/BACKLOG.md)
- [Security boundaries and known limitations](SECURITY.md)
- [Synthetic sample report](examples/report/index.html) — download/open locally to view; GitHub displays HTML source.
- [Jenkins scripted integration template](integrations/jenkins/Jenkinsfile.example)

## Run the demo

Requires Node.js **24 or newer**. Source runs with Node's built-in TypeScript support; runtime dependencies are not required. TypeScript uses erasable syntax and explicit `.ts` imports.

```bash
git clone https://github.com/ricpathak/qa-intelligence-engine.git
cd qa-intelligence-engine
npm run demo
```

Open `.qie/demo/index.html`. The demo contains only synthetic evidence and produces **7 logical tests, 8 attempts, 5 failure attempts, 4 signature clusters, 1 recovered test and 3 critical findings**. Output directories must be new; for another run, use a different `--out` path.

For development and full verification:

```bash
npm ci
npm run check
npm run schemas
```

`npm ci` installs development tools only. Native execution does not typecheck: `npm run typecheck` is a separate required development check. Use a maintained, patched Node release approved by your organization.

## Analyze your reports

```bash
node src/cli.ts analyze --format playwright --input test-results.json --config qie.config.json --run-id build-100 --environment qa --out .qie/build-100
node src/cli.ts analyze --format cucumber --input cucumber.json --config qie.config.json --run-id build-101 --environment qa --out .qie/build-101
node src/cli.ts analyze --format generic --input examples/generic-run.json --config qie.config.json --out .qie/generic-001
```

For generic input, `runId` and `environment` come from the envelope; CLI context flags apply to framework formats. Formats are explicit. Cucumber support is **legacy JSON**, not Messages NDJSON; rerun files must be normalized before importing. Synthetic compatibility fixtures are supplied; validate your exact framework versions before using real evidence.

Preserve Playwright's native reporter and add JSON in your existing project:

```typescript
reporter: [
  ['html', { open: 'never' }],
  ['json', { outputFile: 'test-results.json' }]
]
```

Do not use a failure-only export when you need whole-suite denominators.

## Outputs and exit codes

Each new output directory contains `index.html`, `report.json`, `audit.jsonl` and `manifest.json`. Reports exclude binaries and raw input paths/attachments selected by adapters. The CLI prints IDs and counts, not raw errors. Hashes can detect changes relative to trusted digests; they are not signed or immutable audit storage.

| Exit | Meaning |
| --- | --- |
| 0 | Analysis succeeded; this does **not** mean the tests passed |
| 1 | File access, output destination or processing failure |
| 2 | Invalid arguments, JSON, size budget, schema or duplicate attempt identities |

Evidence is capped at 50 MiB; config at 1 MiB. Input is processed in memory. Existing output directories are rejected; give parallel jobs unique destinations.

## Implemented in 0.1.0

Generic/Playwright/Cucumber collection; strict canonical contracts; baseline text masking; configurable literal rules; conflict handling; conservative clustering; retries and expected outcomes; illustrative tag-based ownership/impact; mandatory-review markers; offline HTML/JSON; audit hashes; synthetic golden seed and behavior/security tests.

**Not implemented:** SQLite persistence, authenticated human review, Copilot investigation-pack export, SecureGPT/local model calls, causal validators, Jira drafts/publication, interactive dashboard, production prediction or healing. Interfaces and design/backlog are supplied for incremental implementation. The Jenkins template is a starting example, not a tested connection to your Jenkins instance.

All categories are suspected symptoms and all clusters are unvalidated. Critical results remain pending review. Business exposure comes from illustrative metadata; it is not proof of customer impact. No external actions are performed.

## Configuration

`qie.config.json` contains example rules, masking literals and business mappings. Replace the illustrative catalog with reviewed team aliases and journey metadata. Conditions use case-insensitive literal matching, never executable code or user regex. Rule strength is a heuristic, not a probability.

The baseline masker does not detect every English/Japanese name, address or business identifier. Do not process sensitive evidence until organization-specific privacy canaries and handling policies are validated. Source-ID hashes are correlation identifiers, not guaranteed anonymization. Raw evidence remains under the originating test system's controls.

The next increment is validated real-report compatibility, then scoped SQLite history with an append-only human review ledger. See the backlog for release gates.
