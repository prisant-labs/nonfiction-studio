# ADR-0034: Provenance Record Amendments - a Baseline Text Copy, Shell Commands, and Seeding at Session Start

**TL;DR:** Three changes to the provenance record that [ADR-0032 (provenance and attestations)](ADR-0032-provenance-and-attestations.md) decided. First, each chapter's record keeps a text copy of the chapter as the last update left it, `provenance/<slug>.last.md`, because hashes alone cannot tell an edited paragraph from a rewritten one. Second, the first build already watches shell commands that name the chapters folder, so an AI `sed` edit is not credited to the author. Third, a `SessionStart` hook seeds a record for every chapter that lacks one, so an author's later rewrites of those paragraphs read `author` instead of `unknown` forever. The folder keeps its name, `provenance/`, and the edit threshold stays 0.5.

- Status: Accepted under the maintainer's 2026-12-12 walk rulings. Every decision below records a ruling the maintainer made on the provenance spec's open questions in that walk; the implementer added nothing beyond them.
- Date: 2026-12-12
- Related: [ADR-0032 (provenance and attestations)](ADR-0032-provenance-and-attestations.md), the record this one amends, Decision 1 in particular. D-10 (compliance layer is a feature, not a footnote), the canon decision ADR-0032 amends. OPP-D02 (authorship provenance map), the portfolio item both records serve. [ADR-0015 (state folder name)](ADR-0015-state-folder-name.md) and [ADR-0016 (adopting an existing book)](ADR-0016-adopting-an-existing-book.md), whose folder resolution and prose boundary the record follows. [ADR-0009 (apparatus CLI)](ADR-0009-apparatus-cli.md), whose growth policy keeps the reader inside `ns-doctor`.
- Decision: KEEP A `<slug>.last.md` BASELINE COPY BESIDE EACH RECORD AND COMPARE AGAINST IT, NOT AGAINST THE SNAPSHOTS; WATCH SHELL COMMANDS THAT NAME THE CHAPTERS FOLDER IN THE FIRST BUILD; SEED MISSING RECORDS AT `SessionStart` WITH EVERY PARAGRAPH `unknown`; KEEP THE `provenance/` FOLDER NAME AND THE 0.5 EDIT THRESHOLD.

---

## Context

ADR-0032 Decision 1 said the `PostToolBatch` hook compares the chapter with the snapshot `PreToolUse` took just before a write, and then "stores the post-write hashes". Specifying the matching rule showed three problems with that wording.

- **A hash says a paragraph changed, not by how much.** The record must grade an author's change as an edit (the AI origin stays) or a rewrite (the origin becomes `author`). That needs the old words, not their hash.
- **The snapshot is not always there.** The `PreToolUse` hook snapshots an overwrite only, so a new file has none. A batch that writes one chapter twice has two snapshots, and "the snapshot just taken" is ambiguous. A batch of more than ten writes to one chapter prunes its own first snapshot.
- **Neither hook sees what a shell command writes.** An AI `sed -i` edit to a chapter happens inside a `Bash` call. Without a rule for it, the next comparison finds the change and credits it to the author, which is the risky direction for a disclosure.

A fourth question came from the reader's side. A record starts at the first write a hook observes. A chapter the author drafts and revises by hand, with no AI write, therefore has no record, and every word of it reads `unknown` for good.

The maintainer ruled on all four in a walk on 2026-12-12.

## Decisions

### 1. Each record keeps a baseline text copy

Beside `provenance/<slug>.json`, the hooks keep `provenance/<slug>.last.md`: the chapter's prose as the last update left it. "Prose" means the text above an adopted book's prose boundary (ADR-0016), with CRLF and lone CR converted to LF, and nothing else changed.

Every comparison runs from this baseline to the current text. The record never reads `snapshots/`. For an overwrite, the baseline equals the batch's first snapshot after the same cut and line-ending conversion, so ADR-0032's intent holds: the record compares the chapter before and after each write.

The copy holds the chapter's own words, as snapshots already do. The privacy page says so, and says that deleting the folder resets the history.

### 2. Shell commands that name the chapters folder are watched from the first build

A `Bash` or `PowerShell` command whose text contains the chapters folder name followed by `/` or `\` is treated as a possible write to every chapter that already has a record. The `PreToolUse` hook reconciles those chapters before the command runs, and the `PostToolBatch` hook compares them afterwards.

A change made by a shell command alone counts as `unknown`, because the same command could be a restore such as `git checkout`. A shell change in the same batch as an AI `Write` or `Edit` to that chapter counts as AI. A shell write whose command never names the folder stays invisible; the proxy label names this limit.

### 3. A `SessionStart` hook seeds missing records

At session start, the plugin seeds a record for every top-level chapter that has none, with every paragraph `unknown`. Seeding never credits a first draft to anyone, because the hooks cannot tell an author's draft from text pasted in from an AI chat. Its value comes later: a seeded paragraph that the author rewrites reads `author`, which an unseeded chapter could never show.

This adds a third hook to the record, beyond the two ADR-0032 names. It ships as its own pull request after the engine, in the same release. Seeding writes only files that do not exist yet, so it never changes an existing record.

### 4. The folder name and the edit threshold stay

The folder stays `provenance/`, and the reader stays `ns-doctor --provenance`. The threshold that separates an edit from a rewrite stays at 0.5 of the word-level similarity the format page defines.

## Consequences

- The state folder gains one Markdown copy per recorded chapter. A book commits it with the rest of the state folder, so the copy is as private as the chapter itself.
- The `PreToolUse` hook gains work on shell commands that name the chapters folder: one comparison per recorded chapter. Commands that do not name the folder cost nothing.
- A chapter drafted by hand before the upgrade still reads `unknown` for the words that existed at seeding. The reader reports that share rather than hiding it.

## Risks

- **A script that builds chapter paths at run time escapes the shell rule.** The rule tests the command text, not what the command does. The proxy label says so, and the author still confirms every disclosure category (ADR-0032 Decision 2).
- **The baseline drifts from its record if a write is interrupted between the two files.** The hooks write the baseline first and the record second. A pair that disagrees is detected at the next update and reported as a gap, never guessed.

## Not decided here

- The paragraph matching rule, the hash, the gap reasons, and how the hooks pair a `PreToolUse` with its `PostToolBatch`. These are format detail that ADR-0032 delegated to the provenance specification. They live in the provenance format page, with fixture truth.
- The provenance column in `nfs-disclosure-report`. ADR-0032 Decision 6 already requires it; it ships as a separate pull request in the same release.
- A dedicated `ns-provenance` CLI. It waits for the ruling that would lift the hold on new `ns-*` CLIs.
