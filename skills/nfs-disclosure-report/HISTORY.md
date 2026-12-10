# History - nfs-disclosure-report

Versions of this skill, newest first. [ADR-0017 (per-skill versioning)](../../docs/adr/ADR-0017-per-skill-versioning.md) defines the scheme, and `scripts/checks/check-skill-versions.mjs` checks this table against the version in `SKILL.md`. A row whose Release is `unreleased` is stamped with the release tag when the plugin is next released.

| Version | Date | Release | Type | Summary |
|---|---|---|---|---|
| 0.1.0 | 2026-12-09 | unreleased | added | First version: drafts the AI-use disclosure from the book's AI-use log. It proposes a category per chapter from `ns-doctor --ai-use`, asks the author to confirm or correct each one and to answer for images, translations and AI-created text the log does not cover, and only then writes `production/disclosure-report.md` (ADR-0030, disclosure report). |
