---
title: "voice-guardian worked example"
description: "Condensed, illustrative transcript of one voice-guardian deep-mode dispatch over the sample book The Quiet Network - shows the brief and the reply"
audience: "non-engineer"
level: "beginner"
tags: ["agent", "drafting", "voice", "deep-mode", "example"]
---

# voice-guardian - worked example

This is a condensed transcript of one `voice-guardian` dispatch over the sample book "The Quiet Network" (see `examples/sample-book/`). The author typed `/nonfiction-studio:nfs-check-chapter 02-finding-your-network deep`, and the `nfs-check-chapter` skill made the dispatch under [ADR-0029 (nfs-check-chapter deep mode)](../../adr/ADR-0029-check-chapter-deep-mode.md).

**Provenance note.** This example is illustrative and condensed. It is not the output of a live run. The quoted passages are real lines of the sample chapter, but the marker values, the likely causes and the directions are synthetic. They show the shape the agent is asked to produce, not what a model actually returned.

---

## The brief

The skill sends the agent a brief that carries, abbreviated here:

- Chapters folder `chapters`, and the chapter `02-finding-your-network`.
- The whole `ns-stylometry --json --explain` output for the chapter, with every marker ordered by distance from the baseline.
- The gate's voice verdict, `warn`, and its detail.
- Permission to read `context/style-profile.md`.
- The instruction to write no file except the agent's own memory.

The skill dispatched the agent because the `style` element is adopted, the gate ran its voice check, and the engine marked at least one marker as flagged.

## The reply

The agent reads its memory, reads the chapter, and replies in the fixed shape. This reply is shortened to three notes.

```
Voice review: chapters/02-finding-your-network.md
Gate voice verdict: warn - unchanged by this review
Memory: used

1. Fewer sentences speak to the reader directly (z = -2.9, 41% below baseline)
   Passage: chapters/02-finding-your-network.md:21 - "Professionals who curate their information sources report higher satisfaction with their learning outcomes than those who rely on algorithmic feeds."
   Likely cause: the research summaries in this part of the chapter describe groups of people in the third person, so the baseline's "you" is missing.
   Direction: Restate the finding as something the reader can do or has already felt. Keep the claim marker where it is.

2. More contractions than the baseline (z = 2.4, 33% above baseline)
   Passage: chapters/02-finding-your-network.md:33 - "It's still not finished, and I doubt it ever will be."
   Likely cause: the closing lines turn personal and conversational after a long run of formal summary.
   Direction: Match the contraction habit of the neighboring paragraphs, or let the shift stand if you meant it as a closing aside.

3. Longer words than the baseline (z = 2.1, 9% above baseline)
   Passage: chapters/02-finding-your-network.md:23 - "Weak-tie connections, contacts outside your immediate team or domain, provide more novel information than strong-tie connections in the same field."
   Likely cause: a technical phrase carried over from the research the claim rests on.

Book-wide: none
```

The skill shows this text unchanged, under the heading "Judgment review (does not change the verdict)". The gate's `warn` stands as the engine reported it.

## Notes on the example

- The worst marker, with the largest distance, has the fullest note. The marker below it takes three lines, and the last one takes two, as the agent is told to do.
- Each note ties to a marker the engine flagged. The agent adds no score and no opinion of its own.
- A direction describes a kind of change and carries no replacement text.
- The book-wide line reads "none" because the drafted book has only two chapters, and the agent needs a marker flagged in three or more chapters to name a pattern.
- The agent wrote nothing to disk except an updated line in its own memory under `.claude/agent-memory/`.

## Related

- [voice-guardian](voice-guardian.md) - the agent reference page.
- [ADR-0029 (nfs-check-chapter deep mode)](../../adr/ADR-0029-check-chapter-deep-mode.md) - the design record.
- [nfs-check-chapter](../skills/nfs-check-chapter.md) - the skill that dispatches this agent.
- [continuity-checker worked example](continuity-checker.example.md) - the other deep-mode reviewer, on the same chapter.
