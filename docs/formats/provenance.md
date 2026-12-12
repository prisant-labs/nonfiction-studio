# Provenance record (`<state folder>/provenance/`)

The provenance record says, paragraph by paragraph, whether a chapter's text came from an AI write or from the author. Two hooks keep it at every tool write, a third seeds it at session start, and `ns-doctor --provenance` (or `ns-doctor --provenance --html` for the same summary as an HTML page) reads it. It is a **measured proxy for authorship, not ground truth**: it cannot see text pasted from an AI tool outside the plugin, a session without hooks, or a shell command that does not name the chapters folder.

Authority: [ADR-0032 (provenance and attestations)](../adr/ADR-0032-provenance-and-attestations.md), Decisions 1 to 3, as amended by [ADR-0034 (provenance record amendments)](../adr/ADR-0034-provenance-record-amendments.md). The engine is `hooks/lib/provenance.mjs`. The reader is described in [the ns-doctor reference](../reference/cli/ns-doctor.md#provenance-record---provenance).

## What it is for

The [AI-use log](ai-use-log.md) records events: which tool wrote which file, and when. It cannot say who wrote a given paragraph, because an author's own edits fall between tool writes. The [snapshots](snapshots.md) cannot say it either: they hold only the state before each write, and only the newest ten per chapter. The record fills that gap. The disclosure report can show its fractions beside each chapter's proposed category, and the author still confirms every category.

## Files

| File | Holds |
|---|---|
| `provenance/<slug>.json` | The record: one entry per current paragraph, with a hash, a word count and a class |
| `provenance/<slug>.last.md` | The baseline: the chapter's prose as the last update left it |

`<slug>` is the chapter file name without `.md`. Only `.md` files directly inside the chapters folder have records; nested files are skipped. Neither file names the chapter, so an author who renames a chapter can carry its record across by renaming both files.

The baseline is the chapter's prose after the prose boundary cut of an adopted book (ADR-0016, adopting an existing book), with CRLF and lone CR converted to LF, and nothing else changed. It holds the chapter's own words, as the snapshots do; see [the privacy page](../privacy.md).

Both files are written to a temporary name and renamed, the baseline first. While an update runs, the hook holds `provenance/<slug>.lock`, a directory, so two hook processes (two subagents writing at once) never interleave. A lock older than ten seconds is treated as abandoned.

## The record

```json
{
  "version": 1,
  "seq": 4,
  "pending": null,
  "gap_count": 1,
  "gaps": [{ "seq": 2, "reason": "pre-write-missed" }],
  "paragraphs": [
    { "hash": "3f9a0c11d2e4b6a8", "words": 52, "class": "ai-edited-by-author" }
  ]
}
```

The file is `JSON.stringify(record, null, 2)` plus a newline, with keys in exactly this order.

| Key | Meaning |
|---|---|
| `version` | Always `1`. Any other value makes the record unreadable |
| `seq` | Counts updates that changed `paragraphs` or `gaps`. It stands in for a timestamp, so the record holds no clock value |
| `pending` | `null` at rest. During a batch: `{ "calls": [{ "id", "agent", "kind" }] }`, the tool calls whose `PreToolUse` opened the update, in arrival order. `agent` is the subagent's `agent_id`, or empty for the main conversation; `kind` is `write` or `shell` |
| `gap_count` | How many gaps the record has ever had |
| `gaps` | The 20 most recent gaps, oldest first, each with the `seq` of the update that recorded it |
| `paragraphs` | The current paragraphs, in document order. Their hashes equal the hashes of the baseline's paragraphs |

**At rest, a record changes only when its classes, hashes or gaps change.** A batch that changes nothing, such as a failed edit or a shell command that only reads, leaves the record and the baseline byte-identical. This matters because the state folder is committed with the book.

## Paragraphs and hashes

- **Split.** A paragraph is a maximal run of lines that each contain a non-whitespace character. Headings, list blocks and front matter are paragraphs too; headings weigh zero words.
- **Normalize.** Replace the claim markers (`[claim: EV-nnnn]`, `[quote: EV-nnnn]`, `[UNVERIFIED]`, `[SOURCE-UNVERIFIABLE]`) and the evaluated promise anchors (`[promise: PROM-nnnn]`, `[pays: PROM-nnnn]`) with a space, apply Unicode NFC, and split on whitespace into tokens. Tokens compare exactly, so case and attached punctuation count.
- **Hash.** The first 16 lowercase hex characters of the SHA-256 of the tokens joined by single spaces.
- **Weight.** `words` is `countWords` of the paragraph, the same count the gate and the doctor use.

Line endings, trailing spaces, indentation and re-wrapping are editor behaviour, not authorship, so none of them changes a hash. Claim markers are apparatus: `fact-checker` swapping `[UNVERIFIED]` for `[claim: EV-0012]` must not turn an author's paragraph into an AI edit. The promise anchors of [the promise ledger format](promise-ledger.md) are apparatus too, so marking where a promise is paid never changes a paragraph's class. A reserved anchor kind, such as `[see:]`, is not removed until a later record turns it on.

## Edited or rewritten

For an old token sequence `a` and a new one `b`, with `L` their word-level longest common subsequence:

- similarity `sim(a, b) = 2L / (|a| + |b|)`;
- containment `cont(a in b) = L / |a|`.

A pair with `sim >= 0.5` is an **edit**: the paragraph keeps its origin. Below 0.5 it is a **rewrite**: the paragraph takes the origin of whoever changed it. Containment of at least 0.8 marks a split or a merge, for paragraphs of at least 5 tokens.

| Case | Old | New | sim | Result |
|---|---|---|---|---|
| Author edits an AI paragraph | "The better entry strategy is to listen before you post anything at all." | "The best entry strategy is to listen before you post anything." | 18/24 = 0.75 | edit |
| Author rewrites it | the same | "Listening first is how newcomers earn the right to speak." | 4/23 = 0.17 | rewrite |

## Matching, in four passes

Old paragraphs (the baseline, with their classes) are matched to new ones (the current text). Ties break by lower new index, then lower old index, so the result never depends on iteration order.

1. **Exact.** Equal hashes pair. A moved, unedited paragraph matches here at any position.
2. **Edit.** Among the still-unpaired paragraphs, every pair with `sim >= 0.5`, taken in descending similarity. A moved and edited paragraph matches here.
3. **Split.** A still-unpaired new paragraph of at least 5 tokens takes as its source the old paragraph that contains at least 80 percent of it.
4. **Merge.** A still-unpaired old paragraph of at least 5 tokens becomes an extra source of the new paragraph that contains at least 80 percent of it.

Each update may spend at most 4,000,000 LCS cells. A cheap bound skips pairs that cannot reach a threshold. If the budget runs out, the engine stops evaluating pairs, every still-unpaired new paragraph becomes `unknown`, and the record gains the gap `match-budget-exceeded`.

## Classes

A class is an origin (`ai`, `author` or `unknown`) plus a flag saying the other party edited it. Each update has one actor: `ai` (a recorded tool write), `author` (a change found before the next tool write), or `unknown` (a shell-only change, or a change across a gap).

| Prior class | AI edits | AI rewrites | Author edits | Author rewrites | Shell or gap edits | Shell or gap rewrites |
|---|---|---|---|---|---|---|
| (new paragraph) | - | `ai` | - | `author` | - | `unknown` |
| `ai` | `ai` | `ai` | `ai-edited-by-author` | `author` | `ai` | `unknown` |
| `ai-edited-by-author` | same | `ai` | same | `author` | same | `unknown` |
| `author` | `author-edited-by-ai` | `ai` | `author` | `author` | `author` | `unknown` |
| `author-edited-by-ai` | same | `ai` | same | `author` | same | `unknown` |
| `unknown` | `unknown` | `ai` | `unknown` | `author` | `unknown` | `unknown` |

A paragraph with several sources (a merge) takes the origin holding the most source words, ties going to `ai`, then `unknown`, then `author`. Its flag is set when any source was flagged, when the sources mix two known origins, or when the actor differs from the origin.

Each comparison runs against the last recorded state. An AI paragraph that the author edits a little at a time therefore stays `ai-edited-by-author`, even after every word has changed. That matches Amazon KDP's rule that AI-generated text stays AI-generated after edits. The mirror case, gradual AI edits to an author's paragraph, stays `author-edited-by-ai`; it is a known limit of the proxy.

## How the hooks keep it

**SessionStart, in a book,** seeds a record for every top-level chapter that has none, with every paragraph `unknown` and the baseline set to the current prose (ADR-0034 Decision 3). Seeding never credits a first draft to anyone, because the hooks cannot tell an author's draft from text pasted in from an AI chat. Its value comes later: a seeded paragraph that the author rewrites before the next AI write reads `author`, where a chapter first recorded at that write would read `unknown`. Seeding writes only a record that does not exist yet, checked again under the chapter's lock, so it never changes an existing or unreadable record. A baseline left behind without its record is replaced, because its pair is incomplete. It adds nothing to the hook's output, and a failure is logged to `logs/errors.jsonl` and never stops the session.

**PreToolUse, for a `Write` or `Edit` to a top-level chapter,** after every deny check and the snapshot:

1. If the record has a pending marker, the call joins it, and nothing else happens. A second write in one batch never reconciles.
2. Otherwise the hook compares the baseline with the current prose, with the actor `author`, and records the author's changes since the last update.
3. With no record (a chapter created during the session, or a book whose session started without the plugin), an existing chapter starts with every paragraph `unknown`, and a new file starts with none. An unreadable record restarts the same way, with the gap `record-unreadable`. A baseline that disagrees with its record pairs paragraphs by hash only, and the rest become `unknown`, with the gap `baseline-mismatch`.
4. The call becomes the pending marker, and the baseline becomes the current prose.

**PostToolBatch, for every chapter the batch may have written,** compares the baseline with the prose after the batch and clears the call's IDs from the pending marker:

- The actor is `ai` when any of the batch's pending calls for that chapter is a `Write` or `Edit`, and `unknown` when all of them are shell commands.
- A pending ID from the same agent context that is not in this batch means an earlier batch's `PostToolBatch` never ran: the actor becomes `unknown`, with the gap `post-write-missed`.
- A pending ID from another agent context belongs to a subagent still running. It stays pending, and it is not a gap.
- A chapter with no pending marker whose text changed is compared with the actor `unknown`, with the gap `pre-write-missed`.

**A call that fails input validation never fires `PreToolUse`, yet it still appears in `PostToolBatch`.** A live probe on 2026-12-12 (Claude Code 2.1.329) showed this for an `Edit` whose `old_string` is absent or ambiguous. So a chapter with no pending marker is left alone when every call to it provably did not land: a `Write` whose `content` differs from the file, or an `Edit` whose `new_string` is absent from it. An ambiguous case counts as landed and records a gap, so a change is never hidden. The same probe showed that calls denied by another plugin's hook or by the permission mode do fire `PreToolUse` and do appear in `PostToolBatch`, and that `Write` and `Edit` calls in one batch run one after another.

**Shell commands.** A `Bash` or `PowerShell` command whose text contains the chapters folder name followed by `/` or `\` is a possible write to every chapter that already has a record (ADR-0034 Decision 2). The match ignores case on Windows. A command that does not name the folder does nothing.

**Edge cases.**

- A rename or delete outside the tool leaves an orphan record. Hooks never delete or move records; the doctor lists orphans. The renamed chapter starts as `unknown` at its next write.
- A `Write` that creates no file, for example one another hook denied, leaves no record behind.
- The record never reads the snapshots, so their ten-per-chapter pruning does not affect it.

**Fail-open.** Each hook wraps its provenance step. On an error it logs to `logs/errors.jsonl`, tries to add the gap `update-failed`, and exits 0. Its stdout, its deny decisions, `progress.json`, the AI-use log and the snapshots are never changed by a provenance failure.

## Gaps

| Reason | Recorded when |
|---|---|
| `pre-write-missed` | The text changed under a write that had no `PreToolUse` marker |
| `post-write-missed` | An earlier batch from the same context never reached `PostToolBatch` |
| `baseline-mismatch` | The baseline's paragraphs do not match the record's hashes, for example after a crash between the two writes |
| `record-unreadable` | The record does not parse, or its version is not 1 |
| `update-failed` | A hook's provenance step threw |
| `match-budget-exceeded` | One update needed more than 4,000,000 LCS cells |

A gap is reported, never guessed around: the paragraphs it affects read `unknown`.

## What the record cannot see

- Text pasted from an AI tool outside the plugin, and anything written in a session without the plugin's hooks.
- A shell command whose text never names the chapters folder, for example a script that builds the path at run time.
- A shell command that keeps running after its batch ends: one that timed out and was moved to the background, or one started in the background. Its later writes are credited to the author at the next comparison.
- A chapter drafted by hand before the record began: its words stay `unknown` until they are rewritten.

Every surface that shows the record repeats this list's first sentence as the proxy notice.

## Resetting the history

Deleting `provenance/` resets every record. The next write to each chapter starts again with its existing paragraphs `unknown`.
