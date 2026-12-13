---
name: nfs-disclosure-report
user-invocable: true
argument-hint: ""
description: "Drafts the AI-use disclosure that Amazon KDP and similar platforms ask for, from the book's AI-use log: runs the read-only `bin/ns-doctor --ai-use` summary, proposes a category per chapter (ai-generated, ai-assisted or no AI content) from the logged records, asks the author to confirm or correct every category and to answer for images, translations and AI-created text the log does not cover, and only then writes `production/disclosure-report.md`. Never states a category the author has not confirmed, never submits anything, and invokes no agent. Use when the author is preparing to publish and asks for the AI disclosure, the KDP AI question, or what the log says about AI use."
when_to_use: "Use when the author types /nfs-disclosure-report, asks to prepare the AI-use disclosure for KDP or another platform, or asks which chapters the AI-use log shows as AI-generated. Do not invoke to check log integrity alone (use nfs-doctor), to run the pre-publication checklist (publish-readiness is not shipped yet), or to attest a chapter final (that is an entry the author writes in context/decisions.md)."
metadata:
  version: "0.2.1"
  updated: 2026-12-12
---

This skill drafts the book's AI-use disclosure. It reads the AI-use log only through `bin/ns-doctor --ai-use`, which groups the log's records by file and proposes a category for each chapter. The author confirms or corrects every category, and the skill writes `production/disclosure-report.md` from those answers. [ADR-0030 (disclosure report)](../../docs/adr/ADR-0030-disclosure-report.md) records the design.

**The log proposes; the author decides.** The log's `scope` field is assigned by tool, not by where the words came from: the hook logs a chapter `Write` as `generated` and an `Edit` as `assisted`. Two exceptions: an `Edit` that only places a promise anchor is `mechanical`, and a write that a hook denied or that failed is not logged at all. So a proposal is a starting point, never a finding. The report never states a category the author has not confirmed in this run, under ADR-0027 (Wave 2 roster refresh), Decision 6. A rerun asks again from the start; it does not carry answers over from an earlier report.

**The proposal rule.** `bin/ns-doctor --ai-use` proposes, per file:

| Records naming the file | Proposed category |
|---|---|
| Any `generated` record | `ai-generated` |
| `assisted` records and no `generated` one | `ai-assisted` |
| `mechanical` records only | `no-ai-content` (the CLI prints `mechanical-only`) |
| No record at all | none: the author must choose (the CLI prints `no-record`) |

Any `generated` record proposes `ai-generated` because Amazon KDP counts text an AI tool created as AI-generated even after substantial human edits. A file with no record is never presented as free of AI use: the log only sees what the plugin's hooks and skills recorded.

**The measured column.** When the book has a provenance record, the skill also shows, beside each chapter's proposal, the share of its words that the record measures in each class: written by the AI, written by the AI and edited by the author, written by the author, written by the author and edited by the AI, or unknown ([ADR-0032 (provenance and attestations)](../../docs/adr/ADR-0032-provenance-and-attestations.md)). The record is a measured proxy, not ground truth. A measured share informs the author's answer: it never changes a proposal and never confirms a category. Only the author's answer does.

**What this skill writes.** One file, `production/disclosure-report.md`, and only after the author's confirming answer. The skill writes nothing else: no AI-use log record, no entry in `context/decisions.md`, and no chapter status. It does not submit anything to any platform.

**No agents invoked.** No chain edges exist for this skill.

Skill inputs read:
- the JSON output of `bin/ns-doctor --ai-use --project=. --json`, which reads the state folder's `ai-use-log.jsonl` and the chapter file listing;
- the JSON output of `bin/ns-doctor --provenance --project=. --json`, which reads the state folder's provenance records and the chapters, and writes nothing;
- `production/disclosure-report.md`, only to say whether an earlier report exists and when it was prepared.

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
checked within it (`<config-dir>/plugins/installed_plugins.json`). Do not invoke ns-doctor. Ask
the author how to proceed (verify plugin installation or provide the path manually).

Carry the resolved path forward as `<plugin-root>` for Step 2.


---

## Step 2 - Read the summary

Use the Bash tool to run:

```
node "<plugin-root>/bin/ns-doctor" --ai-use --project=. --json
```

- **Exit 0:** parse stdout as the summary JSON and continue to Step 3.
- **Exit 2:** the doctor found no book, or a bad state-folder pointer. State the doctor's message, write nothing, and name `/nonfiction-studio:nfs-doctor` as the next step. Halt.

