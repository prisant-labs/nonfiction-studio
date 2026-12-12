# ADR-0033: A Promise Ledger, Anchors in the Prose, and a `promise_coverage` Gate Check

**TL;DR:** A book may keep a promise ledger at `structure/promise-ledger.md`: one `### PROM-nnnn (handle)` entry for each thing the book tells the reader it will deliver, with the chapter it is due by. The prose marks where a promise is made with `[promise: PROM-nnnn]` and where it is paid with `[pays: PROM-nnnn]`. A pure engine computes which promises are paid from those anchors alone; the ledger never stores a `paid` status. The engine ships as `ns-claims --promises` and as a new gate check, `promise_coverage`, which warns by default and is absent from the report when a book has no ledger.

- Status: Accepted under the maintainer's 2026-12-12 walk rulings. Every decision below records a ruling the maintainer made on the promise-ledger spec's open questions in that walk, including the ID prefix, chosen in its third round.
- Date: 2026-12-12
- Related: D-03 (layered Stop gate) and D-05 (shipped CLIs), the canon decisions this record amends. OPP-D01 (promise ledger), the portfolio item it builds, with OPP-D15 (restructure impact analysis) reserved for later. [ADR-0009 (apparatus CLI)](ADR-0009-apparatus-cli.md), whose growth-policy test the engine passes. [ADR-0013 (wave 1 exit surfaces)](ADR-0013-wave-1-exit-surfaces.md), whose precedence chain the new check follows. [ADR-0022 (source correction lifecycle)](ADR-0022-source-correction-lifecycle.md), which found that a stored status drifts from the text. [ADR-0019 (Stop hook judgment layer)](ADR-0019-stop-hook-judgment-layer.md), which removed the thesis-alignment prompt. [ADR-0025 (continuity chapter scope)](ADR-0025-continuity-chapter-scope.md), whose chapter-scope rule the check follows.
- Decision: A `structure/promise-ledger.md` OF `PROM-nnnn` ENTRIES; `[promise:]` AND `[pays:]` ANCHORS IN THE PROSE; PAID IS COMPUTED FROM ANCHOR POSITIONS IN BOOK ORDER AND NEVER STORED; `ns-claims --promises` AND A `promise_coverage` CHECK THAT WARNS BY DEFAULT, MAY BLOCK ONLY UNDER THE DOUBLE OPT-IN, AND IS ABSENT WITHOUT A LEDGER; `[see:]` AND `[defines:]` RESERVED; NO NEW AGENT AND NO NEW CLI.

---

## Context

A non-fiction book makes promises: the introduction says what the reader will learn, a chapter opening says a later chapter will explain a mechanism. A promise that is never paid is one of the commonest structural faults a developmental editor reports. The outline already carries a Promise and a Payoff field per chapter, but nothing checks the manuscript against them.

`developmental-editor` (ADR-0028, whole-manuscript read-through) can judge whether a payoff is adequate. That is a reading task. Whether a payoff exists at all, and whether it comes after its promise, is a deterministic question that the gate can answer on every Stop.

Two existing patterns shape the design. The evidence log keeps claims in a ledger with stable IDs, and the prose carries `[claim: EV-nnnn]` markers. ADR-0022 found that a gate which trusts a stored status can drift from the text.

## Decisions

### 1. The ledger format

The ledger is `structure/promise-ledger.md`. Each entry is a `### PROM-nnnn (handle)` heading followed by bullet fields, in the evidence log's bullet grammar. `PROM` stands for "promise". The required fields are `promise` (one line, in the author's words), `due` (the chapter slug the payoff must arrive by), `status` (`open` or `withdrawn`), `added-by` and `date`. Unknown fields round-trip untouched.

The ledger is append-only. An ID is never reused, and a withdrawn entry is kept, never deleted. The prefix lives in one constant in the code.

A new book does not get an empty ledger. The file appears when the author, or the skill that follows the engine, records the first promise.

### 2. Paid is computed, never stored

The ledger has no `paid` field. A promise is paid when a `[pays:]` anchor for its ID sits at a later position in book order than its `[promise:]` anchor. A `paid` field, if an author adds one, changes nothing; a `status` outside `open` and `withdrawn` makes the entry invalid.

### 3. One anchor family, with two kinds reserved

One table in one module defines every `[kind: target]` form. `promise` and `pays` are evaluated now. `see` (a cross-reference to a chapter) and `defines` (the passage that defines a term) are reserved for OPP-D15. The scanner and the stylometry strip skip a reserved kind until a later record turns it on, so the reservation changes no current behaviour. The claim markers keep their own grammar and are not moved.

