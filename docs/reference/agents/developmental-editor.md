---
title: "developmental-editor agent reference"
description: "Reference for the developmental-editor agent - the whole-book structural reader that traces what a reader knows, believes, expects and is owed after each chapter, and writes a tiered report without editing the book"
audience: "non-engineer"
level: "beginner"
tags: ["agent", "drafting", "developmental-editing", "read-through", "structure", "report"]
---

# developmental-editor

The `developmental-editor` agent reads the whole book in chapter order, the way a reader meets it, and writes a report on how the book reads. It is a Wave 2 agent of the Drafting and Voice pillar, specified in S-04 (drafting and voice agents) and shaped by [ADR-0028 (whole-manuscript read-through)](../../adr/ADR-0028-whole-manuscript-read-through.md). It reports and never edits: the only file it writes is its own report under the state folder.

## Purpose

A reader who reaches chapter 7 has read chapters 1 to 6, so a book has to be judged in order. The `developmental-editor` reads every drafted chapter in that order and records, after each one, what the reader now knows, believes, expects and is owed. It shows where the energy rises and sags, and it names the first point where the book turns predictable. It then lists findings in three tiers, each tied to a file and a line.

The agent judges structure as a reader experiences it. It does not judge whether the thesis is right, and it does not judge sentences, voice or facts. Those belong to [line-editor](line-editor.md), to the voice check in [nfs-check-chapter](../skills/nfs-check-chapter.md), and to [fact-checker](fact-checker.md).

## At a glance

| Property | Value |
|---|---|
| Pillar | Drafting and Voice |
| Model | `opus` |
| Color | orange |
| Tools | `Read`, `Write` |
| Memory | none |

The `opus` model follows D-18 (in-plugin model routing). A whole-book reading judgment is the hardest reasoning the plugin asks of any agent, and an inherited model would make the quality of the read depend on whatever model the session happens to run. The orange color follows D-19 (colors by pillar). No memory is declared, because each run is meant to be independent, so that agreement between two runs means something.

## When it is invoked

The agent runs only when the [nfs-read-through](../skills/nfs-read-through.md) skill dispatches it. The dispatch brief carries one of three modes:

- `single` - the whole book fits in one read, and the agent writes `read-through.md`.
- `section <k> of <K>` - one consecutive section of a book above the size ceiling. The agent writes `section-NN.md`, which ends with a carry-forward state for the next section.
- `merge` - the agent reads every section file and writes `read-through.md`.

## Reads and writes

The agent reads only the files its brief names: the chapter files in the brief's order, the `structure/thesis.md`, `structure/outline.md` and `structure/chapter-list.md` files, and `context/audience.md`, each only when the brief lists it. In a later section pass it reads the previous section file, and in a merge pass it reads every section file. It never reads `research/`, the style profile or the brief.

It writes one file per dispatch, under the run's own folder in the state folder:

- `_nonfiction-studio/read-throughs/<run-id>/read-through.md` for a single or merge pass.
- `_nonfiction-studio/read-throughs/<run-id>/section-NN.md` for a section pass.

Some Claude Code versions refuse a subagent's write to certain report-like file names. If the Write tool refuses its file, the agent writes nothing else and returns the complete file content as its reply, and the skill saves that text unchanged at the same path.

The write guard is the one machine-enforced limit. Under [ADR-0007 (agent identity resolution)](../../adr/ADR-0007-agent-identity-resolution.md) and ADR-0028, the `PreToolUse` hook denies any write by this agent outside the state folder, so it can never write a chapter or `structure/outline.md`. The guard's granularity is a whole folder, so inside the state folder only the agent's own instructions stop it from touching `config.json`, `progress.json` or another run's folder. Narrowing the guard to the report subfolder is deferred to its own record.

## The report

The report is Markdown with these sections, in this order:

1. **Header** - the run id, the mode, the chapters in reading order with gaps and unregistered files marked, the bible files used, and, in a sectional run, a warning that findings across sections rest on carried state.
2. **Reader trace** - one block per chapter with five fixed headings: Knows, Believes, Expects, Is owed and Energy. Energy is rising, level or sagging, with the passages and the reason, and never a number.
3. **First predictability point** - the first location where a reader could predict the book's remaining moves, or "not reached".
4. **Findings** - Critical, Important and Minor, in book order within a tier. Each finding has a location, a tie, a reader consequence and a one-sentence direction.
5. **Outside this read** - observations that belong to another component, each naming it.
6. **Carry-forward state** - in section files only.

**The tiers.** A Critical finding is a broken promise, two incompatible statements that change what the reader believes, or a chapter that fails the core argument its outline entry gives it. An Important finding is a structural cost the reader pays without the book breaking, such as a retold anecdote or a sag that spans a section. A Minor finding is a local structural issue within one chapter.

**The tie rule.** A finding is measured against a quoted element of the thesis, an outline entry, a line of the audience file, an earlier passage named by file and line, or the reader-trace entry it changes. A finding with no tie is dropped.

## What it never does

- It never writes a chapter, the outline or any bible file, and it never produces replacement text. A finding's direction is one sentence.
- It never reads `research/`, judges whether a claim is true, or alters a claim marker. Factual doubt goes to "Outside this read", naming `nfs-fact-check`.
- It does not edit sentences or score voice. Those go to "Outside this read".
- It does not sweep for names, figures, dates and cross-references. That is the continuity check's job. It reports a contradiction between chapters only when the contradiction changes what the reader believes or breaks the argument.
- It reads only what the brief lists, and treats a file of an element the brief omits as absent.

## Related

- [ADR-0028 (whole-manuscript read-through)](../../adr/ADR-0028-whole-manuscript-read-through.md) - the design record for this agent and its skill.
- [ADR-0027 (Wave 2 roster refresh)](../../adr/ADR-0027-wave-2-roster-refresh.md) - makes this agent the first Wave 2 build and routes proposed changes through suggestion hunks.
- [nfs-read-through](../skills/nfs-read-through.md) - the skill that dispatches this agent.
- [line-editor](line-editor.md) - sentence-level polish, which follows once the structure is settled.
- [fact-checker](fact-checker.md) - claim verification, which this agent never performs.
- [developmental-editor worked example](developmental-editor.example.md) - a condensed, illustrative single-read dispatch.
