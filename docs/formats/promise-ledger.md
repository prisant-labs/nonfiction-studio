# Promise Ledger Format

**Purpose.** This is the normative grammar for `structure/promise-ledger.md`, the append-only ledger of what a book has promised its reader, and for the anchors that tie each promise to the chapter prose. `bin/ns-claims --promises` and the `promise_coverage` gate check parse against this document. The decision behind it is [ADR-0033 (promise ledger)](../adr/ADR-0033-promise-ledger.md).

Paths on this page use the default state folder, `_nonfiction-studio/`. A book can give that folder another name, recorded in `nonfiction-studio.json` at the book root; see [ADR-0015 (state folder name)](../adr/ADR-0015-state-folder-name.md).

## What the ledger is for

A non-fiction book makes promises: the introduction says what the reader will learn, and a chapter opening says that a later chapter will explain a mechanism. The ledger records each promise once, with the chapter it is due by. The prose marks where the promise is made and where it is paid. The engine then answers, for every promise, whether a later passage pays it by the time its due chapter is written.

The engine measures anchored structure, not argument quality. A `[pays:]` anchor placed on a weak sentence still counts as paid. Judging whether a payoff is adequate stays a reading task for `developmental-editor` in `nfs-read-through`, and it never changes the gate verdict.

## The ledger file

`structure/promise-ledger.md` holds one `### PROM-nnnn (handle)` entry for each promise. Only those headings and their bullet fields are parsed. Any other text, such as a title or a note, is a free preamble. The bullets normally follow the heading line directly. Blank lines between a heading and its first bullet are skipped, so an entry written with one still reads its fields. Once a field has been read, a blank line ends the entry, and a bullet below that blank line is not one of its fields.

```markdown
# Promise Ledger

### PROM-0001 (choosing the inputs)
- promise: The reader will learn how to choose the first sources for a learning network.
- due: 02-finding-your-network
- status: open
- added-by: author
- date: 2026-12-12
```

### ID format

`PROM-nnnn` is the prefix `PROM`, a hyphen, and a zero-padded four-digit number, starting at `0001`. IDs are never reused. The parenthesized handle is required and is a short human-readable label. A heading that does not match this pattern is ignored as preamble. The prefix is written in one constant in the code, `PROMISE_ID_PREFIX` in `hooks/lib/anchors.mjs`.

### Fields

| Field | Type | Required | Allowed values and notes |
|---|---|---|---|
| `promise` | string | required | One line: what the reader is owed, in the author's words |
| `due` | chapter slug | required | The chapter by which the payoff must arrive, named as the chapters folder names it, without `.md` |
| `status` | enum | required | `open` or `withdrawn`. A withdrawn entry is never deleted |
| `added-by` | name | required | `author`, or the name of the agent or skill that logged the entry |
| `date` | YYYY-MM-DD | required | Calendar date the entry was added |

A field the engine does not know is kept as written and ignored. The file is append-only. A `\r\n` line ending reads exactly as `\n`.

### There is no `paid` field

Paid is computed from the anchors and never stored. A `- paid: yes` line an author adds is an unknown field and changes nothing. A `status` outside `open` and `withdrawn`, including `paid`, makes the entry invalid. [ADR-0022 (source correction lifecycle)](../adr/ADR-0022-source-correction-lifecycle.md) found that a gate that trusts a stored status can drift from the text, and this design avoids that by construction.

### No scaffold file

A new book does not get an empty ledger. The file appears when the first promise is recorded. A book with no ledger gets exactly the gate report, exit codes and measurements it got before this check existed.

## The anchor family

The anchors are plain text in the chapter prose. One table, `ANCHOR_KINDS` in `hooks/lib/anchors.mjs`, defines every form, and both the scanner and the stylometry preprocessor read it.

| Kind | Target grammar | Status |
|---|---|---|
| `promise` | `PROM-nnnn` | Evaluated: the point where the promise is made |
| `pays` | `PROM-nnnn` | Evaluated: a passage that pays the promise |
| `see` | a chapter slug, `[A-Za-z0-9._-]+` | Reserved for a later restructure-impact feature: a cross-reference to another chapter |
| `defines` | a term handle, `[a-z0-9-]+` | Reserved for the same later feature: the passage that defines a term |

```markdown
Spend your first month as a learner, not a contributor. ... The inputs come first. [promise: PROM-0001]

Start with ten to fifteen sources: a mix of individuals ... that cover your question area. [pays: PROM-0001]
```

Grammar rules:

