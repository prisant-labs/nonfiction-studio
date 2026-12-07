---
title: "developmental-editor worked example"
description: "Condensed, illustrative transcript of one developmental-editor single-read dispatch over the sample book The Quiet Network - shows the brief, the reply, and an excerpt of the report"
audience: "non-engineer"
level: "beginner"
tags: ["agent", "drafting", "developmental-editing", "read-through", "example"]
---

# developmental-editor - worked example

This is a condensed transcript of one `developmental-editor` single-read dispatch over the sample book "The Quiet Network" (see `examples/sample-book/`). The dispatch is made by the `nfs-read-through` skill under [ADR-0028 (whole-manuscript read-through)](../../adr/ADR-0028-whole-manuscript-read-through.md).

**Provenance note.** This example is illustrative. It is not the output of a live run, and every finding in it is synthetic. The book's real state is two drafted chapters, `01-listening-before-speaking` and `02-finding-your-network`, and four chapters that `structure/chapter-list.md` lists but that are not yet written. The report excerpt below shows the shape the agent is asked to produce, not what a model actually returned.

---

## The brief

The skill sends the agent a brief that carries:

- Mode: `single`.
- Folders: state folder `_nonfiction-studio`, chapters folder `chapters`.
- Run folder: `_nonfiction-studio/read-throughs/20261207T120000Z/`, and the file to write, `read-through.md`.
- Order: chapters 01 and 02 as files; chapters 03 to 06 as gaps, each with its outline entry's heading.
- Bible file status: listed, so the agent may read them, `structure/thesis.md`, `structure/outline.md` and `structure/chapter-list.md`; absent, `context/audience.md`.
- Mode reason: 1,102 words against the 50,000-word ceiling, so one read.
- The sentence "Write no other file."

## The reply

The agent writes the report and replies in a few lines:

```
Wrote _nonfiction-studio/read-throughs/20261207T120000Z/read-through.md
Findings: Critical 0, Important 1, Minor 0
First predictability point: not reached
```

The skill then reads the file back, confirms it opens with `# Read-through`, and presents the counts and the path to the author.

## An excerpt of read-through.md

```
# Read-through: The Quiet Network

## Header
- Run: 20261207T120000Z
- Mode: single read - 1,102 words against the 50,000-word ceiling
- Order: 1. 01-listening-before-speaking.md; 2. 02-finding-your-network.md;
  3 to 6. gaps (03-your-curation-practice through 06-the-compounding-effect)
- Frame: thesis, outline and chapter list used; context/audience.md absent

## Reader trace
### 1. Listening Before Speaking
- Knows: that most newcomers broadcast before they understand the room
  (chapters/01-listening-before-speaking.md:12).
- Believes: that listening first speeds up trust.
- Expects: a method for choosing who to follow (the closing transition).
- Is owed: a way to tell when listening has gone on long enough
  (chapters/01-listening-before-speaking.md:27).
- Energy: level - the chapter holds one idea and develops it evenly.

## First predictability point
not reached

## Findings
### Critical
### Important
- I1. Location: chapters/02-finding-your-network.md:30. Tie: the reader-trace
  entry for chapter 1, Is owed. Reader consequence: the reader was promised a
  way to judge when to stop listening, and chapter 2 moves on to sources without
  returning to it. Direction: pay the promise in chapter 2 or release it
  explicitly in chapter 1.
### Minor

## Outside this read
- The wording of the closing paragraph of chapter 2 is loose - belongs to line-editor
```

Notes on the excerpt: the finding has all four parts, a location, a tie, the reader consequence and a one-sentence direction, and the direction carries no replacement text. The report quotes no more than a sentence of the chapters. Because chapters 03 to 06 are gaps, any finding that depended on them would be marked provisional.
