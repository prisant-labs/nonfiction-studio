---
name: nfs-read-through
user-invocable: true
argument-hint: ""
description: "Runs a whole-manuscript developmental read: builds the reading order from structure/chapter-list.md (or from the chapters folder, confirmed by the author), counts words to choose one read or a sectional read, shows the plan, then dispatches the developmental-editor agent, which reads every drafted chapter in order and writes a report of what the reader knows, believes, expects and is owed after each chapter, where energy rises and sags, the first predictability point, and Critical, Important and Minor findings tied to file and line. Writes no chapter or outline; each run keeps its own report under the state folder. Use when the author asks for a developmental edit, a whole-book read, or 'does the book hold together', rather than a single chapter's gate verdict from nfs-check-chapter."
when_to_use: "Use when several chapters are drafted and the author wants to know how the book reads as a whole: structure, pacing, promises, repetition and predictability. Do not invoke for one chapter's pass-or-block verdict (use nfs-check-chapter), for claim verification (use nfs-fact-check), for sentence-level polish (use nfs-draft, which runs line-editor), or when no chapter file exists yet."
chain:
  - developmental-editor
metadata:
  version: "0.1.1"
  updated: 2026-12-08
---

This skill is the whole-book reading front door. It builds the order in which a reader meets the chapters, counts the words to choose between one read and a sectional read, shows the author the plan, and then dispatches the `developmental-editor` agent, which reads every drafted chapter in order and writes a report. The `developmental-editor` agent writes the run's report files. The skill writes one only when Claude Code refuses the agent's write and the agent returns the file's content instead (Step 6). Nothing in this flow writes a chapter or `structure/outline.md` (ADR-0028, whole-manuscript read-through; ADR-0027, Wave 2 roster refresh, Decision 4).

**Cost note.** The agent runs on `opus` and reads every chapter, and a sectional read adds a merge pass, so this is the most expensive run the plugin offers. The skill always shows the plan first and waits for a yes before it dispatches anything.

Skill inputs read:
- `structure/chapter-list.md`, `structure/thesis.md` and `structure/outline.md` (only when `structure` is adopted)
- `context/audience.md` (only when `brief` is adopted)
- the chapter files under `<chapters-dir>/`
- `<state-dir>/read-throughs/` (listing only, to find the previous run and avoid a collision)

Skill chain edge: `nfs-read-through -> developmental-editor` per `agents/_chain-permitted.yaml`.

---

Elements this skill needs: chapters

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

## Step 1 - Build the reading order

If `structure` is adopted, use the Bash tool to check whether the chapter-list registry is present:
```
test -f structure/chapter-list.md && echo HAS_REGISTRY || echo NO_REGISTRY
```

If `structure` is not adopted, treat the result as `NO_REGISTRY` without probing.

If `HAS_REGISTRY`: use the Read tool on `structure/chapter-list.md`. Take the data rows in order. Each row has a numeric first cell, then the slug cell, then the title cell. The slug is the chapter's file name without `.md`. If the file has no such data row, treat the result as `NO_REGISTRY`.

List the chapter files with Node, in plain code-unit order:
```
node -e "var fs=require('fs');console.log(fs.readdirSync(process.argv[1]).filter(function(f){return f.slice(-3)==='.md';}).sort().join('\n'))" "<chapters-dir>"
```

`Array.prototype.sort` with no comparator compares by code unit. Never use `localeCompare`, because its order depends on the platform.

Build the order this way:
- Registry rows whose file exists come first, in row order.
- A registry row whose file is missing is a gap. Keep it in the order, marked as a gap, and keep its outline entry's heading when `structure/outline.md` has one, so the agent can say what the reader is owed by a chapter not yet written.
- Files the registry does not list follow the registered chapters, in code-unit order of file name, marked as unregistered.

If `NO_REGISTRY`: the listed order is the reading order, and it is a guess, because file names are not reading order in many books. Say so when you present the plan and invite a corrected order. Suggest `/nonfiction-studio:nfs-adopt structure` for a book that has not adopted that element, because its chapter list records an order once.

