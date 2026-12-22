---
name: nfs-publish-readiness
user-invocable: true
argument-hint: ""
description: "Runs the pre-publication checklist with the author, without an agent: reads the read-only `bin/ns-doctor --publish-readiness` summary of four sections (the disclosure stance, the permissions inventory, the sensitivity review and the human final pass), shows what keeps each section open, offers the author a typed attestation entry for each section they can attest and writes each one to `context/decisions.md` only on a yes to that entry, then writes `production/publish-checklist.md` on the author's yes. An attestation records the author's review; it never clears an open permissions entry, and no entry it writes can make a chapter final. Never gives legal advice and submits nothing. Use when the author is preparing to publish and asks whether the book is ready, for the pre-publication checklist, or to sign off the disclosure, permissions or sensitivity review."
when_to_use: "Use when the author types /nfs-publish-readiness, asks whether the book is ready to publish, asks for the pre-publication or compliance checklist, or wants to record that they reviewed the disclosure, the permissions log or the book's sensitivity. Do not invoke to draft the AI-use disclosure itself (use nfs-disclosure-report), to check the bible's integrity (use nfs-doctor), or to make a chapter final (that is a final-pass entry and the author's own edit of the progress file)."
metadata:
  version: "0.1.0"
  updated: 2026-12-22
---

This skill runs the book's pre-publication checklist with the author. It reads every fact through `bin/ns-doctor --publish-readiness`, which reports four sections, each `clear` or `open`: the disclosure stance, the permissions inventory, the sensitivity review and the human final pass. [ADR-0036 (publish readiness and risk-by)](../../docs/adr/ADR-0036-publish-readiness-and-risk-by.md) records the design.

**The engine decides the states; the author decides the attestations.** The skill never computes a state, compares a date or judges anything itself; it only reports what the summary says, including how many items a list holds. It presents the summary, offers the attestations the author can make, and writes only what the author says yes to.

**An attestation records a review, not a clearance.** A section clears only when the author has attested it and the facts it needs hold:

| Section | Clears when |
|---|---|
| Disclosure stance | `production/disclosure-report.md` exists with a `Prepared` date, and the author's newest `disclosure-stance` entry is dated that day or later |
| Permissions inventory | `research/permissions.md` exists, the author has a `permissions-reviewed` entry, and every entry in the log is `granted` or `not-required` and well formed |
| Sensitivity review | The author has a `sensitivity-reviewed` entry. No sensitivity reader agent exists, and the checklist says so |
| Human final pass | Every chapter is `final`. This skill writes nothing for it |

An attestation counts only when its `actor` is `author` and its `kind` is exactly the section's kind. An entry an agent wrote attests nothing.

**What this skill writes.** At most two kinds of write, each only after the author's explicit yes:

- one entry per attested section, appended to `context/decisions.md`, with `kind` set to `disclosure-stance`, `permissions-reviewed` or `sensitivity-reviewed`. These three kinds are book-level: their `links` name the file they attest or nothing, never a chapter, so none of them can make a chapter `final` ([ADR-0032 (provenance and attestations)](../../docs/adr/ADR-0032-provenance-and-attestations.md), Decision 4);
- `production/publish-checklist.md`, the dated checklist.

It writes no `final-pass` entry, no chapter status, no permissions entry and no AI-use log record. It submits nothing to any platform.

**No agents invoked.** No chain edges exist for this skill.

