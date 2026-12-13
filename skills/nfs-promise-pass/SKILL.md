---
name: nfs-promise-pass
user-invocable: true
argument-hint: ""
description: "Helps the author build and use the promise ledger at `structure/promise-ledger.md`: reads the ledger's current state through the read-only `bin/ns-claims --promises` CLI, proposes new entries from the thesis's promise to the reader and from each chapter's Promise and Payoff fields in the outline, waits for one answer line that accepts, edits or drops each proposal, appends only the accepted entries to the ledger, then proposes where each `[promise: PROM-nnnn]` and `[pays: PROM-nnnn]` anchor goes in the chapters and inserts only the insertions the author confirms one by one. Ends by running the check again and saying in plain words what is paid, pending and unpaid. Writes nothing before the author's answer, never rewrites an existing entry, and invokes no agent. Use when the author wants to record what the book promises its reader or check that each promise is paid."
when_to_use: "Use when the author types /nfs-promise-pass, asks to record the promises the book makes to the reader, asks which promises are still unpaid, or wants to add promise anchors to the chapters. Do not invoke to judge whether a payoff is good enough (that is a reading task: use nfs-read-through), to run the quality gate (use nfs-check-chapter), or when the book has no `structure` element and no outline to propose from."
metadata:
  version: "0.1.1"
  updated: 2026-12-12
---

This skill helps the author build and use the promise ledger. The ledger lists what the book tells the reader it will deliver, each with the chapter it is due by, and the chapters carry two kinds of anchor: `[promise: PROM-nnnn]` where the promise is made and `[pays: PROM-nnnn]` where it is paid. The skill reads the ledger's state only through `bin/ns-claims --promises`, proposes entries and anchors, and writes only what the author confirmed. [ADR-0033 (promise ledger)](../../docs/adr/ADR-0033-promise-ledger.md) records the design, and [the promise ledger format](../../docs/formats/promise-ledger.md) is the grammar.

**The author decides.** Every entry and every anchor is a proposal until the author confirms it in this run. The skill never records a promise the author did not accept, and never places an anchor the author did not confirm. The engine measures anchored structure, not argument quality: whether a payoff is good enough is a reading task, and it never changes the gate's verdict.

**What anchors never change.** Anchors never change word counts, voice measurements or the provenance record, because the stylometry preprocessor and the provenance record both strip them as they strip claim markers. The gate's `promise_coverage` check warns by default. It can block only when the book sets that check's mode and the top-level `gate.mode` to `block`, and it is absent from the gate report when the book has no ledger. One thing does record an insertion: the plugin's hook logs an `Edit` that only places an anchor in the AI-use log as a `mechanical` record, because it changes no word of the chapter. An `Edit` that also changes a word is logged as `assisted`. Say so to the author before the first insertion.

**What this skill writes.** `structure/promise-ledger.md`, only after the author's answer, and chapter files, only for an insertion the author confirmed. It writes no other file: no AI-use log record by hand, no entry in `context/decisions.md`, no chapter status.

**No agents invoked.** No chain edges exist for this skill. The `structure-architect` agent wrote the outline's Promise and Payoff fields in an earlier run, and this skill only reads them.

Skill inputs read:
- the JSON output of `bin/ns-claims --promises --project=. --json`, which reads the ledger and the chapters and writes nothing;
- `structure/thesis.md`, its `## Promise to the reader` section;
- `structure/outline.md`, each chapter entry's `**Promise:**` and `**Payoff:**` fields, and `structure/chapter-list.md` when it exists, to match an entry to its chapter slug;
- the chapter files in `<chapters-dir>`, to match each `due` slug to a real file and to find the sentences an anchor can follow;
- `structure/promise-ledger.md`, to number new IDs and to append.

---

Elements this skill needs: structure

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
checked within it (`<config-dir>/plugins/installed_plugins.json`). Do not invoke ns-claims. Ask
the author how to proceed (verify plugin installation or provide the path manually).

Carry the resolved path forward as `<plugin-root>` for Step 2.

---

## Step 2 - Read the current state

Use the Bash tool to run:

```
node "<plugin-root>/bin/ns-claims" --promises --project=. --json
```

