---
title: "ns-doctor CLI reference"
description: "Reference for the ns-doctor CLI - bible integrity validator and state-coherence checker"
audience: "non-engineer"
level: "beginner"
tags: ["cli", "doctor", "integrity", "schema", "coherence"]
---

# ns-doctor

Validates the book project's bible structure, schema versions, EV/SRC grammar, orphan
references, word-count coherence, snapshot naming, config shape, style-profile
structure and baseline consistency, ai-use-log chapter coverage, and provenance-record
readability. Exits 0 when the bible is clean; exits 1 when findings are present; exits 2 on schema migration required
or operational error.

## Purpose

`ns-doctor` is the bible integrity validator per S-07 (hooks and scripts). It is the
single-source word-counting authority (using the same tokenizer as `bin/ns-stylometry`
per the banked adjudication of 2026-07-18) and the only CLI that checks word-count
coherence between chapter files and `progress.json`. This coherence check is the
deterministic catch for the `unsourced-claim` fixture (an extra sentence raises the
chapter's word count above the value recorded in progress.json, triggering a named
finding before any model call).

## Invocation

```
ns-doctor [--check | --report] [--migrate] [--validate-packs] [--project=<dir>] [--json]
ns-doctor --adopt-plan [--chapters-dir=<name>] [--project=<dir>] [--json]
ns-doctor --ai-use [--project=<dir>] [--json]
ns-doctor --provenance [--project=<dir>] [--json | --html]
ns-doctor --publish-readiness [--project=<dir>] [--json]
```

## Windows invocation

Bare `ns-doctor` invocation fails in the Bash tool on Windows; the plugin
system does not add `bin/` to PATH (ADR-0005, bin PATH on Windows). Hook, skill,
and agent contexts must resolve the plugin root first, then invoke:

```
node "<plugin-root>/bin/ns-doctor" [--check | --report] [--migrate] [--validate-packs] [--adopt-plan] [--ai-use] [--provenance [--html]] [--publish-readiness] [--project=<dir>] [--json]
```

where `<plugin-root>` is the resolved plugin installation path. Direct
interactive invocation from a user's own shell can add `bin/` to PATH manually,
or use the same `node` plus full-path form.

## Flags

| Flag | Type | Description |
|---|---|---|
| `--check` | boolean | Run the full check inventory (default when no mode flag is supplied). |
| `--report` | boolean | Synonym for `--check` in v1; both run the same inventory. |
| `--migrate` | boolean | Check whether a migration is available for the current schema version; exits 0 with a nothing-to-migrate message when the schema is already current, exits 2 when migration is required (an incompatible version). |
| `--validate-packs` | boolean | Validate craft-model packs in `packs/`; exits 0 cleanly when no packs directory exists (Phase 2 feature). |
| `--adopt-plan` | boolean | Print the read-only adoption plan for the directory itself, without walking up; see "Adoption plan" below. Always prints JSON; `--json` is accepted and changes nothing. |
| `--ai-use` | boolean | Print the read-only AI-use summary: the log's records grouped by file, with a proposed disclosure category per chapter; see "AI-use summary" below. |
| `--provenance` | boolean | Print the read-only provenance summary: per chapter, the share of words in each provenance class, from the records the hooks keep; see "Provenance record" below. |
| `--publish-readiness` | boolean | Print the read-only publish-readiness summary: four sections, each `clear` or `open` with the reasons that keep it open; see "Publish readiness" below. |
| `--chapters-dir=<name>` | string | With `--adopt-plan`, list the chapters of that candidate folder instead of the one with the most Markdown files. A name that is not a candidate exits 2 and names the candidates. |
| `--project=<dir>` | string | Override the book root to `<dir>`. If omitted, walks up from the current directory looking for a book root: `context/` and `chapters/`, or a `nonfiction-studio.json` that names the book's chapters folder (an adopted book), with `meta.json` in the state folder (`_nonfiction-studio/`, or the name recorded in `nonfiction-studio.json`). |
| `--json` | boolean | Emit the full result as JSON to stdout. |
| `--html` | boolean | With `--provenance`, print the summary as one self-contained HTML page instead; see "The provenance view (`--html`)" below. Any other use, or `--html` with `--json`, exits 2. |

## Exit taxonomy

| Exit code | Meaning |
|---|---|
| 0 | Pass - bible is valid, no findings |
| 1 | One or more findings (structure, schema, grammar, coherence, naming, or malformed ai-use-log line violations) |
| 2 | Migration required (schema_version mismatch), an unresolved state folder (see below), argument error, or operational failure |

