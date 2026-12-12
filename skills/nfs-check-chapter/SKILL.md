---
name: nfs-check-chapter
user-invocable: true
argument-hint: "[chapter: slug or number] [deep]"
description: "Runs the deterministic quality gate over a chapter by wrapping bin/ns-gate in one Bash call: exit 0 presents a pass or warn summary, exit 1 a block verdict with per-check details and next actions, and exit 2 an error never treated as a pass. Pre-checks the voice baseline and degrades to a four-check subset with a voice-drift-skipped warning when it is absent or stale. Resolves the chapter from the argument, from progress.json, or by asking. With deep, runs the same gate, then dispatches voice-guardian, which explains each flagged voice marker, and continuity-checker, which finds figures, timelines and cross-references that disagree with other chapters; their findings never change the verdict. Use when the author asks 'is this chapter done' or wants to 'run the quality gate', seeking the overall verdict rather than the claims-only check of nfs-fact-check."
when_to_use: "Use when the author invokes explicitly on chat after any chapter-writing flow, nfs-draft or revise-pass prompts for it on completion, or wants an explicit deterministic gate verdict. Do not invoke for project status overviews (use nfs-status-dashboard for that), to re-trigger the Stop hook gate (automatic on CLI and Cowork), for claim verification (use nfs-fact-check), or for unrelated queries. Add deep when the author also wants the voice flags explained and the chapter checked for continuity against the rest of the book."
chain:
  - voice-guardian
  - continuity-checker
metadata:
  version: "0.4.0"
  updated: 2026-12-12
---

This skill is the surface-independent quality gate. It resolves the chapter argument, pre-checks the voice baseline to determine which check set to run, invokes `bin/ns-gate` in a single Bash call, and maps the exit code to a presented verdict: exit 0 presents the pass or warn summary from the report JSON, exit 1 presents the block verdict with per-check details and next actions, and exit 2 surfaces an error that is never treated as a pass. The `bin/ns-gate` orchestrator is the sole writer of `<state-dir>/gate/<slug>.<ts>.json` reports and handles its own prune policy; the skill writes no `<state-dir>/` state.

**Judgment honesty note.** The verdict this skill presents is the deterministic layer only. No thesis-alignment judgment runs in v1, on any surface: the Stop hook runs the same deterministic gate and nothing else, per ADR-0019 (Stop hook judgment layer). The skill states this fact when presenting the verdict. In deep mode, the two reviewers' findings appear in their own section after the verdict, and they never change it.

**Deep mode.** Without `deep`, this skill dispatches no agent. With `deep`, it runs the gate exactly as the plain mode does, then dispatches two reviewers in the foreground, one after the other: `voice-guardian` explains each voice marker the engine flagged, and `continuity-checker` finds what the continuity engine cannot see. Deep mode never runs `fact-checker`: when the gate's claim check warns or blocks, it names `/nonfiction-studio:nfs-fact-check <slug>` instead (ADR-0029, nfs-check-chapter deep mode; ADR-0027, Wave 2 roster refresh, Decision 5).

