---
title: "Keep track of your book"
description: "What Nonfiction Studio keeps track of beyond the chapters - the quality gate, the promise ledger and the provenance record - how to see each one, and how far to trust it"
audience: "non-engineer"
level: "intermediate"
tags: ["guide", "views", "provenance", "promises", "gate"]
---

# Keep track of your book

Besides your chapters, the studio keeps track of three things. The **quality gate** says whether each chapter is sound. The **promise ledger** says whether the book delivers what it told the reader it would. The **provenance record** measures which words came from the AI and which from you. Each one has a command that shows it, and two of them can draw an HTML page you open in a browser.

This guide goes deeper in four steps. Stop at any heading once you have what you need.

1. [In one minute](#in-one-minute): what each piece is for.
2. [Use it](#use-it): the commands, and where the pages go.
3. [How it fits together](#how-it-fits-together): what writes each piece, with diagrams.
4. [How far to trust it](#how-far-to-trust-it): what each piece can see, and what it cannot.

## In one minute

| Piece | The question it answers | Where it lives | How you see it |
|---|---|---|---|
| Quality gate | Is this chapter sound: voice, claims, overlap, and the rest? | `_nonfiction-studio/gate/` | `ns-status`, or the book board page from `ns-status --html` |
| Promise ledger | Did the book pay off what it promised the reader? | `structure/promise-ledger.md`, plus anchors in your chapters | `ns-claims --promises`, the promise map from `ns-claims --promises --html`, and the `promise_coverage` line in a gate report |
| Provenance record | Which words did the AI write, and which did you? | `_nonfiction-studio/provenance/` | `ns-doctor --provenance`, the provenance page from `ns-doctor --provenance --html`, and the disclosure report |

All three are plain files inside your book folder. None of them is sent anywhere. The provenance folder also keeps a copy of each chapter's prose, so if you commit or share `_nonfiction-studio/`, your chapters go with it; [the privacy page](../privacy.md) lists everything the state folder holds.

## Use it

You can ask Claude for any of these in plain words, for example "show me the book board as a page". The commands below are what Claude runs for you. They are not on your terminal's path, so typing `ns-status` in your own terminal fails. To run one yourself, type `node "<plugin-root>/bin/<name>"`, where `<plugin-root>` is the folder the plugin is installed in; the [ns-status CLI reference](../reference/cli/ns-status.md) shows the full form.

Each `--html` line below saves a page into `_nonfiction-studio/views/`. Create that folder first if it does not exist, or the save fails.

### See where the book stands

```
ns-status
ns-status --html > _nonfiction-studio/views/book-board.html
```

The first prints the board as a table: each chapter's status, words, drift, open claims and latest gate verdict. The [ns-status CLI reference](../reference/cli/ns-status.md) explains each column. The second prints the same board as one HTML page; open it in any browser. An example is in [docs/examples/views/book-board.html](../examples/views/book-board.html). It was drawn from a copy of the sample book after a short scripted session: you rewrote a paragraph, the assistant added one, and the assistant drafted a third chapter. So its numbers differ from the sample book as committed. On GitHub that link shows the page's source; download the file to see it drawn.

### Let routine gaps warn while serious ones block

By default the gate's claim check treats every open claim alike: one unsourced date stops a chapter as firmly as an unsourced allegation about a living person. You can tier it. Give each evidence entry in `research/evidence-log.md` a `risk` line, for example `- risk: routine` on a low-stakes date or `- risk: named-living-person` on a claim about someone. The [evidence-log format](../formats/evidence-log.md#risk-values) lists the five values. Then add one key to the claim check in `_nonfiction-studio/config.json`:

```json
"claim_coverage": { "enabled": true, "mode": "block", "routine_mode": "warn" }
```

Now an open claim on an entry you marked `routine` only warns, and every other open claim still blocks, including a claim on an entry with no `risk` line at all. The gate report names the split, for example `1 open claim(s) at block (named-living-person); 4 open routine claim(s) at warn`. A claim still blocks only once you also set the gate's own mode to `block`, as before.

Without the key, nothing changes, even if your entries carry `risk` lines. `routine_mode` can only soften: a value stricter than the check's own mode is lowered to it. Only you mark an entry `routine`, and when you do, add `- risk-by: author` on the next line. The research and fact-checking agents may add the other four values, but never `routine`, because that is the value that stops a gap from blocking. Each agent writes its own name in `risk-by` when it sets a value, so the log says who set each one.

To see every entry by its value, with who added it and which chapters cite it, run:

```
ns-claims --by-risk
```

Read the `routine` group: each entry there softens the gate once you set the key. `ns-doctor` reports a `routine` entry whose `risk-by` is not `author`, and a value that is not one of the five. When an entry has no `risk-by` line, it reads `added-by` instead. The [ns-claims CLI reference](../reference/cli/ns-claims.md#claims-by-risk) shows the full output.

### Log what may need permission

A long quotation, an epigraph, song lyrics, an image or an interview may need a rights holder's permission before the book is published. Keep one list of them in `research/permissions.md`, one entry per item:

```markdown
### PERM-0001 (epigraph, opening lines)
- item: Opening two sentences of the 1968 essay, 41 words
- type: epigraph
- holder: The author's estate
- chapters: 01-the-signal
- evidence: EV-0013
- status: needed
```

The status is one of `needed`, `requested`, `granted` or `not-required`. Move it along as you ask and hear back, and note in `grant` where you keep the grant. A `not-required` entry needs a `reason` line in your own words. Whether a use needs permission is a legal judgment, and the plugin never makes it: it keeps your reason and nothing more.

When the research agent logs a quotation with `risk: quoted-material`, it may add a `needed` entry for it. It never sets any other status. `ns-doctor` reports an entry that is missing a field, uses another status, or has no reason for `not-required`. The [permissions log format](../formats/permissions.md) defines every field. The file is optional, and a book without it sees no change.

Before you publish, `/nonfiction-studio:nfs-publish-readiness` reads this log. Its permissions section stays open while any entry is `needed` or `requested`, and it clears only when you add a `permissions-reviewed` sign-off as well. It lists every entry with who added it, so an entry an agent marked `granted` or `not-required` is in front of you before you sign. A `quoted-material` claim that no entry links is listed as one that may need an entry; it never fails the section. See the [nfs-publish-readiness skill reference](../reference/skills/nfs-publish-readiness.md).

### Keep your promises

A promise is something the book tells the reader it will deliver, such as "by the end you will be able to run a listening tour". The easiest way to start a ledger is `/nonfiction-studio:nfs-promise-pass`: it proposes entries from your thesis and outline, records only the ones you accept, and asks before it places each anchor. See the [nfs-promise-pass skill reference](../reference/skills/nfs-promise-pass.md). You can also write an entry in `structure/promise-ledger.md` yourself:

```
### PROM-0001 (listening tour)
- promise: By the end, the reader can plan and run a listening tour.
- due: 05-running-the-tour
- status: open
- added-by: author
- date: 2026-12-12
```

Write the heading exactly as shown: three `#`, the ID, and a short handle in parentheses. Put the bullets directly under it and keep them together. A blank line between the heading and the first bullet is fine, but a blank line between two bullets ends the entry, and the bullets after it are not read. A heading in any other form is not read as an entry. Either mistake shows up as a finding that names the ID as missing from the ledger, or the entry as missing a field. `due` is the file name of the chapter that should deliver the promise, without `.md`. A mistyped name is not reported as an error: the promise stays pending, and the pending list marks it `(no file)`.

Then mark the prose. Put `[promise: PROM-0001]` where the book makes the promise, and `[pays: PROM-0001]` where it delivers. The ledger never stores whether a promise is paid. The studio works it out from where the two anchors sit. The anchors never change a word count or a voice measurement, but they stay in your chapter files until you remove them, so take them out before publication.

```
ns-claims --promises
ns-claims --promises --html > _nonfiction-studio/views/promise-map.html
```

The first lists any problems, then the payoff coverage and the promises still pending. On a small test book with one unpaid and one pending promise, it prints:

```
chapters/01-listening-before-speaking.md:19 [promise_coverage.unpaid]: PROM-0001 (choosing the inputs) is promised here, its due chapter 02-finding-your-network is written, and no later [pays: PROM-0001] anchor exists
[promise_coverage] 1 finding(s); payoff coverage 0/1 (0.0%); 1 pending
  pending: PROM-0002 (the compounding effect) due 06-the-compounding-effect (no file)
```

Payoff coverage counts the paid promises among those whose due chapter is written. The command exits with code 1 whenever it finds a problem, even when it also prints the page, so a failure message from it may only mean a promise is unpaid.

The second draws the promise map: one column per chapter, one lane per promise, and a line from where each promise is made to where it is paid, solid when paid and dashed when not. An example, drawn from a small test book because the sample book keeps no promise ledger, is in [docs/examples/views/promise-map.html](../examples/views/promise-map.html).

Each promise is in one of six states:

| State | Meaning |
|---|---|
| `paid` | A `[pays:]` anchor comes after its `[promise:]` anchor in book order. |
| `pending` | The chapter it is due in is not written yet: it has no file, or fewer than 200 words. |
| `unpaid` | Its due chapter is written, and no payoff follows the promise. |
| `unanchored` | Its due chapter is written, but the prose has no `[promise:]` anchor for it. |
| `withdrawn` | You withdrew it. The entry stays in the ledger, and its ID is never reused. |
| `invalid` | The entry is missing a required field, or its status is neither `open` nor `withdrawn`. |

Book order is the order of the chapter file names, compared character by character. Number your chapters with leading zeros (`01-`, `02-`, up to `10-` and beyond): without them, `10-` sorts before `2-`, and a payoff in chapter 10 would count as coming before a promise in chapter 2.

Only `unpaid`, `unanchored` and `invalid` are problems, along with a payoff that comes before its promise, an anchor whose ID is not in the ledger, and an ID used twice. The [promise ledger format](../formats/promise-ledger.md) defines each one. The gate's `promise_coverage` check reports the same thing at the end of a turn. It warns by default and never blocks unless you set both its own mode and the gate's mode to `block`. A book without a ledger sees no change at all.

In a book you adopted with `nfs-adopt`, the gate checks promises only after you adopt the structure element with `/nonfiction-studio:nfs-adopt structure`, which creates the `structure/` folder with your thesis, outline and chapter list. Until then a gate report lists `promise_coverage` as not adopted, although `ns-claims --promises` still reads a ledger you put in `structure/` yourself.

### See who wrote what

```
ns-doctor --provenance
ns-doctor --provenance --html > _nonfiction-studio/views/provenance.html
```

Both show, for the whole book and for each chapter, what share of the words falls in each of five classes:

| Class | On the page and in the disclosure report | Meaning |
|---|---|---|
| `ai` | ai | Text the assistant wrote with Claude Code's file tools. |
| `ai-edited-by-author` | ai, author-edited | Text the assistant wrote that you then edited, without rewriting it. |
| `author` | author | Text you wrote, or rewrote: you changed roughly half of a paragraph's words or more. |
| `author-edited-by-ai` | author, ai-edited | Your text that the assistant then edited. |
| `unknown` | unknown | Text whose origin the record cannot establish: text from before the record began, or text a shell command rewrote. Editing it does not change its class; only a rewrite does. |

A book with no record yet shows every word as `unknown` and says the record is absent. The record begins at the next session start, which seeds one for each chapter.

An example page, drawn from the same scripted copy of the sample book as the board, is in [docs/examples/views/provenance.html](../examples/views/provenance.html). The `nfs-disclosure-report` skill also shows these shares, in a `Measured` column beside each chapter's proposed disclosure category. Read the [nfs-disclosure-report skill reference](../reference/skills/nfs-disclosure-report.md) for how the column is worded.

### The pages are safe to open

Each HTML page is a single file with no script and no web address in it. Its content security policy forbids the browser from loading anything, so opening it makes no network request. The command prints the page and writes no file itself: you choose where to save it. A page is a snapshot, so run the command again to redraw it. The [ADR-0035 (view renderer)](../adr/ADR-0035-view-renderer.md) record explains these rules.

## How it fits together

### What writes each piece

The hooks are small programs that Claude Code runs at fixed moments, such as before and after a tool writes a file. They keep the provenance record and run the gate. The three commands in this guide only read your files.

```mermaid
flowchart LR
  subgraph Session["A Claude Code session"]
    SS["Session start"] --> SEED["Seed a provenance record for each chapter without one"]
    PRE["Before a write"] --> MINE["Record your changes since the last write"]
    POST["After the writes"] --> REC["Update the provenance record"]
    STOP["End of a turn that wrote a chapter"] --> GATE["Run the quality gate"]
  end
  SEED --> PROV[("provenance/")]
  MINE --> PROV
  REC --> PROV
  GATE --> REPORTS[("gate/ reports")]
  LEDGER[("structure/promise-ledger.md")] --> GATE
  ANCHORS["[promise:] and [pays:] anchors in chapters"] --> GATE
```

### Who reads each piece

Every command computes from those files and prints JSON, text, or an HTML page. The page and the JSON come from the same computation, so a number on the page always equals the number in the JSON.

```mermaid
flowchart LR
  REPORTS[("gate/ reports")] --> STATUS["ns-status"]
  PROG[("progress.json")] --> STATUS
  PROV[("provenance/")] --> DOCTOR["ns-doctor --provenance"]
  LEDGER[("promise ledger and anchors")] --> CLAIMS["ns-claims --promises"]
  STATUS --> J1["--json"] & H1["--html: book board"]
  DOCTOR --> J2["--json"] & H2["--html: provenance view"]
  CLAIMS --> J3["--json"] & H3["--html: promise map"]
  DOCTOR --> DISC["nfs-disclosure-report: Measured column"]
```

### How one write is classified

When the assistant writes a chapter, two hooks bracket the write. The record compares the chapter against its last saved copy at both moments, so it can tell your edits apart from the assistant's.

```mermaid
sequenceDiagram
  participant You
  participant Pre as Before the write
  participant Tool as Write or Edit
  participant Post as After the writes
  participant Rec as provenance/
  You->>You: edit the chapter by hand
  Pre->>Rec: compare the chapter with its saved copy
  Note over Pre,Rec: changes found here are yours
  Tool->>Tool: the assistant writes the chapter
  Post->>Rec: compare again
  Note over Post,Rec: changes found here are the assistant's
  Post->>Rec: save the new copy and the classes
```

Paragraphs are matched by their words, so a paragraph keeps its history when it moves, splits or merges. A small change is an edit, and the paragraph keeps its origin. A change to roughly half of its words or more is a rewrite, and the paragraph takes the class of whoever rewrote it. The [provenance record format](../formats/provenance.md) gives the exact rules.

## How far to trust it

| Piece | What it can see | What it cannot see |
|---|---|---|
| Quality gate | Exactly what each check measures, the same way every time. A rerun on unchanged files gives the same verdict. | Whether an argument is persuasive or a chapter is good. The README's [What the gate does not check](../../README.md#what-the-gate-does-not-check) lists the rest. |
| Promise ledger | Whether a `[pays:]` anchor follows each `[promise:]` anchor in book order. | Whether the passage you marked really delivers. The anchor is your claim, and the ledger trusts it. |
| Provenance record | Every write the assistant makes through Claude Code's file tools while the plugin is on, and every change you make between those writes. | Text pasted from an AI tool outside the plugin, a session without the plugin's hooks, and a shell command that does not name the chapters folder. Text from before the record began is `unknown`, not yours. |

The provenance numbers are a **measured proxy for authorship, not ground truth**. Every output that shows them says so first. Use them to check a disclosure you are writing, not as the disclosure itself.

The pages draw only numbers the engines compute. They add no estimate, such as a word target, and no guess, such as a suggested place for a missing payoff.

For the reasoning behind each piece, read [ADR-0032 (provenance and attestations)](../adr/ADR-0032-provenance-and-attestations.md), [ADR-0033 (promise ledger)](../adr/ADR-0033-promise-ledger.md), [ADR-0034 (provenance record amendments)](../adr/ADR-0034-provenance-record-amendments.md) and [ADR-0035 (view renderer)](../adr/ADR-0035-view-renderer.md).
