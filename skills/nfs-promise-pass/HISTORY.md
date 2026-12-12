# History - nfs-promise-pass

Versions of this skill, newest first. [ADR-0017 (per-skill versioning)](../../docs/adr/ADR-0017-per-skill-versioning.md) defines the scheme, and `scripts/checks/check-skill-versions.mjs` checks this table against the version in `SKILL.md`. A row whose Release is `unreleased` is stamped with the release tag when the plugin is next released.

| Version | Date | Release | Type | Summary |
|---|---|---|---|---|
| 0.1.1 | 2026-12-12 | unreleased | fixed | The ledger-writing instruction no longer warns that a blank line under an entry's heading makes the entry invalid, because the shared ledger parser now skips blank lines before an entry's first field. It still asks for the bullets directly under the heading and kept together. |
| 0.1.0 | 2026-12-12 | v0.7.0 | added | First version: helps the author build the promise ledger. It reads the ledger's state through `ns-claims --promises`, proposes entries from the thesis's promise to the reader and from each chapter's Promise and Payoff fields in the outline, waits for one answer, appends only the accepted entries to `structure/promise-ledger.md`, proposes where each `[promise:]` and `[pays:]` anchor goes and inserts only the insertions the author confirms one by one, then runs the check again and reports in plain words (ADR-0033, promise ledger, Decision 8). |
