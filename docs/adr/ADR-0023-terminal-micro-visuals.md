# ADR-0023: Terminal Micro-Visuals Are Presentation, Chosen by an Explicit Flag

**TL;DR:** `ns-status` now draws a drift trend and a verdict history per chapter, and a final-chapters bar, in its Markdown board. `ns-statusline` now draws the same final-chapters bar as one segment. The glyphs are Unicode by default. An explicit `--ascii` flag switches every glyph the tools add to ASCII. Nothing detects the terminal, the locale, or the environment. The data model and the `--json` output of `ns-status` do not change. The status line gets only the final-chapters bar, because gate history would break the performance invariant of ADR-0008.

- Status: Accepted. The roadmap item OPP-V08 (terminal micro-visuals) specified this design. The record ships with its implementation.
- Date: 2026-11-30
- Related: [ADR-0008 (status HUD)](ADR-0008-status-hud.md) set the status line's performance invariant and its fail-safe contract. [ADR-0009 (apparatus CLI)](ADR-0009-apparatus-cli.md) set the rule that a CLI's computation lives in an engine module. The CLI pages are [ns-status](../reference/cli/ns-status.md) and [ns-statusline](../reference/cli/ns-statusline.md). The gate report shape is in [docs/formats/gate-report.md](../formats/gate-report.md).
- Decision: THE GLYPHS ARE PRESENTATION ONLY AND NEVER REACH `--json`; UNICODE IS THE DEFAULT AND `--ascii` IS THE ONLY SWITCH; THE STATUS LINE DRAWS ONLY THE FINAL-CHAPTERS BAR; THERE IS NO WORDS-AGAINST-TARGET BAR.

---

## Context

An author reading `ns-status` sees one number per chapter for drift and one verdict for the gate. Both describe only the newest gate report. The gate keeps the last ten reports per chapter, so the direction of travel is already on disk: whether drift is falling, and whether the last few runs passed. Nothing shows it. The status line shows the count of chapters that are final only as prose in the totals row of the board, and not at all in the status line.

Small text glyphs can show both without a dashboard, a new file, or a new dependency. They also raise three questions: whether they may change the data a script reads, how a terminal that cannot draw them is served, and how much work the status line may do on every assistant message.

## Decision

### 1. The glyphs are presentation only

The Trend column, the History column, the Final line, and the status-line segment are drawn from data the engines already compute or read. They appear in human-readable output only. The board object that `ns-status` serializes with `--json` is built without them, and the history is read by a separate function, `computeGateHistories`, that only the Markdown renderer calls. So `--json` is byte-identical to its output before this record, with or without `--ascii`. A test compares it against output captured from the unchanged code.

The tools that read `--json` are unaffected. That includes the `nfs-status-dashboard` skill (see "What this does not do", below).

### 2. Unicode is the default and `--ascii` is the only switch

The default form uses Unicode glyphs. The `--ascii` flag switches every glyph the tools add to a plain ASCII form. The choice is the caller's alone. No code checks a terminal capability, a locale variable, or any other part of the environment.

The reason is determinism. This repository's CI runs an Ubuntu leg and a Windows leg, and both must produce byte-identical output for the same project. A choice that depended on the terminal or the locale would make the same command print different bytes on different machines, and a test could not state one expected output. An explicit flag gives one expected output per form. An author whose terminal cannot draw the glyphs adds the flag once, in whatever alias or `statusLine` command line they use.

The glyph tables are in the CLI pages, each Unicode glyph named by its code point. Every non-ASCII glyph is written as a `\u` escape in source, so no source file carries a non-ASCII character.

### 3. How each visual is drawn

**History.** One glyph per gate report on disk for the chapter, oldest first, from the report's verdict. Reports are the dot-form `<slug>.<timestamp>.json` files; whole-book `all.<timestamp>.json` reports are excluded. Order is plain string comparison of the timestamp, the rule `selectNewestGateFilenames` already uses. A report that cannot be read, or whose verdict is not one of the four, shows `?`.

The Markdown board writes every non-empty Trend and History cell as inline code, in Unicode and in ASCII mode. Some ASCII glyphs (`*`, `~`) are Markdown emphasis characters, and a run such as `~~` would render as strikethrough. The no-report sentinel stays a bare `-`. No glyph is a backtick or a pipe, and a test asserts it. The renderer also escapes a `|` in a title, number, status, or gate value as `\|` and turns a CR or LF into a space, so a user-supplied value cannot add a column or end a row.

**Trend.** One glyph per report, oldest first, on an eight-level ramp. A report with a threshold is scaled against that threshold. A report without one, which includes every report written before the structured `drift` field existed, is scaled against the largest statistic in the chapter's row, or against nothing when that is 0. The ratio is clamped to 0 through 1, and the level is the ratio times 8, rounded down and capped at 7. A report with no statistic shows a placeholder glyph. No ASCII level is `-`, because a chapter with one report has a one-glyph Trend cell, and a `-` there would read like the board's `-` for a chapter with no report at all. The statistic is the one `ns-status` already shows in the Drift column, so a legacy report's prose is read the same way.

