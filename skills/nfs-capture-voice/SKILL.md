---
name: nfs-capture-voice
user-invocable: true
argument-hint: ""
description: "Builds and calibrates the author's stylometric voice baseline, producing context/style-profile.md and the calibrated marker vector that bin/ns-stylometry uses for drift scoring per D-08 (hybrid voice scoring). Always delegates the computation and the writes to the voice-capture agent: with writing samples, the agent calibrates from them; with none, it takes its three-candidate bootstrap path per D-16 (collaborative voice bootstrap). Use when the author says 'capture my voice,' 'does this sound like me,' or wants to 'match my writing style' before drafting begins."
when_to_use: "Use when the author says 'capture my voice', 'set my writing style', or 'I have samples to share'; accepts the nfs-capture-voice suggestion from nfs-interview; re-invokes to refresh a stale baseline after a voice-change decision is logged in context/decisions.md; or reports context/style-profile.md missing. Do not invoke for unrelated queries or when the author has a current, confirmed style profile and no intent to update it."
chain:
  - voice-capture
metadata:
  version: "0.2.3"
  updated: 2026-12-08
---

This skill is the voice-capture front door. It orients the author to the profile's purpose, collects writing samples, assesses their word count against the calibration floor, discloses the calibration cost before delegating, delegates all computation and file writes to the `voice-capture` agent, confirms the output files via Read checks, relays the agent's regime disclosure, and previews selected baseline marker values in plain language. The `voice-capture` agent performs all computation and all writes.

Skill inputs read:
- `context/style-profile.md` (checked at Step 1 to detect an existing profile; flat path)
- `context/brief.md` (genre and tone context; read at Step 3 and passed to the agent)

Skill chain edge: `nfs-capture-voice -> voice-capture` per `agents/_chain-permitted.yaml`.

Elements this skill needs: style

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

## Step 1 - Existing-profile check and profile orientation (first tool call after the state folder is located)

Use the Bash tool to run:
```
test -f context/style-profile.md && echo HAS_PROFILE || echo NO_PROFILE
```

Branch on the output:
- `HAS_PROFILE`: a voice profile already exists. Ask whether to replace the baseline entirely (re-capture from new samples) or augment the existing baseline by adding new samples. Wait for the author's choice before continuing.
- `NO_PROFILE`: continue to Step 2.

In both cases, state in plain terms what the voice profile does: it is the numeric baseline the drift scorer uses to detect when a chapter has moved away from the author's natural style. It is a description of how the author writes, not a prescriptive set of rules. Authors can edit the written do and do-not rules directly in `context/style-profile.md` at any time.

Before this flow's first write (Step 3's delegation), take the ai-use-log.jsonl count snapshot described in Step 6's Compliance append section for `context/style-profile.md` and `<state-dir>/config.json`.

## Step 2 - Collect samples and assess word count (mandatory Bash tool call after submission)

Ask the author to paste two to five writing samples in their own prose voice, targeting a combined total of at least 2,200 words. Note these three points to the author:
- Own prose is the primary source. Passages from admired authors are accepted as reference observations only and are not used to compute the baseline.
- The calibrated baseline needs at least 2,200 words of usable prose to measure natural same-voice variation with any confidence; that is a floor the calibration step enforces, not a stylistic preference.
- If the author has no writing samples of their own at all, they should say so now.
- If some samples represent clearly different kinds of writing (a personal anecdote, a how-to passage, a reflective aside), mentioning which is which is entirely optional and does not affect the word-count assessment below. It only matters later, in Step 3, if it turns out there is enough of each kind for optional register-level diagnostics.

After the author responds, branch immediately:

**No samples submitted:** state that a bootstrapped baseline carries lower initial confidence than one derived from the author's own prose. Ask the author to confirm they want to proceed with the three-candidate bootstrap path. On confirmation, continue to Step 2b with the Path B signal; skip the word count assessment entirely.

**Samples submitted:** use the Bash tool to count the total words in the submitted text. Branch on the count:
- **Under 2,200 words**: state the exact count returned by the tool. Explain, in one plain sentence, that the calibrated baseline needs at least 2,200 words of usable prose to measure natural same-voice variation. Request more samples before proceeding. Do not delegate to the agent. The author may paste additional text; re-count and re-assess on each addition.
- **2,200 words or more, under roughly 3,000**: state the count and continue to Step 2b, adding this note: "Confidence in the calibrated baseline improves with more sample text; consider re-running capture-voice after writing a few chapters to strengthen it further."
- **Roughly 3,000 words or more**: state the count and continue to Step 2b. The count alone is sufficient and no additional note is needed.

## Step 2b - Resolve the plugin root