If there is no chapter file at all, stop and write nothing. Name `/nonfiction-studio:nfs-draft`, or the author's own editor in an adopted book.

---

## Step 2 - Count words and plan the read

Count the words of the ordered chapter files with Node, passing the existing paths as arguments:
```
node -e "var fs=require('fs'),t=0;process.argv.slice(1).forEach(function(p){var n=fs.readFileSync(p,'utf8').split(/\s+/).filter(Boolean).length;t+=n;console.log(n+' '+p);});console.log(t+' total')" "<chapters-dir>/<first>.md" "<chapters-dir>/<second>.md"
```

The single-read ceiling is 50,000 words of chapter text. This is a conservative design default, not a statement about any model's context size (ADR-0028, Decision 6).

- At or under the ceiling: plan one read.
- Above the ceiling: split the ordered chapters into consecutive sections. Fill each section greedily until the next chapter would pass the ceiling. A chapter above the ceiling by itself forms its own section, which the agent reads in parts.

---

## Step 3 - Show the plan and wait for a yes

Present the plan:
- the order, with each gap and each unregistered file marked;
- the word total, the ceiling, and the mode (one read or sections);
- for a sectional read, the chapters in each section, and the warning that a problem spanning two sections is caught only when the carried state recorded it;
- the cost note above.

Accept one of these answers:
- **yes** - continue to Step 4.
- **a corrected order** - rebuild Steps 1 and 2 with it. The corrected order applies to this run only.
- **"one read" or "sections"** - override the mode for this run, show the revised plan, and wait for a yes again.

Do not dispatch without a yes. If the author declines, write nothing.

---

## Step 4 - Create the run id

Print the run id with Node. It is the compact UTC time, `YYYYMMDDTHHMMSSZ`:
```
node -e "process.stdout.write(new Date().toISOString().replace(/[-:]/g,'').replace(/[.][0-9]+/,''))"
```

Check that the run folder is free:
```
test -e "<state-dir>/read-throughs/<run-id>" && echo TAKEN || echo FREE
```

On `TAKEN`, try `<run-id>-2`, then `<run-id>-3`. Never reuse or overwrite a run folder.

Find the previous run. List the folders in `<state-dir>/read-throughs/` with Node, in code-unit order:
```
node -e "var fs=require('fs');console.log(fs.readdirSync(process.argv[1],{withFileTypes:true}).filter(function(e){return e.isDirectory();}).map(function(e){return e.name;}).sort().join('\n'))" "<state-dir>/read-throughs"
```

Walk the names from last to first, and take the first one, other than this run, whose `read-through.md` exists (check each with `test -f`). Hold that path for Step 7. When the folder does not exist yet, or no folder holds a `read-through.md`, there is no previous run.

---

## Step 5 - Dispatch developmental-editor

Spawn the `developmental-editor` agent through the `nfs-read-through -> developmental-editor` chain edge. Pass no model override. The agent declares `opus`, and a different request draws a routing warning from the routing hook.

The dispatch brief carries:
- the mode: `single`, `section <k> of <K>`, or `merge`;
- the word total, the 50,000-word ceiling, and whether the mode follows the ceiling or the author's "one read" or "sections" override;
- the resolved `<state-dir>` and `<chapters-dir>` names;
- the book's title, from `book_title` in `<state-dir>/meta.json` when that file records one, or the words "no title recorded";
- the run folder, `<state-dir>/read-throughs/<run-id>/`;
- the exact file to write: `read-through.md` for a single or merge pass, `section-NN.md` (two digits) for a section pass;
- the ordered chapter list with titles, each gap with its outline entry's heading, and each unregistered file;
- the status of each of the four bible files `structure/thesis.md`, `structure/outline.md`, `structure/chapter-list.md` and `context/audience.md`: listed (the agent may read it, which holds only for a file of an adopted element that exists), absent (its element is adopted but the file does not exist), or not adopted (its element is `structure` or `brief` and is not adopted);
- for a later section, the previous section file; for the merge, every section file;
- the sentence "Write no other file."