### Unresolved state folder

When a book root has its bible folders but the engine cannot tell where its records are, `ns-doctor` runs no checks. It exits 2 and reports the problem in the normal report shape, as JSON with `--json` and as text without it. The checks cannot run until the folder is resolved, so this is never a pass. See [ADR-0015 (state folder name)](../../adr/ADR-0015-state-folder-name.md).

| `status` | Cause | Finding |
|---|---|---|
| `state-folder-unpointed` | A folder at the book root holds `meta.json` and `progress.json`, but neither the default name nor `nonfiction-studio.json` points to it; for example, the legacy `.studio/` of a book created before ADR-0015 | One `state.unpointed-folder` finding per such folder, with the folder as its `path` |
| `state-pointer-invalid` | `nonfiction-studio.json` is unreadable or malformed, names an invalid folder, or names a folder without `meta.json` | One `state.pointer-invalid` finding, with `nonfiction-studio.json` as its `path` |

The `nfs-doctor` skill reads these findings to offer its `migrate` fix, or to describe the pointer repair.

## Check inventory

`ns-doctor` runs fifteen checks in order. In an adopted book ([ADR-0016 (adopting an existing book)](../../adr/ADR-0016-adopting-an-existing-book.md)), each element the book has not adopted is first reported as an `element-not-adopted` notice, never a finding, with the element in its `element` field and the way to adopt it in its message. The doctor then reads none of that element's files: the bible paths in check 1 are required only for adopted elements, checks 4 to 7 and check 14 run only once `claims` is adopted, check 11 only once `style` is, and check 15 only once `brief` is. An adopted book's chapters are those in the folder its pointer names, and every chapter read measures prose only, cut at `config.json`'s `prose.ends_at_heading` when the book sets one.