A threshold of 0 or less is treated as no threshold, because dividing by it has no meaning. The gate does not write one, so this guard covers only a hand-edited report.

**Final bar.** The board draws `Final: <bar> <final> of <total>` when the totals carry a chapter total above 0. The bar has one cell per chapter up to 20 chapters, and 20 cells above that, with the filled cells rounded down. The filled count is floor((done / total) * width): the division comes first, so a huge count (2e307 of 1e308) cannot overflow the product to Infinity and draw a full bar. Both tools draw a bar only when `hooks/lib/glyphs.mjs`'s `isBarCount` accepts the counts: finite integers, the final count at least 0, the total above 0. The status line draws the same bar with a width of 10.

### 4. The status line gets only the final-chapters bar

ADR-0008 fixes the status line's cost: at most four small file reads, no directory walk, and no subprocess, on every assistant message. Gate history needs a directory listing and a read of up to ten files per chapter. That breaks the invariant, so the status line draws no history and no trend.

The final-chapters bar needs only `progress.json`, which the status line already reads. It adds one segment, `final <bar> <final>/<total>`, directly after the words segment. It appears only when both totals fields are integers, with the final count at least 0 and the total above 0. A malformed totals field omits this one segment and nothing else, and the status line still never throws and always exits 0.

This feature adds zero file reads. One clarification of ADR-0008's count, which this record does not change: ADR-0008 counts four small files, but root discovery also reads an adopted book's `nonfiction-studio.json` pointer file, so an adopted book's status line already took more than four reads before this record. Root discovery reads that pointer twice (once to probe for adoption, once to parse it). The status line formerly read it two more times, because it asked for the state folder twice after discovery had resolved it. It now reuses the state folder discovery returned, so an adopted book's status line reads the pointer exactly twice. A standard-layout book with a pointer file reads it once, and a book with no pointer file reads none.

### 5. No words-against-target bar

A bar of words written against the book's word target is an obvious third visual. It is not built, because no shipped writer fills `targets.word_count` in `config.json`. The honest-gap comment on `deriveWordTarget` in `hooks/lib/statusline-engine.mjs` records this: the target an author sets in intake lives as prose in `context/brief.md`. A bar with no target would either never appear or would need an invented target. This record revisits the bar when a writer for the field exists.

## What this does not do

- **The `nfs-status-dashboard` skill does not show these visuals.** The skill renders its board from `ns-status --json`, which this record leaves unchanged. Giving the skill the visuals means either teaching it to run the Markdown mode or adding fields to the JSON, and both are separate decisions. Changing the skill also moves its version under ADR-0017 (per-skill versioning). This is a named follow-up and is not done here.
- **It does not detect a terminal that cannot draw the glyphs.** An author in such a terminal sees a broken glyph until they add `--ascii`.
- **It does not predict drift.** The trend shows the reports on disk, at most ten per chapter. It makes no claim beyond them.

## Alternatives considered

- **Detect Unicode support from the locale or terminal.** Rejected. Detection would make output differ between the two CI legs and between machines, and a byte-identical promise would no longer hold. An explicit flag costs the author one word.
- **Make ASCII the default.** Rejected. Unicode glyphs read faster, and the common terminals draw them. The flag serves the rest.
- **Add the history to the status line from `last-gate.json`.** Rejected. That file holds one report, so it cannot show a history. Walking the gate directory breaks the invariant in ADR-0008.
- **Put the trend and history in the `--json` output.** Rejected. A glyph is a presentation of data, not data, and a change to the JSON shape is a change to a contract the dashboard skill reads. A script that wants the history can read the report files, which the gate report format documents.

## Consequences

- `hooks/lib/glyphs.mjs` is new. It owns the glyph tables, the trend rule, and the bar arithmetic, so the two tools cannot disagree about them. `hooks/lib/status-engine.mjs` and `hooks/lib/statusline-engine.mjs` import it.
- `ns-status` takes `--ascii`. `ns-statusline` takes `--ascii` with or without `--subagent`. In the status line, `--ascii` also changes the promise truncation marker from U+2026 to three periods.
- The Markdown board has two more columns, `Trend` and `History`, and a final line. A reader that parsed the old eight-column board by position needs no change, because the new columns come last. The `--json` output is the supported interface for a reader.
- Tests: `tests/engines/status-visuals.test.mjs`, `tests/engines/status-visuals-cli.test.mjs`, and `tests/engines/statusline-visuals.test.mjs`, with the `status-trend` fixture and the pre-change JSON goldens under `tests/engines/fixtures/`. The rendering tests were written and run red first.
