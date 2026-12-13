# Gate Report Format

**Purpose.** This is the normative grammar for gate report files under `_nonfiction-studio/gate/`, one file per gate run, defined in S-08 (schemas and file formats) section 11. `bin/ns-gate` writes a gate report file at the end of every run; `bin/ns-status` (via `hooks/lib/status-engine.mjs`) reads the newest one per chapter slug, and the `nfs-status-dashboard` skill narrates that CLI's JSON output rather than reading a report file itself. The file `_nonfiction-studio/gate/last-gate.json` carries the most recent gate debt for each chapter and is the SessionStart gate-debt input per S-07 (hooks and scripts); it is written by the `Stop` hook, not `bin/ns-gate` itself (see "Consumed by", below). `progress.json`'s `last_gate` per-chapter field is reserved in the schema and unpopulated in v1: no component writes it during a live gate run. Every field name, value constraint, and structural rule below is authoritative. A parser author must be able to implement a conformant reader without consulting any other document.

Paths on this page use the default state folder, `_nonfiction-studio/`. A book can give that folder another name, recorded in `nonfiction-studio.json` at the book root; see [ADR-0015 (state folder name)](../adr/ADR-0015-state-folder-name.md).

## Filename pattern

Gate report files follow this naming rule:

```
_nonfiction-studio/gate/<chapter-slug>.<YYYYMMDDTHHMMSSZ>.json
```

For example: `_nonfiction-studio/gate/03-the-signal.20260717T154022Z.json`. The timestamp is compact ISO 8601 in UTC, with no colons or hyphens in the time component. `<chapter-slug>` is the chapter's file name without `.md`. In a book the plugin created, that is the two-digit ordinal plus kebab title. In an adopted book it can be any file name, per [ADR-0016 (adopting an existing book)](../adr/ADR-0016-adopting-an-existing-book.md), including one with dots or spaces. A reader therefore parses a report's file name from the right: the extension is the last dot-separated segment, the timestamp is the one before it, and everything before that is the slug.

## Record structure

Each gate report is a JSON object with these top-level fields:

| Field | Type | Required | Allowed values and notes |
|---|---|---|---|
| `version` | integer | required | Bible schema major; must equal `meta.json` `schema_version` (currently `2`) |
| `chapter` | string | required | The chapter slug; matches the filename stem prefix |
| `ts` | string | required | RFC 3339 UTC timestamp of the gate run |
| `verdict` | enum | required | One of `pass`, `warn`, `block`, `skip`; the most severe per-check verdict, subject to config coercions |
| `checks` | array | required | One entry per gate check run (see Check entry below) |

### Check entry fields

Each entry in the `checks` array carries:

