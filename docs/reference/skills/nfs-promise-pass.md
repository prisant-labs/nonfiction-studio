---
title: "nfs-promise-pass skill reference"
description: "Reference for the nfs-promise-pass skill - proposes promise-ledger entries from the thesis and the outline, then proposes anchors for the chapters, and writes only what the author confirms"
audience: "non-engineer"
level: "beginner"
tags: ["skill", "promise-ledger", "structure", "anchors", "gate"]
---

# nfs-promise-pass

The `nfs-promise-pass` skill helps you build and use the promise ledger, the list of what your book tells the reader it will deliver. It reads the ledger's current state, proposes new entries from your thesis and your outline, asks you to accept, edit or drop each one, appends the accepted entries to `structure/promise-ledger.md`, and then proposes where each promise is made and paid in the chapters. It is designed in [ADR-0033 (promise ledger)](../../adr/ADR-0033-promise-ledger.md), Decision 8. It invokes no agent.

## Purpose

A non-fiction book makes promises. The introduction says what the reader will learn, and a chapter opening says that a later chapter will explain a mechanism. A promise that is never paid is one of the commonest structural faults a developmental editor reports. The ledger records each promise once, with the chapter it is due by, and two small anchors in the prose mark where it is made and where it is paid. The engine behind `ns-claims --promises` and the gate's `promise_coverage` check then answers, for every promise, whether a later passage pays it.

This skill does the clerical work of that setup. You decide what the book promises and where. The skill only drafts the entries and the anchor positions for you to confirm.

## Invocation

```
/nonfiction-studio:nfs-promise-pass
```

The skill takes no argument. It needs the `structure` element. In an adopted book without it, the skill stops before it writes anything and names `/nonfiction-studio:nfs-adopt structure`.

## How it works

1. **It reads the current state.** The skill runs `ns-claims --promises --json`, which reads the ledger and the chapters and writes nothing. See [the ns-claims reference](../cli/ns-claims.md#promise-ledger) for the output. A book with no ledger yet reads as no entries yet.
2. **It proposes new entries.** The sources are the `## Promise to the reader` section of `structure/thesis.md`, and the `**Promise:**` and `**Payoff:**` fields of each chapter entry in `structure/outline.md`, which the [structure-architect agent](../agents/structure-architect.md) writes. Nothing else is a source. Each proposal gives the promise in one line, the chapter it is due by, and where it came from. A promise already in the ledger, withdrawn ones included, is never proposed again.
3. **It shows a numbered table and waits.** You answer in one line, accepting, editing or dropping each row. The skill writes nothing before that answer.
4. **It appends the accepted entries.** Each entry carries the five required fields, with `added-by: author` because you confirmed it, and today's date. The skill creates the file when it does not exist. It never rewrites or deletes an entry that is already there.
5. **It proposes anchors.** For each accepted entry it names a chapter file and a quoted sentence for the `[promise: PROM-nnnn]` anchor and another for the `[pays: PROM-nnnn]` anchor. You confirm each insertion separately. It inserts only the ones you confirmed, at the end of the sentence, and changes nothing else.
6. **It checks again.** The skill runs `ns-claims --promises` once more and reports in plain words what is paid, pending and unpaid, with the next step for each promise that is not paid.

## How IDs and due chapters are chosen

A new ID is numbered after the highest `PROM-nnnn` already in the ledger, counting withdrawn and invalid entries. IDs are never reused. The `PROM` prefix is fixed. A row you drop leaves its ID unused, and the rows you accept keep the IDs the table showed.

The `due` chapter is the chapter whose Payoff delivers the promise. The skill matches it against the real chapter files, and for a chapter you have not drafted yet, against its slug in `structure/chapter-list.md`. When no slug matches, the table shows `?` and asks you. A promise whose due chapter has no file yet stays pending, not unpaid, and every output shows its slug with "no file", so a mistyped slug stays visible.

## What anchors change

Anchors never change word counts, voice measurements or the provenance record. The stylometry preprocessor and the provenance record both strip them, as they strip claim markers, so adding an anchor never moves a measurement. The gate's `promise_coverage` check warns by default. It blocks only when the book sets that check's mode and the top-level `gate.mode` to `block`, and it is absent from the gate report when the book has no ledger. See [the promise ledger format](../../formats/promise-ledger.md) for the grammar.

One thing does record an insertion. The plugin's hook logs an edit that only places an anchor in the AI-use log as a `mechanical` record, because it changes no word of the chapter, so an anchor insertion appears there without counting as AI help with the text. The skill tells you this before the first insertion. The [nfs-disclosure-report skill](nfs-disclosure-report.md) still asks you to confirm every category, and an anchor adds no words.

You remove the anchors before publication, as you remove claim markers.

## What it writes and what it never writes

It writes `structure/promise-ledger.md`, only after your answer, and chapter files, only for an insertion you confirmed. It never writes a `paid` field, because paid is computed from the anchors and never stored. It never writes an entry to `context/decisions.md` or a chapter status.

The engine measures anchored structure, not argument quality. A `[pays:]` anchor placed on a weak sentence still counts as paid. To judge whether a payoff is good enough, use [nfs-read-through](nfs-read-through.md).

## Failure behavior

- **No book, a bad state-folder pointer, or no `structure` element.** The skill stops before any write and names the fix.
- **No ledger yet.** Not an error. Step 5 creates the file.
- **No promise in the thesis or the outline.** The skill writes nothing and names `/nonfiction-studio:nfs-outline`.
- **You stop, or the session cannot ask you.** Nothing is written. An entry recorded earlier in the run stays, and an insertion you did not confirm is never made.
- **An edit is refused, or its sentence is not found.** The skill says so and shows the text it would have written.

## Related

- [ns-claims CLI reference](../cli/ns-claims.md) - the `--promises` mode this skill reads and runs again
- [Promise ledger format](../../formats/promise-ledger.md) - the ledger, the anchors, the states and the finding types
- [nfs-outline skill reference](nfs-outline.md) - writes the thesis and the outline this skill proposes from
- [nfs-read-through skill reference](nfs-read-through.md) - judges whether a payoff is good enough
- [nfs-check-chapter skill reference](nfs-check-chapter.md) - runs the gate, including the `promise_coverage` check
