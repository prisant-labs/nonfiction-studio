---
name: nfs-interview
user-invocable: true
argument-hint: ""
description: "Conducts the adaptive intake interview to produce a confirmed context/brief.md. The first-session success criterion is a confirmed brief, not a drafted chapter. The interview typically takes 45-90 minutes per D-16 (honest, resumable interview). Use when the author says 'interview me about my book,' wants to 'start my author interview,' or says 'continue my interview' after an earlier session."
when_to_use: "Use when the author says 'set up my book' or 'continue my interview', or follows nfs-new-book's closing prompt. Do not invoke for authors who already have a confirmed context/brief.md and are not resuming an interrupted intake, or for unrelated queries."
chain:
  - interviewer
metadata:
  version: "0.2.1"
  updated: 2026-12-08
---

This skill is the interview front door. It checks for an interrupted intake, delegates the conversational interview to the `interviewer` agent, oversees the per-section DRAFT flush to `context/brief.md`, presents the draft brief for review, and closes with conditional next-step suggestions.

**Honest time expectation.** This interview typically takes 45-90 minutes. The first-session success criterion per D-16 (honest, resumable interview) is a confirmed `context/brief.md`, not a drafted chapter. State this before any other work begins.

Skill inputs read:
- `context/brief.md` (existing DRAFT blocks for resumption; flat path per TSK-044b (init-project layout reconciliation))
- `context/style-profile.md` (checked at Step 6 to determine the conditional close; not read earlier)

Elements this skill needs: brief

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

## Step 1 - Resumption check (first tool call after the state folder is located)

Use the Read tool on `context/brief.md`.

- If DRAFT blocks with section tags are present: announce the resumption point, name the sections already captured, and state that those sections will be skipped. Pass the captured-section list to Step 2 as context for the agent.
- If the file does not exist or contains no DRAFT blocks: proceed as a new session with no prior state to skip.

Before this flow's first write (the first DRAFT-block flush in Step 3), take the ai-use-log.jsonl count snapshot described in Step 6's Compliance append section for `context/brief.md`.

## Step 2 - Delegate to the interviewer agent

Run this dispatch in the foreground: set `run_in_background` to `false`. A dispatch that leaves it unset can start in the background, and then the steps below run before the interview has happened.

Spawn the `interviewer` agent, passing the current brief state as context. The chain edge for this delegation is `nfs-interview -> interviewer` per `agents/_chain-permitted.yaml` (TSK-044 (chain contract, Phase 1)).

**On chat:** before spawning, load the content of `context/brief.md` inline into the spawn context. This surface-compensation step per S-06 3.2 (intake-interview, surface notes) ensures the agent has the DRAFT-block state available even when its own Read call may not succeed on the chat surface.

## Step 3 - Section-by-section DRAFT flushing (interviewer's contract)

The `interviewer` agent owns the section order and block grammar. The expectation per D-16 (honest, resumable interview): the agent works through sections in order, and each completed section is flushed as a DRAFT block to `context/brief.md` before the next section begins. Progress is always visible because each flush reaches disk before the conversation continues.

Do not re-specify the DRAFT block delimiters, section names, or section count in this skill. The agent's contract governs those.

## Step 4 - Post-sections review

After all sections are complete, the `interviewer` agent presents the full draft brief to the author for review and edits. The author may request corrections to any section before confirming.

## Step 5 - Finalize on confirmation

On author confirmation, the `interviewer` agent resolves the DRAFT blocks into the confirmed `context/brief.md` and writes the committed bible files. No final bible file is written before the author confirms the written brief.

## Step 6 - Compliance append and conditional close

### Compliance append (verify-then-append)

This flow's writes may already be logged automatically by a hook on this surface; this skill never assumes which surfaces do or do not fire that hook, and it never assumes the flow is running on any particular surface. Before this flow's first write, read `<state-dir>/ai-use-log.jsonl` and count how many records currently target each file this flow is about to write (the file's path appearing in that record's `targets` array). Hold that starting count per file. After this flow's writes complete, re-read `<state-dir>/ai-use-log.jsonl` and count the records targeting each of those files again. For each file: if the count increased between the two reads, a hook already appended a record for this write on this surface, and this skill appends nothing further for that file. If the count did not increase, append the flow's record or records for that file to `<state-dir>/ai-use-log.jsonl`, per the record template below, using the six-field shape in `docs/formats/ai-use-log.md` (S-08 section 5): `ts`, `agent`, `surface`, `scope`, `targets`, `summary` - with `surface` set honestly to the surface this flow is actually running on. A record already sitting in the log before this flow started, from an earlier session, does not by itself suppress the append; only a count increase observed between this flow's own two reads does. This skill never appends twice for the same write.

**Record template for this flow.** One record for `context/brief.md` (per the count-delta check above):

For a first-session brief (no prior DRAFT blocks; Step 1 found none):
```json
{"ts":"<RFC 3339 UTC>","agent":"interviewer","surface":"<actual surface>","scope":"assisted","targets":["context/brief.md"],"summary":"Captured the confirmed project brief from the intake interview."}
```

For a resumed session (Step 1 found prior DRAFT blocks):
```json
{"ts":"<RFC 3339 UTC>","agent":"interviewer","surface":"<actual surface>","scope":"assisted","targets":["context/brief.md"],"summary":"Resumed the intake interview and confirmed the remaining brief sections."}
```

`surface` is `claude-code`, `cowork`, or `chat` per `docs/formats/ai-use-log.md` - whichever this flow is actually running on. `context/brief.md` is outside the PostToolBatch hook's watch (it watches only `<chapters-dir>/`) on every surface, so this skill's own append is typically the only record for this file.

Use the Bash tool to run:
```
test -f context/style-profile.md && echo HAS_PROFILE || echo NO_PROFILE
```

Branch on the output:
- `NO_PROFILE`: suggest running `nfs-capture-voice` to build the author's stylometric voice baseline. Note that any writing samples shared during the interview have been flagged for `voice-capture`.
- `HAS_PROFILE`: skip the voice suggestion; a style profile is already in place.

After the style-profile check, if `context/brief.md` is confirmed: suggest running `nfs-outline` to produce the chapter-by-chapter structure.

Both suggestions are optional next steps; do not present them as mandatory or sequential.

---

## Failure behavior

If the session ends mid-interview, the DRAFT blocks flushed to `context/brief.md` allow exact resumption. On re-invocation, Step 1's Read on `context/brief.md` detects the completed sections and announces the resumption point; the `interviewer` agent receives that state and skips the completed sections. No progress is lost as long as sections were flushed to disk before the session ended.

If Step 1's Read on `context/brief.md` fails (for example, a file system error or permission issue), report the error and halt. Do not proceed without the resumption check: the author may have prior progress that would be re-asked.
