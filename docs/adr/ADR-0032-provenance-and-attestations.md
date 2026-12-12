# ADR-0032: A Provenance Record, Typed Attestations, and a Permissions Log

**TL;DR:** D-10 (compliance layer) grows from an event log into three artifacts. First, hooks keep a per-chapter provenance record that says, paragraph by paragraph, whether the text came from an AI write or from the author, measured at every tool write. The existing snapshots cannot do this alone, because they keep only the state before a write and only the newest ten. Second, entries in `context/decisions.md` gain an optional `kind` field, so that only a human final pass confers `final`, while every entry authors have already written keeps working. Third, `research/permissions.md` holds a `PERM-nnnn` log that `publish-readiness` reads. Nothing here adds an `ns-*` CLI.

- Status: Accepted. The implementer drafted every decision below. The maintainer accepted the record as written on 2026-12-11.
- Date: 2026-12-11
- Related: D-10 (compliance layer is a feature, not a footnote), the canon decision this record amends. OPP-D02 (authorship provenance map) and OPP-D08 (claim risk tiering and permissions), the portfolio items it serves. [ADR-0027 (Wave 2 roster refresh)](ADR-0027-wave-2-roster-refresh.md), whose Decision 6 already requires four typed attestation records and says only the human final pass confers `final`; this record decides their grammar. [ADR-0030 (disclosure report)](ADR-0030-disclosure-report.md), whose proposal rule and author confirmation this record keeps. [ADR-0020 (zero-marker guard)](ADR-0020-zero-marker-guard.md), whose claim-free attestation this record types. [ADR-0031 (claim risk field)](ADR-0031-claim-risk-field.md), whose `quoted-material` value points at the permissions log.
- Decision: HOOKS KEEP AN INCREMENTAL, PARAGRAPH-LEVEL PROVENANCE RECORD PER CHAPTER, LABELED A PROXY AND READ THROUGH AN `ns-doctor` MODE; DECISION ENTRIES GAIN AN OPTIONAL `kind`, ONLY `final-pass` OR AN UNTYPED LEGACY ENTRY CONFERS `final`, AND THE THREE COMPLIANCE KINDS ARE BOOK-LEVEL; `research/permissions.md` HOLDS `PERM-nnnn` ENTRIES WHOSE CLEARING STATUSES ONLY THE AUTHOR SETS.

---

## Context

D-10 (compliance layer) promised an AI-use log, a disclosure report and a publish-readiness checklist. The log and the report have shipped. The canon amendment queue names two further parts of D-10: a provenance artifact and an attestation contract. OPP-D08 adds a third, a permissions log, and says D-10 absorbs it.

### Provenance

The AI-use log records events, not authorship. Its `scope` is set by tool: a chapter `Write` is `generated` and an `Edit` is `assisted`. ADR-0030's report therefore proposes a category per chapter and asks the author to confirm it. OPP-D02 proposes measuring authorship instead, paragraph by paragraph, "from the snapshot chains the plugin already writes."

The shipped snapshots cannot carry that alone, for three reasons.

- **A snapshot is a pre-write copy only.** The `PreToolUse` hook copies a chapter before each tool write. No copy of the state after the write exists.
- **The author's own edits fall between snapshots.** Two consecutive snapshots differ by the AI's write and by everything the author typed afterward, outside the tool. A diff of the pair cannot separate the two.
- **Only the newest ten survive.** The hook prunes each chapter's snapshots to ten, so the history of an active chapter is gone within a session.

KDP's definitions also matter here. Text an AI tool created stays AI-generated after substantial human edits. So a useful record must remember where a paragraph came from, not only who touched it last.

### Attestations

`isEligibleForFinal` in `hooks/lib/status-engine.mjs` accepts any valid entry whose `actor` is `author` and whose `links` name the chapter. ADR-0027 found that a permissions or sensitivity attestation linking a chapter would therefore confer `final` too. It required typed records and left their grammar to this step. The decisions parser keeps only four field names, `actor`, `decision`, `rationale` and `links`, and drops the rest.

## Decisions

### 1. Hooks keep an incremental provenance record

The record is one JSON file per chapter, `_nonfiction-studio/provenance/<chapter-slug>.json`. It lists the chapter's paragraphs in order, each with a content hash and a class. Two hooks maintain it, at the two moments the plugin can observe.

- **After a tool write** (`PostToolBatch`): the hook compares the chapter after the write with the snapshot `PreToolUse` took just before it. Paragraphs that did not change keep their class. Paragraphs the write added or rewrote take an AI origin. The hook then stores the post-write hashes, which is the copy the snapshots lack.
- **Before the next tool write** (`PreToolUse`): the hook compares the current chapter with the stored post-write hashes. Paragraphs that changed since then were edited outside the tool, by the author, and the hook records that before the AI's next write can blur it.

Each paragraph's class records its origin and its later edits: `ai`, `ai-edited-by-author`, `author`, `author-edited-by-ai`, or `unknown`. A paragraph that existed before the record began is `unknown`, and it stays `unknown` until it is rewritten. The edit-distance threshold that separates "edited" from "rewritten" belongs to the OPP-D02 spec, which must state its fixture truth.

The record follows the hook rules. A hook that fails to update it exits 0 and marks the chapter's record as having a gap, and the reader reports that gap rather than guessing. Retention is not a problem, because each update only needs the last stored state and the one snapshot just taken.

### 2. The record is a proxy, and the author still confirms

Everything that shows the record calls it a measured proxy for authorship, not ground truth. A record cannot see text the author pasted from an AI tool outside the plugin, and it cannot see a session without hooks. Its coverage follows the hooks, which run in the Claude Code CLI.

