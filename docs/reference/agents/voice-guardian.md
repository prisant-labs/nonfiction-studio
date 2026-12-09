---
title: "voice-guardian agent reference"
description: "Reference for the voice-guardian agent - the deep-mode reviewer that explains each voice marker ns-stylometry flagged for one chapter, with quoted passages and revision directions, and never scores or changes the gate verdict"
audience: "non-engineer"
level: "beginner"
tags: ["agent", "drafting", "voice", "stylometry", "deep-mode", "memory"]
---

# voice-guardian

The `voice-guardian` agent explains, in plain words, why the voice engine flagged a chapter. It is a Wave 2 agent of the Drafting and Voice pillar, specified in S-04 (drafting and voice agents) and shaped by [ADR-0029 (nfs-check-chapter deep mode)](../../adr/ADR-0029-check-chapter-deep-mode.md). It interprets the engine's numbers and never replaces them. It returns its findings as text and writes no report file.

## Purpose

The `ns-stylometry` engine measures a chapter's voice markers against the author's baseline. Its output is a list of numbers, and a number does not tell an author which sentence to change. The `voice-guardian` turns each flagged marker into a short note. Each note quotes the passage that drives the marker, names the marker in plain language, states a likely cause, and gives one or two revision directions.

A direction describes a kind of change. It never contains replacement text, because the author's voice is the thing being protected. The agent also never produces a score or a "feels off" judgment of its own. Every note ties to a marker the engine flagged.

## At a glance

| Property | Value |
|---|---|
| Pillar | Drafting and Voice |
| Model | `sonnet` |
| Color | orange |
| Tools | `Read`, plus the `Write` and `Edit` tools that `memory: project` adds |
| Memory | project |

The `sonnet` model follows D-18 (in-plugin model routing). Explaining a marker needs reading and judgment about a passage, which is more than a mechanical match. The orange color follows D-19 (colors by pillar). The dispatch carries no model override.

## When it is invoked

The agent runs only when the [nfs-check-chapter](../skills/nfs-check-chapter.md) skill dispatches it in deep mode, after the gate has run and after the skill has run `ns-stylometry` for the chapter. The author asks for it with `/nonfiction-studio:nfs-check-chapter <chapter> deep`.

The skill skips the agent, and says why, when any of these holds:

- The `style` element is not adopted.
- The gate did not run its voice check. This happens when the author has no voice baseline and the gate ran a reduced set of checks, or when the report's `stylometry` check is `skip`.
- The `ns-stylometry` output marks no marker as flagged.
- The `ns-stylometry` run itself failed with an error.

When the gate itself fails with an error, no reviewer runs. When the gate blocks, the agent still runs, because a block on one check says nothing about voice. If the brief carries no `ns-stylometry` output, the agent writes nothing and says the engine output is missing.

## Reads and writes

The agent reads only what its brief provides:

- The `ns-stylometry` output, which orders every marker by its distance from the baseline and marks each one flagged or not.
- The gate's voice verdict and its detail.
- The chapter file the brief names.
- `context/style-profile.md`, only when the brief says it may be read.
- Its own memory.

The agent writes only its own memory, under `.claude/agent-memory/`. Claude Code adds the `Write` and `Edit` tools to any agent that declares `memory: project`, and those tools could also reach other files. So the `PreToolUse` write guard denies any write by this agent outside `.claude/agent-memory/`, per [ADR-0007 (agent identity resolution)](../../adr/ADR-0007-agent-identity-resolution.md) and ADR-0029. The agent can therefore never write a chapter, a bible file or the state folder.

The agent writes no report file. Its findings are its final reply, and the skill shows that text unchanged under the heading "Judgment review (does not change the verdict)".

## Process

1. **Check the brief.** The brief must name the chapters folder, the chapter and the engine output. If any is missing, the agent writes nothing and says what is missing.
2. **Read memory.** The agent loads the book's drift history, which is the markers that flagged for each chapter and the date.
3. **Explain each flagged marker, worst first.** Markers come in the engine's order, largest distance first. The worst marker gets the fullest note. Each note below it takes two or three lines, and a marker with a small distance gets one line. The agent finds each marker's passage by reading the chapter. The engine's `explain.passage` word range belongs to one marker, the one with the largest distance, which may not be a flagged one, so the agent starts from it only when that marker is the one it is explaining.
4. **Add a book-wide note** when memory shows the same marker flagged in three or more chapters, including this one. A pattern across chapters usually points at the baseline or at a deliberate change of voice, and the author decides which.
5. **Update memory.** The agent records this chapter's flagged markers and today's date, replacing the chapter's earlier entry.
6. **Reply** in the fixed shape described below.

The engine's flagged mark is an advisory band that most markers of a passing chapter cross. That is why the agent orders its notes and keeps the lower ones short: eight notes of equal length would bury the one that matters.

## The reply

The reply opens with three header lines: the chapter path, the gate's voice verdict marked as unchanged by this review, and whether memory was used. Each numbered note then carries four parts: the marker in plain language with its z value and its percentage deviation from the baseline, the passage with its file and line and a quotation, a likely cause, and a direction. The reply ends with a book-wide line, which reads "none" when no pattern shows.

When the gate's voice verdict is `pass`, the agent adds one line saying the flags are advisory and the chapter passed. The [voice-guardian worked example](voice-guardian.example.md) shows the full shape.

## Memory

The agent declares `memory: project`, following D-09 (learning checker agents) and confirmed for plugin agents by [ADR-0004 (plugin agent memory)](../../adr/ADR-0004-plugin-agent-memory.md). Memory holds one short line for each chapter: the markers that flagged and the date. That history is what lets the agent notice a book-wide pattern.

Memory is optional. The folder exists only while Claude Code's auto memory is on. If memory is not available, or a memory write is denied, the agent works without it, says so in one line of its reply, and skips the book-wide note.

## What it never does

- It never scores a chapter or gives a rating of its own. Every note ties to a marker the engine flagged.
- It never changes the gate verdict. The engine decides pass, warn or block, and the agent never says a chapter should pass or block.
- It never writes replacement prose. A direction is one or two sentences about a kind of change.
- It never writes a chapter, a bible file or the state folder. The write guard enforces this.
- It reads `context/style-profile.md` only when the brief says it may, and treats the file as absent otherwise.
- It has no Bash, Glob, Grep or web tools. The skill runs the engine and passes the output in the brief.

## See also

- [ADR-0029 (nfs-check-chapter deep mode)](../../adr/ADR-0029-check-chapter-deep-mode.md) - the design record for this agent, its sibling and the skill's deep mode.
- [ADR-0027 (Wave 2 roster refresh)](../../adr/ADR-0027-wave-2-roster-refresh.md) - fixes the roster and the shape of deep mode.
- [nfs-check-chapter](../skills/nfs-check-chapter.md) - the skill that dispatches this agent.
- [continuity-checker](continuity-checker.md) - the other deep-mode reviewer, which looks across chapters.
- [voice-guardian worked example](voice-guardian.example.md) - a condensed, illustrative deep-mode dispatch.