- The exact form is `[kind: target]`, with one space after the colon, as for `[claim: EV-nnnn]`. A malformed anchor is not an anchor.
- Place an anchor after the sentence's terminal punctuation, separated by one space. A line may carry several anchors and claim markers.
- The scanner takes any text and a file path and returns `{kind, target, file, line, column}` for each anchor, with a 1-based line and column.
- A reserved row is skipped by the scanner and by the stylometry preprocessor, so a reservation changes no current behavior. The `see` and `defines` forms are not evaluated or stripped until that feature turns them on.
- The claim family (`[claim:]`, `[quote:]`, `[UNVERIFIED]`, `[SOURCE-UNVERIFIABLE]`) stays on [the claim marker format page](claim-markers.md) and keeps its own regular expressions.
- The stylometry preprocessor strips the evaluated anchors, as it strips claim markers, so adding an anchor never moves a word count or a voice measurement. The marker-set version stays at 5.

An author removes the anchors before publication, as with claim markers.

## What the engine computes

### Book order and the written chapter

Book order is the code-point order of the chapter file names, which the gate and `ns-claims` already use. A position in the book is the chapter, then the line, then the column. Sorting never uses `localeCompare`, because its order depends on the ICU data in a Node build.

A chapter is written when its file exists and its prose, cut at the prose boundary, has at least 200 words by the plugin's one word counter. That is the same floor the zero-marker guard uses ([ADR-0020 (zero-marker guard)](../adr/ADR-0020-zero-marker-guard.md)). A scaffolded stub is therefore not written.

### States of a promise

| State | Rule | Finding? |
|---|---|---|
| `paid` | A promise anchor exists, and at least one `[pays:]` anchor for the same ID sits at a later position | No |
| `pending` | A promise anchor exists, no later payoff exists, and the `due` chapter is not written; or no promise anchor exists and the `due` chapter is not written | No. It is listed with its `due` slug and whether a file exists, so a mistyped slug stays visible |
| `unpaid` | A promise anchor exists, no later payoff exists, and the `due` chapter is written | Yes, at the promise anchor |
| `unanchored` | No promise anchor exists, and the `due` chapter is written | Yes, at the ledger heading |
| `withdrawn` | The entry's `status` is `withdrawn` | No. A withdrawn entry is excluded from every count except `withdrawn` |
| `invalid` | A required field is missing or empty, or `status` is outside its enum | Yes, at the ledger heading. The entry is not evaluated |

Several `[pays:]` anchors for one ID are legal, because a promise can be paid in parts. A book-level promise is anchored where the reader first meets it, usually chapter 1 or the introduction. `structure/thesis.md` is a planning file the reader never sees, so it is not an anchor site, and only chapters are scanned in this version.

A `due` slug that names no chapter never becomes due, so its promise stays pending. This is not a finding in this version.

### Finding types

Each finding carries a file and a 1-based line, and its type begins with `promise_coverage.`.

| Type | Raised when | Located at |
|---|---|---|
| `unpaid` | The unpaid state above | The promise anchor |
| `out-of-order` | A `[pays:]` anchor sits before the promise anchor for its ID. It never pays that promise | The `[pays:]` anchor |
| `orphan-promise` | A `[promise:]` anchor names an ID that is missing from the ledger, invalid, or withdrawn | The anchor |
| `orphan-payoff` | A `[pays:]` anchor names an ID that is missing, invalid or withdrawn, or whose promise is never anchored in a chapter | The anchor |
| `duplicate` | A second ledger heading reuses an ID (the first wins), or a second `[promise:]` anchor names the same ID (the first in book order is the promise) | The later heading or anchor |
| `unanchored` | The unanchored state above | The ledger heading |
| `invalid-entry` | A required field is missing or empty, or `status` is outside its enum | The ledger heading |

Findings sort by file, line, column, type and ID, by plain code-unit comparison.

### The number

Payoff coverage is paid divided by (paid + unpaid + unanchored), taken over open entries whose `due` chapter is written. It is 100 when that denominator is zero. Pending entries are counted separately and never lower the number. A promise that is paid early, while its `due` chapter is not yet written, is in the `paid` state and in the `paid` count, but it is not part of the number until its `due` chapter is written. The `counts` object carries the figures behind the number as `coveragePaid` and `coverageOf`.

### Chapter scope

Following [ADR-0025 (continuity chapter scope)](../adr/ADR-0025-continuity-chapter-scope.md), a run scoped to one chapter still reads every chapter. It keeps the findings located in that chapter, the unpaid and unanchored findings whose `due` is that chapter, and every ledger-file finding. Counts and the number stay whole-book.

### Totality

The parser and the evaluator never throw on any string input. Malformed text becomes an `invalid-entry` finding or is ignored as preamble. This is what keeps the Stop hook fail-open through this check.

## Consumed by

- [`ns-claims --promises`](../reference/cli/ns-claims.md): prints each finding and the pending promises, and exits 1 on findings.
- The `promise_coverage` check of [`ns-gate`](../reference/cli/ns-gate.md): warns by default, can block only under the double opt-in, and is absent from the report when the book has no ledger. See [the gate report format](gate-report.md).
- The stylometry preprocessor, which strips the evaluated anchors from the text it measures.