| Field | Type | Required | Allowed values and notes |
|---|---|---|---|
| `check` | string | required | The check name as it appears in `config.json` `gate.checks` |
| `verdict` | enum | required | One of `pass`, `warn`, `block`, `skip` |
| `detail` | string | required | A human-readable summary of the check finding |
| `evidence` | array of strings | required | Bible-relative pointers to the supporting evidence: file paths with optional line anchors (for example, `chapters/03-the-signal.md#L44`) or JSON pointers into `progress.json` (for example, `_nonfiction-studio/progress.json#/chapters/2/drift_score`) |
| `next` | string or null | required | The recommended author action, or `null` when the verdict is `pass` or `skip` |
| `drift` | object | only on the `stylometry` entry | The structured drift field (ADR-0012, voice verdict scope, Decision 2; PF-14) - see "The stylometry entry's `drift` field", below. No other check entry carries this field; `version` stays `2` for its addition (additive, and no shipped validator asserts the check-entry key set exhaustively except one test in the implementation wave's own test suite). |

### The stylometry entry's `drift` field

Since ADR-0012 (voice verdict scope), the `stylometry` check entry alone carries a structured
sibling to `detail`, closing PF-14 (structured drift field) - the register item for a consumer
that needs to parse the drift statistic and threshold as numbers rather than out of a prose
sentence:

```json
"drift": {
  "regime": "chapter",
  "statistic": 1.42,
  "threshold": 3.87,
  "worst_marker": "contraction_rate",
  "worst_chapter": "chapters/01-listening-before-speaking.md",
  "per_chapter": [
    { "file": "chapters/01-listening-before-speaking.md", "statistic": 1.42, "worst_marker": "contraction_rate" }
  ],
  "skipped": [
    { "file": "chapters/02-finding-your-network.md", "reason": "below 50 scorable words" }
  ]
}
```

| Field | Type | Notes |
|---|---|---|
| `regime` | enum | `"chapter"` or `"book"`, read from the stored baseline's own calibration (never re-derived by the gate) |
| `statistic` | number or null | The verdict statistic (max standardized deviation, \|z\|) that drove (or, in book regime below the word floor, would have driven) the verdict; `null` only when every chapter was skipped |
| `threshold` | number or null | The calibrated threshold `statistic` is compared against, resolved from the baseline's calibration ladder at the scored word count; `null` only when every chapter was skipped |
| `worst_marker` | string or null | The marker attaining `statistic` |
| `worst_chapter` | string or null | Chapter regime only: the bible-relative file of the chapter attaining `statistic`; always `null` in book regime (the aggregate, not one chapter, drives the verdict) |
| `per_chapter` | array | One entry per SCORED chapter (`{ file, statistic, worst_marker }`), advisory in book regime, verdict-driving in chapter regime |
| `skipped` | array | One entry per chapter below the scorable-word floor (`{ file, reason }`), advisory only, in either regime |

Numbers in this field are JSON numbers, never strings. In chapter regime, the check verdict
derives from the worst SCORED chapter; a chapter below the scorable-word floor is skipped, never
crashes the check, and an all-skipped book passes with an advisory detail. In book regime, the
verdict derives from the aggregate alone once it reaches the book-verdict word floor; below the
floor the check reports pass-with-advice and never blocks, regardless of the aggregate statistic.

### The claim_coverage entry

Open markers follow the check's configured mode, as for any deterministic check. An unmarked chapter, one with no claim markers and at least 200 words of prose, is always `warn`, in every mode, per [ADR-0020 (zero-marker guard)](../adr/ADR-0020-zero-marker-guard.md); the entry's verdict is the more severe of the two. An unmarked chapter adds the signal token `claim_coverage.unmarked` to `detail` and its chapter path, with no line anchor, to `evidence`. A claim marker whose EV entry cites an SRC ID missing from `research/sources.md` is also always `warn`, per [ADR-0021 (orphan sources in the gate)](../adr/ADR-0021-orphan-sources-in-the-gate.md). It adds the signal token `claim_coverage.orphan-source` to `detail`, naming each missing SRC ID and the EV entries that cite it, and adds each citing marker as `<chapter>#L<line>`, then `research/sources.md`, to `evidence`. Neither finding changes the coverage arithmetic. The entry keeps the shape of every other check entry.

#### Risk tiering with `routine_mode`

A book can opt in to tiering open claims by risk, per [ADR-0031 (claim risk field)](../adr/ADR-0031-claim-risk-field.md), with one key on the check in `_nonfiction-studio/config.json`:

```json
"claim_coverage": { "enabled": true, "mode": "block", "routine_mode": "warn" }
```

- **Without the key, nothing changes.** Every open claim follows `mode`, whatever its entry's `risk` value says, and `detail` reads exactly as it did before the key existed.
- **With the key, open claims split in two.** An open `[claim: EV-nnnn]` marker whose entry says `risk: routine` takes `routine_mode`. Every other open claim keeps `mode`: an entry with another value, an entry with no value or an invalid one, a marker whose entry is missing, an `[UNVERIFIED]` tag, and an orphan `[SOURCE-UNVERIFIABLE]`. The open-claim verdict is the more severe of the two, and it combines with the unmarked and orphan-source findings above as before.
- **`detail` names the split**, for example `1 open claim(s) at block (named-living-person); 4 open routine claim(s) at warn; claim_coverage.claim`. The labels in parentheses are the risk values of the non-routine open claims, with `unclassified` for any that have none, sorted by code point. `evidence` still lists every open claim.
- **`routine_mode` only softens.** Its allowed values are `warn` and `block`. A value stricter than the check's own `mode` (for example `block` under `mode: "warn"`) is clamped to `mode`, and the gate prints a coercion notice. Any other value, including `off`, is ignored with a notice, so no claim is tiered.
- **The cap still applies.** The top-level `gate.mode` cap from D-03 (layered Stop gate) still governs the aggregate verdict, and the unmarked and orphan-source findings keep their fixed `warn`.
- **The settings file does not reach the key.** `.claude/nonfiction-studio.local.md` has no per-check key, so a `routine_mode` written there is ignored; see [the settings format](settings.md).
- **The coverage arithmetic does not change.** A routine open claim is still an open claim: `ns-claims` counts it, and its own exit code still follows open markers alone.

### The overlap check entry

Since Wave 1 exit Task 7 (the seventh configurable gate check), `overlap` reports local n-gram
overlap between chapter prose and the author's own research corpus (`hooks/lib/overlap-engine.mjs`,
also used directly by `bin/ns-overlap`): every file in `research/packets/*.md`, every non-empty
`verbatim` field in `research/evidence-log.md`, and (when present) every file in
`context/prior-work/*.md`. It carries the standard five check-entry fields only - no structured
sibling field the way `stylometry` carries `drift`.

