---
title: "ns-status CLI reference"
description: "Reference for the ns-status CLI - the deterministic engine that computes the project's chapter board and completion numbers from progress.json and the newest gate report per chapter (config.json is loaded only as part of book-root discovery, so a malformed one still halts the CLI, but its content is never consulted by the board computation itself)"
audience: "non-engineer"
level: "beginner"
tags: ["cli", "status", "dashboard", "progress", "gate", "drift"]
---

# ns-status

Computes the project's chapter board and completion numbers - per-chapter status, word count,
open claims, drift statistic, and gate verdict, plus whole-book totals - from committed state, and
renders the result as JSON or as a human-readable Markdown board. Read-only: it writes nothing.
Running it twice against unchanged state produces byte-identical output.

## Purpose

Before this CLI existed, the `nfs-status-dashboard` skill computed the same numbers by asking the
language model to list the `_nonfiction-studio/gate/` directory, parse filenames, open reports, and read
numbers out of prose by eye - with nothing asserting it parsed correctly the same way twice.
`ns-status` is the deterministic replacement computation: a later task points that skill at this
CLI's own JSON output instead. This passes [ADR-0009](../../adr/ADR-0009-apparatus-cli.md)
(apparatus CLI)'s growth-policy criterion 1: correctness here is a byte-for-byte, machine-checkable
property that a failing test can be written against before the feature exists, the same criterion
`ns-notes` passed.

`ns-status` is read-only by design. It never writes to `_nonfiction-studio/` or anywhere else. State
changes (the promotion ceremony onto the existing `final` chapter status, for example - see
["The promotion ceremony and automatic demotion"](#the-promotion-ceremony-and-automatic-demotion)
below) belong to a hook, because D-06 (single-writer state discipline) reserves `_nonfiction-studio/`
machine-state writes for hooks, not for a CLI a narrating skill can invoke mid-conversation.

## What it reads

| Path | Fields |
|---|---|
| `_nonfiction-studio/progress.json` | Per-chapter `slug`, `title`, `status`, `word_count`, `open_claim_count`; whole-book `totals` (`word_count`, `open_claim_count`, `chapters_final`, `chapters_total`) |
| `_nonfiction-studio/gate/` (directory listing, then the newest report per chapter slug) | Gate verdict, drift statistic, and drift threshold per chapter |
| `_nonfiction-studio/gate/` (every per-chapter report, human-readable board only) | The verdict and drift statistic of each report, for the Trend and History columns (see "History and trend") |

**Gate verdict, drift statistic, and drift threshold come only from the newest report file per
chapter slug under `_nonfiction-studio/gate/`, never from `progress.json`'s per-chapter `last_gate` field,
never from `progress.json`'s per-chapter `drift_score` field, and (since ADR-0012, voice verdict
scope) never from `_nonfiction-studio/config.json`'s retired `thresholds.drift_score_max` either.**
`last_gate` stays null in every shipped writer by design (the field is reserved for a
later task); a hand-authored fixture may populate it for one chapter as sample content, which
does not make it a real source. `drift_score` is a separate, hook-maintained convenience field
this board never treats as authoritative. The newest report per slug is selected by
lexicographic sort of the compact `YYYYMMDDTHHMMSSZ` timestamp suffix in its filename
(`<slug>.<timestamp>.json`), which equals chronological order by construction - the same rule
`hooks/lib/gate-engine.mjs`'s own report retention and `skills/nfs-status-dashboard/SKILL.md`
both already use. A whole-book `all.<timestamp>.json` report, if present, annotates the totals
only (`wholeBookGate`), not any per-chapter cell.

## Invocation

```
ns-status [--project=<dir>] [--json | --html] [--ascii]
```

## Windows invocation

Bare `ns-status` invocation fails in the Bash tool on Windows; the plugin system does not add
`bin/` to PATH (ADR-0005, bin PATH on Windows). Hook, skill, and agent contexts must resolve the
plugin root first, then invoke:

```
node "<plugin-root>/bin/ns-status" [--project=<dir>] [--json | --html] [--ascii]
```

where `<plugin-root>` is the resolved plugin installation path.

## Flags