Skill inputs read:
- the JSON output of `bin/ns-doctor --publish-readiness --project=. --json`, which reads `context/decisions.md`, `production/disclosure-report.md`, `research/permissions.md`, `research/evidence-log.md` and the progress file, and writes nothing;
- `production/publish-checklist.md`, only to say whether an earlier checklist exists and when it was prepared;
- `context/decisions.md`, only to append an entry the author said yes to.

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
node "<plugin-root>/bin/ns-doctor" --publish-readiness --project=. --json
```

- **Exit 0:** parse stdout as the summary JSON and continue to Step 3. Exit 0 does not mean the book is ready: read `ready` and each section's `state`.
- **Exit 2:** the doctor found no book, or a bad state-folder pointer. State the doctor's message, write nothing, and name `/nonfiction-studio:nfs-doctor` as the next step. Halt.

If `checklist.present` is `true`, read `production/publish-checklist.md` with the Read tool and take the date from its line that starts with `Prepared`. Carry it to Step 3.

---

## Step 3 - Present the four sections

Start with one line: whether the book is ready (`ready`), and the open sections by name. Then the standing statement, verbatim:

> This checklist identifies potential concerns for your review. It is not legal advice. For material issues, consult a publishing attorney, a literary agent familiar with AI clauses, or the Authors Guild member services.

Then one block per section, in this order. For each, give its state, then every reason in `reasons` in the words of this table, then its facts. Where a fact is `null`, write the wording the list below gives for it, or "none given" where it gives none, and never fill it from anywhere else.

| Reason | Say |
|---|---|
| `no-report` | There is no disclosure report. Run `/nonfiction-studio:nfs-disclosure-report` first |
| `report-undated` | The disclosure report has no `Prepared` date, so a sign-off cannot be checked against it. Run `/nonfiction-studio:nfs-disclosure-report` again |
| `no-attestation` | You have not signed off this section |
| `attestation-stale` | Your sign-off is dated before the report was prepared, so it covers an earlier report |
| `brief-not-adopted` | This book has not adopted the plugin's brief, so `context/decisions.md` is your own file and no sign-off is read from it. Run `/nonfiction-studio:nfs-adopt brief` to adopt it |
| `claims-not-adopted` | This book has not adopted the plugin's claims files, so `research/permissions.md` is not read |
| `no-log` | No permissions log is kept. A book that quotes nothing needing permission can keep a log with no entries, and sign it off |
| `open-entries` | Some permissions entries are not yet `granted` or `not-required` |
| `malformed-entries` | Some permissions entries are malformed; `/nonfiction-studio:nfs-doctor` names the fix |
| `no-progress` | The progress file cannot be read; run `/nonfiction-studio:nfs-doctor` |
| `no-chapters` | The progress file lists no chapters |
| `chapters-not-final` | Some chapters are not yet `final` |

1. **Disclosure stance.** The report's path, and its `prepared` date or "no Prepared date". The newest sign-off's date and label from `attestation`, or "none".
2. **Permissions inventory.** Whether the log was read (`log.read`). Only when it was read, whether it exists (`log.present`); when it was not read, say nothing about whether it exists. Then the newest sign-off, or "none". Then list every entry in `entries`, one line each, as `<id> (<handle>): <status>, <item>, added by <added_by>`, and mark each entry whose `open` is `true` with "open". Do not drop the cleared entries: only the author sets `granted` or `not-required`, and this review is where the author checks that every cleared entry is one they cleared themselves. When a cleared entry's `added_by` is not `author`, add after its line: "You may have cleared this entry yourself after it was logged; if you did not, change it back to `needed`." Then:
   - every entry in `not_required` as its own bullet, `<id>: ` followed by its `reason` exactly as written, never shortened or reworded, and after the list the sentence: "These reasons are yours. Whether a use needs permission is a legal question, and the plugin does not answer it.";
   - every entry in `malformed`, with its `message`;
   - every entry in `may_need_entry`, as `<id> (<handle>): <claim>`, under the heading "May need a permissions entry". Say that these are quotations no permissions entry links, that many quotations need no permission, and that the list never keeps the section open.
3. **Sensitivity review.** The newest sign-off, or "none". Then, always: "No sensitivity reader has run: the plugin has no sensitivity reader agent, so this section rests on your own review."
4. **Human final pass.** Every entry in `chapters`, as `<slug>: <status>`. For a chapter that is not `final`, add "eligible" when `eligible` is `true`, else "not yet eligible". Then the promotion step, in one sentence: a chapter becomes `final` when you write a `final-pass` entry in `context/decisions.md` that names it, and then change its status to `final` in the progress file yourself, in a separate step from any edit to the chapter. This skill writes neither.

If an earlier checklist exists, say when it was prepared.

---

## Step 4 - Offer the sign-offs, one at a time

Offer a sign-off only for a section that can take one:

- **Disclosure stance:** when `adoption.brief` is `true`, `report.present` is `true`, `report.prepared` is a date, and `attestation` is `null` or `stale` is `true`.
- **Permissions inventory:** when `adoption.brief` and `adoption.claims` are `true`, `log.present` is `true`, and `attestation` is `null`. Offer it even when entries are open: it records that the author reviewed the list, and the section stays open until every entry is cleared.
- **Sensitivity review:** when `adoption.brief` is `true` and `attestation` is `null`.

When a section already has a current sign-off, do not offer another; say its date. If the author asks for a fresh one, offer it like the others. When `adoption.brief` is `false`, offer none, and say why in one sentence.

For each sign-off on offer, in the order above, show its exact entry in a code block and ask one question, alone in its message: "Write this entry to `context/decisions.md`? Answer yes or no." Wait for the answer before offering the next.

Only a `yes` given to that question, after that entry was shown, writes that entry. Anything else writes nothing: `no`, silence, a question, an answer about something else, a `yes` or `ok` given before the entry was shown, and a blanket answer such as "yes to all" or "sign everything". A blanket answer never writes an attestation; when the author gives one, say so and ask about the next entry on its own. If the author wants different wording for the rationale, show the entry again with their words and ask again. If their wording names a chapter, a chapter path or a slug, leave that part out, say why, and show the entry again.

Use today's date, `YYYY-MM-DD`, in each heading. Fill each bracket from the summary, and invent nothing.

**Disclosure stance:**

```
### [today] - disclosure stance confirmed
- actor: author
- decision: The author confirms the AI-use disclosure in production/disclosure-report.md, prepared [report.prepared].
- rationale: The author read the report and it states the book's AI use as the author understands it.
- links: production/disclosure-report.md
- kind: disclosure-stance
```

**Permissions inventory:**

```
### [today] - permissions log reviewed
- actor: author
- decision: The author reviewed every entry in research/permissions.md, and [the number of entries in open_entries] of [the number of entries in entries] are still open.
- rationale: The author read each entry's status, item and reason before publication.
- links: research/permissions.md
- kind: permissions-reviewed
```

**Sensitivity review:**

```
### [today] - sensitivity review done
- actor: author
- decision: The author reviewed the book for sensitivity concerns, and no sensitivity reader agent has run.
- rationale: The author read the manuscript with sensitivity in mind before publication.
- links:
- kind: sensitivity-reviewed
```

Never add a chapter name, a chapter path or a slug to any of these entries.

---

## Step 5 - Write each confirmed entry

For each entry the author said yes to, in the order confirmed:

1. Read `context/decisions.md` with the Read tool. If the Read output is cut short or paged, do not write: paste the entry into the conversation so the author can append it, and go on to the next entry.
2. Use the Write tool to write the file's exact current content, then one blank line, then the entry, ending with a newline. Change no existing line: the log is append-only. If the file does not exist, write `# Decision Log`, a blank line, then the entry.
3. Read the file again and confirm that every earlier line is still there, unchanged and in order, and that the entry is its last entry, unchanged. If either is not so, say so, and stop writing.

