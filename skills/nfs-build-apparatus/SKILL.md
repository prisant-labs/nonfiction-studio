---
name: nfs-build-apparatus
user-invocable: true
argument-hint: ""
description: "Generates publisher-ready back matter from the evidence ledger in one Bash call: Chicago-style endnotes with real locators, a deduplicated bibliography, index-term candidates, and an honest needs-attention list, mapping bin/ns-notes's three exit codes to a clean pass, a findings list grouped by chapter, or a surfaced error never treated as a pass. Use when the author asks to generate endnotes, build a bibliography, prepare back matter for submission, or wants to see which ledger entries still need a locator or a source before publication."
when_to_use: "Use when the author types /nfs-build-apparatus, asks to generate or regenerate the bibliography or endnotes, wants to prepare back matter for a publisher or agent submission, or asks what in the ledger still needs a locator or source before the book can go out. Do not invoke for claim-coverage or quote-fidelity checks (use nfs-fact-check), for the deterministic quality gate (use nfs-check-chapter), or for editing chapter prose directly."
metadata:
  version: "0.2.1"
  updated: 2026-11-30
---

This skill fronts the read-only-over-the-ledger `bin/ns-notes` engine in a single Bash call and presents its verdict. `bin/ns-notes` never writes to `research/evidence-log.md`, `research/sources.md`, or `<chapters-dir>/*.md` (OPP-D05, apparatus generator: read-then-emit only); it writes exactly four files under `production/` - `endnotes.md`, `bibliography.md`, `index-candidates.md`, and `apparatus-attention.md` - the author-facing directory that already holds `front-matter.md` and `back-matter.md`. `production/` is not state-folder machine state, so D-06 (single-writer state discipline) is not implicated. Regeneration is deterministic: running this skill twice over an unchanged ledger reproduces byte-identical files, so it is always safe to re-run.

**No agents invoked.** This is a deterministic-CLI-only skill. No chain edges exist.

Skill inputs read (by the engine via `--project=.`):
- `research/evidence-log.md` (EV entries: claim, source, locator, confidence, status)
- `research/sources.md` (SRC records: type, author, title, year, publisher, identifier, url, accessed)
- `<chapters-dir>/*.md` (scanned for `[claim: EV-nnnn]` anchors)
- `hooks/lib/citation-styles/chicago.json` (the Chicago style, expressed as data)

Skill outputs written (by the engine, always attempted regardless of verdict):
- `production/endnotes.md`, `production/bibliography.md`, `production/index-candidates.md`, `production/apparatus-attention.md`

No skill chain edges exist for this skill.

Elements this skill needs: claims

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

## Step 1 - Resolve the plugin root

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
checked within it (`<config-dir>/plugins/installed_plugins.json`). Do not invoke ns-notes. Ask
the author how to proceed (verify plugin installation or provide the path manually).

Carry the resolved path forward as `<plugin-root>` for Step 2.

**Shared plugin-root convention.** This resolver is the same command as `skills/nfs-new-book/SKILL.md` Step 4 and every other CLI-backed skill; `tests/checks/plugin-root-resolver.test.mjs` guards byte-for-byte parity across every skill that carries it.

---

## Step 2 - Single Bash invocation

Use the Bash tool to invoke `bin/ns-notes`. This is the ONE Bash call for this invocation.

```
node "<plugin-root>/bin/ns-notes" --project=. --json
```

Capture the exit code, stdout (JSON), and stderr. Proceed to Step 3.

---

## Step 3 - Present the result (exit-code mapping)

**Exit 0 - clean:**

Parse stdout as JSON. Present the clean pass:

> Apparatus verdict: PASS. `production/endnotes.md`, `production/bibliography.md`, `production/index-candidates.md`, and `production/apparatus-attention.md` were regenerated. [stdout JSON `totalNotes`] note(s) across [stdout JSON `chapters`] chapter(s), [stdout JSON `bibliographyCount`] bibliography entry(ies), [stdout JSON `indexCandidateCount`] index candidate(s). Nothing needs attention.

**Exit 1 - findings present:**

Parse stdout as JSON. Group the `findings` array by the `file` field (the chapter each finding belongs to). For each group, state the chapter, the count, and list each finding's `excerpt` (the EV or SRC ID) with its `detail` (what is missing). Close with:

> Apparatus verdict: [stdout JSON `findings.length`] item(s) need attention before the back matter is complete. `production/endnotes.md`, `production/bibliography.md`, and `production/index-candidates.md` were still regenerated; each affected citation is simply omitted from them until its ledger entry is fixed. See `production/apparatus-attention.md` for the full list. Fix the named gap in `research/evidence-log.md` or `research/sources.md`, then run `/nonfiction-studio:nfs-build-apparatus` again.

**Exit 2 - operational error:**

Surface the stderr content and halt. This exit is never treated as a pass.

> Apparatus error (exit 2): [first non-empty line of stderr, or "ns-notes exited with code 2 with no message on stderr" if stderr is empty]. The apparatus run did not complete; no `production/` files were written or updated by this invocation. Check that this is a valid project bible (the state folder's `meta.json`, `research/evidence-log.md`, `research/sources.md`, and a `<chapters-dir>/` directory must all be present). Run `/nonfiction-studio:nfs-doctor` to diagnose a broader structural problem.

---

## Failure behavior

**Plugin root cannot be resolved.** Step 1 halts before any Bash call to `ns-notes`. Report the config directory and the `installed_plugins.json` path attempted, and ask the author how to proceed.

**Exit 2 from `ns-notes`.** Step 3 surfaces the stderr and halts. Never treated as a pass, and never presented as if any `production/` file changed.

**Project root not found.** If `findBookRoot` cannot locate the state folder's `meta.json` from the current directory, the CLI exits 2 with a `BibleError` message on stderr. Surface it: "Apparatus error: [BibleError message]. Ensure this skill is invoked from within a Nonfiction Studio project bible (the state folder's `meta.json` must be present at or above the current directory)."

**Evidence log, sources registry, or the chapters folder missing.** The CLI exits 2 naming the missing path on stderr. Surface it verbatim; do not guess at a fix.
