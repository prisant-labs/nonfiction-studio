---
name: nfs-research
user-invocable: true
argument-hint: "[chapter: slug or number]"
description: "Runs a structured research session that populates the evidence ledger with EV entries and SRC references per D-07 (claim ledger). Confirms the outline is present via a deterministic guard, presents the research agenda for author approval, delegates all ledger writes to research-librarian, and reports new sources, new evidence entries, and remaining open claims for the scope. Use when the author wants to 'find me sources,' says 'help me research this chapter,' or needs evidence gathered before drafting begins."
when_to_use: "Use when the author wants to gather sources before drafting, or nfs-start routes here from Path 3 (Research and verify). Do not invoke to verify existing claims (use nfs-fact-check for that), or for unrelated queries."
chain:
  - research-librarian
metadata:
  version: "0.2.1"
  updated: 2026-12-08
---

This skill is the research front door. It confirms the chapter outline is present via a deterministic Bash guard, resolves any chapter scope argument against the slug registry, presents the research agenda with the web gate status, delegates all ledger writes to the `research-librarian` agent, and reports the three counts from the agent's session output. The `research-librarian` agent is the sole allocator of EV and SRC identifiers and the sole writer of the ledger files; the skill writes no ledger files and no `<state-dir>/` state.

**Web gate.** Web research is config-conditional everywhere, not a surface-level limitation. The agent checks `research.web_enabled` in `<state-dir>/config.json` before every WebSearch or WebFetch call. When the gate is closed (the default) or when running on chat, source material arrives as pasted text or author-provided files. The agent applies the same quote-and-attribute discipline per D-13 (security posture) in both modes.

Skill inputs read:
- `structure/outline.md` (chapter evidence requirements; presence probed at Step 1, content read at Step 3)
- `structure/chapter-list.md` (slug registry; read at Step 2 when a chapter argument is supplied)
- `research/open-questions.md` (unresolved research items for the scope; read at Steps 3 and 5)
- `research/evidence-log.md` (current highest EV ID noted at Step 3 and passed to the agent)
- `research/sources.md` (current highest SRC ID noted at Step 3 and passed to the agent)
- `<state-dir>/config.json` (web gate check at Step 3)
- `context/brief.md` (project context passed to the agent at Step 4)

Skill chain edge: `nfs-research -> research-librarian` per `agents/_chain-permitted.yaml`.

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

## Step 1 - Outline probe (first tool call after the state folder is located)

Use the Bash tool to run:
```
test -f structure/outline.md && echo HAS_OUTLINE || echo NO_OUTLINE
```

The output is a binary token:
- `HAS_OUTLINE`: continue to Step 2.
- `NO_OUTLINE`: the outline is absent.
  - **Chapter-scoped (chapter argument supplied):** halt immediately. State: "Chapter-scoped research requires `structure/outline.md` to resolve the chapter's evidence needs. Run `/nonfiction-studio:nfs-outline` first." Do not proceed.
  - **Un-scoped (no chapter argument):** warn that the research agenda is normally grounded in the chapter outline. Offer `/nonfiction-studio:nfs-outline` as the recommended next step. State that un-scoped research can proceed without an outline - the agent will work from pasted sources and any items in `research/open-questions.md` directly. Proceed only on explicit author confirmation.

Do not proceed past Step 1 in chapter-scoped mode on `NO_OUTLINE`. Do not infer evidence requirements from conversation context.

Before this flow's first write, take the ai-use-log.jsonl count snapshot described in Step 5's Compliance append section for `research/evidence-log.md`, `research/sources.md`, and `research/open-questions.md`.

## Step 2 - Chapter argument resolution (chapter argument supplied only)

Use the Read tool on `structure/chapter-list.md` to load the slug registry.

Resolve the supplied argument:
- **Slug match** (for example `03-your-curation-practice`): locate the row whose slug column matches exactly. Carry the slug, chapter number, and working title forward to Step 3.
- **Number match** (for example `3` or `03`): locate the row whose chapter number matches. Carry the slug, chapter number, and working title forward.
- **No match:** halt with a clear error. State: "Chapter `[supplied value]` was not found in the chapter registry. Check `structure/chapter-list.md` for the valid slugs." List the available slugs.

If no chapter argument was supplied, skip Step 2 and continue to Step 3 with general research scope.

## Step 3 - Load inputs, check web gate, and present agenda

Use the Read tool on `structure/outline.md` to load the evidence-needed items for the scoped chapter (or the full evidence agenda for general scope). Use the Read tool on `research/open-questions.md` to load the unresolved research items for the scope.

Use the Read tool on `research/evidence-log.md` to note the current highest EV ID. Use the Read tool on `research/sources.md` to note the current highest SRC ID. These are passed to the agent in Step 4 as informational context; the agent reads both files again before any allocation.

**Web gate check.** Use the Read tool on `<state-dir>/config.json` to check whether `research.web_enabled` is exactly the boolean `true`. State the gate status explicitly as part of the agenda:

- **Gate open** (`research.web_enabled: true`, running on CLI or Cowork): "Web research is enabled. The agent will search for and fetch sources, announcing search terms before every call."
- **Gate closed** (field absent, `false`, or any other value): "Web research is not enabled for this project. Paste the text of any sources you want registered. The agent will analyze pasted content with the same quote-and-attribute discipline it applies to fetched content."
- **On chat** (even when gate is open): "WebSearch and WebFetch may not be available on this surface. The agent will work with pasted source text."

Present the research agenda to the author: the chapter scope (or general scope label), the open-question items to resolve, the source and evidence high-water marks, and the web gate status. Wait for author approval before delegating.