The voice-capture agent runs `bin/ns-stylometry`, and an agent cannot learn which copy of the
plugin is running: Claude Code substitutes the running root into a skill body, never into an
agent. So resolve it here and hand it over. Use the Bash tool to run the resolver:
```
node -e "(function(){ var fs=require('fs'),path=require('path'),os=require('os'); function rj(p){try{return JSON.parse(fs.readFileSync(p,'utf8'));}catch(e){return null;}} function has(p){try{return fs.existsSync(path.join(p,'bin','ns-stylometry'));}catch(e){return false;}} function ld(p){try{return fs.readdirSync(p,{withFileTypes:true}).filter(function(e){return e.isDirectory();}).map(function(e){return e.name;}).sort();}catch(e){return [];}} function cmp(a,b){var pa=String(a).split('.').map(function(n){return parseInt(n,10)||0;});var pb=String(b).split('.').map(function(n){return parseInt(n,10)||0;});for(var i=0;i<3;i++){var d=(pa[i]||0)-(pb[i]||0);if(d)return d;}return 0;} function norm(x){var s=path.resolve(x);return process.platform==='win32'?s.toLowerCase():s;} function inProj(pp){if(pp==null||pp==='')return true;var a=norm(pp);var c=norm(process.cwd());return c===a||c.indexOf(a+path.sep)===0;} var BS=String.fromCharCode(92),NL=String.fromCharCode(10),CR=String.fromCharCode(13); function fq(p){if((typeof p==='string')===false)return false; if(process.platform==='win32'){var q=p.split(BS).join('/'); return /^[A-Za-z]:[/]/.test(q)||/^[/][/][^/]+[/][^/]+/.test(q);} return p.charAt(0)==='/';} function isf(p){try{return fs.statSync(p).isFile();}catch(e){return false;}} function okr(p){if(fq(p)===false)return false; if(isf(path.join(p,'bin','ns-stylometry'))===false)return false; var m=rj(path.join(p,'.claude-plugin','plugin.json')); return m!==null&&typeof m==='object'&&m.name==='nonfiction-studio';} var ra=''; try{if(require('tty').isatty(0)){ra='';}else{ra=fs.readFileSync(0,'utf8');}}catch(e){ra='';} if(ra.slice(-1)===NL){ra=ra.slice(0,-1); if(ra.slice(-1)===CR){ra=ra.slice(0,-1);}} if(okr(ra)){console.log(ra);process.exit(0);} var cfg=process.env.CLAUDE_CONFIG_DIR||path.join(os.homedir(),'.claude'); var ip=rj(path.join(cfg,'plugins','installed_plugins.json')); if(ip!=null&&ip.plugins){ var best=null; var keys=Object.keys(ip.plugins).sort(); for(var i=0;i<keys.length;i++){ var key=keys[i]; if(key.indexOf('nonfiction-studio@')!==0)continue; var arr=Array.isArray(ip.plugins[key])?ip.plugins[key]:[]; for(var j=0;j<arr.length;j++){ var entry=arr[j]; var p=entry&&entry.installPath; if(p==null||has(p)===false)continue; var scope=(entry&&entry.scope)||''; if((scope==='project'||scope==='local')&&inProj(entry&&entry.projectPath)===false)continue; var v=(entry&&entry.version)||'0.0.0'; var better=best===null||cmp(v,best.v)>0||(cmp(v,best.v)===0&&best.scope!=='user'&&scope==='user'); if(better){best={root:p,v:v,scope:scope};} } } if(best!==null){console.log(best.root);process.exit(0);} } var st=rj(path.join(cfg,'settings.json')); if(st!=null&&st.extraKnownMarketplaces&&st.extraKnownMarketplaces['nonfiction-studio']){ var src=st.extraKnownMarketplaces['nonfiction-studio'].source; var sp=src&&src.path; if(sp&&has(sp)){console.log(sp);process.exit(0);} } var cacheRoot=path.join(cfg,'plugins','cache'); var bestC=null; var mps=ld(cacheRoot); for(var m=0;m<mps.length;m++){ var nsDir=path.join(cacheRoot,mps[m],'nonfiction-studio'); var vers=ld(nsDir); for(var k=0;k<vers.length;k++){ var root=path.join(nsDir,vers[k]); if(has(root)){ if(bestC===null||cmp(vers[k],bestC.v)>0){bestC={root:root,v:vers[k]};} } } } if(bestC!==null){console.log(bestC.root);process.exit(0);} for(var n=0;n<mps.length;n++){ if(mps[n].indexOf('nonfiction-studio')===0){ var lroot=path.join(cacheRoot,mps[n]); if(has(lroot)){console.log(lroot);process.exit(0);} } } if(has(process.cwd())){console.log(process.cwd());process.exit(0);} console.error(cfg); console.log('not-found'); })();" <<'NS_PLUGIN_ROOT'
${CLAUDE_PLUGIN_ROOT}
NS_PLUGIN_ROOT
```