1. **Bible structure** - all scaffold-mandated paths are present (progress.json, config.json, evidence-log.md, etc.)
2. **progress.json schema** - validated against `templates/book-scaffold/_nonfiction-studio/progress.schema.json`; missing or wrong-typed required fields are named findings
3. **meta.json and config.json shape** - required fields and enum values; unknown fields tolerated per S-08 Rule 2. An `adoption` object, when present, must hold a `YYYY-MM-DD` `date`, a state of `adopted` or `not-adopted` for each of the five elements with `chapters` always `adopted`, and well-formed `shared_folders` entries; the adoption reader fails closed, so this check is what makes a malformed record visible. In `config.json`, `gate.checks.claim_coverage.routine_mode`, when present, must be `warn` or `block` ([ADR-0031 (claim risk field)](../../adr/ADR-0031-claim-risk-field.md)); the gate ignores any other value, so no claim is tiered
4. **EV grammar** - every evidence entry has required fields with valid enum values. An optional `risk` value outside the five in [the evidence-log format](../../formats/evidence-log.md#risk-values) is part of an `ev-grammar.malformed-entry` finding. A `risk: routine` entry whose risk the author did not set is an `ev-risk.routine-not-author` finding, because only the author marks a claim routine ([ADR-0031 (claim risk field)](../../adr/ADR-0031-claim-risk-field.md)). Who set it is the entry's `risk-by`, or its `added-by` when `risk-by` is absent or blank ([ADR-0036 (publish readiness and risk-by)](../../adr/ADR-0036-publish-readiness-and-risk-by.md)); the message names the field it read. `ns-claims --by-risk` lists every entry by value
5. **SRC grammar** - every source entry has required fields with valid enum values
6. **Orphan claim markers** - chapter `[claim: EV-nnnn]` markers whose EV ID is absent from the ledger
7. **Orphan SRC references** - EV entries referencing SRC IDs not in sources.md, and vice versa. The first half shares its computation with `ns-gate`'s `claim_coverage` check, which warns when a scanned chapter cites such an entry ([ADR-0021 (orphan sources in the gate)](../../adr/ADR-0021-orphan-sources-in-the-gate.md))
8. **Word-count coherence** - chapter file word counts vs progress.json recorded values; names the chapter and both counts on mismatch
9. **Config coercion notice** - informational report when thesis_alignment is set to block (D-03 coerces it to warn at gate time), when quote_fidelity is set to block, and when `claim_coverage.routine_mode` is `block` under a check `mode` of `warn` (the gate clamps it to `warn`, per [ADR-0031 (claim risk field)](../../adr/ADR-0031-claim-risk-field.md)); never affects exit code
10. **Snapshot naming** - `_nonfiction-studio/snapshots/` files must match `<slug>.<YYYYMMDDTHHMMSS[mmm]Z>[-N].md`
11. **Style profile structure** - `context/style-profile.md` (F-CI-08, voice quality unchecked, deterministic half): a pre-capture stub (no `# Style profile` heading) is a NOTICE unless `config.json` already carries a stylometry baseline, in which case it is a finding; once populated, the seven required sections (`## Voice`, `## Diction`, `## Rhythm`, `## Do`, `## Do not`, `## Exemplars`, `## Baseline reference`) must be present and in order, the `Baseline reference` block's `vector`, `captured`, and `sample_count` fields must be present, `captured` and `sample_count` must agree with `config.json`'s stylometry baseline when one exists, and every `Exemplars` path must resolve relative to the book root
12. **ai-use-log coverage** - `_nonfiction-studio/ai-use-log.jsonl` (Task 5, Wave 1 exit: chat compliance parity), parsed tolerantly (blank lines are fine; a non-blank line that fails to parse as JSON is a named finding, naming its line number - the one place this checker does not silently discard a partial line the way other readers do). Per `chapters/*.md` file: a filesystem mtime newer than the newest record whose `targets` array names it, or no covering record at all, is an "uncovered writing window" NOTICE (never a finding). The report always states the coverage fraction: `ai-use-log covers N of M chapters with writes`, where `M` is chapters on disk and `N` is chapters with at least one covering record by presence, independent of mtime. A fresh git checkout stamps every file's mtime to checkout time, which postdates any committed log record, so the uncovered-writing-window notice can legitimately fire even on a fully, currently-covered book.

13. **Provenance records** - each `<slug>.json` in the state folder's `provenance/` folder must parse as a provenance record of the current record version ([ADR-0032 (provenance and attestations)](../../adr/ADR-0032-provenance-and-attestations.md)); an unreadable record is a `provenance.unreadable` finding naming the file. The check reads no chapter and runs no matching, and a book with no `provenance/` folder passes it. The next chapter write restarts an unreadable record, with every paragraph unknown and a `record-unreadable` gap, so the finding needs no repair by hand. The format is in [the provenance record format](../../formats/provenance.md).

14. **Permissions log grammar** - each `### PERM-nnnn (handle)` entry in `research/permissions.md` must have an `item`, a `type` and a `status`; the status must be one of `needed`, `requested`, `granted` or `not-required`; a `not-required` entry must carry the author's `reason`; and every item in `evidence` must be an `EV-nnnn` ID ([ADR-0032 (provenance and attestations)](../../adr/ADR-0032-provenance-and-attestations.md), Decision 5). Each malformed entry is one `perm-grammar.malformed-entry` finding that lists every problem. The check is grammar only: it never judges whether an item needs permission, and it does not test who set a status, because `added-by` records who logged an entry. A book with no log passes it. The format is in [the permissions log format](../../formats/permissions.md).

15. **Decision-log kinds** - each entry in `context/decisions.md` that carries a `kind` must use one of the five values in [the decisions format](../../formats/decisions.md#kinds); an unknown one is a `decision-kind.unknown` finding, because it confers nothing. An entry of one of the three book-level compliance kinds (`disclosure-stance`, `permissions-reviewed`, `sensitivity-reviewed`) whose `links` name a chapter slug is a `decision-kind.compliance-names-chapter` finding, because an older plugin that drops `kind` would read it as a final-pass attestation ([ADR-0032 (provenance and attestations)](../../adr/ADR-0032-provenance-and-attestations.md), Decision 4). An untyped entry is never a finding here.

Check 12 reads the log through `hooks/lib/ai-use-log.mjs`, the same module as `--ai-use` below, so the coverage sentence is computed once.

## AI-use summary (`--ai-use`)

`ns-doctor --ai-use` is the read-only summary that the [nfs-disclosure-report skill](../skills/nfs-disclosure-report.md) puts to the author, per [ADR-0030 (disclosure report)](../../adr/ADR-0030-disclosure-report.md). It reads the AI-use log and the chapter file listing, and writes nothing. It exits 0 with a summary, even when the log is missing or holds malformed lines, because the summary names both; it exits 2 only when no book is found. For a fixed tree and fixed file modification times, its output is byte-identical across runs: every list is sorted by code unit, and nothing in it reads the clock. The `modified_after_last_record` field does depend on modification times, which a fresh checkout resets.

A record is usable when it has a `targets` array and a `ts` that parses. Each usable record counts once for every distinct file it names, after backslashes become forward slashes.

| Field | Value |
|---|---|
| `check` | `"ai-use"` |
| `log` | `{ "path", "present", "records", "malformed_lines", "unusable_records", "untargeted_records" }`. `records` counts lines that parse as JSON; `malformed_lines` lists the 1-based numbers of those that do not; `unusable_records` counts parsed records with no usable `ts` or `targets`; `untargeted_records` counts usable records whose `targets` is empty |
| `coverage` | `{ "covered", "total", "message" }`, where `message` is check 12's sentence, `ai-use-log covers N of M chapters with writes` |
| `chapters` | One entry per `.md` file in the chapters folder, in code-unit order: `{ "path", "records", "scopes", "agents", "surfaces", "first_ts", "last_ts", "proposed", "modified_after_last_record" }`. `scopes` counts `generated`, `assisted`, `mechanical` and `other`; `first_ts` and `last_ts` are the record times as written, or `null` |
| `other_targets` | The same fields, without `modified_after_last_record`, for every other file the log names, in code-unit order of path, plus `on_disk` and `in_chapters_folder`. A path in the chapters folder that is not on disk is most likely a renamed or deleted chapter |

`proposed` is `ai-generated` when any record is `generated`, `ai-assisted` when records are `assisted` and none is `generated`, `mechanical-only` when every record is `mechanical`, and `no-record` when no usable record names the file. A `generated` record always wins, because Amazon KDP counts text an AI tool created as AI-generated even after human edits. The proposal is never a finding: the log assigns scope by tool, not by where the words came from, so the skill asks the author to confirm or correct each one.

Without `--json`, the mode prints one `[ai-use]` line for the log, the coverage sentence, one line per chapter and per other file with its proposal and counts, and a `NOTICE` line for each malformed line and for unusable or untargeted records.

## Provenance record (`--provenance`)

`ns-doctor --provenance` is the read-only summary of the provenance records that the hooks keep, per [ADR-0032 (provenance and attestations)](../../adr/ADR-0032-provenance-and-attestations.md) and [ADR-0034 (provenance record amendments)](../../adr/ADR-0034-provenance-record-amendments.md). For each chapter it reports what share of the words sits in each of the five provenance classes: `ai`, `ai-edited-by-author`, `author`, `author-edited-by-ai` and `unknown`. The record format, the matching rules and the classes are in [the provenance record format](../../formats/provenance.md).

The mode writes nothing. It reconciles each record against the chapter on disk in memory, the same way the next hook would, so a chapter edited outside the plugin since its last recorded write is reported as it now stands: its changed paragraphs count as `author`, or as `unknown` while a write is still pending. It exits 0 with a summary, even when the folder is missing or a record is unreadable, because the summary names both; it exits 2 only when no book is found. For a fixed tree, its output is byte-identical across runs.

Every summary leads with the same caveat: the fractions are a measured proxy for authorship, not ground truth. The record cannot see text pasted from an AI tool outside the plugin, a session without hooks, or a shell command that does not name the chapters folder.

| Field | Value |
|---|---|
| `check` | `"provenance"` |
| `proxy_notice` | The caveat above, as one sentence pair |
| `folder` | `{ "path", "present" }` for the state folder's `provenance/` folder |
| `book` | `{ "words", "by_class", "fractions", "chapters_without_record", "chapters_with_gaps" }`, summed over every chapter |
| `chapters` | One entry per `.md` file in the chapters folder, in code-unit order: `{ "path", "record", "paragraphs", "words", "by_class", "fractions", "unrecorded_changes", "pending", "gap_count", "gaps" }`. `record` is `present`, `absent` or `unreadable`; a chapter without a readable record counts every paragraph as `unknown`. `unrecorded_changes` counts the paragraphs on disk that match no recorded paragraph exactly: text changed or added since the last recorded write, most likely outside the plugin. `pending` is true while a chapter write is in flight |
| `orphans` | Records whose chapter file is no longer on disk, most likely a renamed or deleted chapter, in code-unit order |

`by_class` holds a word count for each of the five classes, and `fractions` holds each count divided by `words`, rounded to four decimal places. A chapter with no words has every fraction 0.

Without `--json`, the mode prints the caveat on a `[provenance]` line, then one line per chapter with its percentages, word count and record state, then a line for the whole book, then a `NOTICE` line for each unreadable record and each orphan.

### The provenance view (`--html`)

With `--html`, the mode prints the same summary as one HTML page, drawn by the shared view renderer ([ADR-0035 (view renderer)](../../adr/ADR-0035-view-renderer.md)). The page states the caveat first, in a box, before any number. It then shows tiles for the book's words, chapters without a record, chapters with gaps and orphan records, and a table with a row for the whole book and one per chapter. Each row gives the record state, the word count, a stacked bar of the five classes, the words and share of each class, and notes for an unreadable record, unrecorded changes, a pending write or gaps. Orphan records are listed below the table.

Every number on the page is a field of the `--json` summary, and each share is rounded the way the text form rounds it. The page shows paths, classes and counts only, never prose. Like every mode, `--html` writes nothing: save the page yourself, by convention in the state folder's `views/` folder.

```
node "<plugin-root>/bin/ns-doctor" --provenance --html > _nonfiction-studio/views/provenance.html
```

The page carries no script and no URL, its content security policy blocks every request, every path and gap reason is escaped, and its bytes are ASCII with LF line endings. The colors follow the light or dark preference, and every class also appears as a text label and a number.

## Publish readiness (`--publish-readiness`)

`ns-doctor --publish-readiness` is the read-only summary that the [nfs-publish-readiness skill](../skills/nfs-publish-readiness.md) puts to the author, per [ADR-0036 (publish readiness and risk-by)](../../adr/ADR-0036-publish-readiness-and-risk-by.md). It reads `context/decisions.md`, `production/disclosure-report.md`, `research/permissions.md`, `research/evidence-log.md` and the state folder's `progress.json`, and writes nothing. It exits 0 with a summary whatever the sections' states, because it is a report, not a check; it exits 2 only when no book is found. Nothing in it reads the clock or a file's modification time, so its JSON and its text are byte-identical across runs for a fixed tree, and every list is sorted by code unit.

| Field | Value |
|---|---|
| `check` | `"publish-readiness"` |
| `ready` | `true` only when every section is `clear` |
| `open_sections` | The names of the open sections, in code-unit order |
| `adoption` | `{ "brief", "claims" }`: whether the book has adopted each element. Sign-offs are read only with `brief`; the permissions log and the evidence log only with `claims` |
| `checklist` | `{ "path", "present" }` for `production/publish-checklist.md` |
| `sections` | `disclosure`, `permissions`, `sensitivity` and `final_pass`, each with `state` (`clear` or `open`) and `reasons`, a code-unit-sorted list of the reason codes below, plus the fields in the next table |

| Section | Fields |
|---|---|
| `disclosure` | `report` (`{ "path", "present", "prepared" }`, where `prepared` is the report's `Prepared` date or `null`), `attestation` (`{ "date", "label" }` of the newest sign-off, or `null`), `stale` |
| `permissions` | `log` (`{ "path", "present", "read" }`), `attestation`, `entries` (every entry: `id`, `handle`, `item`, `type`, `status`, `added_by`, `reason`, `open`), `open_entries` (IDs), `not_required` (`id`, `item`, `reason`, the reason exactly as written), `malformed` (`id`, `message`, as check 14 reports them), `may_need_entry` (`id`, `handle`, `claim` of each `quoted-material` evidence entry that no permissions entry links) |
| `sensitivity` | `attestation`, and `sensitivity_reader`, always `"not-run"`: the plugin has no sensitivity reader agent |
| `final_pass` | `chapters` (`slug`, `status`, `eligible`, from `progress.json`; `eligible` uses the promotion ceremony's own rule), `not_final` (slugs) |

The reason codes:

| Code | Section | Meaning |
|---|---|---|
| `no-report` | disclosure | `production/disclosure-report.md` does not exist |
| `report-undated` | disclosure | The report has no line that starts with `Prepared YYYY-MM-DD` |
| `attestation-stale` | disclosure | The newest `disclosure-stance` sign-off is dated before the report's `Prepared` date. The same day is not stale |
| `no-log` | permissions | `research/permissions.md` does not exist. A log with no entries is a log |
| `open-entries` | permissions | An entry's status is not `granted` or `not-required`, including a missing or invalid one |
| `malformed-entries` | permissions | Check 14 reports an entry |
| `claims-not-adopted` | permissions | The book has not adopted `claims`, so the log is not read |
| `no-attestation` | disclosure, permissions, sensitivity | No sign-off of the section's kind counts |
| `brief-not-adopted` | disclosure, permissions, sensitivity | The book has not adopted `brief`, so no sign-off is read |
| `no-progress` | final_pass | `progress.json` cannot be read |
| `no-chapters` | final_pass | `progress.json` lists no chapters |
| `chapters-not-final` | final_pass | A chapter's status is not `final` |

A sign-off counts only when the entry's `actor` is exactly `author`, its `actor`, `decision` and `rationale` are present, and its `kind` is exactly the section's kind. Among several, the latest heading date wins. The unlinked quotations in `may_need_entry` never add a reason: many quotations need no permission.

Without `--json`, the mode prints `[publish-readiness]` lines: whether the book is ready, then each section's state and reasons and its facts, including one line per permissions entry with its `added-by`, each `not-required` reason verbatim, and one line per chapter.

## Adoption plan (`--adopt-plan`)

`ns-doctor --adopt-plan` is the read-only plan that the `nfs-adopt` skill shows before it writes anything, per [ADR-0016 (adopting an existing book)](../../adr/ADR-0016-adopting-an-existing-book.md). It reads the one directory it is given (the current directory, or `--project`), never walks up to an enclosing book, and writes nothing. It exits 0 with a plan, and 2 when the directory cannot be read or `--chapters-dir` names no candidate. Its output is byte-identical across runs: every list is sorted by code unit, and nothing in it depends on the clock.

| Field | Value |
|---|---|
| `version` | `1` |
| `root` | The directory planned, with forward slashes |
| `book` | `null` when the directory is not itself a book root; otherwise `{ "root", "adopted" }` |
| `pointer` | `null` without `nonfiction-studio.json`; otherwise `{ "valid", "state_dir", "chapters_dir", "reason" }`, naming only the keys the file sets |
| `state_folders` | Folders at the root that hold both `meta.json` and `progress.json` |
| `chapters_candidates` | `{ "folder", "markdown_files" }` for each folder at the root that holds Markdown files directly and that a pointer could name, most files first |
| `chapters_folder` | The candidate the `chapters` list describes: the first candidate, or `--chapters-dir` |
| `chapters` | `{ "file", "slug", "title", "words", "words_whole_file" }` per chapter. `title` is the first level-1 heading, else derived from the slug; `words` is counted on prose with the proposed boundary, `words_whole_file` on the whole file |
| `prose_boundary` | `null`, or `{ "heading", "files_with_heading", "markdown_files" }`: the most common last level-2 heading, proposed when it ends more than half of the chapter files |
| `shared_folders` | `{ "folder", "author_files" }` for each bible folder (`context/`, `structure/`, `research/`, `production/`) that already holds files the plugin did not create |
| `ledger_candidates` | Files anywhere below the root, outside hidden and state folders, whose names contain `ledger` or `claim` |
| `title_candidate` | The first level-1 heading of the top-level `README.md`, or `null` |
| `git` | `null` outside a git working tree; otherwise `{ "work_tree": true, "uncommitted" }`, the number of changed paths under the directory |

## Output

Human-readable pass:

```
[doctor] pass: bible is valid, no issues found
```

Human-readable findings:

```
[doctor] 1 finding(s):
  chapters/02-finding-your-network.md [coherence.word-count-mismatch]: chapter 02-finding-your-network: progress.json records 462 words but the file contains 481 words (by stylometry tokenizer)
```

JSON output (with `--json`) follows the S-08 doctor-report shape with `check`, `schemaVersion`, `status`, `findings`, and `notices` fields.

## Example invocations

Run against the current book project:

```
ns-doctor --check
```

Run against a specific fixture, emitting JSON:

```
ns-doctor --check --project=examples/fixtures/unsourced-claim --json
```

Check migration status:

```
ns-doctor --migrate
```

## Relationship to other CLIs

`ns-doctor`'s word-count coherence check (`checkWordCountCoherence`) is exported and
also called by `bin/ns-gate` as the `state_coherence` check, ensuring one implementation
and two callers per TSK-029b (state-coherence gate check). The `nfs-doctor` skill (user-facing)
invokes `ns-doctor` interactively and formats its output for author consumption.

## See also

- [ns-gate CLI reference](./ns-gate.md) - orchestrator that includes the doctor's coherence check
- [ai-use-log.jsonl format reference](../../formats/ai-use-log.md) - the compliance-log grammar the ai-use-log coverage check (12) reads
- [nfs-doctor skill reference](../skills/nfs-doctor.md) - user-facing skill that invokes ns-doctor
- [nfs-disclosure-report skill reference](../skills/nfs-disclosure-report.md) - the skill that runs `ns-doctor --ai-use`
- [nfs-publish-readiness skill reference](../skills/nfs-publish-readiness.md) - the skill that runs `ns-doctor --publish-readiness`
