---
title: "nfs-check-chapter worked example"
description: "Condensed transcript of a nfs-check-chapter session over a temp clone of the committed Chapter 2 of The Quiet Network - shows the baseline pre-check, the degraded four-check pass, the single ns-gate Bash call, exit-code mapping, and the presented warn-free pass verdict"
audience: "non-engineer"
level: "beginner"
tags: ["skill", "gate", "quality", "deterministic", "claims", "scrub", "example"]
---

# nfs-check-chapter - worked example

This is a condensed transcript of a `nfs-check-chapter` session over Chapter 2 (Finding Your Network, slug `02-finding-your-network`) of the sample book "The Quiet Network" (see `examples/sample-book/`). The example follows the flow specified in S-06 3.8 (skills and invocation surface) and the adjudications recorded in TSK-051 (run-quality-gate skill).

**Session provenance note.** This example is grounded in a live gate run executed 2026-07-19 over a temp clone of the committed `examples/sample-book/` baseline, placed in a temporary directory outside the repository. The run was performed by removing `context/style-profile.md` from the temp clone before invoking the gate, so the skill's baseline pre-check triggers the degraded four-check subset (`claims,scrub,continuity-quick,coherence`). The gate was invoked, after resolving the plugin root per Step 4 below, as `node "<plugin-root>/bin/ns-gate" --chapter=02-finding-your-network --check=claims,scrub,continuity-quick,coherence --json`; it exited 0 with verdict `pass`. The JSON output is quoted verbatim. The committed sample-book fixture is never modified by a gate run; the report was written to the temp-clone's `_nonfiction-studio/gate/` directory (not to the committed fixture).

**Promise ledger note.** The run above predates the promise coverage check ([ADR-0033 (promise ledger)](../../adr/ADR-0033-promise-ledger.md)). The skill's check subsets now also name `promises` (`claims,scrub,continuity-quick,coherence,promises` for the degraded subset). The sample book keeps no promise ledger, so the gate leaves the check out of the report and every line quoted below is what the same run prints today. A book that does keep a ledger at `structure/promise-ledger.md` gets one more entry in `checks`. This is the entry the same gate run prints over a temporary copy of the planted fixture `examples/fixtures/unpaid-promise`, whose promise `PROM-0001` is due in a written chapter and has no payoff:

```json
{
  "check": "promise_coverage",
  "verdict": "warn",
  "detail": "1 unpaid promise(s); promise_coverage.unpaid; payoff coverage 0/1; 1 pending",
  "evidence": [
    "chapters/01-listening-before-speaking.md#L19"
  ],
  "next": "Add a [pays: PROM-nnnn] anchor where each unpaid promise is delivered, or fix the listed anchors and ledger entries, then run ns-claims --promises again."
}
```

The entry is `warn` by default and never stops a session unless the book sets both this check's mode and the top-level gate mode to `block`.

Any scenario showing a `block` verdict or exit 1 is explicitly synthetic and does not reflect the committed fixture or the live run output.

---

## Setup: what was already in place

`chapters/02-finding-your-network.md` is the committed Chapter 2 fixture. It carries 5 claim markers (EV-0006 through EV-0010), all referencing EV entries whose `status` is `verified` in `research/evidence-log.md`. The `_nonfiction-studio/config.json` contains `stylometry.baseline.markers`, but `context/style-profile.md` was absent from the temp clone (removed before the run to demonstrate the baseline pre-check path).

`_nonfiction-studio/progress.json` shows Chapter 2 with `status: drafted` and `last_gate: null` (no prior gate run for this chapter in the fixture).

---

## Session: Chapter 2 gate run, baseline absent, four-check subset

**Author:** `/nonfiction-studio:nfs-check-chapter 02-finding-your-network`

**Studio (Locate the state folder):**

The skill uses the Read tool on `nonfiction-studio.json` at the book root. This is the skill's first tool call. The file does not exist, so the state folder is `_nonfiction-studio/`, and `_nonfiction-studio/meta.json` exists, so no other folder needs checking.

**Studio (Step 1 - Argument parsing and deep argument check):**

Argument tokens: `["02-finding-your-network"]`. No `deep` token is present. Chapter token: `02-finding-your-network`. Continue to Step 2.

**Studio (Step 2 - Chapter resolution):**

A chapter argument was supplied. The skill uses the Bash tool:

```
test -f structure/chapter-list.md && echo HAS_REGISTRY || echo NO_REGISTRY
```

Output: `HAS_REGISTRY`

The skill uses the Read tool on `structure/chapter-list.md`. The argument `02-finding-your-network` matches the slug in row 2:

```
| 2 | 02-finding-your-network | Finding Your Network | drafted | 527 |
```

Chapter resolved: number 2, working title "Finding Your Network", slug `02-finding-your-network`.

