---
title: "ns-gate CLI reference"
description: "Reference for the ns-gate CLI - the Stop-gate orchestrator that aggregates all engine checks"
audience: "non-engineer"
level: "beginner"
tags: ["cli", "gate", "orchestrator", "quality", "stop"]
---

# ns-gate

Orchestrates all quality-gate checks (claim coverage, quote fidelity, prompt scrub,
stylometry drift, state coherence, continuity, overlap, thesis alignment, and session write flag)
and writes a timestamped gate report under `_nonfiction-studio/gate/`. Exits according to the gate
mode in `_nonfiction-studio/config.json`: 0 in warn mode; 0 or 1 in block mode depending on which
checks are configured to block; 2 on operational error.

## Purpose

`ns-gate` is the Stop-gate orchestrator per D-03 (layered Stop gate) and S-07 (hooks and
scripts). It is invoked by the `hooks/stop-gate.mjs` Stop hook at the end of each AI
session and by `scripts/test-fixtures.mjs` in CI. It delegates to the shared engine
functions from `hooks/lib/gate-engine.mjs` so the hook and the CLI share one implementation.

The gate's deterministic checks (claim coverage, quote fidelity, prompt scrub, state
coherence, continuity, overlap) always run. No judgment check runs in v1: the `thesis_alignment`
key is reserved, per [ADR-0019 (Stop hook judgment layer)](../../adr/ADR-0019-stop-hook-judgment-layer.md),
and a configured `block` is still coerced to warn. The quote-fidelity check (D-03 (layered
Stop gate)) can likewise only emit warn, never block, until the quote normalization and
adjudication policy ships (roadmap row 1.5); a configured
`block` mode is structurally coerced to `warn`, the same mechanism D-03 uses for thesis
alignment. The overlap check (Wave 1 exit Task 7) is different: it is fully deterministic and is
NOT structurally coerced, so it can reach `block` once an author opts in on both the top-level
`gate.mode` and its own `mode`. Per-check mode overrides in config.json control whether a warn or
block verdict is returned when any other check fires.

## Invocation

```
ns-gate [--check=<checks>] [--chapter=<slug>] [--project=<dir>] [--json]
```

## Windows invocation

Bare `ns-gate` invocation fails in the Bash tool on Windows; the plugin
system does not add `bin/` to PATH (ADR-0005, bin PATH on Windows). Hook, skill,
and agent contexts must resolve the plugin root first, then invoke:

```
node "<plugin-root>/bin/ns-gate" [--check=<checks>] [--chapter=<slug>] [--project=<dir>] [--json]
```

where `<plugin-root>` is the resolved plugin installation path. Direct
interactive invocation from a user's own shell can add `bin/` to PATH manually,
or use the same `node` plus full-path form.

## Flags

| Flag | Type | Description |
|---|---|---|
| `--check=<checks>` | string (comma-separated) | Run only the named checks. Valid flag values: `claims`, `quotes`, `stylometry`, `scrub`, `continuity-quick`, `coherence`, `overlap`, `promises`. See the flag-to-report mapping table below. |
| `--chapter=<slug>` | string | Limit chapter-scoped checks to `chapters/<slug>.md`. Takes a slug, not a path: a value containing a slash or backslash, or ending in `.md`, is refused with exit 2 and a hint naming the slug. A slug with no chapter file is an argument error: exit 2, `chapter not found`, and no gate report is written. The `continuity` check still reads every chapter, because a name mismatch is a relation between chapters, and reports the whole-book findings for terms the scoped chapter uses ([ADR-0025 (continuity chapter scope)](../../adr/ADR-0025-continuity-chapter-scope.md)). The `overlap` corpus is likewise discovered from the whole book. |
| `--project=<dir>` | string | Override the book root to `<dir>`. If omitted, walks up from the current directory looking for `_nonfiction-studio/meta.json`. |
| `--json` | boolean | Emit the full gate report as JSON to stdout. |

### --check flag values