- **Exit 0 or 1:** parse stdout as the JSON object. Its `promises` array lists each entry with its `id`, `handle`, `due`, `status`, `state` (`paid`, `pending`, `unpaid`, `unanchored`, `withdrawn` or `invalid`), `promiseAt`, `paidAt` and `dueFile`. Its `findings` array lists what is wrong. Exit 1 only means the ledger has findings: continue.
- **Exit 2 with a message that the promise ledger is missing:** the book has no ledger yet. Treat that as no entries yet, with no promises, no findings and no highest ID, and continue to Step 3.
- **Exit 2 for any other reason** (a missing chapters folder, a bad `--project`): state the message, write nothing, and name `/nonfiction-studio:nfs-doctor` as the next step. Halt.

Carry the entries, their states and the findings to Step 3. Keep the highest `PROM-nnnn` number among all entries, withdrawn and invalid ones included, as the number to count from.

---

## Step 3 - Propose new entries

Propose entries from two sources only: the `## Promise to the reader` section of `structure/thesis.md`, and each chapter entry's `**Promise:**` and `**Payoff:**` fields in `structure/outline.md`, which the `structure-architect` agent wrote. Propose from those two sources only. Use the Read tool on both files, and use the Glob tool on `<chapters-dir>` for the real chapter files. If neither source holds a promise, say so, write nothing, and name `/nonfiction-studio:nfs-outline` as the next step. Halt.

For each proposal, give:

- the promise in one line, in plain words close to the author's own, never a promise the source does not make;
- the `due` chapter slug: the slug of the chapter whose Payoff delivers it, matched against the real files in `<chapters-dir>` and, for a chapter that is not drafted yet, against its slug in `structure/chapter-list.md`. A promise from the thesis that the whole book delivers is due in the chapter whose Payoff comes closest, and the skill says that this is its guess. When no file and no registered slug matches, write `?` and ask the author for the slug. Say plainly when a slug has no chapter file yet: the promise will then stay pending, not unpaid;
- where it came from: `structure/thesis.md`, or the outline entry's chapter heading and field.

Never propose a promise that is already in the ledger. Compare each candidate with the existing entries' `promise` text and `due` slug, withdrawn entries included, and list every candidate you skipped on that ground, with the entry that covers it, below the table.

Number new IDs after the highest existing `PROM-nnnn`, counting withdrawn and invalid entries: IDs are never reused, including withdrawn ones, and the prefix `PROM` is fixed. With no entries yet, the first ID is `PROM-0001`. Show the ID each proposal would take, as the prefix, a hyphen and a zero-padded four-digit number. A row the author drops leaves its ID unused, and the accepted rows keep the IDs the table showed. Give each proposal a short lowercase handle.

Also report the current state in plain words before the table: how many entries the ledger holds, how many are paid, pending, unpaid, unanchored, withdrawn or invalid, and each finding in one line.

---

## Step 4 - Show the table and wait for one answer

Show the proposals as one numbered table. Columns: `#`, `ID`, `Handle`, `Promise`, `Due`, `Source`. Then ask, in one message, for one answer line:

> Answer in one line. `ok` accepts every row. Otherwise name each row to change: `2 drop`, or `3 due 04-making-connections`, or `4 promise: <your wording>`. A row you do not name under `ok` is accepted as shown. A row marked `?` for its due slug needs an answer of its own.

Write nothing before that answer. Silence, a question, or an answer about something else confirms nothing. When a `?` slug or anything else is unanswered, ask again for those items only, naming them, until every row has an answer or the author says to stop. If the author stops, or the session cannot ask the author at all (a non-interactive run), write nothing and say that no entry was recorded. When there are no proposals, or the author drops every row, skip to Step 7.

---

## Step 5 - Append the accepted entries

Append the accepted entries to `structure/promise-ledger.md`, in the grammar of the format page, one block for each, in table order:

```
### PROM-nnnn (handle)
- promise: <one line, the author's accepted wording>
- due: <chapter slug, without .md>
- status: open
- added-by: author
- date: <today's date, YYYY-MM-DD>
```

The line `added-by: author` records that the author confirmed the entry in this run. Put the first bullet on the line directly under the heading, with no blank line between them, and keep every bullet of the entry together: a blank line after the first bullet ends the entry, so the fields after it are not read. Separate each block from the one before it with one blank line.

- **The file does not exist:** use the Write tool to create it, starting with the heading `# Promise Ledger`, one short line saying that whether a promise is paid is computed from the anchors and never stored here, and then the blocks.
- **The file exists:** use the Read tool on it, then use the Edit tool to add the new blocks after its last line. The old text of the edit is the file's final lines and the new text is those same lines followed by the new blocks. The ledger is append-only: never rewrite or delete an existing entry, never reorder them, never change a status, and never remove a withdrawn entry. Unknown fields and the preamble stay exactly as they are.