The skill uses the Bash tool:

```
test -f chapters/02-finding-your-network.md && echo HAS_CHAPTER || echo NO_CHAPTER
```

Output: `HAS_CHAPTER`

Chapter file confirmed present. Continue to Step 3.

**Studio (Step 3 - Voice baseline pre-check):**

The skill uses the Bash tool:

```
test -f context/style-profile.md && echo HAS_PROFILE || echo NO_PROFILE
```

Output: `NO_PROFILE`

**Studio:**

> Voice drift check skipped: `context/style-profile.md` was not found. The gate will run claim coverage, prompt scrub, continuity, and state coherence checks only. Capture your voice baseline with `/nonfiction-studio:nfs-capture-voice` to enable voice drift detection.

Check subset set to `claims,scrub,continuity-quick,coherence`. Continue to Step 4.

**Studio (Step 4 - Resolve the plugin root):**

The skill uses the Bash tool to run the resolver. The running copy's own root, which Claude Code wrote into the resolver command when the skill loaded, resolves on the first tier, verified against `bin/ns-stylometry`; the `installed_plugins.json`, settings.json, cache-scan, and dev-mode tiers are not needed for this run. Continue to Step 5.

**Studio (Step 5 - Gate invocation):**

The skill uses the Bash tool (this is the single ns-gate call; no individual CLI invocations are made):

```
node "<plugin-root>/bin/ns-gate" --chapter=02-finding-your-network --check=claims,scrub,continuity-quick,coherence --json
```

**Gate stdout (verbatim, exit code 0):**

```json
{
  "version": 2,
  "chapter": "02-finding-your-network",
  "ts": "2026-07-19T08:27:18Z",
  "verdict": "pass",
  "checks": [
    {
      "check": "claim_coverage",
      "verdict": "pass",
      "detail": "claim coverage 100%; no open markers",
      "evidence": [],
      "next": null
    },
    {
      "check": "prompt_scrub",
      "verdict": "pass",
      "detail": "no agent scaffolding or prompt residue found",
      "evidence": [],
      "next": null
    },
    {
      "check": "continuity",
      "verdict": "pass",
      "detail": "no name consistency issues found",
      "evidence": [],
      "next": null
    },
    {
      "check": "state_coherence",
      "verdict": "pass",
      "detail": "word-count coherence pass; no mismatch between chapters and progress.json",
      "evidence": [],
      "next": null
    },
    {
      "check": "session_write_flag",
      "verdict": "skip",
      "detail": "no chapter writes detected in this session; gate.no-write",
      "evidence": [],
      "next": null
    }
  ]
}
```

Gate exit code: 0. Parse stdout as JSON report. Top-level `verdict: pass`.

**Studio:**

> Gate verdict: PASS for `chapters/02-finding-your-network.md`.
>
> | Check | Verdict | Detail |
> |---|---|---|
> | claim_coverage | pass | claim coverage 100%; no open markers |
> | prompt_scrub | pass | no agent scaffolding or prompt residue found |
> | continuity | pass | no name consistency issues found |
> | state_coherence | pass | word-count coherence pass; no mismatch between chapters and progress.json |
> | session_write_flag | skip | no chapter writes detected in this session |
>
> Note: voice drift (stylometry) was skipped because `context/style-profile.md` was not found. Run `/nonfiction-studio:nfs-capture-voice` to establish a baseline and enable drift detection.
>
> This verdict is the deterministic layer only; no thesis-alignment judgment runs in v1.
>
> Gate report written to `_nonfiction-studio/gate/02-finding-your-network.<ts>.json` by ns-gate.
>
> Chapter 2 is clear on the four checked dimensions. Suggested next steps:
> - Run `/nonfiction-studio:nfs-capture-voice` to establish a voice baseline, then re-run the full gate.
> - Continue to the next chapter: `/nonfiction-studio:nfs-draft 03-your-curation-practice` (or the next slug from `structure/chapter-list.md`).

---

## Key assertions from this transcript

- **Step 1 argument check is prose-only.** No tool call is needed to detect the `deep` token or extract the chapter token from the argument. The skill branches without accessing the file system.

- **Chapter file probe is a tool call.** The Bash call on `chapters/02-finding-your-network.md` produces the `HAS_CHAPTER`/`NO_CHAPTER` token before any other work proceeds. No prose inference substitutes for the tool result.

- **Baseline pre-check is a tool call.** The Bash call on `context/style-profile.md` produces `NO_PROFILE`, which deterministically selects the degraded check subset. The skill does not infer whether a baseline exists from conversation context.

- **ONE Bash call invokes the gate.** After resolving the plugin root in Step 4, the skill issues a single Bash call to `node "<plugin-root>/bin/ns-gate" --chapter=02-finding-your-network --check=claims,scrub,continuity-quick,coherence --json`. No individual calls to `bin/ns-claims`, `bin/ns-stylometry`, or `bin/ns-scrub` are made by the skill; the orchestrator composes them internally.