Single read: one dispatch, which writes `read-throughs/<run-id>/read-through.md` under the state folder. Sectional read: one dispatch per section, strictly in order, each started only after the previous section file exists. Then one merge dispatch, which writes `read-through.md`.

Run every dispatch in the foreground, single, section and merge alike: set `run_in_background` to `false` on every dispatch. A dispatch that leaves it unset can start in the background, and then Step 6 looks for the file before the agent has written it, and a later section starts before the section it reads exists.

---

## Step 6 - Confirm the files

Use the Read tool with a limit of 5 lines on each expected file, and confirm that it opens with `# Read-through`. If a file is missing and the agent's reply says its write was refused and carries the file's content, save that text unchanged at the expected path with the Write tool, and tell the author that the agent's write was refused and the skill saved the returned text. Save a section file before the next section's dispatch, because that dispatch reads it. If a file is missing and the reply carries no content, name the last file that exists and offer to rerun the whole read with a new run id. The earlier section files stay as they are. Never edit, shorten or summarize a report: save it exactly as the agent returned it.

---

## Step 7 - Compliance and the summary

### Compliance append (verify-then-append)

This flow's writes may already be logged automatically by a hook on this surface; this skill never assumes which surfaces do or do not fire that hook, and it never assumes the flow is running on any particular surface. Before this flow's first write, read `<state-dir>/ai-use-log.jsonl` and count how many records currently target each file this flow is about to write (the file's path appearing in that record's `targets` array). Hold that starting count per file. After this flow's writes complete, re-read `<state-dir>/ai-use-log.jsonl` and count the records targeting each of those files again. For each file: if the count increased between the two reads, a hook already appended a record for this write on this surface, and this skill appends nothing further for that file. If the count did not increase, append the flow's record or records for that file to `<state-dir>/ai-use-log.jsonl`, per the record template below, using the six-field shape in `docs/formats/ai-use-log.md` (S-08 section 5): `ts`, `agent`, `surface`, `scope`, `targets`, `summary` - with `surface` set honestly to the surface this flow is actually running on. A record already sitting in the log before this flow started, from an earlier session, does not by itself suppress the append; only a count increase observed between this flow's own two reads does. This skill never appends twice for the same write.

**Record template for this flow.** This flow writes no bible content, so the rule above covers no file in this flow and the skill appends no record. The only files written are the `developmental-editor` agent's report files under `<state-dir>/read-throughs/<run-id>/`, which are working records like the fact-check reports, not bible content (the rule applies to bible content, per `docs/formats/ai-use-log.md`). The rule's two counts therefore cover no file. On Claude Code the PostToolBatch hook still logs each dispatch, with empty targets.

Present the summary:
- the report path, `<state-dir>/read-throughs/<run-id>/read-through.md`;
- the count per tier, and one line per Critical finding;
- the first predictability point;
- the mode, with the sectional warning when it applies;
- the previous run's `read-through.md` path when one exists, so the author can compare the two reads.

Suggest next steps: `/nonfiction-studio:nfs-check-chapter` for a chapter the report flags, and `/nonfiction-studio:nfs-fact-check` for factual doubts the report lists under "Outside this read".

---

## Failure behavior

**No chapter files.** Step 1 stops, writes nothing, and names the way to draft one.

**Bad pointer or an unadopted `chapters` element.** The "Locate the state folder" section stops before any write and names the fix.

**The author declines the plan.** Nothing is written.

**A dispatch that writes no file.** When the agent's write was refused and its reply carries the file, Step 6 saves it. Otherwise Step 6 names the last file that exists and offers a rerun with a new run id.

**A section pass that fails partway.** The earlier section files stay. Rerun the whole read with a new run id, because a run folder is never reused.
