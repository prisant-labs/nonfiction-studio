# History - nfs-disclosure-report

Versions of this skill, newest first. [ADR-0017 (per-skill versioning)](../../docs/adr/ADR-0017-per-skill-versioning.md) defines the scheme, and `scripts/checks/check-skill-versions.mjs` checks this table against the version in `SKILL.md`. A row whose Release is `unreleased` is stamped with the release tag when the plugin is next released.

| Version | Date | Release | Type | Summary |
|---|---|---|---|---|
| 0.2.2 | 2026-12-22 | unreleased | fixed | Its guidance for when not to use it now names `nfs-publish-readiness` for the pre-publication checklist, instead of saying that checklist is not shipped. |
| 0.2.1 | 2026-12-12 | v0.8.0 | fixed | Its explanation of how the log assigns `scope` now names the two exceptions the hook makes: an edit that only places a promise anchor is `mechanical`, and a write that a hook denied or that failed is not logged. |
| 0.2.0 | 2026-12-12 | v0.7.0 | changed | When the book has a provenance record, each chapter row shows the measured share of its words in each provenance class, read from `ns-doctor --provenance`, beside the log's proposal, and the report states the record's proxy caveat. A measured share never changes a proposal or confirms a category; a row proposed as no AI content with measured AI words carries a note (ADR-0032, provenance and attestations). |
| 0.1.0 | 2026-12-09 | v0.6.0 | added | First version: drafts the AI-use disclosure from the book's AI-use log. It proposes a category per chapter from `ns-doctor --ai-use`, asks the author to confirm or correct each one and to answer for images, translations and AI-created text the log does not cover, and only then writes `production/disclosure-report.md` (ADR-0030, disclosure report). |