- **Exit 0 maps to a presented verdict, never silent.** The skill parsed stdout as JSON, identified `verdict: pass`, and presented the full per-check table plus the voice-drift-skipped note. A pass verdict is never silently swallowed; the author always sees the result.

- **The verdict is stated as deterministic-only.** The skill's output says explicitly that no thesis-alignment judgment runs in v1, on any surface.

- **The skill writes no `_nonfiction-studio/` state.** Only `bin/ns-gate` wrote a file (the gate report at `_nonfiction-studio/gate/02-finding-your-network.<ts>.json` inside the temp clone). No `progress.json` write occurred; the `last_gate` per-chapter field is reserved and unpopulated in v1.

- **Gate runs write reports; never run against committed fixtures.** The run was performed over a temp clone at a temporary directory outside the repository, not against `examples/sample-book/` in place. The committed fixture is never touched by a gate run.

- **Voice drift warning is non-halting.** The absence of `context/style-profile.md` did not stop the gate run; it changed the check subset and added a warning. The four remaining checks all passed.

---

## Synthetic illustration: what a warn verdict looks like

The following is explicitly a synthetic illustration and does NOT reflect the committed sample-book fixture. It shows what Step 5 would report if the full gate (including stylometry) were run and the voice drift check fired a warn:

> Gate verdict: WARN for `chapters/02-finding-your-network.md`. The gate ran without a blocking condition (exit 0). Voice drift is warn-only by default; coverage and scrub issues block only when blocking mode is explicitly enabled.
>
> | Check | Verdict | Detail | Next action |
> |---|---|---|---|
> | claim_coverage | pass | claim coverage 100%; no open markers | - |
> | stylometry | warn | worst chapter chapters/02-finding-your-network.md (worst marker contraction_rate): drift statistic 4.21 exceeds threshold 3.58; stylometry.drift-threshold | Review the flagged markers against the voice baseline and revise the drifted chapter. |
> | prompt_scrub | pass | no agent scaffolding or prompt residue found | - |
> | continuity | pass | no name consistency issues found | - |
> | state_coherence | pass | word-count coherence pass | - |
> | session_write_flag | skip | no chapter writes detected in this session | - |
>
> To address the stylometry warn: revise the chapter with `/nonfiction-studio:nfs-draft 02-finding-your-network`, which produces diff proposals against the existing chapter, then re-run the quality gate. A dedicated revision pass is Phase 2 scope and is not available in v1. To opt stylometry into blocking mode once the baseline is calibrated, set `gate.checks.stylometry.mode` to `block` in `_nonfiction-studio/config.json`.

The drift statistic and threshold in this synthetic illustration are invented for the example, not drawn from any real `bin/ns-gate` run: running `node "<plugin-root>/bin/ns-gate" --project=. --chapter=02-finding-your-network --json` against a clean clone of the committed sample book does not reproduce it (the sample book's real baseline is book-regime, so a single-chapter run there reports pass-with-advice below the 2,200-word floor, never a chapter-scale block or warn - see the primary transcript above). This scenario illustrates the chapter-regime detail format instead (ADR-0012, voice verdict scope, Decision 2): the wording `hooks/lib/gate-engine.mjs` actually emits when a per-chapter verdict names its worst marker and its calibrated threshold. Unlike the primary transcript above (baseline absent, four-check pass, run against a real temp clone), this warn scenario exists only to show the report shape and the wording a warn verdict uses when stylometry is included and enabled, matching the same synthetic-only pattern the block-verdict illustration below uses. The primary provenance-honest example above is the only grounded transcript in this document; treat every number in this warn section as illustrative.

---

## Synthetic illustration: what a block verdict looks like

The following is explicitly synthetic. It shows what Step 5 would report on exit 1 if a chapter had uncovered claim markers:

> Gate verdict: BLOCK for `chapters/03-your-curation-practice.md`. The chapter cannot proceed until the blocking conditions below are resolved.
>
> **Blocking checks:**
>
> | Check | Detail | Evidence | Next action |
> |---|---|---|---|
> | claim_coverage | 2 open claim(s); claim_coverage.unresolved | chapters/03-your-curation-practice.md#L44, chapters/03-your-curation-practice.md#L61 | Add a `[claim: EV-nnnn]` marker or tag the sentence `[UNVERIFIED]` to resolve each open claim. |
>
> Run `/nonfiction-studio:nfs-fact-check 03-your-curation-practice` to resolve open claims, then re-run the quality gate.

This synthetic block transcript shows the exit-1 path and the per-check `evidence` and `next` fields from the S-08 section 11 report shape. No claim-coverage block exists in the committed sample-book fixture.
