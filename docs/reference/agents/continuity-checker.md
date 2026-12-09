---
title: "continuity-checker agent reference"
description: "Reference for the continuity-checker agent - the deep-mode reviewer that compares one chapter with the rest of the book for figures, timelines, cross-references and claim phrasing the deterministic scan cannot see, and proposes no correction"
audience: "non-engineer"
level: "beginner"
tags: ["agent", "drafting", "continuity", "consistency", "deep-mode", "memory"]
---

# continuity-checker

The `continuity-checker` agent reads one chapter against the rest of the book and reports the inconsistencies that need reading to find. It is a Wave 2 agent of the Drafting and Voice pillar, specified in S-04 (drafting and voice agents) and shaped by [ADR-0029 (nfs-check-chapter deep mode)](../../adr/ADR-0029-check-chapter-deep-mode.md). It reports and never edits. It returns its findings as text and writes no report file.

## Purpose

The deterministic continuity scan already finds a name written two ways across chapters, per ADR-0025 (continuity chapter scope). The `continuity-checker` finds what that scan cannot. It looks for four kinds of discrepancy:

| Category | What counts |
|---|---|
| Figures | The same figure, statistic or count carries different values in two places |
| Timeline | A date, an age, a duration or a relative time reference such as "three years later" disagrees with another |
| Cross-references | A passage points at another chapter or section, and the target does not say what the passage claims |
| Claims | Two passages that cite the same evidence entry state the claim in incompatible ways |

The Claims category is checked only when the book has adopted the `claims` element. Each finding names its category, gives both locations as file and line, and quotes both passages. The agent proposes no correction and never says which side is right. The author decides.

## At a glance

| Property | Value |
|---|---|
| Pillar | Drafting and Voice |
| Model | `sonnet` |
| Color | orange |
| Tools | `Read`, plus the `Write` and `Edit` tools that `memory: project` adds |
| Memory | project |

The `sonnet` model follows D-18 (in-plugin model routing). The planning canon first gave this agent a cheaper model. ADR-0029 moved it to `sonnet` because the engine now does the mechanical matching, and what remains needs reading: noticing that a relative date contradicts an earlier one, or that a cross-reference points at a section that says something else. The orange color follows D-19 (colors by pillar).

## When it is invoked

The agent runs only when the [nfs-check-chapter](../skills/nfs-check-chapter.md) skill dispatches it in deep mode, after the gate has run and after the skill has run the continuity scan of `ns-scrub` for the chapter. The author asks for it with `/nonfiction-studio:nfs-check-chapter <chapter> deep`.

The skill skips the agent, and says why, when either of these holds:

- The book has fewer than two chapter files, because a continuity finding is a relation between chapters.
- The `ns-scrub` continuity run itself failed with an error.

When the gate itself fails with an error, no reviewer runs. When the gate blocks, the agent still runs. If the brief carries no continuity scan output, the agent checks nothing and says the engine output is missing.

## Reads and writes

The agent reads only what its brief provides:

- The `ns-scrub` continuity output.
- The target chapter, in full. A chapter longer than one read returns is read in consecutive parts.
- The other chapter files the brief lists, to compare against the target.
- `research/evidence-log.md`, only when the brief says the `claims` element is adopted. Otherwise the agent treats the file as absent, even when it exists.
- Its own memory.

The agent writes only its own memory, under `.claude/agent-memory/`. Claude Code adds the `Write` and `Edit` tools to any agent that declares `memory: project`, and those tools could also reach other files. So the `PreToolUse` write guard denies any write by this agent outside `.claude/agent-memory/`, per [ADR-0007 (agent identity resolution)](../../adr/ADR-0007-agent-identity-resolution.md) and ADR-0029. The agent can therefore never write a chapter, a bible file or the state folder.

The agent writes no report file. Its findings are its final reply, and the skill shows that text unchanged under the heading "Judgment review (does not change the verdict)".

## Process

1. **Check the brief.** The brief must name the chapters folder, the target chapter, the other chapter files and the engine output. If any is missing, the agent writes nothing and says what is missing.
2. **Read memory.** The agent loads the book's glossary of names, figures and dates, each with the chapter and line where it first appears.
3. **Read the target, then compare.** The agent lists the figures, dates, relative time references, cross-references and claim markers in the target chapter. It then reads the other chapters and confirms each comparison against the text before it reports anything.
4. **Report only what involves the target chapter.** One side of every finding must be in the target chapter. The agent does not repeat a finding the engine already made, and a difference the text itself explains, such as an updated figure, is not a finding.
5. **Update memory.** The agent adds the names, figures and dates it confirmed to the glossary, each with its first location, and corrects an entry the text shows was wrong.
6. **Reply** in the fixed shape described below.

## The reply

The reply opens with three header lines: the target chapter and the number of other chapters it was compared against, whether memory was used, and whether the Claims category was checked. Each numbered finding then carries its category, a "Here" location with a quotation, and a "There" location with a quotation. The reply ends with a line for glossary changes.

When the agent finds nothing, it says "No discrepancies found beyond the engine's" and lists the categories it checked. A chapter or part of a chapter that could not be read is named, and the reply says the comparison did not cover it. The [continuity-checker worked example](continuity-checker.example.md) shows the full shape.

## Memory

The agent declares `memory: project`, following D-09 (learning checker agents) and confirmed for plugin agents by [ADR-0004 (plugin agent memory)](../../adr/ADR-0004-plugin-agent-memory.md). Memory holds a glossary of the book's names, figures and dates. Each entry records the chapter and line where it first appears, so a later run can find the earlier statement without rereading every chapter.

The agent never removes a glossary entry without saying so in its reply. Memory is optional. The folder exists only while Claude Code's auto memory is on. If memory is not available, or a memory write is denied, the agent works without it, says so in one line of its reply, and finds each earlier statement by reading the chapters.

## What it never does

- It never writes a chapter, a bible file or the state folder. The write guard enforces this.
- It never proposes a correction, and never says which side of a discrepancy is right.
- It never ranks findings, judges prose quality or comments on voice. Voice belongs to [voice-guardian](voice-guardian.md) and the gate's voice check.
- It never reports a name or term written two ways, because the engine already does.
- It reads `research/evidence-log.md` only when the brief says the `claims` element is adopted.
- It never changes the gate verdict, which stays the engine's.
- It has no Bash, Glob, Grep or web tools. The skill runs the engine and passes the output in the brief.

## See also

- [ADR-0029 (nfs-check-chapter deep mode)](../../adr/ADR-0029-check-chapter-deep-mode.md) - the design record for this agent, its sibling and the skill's deep mode.
- [ADR-0027 (Wave 2 roster refresh)](../../adr/ADR-0027-wave-2-roster-refresh.md) - fixes the roster and the shape of deep mode.
- [nfs-check-chapter](../skills/nfs-check-chapter.md) - the skill that dispatches this agent.
- [voice-guardian](voice-guardian.md) - the other deep-mode reviewer, which explains voice markers.
- [continuity-checker worked example](continuity-checker.example.md) - a condensed, illustrative deep-mode dispatch.
