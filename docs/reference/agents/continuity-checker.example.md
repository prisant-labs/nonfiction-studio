---
title: "continuity-checker worked example"
description: "Condensed, illustrative transcript of one continuity-checker deep-mode dispatch over the sample book The Quiet Network - shows the brief and a reply that finds no discrepancy"
audience: "non-engineer"
level: "beginner"
tags: ["agent", "drafting", "continuity", "deep-mode", "example"]
---

# continuity-checker - worked example

This is a condensed transcript of one `continuity-checker` dispatch over the sample book "The Quiet Network" (see `examples/sample-book/`). The author typed `/nonfiction-studio:nfs-check-chapter 02-finding-your-network deep`, and the `nfs-check-chapter` skill made the dispatch under [ADR-0029 (nfs-check-chapter deep mode)](../../adr/ADR-0029-check-chapter-deep-mode.md).

**Provenance note.** This example is illustrative and condensed. It is not the output of a live run. The sample book has two drafted chapters, and they carry no discrepancy of the four kinds, so the reply below is the no-finding reply. The glossary entries quote real lines of the chapters, but the reply is the shape the agent is asked to produce, not what a model actually returned.

---

## The brief

The skill sends the agent a brief that carries, abbreviated here:

- Chapters folder `chapters`, and the target chapter `02-finding-your-network`.
- The other chapter files to compare against: `01-listening-before-speaking`.
- The whole `ns-scrub --mode=continuity --json` output for the chapter, which lists no cross-chapter naming finding.
- The statement that the `claims` element is adopted, so the agent may read `research/evidence-log.md`.
- The instruction to write no file except the agent's own memory.

The skill dispatched the agent because the book has at least two chapter files.

## The reply

The agent reads its memory, reads chapter 2 in full, reads chapter 1 to compare, and replies in the fixed shape. Nothing was found, so it uses the no-finding wording.

```
Continuity review: chapters/02-finding-your-network.md, against 1 other chapters
Memory: used
Claims category: checked

No discrepancies found beyond the engine's. Categories checked: figures,
timeline, cross-references, claims.

Glossary changes: added "roughly 150 individuals" (chapters/02-finding-your-network.md:19)
and "ten to fifteen sources" (chapters/02-finding-your-network.md:21); added "three to one"
listening-to-speaking ratio (chapters/01-listening-before-speaking.md:15). No entry removed.
```

The skill shows this text unchanged, under the heading "Judgment review (does not change the verdict)".

## Notes on the example

- The agent made its comparison against real text. Chapter 1 gives a ratio of three to one at line 15, and chapter 2 gives a limit of five new connections a week at line 27. The two figures describe different things, so they do not disagree.
- Neither chapter carries a date or a relative time reference, so the timeline category had nothing to compare. The agent still lists it as checked.
- Neither chapter points at the other, so no cross-reference could miss its target.
- Each claim marker in chapter 2 cites its own evidence entry, so no two passages state one claim in incompatible ways.
- When the agent does find a discrepancy, each finding names its category and gives a "Here" and a "There" location with a quotation from each. It proposes no correction.
- The agent wrote nothing to disk except its glossary in its own memory under `.claude/agent-memory/`.

## Related

- [continuity-checker](continuity-checker.md) - the agent reference page.
- [ADR-0029 (nfs-check-chapter deep mode)](../../adr/ADR-0029-check-chapter-deep-mode.md) - the design record.
- [nfs-check-chapter](../skills/nfs-check-chapter.md) - the skill that dispatches this agent.
- [voice-guardian worked example](voice-guardian.example.md) - the other deep-mode reviewer, on the same chapter.