- `detail` names the worst finding (the longest merged span) by chapter, source, and word count,
  for example `2 overlap finding(s); worst: chapters/03-the-signal.md <- research/packets/
  01-interview.md (30 word(s)); overlap.unlicensed-lift`. When any span was excluded as properly
  quoted-and-anchored (`[quote: EV-nnnn]`), the detail also names how many, informationally.
- `evidence` lists the offending chapter files only, deduplicated - never a `#Lnn` line anchor,
  since the underlying engine reports token offsets into normalized text, not source line numbers.
- `next` recommends quoting and citing the source verbatim, or rewriting the passage, to resolve
  each flagged span.
- Default mode is `warn`. Unlike `quote_fidelity` and `thesis_alignment`, `overlap` is fully
  deterministic and is NOT structurally coerced: an author can opt it into `block` via the normal
  D-03 double opt-in (top-level `gate.mode` plus this check's own `mode`, both away from their
  warn-mode defaults).
- The minimum merged-span word length to flag is `thresholds.overlap_min_words` (default 15,
  matching `bin/ns-overlap`'s own `--min-words` default), settings-overridable the same way every
  other threshold is (Wave 1 exit Task 2).

### The promise_coverage entry

`promise_coverage` ([ADR-0033 (promise ledger)](../adr/ADR-0033-promise-ledger.md)) reports the promises a book has made and not yet paid, from the ledger at `structure/promise-ledger.md` and the `[promise:]` and `[pays:]` anchors in the chapters; see [the promise ledger format](promise-ledger.md). It carries the standard five check-entry fields only.

- **No ledger, no entry.** When `structure/promise-ledger.md` does not exist, the report has no `promise_coverage` entry at all, not even a `skip`, whether or not `--check` names `promises`. A book without a ledger therefore gets the same report, exit code and measurements it got before the check existed.
- `detail` names the count and the first finding type, then the payoff-coverage number and the pending count, for example `1 unpaid promise(s); promise_coverage.unpaid; payoff coverage 0/1; 1 pending`. A clean book reads `no promise findings; payoff coverage 1/1; 1 pending`.
- `evidence` lists `file#Lline` pointers, one per finding location.
- `next` recommends adding the missing `[pays:]` anchor or fixing the listed anchors and ledger entries, then running `ns-claims --promises` again.
- Default mode is `warn`. The check is deterministic and is NOT structurally coerced: it can block only under the normal D-03 double opt-in, this check's `mode` set to `block` and the top-level `gate.mode` away from `warn`. The settings file has no per-check key, so it cannot raise this check alone.
- Disabled or mode `off` is `skip`. A book that has not adopted the `structure` element ([ADR-0016 (adopting an existing book)](../adr/ADR-0016-adopting-an-existing-book.md)) gets `skip` with the signal token `promise_coverage.not-adopted`.
- A run scoped to one chapter keeps the findings located in that chapter and those due in it, and the counts stay whole-book ([ADR-0025 (continuity chapter scope)](../adr/ADR-0025-continuity-chapter-scope.md)).

### Verdict values

| Value | Meaning |
|---|---|
| `pass` | The check found no issues |
| `warn` | The check found issues that do not block the session |
| `block` | The check found issues that stop the session, subject to coercions in `config.json` |
| `skip` | The check was not run (disabled in `config.json` or skipped due to missing data) |

## Placement and retention rules

- Reports are written atomically by `bin/ns-gate` to `_nonfiction-studio/gate/<slug>.<YYYYMMDDTHHMMSSZ>.json` at the end of every gate run.
- The `Stop` hook (`hooks/stop-gate.mjs`), not `bin/ns-gate` itself, separately writes `_nonfiction-studio/gate/last-gate.json`: it spawns `bin/ns-gate` as a subprocess and copies the subprocess's stdout verbatim into `last-gate.json` via temp-file-plus-rename. This file carries the most recent gate result for the chapter and is the gate-debt input read by the `SessionStart` hook per S-07 (hooks and scripts). `bin/ns-gate`, run directly (for example from CI or a manual invocation with no Stop hook in the loop), never touches `last-gate.json`.
- The top-level `verdict` is the most severe per-check verdict, subject to the coercions in `config.json` section 4: judgment checks (`thesis_alignment`) are coerced from `block` to `warn`; the top-level `gate.mode` setting governs whether `block` verdicts actually stop the session.
- Retention mirrors the snapshot policy: the last 10 reports per chapter slug are kept; older reports are pruned by `bin/ns-gate` at creation time.
- `bin/ns-gate` writes ONLY under `_nonfiction-studio/gate/` per D-06 (single-writer state discipline): it never touches `progress.json` or any bible file. The `progress.json` `last_gate` per-chapter field stays reserved and unpopulated in v1 regardless of how many gate runs have occurred.

## Example

```json
{
  "version": 2,
  "chapter": "03-the-signal",
  "ts": "2026-07-17T15:40:22Z",
  "verdict": "block",
  "checks": [
    {
      "check": "claim_coverage",
      "verdict": "block",
      "detail": "2 factual sentences without a resolved marker",
      "evidence": ["chapters/03-the-signal.md#L44", "chapters/03-the-signal.md#L61"],
      "next": "Add a [claim: EV-nnnn] marker or tag the sentence [UNVERIFIED]."
    },
    {
      "check": "prompt_scrub",
      "verdict": "pass",
      "detail": "no agent scaffolding or prompt residue found",
      "evidence": [],
      "next": null
    },
    {
      "check": "stylometry",
      "verdict": "warn",
      "detail": "worst chapter chapters/03-the-signal.md (worst marker contraction_rate): drift statistic 4.12 exceeds threshold 3.87; stylometry.drift-threshold",
      "evidence": ["chapters/03-the-signal.md"],
      "next": "Review the flagged markers against the voice baseline and revise the drifted chapter.",
      "drift": {
        "regime": "chapter",
        "statistic": 4.12,
        "threshold": 3.87,
        "worst_marker": "contraction_rate",
        "worst_chapter": "chapters/03-the-signal.md",
        "per_chapter": [
          { "file": "chapters/03-the-signal.md", "statistic": 4.12, "worst_marker": "contraction_rate" }
        ],
        "skipped": []
      }
    }
  ]
}
```

## Consumed by

- `bin/ns-gate` (TSK-029 (ns-gate orchestrator)): writes one report per gate run; prunes to the last 10 reports per chapter slug. Writes ONLY under `_nonfiction-studio/gate/` per D-06 (single-writer state discipline): it never updates `progress.json` and does NOT write `_nonfiction-studio/gate/last-gate.json` (see the Stop hook, below).
- `Stop` gate hook (TSK-034 (stop-gate hook)): invokes `bin/ns-gate` at session end, reads the resulting report to determine whether to block the session, and is the sole writer of `_nonfiction-studio/gate/last-gate.json` (a verbatim copy of that same `bin/ns-gate` run's stdout).
- `bin/ns-status` (via `hooks/lib/status-engine.mjs`): reads the newest report per chapter slug to populate the drift statistic and gate verdict fields in its JSON board. The `nfs-status-dashboard` skill never reads a report file itself; it narrates that JSON output directly.
