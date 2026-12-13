---
title: "ns-claims CLI reference"
description: "Reference for the ns-claims CLI - claim-coverage scanner for EV-marker resolution"
audience: "non-engineer"
level: "beginner"
tags: ["cli", "claims", "coverage", "evidence"]
---

# ns-claims

Scans chapter files for `[claim: EV-nnnn]` markers and computes coverage against the
evidence ledger. Exits 0 when all markers resolve to ledger entries; exits 1 when
unresolved markers remain; exits 2 on argument or operational error.

With `--quotes` or `--packets` (OPP-D03 (quote fidelity and source packets)),
`ns-claims` also scans `[quote: EV-nnnn]` anchors and checks or exports them against the
ledger's `verbatim` field; see "Quote fidelity and research packets" below.

With `--promises` ([ADR-0033 (promise ledger)](../../adr/ADR-0033-promise-ledger.md)),
`ns-claims` instead checks the book's promise ledger against the `[promise: PROM-nnnn]` and
`[pays: PROM-nnnn]` anchors in the chapters; see "Promise ledger" below.

With `--by-risk` ([ADR-0031 (claim risk field)](../../adr/ADR-0031-claim-risk-field.md)),
`ns-claims` lists every evidence entry grouped by its `risk` value, with its status, who
added it, and the chapters that cite it; see "Claims by risk" below.

## Purpose

`ns-claims` is the claim-coverage engine per S-07 (hooks and scripts). It reads
`research/evidence-log.md`, walks `chapters/`, finds every `[claim: EV-nnnn]` anchor,
and reports the resolution rate. A resolved marker is one whose EV ID appears in the
ledger with a resolved status (`verified` or `interpretation` per the 2026-07-18
ledger-grammar adjudication). Unresolved markers are those whose EV ID is absent from
the ledger or carries a non-resolved status (`pending`, `unverified`, `source-unverifiable`).
An unmarked factual sentence is invisible to this deterministic engine. A chapter with no
markers at all and at least 200 words of prose is reported as unmarked, not covered, per
[ADR-0020 (zero-marker guard)](../../adr/ADR-0020-zero-marker-guard.md); see "Unmarked chapters" below. Only the `fact-checker` agent, run through
`nfs-fact-check`, or a human reader can catch an unmarked claim; the gate has no judgment
layer, per ADR-0019 (Stop hook judgment layer).

## Invocation

```
ns-claims [--chapter=<slug>] [--all] [--project=<dir>] [--json]
ns-claims --quotes [--chapter=<slug>] [--all] [--project=<dir>] [--json]
ns-claims --packets [--chapter=<slug>] [--all] [--project=<dir>] [--json]
ns-claims --promises [--chapter=<slug>] [--all] [--project=<dir>] [--json | --html]
ns-claims --by-risk [--chapter=<slug>] [--all] [--project=<dir>] [--json]
```

## Windows invocation

Bare `ns-claims` invocation fails in the Bash tool on Windows; the plugin
system does not add `bin/` to PATH (ADR-0005, bin PATH on Windows). Hook, skill,
and agent contexts must resolve the plugin root first, then invoke:

```
node "<plugin-root>/bin/ns-claims" [--chapter=<slug>] [--all] [--project=<dir>] [--json]
```

where `<plugin-root>` is the resolved plugin installation path. Direct
interactive invocation from a user's own shell can add `bin/` to PATH manually,
or use the same `node` plus full-path form.

## Flags

| Flag | Type | Description |
|---|---|---|
| `--chapter=<slug>` | string | Scan a single chapter file `chapters/<slug>.md`. Mutually exclusive with `--all`. Takes a slug, not a path: a value containing a slash or backslash, or ending in `.md`, is refused with exit 2 and a hint naming the slug. |
| `--all` | boolean | Scan all `.md` files in `chapters/` (default when no scope flag is given). |
| `--project=<dir>` | string | Override the book root to `<dir>`. If omitted, the tool walks up from the current directory looking for `_nonfiction-studio/meta.json`. |
| `--json` | boolean | Emit the full gate report as JSON to stdout instead of the human-readable summary. |
| `--html` | boolean | With `--promises`, print the promise map as one self-contained HTML page instead; see "The promise map (`--html`)" below. Any other use, or `--html` with `--json`, exits 2. |
| `--online` | boolean | (Not yet implemented; reserved for a future DOI/URL resolution pass.) |
| `--quotes` | boolean | Run the quote-fidelity check instead of claim coverage (OPP-D03 (quote fidelity and source packets)). Read-only. |
| `--packets` | boolean | Generate per-chapter research packets under `research/packets/` instead of claim coverage (OPP-D03 (quote fidelity and source packets)). Writes only under `research/`, never `_nonfiction-studio/`. |
| `--promises` | boolean | Check the promise ledger `structure/promise-ledger.md` against its anchors in the chapters instead of claim coverage ([ADR-0033 (promise ledger)](../../adr/ADR-0033-promise-ledger.md)). Read-only. |
| `--by-risk` | boolean | List evidence entries grouped by their `risk` value instead of claim coverage ([ADR-0031 (claim risk field)](../../adr/ADR-0031-claim-risk-field.md)). With `--chapter`, lists only the entries that chapter cites. Read-only. |