| Flag | Type | Description |
|---|---|---|
| `--project=<dir>` | string | Override the book root to `<dir>`. If omitted, the tool walks up from the current directory looking for `_nonfiction-studio/meta.json`. |
| `--json` | boolean | Emit the board as JSON to stdout instead of the human-readable Markdown board. |
| `--html` | boolean | Emit the board as one self-contained HTML page to stdout. Cannot be combined with `--json`. See "HTML book board (`--html`)". |
| `--ascii` | boolean | Draw every glyph the Markdown board adds (the Trend and History columns and the Final bar) in ASCII instead of Unicode. Accepted with `--json`, where it changes nothing. See "Glyphs and `--ascii`". |

## Exit taxonomy

| Exit code | Meaning |
|---|---|
| 0 | Success. There is no findings-based exit code: a highlighted row (drift above ITS OWN row's threshold, or a block verdict) is reported in the board, not signaled through the exit code, because `ns-status` reports state - it does not gate anything. |
| 2 | An argument error (an unknown flag, a flag missing its required value, or `--html` with `--json`), no book root found walking up from the start directory, or an unreadable/malformed `_nonfiction-studio/progress.json` or `_nonfiction-studio/config.json`. Every exit-2 message is prefixed `ns-status: `. |

## Output

### Human-readable board (default)

A Markdown table with columns `#`, `Title`, `Status`, `Words`, `Drift`, `Threshold`, `Open
Claims`, `Gate`, `Trend`, `History`, one row per `progress.json` chapter entry in array order,
followed by a **Totals** row. `Trend` and `History` are the last two columns; see "History and
trend" below. A highlighted row (drift statistic above THAT SAME row's own threshold, or a
`block` gate verdict) carries a leading `!` in its `#` cell. A chapter with no gate report on
record shows `-` in the Drift, Threshold, and Gate cells. Since ADR-0012 (voice verdict scope)
retired `thresholds.drift_score_max`, there is no board-wide threshold to state below the table:
each row's own Threshold cell comes from that SAME chapter's own report,
resolved from its calibration ladder at whatever word count it measured. Below the table, when
`progress.json`'s totals carry a `chapters_total`, a chapters-remaining-to-final count, followed
by a `Final:` progress line when that total is above 0.

Example, against the committed sample book, drawn with `--ascii` (chapter 01's `Threshold` cell
reads `-` here because its committed report, `01-listening-before-speaking.20260810T091000Z.json`,
predates the structured `drift` field and is deliberately kept that way - it is the fixture that
proves the legacy prose-detail fallback described under JSON below):

```
| # | Title | Status | Words | Drift | Threshold | Open Claims | Gate | Trend | History |
|---|---|---|---|---|---|---|---|---|---|
| 01 | Listening Before Speaking | drafted | 528 | 10.86 | - | 0 | pass | `#` | `+` |
| 02 | Finding Your Network | drafted | 527 | - | - | 0 | - | - | - |
| **Totals** | | | **1055** | | | **0** | **0 of 6 final** | | |

