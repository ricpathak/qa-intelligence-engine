# Security boundaries

0.1.0 is an initial deterministic foundation, not a certified enterprise deployment. By default there are no outbound calls. The optional explicit HTTP provider sends bounded sanitized text to a user-configured endpoint only; use only approved endpoints after privacy validation. There are no Jira calls, automatic healing or external workflow actions. All findings are provisional; the local append-only SQLite review ledger provides revision checks and report binding, not a standalone authenticated approval system. The Jenkins example uses controller-authenticated submitter identities. See [investigation security constraints](docs/INTELLIGENCE.md#operational-limitations).

The repository contains only synthetic examples. Baseline text masking cannot identify all private text, Japanese/English names, addresses or domain-specific identifiers. Before sensitive use, validate producer suppression, organization canaries, config handling, access/retention and every export channel. Screenshots, traces and binary attachments are excluded.

Source hashes are unkeyed correlation identifiers, not guaranteed anonymization. Raw source files remain in their original system. Protect configs containing masking literals; never commit real evidence or credentials. `.gitignore` is convenience, not a data-loss prevention control.

The fixed decoder only accepts schemas defined in source. Configuration contains literals, never executable code/user regex. Input and output bounds and HTML escaping/CSP are defense in depth; representative workload and adversarial evaluation remain required.

Manifests and chained hashes detect changes relative to trusted digests. They do not prevent a full-directory attacker from rewriting evidence or establish immutable audit compliance. Later enterprise deployment requires authenticated RBAC, signed/external anchors, encrypted host storage, backup/restore and approved policies. File modes require separate Windows ACL validation.

Use a new output directory for every concurrent execution. The staging rename assumes ordinary trusted parent-directory access; unique paths and controlled workspace permissions are required. An untrusted same-user process controlling the output parent is outside the current threat boundary.

Do not post credentials or private evidence in public issues. Report suspected defects with a synthetic reproducer and use your organization's approved private reporting channel for sensitive details.
