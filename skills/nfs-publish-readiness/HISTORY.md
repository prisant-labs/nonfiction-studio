# History - nfs-publish-readiness

Versions of this skill, newest first. [ADR-0017 (per-skill versioning)](../../docs/adr/ADR-0017-per-skill-versioning.md) defines the scheme, and `scripts/checks/check-skill-versions.mjs` checks this table against the version in `SKILL.md`. A row whose Release is `unreleased` is stamped with the release tag when the plugin is next released.

| Version | Date | Release | Type | Summary |
|---|---|---|---|---|
| 0.1.0 | 2026-12-22 | unreleased | added | First version: runs the pre-publication checklist from the read-only `ns-doctor --publish-readiness` summary of four sections (disclosure stance, permissions inventory, sensitivity review, human final pass), offers the author a typed sign-off for each section they can attest and writes each to `context/decisions.md` only on a yes to that entry, then writes `production/publish-checklist.md` on a yes. Agentless; writes no final-pass entry and no chapter status (ADR-0036, publish readiness and risk-by). Where a fact is missing, the section's own wording ("no Prepared date", "none") takes precedence over the general "none given". |