6 chapter(s) remaining to final.
Final: [------] 0 of 6
```

### History and trend

The `Trend` and `History` cells describe every per-chapter gate report on disk for that chapter,
not only the newest one. The gate keeps the last 10 reports per chapter slug, so a cell shows at
most 10 glyphs. Both cells draw one glyph per report, oldest first. Reports are the dot-form
`<slug>.<timestamp>.json` files; whole-book `all.<timestamp>.json` reports are excluded. Order is
plain string comparison of the compact timestamp, the same rule used to pick the newest report. A
chapter with no report on record shows a bare `-` in both cells. Every other Trend and History
cell is wrapped in single backticks, in Unicode and in ASCII mode, so it renders as inline code:
the ASCII glyphs include `*` and `~`, which GitHub Markdown would otherwise read as emphasis or
strikethrough. No glyph is a backtick or a pipe.

**History** shows each report's verdict. A report that cannot be read, or whose verdict is not
`pass`, `warn`, `block`, or `skip`, shows `?`.

**Trend** is a drift sparkline: one glyph per report on an eight-level ramp. The statistic is the
one the Drift column uses (the structured `drift.statistic`, else the legacy prose figure). The
level is chosen as follows:

1. If that report has a threshold, the ratio is the statistic divided by that threshold.
2. Otherwise the ratio is the statistic divided by the largest statistic among the chapter's
   reports, or 0 when that largest statistic is 0 or less. A report written before the structured
   `drift` field existed has no threshold, so it is scaled this way.
3. The ratio is clamped to 0 through 1. The level is the ratio times 8, rounded down, and no
   higher than 7.

A report with no statistic (for example one whose stylometry check was skipped, or an unreadable
report) shows a placeholder glyph. A threshold of 0 or less is treated as no threshold.

**Final line.** `Final: <bar> <final> of <total>` follows the chapters-remaining line when the
totals carry a `chapters_total` above 0. The bar has one cell per chapter when the total is 20 or
fewer, and 20 cells above that, with the filled cells rounded down.

### Glyphs and `--ascii`

The glyphs are Unicode by default. `--ascii` switches every glyph the board adds to ASCII. The
flag is the only switch: `ns-status` does not look at the terminal, the locale, or any environment
variable, so the same command prints the same bytes on every platform. An author whose terminal
cannot draw the Unicode glyphs adds `--ascii`.

| Where | Meaning | Unicode | ASCII |
|---|---|---|---|
| History | pass | `U+25CF BLACK CIRCLE` | `+` |
| History | warn | `U+25C6 BLACK DIAMOND` | `~` |
| History | block | `U+2716 HEAVY MULTIPLICATION X` | `X` |
| History | skip | `U+25CB WHITE CIRCLE` | `o` |
| History | any other verdict, or an unreadable report | `?` | `?` |
| Trend | level 0 (lowest) | `U+2581 LOWER ONE EIGHTH BLOCK` | `_` |
| Trend | level 1 | `U+2582 LOWER ONE QUARTER BLOCK` | `.` |
| Trend | level 2 | `U+2583 LOWER THREE EIGHTHS BLOCK` | `:` |
| Trend | level 3 | `U+2584 LOWER HALF BLOCK` | `;` |
| Trend | level 4 | `U+2585 LOWER FIVE EIGHTHS BLOCK` | `=` |
| Trend | level 5 | `U+2586 LOWER THREE QUARTERS BLOCK` | `+` |
| Trend | level 6 | `U+2587 LOWER SEVEN EIGHTHS BLOCK` | `*` |
| Trend | level 7 (highest) | `U+2588 FULL BLOCK` | `#` |
| Trend | a report with no statistic | `U+00B7 MIDDLE DOT` | `?` |
| Final bar | a filled cell | `U+25B0 BLACK PARALLELOGRAM` | `#` |
| Final bar | an empty cell | `U+25B1 WHITE PARALLELOGRAM` | `-` |

In ASCII the Final bar is wrapped in square brackets, as in `[##---]`. The Unicode bar has no
brackets. For a book whose chapter titles are ASCII, `--ascii` output contains no byte above
0x7F. A chapter title that is not ASCII is printed as written.

The glyphs are presentation only. They appear in the Markdown board and never in the JSON.

### Cell escaping

A chapter title, number, status, or gate value is user-supplied text, so the Markdown board makes
each one safe inside a table cell: every `|` is written as `\|`, and every CR or LF is replaced
by one space. A title such as `Part A | Part B` therefore stays in one cell, and a row always has
the header's cell count. This applies to the Markdown board only; the JSON carries the values
unchanged.

### JSON (`--json`)

```json
{
  "chapters": [
    {
      "slug": "01-listening-before-speaking",
      "number": "01",
      "title": "Listening Before Speaking",
      "status": "drafted",
      "wordCount": 528,
      "openClaimCount": 0,
      "drift": 10.86,
      "threshold": null,
      "gate": "pass",
      "unmarked": false,
      "reportPath": "_nonfiction-studio/gate/01-listening-before-speaking.20260810T091000Z.json",
      "highlighted": false
    }
  ],
  "totals": {
    "wordCount": 1055,
    "openClaimCount": 0,
    "chaptersFinal": 0,
    "chaptersTotal": 6,
    "chaptersRemaining": 6
  },
  "wholeBookGate": null
}
```

`unmarked` is `true` when the chapter's newest gate report found the chapter unmarked: no claim
markers in at least 200 words of prose, per [ADR-0020 (zero-marker guard)](../../adr/ADR-0020-zero-marker-guard.md). The
Markdown board then shows `unmarked` in the Open Claims cell instead of 0. It is `false` when the
chapter has no gate report on record.