When no entry was confirmed, write nothing in this step.

---

## Step 6 - Read the summary again

When Step 5 wrote anything, run the Step 2 command again and use the new summary from here on, so the checklist shows the states the engine computed after the sign-offs. If that run fails, say so, and write no checklist.

---

## Step 7 - Offer the checklist

Ask, alone in its message: "Write the checklist to `production/publish-checklist.md`? Answer yes or no." If an earlier checklist exists, add: "This replaces the existing checklist, prepared `<date>`."

Only a `yes` to that question writes it. On a yes, use the Write tool to write `production/publish-checklist.md`, creating `production/` when the book has none, from the summary, with this structure, inventing nothing:

```
# Publish-readiness checklist

Prepared [today's date, YYYY-MM-DD] with /nonfiction-studio:nfs-publish-readiness, from the read-only `ns-doctor --publish-readiness` summary. Ready to publish by this checklist: [yes or no]. The plugin submits nothing to any platform.

> This checklist identifies potential concerns for your review. It is not legal advice. For material issues, consult a publishing attorney, a literary agent familiar with AI clauses, or the Authors Guild member services.

| Section | State | Author's sign-off |
|---|---|---|
| Disclosure stance | [clear or open] | [attestation date, or "none"] |
| Permissions inventory | [clear or open] | [attestation date, or "none"] |
| Sensitivity review | [clear or open] | [attestation date, or "none"] |
| Human final pass | [clear or open] | not written by this skill |

## Disclosure stance

[State, then each reason as a bullet in the words of the Step 3 table. The report's Prepared date, and the sign-off's date and label.]

## Permissions inventory

[State, then each reason as a bullet. Then one bullet per entry in `entries`: `<id> (<handle>): <status>, <item>, added by <added_by>`, with "(open)" for an open entry.]

### Not required, in the author's words

[One bullet per entry in `not_required`: `<id>: ` and its reason verbatim. Then: "These reasons are the author's. Whether a use needs permission is a legal question, and the plugin does not answer it." Write "None." when there are none.]

### May need a permissions entry

[One bullet per entry in `may_need_entry`: `<id> (<handle>): <claim>`. Then: "These quotations have no permissions entry. Many need none; this list never keeps the section open." Write "None." when there are none.]

## Sensitivity review

No sensitivity reader has run: the plugin has no sensitivity reader agent, so this section rests on the author's own review. [State, each reason as a bullet, and the sign-off's date and label.]

## Human final pass

[State, each reason as a bullet, then one bullet per chapter: `<slug>: <status>`, adding "eligible" or "not yet eligible" for a chapter that is not final.] A chapter becomes final when the author writes a final-pass entry in context/decisions.md that names it, then changes its status in the progress file, in a separate step from any edit to the chapter. This checklist writes neither.
```

After the write, tell the author the path and whether the book is ready by this checklist. Do not offer to submit anything.

---

## Failure behavior

**No book, or a bad state-folder pointer.** Step 2 stops on the doctor's exit 2, writes nothing, and names `/nonfiction-studio:nfs-doctor`.

**The author answers no, stops, or cannot be asked.** In a non-interactive run, or when the author stops, nothing is written: no entry and no checklist. Say what was not written.

**A write is refused, or the read-back fails.** Say so, write nothing further, and paste the entry or the checklist into the conversation so the author can save it.