The output is `<plugin-root>` on stdout, or the literal string `not-found`. The resolver is the
same command every CLI-backed skill carries, and it checks the same tiers in the same order:
the running plugin's own root first, then `installed_plugins.json`, a `settings.json`
self-marketplace entry, a plugins-cache scan, and the current working directory.

If the output is `not-found`, do not halt here: pass no plugin root in Step 3, and the agent's
own resolution and its own halt-and-ask behavior apply. Otherwise carry the path forward as
`<plugin-root>` for Step 3. Continue to Step 3.

**Shared plugin-root convention.** This resolver is the same command as `skills/nfs-new-book/SKILL.md` Step 4 and every other CLI-backed skill; `tests/checks/plugin-root-resolver.test.mjs` guards byte-for-byte parity with `scripts/checks/plugin-root-stanza.txt` (ADR-0024, running plugin root first).

---

## Step 3 - Load brief context and delegate to the voice-capture agent

Use the Read tool on `context/brief.md` to load genre and tone context. If the file is missing, proceed without it and note to the agent that no brief is present.

Before delegating, state one sentence of cost disclosure: calibration resamples the corpus a large, fixed number of times to measure natural same-voice variation, and this takes real time - seconds to roughly a minute, proportional to corpus size.

**Register bucketing eligibility (silent unless eligible).** If the author labeled two or more sample groups while submitting in Step 2, use the Bash tool to count words in each labeled group separately. When two or more groups each reach at least 300 words, note this as an eligible register-bucketing addendum to forward to the agent. When fewer than two groups qualify - including when the author gave no labels at all - say nothing about register bucketing; continue exactly as if it had never come up. This is never a blocker: the addendum, when eligible, rides along with the delegation below and never changes what happens in the rest of this step.

Run this dispatch in the foreground: set `run_in_background` to `false`. A dispatch that leaves it unset can start in the background, and then Step 4 checks for the profile files before the agent has written them.

Spawn the `voice-capture` agent via the `nfs-capture-voice -> voice-capture` chain edge, passing:
- All submitted samples (pasted text or the paths if already on disk), or the Path B instruction if no samples were provided
- The content of `context/brief.md` (or a note that it is absent)
- The word count from Step 2, or the Path B signal
- The line `plugin-root: <plugin-root>`, with the path Step 2b resolved, so the agent runs this
  session's own copy of `bin/ns-stylometry`; omitted when Step 2b printed `not-found`
- The eligible register-label groupings identified above, when they qualify (a name plus its member samples per group); omitted entirely, with no question asked, when they do not qualify

The agent handles all computation and all file writes:
- The agent persists every sample used for calibration to `context/samples/voice-sample-NN.md` before calibrating, so the profile's `Exemplars` paths resolve
- `bin/ns-stylometry --calibrate` computes and prints the eight-marker vector, `marker_set_version`, and the five-rung calibration ladder (ADR-0012, voice verdict scope); the agent reads all of it from stdout, plus two plain-language regime-disclosure sentences from stderr
- The agent writes `context/style-profile.md` in the seven-section grammar (`docs/formats/style-profile.md`)
- The agent writes the full baseline - `markers`, `marker_set_version`, `calibration`, `captured`, `sample_count`, and `method` - into `<state-dir>/config.json` `stylometry.baseline` via read-modify-write semantics. A baseline missing any of `marker_set_version`, `calibration`, `captured`, or `sample_count` is one the drift scorer or the doctor will reject or flag.
- When eligible register groupings were forwarded, the agent additionally measures each group and writes `stylometry.registers` as an optional addendum, strictly after the baseline write above succeeds. This never gates, delays, or replaces the baseline or profile writes; its absence changes nothing else in this skill's flow.

This skill writes neither file. Do not instruct the agent to write `<state-dir>/progress.json` or any other `<state-dir>/` path beyond `config.json` and `context/samples/`.

## Step 4 - Confirm output files and relay the regime disclosure (two Read checks, mandatory tool calls)

After the agent completes, use the Read tool twice:

1. Read `context/style-profile.md`. If the file is absent or empty, report that the profile was not written. Note that no partial profile exists: the agent's no-profile-without-baseline guardrail ensures `context/style-profile.md` is not committed unless `bin/ns-stylometry --calibrate` ran and returned the full baseline. Ask the author to re-run from Step 2.

2. Read `<state-dir>/config.json`. Confirm `stylometry.baseline.markers`, `stylometry.baseline.marker_set_version`, `stylometry.baseline.calibration`, `stylometry.baseline.captured`, and `stylometry.baseline.sample_count` are all present. If any is absent, report the missing or incomplete baseline and ask the author to re-run: a baseline missing `calibration` or either of the two agent-supplied fields looks complete at a glance but will be rejected or flagged the first time anything scores against it or the doctor checks it.

