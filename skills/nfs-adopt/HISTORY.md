# History - nfs-adopt

Versions of this skill, newest first. [ADR-0017 (per-skill versioning)](../../docs/adr/ADR-0017-per-skill-versioning.md) defines the scheme, and `scripts/checks/check-skill-versions.mjs` checks this table against the version in `SKILL.md`. A row whose Release is `unreleased` is stamped with the release tag when the plugin is next released.

| Version | Date | Release | Type | Summary |
|---|---|---|---|---|
| 0.1.2 | 2026-12-12 | unreleased | fixed | Step 9 now names `structure/promise-ledger.md` as a plugin file that adopting `structure` brings in, created later by `nfs-promise-pass`, so the author's yes for the `structure/` folder covers it, and says that an existing file of that name is read as the promise ledger. |
| 0.1.1 | 2026-11-30 | v0.3.0 | fixed | The plugin-root resolver now tries the running copy of the plugin first, so a session started with `--plugin-dir` runs that copy's CLIs instead of an installed one. The running root reaches the resolver through a quoted heredoc that the shell never expands, and is taken only when it is a fully qualified path, `bin/ns-stylometry` under it is a file, and its plugin manifest names this plugin; otherwise the existing lookup runs unchanged (ADR-0024, running plugin root first). |
| 0.1.0 | 2026-10-04 | v0.2.0 | added | First version. Plans with the doctor's adoption plan, shows what it will add, and only on an explicit yes writes the state folder, its README and a pointer naming the book's own chapters folder, changing no author file. With an element argument it takes on style, brief or structure one at a time (ADR-0016, adopting an existing book). |
