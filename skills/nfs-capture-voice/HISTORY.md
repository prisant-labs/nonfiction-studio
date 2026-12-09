# History - nfs-capture-voice

Versions of this skill, newest first. [ADR-0017 (per-skill versioning)](../../docs/adr/ADR-0017-per-skill-versioning.md) defines the scheme, and `scripts/checks/check-skill-versions.mjs` checks this table against the version in `SKILL.md`. A row whose Release is `unreleased` is stamped with the release tag when the plugin is next released.

| Version | Date | Release | Type | Summary |
|---|---|---|---|---|
| 0.2.3 | 2026-12-08 | unreleased | fixed | Every agent dispatch now sets `run_in_background` to `false`. A dispatch that left it unset could start in the background, so the next step would read the agent's reply or files before the agent had finished. |
| 0.2.2 | 2026-11-30 | v0.3.0 | fixed | A new Step 2b resolves the plugin root with the shared resolver and passes it to the voice-capture agent as a `plugin-root:` line, so a session started with `--plugin-dir` calibrates with that copy's `bin/ns-stylometry` rather than an installed one. An agent gets no substitution of the running root, so the agent verifies the root it is given the same way and falls back to its own lookup otherwise (ADR-0024, running plugin root first). |
| 0.2.1 | 2026-10-16 | v0.2.1 | fixed | Its description now says it always delegates to the voice-capture agent, which calibrates from the author's samples or, with none, takes the bootstrap path. The description had said the skill delegates only when no samples are available, so a request that came with samples was routed elsewhere. |
| 0.2.0 | 2026-10-04 | v0.2.0 | changed | Finds the state folder through the shared "Locate the state folder" section, which reads the book's pointer file (ADR-0015, state folder name), and reads chapters from the folder the pointer names (ADR-0016, adopting an existing book). It stops before its first write when style is not adopted, and names the way to adopt it. |
| 0.1.0 | 2026-09-23 | v0.1.0 | added | First released version: builds and calibrates the author's stylometric voice baseline from writing samples. |
