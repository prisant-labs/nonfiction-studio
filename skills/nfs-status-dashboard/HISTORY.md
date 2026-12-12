# History - nfs-status-dashboard

Versions of this skill, newest first. [ADR-0017 (per-skill versioning)](../../docs/adr/ADR-0017-per-skill-versioning.md) defines the scheme, and `scripts/checks/check-skill-versions.mjs` checks this table against the version in `SKILL.md`. A row whose Release is `unreleased` is stamped with the release tag when the plugin is next released.

| Version | Date | Release | Type | Summary |
|---|---|---|---|---|
| 0.3.0 | 2026-12-12 | unreleased | changed | Ends its next actions by telling the author that the board can also be drawn as a self-contained HTML page with `ns-status --html`, saved by convention in the state folder's `views/` folder (ADR-0035, view renderer). The skill itself still writes nothing. |
| 0.2.1 | 2026-11-30 | v0.3.0 | fixed | The plugin-root resolver now tries the running copy of the plugin first, so a session started with `--plugin-dir` runs that copy's CLIs instead of an installed one. The running root reaches the resolver through a quoted heredoc that the shell never expands, and is taken only when it is a fully qualified path, `bin/ns-stylometry` under it is a file, and its plugin manifest names this plugin; otherwise the existing lookup runs unchanged (ADR-0024, running plugin root first). |
| 0.2.0 | 2026-11-15 | v0.2.2 | changed | Shows `unmarked` in the Open Claims column for a chapter whose newest gate report found no claim markers in 200 or more words of prose, and suggests a fact-check for it (ADR-0020, zero-marker guard). |
| 0.1.2 | 2026-10-04 | v0.2.0 | changed | Wording only: names the state folder generically in its inputs and halt messages (ADR-0015, state folder name), and updates the shared plugin-root note. Behavior is unchanged. |
| 0.1.1 | 2026-09-24 | v0.1.1 | fixed | Finds the plugin root from the installed-plugins record instead of a scan of the plugin cache, so the right copy is used when several versions are cached (ADR-0014, plugin-root resolution). |
| 0.1.0 | 2026-09-23 | v0.1.0 | added | First released version: renders the per-chapter status board and whole-book totals from `bin/ns-status`. |