The disclosure report may show the record's fractions beside each chapter's proposal. The proposal rule from ADR-0030 stays, and the author still confirms every category. The record informs the author's answer and never replaces it.

### 3. A read-only `ns-doctor` mode, and no new CLI

OPP-D02 proposed a new `bin/ns-provenance`. The hold on new `ns-*` CLIs stays in force until the Cowork ruling. So the reader is a new read-only mode, `ns-doctor --provenance`, on the precedent of `--adopt-plan` under ADR-0016 (adopting an existing book) and `--ai-use` under ADR-0030. Its engine lives in `hooks/lib/`, so the hooks and the doctor share one implementation. Its `--json` output is byte-identical across runs and sorted by code point.

If the Cowork ruling lifts the hold, the OPP-D02 spec may propose a dedicated CLI, under the growth-policy test of ADR-0009 (apparatus CLI).

### 4. Decision entries gain an optional `kind`

A decision entry may carry `kind` with one of five values. The parser adds `kind` to its known fields.

| `kind` | Meaning | Scope | Confers `final` |
|---|---|---|---|
| `final-pass` | The author attests a human final pass of a chapter | One chapter, named in `links` | Yes |
| `claim-free` | The author attests that a chapter makes no factual claims (ADR-0020) | One chapter | No |
| `disclosure-stance` | The author confirms the book's AI disclosure | The book; `links` names `production/disclosure-report.md` | No |
| `permissions-reviewed` | The author has reviewed the permissions log | The book; `links` names `research/permissions.md` | No |
| `sensitivity-reviewed` | The author has reviewed sensitivity flags | The book | No |

The rules that keep existing books working:

- **An untyped entry behaves exactly as today.** An `author` entry with no `kind` that links a chapter still confers `final`. The phrase rule for claim-free attestations under ADR-0020 still applies to untyped entries.
- **A typed entry confers only what its kind says.** Only `final-pass` confers `final`. A `claim-free` entry clears the unmarked warning without the phrase.
- **An unknown `kind` confers nothing,** and the doctor reports it.
- **The three compliance kinds never name a chapter.** They link the book-level file they attest. The doctor reports one that names a chapter slug. This rule also protects older plugin versions: their parser drops `kind`, so a compliance entry that named a chapter would look like a final-pass attestation to them.

The compliance pull request adds a test that only `final-pass`, or an untyped legacy entry, makes a chapter eligible. It also adds a mutation proof that a `permissions-reviewed` entry linking a chapter does not.

### 5. A permissions log at `research/permissions.md`

The log holds one entry per item that may need a rights holder's permission: a long quotation, an epigraph, song lyrics, an image, an interview release. Each entry is `### PERM-nnnn (handle)` followed by a field list, on the pattern of the evidence log. The fields are what the item is, its type, the rights holder, the chapters that use it, any linked `EV-nnnn` entries, a status, and where the author keeps the grant.

The status is one of `needed`, `requested`, `granted` or `not-required`.

- **Only the author sets a clearing status.** `granted` and `not-required` are the author's statements. `research-librarian` may add a `needed` entry when it logs a `quoted-material` claim under ADR-0031, and no agent sets any other status.
- **`not-required` carries the author's reason.** Whether a use is fair use, or otherwise free of permission, is a legal judgment. The plugin never makes it. The log records the author's reason, and `publish-readiness` repeats it with the "not legal advice" disclaimer.
- **`publish-readiness` reads the log.** It lists every entry not `granted` or `not-required`, and it checks for a `permissions-reviewed` attestation.

### 6. Documents that change with the build

- New format pages for the provenance record and the permissions log. The decisions format page gains `kind` and its table.
- The AI-use log format page and the snapshots format page each point to the provenance record and say how they differ from it.
- The `research-librarian` agent file gains the `needed`-only rule. The `nfs-disclosure-report` skill gains the provenance column when the record exists.
- D-10 (compliance layer) gains a dated note pointing at this record.

## Consequences

- The disclosure report can show measured evidence beside each proposal, starting from the day a book upgrades.
- `publish-readiness` gets the three things ADR-0027 said it needs: typed attestations that cannot promote a chapter by accident, a permissions inventory, and a coverage figure it can quote.
- Two hooks gain work on every chapter write. The build must measure the added time on the sample book and keep both hooks fail-open.
- A new state folder, `_nonfiction-studio/provenance/`, appears. The doctor's layout checks and the privacy page must name it.

## Risks

- **The proxy is read as proof.** An author or a reader may treat an `author` fraction as a certificate. Every surface labels it a proxy, and the report keeps the author's confirmation as the answer.
- **History before the upgrade is unknown.** A book upgraded late has mostly `unknown` paragraphs, so early chapters gain little. The reader reports the `unknown` fraction rather than hiding it.
- **Paragraph matching misfires on heavy restructuring.** A paragraph split, merged or moved may lose its origin. The OPP-D02 spec must define the matching rule and test the split and merge cases against hand-computed fixture truth.
- **The hooks slow chapter writes.** Hashing paragraphs is cheap, but the diff runs on every write. The build records the measured cost.

## Not decided here

- **The edit-distance threshold and paragraph matching rule.** They belong to the OPP-D02 spec, with fixture truth.
- **A content fingerprint on verified claims.** [ADR-0022 (source correction lifecycle)](ADR-0022-source-correction-lifecycle.md) names it as the only way to catch a reworded claim. It stays a separate question for the provenance work.
- **The `SubagentStop` hook.** D-10 names it as a log writer. It is still unbuilt, and nothing here needs it.
- **Amendment queue item 8, the watcher split for D-23 (watchers).** It waits for the platform probe, as the Wave 2 plan says.