## Step 4 - Delegate to research-librarian

Run this dispatch in the foreground: set `run_in_background` to `false`. A dispatch that leaves it unset can start in the background, and then Step 5 reports from a session that has not finished.

Spawn `research-librarian` via the `nfs-research -> research-librarian` chain edge, passing:
- The chapter scope and its evidence-needed items and claim list from `structure/outline.md` (or the label "general research, no chapter scope" if omitted)
- The open-question items from `research/open-questions.md` for the scope
- The current highest EV ID and SRC ID from Step 3 (informational; the agent re-reads for allocation)
- The web gate status and any author-pasted source text or file paths

The `research-librarian` agent:
- Reads `research/evidence-log.md` and `research/sources.md` at session start to establish the true highest IDs
- Confirms no duplicate before allocating a new SRC ID
- Registers SRC records before logging any EV entries (source-first contract)
- Appends new EV entries with `status: pending`
- Marks resolved items and may append new questions in `research/open-questions.md`
- Applies the quote-and-attribute discipline to all source material, whether fetched or pasted, per D-13 (security posture)

The skill writes no ledger files. The `research-librarian` agent is the sole writer of `research/evidence-log.md`, `research/sources.md`, and `research/open-questions.md` in this flow. Ledger writes are append-only; if the session ends early, all entries written so far are valid and durable, and a re-run starts from the current ledger state.

## Step 5 - Compliance append and report from the agent's session output

### Compliance append (verify-then-append)

This flow's writes may already be logged automatically by a hook on this surface; this skill never assumes which surfaces do or do not fire that hook, and it never assumes the flow is running on any particular surface. Before this flow's first write, read `<state-dir>/ai-use-log.jsonl` and count how many records currently target each file this flow is about to write (the file's path appearing in that record's `targets` array). Hold that starting count per file. After this flow's writes complete, re-read `<state-dir>/ai-use-log.jsonl` and count the records targeting each of those files again. For each file: if the count increased between the two reads, a hook already appended a record for this write on this surface, and this skill appends nothing further for that file. If the count did not increase, append the flow's record or records for that file to `<state-dir>/ai-use-log.jsonl`, per the record template below, using the six-field shape in `docs/formats/ai-use-log.md` (S-08 section 5): `ts`, `agent`, `surface`, `scope`, `targets`, `summary` - with `surface` set honestly to the surface this flow is actually running on. A record already sitting in the log before this flow started, from an earlier session, does not by itself suppress the append; only a count increase observed between this flow's own two reads does. This skill never appends twice for the same write.

**Record template for this flow.** One record covering the ledger files `research-librarian` touched in this session (per the count-delta check above):

```json
{"ts":"<RFC 3339 UTC>","agent":"research-librarian","surface":"<actual surface>","scope":"mechanical","targets":["research/sources.md","research/evidence-log.md","research/open-questions.md"],"summary":"Registered new source and evidence entries and updated open-question status for this session's scope."}
```

`surface` is `claude-code`, `cowork`, or `chat` per `docs/formats/ai-use-log.md` - whichever this flow is actually running on. None of these files is watched by the PostToolBatch hook (it watches only `<chapters-dir>/`), so the count-delta check above finds no prior coverage on any surface and this skill appends the record every time.

Use the Read tool on `research/open-questions.md` to count the items for the scope that are not marked `Status: resolved`, per the entry grammar in `docs/formats/open-questions.md`.

Present the three counts, taking the source and evidence totals from the agent's session report:
- **New sources:** the count of new SRC records the agent appended in this session
- **New evidence entries:** the count of new EV entries the agent appended in this session (all at `status: pending`)
- **Claims still unsourced:** the count of open items in `research/open-questions.md` for the scoped chapters not yet marked resolved

The three counts come from the agent's report. The skill formats them; it does not independently recount the ledger files.

Suggest next steps:
- If open claims remain: run `nfs-research` again with additional source material, or run `nfs-fact-check` to advance what is already logged.
- If the chapter scope is now fully evidenced: run `nfs-draft` for that chapter.

Name the invocation paths:
- `/nonfiction-studio:nfs-research [chapter]`
- `/nonfiction-studio:nfs-fact-check <chapter>`
- `/nonfiction-studio:nfs-draft <chapter-slug>`

The skill writes no `<state-dir>/` state.

---

## Failure behavior

**No outline, chapter-scoped research.** The Step 1 Bash probe halts on `NO_OUTLINE` when a chapter argument is supplied. The outline is required to resolve the chapter's evidence needs. The halt message names the command to produce it. No inference substitutes for the tool result.

**No outline, un-scoped research.** The Step 1 probe warns on `NO_OUTLINE` for un-scoped sessions. The author may confirm they want to proceed without an outline; the agent works from pasted sources and any existing open-question items. Proceeding requires explicit author confirmation.

**Chapter argument not matched.** Step 2 halts with the supplied value, the registry file name (`structure/chapter-list.md`), and the list of valid slugs. The author corrects the argument and re-invokes. No state is left by a halted Step 2.

**Zero entries.** A session that produces no new EV or SRC entries is not an error. It may mean the chapter is already fully evidenced, no source material was provided, or all proposed sources were already registered. The zero-count summary is reported as-is.

**Partial run.** The agent's append-only writes make partial runs safe. Entries written before a session ends are valid and durable. A re-run starts from the current ledger state without duplicating entries: the agent reads the current highest IDs before allocating, so re-running after a partial session is always safe. The append-only rationale: once an EV or SRC entry lands in the ledger, it is permanent record regardless of whether the session that produced it completed.
