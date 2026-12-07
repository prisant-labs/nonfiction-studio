---
title: "nfs-read-through skill reference"
description: "Reference for the nfs-read-through skill - the whole-manuscript read that builds the reading order, plans one read or a sectional read, dispatches developmental-editor, and confirms the report it writes"
audience: "non-engineer"
level: "beginner"
tags: ["skill", "read-through", "developmental-editing", "structure", "report", "developmental-editor"]
---

# nfs-read-through

The `nfs-read-through` skill runs a whole-manuscript developmental read. It builds the order in which a reader meets the chapters, counts the words to choose between one read and a sectional read, shows the author the plan, and then dispatches the `developmental-editor` agent, which reads every drafted chapter in order and writes a report. It is a Wave 2 skill, designed in [ADR-0028 (whole-manuscript read-through)](../../adr/ADR-0028-whole-manuscript-read-through.md) under [ADR-0027 (Wave 2 roster refresh)](../../adr/ADR-0027-wave-2-roster-refresh.md). It writes nothing itself.

## Purpose

`nfs-read-through` answers the question "does the book hold together?" What a reader believes in chapter 7 depends on chapters 1 to 6, so only a whole-book read can report it. The report says what the reader knows, believes, expects and is owed after each chapter, where the energy sags, where the book first turns predictable, and which findings matter most, each tied to a file and a line.

A book that is only partly drafted still works. The skill reads every chapter file that exists, in order, and reports the gaps.

## Invocation

```
/nonfiction-studio:nfs-read-through
```

The skill takes no argument. It has no single-chapter mode in this version, because a one-chapter read carries no earlier reader state. For one chapter's pass-or-block verdict, use [nfs-check-chapter](nfs-check-chapter.md).

## Reading order

The skill builds the order before it dispatches anything.

- **With a chapter list.** When the `structure` element is adopted and `structure/chapter-list.md` exists, the order is the row order of that file. A row whose chapter file does not exist is a gap, and the skill passes the gap to the agent with its outline entry, so the agent can say what the reader is owed by a chapter not yet written.
- **Files the list does not name.** A chapter file the list does not name is read after the listed chapters, in plain code-unit order of file name, and the report marks it as unregistered.
- **Without a chapter list.** The order is every `.md` file in the chapters folder, in code-unit order of file name. That order is a guess, because file names are not always reading order. The skill shows it to the author and asks for a confirmation or a corrected order, which applies to this run only. It suggests adopting `structure`, whose chapter list records an order once.
- **When the outline disagrees.** The chapter list still sets the reading order. The agent reports the disagreement as a finding, because a reader meets the order of the files, not the order the outline planned.

## One read or sections

The skill counts the words of the chapter files it will read. At or under 50,000 words it plans one read. Above that it splits the book into consecutive sections, runs one reading pass per section, and then runs a merge pass. The ceiling is a conservative design default and not a statement about any model's context size. Tier B calibration should set its final value.

Each section pass writes its own file and ends with a carry-forward state: what the reader knows, believes, expects and is owed, a register of every anecdote, example and named figure told so far, and the energy trend. The next pass reads that file first, so a retold anecdote is still caught across a section boundary when the register recorded the first telling.

Before any dispatch the skill states the word total, the ceiling, the section count and the chapters in each section. It says plainly that a problem spanning two sections is caught only if the carried state recorded it. The author can answer "one read" to force a single read, or "sections" to force a sectional read under the ceiling. The skill dispatches only after a yes.

## Where the report goes

Each run keeps its own report at `_nonfiction-studio/read-throughs/<run-id>/read-through.md`. The run id is the UTC time the run started, in the form `YYYYMMDDTHHMMSSZ`, and a run folder is never reused: a collision adds `-2`, then `-3`. A sectional run also keeps `section-01.md`, `section-02.md` and so on in the same folder.

The agent writes these files itself. If Claude Code refuses the agent's write, the agent returns the file's content instead, and the skill saves it unchanged at the same path and says so. A read is never lost to a refused write.

Nothing prunes old runs. At the end of a run the skill names the previous run's report, so the author can compare the two. The report is not byte-identical from run to run, because a model's reading varies. The order inside the report is deterministic.

## What it writes and what it never writes

The skill itself writes no file. The `developmental-editor` agent writes the report files under the run's folder, and the write guard stops it from writing anywhere outside the state folder. Nothing in this flow writes a chapter or `structure/outline.md`. Proposed changes wait for the suggestion hunks of OPP-D06 (layered reversible revision), whose format does not exist yet.

## The AI-use log

The skill carries the shared compliance stanza, because it dispatches an agent. It appends no record, because it writes no bible content. The report files are working records, like the fact-check reports. On Claude Code, the `PostToolBatch` hook still logs each dispatch, with empty targets. See the [AI use log format](../../formats/ai-use-log.md).

## In an adopted book

The skill needs the `chapters` element and stops before any write if it is not adopted. It reads `structure/thesis.md`, `structure/outline.md` and `structure/chapter-list.md` only when `structure` is adopted, and `context/audience.md` only when `brief` is adopted. It never reads the `style` or `claims` files. It runs no `bin/` CLI, so it needs no plugin root.

## Related

- [ADR-0028 (whole-manuscript read-through)](../../adr/ADR-0028-whole-manuscript-read-through.md) - the design record.
- [developmental-editor](../agents/developmental-editor.md) - the agent this skill dispatches.
- [nfs-check-chapter](nfs-check-chapter.md) - the single-chapter gate.
- [nfs-fact-check](nfs-fact-check.md) - claim verification, which the read-through never performs.
- [nfs-read-through worked example](nfs-read-through.example.md) - a condensed, illustrative session.
