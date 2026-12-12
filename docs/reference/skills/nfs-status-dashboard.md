---
title: "nfs-status-dashboard skill reference"
description: "Reference for the nfs-status-dashboard skill - the read-only project overview that fronts bin/ns-status in a single Bash call and renders the per-chapter status, word count, drift statistic, open claims, and gate verdict directly from its JSON output; writes nothing"
audience: "non-engineer"
level: "beginner"
tags: ["skill", "status", "dashboard", "progress", "overview", "gate"]
---

# nfs-status-dashboard

The `nfs-status-dashboard` skill renders a read-only per-chapter project overview by fronting `bin/ns-status` in a single Bash call. It is a Phase 1 skill specified in S-06 3.9 (skills and invocation surface) and governed by D-06 (single-writer state discipline) and S-08 (schemas and file formats) sections 3 and 11.

## Purpose

`nfs-status-dashboard` gives the author an at-a-glance view of their book's state: how far each chapter has progressed, how many words have been written, whether drift or coverage issues have been flagged by a gate run, and which chapters still need a gate run. The skill resolves the plugin root, invokes `bin/ns-status --json`, and renders the result: every status value, word count, open-claim count, drift statistic, gate verdict, threshold value, and highlight decision in the rendered table is read directly from a field the CLI has already computed. The skill performs no arithmetic, parses no number out of prose, and compares nothing against a threshold itself.

**Column sourcing.** Every cell comes directly from `bin/ns-status`'s JSON output. The CLI itself reads `_nonfiction-studio/progress.json` for status, word count, and open claims (hook-maintained truth per TSK-050b (progress entry ownership)); and lists `_nonfiction-studio/gate/` for the newest dot-form gate report per chapter slug to supply drift statistic, drift threshold, and gate verdict (filenames `<slug>.<YYYYMMDDTHHMMSSZ>.json`; newest identified by lexicographic sort of the timestamp suffix). Since ADR-0012 (voice verdict scope) retired `thresholds.drift_score_max`, `_nonfiction-studio/config.json` is not read for this at all: each chapter's own threshold comes from that SAME chapter's newest report, not a single board-wide config value. A chapter with no gate report on record shows "-" in the Drift, Threshold, and Gate cells. Whole-book `all.<YYYYMMDDTHHMMSSZ>.json` reports annotate the totals row only, not per-chapter cells. The `progress.last_gate` and `progress.drift_score` per-chapter fields are never treated as authoritative; see the [ns-status CLI reference](../cli/ns-status.md) for the full derivation.

**Status vocabulary.** The Status column displays the committed schema enum values verbatim: `empty`, `outlined`, `drafting`, `drafted`, `revised`, `gated`, `final`. No mapping or renaming is applied. `final` is a real terminal state: reaching it requires a dated human attestation entry in `context/decisions.md`, and editing a chapter's file after it reaches `final` automatically falls it back to `revised`, both enforced by `hooks/post-tool-batch.mjs` rather than by this skill or by `bin/ns-status`. See [ns-status's ceremony section](../cli/ns-status.md#the-promotion-ceremony-and-automatic-demotion) for the full rule; this skill only ever displays whatever `status` value the CLI's JSON output already carries.

**Highlight mechanism.** A row is highlighted when `bin/ns-status`'s JSON marks its `highlighted` field `true` - the CLI's own determination that either the drift statistic exceeds that SAME row's own `threshold` field (both sourced from the chapter's own newest gate report; ADR-0012, voice verdict scope, Decision 2), or the newest gate report carries a `block` verdict. The skill reads that field directly; it never re-derives the comparison.

**The skill writes nothing.** No file writes, no `_nonfiction-studio/` mutations, no agent invocations. Grep-provable against the skill body.

**No agents invoked.** This skill has no chain edges.

## Invocation

```
/nonfiction-studio:nfs-status-dashboard
```

No argument is accepted or needed.

Alternate entry points:
- Via the `nfs-start` dispatcher: routes here from Path 4 (Review quality and status) before offering `nfs-check-chapter`
- Author asks "how is my book going" or "show me the project status"

## Inputs and Outputs

### Inputs