`reportPath` is always book-root-relative (for example `_nonfiction-studio/gate/<slug>.<timestamp>.json`),
never an absolute filesystem path, and is `null` when the chapter has no gate report on record.
`drift` is the row's own chapter's newest report's drift statistic: it prefers the structured
`drift.statistic` field (PF-14, ADR-0012 voice verdict scope, Decision 2) and falls back to
parsing the legacy prose detail string for a report written before that field existed; `threshold`
is that SAME report's `drift.threshold`, with no prose fallback (a pre-structured-field report,
like the committed example above, reads `null` even though its prose names a number). There is
no top-level `thresholds` object any more: `thresholds.drift_score_max` was retired by
ADR-0012 (voice verdict scope), and no single board-wide threshold replaced it. `chaptersTotal`
and `chaptersRemaining` are both `null` when `progress.json`'s totals carry no `chapters_total`
field. This JSON shape is the source a later task points the `nfs-status-dashboard` skill's
narration at. The JSON carries no history, trend, or glyph field, and `--ascii` does not change
it: the output is byte-identical with and without the flag. Because the `nfs-status-dashboard`
skill renders from this JSON, it does not show the Trend, History, or Final visuals; that is a
named follow-up recorded in
[ADR-0023 (terminal micro-visuals)](../../adr/ADR-0023-terminal-micro-visuals.md).

### HTML book board (`--html`)

With `--html`, `ns-status` prints the book board as one HTML page, drawn by the shared view
renderer in `hooks/lib/views/` ([ADR-0035 (view renderer)](../../adr/ADR-0035-view-renderer.md)).
The page draws the same object `--json` prints, plus the gate history the Markdown board reads:

- tiles for total words, open claims, chapters final and chapters remaining, and the
  whole-book gate verdict when there is one;
- one table row per chapter, with its status, words and a bar scaled to the longest chapter,
  drift and threshold, open claims (`unmarked` as in the Markdown board), the latest gate
  verdict as a text label, and one square per gate report, oldest first, with the verdict as
  a tooltip;
- the same leading `!` on a highlighted row.

Every number on the page is a field of the `--json` object; a test compares them one by one.
The page adds no estimate and no heuristic.

The CLI still writes nothing. Save the page yourself, by convention in the state folder's
`views/` folder, and open it in a browser:

```
node "<plugin-root>/bin/ns-status" --html > _nonfiction-studio/views/book-board.html
```

Create `views/` first if it does not exist. The page is a snapshot: run the command again to
redraw it.

The page is safe to open from disk. It carries no script and no URL, and its content security
policy (`default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'`)
blocks every request. Every value from the book, such as a chapter title, a status or a gate
verdict, is escaped, and class names never come from book data. The bytes are ASCII with LF line
endings: any other character is written as a numeric character reference, so a shell redirect
cannot change the encoding. Every colored mark also carries text, the page follows the light
or dark preference, and it prints cleanly.

## Determinism

Running `ns-status` twice against unchanged project state produces byte-identical output, in
every mode, `--html` included: no generation timestamp is stamped into the output, no number is formatted with a
locale-aware method (`toLocaleString` or `Intl.NumberFormat`, both of which vary by OS locale), and
every path emitted is book-root-relative. The glyph form follows from the `--ascii` flag alone,
never from the terminal or the locale, so the Markdown board is also byte-identical across
platforms for a given form. This follows `ns-statusline`'s own established
convention, for the same reason: this repository's CI runs both an Ubuntu and a Windows leg, and
the two must agree byte for byte.

## The promotion ceremony and automatic demotion

`ns-status` reports the `final` status; it never sets it. Reaching `final` - the terminal state
on the schema's `status` enum (`empty`, `outlined`, `drafting`, `drafted`, `revised`, `gated`,
`final`) - requires a dated human attestation entry in `context/decisions.md`
([format reference](../../formats/decisions.md)): `actor: author` exactly (not a roster slug),
all required fields present, a `links` entry naming the chapter's slug, and either no `kind` or
`kind: final-pass` ([ADR-0032 (provenance and attestations)](../../adr/ADR-0032-provenance-and-attestations.md)).
An entry of any other kind, such as `permissions-reviewed`, never confers `final`. Some planning prose
for this project calls this same terminal state "locked"; there is no separate `locked` value on
the enum - it is `final` under a different name, reused rather than adding an eighth schema value
for a rename that would force a version bump and a migration.