`--quotes`, `--packets`, `--promises` and `--by-risk` are each a distinct mode: exactly one runs per invocation, in place
of the default claim-coverage report, and combining any two exits 2. None of the flags changes `ns-claims`'s
behavior when absent; the default report is unchanged.

## Exit taxonomy

| Exit code | Meaning |
|---|---|
| 0 | No open claim markers (default mode), including a run that reports unmarked chapters, whose JSON verdict is `warn`; or all quote anchors match `verbatim` exactly (`--quotes`); or packets were written successfully (`--packets`); or no promise findings (`--promises`), even with promises pending; or a listing printed (`--by-risk`), whatever it lists |
| 1 | One or more unresolved claim markers (default mode); or one or more quote-fidelity findings (`--quotes`); or one or more promise findings (`--promises`) |
| 2 | Argument error, missing evidence log (or, for `--promises`, missing promise ledger), missing chapters directory, or two mode flags combined |

## Output

Without `--json`, `ns-claims` emits a single summary line per run:

```
[claim_coverage] pass: coverage 100.0% (10/10 markers resolved)
```

On failure, a per-finding breakdown follows:

```
[claim_coverage] 1 open claim(s): coverage 90.9%
  chapters/02-finding-your-network.md:34 [unresolved]: EV-0011 not found in evidence-log.md
```

With `--json`, the output is the S-08 section 11 gate-report shape extended with
`totalMarkers`, `resolvedCount`, `coveragePct`, a `chapters` array, and `unmarkedChapters`.

### Unmarked chapters

A chapter is unmarked when it has no claim markers and its prose has at least 200 words.
Its `coveragePct` still computes 100.0, so read its `unmarked` field first. Each `chapters`
entry carries `unmarked` (boolean) and `proseWords` (integer, the whitespace-separated words
in the chapter's prose). The top-level `unmarkedChapters` lists their paths, sorted by code
unit. When no marker is open but a chapter is unmarked, the JSON `verdict` is `warn` and the
summary line drops the word `pass`. When the scanned chapters carry no markers at all, the
summary prints no percentage: `[claim_coverage] no claim markers found; coverage not measured`.
A whole-book run with other, marked chapters looks like this:

```
[claim_coverage] coverage 100.0% (10/10 markers resolved)
[claim_coverage] 1 chapter(s) unmarked: chapters/03-weak-ties.md
  chapters/03-weak-ties.md [claim_coverage.unmarked]: no claim markers in 300 words of prose
```

An unmarked chapter does not change the exit code, which stays tied to open markers. An
author attestation in `context/decisions.md` clears a chapter that makes no factual claims;
see [docs/formats/decisions.md](../../formats/decisions.md).

## Quote fidelity and research packets

OPP-D03 (quote fidelity and source packets) adds a fourth chapter marker,
`[quote: EV-nnnn]` (docs/formats/claim-markers.md form 4), which anchors a directly quoted
span of chapter prose to an EV entry's `verbatim` field.

`--quotes` scans every `[quote: EV-nnnn]` anchor and compares its preceding quoted span
against the referenced entry's `verbatim` field character-for-character, with **no
normalization**: typographic quote variants, Unicode forms, ellipses, and similar benign
mismatch classes are NOT reconciled automatically, because normalization is the deferred
adjudication policy the `quote_fidelity` gate check's warn-only mode is waiting on. A
mismatch is a finding whose `detail` shows the exact diff and the line number:

```
[quote_fidelity] 1 finding(s):
  chapters/01-listening-before-speaking.md:9 [quote_fidelity.mismatch]: EV-0011 quoted span does not match the verbatim excerpt: verbatim: "...the [session.]" vs quoted: "...the [exam.]"
```

An anchor referencing a missing EV entry, an entry with no `verbatim` field, or a chapter
position with no preceding quoted span, is also a finding, naming the specific problem.

`--packets` generates one Markdown file per chapter, `research/packets/<chapter-slug>.md`,
listing every quote anchor's EV ID and handle, claim text, source ID and locator (a missing
locator is shown explicitly, never omitted), and verbatim excerpt - a per-chapter fact-check
packet a human can verify in one sitting. Regeneration is deterministic: running `--packets`
twice over an unchanged ledger produces byte-identical files (no generation timestamp is
stamped into the content).

