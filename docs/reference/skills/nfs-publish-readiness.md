---
title: "nfs-publish-readiness skill reference"
description: "Reference for the nfs-publish-readiness skill - runs the pre-publication checklist from the read-only ns-doctor --publish-readiness summary, records the author's sign-offs as typed decision entries on a yes to each, and writes production/publish-checklist.md"
audience: "non-engineer"
level: "beginner"
tags: ["skill", "publish-readiness", "compliance", "permissions", "disclosure", "production"]
---

# nfs-publish-readiness

The `nfs-publish-readiness` skill runs the book's pre-publication checklist with you. It reports four sections, each `clear` or `open`: the disclosure stance, the permissions inventory, the sensitivity review and the human final pass. You sign off the sections you have reviewed, one entry at a time, and the skill writes a dated checklist to `production/publish-checklist.md`. It is the third part of the plugin's compliance layer, after the AI-use log and [nfs-disclosure-report](nfs-disclosure-report.md). It is designed in [ADR-0036 (publish readiness and risk-by)](../../adr/ADR-0036-publish-readiness-and-risk-by.md), and it invokes no agent.

## Purpose

Before a book is published, every compliance question the plugin knows about should have a dated answer from you. This skill lists each question, shows what the book's own files say about it, and names every question that is still open. A section you have not signed off stays open, and the skill never signs one off for you.

The checklist is not legal advice, and the plugin submits nothing to any platform.

## Invocation

```
/nonfiction-studio:nfs-publish-readiness
```

The skill takes no argument.

## How it works

1. **It reads the summary.** The skill runs `ns-doctor --publish-readiness`, which reads the book's files and computes each section's state. It writes nothing. See the [ns-doctor CLI reference](../cli/ns-doctor.md#publish-readiness---publish-readiness) for the fields.
2. **It shows you the four sections.** For each, it gives the state, what keeps it open in plain words, and the facts: the report's date, every permissions entry, the chapters not yet final.
3. **It offers your sign-offs, one at a time.** For each section you can sign off, it shows the exact entry it would add to `context/decisions.md` and asks one yes-or-no question. Only a yes to that question writes that entry.
4. **It reads the summary again** after any sign-off, so the checklist shows what the engine computed, not the skill's own count.
5. **It offers the checklist.** On your yes, it writes `production/publish-checklist.md`.

## When each section clears

| Section | Clears when | Your sign-off |
|---|---|---|
| Disclosure stance | `production/disclosure-report.md` exists with a `Prepared` date, and your newest `disclosure-stance` entry is dated that day or later | `kind: disclosure-stance`, linking the report |
| Permissions inventory | `research/permissions.md` exists, you have a `permissions-reviewed` entry, and every entry is `granted` or `not-required` and well formed | `kind: permissions-reviewed`, linking the log |
| Sensitivity review | You have a `sensitivity-reviewed` entry | `kind: sensitivity-reviewed`, linking nothing |
| Human final pass | Every chapter is `final` | None: this skill writes nothing for it |

A few rules follow from [ADR-0036 (publish readiness and risk-by)](../../adr/ADR-0036-publish-readiness-and-risk-by.md):

- **A sign-off records your review, not a clearance.** Signing off the permissions log while an entry is still `needed` keeps the section open. The section clears when the last entry is `granted` or `not-required`.
- **A stale disclosure sign-off is reported.** A `disclosure-stance` entry dated before the report's `Prepared` date covers an earlier report. Only dates are compared, never file times, because a fresh checkout resets those.
- **No log is not a cleared log.** A book with no `research/permissions.md` reports "no log kept". If nothing in your book needs permission, keep a log with no entries, and sign it off.
- **Only your entries count.** An entry counts as a sign-off only when its `actor` is `author` and its `kind` is exactly the section's kind. An entry an agent wrote attests nothing.
- **No sensitivity reader has run.** The plugin has no sensitivity reader agent, so the sensitivity section rests on your own review, and the checklist says so.

## The permissions section in detail

The skill lists every entry in the log, cleared or not, with who logged it. Only you set `granted` or `not-required`, and the plugin does not enforce that in code. This review is where you check it: when a cleared entry was logged by an agent, the skill asks whether you cleared it yourself.

Every `not-required` reason is repeated exactly as you wrote it, beside the statement that whether a use needs permission is a legal question the plugin does not answer.

The skill also lists, under "May need a permissions entry", each evidence entry marked `risk: quoted-material` that no permissions entry links. Many quotations need no permission, so this list never keeps the section open.

## What it writes and what it never writes

It writes, each only after your explicit yes:

- one entry per section you sign off, appended to `context/decisions.md`. The three kinds it writes are book-level: their `links` name the file they attest or nothing, never a chapter, so none of them can make a chapter `final` ([ADR-0032 (provenance and attestations)](../../adr/ADR-0032-provenance-and-attestations.md), Decision 4);
- `production/publish-checklist.md`, replacing an earlier checklist only after it says so. The [publish checklist format](../../formats/publish-checklist.md) describes the file.

It never writes a `final-pass` entry, a chapter status, a permissions entry, or an AI-use log record, and it submits nothing. A blanket answer such as "yes to all" writes nothing.

To make a chapter `final`, write a `final-pass` entry that names it, then change its status in the progress file yourself, in a separate step from any edit to the chapter. The [decisions file format](../../formats/decisions.md#promotion-attestation-shape) describes the rule.

## In an adopted book

The skill reads sign-offs only when the book has adopted the plugin's brief, because until then `context/decisions.md` is your own file. Without it, every section that needs a sign-off reports `brief-not-adopted`, and the skill writes no entry. It reads the permissions log only when the book has adopted the claims files, as `ns-doctor` does. See [ADR-0016 (adopting an existing book)](../../adr/ADR-0016-adopting-an-existing-book.md).

## Failure behavior

- **No book, or a bad state-folder pointer.** The skill stops, writes nothing, and names `/nonfiction-studio:nfs-doctor`.
- **You answer no, stop, or cannot be asked.** Nothing is written, and the skill says what was not written.
- **A write is refused, or the entry does not read back.** The skill stops writing and pastes the text into the conversation so you can save it.

## Related

- [ns-doctor CLI reference](../cli/ns-doctor.md) - the `--publish-readiness` summary this skill reads, and checks 14 and 15, which report malformed permissions entries and decision kinds
- [nfs-disclosure-report skill reference](nfs-disclosure-report.md) - writes the report the disclosure section reads
- [Permissions log format](../../formats/permissions.md) - the log the permissions section reads
- [Decisions file format](../../formats/decisions.md) - the typed entries this skill writes
- [Publish checklist format](../../formats/publish-checklist.md) - the file this skill writes