The `--check` flag accepts CLI flag names, not REPORT check names. The eight valid flag values and their corresponding report check names are:

| `--check` value | Report check name |
|---|---|
| `claims` | `claim_coverage` |
| `quotes` | `quote_fidelity` |
| `stylometry` | `stylometry` |
| `scrub` | `prompt_scrub` |
| `continuity-quick` | `continuity` |
| `coherence` | `state_coherence` |
| `overlap` | `overlap` |
| `promises` | `promise_coverage` |

`session_write_flag` is always evaluated and is not selectable via `--check` (it is not a flag).
`thesis_alignment` is reserved for a judgment check and is never a gate check; it is not a valid `--check` value.

## Exit taxonomy

| Exit code | Meaning |
|---|---|
| 0 | Pass - all checks passed, or all fired checks are in warn mode |
| 1 | One or more block-mode checks fired; the block verdict survives whenever top-level `gate.mode` is anything other than `warn` (D-03 (layered Stop gate) Invariant 2 caps every verdict to `warn` only when `gate.mode` is `warn`, regardless of any individual check's own mode - see `hooks/lib/gate-engine.mjs:895`) |
| 2 | Argument error, missing book root, or engine failure |

## Gate checks and default modes (Phase 1)

The table below reflects the `examples/sample-book/_nonfiction-studio/config.json` defaults. Authors
override modes via their own `_nonfiction-studio/config.json`. Whether a block-mode check's block
verdict actually stops the session depends on top-level `gate.mode`: every verdict is
capped to `warn` only when top-level `gate.mode` is `warn`, the shipped default; a block
verdict survives when top-level `gate.mode` is anything else (D-03 (layered Stop gate)
Invariant 2, `hooks/lib/gate-engine.mjs:895`).

| Check | Default mode | Blocks when mode=`block` and top-level `gate.mode` is not `warn`? |
|---|---|---|
| `claim_coverage` | block | Yes, for open markers. An unmarked chapter (no markers, at least 200 words of prose) always warns and never blocks, per [ADR-0020 (zero-marker guard)](../../adr/ADR-0020-zero-marker-guard.md). A marker whose ledger entry cites a source missing from `research/sources.md` also always warns, per [ADR-0021 (orphan sources in the gate)](../../adr/ADR-0021-orphan-sources-in-the-gate.md). With the opt-in `routine_mode` key, open claims on entries marked `risk: routine` take that milder mode and the detail names the split, per [ADR-0031 (claim risk field)](../../adr/ADR-0031-claim-risk-field.md); see [the gate report format](../../formats/gate-report.md#risk-tiering-with-routine_mode) |
| `quote_fidelity` | warn | No (structurally coerced to warn; block is unreachable until the quote normalization and adjudication policy ships, roadmap row 1.5) |
| `prompt_scrub` | block | Yes |
| `stylometry` | warn | No (warn only) |
| `continuity` | warn | No (warn only) |
| `overlap` | warn | Yes (fully deterministic; NOT structurally coerced - opts in like any other deterministic check, roadmap OPP-D10 (local overlap check)) |
| `promise_coverage` | warn | Yes (fully deterministic; NOT structurally coerced - opts in like any other deterministic check, [ADR-0033 (promise ledger)](../../adr/ADR-0033-promise-ledger.md)). Absent from the report when the book has no `structure/promise-ledger.md`, even under an explicit `--check` list |
| `thesis_alignment` | warn | No (reserved; no judgment check runs in v1, ADR-0019) |
| `state_coherence` | warn | No (warn only in Phase 1) |
| `session_write_flag` | block | Yes |

### The promise_coverage check

`promise_coverage` ([ADR-0033 (promise ledger)](../../adr/ADR-0033-promise-ledger.md)) reports promises the book has made and not yet paid. It runs the same engine as [`ns-claims --promises`](./ns-claims.md), so the two can never disagree, and it follows these entry rules in order:

1. **No ledger file, no entry.** When `structure/promise-ledger.md` does not exist, the check is left out of the report entirely, whether or not `--check` names `promises`. `hooks/stop-gate.mjs` always passes every registered flag, so this rule is what keeps a book without a ledger exactly as it was before the check existed: the same check names, verdicts and exit codes.
2. **Disabled or mode `off`:** `skip`, as for every other check.
3. **The `structure` element not adopted** (ADR-0016): `skip` with `promise_coverage.not-adopted`.
4. **Otherwise,** findings take the configured mode. The `detail` names the count and the first finding type, then the payoff-coverage number and the pending count, for example `1 unpaid promise(s); promise_coverage.unpaid; payoff coverage 0/1; 1 pending`, and `evidence` lists `file#Lline` pointers.

A run scoped with `--chapter` still reads every chapter: it keeps the findings located in that chapter, the unpaid and unanchored findings due in it, and every finding about the ledger file, while the counts stay whole-book ([ADR-0025 (continuity chapter scope)](../../adr/ADR-0025-continuity-chapter-scope.md)). The finding types, the states and the number are defined in [the promise ledger format](../../formats/promise-ledger.md).

### In an adopted book

Per [ADR-0016 (adopting an existing book)](../../adr/ADR-0016-adopting-an-existing-book.md), a check whose element the book has not adopted is a `skip`, never a pass, a failure, or an engine error: `claim_coverage` and `quote_fidelity` skip until `claims` is adopted, and `stylometry` skips until `style` is. The skip's `detail` names the element (`element "style" is not adopted; stylometry.not-adopted`), and its `next` names `/nonfiction-studio:nfs-adopt style`, or says that adopting claims is not available yet. `thesis_alignment` is reserved and runs no check, per [ADR-0019 (Stop hook judgment layer)](../../adr/ADR-0019-stop-hook-judgment-layer.md), so adoption does not affect it.

Every check reads the chapters in the folder the book's pointer names, and measures prose only: when `config.json` sets `prose.ends_at_heading`, each chapter is cut at the first line equal to that heading. `overlap` leaves `research/` out of its corpus until `claims` is adopted, because a shared `research/` folder holds the author's own files. An empty corpus, in any book, is a `pass` whose detail says nothing was compared:

```
  [overlap] pass: nothing to compare: no source material on file (research packets, evidence-log excerpts, or context/prior-work/); overlap.no-corpus
```

## Output

Human-readable summary:

Real run against the shipped sample book (`node "<plugin-root>/bin/ns-gate"
--project=examples/sample-book --chapter=01-listening-before-speaking`, book-regime baseline,
aggregate below the 2,200-word floor):

```
[ns-gate] verdict: pass (report: _nonfiction-studio/gate/01-listening-before-speaking.20260905T102434Z.json)
  [claim_coverage] pass: claim coverage 100%; no open markers
  [quote_fidelity] pass: 0 quote anchor(s) checked; all match verbatim excerpts exactly
  [stylometry] pass: book-scale verdict only: 528 scored word(s) is below the 2200-word floor a supportable book-scale verdict needs; reporting for advice only, never blocking below the floor
  [prompt_scrub] pass: no agent scaffolding or prompt residue found
  [continuity] pass: no name consistency issues found
  [state_coherence] pass: word-count coherence pass; no mismatch between chapters and progress.json
  [overlap] pass: no overlap findings against the local research corpus (2 corpus text(s) checked)
  [session_write_flag] skip: no chapter writes detected in this session; gate.no-write
```

Once the scored word count clears the tier-appropriate floor, the `stylometry` line instead
names the drift statistic and the calibrated threshold it was compared against, for example
`worst chapter chapters/03-the-signal.md (worst marker contraction_rate): drift statistic 4.12
exceeds threshold 3.87; stylometry.drift-threshold` (chapter regime - see
[docs/formats/gate-report.md](../../formats/gate-report.md)'s own worked example) or `book-scale
drift statistic 4.21 exceeds threshold 3.58; stylometry.drift-threshold` (book regime) - the
threshold is always read from the report's own `drift.threshold` field (ADR-0012, voice verdict
scope, Decision 1), resolved from the baseline's calibration ladder at the scored word count,
never an assumed or config-sourced number.

JSON output (with `--json`) follows the S-08 section 11 gate-report shape with `verdict`,
`checks`, `ts`, and per-check entries (each with `check`, `verdict`, `detail`, `evidence`,
`next` fields). The `stylometry` check entry alone gains a structured `drift` sibling to
`detail` (PF-14, structured drift field, ADR-0012 voice verdict scope, Decision 2):
`{ regime, statistic, threshold, worst_marker, worst_chapter, per_chapter, skipped }` -
`worst_chapter` and per-chapter figures are `null`/advisory-only under `regime: "book"`, since
book regime blocks on the aggregate alone; chapters below `MIN_SCORABLE_CHAPTER_WORDS` (50
words) are skipped rather than scored, and listed in `skipped` with a reason. See
[docs/formats/gate-report.md](../../formats/gate-report.md) for the full shape.

## Report files

Every `ns-gate` run writes one file directly:

- `_nonfiction-studio/gate/<slug>.<YYYYMMDDTHHMMSSZ>.json` - the timestamped full gate report

When `ns-gate` runs under the `Stop` hook (`hooks/stop-gate.mjs`), the hook - not `ns-gate`
itself - separately writes a second file by copying that same run's stdout verbatim:

- `_nonfiction-studio/gate/last-gate.json` - the most recent gate report for the chapter, exactly as
  `ns-gate` emitted it

A direct `ns-gate` invocation with no Stop hook in the loop (a manual run, or CI) never
touches `last-gate.json`; only the Stop hook does. See docs/formats/gate-report.md.

## Example invocations

Run against the current book in warn mode (default):

```
ns-gate
```

Run against a specific fixture, JSON output:

```
ns-gate --project=examples/sample-book --json
```

Run only the claim coverage and scrub checks:

```
ns-gate --check=claims,scrub
```

## Relationship to other CLIs

`ns-gate` calls the same engine functions used in the Stop hook sequence: `gate-engine.mjs`
imports `checkWordCountCoherence` from `doctor-engine.mjs`, calls `scrub`, `computeDrift`,
`computeCoverage`, and (OPP-D03 (quote fidelity and source packets))
`scanQuoteAnchors`/`computeQuoteFindings` from their respective engines, and (Wave 1 exit Task 7)
`findOverlaps`/`discoverCorpora` from `overlap-engine.mjs` - the identical functions `bin/ns-overlap`
calls, so the CLI and the gate check can never compute overlap differently - and (ADR-0033 (promise ledger))
`evaluatePromiseBook` from `promise-engine.mjs`, the function `ns-claims --promises` calls. `hooks/stop-gate.mjs`
does NOT import `gate-engine.mjs` or call `runGate` directly: it spawns `bin/ns-gate` as a
subprocess and reads the JSON it prints to stdout, exactly as a human or CI invocation would.
CI likewise invokes `bin/ns-gate` directly to exercise the same path via the public CLI
surface. `gate-engine.mjs` has exactly one caller, `bin/ns-gate`; the Stop hook and CI both
reach it only through that CLI boundary.

## See also

- [ns-claims CLI reference](./ns-claims.md) - claim-coverage engine called by ns-gate, and the `--promises` mode that shares the promise_coverage engine
- [ns-overlap CLI reference](./ns-overlap.md) - overlap-detection engine called by ns-gate
- [ns-scrub CLI reference](./ns-scrub.md) - injection and continuity engine called by ns-gate
- [ns-stylometry CLI reference](./ns-stylometry.md) - drift engine called by ns-gate
- [ns-doctor CLI reference](./ns-doctor.md) - coherence check shared with ns-gate
- [nfs-check-chapter skill reference](../skills/nfs-check-chapter.md) - skill that invokes ns-gate