Then run the provenance summary, with the Bash tool:

```
node "<plugin-root>/bin/ns-doctor" --provenance --project=. --json
```

On exit 0, parse stdout as the provenance summary and carry it to Step 3. On any other exit, or output that does not parse, carry no provenance summary: the report goes ahead without the measured column, and Step 3 says the measurement was unavailable. The provenance summary never stops this skill.

Then check whether `production/disclosure-report.md` exists, with the Glob tool. If it does, read the date from its line that starts with `Prepared`. Carry both facts to Step 3.

---

## Step 3 - Present the proposals and ask once

Present, in this order:

1. **The log.** State `log.path` and `log.records`. If `log.present` is `false`, or `log.records` is 0, say plainly that the log is missing or empty, so every chapter below has no record and the author must answer for each one. Then state `coverage.message` verbatim.
2. **The table.** Number every row from 1. First one row per entry in `chapters`, in array order. Then one row per entry in `other_targets` whose `in_chapters_folder` is `true` and whose `on_disk` is `false`: a chapter path that no longer exists, most likely a chapter renamed or deleted after AI work was logged on it, whose text may now be in the book under another name. Then one row per entry in `other_targets` whose `path` starts with `production/` and whose `on_disk` is `true`: front and back matter are published too. Columns:
   - `#`;
   - `File` - the entry's `path`;
   - `Records` - `generated / assisted / mechanical` counts from `scopes`;
   - `Agents` - the entry's `agents`, joined with commas, or `-`;
   - `Proposed` - `ai-generated`, `ai-assisted` or `no-ai-content`, by the table above; for `no-record`, write `? (no record)`;
   - `Measured` - only when the provenance summary's `folder.present` is `true`. For a row whose `path` equals the `path` of an entry in the summary's `chapters`, list that entry's nonzero `fractions` as whole percentages (`<1%` for a share that rounds to 0), in this order and with these labels: `ai`, `ai, author-edited` (`ai-edited-by-author`), `author`, `author, ai-edited` (`author-edited-by-ai`), `unknown`. For example, `ai 39%, ai, author-edited 10%, author 51%`. A chapter with no words reads `empty`. Any other row reads `-`;
   - `Note` - `modified after its newest record` when `modified_after_last_record` is `true`; `no longer on disk` for a chapter path that no longer exists; `measured AI text` when the row is proposed `no-ai-content` or has no proposal and its `ai` plus `ai-edited-by-author` fractions are above zero; otherwise empty. Join two notes with a semicolon.

   A row for a chapter path that no longer exists is answered like any other row, and its confirmed category counts toward the draft answers in Step 5, because its text may still be in the book. Ask the author, in the same answer, which current chapter it became, if any, such as `5 became 2`. That mapping is recorded in the report and changes no other row.
3. **What else the log names.** List, without asking about them, every other entry in `other_targets`. Each is a working file, such as research notes, which a reader never sees. Name each with its proposal on one line.
4. **Log problems.** One line each when present: the `log.malformed_lines` numbers; `log.unusable_records` records without a parseable time or target list; `log.untargeted_records` records that name no file. Point to `/nonfiction-studio:nfs-doctor` for the malformed lines.
5. **About "modified after".** When any row carries that note, add one sentence: a fresh clone or checkout stamps every file with the checkout time, so the note can appear on a book whose log is complete, but it can also mean an edit made where no hook was running.
6. **The measured column.** When the column is shown, state the summary's `proxy_notice` verbatim, then one sentence: the measurement starts on the day the book first ran this version of the plugin, so text that existed before then reads `unknown`. Then say that the column is there to help the author answer, and that it never changes a proposal. When `folder.present` is `false`, say in one sentence that the book has no provenance record yet, so the table has no measured column. When the summary was unavailable, say so in one sentence.
7. **What the log never records.** Say in one sentence that the plugin's hook logs only writes to chapter files. Text that Claude or any other AI tool wrote anywhere else in the book, such as a preface in the front matter, leaves no record and gets no row, which is why the third question below asks about it.

Then ask, in one message, for one answer line:

> Answer in one line. For the categories: `ok` accepts every proposal, or name rows to change, such as `2 assisted, 4 none`. Use `generated`, `assisted` or `none` (no AI content). Rows marked `?` need an answer of their own; `ok` does not cover them. Also answer three questions the log cannot see, each `yes` or `no`: did an AI tool create any image in the book, including the cover (`images`); did an AI tool translate any of the text (`translations`); and did any AI tool, this plugin included, create text in the book that the table does not cover, such as front or back matter, or text pasted in from another tool (`other-text`). Example: `ok, 3 none, images no, translations no, other-text no`.