Skill inputs read:
- `<state-dir>/progress.json` (chapter resolution at Step 2 when no chapter argument is supplied; the progress layer is alive per TSK-050b (progress entry ownership))
- `structure/chapter-list.md` (slug registry; probed at Step 2 to resolve a chapter argument to a canonical slug)
- `<chapters-dir>/<slug>.md` (target chapter; file-existence probed at Step 2)
- `context/style-profile.md` (baseline pre-check at Step 3; absence triggers the degraded check subset)
- `<state-dir>/config.json` (baseline pre-check at Step 3; `stylometry.baseline.markers` absence, or a `stylometry.baseline.marker_set_version` that is absent or does not match the engine's current version, also triggers the degraded check subset)
- deep mode only: the list of chapter files in `<chapters-dir>/`, and the JSON output of `ns-stylometry` and `ns-scrub` for the chapter (Step 6)

Skill chain edges: `nfs-check-chapter -> voice-guardian` and `nfs-check-chapter -> continuity-checker` per `agents/_chain-permitted.yaml`, used only in deep mode.

---

Elements this skill needs: none

## Locate the state folder

This book keeps its machine-managed records in one state folder at the book root. The book root is the folder that holds `nonfiction-studio.json`, or else the folder that holds `context/` and `chapters/`. In this skill, `<state-dir>` stands for the state folder's name, and `<chapters-dir>` stands for the name of the folder that holds the chapters. Resolve both once, before any step below.

1. Use the Read tool on `nonfiction-studio.json` at the book root. This Read is the skill's first tool call. If the file does not exist, `<state-dir>` is `_nonfiction-studio` and `<chapters-dir>` is `chapters`; continue at item 4.
2. If the file exists, it must hold a JSON object with a `state_dir` key, a `chapters_dir` key, or both. Each value must be a string that matches `^[A-Za-z0-9._-]{1,64}$`, and neither may be `.` or `..`. The `state_dir` value may not be `context`, `structure`, `research`, `chapters`, `production`, `.git` or `.claude`. The `chapters_dir` value may not be `context`, `structure`, `research`, `production`, `.git`, `.claude` or the state folder's name. On Windows, compare these names without regard to case. The state folder must exist at the book root and hold `meta.json`, and a folder that `chapters_dir` names must exist at the book root. When every condition holds, `<state-dir>` is the `state_dir` value, or `_nonfiction-studio` when that key is absent, and `<chapters-dir>` is the `chapters_dir` value, or `chapters` when that key is absent.
3. If the file exists but any condition in item 2 fails, stop. Tell the author which condition failed, write nothing, and name `/nonfiction-studio:nfs-doctor` as the fix. Never fall back to `_nonfiction-studio`.
4. If the file does not exist and `_nonfiction-studio/meta.json` does not exist either, list the folders at the book root, hidden folders included. If one of them holds both `meta.json` and `progress.json`, stop. Name that folder, write nothing, and name `/nonfiction-studio:nfs-doctor` as the fix. Never create a second state folder beside it.
5. When `<state-dir>/meta.json` exists, use the Read tool on it. If it has an `adoption` object, the book is an adopted one, and an element counts as adopted only when its entry under `adoption.elements` is exactly `"adopted"`. A book without the object counts as having adopted all five elements: `chapters`, `style`, `brief`, `structure` and `claims`. So does a folder that has no state folder yet.
6. The line `Elements this skill needs:` above names the elements this skill cannot run without. If any of them is not adopted, stop before your first write. Name the element, write nothing, and name `/nonfiction-studio:nfs-adopt <element>` as the way to adopt it. For `claims`, say instead that adopting claims is not available yet.
7. Treat the files of every other element that is not adopted as absent. Never read, create or edit them, even when a file of that name exists, because in an adopted book such a file is the author's own. The `style` files are `context/style-profile.md` and the voice baseline in `<state-dir>/config.json`. The `brief` files are `context/brief.md`, `context/audience.md` and `context/decisions.md`. The `structure` files are those under `structure/`, plus `research/open-questions.md`. The `claims` files are `research/evidence-log.md`, `research/sources.md` and `research/packets/`.

Before you run a command or open a path below, replace `<state-dir>` and `<chapters-dir>` with the resolved names. When this skill dispatches an agent, name both resolved folders in the dispatch brief, because agents never resolve them themselves.

---

## Step 1 - Argument parsing and deep argument check

Parse the supplied argument (if any). Split on whitespace; check whether any token is the literal string `deep`.

If `deep` is present in the argument tokens, carry deep mode forward. Steps 2 to 5 run exactly as in the plain mode, and Step 6 runs after them. Without `deep`, Step 6 is skipped.

The chapter token (if any) is the first non-`deep` argument token. Carry it forward to Step 2. No tool call is needed in Step 1.

---

## Step 2 - Chapter resolution (first tool call after the state folder is located)

**Branch A - Chapter argument was supplied.** Use the Bash tool to check whether the chapter-list registry is present:

```
test -f structure/chapter-list.md && echo HAS_REGISTRY || echo NO_REGISTRY
```

- `HAS_REGISTRY`: use the Read tool on `structure/chapter-list.md` to resolve the supplied argument to the canonical slug.
  - **Slug match** (for example `02-finding-your-network`): locate the row whose slug column matches exactly. Carry the slug forward.
  - **Number match** (for example `2` or `02`): locate the row whose chapter number matches. Carry the slug forward.
  - **No match:** halt with a clear error. State: "Chapter `[supplied value]` was not found in the chapter registry. Check `structure/chapter-list.md` for the valid slugs." List the available slugs.
- `NO_REGISTRY`: use the supplied argument directly as the slug candidate.

After resolving the slug, probe the chapter file:

```
test -f <chapters-dir>/<slug>.md && echo HAS_CHAPTER || echo NO_CHAPTER
```

- `NO_CHAPTER`: halt immediately. State: "Chapter file `<chapters-dir>/<slug>.md` was not found. Produce the chapter with `/nonfiction-studio:nfs-draft <slug>` before running the quality gate."
- `HAS_CHAPTER`: carry the slug forward to Step 3.

**Branch B - No chapter argument supplied.** Use the Bash tool to check whether the progress file is present:

```
test -f <state-dir>/progress.json && echo HAS_PROGRESS || echo NO_PROGRESS
```

- `NO_PROGRESS`: ask the author directly. State: "No chapter argument was supplied and no `progress.json` was found. Which chapter would you like to gate? Supply the slug or number, for example `/nonfiction-studio:nfs-check-chapter 02-finding-your-network`." Halt until the author supplies an argument; then restart from Step 2 Branch A.
- `HAS_PROGRESS`: use the Read tool on `<state-dir>/progress.json`. Select the most-recently-modified chapter using these criteria in order:
  1. The chapter with the most recent `last_gate.ts` (the one that was gated most recently and may need re-gating after revision).
  2. If no chapters have a gate record, the last chapter in the array with `status: drafted` or `status: drafting`.
  3. If still ambiguous (no chapters at either status, or multiple candidates with equal recency), ask the author which chapter to gate and halt until they reply.

  Once a chapter is selected, probe its file:
  ```
  test -f <chapters-dir>/<slug>.md && echo HAS_CHAPTER || echo NO_CHAPTER
  ```
  `NO_CHAPTER`: ask the author and halt. `HAS_CHAPTER`: carry the slug forward to Step 3.

---

## Step 3 - Voice baseline pre-check

Use the Bash tool to probe the style profile:

```
test -f context/style-profile.md && echo HAS_PROFILE || echo NO_PROFILE
```

**If `NO_PROFILE`:** the voice baseline is absent. Set the check subset to `claims,scrub,continuity-quick,coherence,promises` and present the following warning to the author before continuing:

> Voice drift check skipped: `context/style-profile.md` was not found. The gate will run claim coverage, prompt scrub, continuity, and state coherence checks only, plus promise coverage when the book keeps a promise ledger. Capture your voice baseline with `/nonfiction-studio:nfs-capture-voice` to enable voice drift detection.

Continue to Step 4 to resolve the plugin root; the gate invocation in Step 5 uses check subset `claims,scrub,continuity-quick,coherence,promises`.

**If `HAS_PROFILE`:** use the Read tool on `<state-dir>/config.json` to check whether `stylometry.baseline.markers` is present and non-null. If the field is absent or null, treat this the same as the `NO_PROFILE` case: set the check subset to `claims,scrub,continuity-quick,coherence,promises` and present:

> Voice drift check skipped: `context/style-profile.md` is present but `stylometry.baseline.markers` is absent or null in `<state-dir>/config.json`. Run `/nonfiction-studio:nfs-capture-voice` to populate the baseline and enable voice drift detection.

If `stylometry.baseline.markers` is present and non-null, also check `stylometry.baseline.marker_set_version` in that same read. If it is absent, null, or different from the value of `CURRENT_MARKER_SET_VERSION` exported by `hooks/lib/stylometry-engine.mjs`, read that constant rather than comparing against a number written here, the stored baseline predates the current engine and `ns-gate` will reject it. Route this the same as the case above: set the check subset to `claims,scrub,continuity-quick,coherence,promises` and present:

> Voice drift check skipped: the stored baseline in `<state-dir>/config.json` was captured under an earlier version of the stylometry engine (`stylometry.baseline.marker_set_version` is missing or does not match the engine's current version). Run `/nonfiction-studio:nfs-capture-voice` to re-capture the baseline with the corrected engine and enable voice drift detection.

If `stylometry.baseline.markers` is present and non-null AND `marker_set_version` matches, also check `stylometry.baseline.calibration` in that same read. A v5 baseline must carry a complete `calibration` object: `spans`, `noise_scales`, `block_thresholds`, and `regime` all present. An incomplete one is what `ns-gate` will reject. Route this the same as the two cases above: set the check subset to `claims,scrub,continuity-quick,coherence,promises` and present:

> Voice drift check skipped: the stored baseline in `<state-dir>/config.json` is missing calibration data (`stylometry.baseline.calibration` is absent or incomplete). Run `/nonfiction-studio:nfs-capture-voice` to re-capture the baseline with a full calibration ladder and enable voice drift detection.

Only when `stylometry.baseline.markers` is present and non-null, `marker_set_version` matches the engine's current version, AND `calibration` is complete, run the full gate. Set no check subset (all eight checks - claim coverage, quote fidelity, voice drift, prompt scrub, continuity, state coherence, overlap, and promise coverage - will be included by ns-gate's default). The promise coverage check appears in the report only when the book has a promise ledger at `structure/promise-ledger.md`; for a book without one, the gate leaves it out and the report is the same as it was before the check existed.

---

## Step 4 - Resolve the plugin root

Use the Bash tool to run the resolver:
```
node -e "(function(){ var fs=require('fs'),path=require('path'),os=require('os'); function rj(p){try{return JSON.parse(fs.readFileSync(p,'utf8'));}catch(e){return null;}} function has(p){try{return fs.existsSync(path.join(p,'bin','ns-stylometry'));}catch(e){return false;}} function ld(p){try{return fs.readdirSync(p,{withFileTypes:true}).filter(function(e){return e.isDirectory();}).map(function(e){return e.name;}).sort();}catch(e){return [];}} function cmp(a,b){var pa=String(a).split('.').map(function(n){return parseInt(n,10)||0;});var pb=String(b).split('.').map(function(n){return parseInt(n,10)||0;});for(var i=0;i<3;i++){var d=(pa[i]||0)-(pb[i]||0);if(d)return d;}return 0;} function norm(x){var s=path.resolve(x);return process.platform==='win32'?s.toLowerCase():s;} function inProj(pp){if(pp==null||pp==='')return true;var a=norm(pp);var c=norm(process.cwd());return c===a||c.indexOf(a+path.sep)===0;} var BS=String.fromCharCode(92),NL=String.fromCharCode(10),CR=String.fromCharCode(13); function fq(p){if((typeof p==='string')===false)return false; if(process.platform==='win32'){var q=p.split(BS).join('/'); return /^[A-Za-z]:[/]/.test(q)||/^[/][/][^/]+[/][^/]+/.test(q);} return p.charAt(0)==='/';} function isf(p){try{return fs.statSync(p).isFile();}catch(e){return false;}} function okr(p){if(fq(p)===false)return false; if(isf(path.join(p,'bin','ns-stylometry'))===false)return false; var m=rj(path.join(p,'.claude-plugin','plugin.json')); return m!==null&&typeof m==='object'&&m.name==='nonfiction-studio';} var ra=''; try{if(require('tty').isatty(0)){ra='';}else{ra=fs.readFileSync(0,'utf8');}}catch(e){ra='';} if(ra.slice(-1)===NL){ra=ra.slice(0,-1); if(ra.slice(-1)===CR){ra=ra.slice(0,-1);}} if(okr(ra)){console.log(ra);process.exit(0);} var cfg=process.env.CLAUDE_CONFIG_DIR||path.join(os.homedir(),'.claude'); var ip=rj(path.join(cfg,'plugins','installed_plugins.json')); if(ip!=null&&ip.plugins){ var best=null; var keys=Object.keys(ip.plugins).sort(); for(var i=0;i<keys.length;i++){ var key=keys[i]; if(key.indexOf('nonfiction-studio@')!==0)continue; var arr=Array.isArray(ip.plugins[key])?ip.plugins[key]:[]; for(var j=0;j<arr.length;j++){ var entry=arr[j]; var p=entry&&entry.installPath; if(p==null||has(p)===false)continue; var scope=(entry&&entry.scope)||''; if((scope==='project'||scope==='local')&&inProj(entry&&entry.projectPath)===false)continue; var v=(entry&&entry.version)||'0.0.0'; var better=best===null||cmp(v,best.v)>0||(cmp(v,best.v)===0&&best.scope!=='user'&&scope==='user'); if(better){best={root:p,v:v,scope:scope};} } } if(best!==null){console.log(best.root);process.exit(0);} } var st=rj(path.join(cfg,'settings.json')); if(st!=null&&st.extraKnownMarketplaces&&st.extraKnownMarketplaces['nonfiction-studio']){ var src=st.extraKnownMarketplaces['nonfiction-studio'].source; var sp=src&&src.path; if(sp&&has(sp)){console.log(sp);process.exit(0);} } var cacheRoot=path.join(cfg,'plugins','cache'); var bestC=null; var mps=ld(cacheRoot); for(var m=0;m<mps.length;m++){ var nsDir=path.join(cacheRoot,mps[m],'nonfiction-studio'); var vers=ld(nsDir); for(var k=0;k<vers.length;k++){ var root=path.join(nsDir,vers[k]); if(has(root)){ if(bestC===null||cmp(vers[k],bestC.v)>0){bestC={root:root,v:vers[k]};} } } } if(bestC!==null){console.log(bestC.root);process.exit(0);} for(var n=0;n<mps.length;n++){ if(mps[n].indexOf('nonfiction-studio')===0){ var lroot=path.join(cacheRoot,mps[n]); if(has(lroot)){console.log(lroot);process.exit(0);} } } if(has(process.cwd())){console.log(process.cwd());process.exit(0);} console.error(cfg); console.log('not-found'); })();" <<'NS_PLUGIN_ROOT'
${CLAUDE_PLUGIN_ROOT}
NS_PLUGIN_ROOT
```

The output is `<plugin-root>` on stdout, or the literal string `not-found`. The resolver
checks, in order: the running plugin's own root, which Claude Code writes onto the
command's second line when this skill loads and which reaches the resolver through a quoted
heredoc that the shell never expands, taken only when it is a fully qualified path,
`bin/ns-stylometry` under it is a file, and its `.claude-plugin/plugin.json` names this plugin
(an empty or unreplaced line is skipped) - then
`installed_plugins.json` in the Claude config directory (`$CLAUDE_CONFIG_DIR`
when that variable is set, otherwise `$HOME/.claude` - `%USERPROFILE%\.claude` on Windows) - a
marketplace install, verified by confirming `bin/ns-stylometry` exists under the candidate
path; a project- or local-scope entry is skipped unless the current working directory is its
own `projectPath` or a descendant of it, so another project's install can never shadow this
one; the newest installed version wins among what remains when more than one is present - then
a local self-marketplace entry in `settings.json` (dev-workflow installs, same verification),
then a scan of the plugins cache (the versioned marketplace-cache layout and the legacy flat
layout), then the current working directory (dev-mode checkout).

If the output is `not-found`: halt immediately. On this path, the resolver also printed the
config directory it checked on stderr; report that value (do not re-derive
`$CLAUDE_CONFIG_DIR` versus `$HOME/.claude` yourself) and the `installed_plugins.json` path
checked within it (`<config-dir>/plugins/installed_plugins.json`). Do not invoke ns-gate. Ask
the author how to proceed (verify plugin installation or provide the path manually).

Carry the resolved path forward as `<plugin-root>` for Step 5.

**Shared plugin-root convention.** This resolver is the same command as `skills/nfs-new-book/SKILL.md` Step 4 and every other CLI-backed skill; `tests/checks/plugin-root-resolver.test.mjs` guards byte-for-byte parity across every skill that carries it.

---

## Step 5 - Gate invocation (single Bash call; maps exit code to verdict)

Use the Bash tool to run the gate. Without `deep`, ns-gate is the one Bash call this skill makes: the skill runs no individual CLI (ns-claims, ns-stylometry, ns-scrub) itself. With `deep`, Step 6 runs two read-only engine CLIs after the gate.

When a check subset was set in Step 3:
```
node "<plugin-root>/bin/ns-gate" --project=. --chapter=<slug> --check=<subset> --json
```

When no subset was set (full gate):
```
node "<plugin-root>/bin/ns-gate" --project=. --chapter=<slug> --json
```

Capture the exit code and the stdout (the JSON report) and the stderr.

Map the exit code as follows. The exit 2 path is never treated as a pass under any circumstance.

**Exit 0 - gate ran without a blocking condition:**

Parse stdout as the gate report JSON. Present the full verdict:

- **Verdict `pass`:** state the gate outcome.

  > Gate verdict: PASS for `<chapters-dir>/<slug>.md`. All checks passed (or were skipped). This verdict is the deterministic layer only; no thesis-alignment judgment runs in v1.

  List the per-check results from `report.checks` as a compact table or list (check name, verdict, detail). A `session_write_flag` verdict of `skip` means no chapter writes were detected in the current session; note this if relevant.

- **Verdict `warn`:** state the gate outcome and present the warn entries.

  > Gate verdict: WARN for `<chapters-dir>/<slug>.md`. The gate ran without a blocking condition (exit 0). Voice drift is warn-only by default; coverage and scrub issues block only when blocking mode is explicitly enabled. This verdict is the deterministic layer only.

  For each check with verdict `warn` or `block` (capped to `warn` by the top-level gate mode), present the check name, detail, and `next` action. List the remaining checks as pass or skip. Suggest next steps based on which checks warned.

**Exit 1 - gate blocked:**

Parse stdout as the gate report JSON. The top-level `verdict` is `block`. State the block outcome prominently:

> Gate verdict: BLOCK for `<chapters-dir>/<slug>.md`. The chapter cannot proceed until the blocking conditions below are resolved.

For each check entry with `verdict: block`, present the check name, detail, evidence pointers (if any), and next action. These are the specific conditions the author must address. For checks with other verdicts, list them as secondary context.

Suggest the appropriate remediation skill for each blocking check type:
- `claim_coverage` block: `/nonfiction-studio:nfs-fact-check <slug>`
- `prompt_scrub` block: manual edit to remove agent scaffolding or prompt residue from the chapter file

**Exit 2 - gate error:**

Surface the error from stderr and halt. Never report the chapter as passed, warned, or blocked based on an exit 2 result. On exit 2, run no reviewer, even in deep mode: the skill cannot trust the book's state.

> Gate error (exit 2): [first line of stderr, or "gate subprocess exited with code 2" if stderr is empty]. The gate run did not complete. This result is never treated as a pass. Check that the project bible is intact (run `/nonfiction-studio:nfs-doctor` to diagnose) and re-run the quality gate.

If stdout also contains output (partial JSON or other text), include it verbatim for diagnostic purposes.

---

## Step 6 - Deep mode review (only with `deep`, after an exit 0 or exit 1 gate)

Run this step only when Step 1 carried deep mode forward and the gate exited 0 or 1. The reviewers run when the gate blocks too, because a block on one check says nothing about voice or continuity. Present the gate verdict from Step 5 first, in the same words as the plain mode.

### 6a - Decide which reviewers run

**`voice-guardian` runs only when all three hold:** the `style` element is adopted; the full gate ran (Step 3 set no check subset) and the report's `stylometry` check is not `skip`; and, after 6b, the `ns-stylometry` output marks at least one marker in `explain.perMarker` as `flagged: true`. Otherwise skip it and give the reason: the element is not adopted, the voice check did not run, or no marker flagged.

**`continuity-checker` runs only when the book has at least two chapter files.** Use the Bash tool to list them:

```
ls -1 <chapters-dir>/*.md
```

With fewer than two files, skip it and say that a continuity finding needs a second chapter.

### 6b - Run the engines the reviewers need

Each command writes nothing to disk. Exit 0 and exit 1 both carry a full JSON report: exit 1 means the engine found something. On exit 2, skip the reviewer that needed that output and name the error.

For `voice-guardian`, when its first two conditions hold:
```
node "<plugin-root>/bin/ns-stylometry" --project=. --chapter=<slug> --json --explain
```

For `continuity-checker`, when it runs:
```
node "<plugin-root>/bin/ns-scrub" --project=. --mode=continuity --chapter=<slug> --json
```

### 6c - Dispatch the reviewers, one after the other

Dispatch `voice-guardian` first, through the `nfs-check-chapter -> voice-guardian` chain edge, and wait for its reply. Then dispatch `continuity-checker` through the `nfs-check-chapter -> continuity-checker` chain edge. Run both in the foreground: set `run_in_background` to `false` on each dispatch, because a dispatch that leaves it unset can start in the background, and the second reviewer must not start until the first has replied. Pass no model override: both agents declare `sonnet`.

The `voice-guardian` brief carries the resolved `<chapters-dir>` name, the chapter path, the whole `ns-stylometry` JSON output, the gate's `stylometry` verdict and detail, and whether `context/style-profile.md` may be read (only when `style` is adopted and the file exists).

The `continuity-checker` brief carries the resolved `<chapters-dir>` name, the target chapter path, every other chapter file from 6a, the whole `ns-scrub` continuity JSON output, and whether the `claims` element is adopted. Only when it is adopted may the agent read `research/evidence-log.md`.

Each brief ends with the sentence "Return your findings as text and write no file outside your memory."

### 6d - Present the review

After the gate verdict, present a section headed **Judgment review (does not change the verdict)**. Under it, show each reviewer's reply unchanged, `voice-guardian` first: paste the whole reply as the agent returned it, quoted passages and locations included. Do not summarize, shorten or paraphrase a reply, even when it is long. Name each skipped reviewer with its reason. Never edit, merge or rank the agents' findings, and never restate the verdict differently because of them.

When the gate's `claim_coverage` check warned or blocked, end the section with: "Claims are checked by a separate flow: `/nonfiction-studio:nfs-fact-check <slug>`."

---

## Step 7 - Compliance

### Compliance append (verify-then-append)

This flow's writes may already be logged automatically by a hook on this surface; this skill never assumes which surfaces do or do not fire that hook, and it never assumes the flow is running on any particular surface. Before this flow's first write, read `<state-dir>/ai-use-log.jsonl` and count how many records currently target each file this flow is about to write (the file's path appearing in that record's `targets` array). Hold that starting count per file. After this flow's writes complete, re-read `<state-dir>/ai-use-log.jsonl` and count the records targeting each of those files again. For each file: if the count increased between the two reads, a hook already appended a record for this write on this surface, and this skill appends nothing further for that file. If the count did not increase, append the flow's record or records for that file to `<state-dir>/ai-use-log.jsonl`, per the record template below, using the six-field shape in `docs/formats/ai-use-log.md` (S-08 section 5): `ts`, `agent`, `surface`, `scope`, `targets`, `summary` - with `surface` set honestly to the surface this flow is actually running on. A record already sitting in the log before this flow started, from an earlier session, does not by itself suppress the append; only a count increase observed between this flow's own two reads does. This skill never appends twice for the same write.

**Record template for this flow.** This flow writes no bible content, so the rule above covers no file in this flow and the skill appends no record. The gate writes its report under `<state-dir>/gate/`, and in deep mode the two reviewers write only their own memory under `.claude/agent-memory/`. Neither is bible content (the rule applies to bible content, per `docs/formats/ai-use-log.md`). The rule's two counts therefore cover no file. On Claude Code the PostToolBatch hook still logs each dispatch, with empty targets.

---

## Failure behavior

**`deep` argument supplied.** Steps 2 to 5 run as in the plain mode. Step 6 then runs the reviewers whose conditions hold and names each skipped one with its reason. A gate error (exit 2) runs no reviewer.

**Chapter argument not matched.** Step 2 halts with the supplied value, the registry file path, and the list of valid slugs. No gate invocation and no `<state-dir>/` writes occur.

**Chapter file missing.** The Step 2 Bash probe halts on `NO_CHAPTER`. The halt message names the file path and routes to `nfs-draft`. No gate invocation occurs.

**No argument and no progress.json.** Step 2 halts and asks the author which chapter to gate. No gate invocation until the author replies with a chapter.

**Voice baseline absent, stale, or incomplete.** Step 3 sets the degraded check subset and warns about the skipped voice drift check, whether the baseline is missing entirely, its `marker_set_version` is absent or does not match the engine's current version, or its `calibration` object is absent or incomplete. The gate still runs; none of these three conditions is a halt condition. The four remaining checks run normally.

**Exit 2 from ns-gate.** Step 5 presents the error from stderr and halts. Never treated as a pass, warn, or block verdict, and no reviewer runs. Re-run after diagnosing with `nfs-doctor`.

**A reviewer that returns nothing.** Step 6d names the reviewer and says it returned no findings. The gate verdict stands as presented.
