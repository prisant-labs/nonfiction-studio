# History - nfs-doctor

Versions of this skill, newest first. [ADR-0017 (per-skill versioning)](../../docs/adr/ADR-0017-per-skill-versioning.md) defines the scheme, and `scripts/checks/check-skill-versions.mjs` checks this table against the version in `SKILL.md`. A row whose Release is `unreleased` is stamped with the release tag when the plugin is next released.

| Version | Date | Release | Type | Summary |
|---|---|---|---|---|
| 0.4.0 | 2026-12-12 | unreleased | changed | The report now routes two claim-risk results (ADR-0031, claim risk field): an invalid `risk` value is part of the evidence-grammar group, and a `routine` entry not added by the author is a new `ev-risk` group with its own hint. |
| 0.3.0 | 2026-12-12 | v0.7.0 | changed | The report now covers a thirteenth check, provenance records: a record in the state folder's `provenance/` folder that is not readable is a finding, with a routing hint that the next chapter write restarts it (ADR-0032, provenance and attestations). |
| 0.2.1 | 2026-11-30 | v0.3.0 | fixed | The plugin-root resolver now tries the running copy of the plugin first, so a session started with `--plugin-dir` runs that copy's CLIs instead of an installed one. The running root reaches the resolver through a quoted heredoc that the shell never expands, and is taken only when it is a fully qualified path, `bin/ns-stylometry` under it is a file, and its plugin manifest names this plugin; otherwise the existing lookup runs unchanged (ADR-0024, running plugin root first). |
| 0.2.0 | 2026-10-04 | v0.2.0 | changed | Adds the `move-state <name>` mode, which renames a healthy state folder after an explicit yes, and `migrate` now moves a legacy or unpointed state folder through the same routine and re-runs the report (ADR-0015, state folder name). |
| 0.1.1 | 2026-09-24 | v0.1.1 | fixed | Finds the plugin root from the installed-plugins record instead of a scan of the plugin cache, so the right copy is used when several versions are cached (ADR-0014, plugin-root resolution). |
| 0.1.0 | 2026-09-23 | v0.1.0 | added | First released version: fronts the read-only `bin/ns-doctor` engine for the bible integrity check inventory, plus the craft-pack check and the consented status-line install. |