Once both checks pass, relay the two regime-disclosure sentences the agent reported (which regime the baseline supports - chapter-scale or book-scale verdicts - and why) to the author VERBATIM. This skill never re-derives the regime call from the calibration numbers; it only relays what the engine's own stderr disclosure said, as carried forward by the agent's completion report.

Continue to Step 5 only when both Read checks pass.

## Step 5 - Preview the baseline

Using the marker values already present in the `<state-dir>/config.json` read in Step 4, describe two or three markers in plain language. No additional engine run; no scoring of a single sentence.

State the specific numeric values and say what they characterize. Examples of the form to use:
- "Mean sentence length: 13.2 words. That places the prose at the shorter, more direct end of the trade non-fiction range."
- "Second-person rate: 3.4 per hundred words. Any chapter that drops significantly below this will flag in drift scoring."

Choose the markers that best represent this author's measured style. The goal is concrete evidence that the profile is grounded in the author's own prose.

## Step 6 - Compliance append and close with suggestions

### Compliance append (verify-then-append)

This flow's writes may already be logged automatically by a hook on this surface; this skill never assumes which surfaces do or do not fire that hook, and it never assumes the flow is running on any particular surface. Before this flow's first write, read `<state-dir>/ai-use-log.jsonl` and count how many records currently target each file this flow is about to write (the file's path appearing in that record's `targets` array). Hold that starting count per file. After this flow's writes complete, re-read `<state-dir>/ai-use-log.jsonl` and count the records targeting each of those files again. For each file: if the count increased between the two reads, a hook already appended a record for this write on this surface, and this skill appends nothing further for that file. If the count did not increase, append the flow's record or records for that file to `<state-dir>/ai-use-log.jsonl`, per the record template below, using the six-field shape in `docs/formats/ai-use-log.md` (S-08 section 5): `ts`, `agent`, `surface`, `scope`, `targets`, `summary` - with `surface` set honestly to the surface this flow is actually running on. A record already sitting in the log before this flow started, from an earlier session, does not by itself suppress the append; only a count increase observed between this flow's own two reads does. This skill never appends twice for the same write.

**Record template for this flow.** One record covering both files the `voice-capture` agent wrote (per the count-delta check above):

```json
{"ts":"<RFC 3339 UTC>","agent":"voice-capture","surface":"<actual surface>","scope":"mechanical","targets":["context/style-profile.md","<state-dir>/config.json"],"summary":"Captured the author's stylometric voice baseline into the style profile and config.json."}
```

`surface` is `claude-code`, `cowork`, or `chat` per `docs/formats/ai-use-log.md` - whichever this flow is actually running on. Neither `context/style-profile.md` nor `<state-dir>/config.json` is watched by the PostToolBatch hook (it watches only `<chapters-dir>/`), so the count-delta check above finds no prior coverage on any surface and this skill appends the record every time.

State that the voice baseline is in place. If the agent reported writing any `stylometry.registers` buckets, name them here in one plain sentence (for example, "anecdotal and instructional register vectors were also captured, for diagnostic `--by-register` comparisons only - they carry no blocking verdict"). If register bucketing did not run, say nothing about it: this is a silent skip, not a reported gap.

Offer optional next steps based on project state:
- If `context/brief.md` exists and is confirmed: suggest `nfs-outline` to build the chapter-by-chapter structure.
- If no brief exists: suggest `nfs-interview` to complete the project brief first.

Name the invocation paths:
- `/nonfiction-studio:nfs-outline`
- `/nonfiction-studio:nfs-interview`

Neither suggestion is mandatory or sequential.

---

## Failure behavior

**Insufficient samples.** If Step 2's word count falls under 2,200, the skill waits for more samples. The author may paste additional text; the skill re-counts and re-assesses without restarting. No agent call is made and no files are written until the threshold is met or the author confirms the bootstrap path.

**Mid-capture failure.** If the voice-capture agent exits without completing, no partial profile is written. The agent's no-profile-without-baseline guardrail ensures `context/style-profile.md` is not committed unless the numeric baseline is in place. The Read checks in Step 4 detect the missing or incomplete files and the skill reports the failure clearly. A clean re-run from Step 2 is always safe.

**Read check failure.** If either Read check in Step 4 fails after the agent completes, state which file is missing, confirm no partial state was written, and offer a clean restart. Do not present the situation as a partial success.

**Register bucketing never affects baseline success or failure.** It is an optional addendum the agent attempts only after the baseline write has already succeeded (see Step 3). Whether it ran, was skipped, or produced fewer buckets than forwarded has no bearing on Step 4's two mandatory Read checks or on whether this skill reports the capture as successful.
