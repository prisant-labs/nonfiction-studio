# History - nfs-read-through

Versions of this skill, newest first. [ADR-0017 (per-skill versioning)](../../docs/adr/ADR-0017-per-skill-versioning.md) defines the scheme, and `scripts/checks/check-skill-versions.mjs` checks this table against the version in `SKILL.md`. A row whose Release is `unreleased` is stamped with the release tag when the plugin is next released.

| Version | Date | Release | Type | Summary |
|---|---|---|---|---|
| 0.1.0 | 2026-12-07 | unreleased | added | First version. Reads the whole book in chapter order through the developmental-editor agent and writes a per-run report under the state folder: a reader-state trace per chapter, energy, the first predictability point, and tiered findings tied to file and line. Reads in sections above a 50,000-word ceiling, and edits no chapter or outline (ADR-0028, whole-manuscript read-through). |
