---
title: "nfs-check-chapter skill reference"
description: "Reference for the nfs-check-chapter skill - the surface-independent deterministic quality gate that wraps bin/ns-gate, maps exit codes to presented verdicts, pre-checks the voice baseline, and resolves the chapter argument from progress.json when none is supplied"
audience: "non-engineer"
level: "beginner"
tags: ["skill", "gate", "quality", "deterministic", "claims", "stylometry", "scrub"]
---

# nfs-check-chapter

The `nfs-check-chapter` skill is the surface-independent Definition-of-Done gate per D-03 (layered Stop gate) and D-14 (three-surface compatibility). On CLI and Cowork the Stop hook runs the same `bin/ns-gate` orchestrator automatically at session end; on chat the author invokes this skill explicitly as the substitute. The skill wraps a single `bin/ns-gate` Bash call, maps the exit code to a presented verdict, pre-checks the voice baseline, and resolves the chapter argument from progress.json when none is supplied. It is a Phase 1 skill specified in S-06 3.8 (skills and invocation surface) and governed by D-03 (layered Stop gate), D-05 (five shipped CLIs), D-06 (single-writer state discipline), and D-14 (three-surface compatibility).

## Purpose

`nfs-check-chapter` bridges the deterministic gate layer and the author conversation. The `bin/ns-gate` orchestrator it invokes runs up to eight checks (claim coverage, quote fidelity, voice drift, prompt scrub, continuity, state coherence, - since Wave 1 exit Task 7 - overlap against the author's own research corpus, and - since [ADR-0033 (promise ledger)](../../adr/ADR-0033-promise-ledger.md) - promise coverage, which appears only when the book keeps a promise ledger) composed into a single policy verdict; policy including D-03 coercions and the warn-cap lives inside the orchestrator per TSK-029 (ns-gate orchestrator). The skill's role is to pre-check the baseline, select the right check set, invoke the gate, and present the verdict honestly.

**The verdict this skill presents is the deterministic layer only.** No thesis-alignment judgment runs in v1, on any surface: the Stop hook runs the same deterministic gate and nothing else, per [ADR-0019 (Stop hook judgment layer)](../../adr/ADR-0019-stop-hook-judgment-layer.md). The skill states this fact when presenting the verdict.

**Deep mode adds two reviewers after the gate.** Without `deep`, the skill dispatches no agent. With `deep`, it runs the gate exactly as the plain mode does, then dispatches [voice-guardian](../agents/voice-guardian.md) and [continuity-checker](../agents/continuity-checker.md) in the foreground, one after the other. Their findings appear in a separate section and never change the verdict. Deep mode never runs `fact-checker`; when the claim check warns or blocks, it names `/nonfiction-studio:nfs-fact-check` instead. The design is [ADR-0029 (nfs-check-chapter deep mode)](../../adr/ADR-0029-check-chapter-deep-mode.md), within Decision 5 of [ADR-0027 (Wave 2 roster refresh)](../../adr/ADR-0027-wave-2-roster-refresh.md).

**The skill writes no `_nonfiction-studio/` state.** `bin/ns-gate` writes `_nonfiction-studio/gate/<slug>.<ts>.json` and prunes to the last 10 per slug per D-06 (single-writer state discipline) and S-08 section 11. The `progress.json` `last_gate` per-chapter field is reserved and unpopulated in v1; no component writes it during a live gate run.

## Invocation

```
/nonfiction-studio:nfs-check-chapter [chapter] [deep]
```

The chapter argument is optional. The chapter may be a slug (for example `02-finding-your-network`) or a number (for example `2`). When omitted the skill resolves the target chapter from `progress.json`. The optional `deep` token, in any position, turns on deep mode (see Deep Mode, below).

Alternate entry points:
- Via the `nfs-start` dispatcher: routes here from Path 4 (Review quality and status) after `nfs-status-dashboard`
- Via `nfs-draft` Step 6: that skill closes with an explicit prompt to run `nfs-check-chapter` on chat because the Stop hook does not fire automatically there
- Via `nfs-fact-check` Step 6: when coverage reaches 100% the skill suggests running the quality gate

## Inputs and Outputs

### Inputs

| Path | When it is read | Why |
|---|---|---|
| `_nonfiction-studio/progress.json` | Step 2 (Bash probe + Read) when no chapter argument is supplied | Identify the most-recently-modified chapter for gating |
| `structure/chapter-list.md` | Step 2 (Bash probe + Read) when a chapter argument is supplied | Resolve the chapter slug or number to the canonical slug |
| `chapters/<slug>.md` | Step 2 (Bash probe) | Confirm the chapter file exists before invoking the gate |
| `context/style-profile.md` | Step 3 (Bash probe) | Presence check for the baseline pre-check; absence triggers the degraded check subset |
| `<chapters-dir>/*.md` listing | Step 6a (Bash), deep mode only | Count the chapter files; the continuity review needs at least two |
| `ns-stylometry` and `ns-scrub` JSON output | Step 6b (Bash), deep mode only | The full engine output each reviewer reads, instead of the gate's summary |
| `_nonfiction-studio/config.json` | Step 3 (Read) when style-profile.md is present | Check `stylometry.baseline.markers` and `stylometry.baseline.marker_set_version`; either field's absence, a null `markers`, or a `marker_set_version` that does not match the engine's current version triggers the degraded check subset |

### Outputs

The skill writes no files. All state writes are performed by `bin/ns-gate`, not by the skill. In deep mode, the two reviewers write only their own memory under `.claude/agent-memory/`, and the `PreToolUse` write guard denies them any other write.

| Path | Written by | Contents |
|---|---|---|
| `_nonfiction-studio/gate/<slug>.<ts>.json` | `bin/ns-gate` (via Step 5 Bash call) | S-08 section 11 gate report: version, chapter, ts, verdict, per-check entries with detail, evidence, and next action |

The `_nonfiction-studio/progress.json` `last_gate` per-chapter field is reserved in the schema (S-08 section 3) and unpopulated in v1; no component writes it during a live gate run.

## Flow Summary

The skill runs seven steps. Step 6 runs only in deep mode.

Before its first step, the skill locates the state folder and the chapters folder: it reads `nonfiction-studio.json` at the book root, uses `_nonfiction-studio/` and `chapters/` for whatever that file does not name, and stops without writing when the pointer is invalid or an unpointed state folder is found. It then reads the adoption record in the state folder's `meta.json`, per [ADR-0016 (adopting an existing book)](../../adr/ADR-0016-adopting-an-existing-book.md). It needs no element beyond the chapters, so it runs in an adopted book; the gate itself skips the checks whose element is not adopted. In an adopted book, it treats the files of every other element the book has not adopted as absent, because such a file is the author's own.

1. **Argument parsing and deep argument check.** Parses the supplied argument. If the literal token `deep` appears, carries deep mode forward. Carries the chapter token (if any) forward to Step 2.

2. **Chapter resolution (first tool call after the state folder is located).** When a chapter argument was supplied: probes `structure/chapter-list.md` for the registry (Bash) and resolves the slug or number (Read); probes `chapters/<slug>.md` (Bash). When no chapter argument was supplied: probes `_nonfiction-studio/progress.json` (Bash), reads it, and selects the most-recently-modified chapter by these criteria in order: (a) the chapter with the most recent `last_gate.ts`; (b) the last chapter in the array with `status: drafted` or `status: drafting`; (c) asks the author when no clear candidate emerges. Halts on any missing file that prevents resolution. This is the deterministic-guard convention per S-06 1.1 (skill anatomy and discovery).

3. **Voice baseline pre-check.** Probes `context/style-profile.md` (Bash). If absent, or if present but `_nonfiction-studio/config.json` lacks `stylometry.baseline.markers`, or `stylometry.baseline.marker_set_version` is absent or does not match the engine's current version, the skill sets the check subset to `claims,scrub,continuity-quick,coherence,promises`, warns that voice drift was skipped, and continues. Only when the profile, the markers, and a matching `marker_set_version` are all present does the skill run the full gate (all eight checks; the promise coverage check is left out of the report when the book has no promise ledger). This is the degradation mechanism the brief describes: the gate engine exits 2 on a missing or stale baseline, so the skill pre-checks and routes around the error with a clear warning rather than a halt.

4. **Resolve the plugin root.** Before ns-gate is invoked, the skill resolves the plugin's installed path: tries the running copy's own root first (the path Claude Code writes into the resolver command when the skill loads, used only when it is a fully qualified path, `bin/ns-stylometry` under it is a file, and its plugin manifest names this plugin), then reads `installed_plugins.json` in the Claude config directory (a marketplace install, verified by confirming `bin/ns-stylometry` exists under the candidate path; the newest installed version wins if more than one is present), then a local self-marketplace entry in `settings.json`, then a plugins-cache scan (versioned and legacy layouts), then the current working directory. This is the same resolver `nfs-new-book` uses to locate its scaffold templates; it exists because a literal relative `bin/ns-gate` path resolves against the invoking shell's working directory, not the installed plugin, and would silently fail for a marketplace-installed author. If nothing resolves, the skill halts and names the config directory and the `installed_plugins.json` path it attempted.

5. **Gate invocation (single Bash call; maps exit code to verdict).** Without `deep`, this is the only Bash call that runs a CLI. Runs one Bash call: `node "<plugin-root>/bin/ns-gate" --chapter=<slug> [--check=<subset>] --json`. Captures exit code, stdout (JSON report), and stderr. Maps as follows:
   - **Exit 0:** present the pass or warn verdict summary. Pass is never silent. For warn, lists each non-passing check with its detail and next action. Notes that this verdict is the deterministic layer only.
   - **Exit 1:** present the block verdict with each blocking check's detail, evidence pointers, and next action. Suggests the appropriate remediation skill per blocking check type.
   - **Exit 2:** surface the stderr error. NEVER treated as a pass, warn, or block verdict. Routes to `nfs-doctor` for diagnosis. No reviewer runs, even in deep mode.

6. **Deep mode review (only with `deep`, after exit 0 or 1).** Decides which reviewers run, runs `ns-stylometry --json --explain` and `ns-scrub --mode=continuity --json` for the chapter, dispatches `voice-guardian` and then `continuity-checker`, and presents their replies unchanged under "Judgment review (does not change the verdict)". See Deep Mode, below.

7. **Compliance.** Carries the shared verify-then-append stanza. Deep mode writes no bible content, so the skill appends no AI-use record.

## Deep Mode

`/nonfiction-studio:nfs-check-chapter <chapter> deep` adds a judgment review after the deterministic verdict. The verdict, the gate report and the Stop hook are unchanged.

| Reviewer | Runs when | It returns |
|---|---|---|
| [voice-guardian](../agents/voice-guardian.md) | The `style` element is adopted, the full gate ran its voice check, and `ns-stylometry --explain` flags at least one marker | For each flagged marker, worst first: the passage that drives it, the marker in plain words, a likely cause, and one or two directions. It never scores |
| [continuity-checker](../agents/continuity-checker.md) | The book has at least two chapter files | Figures, timelines, cross-references and, when `claims` is adopted, claim phrasings that disagree between this chapter and another, with both passages quoted. It repeats nothing the continuity engine found |

Both run on `sonnet`, in the foreground, one after the other. The reviewers still run when the gate blocks, because a block on one check says nothing about voice or continuity. No reviewer runs on a gate error. A skipped reviewer is named with its reason. Each returns its findings as text; neither writes a report file.

Both agents keep project memory: `voice-guardian` remembers which markers flagged in which chapter, and `continuity-checker` keeps a glossary of names, figures and dates. When memory is unavailable, each works without it and says so.

Typing `deep` is the consent to the extra cost. `continuity-checker` reads every chapter to compare it with the target, so on a long book one deep run costs about as much as reading the book once on `sonnet`. For scale, one deep run on the two-chapter sample book, about 1,100 words, cost about $0.44 on 2026-12-08, with the session and both reviewers on `sonnet`.

## Exit-Code Mapping

The mapping mirrors the Stop hook's exit-code semantics (hooks/stop-gate.mjs) but presents verdicts to the author in conversation rather than as JSON decision output:

| Exit code | Meaning | Skill action |
|---|---|---|
| 0, verdict `pass` | All checks passed or were skipped; no blocking condition | Present pass summary; note deterministic-only scope; suggest next chapter or next step |
| 0, verdict `warn` | Checks ran; highest severity was warn (gate top-level mode capped block to warn) | Present warn summary per non-passing check with detail and next action; note deterministic-only scope |
| 0, verdict `skip` | No checks ran (extremely rare; means all checks were disabled) | Present skip summary and recommend checking `_nonfiction-studio/config.json` |
| 1 | Final verdict is block; at least one check is in block mode and fired | Present block verdict; list each blocking check with detail, evidence, and next action; route to remediation |
| 2 | Gate error: config parse error, engine throw, or spawn failure | Surface error from stderr; NEVER treat as a pass; route to `nfs-doctor` for diagnosis |

## Baseline Pre-Check and Degradation

The `bin/ns-gate` engine exits 2 when `stylometry.baseline.markers` is absent from `_nonfiction-studio/config.json`, when `stylometry.baseline.marker_set_version` does not match the engine's current marker set version (a `StaleBaselineError`, the state of every baseline captured before that field existed), or when `stylometry.baseline.calibration` is absent or incomplete - missing `spans`, `noise_scales`, `block_thresholds`, or `regime` - while the stylometry check is enabled. Rather than surfacing an exit 2 error, the skill pre-checks the style profile and all three parts of the config baseline before invoking the gate.

When any of these is missing, stale, or incomplete:
- The skill sets `--check=claims,scrub,continuity-quick,coherence,promises` on the gate invocation
- The stylometry check is excluded from this run
- The skill warns the author explicitly: "Voice drift check skipped: [reason]. Run `/nonfiction-studio:nfs-capture-voice` to enable voice drift detection."
- The gate still runs the remaining checks (the four named plus promise coverage, which reports only for a book with a promise ledger) and produces a valid report

The baseline must be established via `/nonfiction-studio:nfs-capture-voice`, which runs `bin/ns-stylometry --calibrate` and writes the full v5 baseline (`markers`, `marker_set_version`, `calibration`, `captured`, `sample_count`, and `method`) to `_nonfiction-studio/config.json`.

## Chapter Resolution from Progress.json

When no chapter argument is supplied, the skill reads `_nonfiction-studio/progress.json` (the progress layer is alive per TSK-050b (progress entry ownership)) and selects the target chapter in this order:

1. The chapter with the most recent `last_gate.ts` among all chapters that have been gated. This is typically the chapter most recently worked on, whether or not the gate passed.
2. If no chapters have been gated, the last chapter in the `chapters` array with `status: drafted` or `status: drafting` (currently being worked on or ready for gating).
3. If no chapter satisfies either criterion, the skill asks the author directly.

After selection, the skill probes the chapter file (`chapters/<slug>.md`) and halts clearly if the file is missing.

## Surface Behavior

This skill works identically across all three surfaces per D-14 (three-surface compatibility). `bin/ns-gate` runs via the Bash tool on all surfaces; no surface-conditional behavior is needed.

**On CLI and Cowork.** The Stop hook fires the same `bin/ns-gate` call automatically at session end when a chapter write occurred during the session. Authors invoke this skill explicitly for an on-demand mid-session gate run or on surfaces where the hook does not fire. The Stop hook runs the same deterministic gate and nothing else, per ADR-0019 (Stop hook judgment layer).

**On chat.** The Stop hook does not fire. Any skill that produces chapter content closes with an explicit prompt to run `nfs-check-chapter`. This skill is the primary gate mechanism on chat. No thesis-alignment judgment runs on any surface in v1; the skill states this explicitly when presenting a verdict.

## Gate Report

`bin/ns-gate` writes the gate report to `_nonfiction-studio/gate/<slug>.<YYYYMMDDTHHMMSSZ>.json` per S-08 section 11. The report has the following shape:

```json
{
  "version": 2,
  "chapter": "<slug>",
  "ts": "<RFC 3339 UTC>",
  "verdict": "<pass|warn|block|skip>",
  "checks": [
    {
      "check": "<check-name>",
      "verdict": "<pass|warn|block|skip>",
      "detail": "<human summary>",
      "evidence": ["<bible-relative pointer>"],
      "next": "<actionable sentence or null>"
    }
  ]
}
```

The top-level `verdict` is the most severe check verdict subject to the D-03 coercions applied inside the gate engine:
- `thesis_alignment.mode: block` is coerced to `warn` (judgment checks cannot block in v1)
- When `gate.mode` is `warn` (the default), the top-level verdict is capped at `warn` even if per-check entries carry `block`; per-check entries keep their actual verdict so authors see what would block once they opt in

Reports are retained and pruned to the last 10 per chapter slug by `bin/ns-gate`. `bin/ns-status` reads the timestamp in the most recent report file name per slug to derive the drift statistic and gate verdict in its JSON output; `nfs-status-dashboard` narrates that JSON rather than reading report files itself.

## Failure Behavior

**`deep` argument supplied.** Steps 2 to 5 run as in the plain mode. Step 6 runs the reviewers whose conditions hold and names each skipped one with its reason. A gate error runs no reviewer.

**Chapter argument not matched.** Step 2 halts with the supplied value, the registry file path, and the list of valid slugs. No gate invocation.

**Chapter file missing.** The Step 2 Bash probe halts on `NO_CHAPTER`. The halt message names the file path and routes to `nfs-draft`.

**No argument and no `progress.json`.** Step 2 halts and asks the author which chapter to gate. No gate invocation until the author replies.

**Voice baseline absent or stale.** Step 3 sets the degraded check subset and warns, whether the baseline is missing entirely or its `marker_set_version` does not match the engine's current version. The gate still runs; neither condition is a halt condition.

**Exit 2 from ns-gate.** Step 5 presents the stderr error. Never treated as a pass, warn, or block. Routes to `nfs-doctor` for diagnosis.

## Worked Example

See [nfs-check-chapter.example.md](./nfs-check-chapter.example.md) for a condensed transcript of a `nfs-check-chapter` session over the committed Chapter 2 of the sample book "The Quiet Network" (see `examples/sample-book/`). The example is a baseline-absent run (voice drift skipped) that demonstrates the pre-check mechanism and the degraded four-check pass; the gate exits 0 with verdict `pass`. This example is grounded in a live temp-clone gate run in a temporary directory outside the repository on 2026-07-19.
