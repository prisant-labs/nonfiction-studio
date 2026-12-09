# History - nfs-read-through

Versions of this skill, newest first. [ADR-0017 (per-skill versioning)](../../docs/adr/ADR-0017-per-skill-versioning.md) defines the scheme, and `scripts/checks/check-skill-versions.mjs` checks this table against the version in `SKILL.md`. A row whose Release is `unreleased` is stamped with the release tag when the plugin is next released.

| Version | Date | Release | Type | Summary |
|---|---|---|---|---|
| 0.1.1 | 2026-12-08 | unreleased | fixed | Every dispatch now sets `run_in_background` to `false`. A dispatch that left it unset could start in the background, so the skill would look for the report before the agent wrote it, and a later section could start before the one it reads existed. |
| 0.1.0 | 2026-12-07 | v0.4.0 | added | First version. Reads the whole book in chapter order through the developmental-editor agent and writes a per-run report under the state folder: a reader-state trace per chapter, energy, the first predictability point, and tiered findings tied to file and line. Reads in sections above a 50,000-word ceiling, and edits no chapter or outline (ADR-0028, whole-manuscript read-through). |
