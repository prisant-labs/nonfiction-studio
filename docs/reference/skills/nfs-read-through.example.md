---
title: "nfs-read-through worked example"
description: "Condensed, illustrative session of the nfs-read-through skill over the sample book The Quiet Network - shows the reading order, the word count, the plan, the run id, the brief and the summary"
audience: "non-engineer"
level: "beginner"
tags: ["skill", "read-through", "developmental-editing", "example"]
---

# nfs-read-through - worked example

This is a condensed session of the `nfs-read-through` skill over the sample book "The Quiet Network" (see `examples/sample-book/`). It follows the flow in [ADR-0028 (whole-manuscript read-through)](../../adr/ADR-0028-whole-manuscript-read-through.md).

**Provenance note.** This example is illustrative. It is not the output of a live run, and every finding and every run id in it is synthetic. The committed book has two drafted chapters, and four more that `structure/chapter-list.md` lists as outlined.

---

## Step 1 - The reading order

`structure/chapter-list.md` exists, so the registry sets the order:

1. `01-listening-before-speaking.md`
2. `02-finding-your-network.md`
3. `03-your-curation-practice` - gap, with its outline entry
4. `04-making-connections` - gap, with its outline entry
5. `05-contributing-value` - gap, with its outline entry
6. `06-the-compounding-effect` - gap, with its outline entry

No chapter file is unregistered.

## Step 2 - The word count

The Node count over the two files that exist prints 546, 556 and a total of 1,102 words. That is far under the 50,000-word ceiling, so the plan is one read.

## Step 3 - The plan and the yes

> This is the plan. Order: the six chapters above, with chapters 3 to 6 as gaps. Size: 1,102 words against a 50,000-word ceiling, so one read. The agent runs on `opus` and reads every chapter, so this is the most expensive run the plugin offers. Shall I go ahead?

The author answers "yes".

## Step 4 - The run id

The skill prints `20261207T120000Z`, finds `_nonfiction-studio/read-throughs/20261207T120000Z` free, and finds no earlier run folder.

## Step 5 - The dispatch

The skill dispatches `developmental-editor` once, with the mode `single`, both resolved folder names, the run folder, the file to write (`read-through.md`), the ordered list with the four gaps and their outline headings, the status of each bible file (the three that exist, thesis, outline and chapter list, listed; the sample book has no audience file, so that one is absent), the word total against the 50,000-word ceiling, and the sentence "Write no other file."

## Step 7 - The summary

> Read-through written to `_nonfiction-studio/read-throughs/20261207T120000Z/read-through.md`. Critical 0, Important 1, Minor 0. First predictability point: not reached. Mode: one read. No earlier read-through exists to compare with. Next: run `/nonfiction-studio:nfs-check-chapter` on a chapter the report flags.

---

## A second scenario - a large book

This scenario is synthetic. A book of 92,000 words across 24 chapters is above the ceiling, so the skill plans three sections of consecutive chapters. It tells the author that a problem spanning two sections is caught only if the carried state recorded it. The author answers "yes". The skill dispatches the agent for section 1, then section 2, then section 3, each only after the previous section file exists, and then once more for the merge, which writes `read-through.md`.