Promotion is a human editing `_nonfiction-studio/progress.json` directly, in a batch that does not also
write the chapter's own file (see below for why). Demotion is automatic and machine-enforced:
`hooks/post-tool-batch.mjs`, `_nonfiction-studio/progress.json`'s sole writer per D-06 (single-writer state
discipline), falls a chapter back to `revised` whenever either holds:

- the chapter reads `final` but no valid attestation names its slug - an unattested promotion
  attempt never takes effect; it is reverted in the same batch it happened in, even when no
  chapter file was written at all, or
- the chapter's own file is written (`Write` or `Edit`) while it is `final` - regardless of
  whether the new content differs from the old, and regardless of whether a matching attestation
  still exists. Any further edit invalidates the prior sign-off: the attestation grammar carries
  no content fingerprint that could tell a genuine revert apart from a coincidence, so the hook
  does not try to guess.

Because the hook demotes on any edit to the chapter's own file, a batch that both edits the
chapter and sets it `final` in `_nonfiction-studio/progress.json` is demoted by the edit half before the
promotion can stand - the attestation must land in its own batch.

The eligibility check - `isEligibleForFinal` in `hooks/lib/status-engine.mjs` - is the one
implementation shared between the hook and this module, so the two cannot disagree about what
"eligible" means. `ns-status` itself never calls it: this CLI stays read-only (see Purpose above)
and trusts `progress.json`'s `status` field verbatim, which the hook has already made
trustworthy by construction before this CLI ever reads it.

## Vocabulary note

This CLI reports project progress and how many chapters remain to reach `final`. It never uses the
tier-climb term `scripts/tier-report.mjs` reserves for a different concept entirely (this plugin's
own self-sufficiency tier climb): the two are unrelated ideas that happen to both describe
"distance to a goal," so this CLI's vocabulary is deliberately kept to "progress" and "remaining."

## Relationship to other CLIs

`ns-status` is the eighth CLI shipped under `bin/` (D-05, five shipped CLIs, grown by one per each
of `ns-statusline`, `ns-notes`, and now `ns-status`; see
[ADR-0009](../../adr/ADR-0009-apparatus-cli.md) for the growth-policy test). It reads the same
`_nonfiction-studio/gate/` report shape [`ns-gate`](./ns-gate.md) writes
([gate report format](../../formats/gate-report.md)), but never runs `ns-gate` itself: `ns-status`
only ever reads reports already on disk, the same performance boundary
[`ns-statusline`](./ns-statusline.md) draws against `_nonfiction-studio/gate/last-gate.json`. Unlike
`ns-statusline`, which is a fail-safe status-bar renderer that always exits 0 and never writes to
stderr, `ns-status` follows this plugin's ordinary CLI exit taxonomy (0 or 2, with the CLI's own
name in every error message), because it has a real operator - a skill or an author - that can act
on a non-zero exit.

## See also

- [ns-gate CLI reference](./ns-gate.md) - writes the per-chapter and whole-book reports this CLI reads
- [ns-statusline CLI reference](./ns-statusline.md) - the always-succeeding status-bar sibling this CLI's exit taxonomy deliberately diverges from, and why
- [gate report format](../../formats/gate-report.md) - the normative shape of the files under `_nonfiction-studio/gate/`
- [decision log format](../../formats/decisions.md) - the normative grammar for `context/decisions.md`, including the promotion attestation shape the ceremony above requires
- [ADR-0009: apparatus CLI](../../adr/ADR-0009-apparatus-cli.md) - the standing growth-policy test this CLI passes
- [ADR-0023: terminal micro-visuals](../../adr/ADR-0023-terminal-micro-visuals.md) - why the glyphs are presentation only and why `--ascii` is an explicit flag
- [ADR-0035: view renderer](../../adr/ADR-0035-view-renderer.md) - why views are static HTML from one renderer, shipped as `--html` on existing CLIs