| Path | When it is read | Why |
|---|---|---|
| `_nonfiction-studio/progress.json` | By `bin/ns-status`, via its Step 2 `--project=.` invocation | Chapter status, word count, open_claim_count, totals block |
| `_nonfiction-studio/gate/` | By `bin/ns-status`, via its Step 2 `--project=.` invocation | Drift statistic, per-chapter drift threshold, and gate verdict per chapter (each from that SAME chapter's own newest report; ADR-0012, voice verdict scope, Decision 2); newest all-report for the totals annotation |

The skill itself performs no file reads beyond the plugin-root lookup in Step 1; every project-state read happens inside `bin/ns-status`.

### Outputs

The skill writes no files and performs no state mutations.

The rendered Markdown table appears in the conversation only.

## Flow Summary

The skill runs three steps.

1. **Resolve the plugin root.** The same resolver every CLI-wrapper skill in this plugin uses: tries the running copy's own root first (the path Claude Code writes into the resolver command when the skill loads, used only when it is a fully qualified path, `bin/ns-stylometry` under it is a file, and its plugin manifest names this plugin), then reads `installed_plugins.json` in the Claude config directory (a marketplace install, verified by confirming `bin/ns-stylometry` exists under the candidate path; the newest installed version wins if more than one is present), then a local self-marketplace entry in `settings.json`, then a plugins-cache scan (versioned and legacy layouts), then the current working directory (the same routine as `skills/nfs-new-book/SKILL.md` Step 4). If nothing resolves, the skill halts and names the config directory and the `installed_plugins.json` path it attempted; `bin/ns-status` is never invoked.

2. **Single Bash invocation.** Runs exactly one Bash call: `node "<plugin-root>/bin/ns-status" --project=. --json`. Captures the exit code, stdout (JSON), and stderr. No directory listing, no separate Read calls, and no other CLI invocation happen anywhere in this skill.

3. **Present the result (exit-code mapping).** `bin/ns-status` has no findings-based exit code; a highlighted row is reported inside the board, not signaled through the exit code.
   - **Exit 0:** parses stdout as the board JSON and renders the table, totals row, and footer directly from its fields (see "Column Reference" below), then presents the next-actions list (see "Next Actions" below).
   - **Exit 2:** never renders a table. Routes on the stderr message: "No book root found" or an ENOENT-shaped "Cannot read progress.json" routes to `nfs-new-book`; any other message (a malformed `progress.json`, `config.json`, or `meta.json`, or an internal argument error) routes to `nfs-doctor`.

## Column Reference

| Column | JSON field | Value when absent |
|---|---|---|
| # | `chapters[].number`, prefixed `! ` when `chapters[].highlighted` is `true` | always present |
| Title | `chapters[].title` | always present |
| Status | `chapters[].status` (schema enum, verbatim) | always present |
| Words | `chapters[].wordCount` | always present |
| Drift | `chapters[].drift` | `-` when `null` |
| Threshold | `chapters[].threshold` (that SAME chapter's own newest report's resolved calibration-ladder threshold; ADR-0012, voice verdict scope, Decision 2) | `-` when `null` |
| Open Claims | `chapters[].openClaimCount`, or `unmarked` when `chapters[].unmarked` is `true` and the count is 0 | always present; `unmarked` comes from the chapter's newest gate report, per [ADR-0020 (zero-marker guard)](../../adr/ADR-0020-zero-marker-guard.md) |
| Gate | `chapters[].gate` | `-` when `null` |

The totals row reads `totals.wordCount`, `totals.openClaimCount`, `totals.chaptersFinal`, and (when not `null`) `totals.chaptersTotal`; the top-level `wholeBookGate`, when not `null`, annotates the totals row. There is no board-wide threshold footer: since ADR-0012 (voice verdict scope) retired `thresholds.drift_score_max`, each row already carries its own Threshold cell above. When not `null`, `totals.chaptersRemaining` appears as its own line. See the [ns-status CLI reference](../cli/ns-status.md#json---json) for the full JSON shape.

## Status Vocabulary

The seven valid status values and their lifecycle position (from S-08 section 3 and the committed progress schema):

| Value | Lifecycle position |
|---|---|
| `empty` | Chapter slot created; no content yet |
| `outlined` | Chapter outline committed |
| `drafting` | Draft pass in progress |
| `drafted` | Draft complete; not yet gated |
| `revised` | Revision pass complete |
| `gated` | Gate run passed |
| `final` | Author sign-off complete |

## Next Actions

Presented after the table and footer, on exit 0 only:

- For each chapter whose `gate` field is `null`: suggest `/nonfiction-studio:nfs-check-chapter <slug>`.
- For each chapter whose `openClaimCount` is greater than 0, or whose `unmarked` is `true`: suggest `/nonfiction-studio:nfs-fact-check <slug>`.
- For each chapter with `highlighted: true` and `gate` equal to `block`: suggest `/nonfiction-studio:nfs-check-chapter <slug>` to inspect the blocking check details.
- For each chapter with `highlighted: true` and `gate` not equal to `block`: note that `revise-pass` is Phase 2 scope and not available in v1; suggest `/nonfiction-studio:nfs-draft <slug>` to revise, then re-run `/nonfiction-studio:nfs-check-chapter <slug>`.
- If any chapter has a non-null `gate` paired with a null `drift`: that chapter's stylometry check did not run on its latest gate report (most commonly a baseline missing or predating `marker_set_version`), even though the gate otherwise reads `pass`. Name every chapter matching this pairing and suggest `/nonfiction-studio:nfs-capture-voice`, then re-run `/nonfiction-studio:nfs-check-chapter <slug>` for each named chapter.
- Always, last: a note that the same board can be drawn as a self-contained HTML page with `ns-status --html`, saved by convention in the state folder's `views/` folder. The skill names the command but does not draw or save the page; see the [ns-status CLI reference](../cli/ns-status.md) and [ADR-0035 (view renderer)](../../adr/ADR-0035-view-renderer.md).
- If every chapter has a non-null `gate`, no chapter has open claims, no chapter is unmarked, no chapter is highlighted, and no chapter pairs a non-null `gate` with a null `drift`: state that no immediate action is required and name the next un-started chapter (the first entry with `status` in `empty`, `outlined`, or `drafting`).

## Progress.json and the Totals Row

The totals row comes from `bin/ns-status`'s JSON `totals` object, which the CLI derives from `progress.json.totals` - the field the PostToolBatch hook recomputes on every write, so neither the CLI nor the skill sums the chapters array itself. The fields used are:

- `totals.wordCount` - total word count across all chapters
- `totals.openClaimCount` - total open claims across all chapters
- `totals.chaptersFinal` - count of chapters at status `final`
- `totals.chaptersTotal` and `totals.chaptersRemaining` - total chapter count and the remaining-to-final count (both `null` when `progress.json`'s totals carry no `chapters_total` field)

If a whole-book `all.<ts>.json` gate report is present in `_nonfiction-studio/gate/`, the JSON's top-level `wholeBookGate` carries its verdict, which the skill appends to the totals row as `(whole-book gate: <verdict>)`.

## Surface Behavior

The dashboard renders identically on all three surfaces per D-14 (three-surface compatibility). The Bash tool, used for plugin-root resolution and the single `bin/ns-status` invocation, is available on all surfaces. The output is a Markdown table presented in the conversation.

## Failure Behavior

**Plugin root cannot be resolved.** Step 1 halts before invoking `bin/ns-status`. Reports the config directory and the `installed_plugins.json` path attempted. No table is rendered.

**No book root found.** Step 3 halts on the "No book root found" stderr message with the not-initialized message and routes to `/nonfiction-studio:nfs-new-book`. No table is rendered.

**`_nonfiction-studio/progress.json` missing.** Step 3 halts on the ENOENT-shaped `Cannot read progress.json` stderr message and routes to `/nonfiction-studio:nfs-new-book`. No table is rendered.

**Any other `bin/ns-status` error.** A malformed `progress.json`, `config.json`, or `meta.json`, or an internal argument error, all route to `/nonfiction-studio:nfs-doctor` with the stderr content verbatim. Never renders a partial or incorrect dashboard; partial data is more misleading than a clear error.

**Missing or empty gate directory.** Not a halt condition. `bin/ns-status` returns `null` for `drift` and `gate` on every chapter with no matching report; the skill renders "-" for both cells and Next Actions suggests running the quality gate for every such chapter.

**Missing `_nonfiction-studio/config.json`.** Not a halt condition: `hooks/lib/bible.mjs` returns `config: null` when the file does not exist, and since ADR-0012 (voice verdict scope) retired `thresholds.drift_score_max`, `bin/ns-status`'s board computation does not read `config.json` for the threshold in any case.

**Unreadable (malformed) `_nonfiction-studio/config.json`.** This IS a halt condition, unlike the missing case above: `hooks/lib/bible.mjs` throws `BibleError` (`CONFIG_READ_ERROR`) when `config.json` exists but fails to parse, and `bin/ns-status` exits 2 - covered by the "Any other `bin/ns-status` error" case above, which routes to `nfs-doctor`.

## Worked Example

See [nfs-status-dashboard.example.md](./nfs-status-dashboard.example.md) for a condensed transcript of a `nfs-status-dashboard` run over the committed two-chapter sample book "The Quiet Network" (see `examples/sample-book/`). The example is grounded in a live `bin/ns-status --json` run against a scratch copy of the fixture, made outside the repository; every value in the rendered table is quoted verbatim from that run's JSON output, not hand-authored.