### 4. Book order and the written-chapter rule

Book order is the code-point sort of chapter file names, as the gate and `ns-claims` already order chapters. A chapter counts as written when its prose, cut at the prose boundary, has at least the 200-word floor the zero-marker guard already uses (ADR-0020). A stub is therefore not written, and a promise due in it stays pending, not unpaid.

A `due` slug that names no chapter file is not a finding in the first build. Its promise stays pending, and every output shows its slug with "no file", so a typo stays visible.

### 5. The check amends D-03 (layered Stop gate)

`promise_coverage` is deterministic, so it is not structurally coerced. Its default mode is `warn`. It can block only when the book sets this check's mode to `block` and the top-level `gate.mode` to `block`, the same double opt-in every check already needs.

When a book has no ledger, the check emits no entry at all, even when `--check` names it. The Stop hook passes an explicit list of every check, so this rule is what keeps a book without a ledger exactly as it is today.

A run scoped to one chapter follows ADR-0025: it reads every chapter, keeps the findings located in that chapter or due in it, and keeps the whole-book counts.

### 6. The engine is a mode of `ns-claims`, which amends D-05 (shipped CLIs)

Under the hold on new `ns-*` CLIs, an engine that passes the ADR-0009 growth-policy test ships as a mode of the existing CLI whose input and exit taxonomy fit it best. For the promise ledger that is `ns-claims`, which already resolves chapter anchors against a ledger and already has a second anchor mode, `--quotes`. D-05's count of shipped CLIs stays at nine.

`ns-claims --promises --json` is byte-identical across runs: it carries no timestamp.

### 7. Prose measurement ignores the anchors

The stylometry preprocessor strips the evaluated anchor kinds, as it strips claim markers, so a book's voice and word counts do not move when the author adds anchors. The marker-set version stays at 5.

### 8. No new agent; the skill follows separately

There is no `argument-auditor` agent. `developmental-editor` already reports what the reader is owed, and `structure-architect` already writes a Promise and a Payoff for each chapter. The engine and the gate check ship first. A main-loop skill that proposes ledger entries and anchors, and asks the author to confirm each one, ships in a second pull request.

### 9. The reserved `thesis_alignment` key stays untouched

The portfolio proposed demoting the thesis-alignment prompt to an interpreter of this check. ADR-0019 already removed that prompt, so there is nothing to demote, and the interpreter role belongs to `developmental-editor`.

## The ADR-0009 growth-policy test

| Question | Answer |
|---|---|
| Is correctness deterministic and machine-checkable? | Yes. Paid, unpaid and out-of-order are exact functions of anchor positions and ledger fields. |
| Must it run where no skill can reach? | Yes. The Stop hook runs the gate, and the gate runs this check. |
| Do two or more callers need the identical computation? | Yes. `ns-claims --promises` and the gate check share the engine. |

## Consequences

- A book that never creates a ledger sees no change: the same gate report, exit codes and measurements.
- An author who keeps a ledger gets a warning for each promise that is due and unpaid, located at the promise anchor, and a payoff-coverage figure.
- The anchors are plain text in the manuscript. An author removes them before publication, as with claim markers.

## Risks

- **A `[pays:]` anchor on a weak sentence still counts as paid.** The check measures anchored structure, not argument quality. Judging the payoff stays a reading task, and it never changes the gate verdict.
- **An adopted book whose chapter file names do not sort in reading order gets a wrong book order.** This is the known cost of reusing the existing order instead of parsing the outline.

## Amendment (2026-12-12): blank lines under an entry heading

The maintainer delegated this ruling on 2026-12-12, after the v0.7.0 cold-reader review found that a Markdown formatter puts a blank line under a heading, and the entry then read as having no fields.

The shared entry reader in `hooks/lib/ledger.mjs` now skips blank lines between an entry heading and its first field bullet. A blank line after the first bullet still ends the entry, and prose or another heading after the blank lines still leaves the entry with no fields. Writers keep the strict form, with the first bullet on the line under the heading.

The reader is shared, so the change also applies to `research/evidence-log.md` and `research/sources.md`. An evidence entry or source record that was written with a blank line under its heading used to read as empty and now reads its fields. On an existing book that can change a gate result, for example a claim that now resolves.

## Not decided here

- The evaluation of `[see:]` and `[defines:]`, a glossary format, and the restructure dry run. They belong to OPP-D15.
- A "paid late" finding for a payoff that arrives after its due chapter. Today that counts as paid.
- Showing payoff coverage in `ns-status` and the statusline.