## Promise ledger

`--promises` ([ADR-0033 (promise ledger)](../../adr/ADR-0033-promise-ledger.md)) checks the promise
ledger at `structure/promise-ledger.md` against the `[promise: PROM-nnnn]` and `[pays: PROM-nnnn]`
anchors in the chapters. The ledger and the anchors are specified in
[the promise ledger format](../../formats/promise-ledger.md). A promise is paid when a payoff
anchor for the same ID sits at a later position in book order than its promise anchor, and the
engine derives that from the anchors alone, never from a stored status.

The mode differs from the other modes of this CLI in four ways:

- It runs before the evidence log is read, so it works in a book with no evidence log. With no
  promise ledger it exits 2 with a message.
- It reads every chapter even under `--chapter`, because a promise made in one chapter is paid in
  another. `--chapter` keeps the findings located in that chapter, the unpaid and unanchored
  findings due in it, and every finding about the ledger file; the counts and the coverage number
  stay whole-book ([ADR-0025 (continuity chapter scope)](../../adr/ADR-0025-continuity-chapter-scope.md)).
- A promise whose due chapter is not yet written (no file, or under 200 words) is pending, not a
  finding. Exit 0 means no findings, even with promises pending.
- `--json` carries no `ts`, so the output is byte-identical across runs on an unchanged book.

Without `--json`, the mode prints one line per finding as `file:line [type]: detail`, then a summary
line with the payoff-coverage number and the pending count, then one line per pending promise with
its due slug and whether that chapter has a file:

```
chapters/01-listening-before-speaking.md:19 [promise_coverage.unpaid]: PROM-0001 (choosing the inputs) is promised here, its due chapter 02-finding-your-network is written, and no later [pays: PROM-0001] anchor exists
[promise_coverage] 1 finding(s); payoff coverage 0/1 (0.0%); 1 pending
  pending: PROM-0002 (the compounding effect) due 06-the-compounding-effect (no file)
```

With `--json`, the output is an object with the keys `check` (`promise_coverage`), `verdict`
(`pass` or `block`), `detail`, `evidence`, `next`, `findings`, `promises` and `counts`. Each finding has
`file`, `line`, `column`, `type`, `id` and `detail`. Each promise has its `id`, `handle`, `due`, `status`, `state`
(`paid`, `pending`, `unpaid`, `unanchored`, `withdrawn` or `invalid`), the ledger `line`, where it was made
(`promiseAt`), where it was paid (`paidAt`), and the due chapter's file (`dueFile`, or `null` for no file).
The seven finding types, the states and the number are defined on the format page.

The same engine runs as the `promise_coverage` check of [ns-gate](./ns-gate.md), which warns by default
and is left out of the report entirely when the book has no promise ledger.

### The promise map (`--html`)

With `--html`, the mode prints the same result as one HTML page, drawn by the shared view renderer
([ADR-0035 (view renderer)](../../adr/ADR-0035-view-renderer.md)). Tiles give the counts and the
payoff coverage. The map has one column per chapter in book order, marking a chapter that is not
yet written, and a "no file" column when a promise is due in a chapter that has no file. Each promise
gets a lane: a circle where it is made, a square where it is paid, a diamond in the chapter it is due
in, and a line that is solid when the promise is paid and dashed when it is not. Each lane names its
state in text, so the map reads without color. A table of the promises and the list of findings follow.

Every number on the page is a field of the `--json` result. The chapter axis lists the chapters the
engine evaluated, each with the engine's own written flag. The exit code is the mode's: 1 when there
are findings, even though the page is printed. Like the other modes, `--html` writes nothing: save the
page yourself, by convention in the state folder's `views/` folder.

```
node "<plugin-root>/bin/ns-claims" --promises --html > _nonfiction-studio/views/promise-map.html
```