After the write, name the entries recorded and the IDs they took.

---

## Step 6 - Propose the anchors, and confirm each insertion separately

For each accepted entry, propose two insertions:

- the `[promise: PROM-nnnn]` anchor: a chapter file and a quoted sentence where the reader first meets the promise, usually in chapter 1 or the introduction for a book-level promise, or in the opening of the chapter that makes it;
- the `[pays: PROM-nnnn]` anchor: a chapter file and a quoted sentence in the `due` chapter that delivers it.

Use the Read tool on the chapter files to find each sentence. Quote it exactly as the file has it. The promise anchor must sit earlier in book order than the payoff anchor, because a payoff before its promise never pays it. When the `due` chapter has no file yet, propose the promise anchor only, and say that the payoff anchor waits for that chapter. When no sentence in the book makes or delivers the promise, say so and propose no anchor for that half. Never invent a sentence.

Before the table, tell the author what an insertion does: it adds the text `[promise: PROM-nnnn]` or `[pays: PROM-nnnn]` after the sentence, changes no word of the chapter, moves no word count or measurement, and is logged by the plugin's hook as a `mechanical` record for that chapter in the AI-use log, not as AI help with the text. Then show the insertions as one numbered table: `#`, `Anchor`, `File`, `Sentence`. Ask the author to confirm each insertion separately, by name:

> Answer each insertion by number with `yes` or `no`, for example `1 yes, 2 no, 3 yes`. There is no blanket answer: an insertion you do not name is not made.

Insert only the confirmed ones. Never insert an anchor the author did not confirm. For each one, use the Edit tool on the chapter file. The old text is the confirmed sentence, taken from the file exactly and long enough to occur once in it. The new text is the same sentence followed by one space and the anchor, placed after the sentence's terminal punctuation and after any claim marker that already ends the sentence, changing nothing else. If the sentence is not found exactly, or occurs more than once and the surrounding words do not make it unique, make no edit for that row, say so, and ask the author for another sentence. Make one edit for each insertion.

If the author declines every insertion, or cannot be asked, insert nothing. The entries recorded in Step 5 stay, and they show as unanchored or pending until the anchors exist.

---

## Step 7 - Run the check again and report

Use the Bash tool to run:

```
node "<plugin-root>/bin/ns-claims" --promises --project=. --json
```

Report the result in plain words, not as raw JSON: how many promises are paid, pending, unpaid or unanchored, the payoff-coverage figure in `counts`, and the next step for each one that is not paid:

| State | What to tell the author |
|---|---|
| `unpaid` | The promise is anchored and its due chapter is written, but no later `[pays: PROM-nnnn]` anchor exists. Either a passage already pays it and needs the anchor `[pays: PROM-nnnn]` placed after its sentence by hand, or the chapter still owes the reader the payoff. |
| `unanchored` | The ledger lists the promise, its due chapter is written, and no `[promise: PROM-nnnn]` anchor exists. Name the chapter where it should be made, and say that the anchor `[promise: PROM-nnnn]` goes after that sentence. |
| `pending` | The due chapter is not written yet, or has no file. Name the slug and say which. Nothing is wrong yet. |
| `invalid` | An entry is missing a required field or has a status outside `open` and `withdrawn`. Name the entry and the field. |

For any finding of another type (`out-of-order`, `orphan-promise`, `orphan-payoff`, `duplicate`), give its file, line and detail as the CLI reports them, and say what to change. Say that the `promise_coverage` check warns by default, so none of this blocks a chapter on its own. Offer `/nonfiction-studio:nfs-read-through` when the author wants a judgment on whether the payoffs are good enough, and say that anchors are removed before publication, as claim markers are.

---

## Failure behavior

**No book, a bad state-folder pointer, or the `structure` element not adopted.** The state-folder section stops before any write. In an adopted book without the `structure` element, it names `/nonfiction-studio:nfs-adopt structure`.

**No ledger yet.** Not an error. The skill treats it as no entries yet, and Step 5 creates the file.

**No promise in the thesis or the outline.** The skill writes nothing and names `/nonfiction-studio:nfs-outline`.

**The author stops, or cannot be asked.** Nothing is written. A confirmed entry from Step 5 stays recorded, and an insertion that was not confirmed is never made.

**A write or an edit is refused, or the text to replace is not found.** Say so, show the text that would have been written, and do not retry with a different target.
