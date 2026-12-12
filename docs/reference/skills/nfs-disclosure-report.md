---
title: "nfs-disclosure-report skill reference"
description: "Reference for the nfs-disclosure-report skill - drafts the AI-use disclosure from the book's AI-use log, with every category confirmed by the author before production/disclosure-report.md is written"
audience: "non-engineer"
level: "beginner"
tags: ["skill", "disclosure", "compliance", "kdp", "ai-use-log", "production"]
---

# nfs-disclosure-report

The `nfs-disclosure-report` skill drafts the AI-use disclosure that Amazon KDP and similar platforms ask for. It reads the AI-use log the plugin keeps as you work, proposes a category for each chapter, asks you to confirm or correct every one, and then writes `production/disclosure-report.md`. It is a Wave 2 skill, designed in [ADR-0030 (disclosure report)](../../adr/ADR-0030-disclosure-report.md) under [ADR-0027 (Wave 2 roster refresh)](../../adr/ADR-0027-wave-2-roster-refresh.md). It invokes no agent.

## Purpose

KDP asks whether a book contains AI-generated content: text, images or translations that an AI tool created. It does not ask about AI-assisted content, meaning your own work that an AI tool edited or improved. Text an AI tool created counts as AI-generated even after you edit it heavily. This skill gathers what the plugin recorded about each chapter so that you can answer that question from evidence rather than memory.

The report is a draft for you. The skill never submits anything to a platform.

## Invocation

```
/nonfiction-studio:nfs-disclosure-report
```

The skill takes no argument.

## How it works

1. **It reads the summary.** The skill runs `ns-doctor --ai-use`, which groups the log's records by file and proposes a category per chapter. See the [ns-doctor CLI reference](../cli/ns-doctor.md#ai-use-summary---ai-use) for the fields. It also runs `ns-doctor --provenance`, which reads the provenance record that the hooks keep; see the [ns-doctor CLI reference](../cli/ns-doctor.md#provenance-record---provenance).
2. **It shows you a numbered table.** One row per chapter, then one per chapter path the log names that no longer exists (usually a renamed chapter, whose text may still be in the book), then one per front- or back-matter file under `production/` that the log names. Each row shows the records found, the agents that made them, and the proposed category. When the book has a provenance record, each chapter row also shows the measured share of its words in each class, such as `ai 39%, author 51%, unknown 10%`. Working files such as research notes are listed below the table, without a question.
3. **It asks once, in one line.** You confirm or correct each row, and you answer three questions the log cannot: whether an AI tool created any image, translated any text, or created any text the table does not cover.
4. **It writes the report** only when everything has an answer.

## How a category is proposed

| What the log shows for a file | Proposed category |
|---|---|
| Any record marked `generated` | AI-generated |
| Records marked `assisted`, none marked `generated` | AI-assisted |
| Only `mechanical` records, such as snapshots | No AI content |
| No record at all | No proposal: you choose |

The log marks a record by the tool used, not by where the words came from. A chapter file Claude wrote in one step is logged as generated, even if you dictated every word, and an edit is logged as assisted, even if it inserted new AI-written paragraphs. That is why every proposal needs your confirmation, and why a chapter with no record is never treated as free of AI use.

## The measured column

The provenance record measures, paragraph by paragraph, whether the words now in a chapter came from an AI write or from you ([ADR-0032 (provenance and attestations)](../../adr/ADR-0032-provenance-and-attestations.md)). The log says which tool wrote a file; the record says how much of the text that tool's writes still account for. The two can disagree, and both are shown so that you can answer with both in view.

The record is a measured proxy, not ground truth. It cannot see text pasted in from an AI tool outside the plugin, a session without the plugin's hooks, or a shell command that does not name the chapters folder. It starts on the day your book first ran a plugin version that keeps it, so older text reads `unknown`. A measured share never changes a proposal and never confirms a category: only your answer does. A row proposed as no AI content, or with no proposal, carries the note `measured AI text` when the record measures any AI-written words in it.

The column appears only when the book has a provenance record. If the record cannot be read, the skill says so and writes the report without the column.

## Answering

Answer in one line, for example:

```
ok, 3 none, images no, translations no, other-text no
```

- `ok` confirms every proposal that exists. It does not cover a row with no proposal, and it does not answer the three questions.
- A row number followed by `generated`, `assisted` or `none` sets that row.
- `images`, `translations` and `other-text` each need `yes` or `no`. After a `yes`, the skill asks what it covers, such as "the cover", and records your words.

For a row whose chapter path no longer exists, you can also say which chapter it became, such as `5 became 2`. The report records that.

Whatever is left unanswered is asked again. If you stop, nothing is written.

## What it writes and what it never writes

It writes one file, `production/disclosure-report.md`, and creates `production/` when the book has none. A rerun asks every question again and replaces the earlier report, after saying so.

The report holds:

- the plugin's standing statement that it is not legal advice;
- draft answers for the platform's questions on text, images and translations;
- a table of each file, its log records, the proposed category, the measured provenance when the book has a record, and your confirmed one;
- what the log could not see, including the coverage sentence from `ns-doctor`, files changed after their newest record, and log lines that could not be read;
- a link to KDP's current guidelines, with the date the plugin last checked them.

It never writes an AI-use log record, an entry in `context/decisions.md`, or a chapter status. Attesting a chapter `final` stays your own entry in the decisions file.

## What the log cannot see

The plugin's hook logs only writes to chapter files. So the log does not see text written anywhere else in the book, even by Claude, such as a preface in `production/front-matter.md`. Nor does it see text written in another tool, an edit made where no hook was running, an image, or a translation. The skill asks you about all of those directly, with the `other-text`, `images` and `translations` questions.

A chapter can show "modified after its newest record" for an innocent reason: a fresh clone or checkout stamps every file with the checkout time. It can also mean an edit the log missed. The report states which files carry the note, and you decide.

## In an adopted book

The log starts when the book is adopted, so text written before adoption has no record. Those chapters show no proposal, and you choose their category yourself.

## Failure behavior

- **No book, or a bad state-folder pointer.** The skill stops, writes nothing, and names `/nonfiction-studio:nfs-doctor`.
- **A missing or empty log.** The skill continues. Every chapter needs your answer, and the report says the log was missing or empty.
- **Malformed log lines.** The skill uses the lines that parse and names the others in the report.
- **The write is refused.** The skill pastes the report into the conversation so you can save it.

## Related

- [ns-doctor CLI reference](../cli/ns-doctor.md) - the `--ai-use` and `--provenance` summaries this skill reads, and check 12, which reports the same coverage sentence
- [Provenance record format](../../formats/provenance.md) - how the measured shares are computed
- [AI-use log format](../../formats/ai-use-log.md) - the log's fields and its writers
- [nfs-doctor skill reference](nfs-doctor.md) - for malformed log lines and other integrity problems
