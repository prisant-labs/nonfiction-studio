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
| `--online` | boolean | (Not yet implemented; reserved for a future DOI/URL resolution pass.) |
| `--quotes` | boolean | Run the quote-fidelity check instead of claim coverage (OPP-D03 (quote fidelity and source packets)). Read-only. |
| `--packets` | boolean | Generate per-chapter research packets under `research/packets/` instead of claim coverage (OPP-D03 (quote fidelity and source packets)). Writes only under `research/`, never `_nonfiction-studio/`. |

`--quotes` and `--packets` are each a distinct mode: exactly one runs per invocation, in place
of the default claim-coverage report. Neither flag changes `ns-claims`'s behavior when absent;
the default report is unchanged.

## Exit taxonomy

| Exit code | Meaning |
|---|---|
| 0 | No open claim markers (default mode), including a run that reports unmarked chapters, whose JSON verdict is `warn`; or all quote anchors match `verbatim` exactly (`--quotes`); or packets were written successfully (`--packets`) |
| 1 | One or more unresolved claim markers (default mode); or one or more quote-fidelity findings (`--quotes`) |
| 2 | Argument error, missing evidence log, or missing chapters directory |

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

## Relationship to other CLIs

`ns-claims` is one of the nine shipped CLIs per D-05 (five shipped CLIs via bin/). In
the Stop gate sequence, `bin/ns-gate` calls the claims engine internally so the same
coverage computation runs in both interactive sessions and CI; the gate's `quote_fidelity`
check (D-03 (layered Stop gate)) shares the same quote-scanning functions `--quotes` uses.
The `fact-checker` agent reads `ns-claims` JSON output to locate
markers that need adversarial verification.

## See also

- [ns-gate CLI reference](./ns-gate.md) - orchestrator that aggregates ns-claims output
- [ns-doctor CLI reference](./ns-doctor.md) - checks word-count coherence against progress.json
- [ns-overlap CLI reference](./ns-overlap.md) - reuses this module's quote-anchor span helper for its quoted-span exclusion rule
- [nfs-fact-check skill reference](../skills/nfs-fact-check.md) - skill that invokes the fact-checker agent