The page carries no script and no URL, its content security policy blocks every request, every
handle, slug, path and finding detail is escaped, and its bytes are ASCII with LF line endings.

## Example invocation

Scan all chapters in the current book project:

```
ns-claims --json
```

Scan a single chapter, human-readable:

```
ns-claims --chapter=02-finding-your-network
```

Run from a specific project directory:

```
ns-claims --project=examples/sample-book
```

Check quote fidelity across the whole book:

```
ns-claims --quotes --json
```

Regenerate the per-chapter research packets:

```
ns-claims --packets
```

Check the promise ledger against the chapters:

```
ns-claims --promises --json
```

## Claims by risk

`--by-risk` ([ADR-0031 (claim risk field)](../../adr/ADR-0031-claim-risk-field.md)) groups
every entry in `research/evidence-log.md` by its optional `risk` value. It exists so the
author can see every entry marked `routine`, and who added it: in a book that opts in to
tiering with `claim_coverage.routine_mode`, a routine entry's open claim takes the milder
gate mode, and only the author may mark one. The values are on
[the evidence-log format](../../formats/evidence-log.md#risk-values).

- There are six groups, always all present, in code-point order: `contested-science`,
  `legal-medical-financial`, `named-living-person`, `quoted-material`, `routine`, and
  `unclassified`. An entry with no value, an empty one, or one outside the five values is
  `unclassified`; one with an invalid value also shows that value.
- Each entry carries its ID, handle, `status`, `added-by`, and the chapter files that cite
  it with a `[claim: EV-nnnn]` or `[quote: EV-nnnn]` marker. Entries are sorted by ID and
  chapters by file name, by code point.
- `--chapter=<slug>` lists only the entries that chapter cites. Each entry's chapter list
  stays whole-book.
- The mode reads no config and changes no exit code with what it lists: it exits 0 on a
  listing. `ns-doctor` reports an invalid value and a `routine` entry whose `added-by` is not
  `author`.
- `--json` emits `{ "mode": "by-risk", "scope", "counts", "groups" }`, where `groups` is an
  array of `{ "risk", "entries" }` and each entry is `{ "id", "handle", "status", "added-by",
  "chapters" }`, plus `"invalid"` when the value is not one of the five. It carries no
  timestamp, so unchanged files print byte-identical JSON.

Text output, from a copy of the sample book with five entries added. `EV-0013` is a `routine` entry an agent added, which `ns-doctor` reports:

```
[claim_risk] 15 entries: 1 legal-medical-financial, 1 named-living-person, 2 routine, 11 unclassified
contested-science (0)
legal-medical-financial (1)
  EV-0015 (uncited dosage): pending, added-by author; not cited
named-living-person (1)
  EV-0011 (allegation): pending, added-by research-librarian; cited in chapters/03-tiering.md
quoted-material (0)
routine (2)
  EV-0012 (trivia): pending, added-by author; cited in chapters/03-tiering.md
  EV-0013 (agent routine): pending, added-by fact-checker; cited in chapters/03-tiering.md
unclassified (11)
  EV-0001 (passive-consumption rate): verified, added-by research-librarian; cited in chapters/01-listening-before-speaking.md
  ...
  EV-0014 (bad value): pending, added-by author; invalid risk "trivial"; cited in chapters/03-tiering.md
```

## Relationship to other CLIs

`ns-claims` is one of the nine shipped CLIs per D-05 (five shipped CLIs via bin/). In
the Stop gate sequence, `bin/ns-gate` calls the claims engine internally so the same
coverage computation runs in both interactive sessions and CI; the gate's `quote_fidelity`
check (D-03 (layered Stop gate)) shares the same quote-scanning functions `--quotes` uses.
The `fact-checker` agent reads `ns-claims` JSON output to locate
markers that need adversarial verification.

## See also

- [ns-gate CLI reference](./ns-gate.md) - orchestrator that aggregates ns-claims output, and runs the `promise_coverage` check
- [Promise ledger format](../../formats/promise-ledger.md) - the ledger, the anchors, the states and the finding types
- [ns-doctor CLI reference](./ns-doctor.md) - checks word-count coherence against progress.json
- [ns-overlap CLI reference](./ns-overlap.md) - reuses this module's quote-anchor span helper for its quoted-span exclusion rule
- [nfs-fact-check skill reference](../skills/nfs-fact-check.md) - skill that invokes the fact-checker agent