If an earlier report exists, add: "Your answer also replaces the existing report, prepared `<date>`."

---

## Step 4 - Read the answer

Only an explicit answer confirms anything. Silence, a question, or an answer about something else confirms nothing.

- `ok` confirms the proposal of every row that has one. It never confirms a `?` row, and it never answers `images`, `translations` or `other-text`.
- A row number with `generated`, `assisted` or `none` sets that row, whether or not it had a proposal.
- `images`, `translations` and `other-text` each need `yes` or `no`. When one is `yes`, ask one short follow-up for what it covers, such as "the cover", and record the author's words.

When anything is still unanswered, ask again for those items only, naming them. Repeat until every row and all three questions have an answer, or the author says to stop. If the author stops, or the session cannot ask the author at all (a non-interactive run), write nothing and say that no report was written.

---

## Step 5 - Write the report

Use the Write tool to write `production/disclosure-report.md`, creating `production/` when the book has none. Replace an earlier report only when Step 3 said so and the author answered. Use this structure, filling every bracket from the summary JSON and the author's answers, and inventing nothing:

```
# AI-use disclosure report

Prepared [today's date, YYYY-MM-DD] with /nonfiction-studio:nfs-disclosure-report. The author confirmed every category below in that run. This is a draft for the author to review; the plugin submits nothing to any platform.

> This report identifies potential concerns for your review. It is not legal advice. For material issues, consult a publishing attorney, a literary agent familiar with AI clauses, or the Authors Guild member services.

## Draft answers for the publishing platform

- AI-generated text: [Yes, if any row is confirmed `generated` or other-text is yes; otherwise No]. [When Yes: the files confirmed generated, and the author's words on other text.]
- AI-generated images: [the author's answer, with their words when yes]
- AI-generated translations: [the author's answer, with their words when yes]

Platforms ask about AI-generated content and do not ask about AI-assisted content. Check the platform's current wording before you answer: Amazon KDP's content guidelines (https://kdp.amazon.com/en_US/help/topic/G200672390) define both terms, and the definitions were last checked for this plugin on 2026-12-09.

## Files and confirmed categories

| File | Log records (generated / assisted / mechanical) | Agents | First and last record | Proposed by the log | Measured provenance (proxy) | Confirmed by the author |
|---|---|---|---|---|---|---|
[one row per table row from Step 3; first and last record are first_ts and last_ts, or "-"; a chapter path no longer on disk carries "(no longer on disk; became <chapter>)" or "(no longer on disk)" after its path; the measured cell is the row's `Measured` value from Step 3. When the provenance summary's `folder.present` was not `true`, or the summary was unavailable, drop the measured column from both lines above and from every row]

## What the log could not see

- [log.path] [coverage.message].
- [Each file modified after its newest record, with the checkout sentence from Step 3.]
- [Each chapter path no longer on disk, with the author's note on what it became.]
- [Malformed, unusable or untargeted records, when any.]
- The plugin's hook logs only writes to chapter files. Text written anywhere else in the book, text written in another tool, an edit made where no hook ran, an image, and a translation are not in the log, which is why this report asks the author about them.
- The log's category comes from the tool used (a file write is logged as generated, an edit as assisted), not from where the words came from. The confirmed column is the author's account.
- [Only when the measured column is shown:] Measured provenance: [proxy_notice] The measurement starts on the day the book first ran a plugin version that keeps the record, so text from before then reads unknown. It informed the author's answers and decided none of them.

## Working files the log names

[One line per working file from Step 3, item 3, with its proposal, or "None."]
```

After the write, tell the author the path and the draft answer for AI-generated text. Then suggest reading the whole file before using it on any platform. Do not offer to submit it anywhere.

---

## Failure behavior

**No book, or a bad state-folder pointer.** Step 2 stops on the doctor's exit 2, writes nothing, and names `/nonfiction-studio:nfs-doctor`.

**A missing or empty log.** The skill continues: every chapter is a `?` row, the author answers each one, and the report's "What the log could not see" section says the log was missing or empty.

**Malformed log lines.** The skill continues with the records that parse, names the bad lines in the report, and points to `/nonfiction-studio:nfs-doctor`.

**The author stops, or cannot be asked.** Nothing is written.

**The write is refused.** Say so, and paste the report text into the conversation so the author can save it.
