# ADR-0028: Whole-Manuscript Read-Through (OPP-D04)

**TL;DR:** A new skill, `nfs-read-through`, dispatches a new agent, `developmental-editor`, to read the whole book in chapter order and report what a reader knows, believes, expects and is owed after each chapter. The report also traces where energy rises and sags, names the first point where the book turns predictable, and lists tiered findings tied to a file and line. The agent runs on `opus`, reads only the files its brief names, and writes only its own report under the state folder. A hook guard enforces that limit. Nothing writes a chapter or `structure/outline.md`, because ADR-0027 (Wave 2 roster refresh) routes proposed changes through OPP-D06 suggestion hunks, whose format does not exist yet. Each run keeps its own timestamped report, so two runs can be compared. If Claude Code refuses the agent's write, the agent returns the report and the skill saves it. A book above a word ceiling is read in consecutive sections, and each section hands its reader state to the next through its own report file. No new CLI and no new hook are added.

- Status: Accepted. The implementer drafted every decision below. The maintainer accepted the record as built on 2026-12-07, including Decision 2's choice that the agent writes its own report, with the skill saving it only when Claude Code refuses the agent's write.
- Date: 2026-12-07
- Related: [ADR-0027 (Wave 2 roster refresh)](ADR-0027-wave-2-roster-refresh.md), which makes `developmental-editor` the first Wave 2 build and leaves the shape of OPP-D04 open. [ADR-0007 (agent identity resolution)](ADR-0007-agent-identity-resolution.md) defines the write-scope guard this record extends. [ADR-0015 (state folder name)](ADR-0015-state-folder-name.md) and [ADR-0016 (adopting an existing book)](ADR-0016-adopting-an-existing-book.md) govern the folders and elements the skill reads. [ADR-0017 (per-skill versioning)](ADR-0017-per-skill-versioning.md) governs the new skill's version. [ADR-0018 (Tier B eval harness contract)](ADR-0018-tier-b-eval-harness-contract.md) governs the new eval file. [ADR-0025 (continuity chapter scope)](ADR-0025-continuity-chapter-scope.md) and ADR-0027's Decision 5 draw the boundary with the continuity check. In the planning canon this record amends S-04 (drafting and voice agents), the `developmental-editor` section, and OPP-D04 (whole-manuscript read-through).
- Decision: SHIP `nfs-read-through` AND `developmental-editor` AS A WHOLE-BOOK READ ONLY; THE AGENT READS WHAT ITS BRIEF NAMES AND WRITES ONLY ITS OWN REPORT UNDER THE STATE FOLDER, GUARDED BY THE WRITE-SCOPE TABLE; KEEP ONE TIMESTAMPED REPORT PER RUN; READ AN OVER-CEILING BOOK IN SECTIONS THAT CARRY READER STATE THROUGH THEIR OWN FILES; NO CHAPTER OR OUTLINE WRITES, NO NEW CLI, NO NEW HOOK.

---

## Context

OPP-D04 asks for one model to read the whole manuscript in order, the way a reader meets it. Per chapter it should report what the reader knows, believes, expects and is owed. It should show where energy rises and sags and where the book first turns predictable. Its findings should be tiered and tied to a file and line. OPP-D04's own success test plants a contradiction between two chapters and a retold anecdote in a sample book. A run passes when it names both with their locations, with at most one false positive, and when consecutive runs agree on every Critical finding. OPP-D04 also asks for a sectional fallback when a book is too large for one read.

S-04 (drafting and voice agents) specifies `developmental-editor` as an `opus` agent in the orange Drafting and Voice pillar, with no memory. S-04 also has the agent write proposed revisions to `structure/outline.md` after the author confirms them, and keep its critique in the session only. OPP-D04 instead names a persistent artifact, `structure/reader-trace.md`.

ADR-0027 settled three things that bear on this record. `developmental-editor` with OPP-D04 is the first Wave 2 build. Proposed changes from `developmental-editor` and `line-editor` go through OPP-D06 suggestion hunks, whose format the OPP-D06 spec has not yet defined. The shape of OPP-D04 is left open. Two standing holds also apply: no new `ns-*` CLI until the platform decision that ADR-0026 (known bin warning in CI) describes, and no new hook for this work.

The shipped tree adds constraints of its own:

1. A skill with a non-empty `chain:` list must carry the shared verify-then-append compliance stanza, byte for byte (`scripts/checks/check-compliance-stanza.mjs`). The [AI use log format](../formats/ai-use-log.md) applies that rule to "a flow that will write bible content".
2. A skill that names `<state-dir>` or `<chapters-dir>` must carry the shared "Locate the state folder" stanza and exactly one `Elements this skill needs:` line (`scripts/checks/check-state-folder-stanza.mjs`).
3. The write-scope table, `AGENT_WRITE_SCOPES` in `hooks/lib/agent-identity.mjs`, constrains only the agents it lists. An agent absent from it is unconstrained, so its prose is then its only limit.
4. Chapter order lives in the row order of `structure/chapter-list.md`. An adopted book may not have adopted the `structure` element, and then that file counts as absent. The committed fixture `examples/fixtures/adopted-book/manuscript/` shows why a fallback matters: sorting its file names puts `authors-note.md` first and `introduction.md` after the chapters.
5. The `PostToolBatch` hook already appends one AI-use record for every agent dispatch on Claude Code, with empty `targets`. It records chapter writes, not writes under the state folder.
6. Claude Code refuses some writes by a subagent. This is observed behavior, not documented behavior. On Claude Code 2.1.329, a subagent's Write to `report.md`, `summary.md` or `findings.md` failed with the tool error "Subagents should return findings as text, not write report files." Writes to `read-through.md`, `01-report.md` and `notes.txt` succeeded. A first live run of this skill lost its whole report to that refusal, although the agent returned the report as text. Five names do not establish the rule, so this record treats the refused set as unknown and possibly growing.

## Decisions

### 1. The skill is `nfs-read-through`, and it reads the whole book only

The author types `/nonfiction-studio:nfs-read-through`, with no argument. The name keeps OPP-D04's own word and adds the `nfs-` prefix that ADR-0027's Decision 7 requires. The skill has no single-chapter mode in this version.

A whole-book read is the point of OPP-D04. What a reader believes in chapter 7 depends on chapters 1 to 6, so a one-chapter read cannot produce the reader-state trace at all. A single-chapter structural critique, which S-04 also describes, belongs with the revision flow that OPP-D06 defines. A book that is only partly drafted still works: the skill reads every chapter file that exists, in order, and reports the gaps.

Rejected alternatives:

- **A chapter argument for a one-chapter critique.** Rejected, because it would carry no prior reader state, and a critique without it would duplicate what `line-editor` and the gate already cover.
- **A "through chapter N" argument.** Rejected for now. A partly drafted book already limits the read to what exists, and the argument would add a second order-resolution path. It can be added later as a MINOR version if authors ask for it.
- **The bare name `nfs-developmental-edit`.** Rejected, because the skill names what the author gets, a read-through, and the agent name already carries the role.

### 2. The agent runs on `opus`, reads only its brief's files, and writes only its report

`agents/developmental-editor.md` has this frontmatter:

- `model: opus`. S-04 names it, and `templates/config-defaults.json` already assigns `developmental-editor` to `opus`. That file agrees with the shipped agents' frontmatter wherever it names one, so the choice is consistent with the tree. A whole-book reading judgment is the hardest reasoning the plugin asks of any agent. An `inherit` model would make the read's quality depend on whatever model the session happens to run. Under `hooks/lib/routing.mjs`, a dispatch that requests another model then draws a routing warning, so the skill passes no model override.
- `color: orange`, the Drafting and Voice pillar under D-19 (colors by pillar), shared with `drafting-partner` and `line-editor`.
- `tools: [Read, Write]`. The agent has no Bash, Glob, Grep, Edit, WebSearch or WebFetch. Read returns line numbers, which is all the file-and-line citations need. Write is for the agent's own report and nothing else (see Decision 3).
- No `memory` key. S-04 gives the agent none, and `scripts/check-frontmatter.mjs` allows `memory: project` only for `fact-checker`.

**Why the agent writes its own report, against the read-only prior.** The strong prior was a read-only agent whose report the skill saves. Three concrete problems override it:

1. **Fidelity.** A read-only agent returns its report as text. The main loop would then have to copy a long report into a Write call word for word. A copy that drops or rewords a line breaks a file-and-line citation silently, and nothing would catch it.
2. **Sectional carry-forward.** In a sectional read (Decision 6), each section must hand its reader state to the next. When the agent writes its own section file, the next dispatch reads that file directly. A read-only agent would force the main loop to relay that state through its own context, which is the same copying risk again.
3. **Main-loop cost.** A read-only design spends the report's length twice in the main loop: once arriving, and once in the Write call. When the agent writes the file, the main loop receives only a short summary and the path.

**The guard makes the write limit real.** `developmental-editor` joins `AGENT_WRITE_SCOPES` with the entry `[STATE_DIR_SCOPE]`. The `PreToolUse` hook then denies any write by this agent outside the book's state folder. In particular, it denies a write to a chapter or to `structure/outline.md`. That is the promise ADR-0027's Decision 4 depends on, so it is enforced by code, not by prose alone. The table's granularity is a whole folder, so the guard cannot narrow the agent to its report subfolder. The agent's prose narrows it further, and the remaining gap is named under Consequences. `research-librarian` already carries the same state-folder entry, so this adds no new kind of scope.

**A refused write never loses the read.** If the Write tool refuses a file, the agent writes nothing else, does not retry under another name, and returns the complete file content as its reply. The skill saves that text unchanged at the expected path, before the next section's dispatch when it is a section file, and tells the author. The skill otherwise writes no report file.

**Nothing writes `structure/outline.md`.** S-04's proposed outline revisions are withdrawn for this version. A finding may say which direction a change should take, in a sentence. It never carries replacement text, a `PROPOSED REPLACEMENT` block or an outline edit. When OPP-D06 defines suggestion hunks, a later revision flow can turn findings into hunks.

Rejected alternatives:

- **A read-only agent whose report the skill writes.** Rejected by the maintainer on 2026-12-07, when they accepted this record as built. It follows the stated intent of Claude Code's refusal message, and it removes Write and the write-scope entry, so "never writes a chapter" would hold by the tool list alone. Its costs are the three reasons above. The fallback already makes the skill write a report whenever Claude Code refuses the agent's write, so moving to this alternative later changes who writes in every run, not whether a report survives.
- **A read-only agent and an in-session report only**, S-04's default (its open question OQ-401). Rejected, because a whole-book `opus` read is the most expensive run in the plugin, and a compaction or a closed session would lose it. OPP-D04's own success test also compares consecutive runs, and that needs the earlier report on disk.
- **An agent with Write and no guard entry**, the `fact-checker` precedent. Rejected, because the one write this record must rule out, a write to the book's text or outline, would then rest on prose alone.
- **A new placeholder that narrows the guard to `<state-dir>/read-throughs/`.** Deferred, not rejected. It changes how `hooks/lib/agent-identity.mjs` resolves prefixes, which is a change to a guard's contract under ADR-0007 and deserves its own record and tests.
- **`PROPOSED REPLACEMENT` blocks in `line-editor`'s style.** Rejected. Developmental changes are moves, cuts, merges and additions across chapters, and a sentence-replacement block cannot express them. The hunk format will also supersede any interim format, and the house rule is one proposal format, not three.

### 3. Each run keeps its own report under the state folder

The report lives at `<state-dir>/read-throughs/<run-id>/read-through.md`. It is not named `report.md`, because Claude Code refused that name from a subagent (Context, item 6). In a sectional read, the same folder also holds `section-01.md`, `section-02.md` and so on, one per section.

- **The run id is the compact UTC time the run started,** `YYYYMMDDTHHMMSSZ`, the same form the gate uses for its reports. The skill computes it once with Node, before the first dispatch. Plain code-unit comparison of these names is chronological order, which keeps the newest-run lookup deterministic under the rule in `.claude/CLAUDE.md`. If the folder already exists, the skill appends `-2`, then `-3`, and never reuses or overwrites a run folder.
- **Section numbers are two digits,** so a plain sort keeps them in order up to 99 sections.
- **Nothing prunes old runs.** A report is small beside the book, and an author who wants fewer can delete run folders by hand. The skill names the previous run's report at the end of a run, so the author can compare the two.
- **The report is not byte-identical from run to run, and it does not promise to be.** The determinism rule in `.claude/CLAUDE.md` binds the CLIs whose reference pages promise byte-identical output. A model's reading is not one of them, and the run id is a deliberate timestamp, like the gate report's. Order inside the report is deterministic, though (Decision 4).

Rejected alternatives:

- **`structure/reader-trace.md`, the OPP-D04 artifact.** Rejected for three reasons. `structure/` holds the author's bible, which other agents read as truth, and a critique is not truth about the book. In an adopted book without the `structure` element, the skill may not write there at all. A fixed name would also overwrite the previous run, which defeats run-to-run comparison.
- **One fixed file, `<state-dir>/read-through.md`, overwritten each run.** Rejected, because it loses the previous run.
- **A flat file per run, `<state-dir>/read-throughs/<run-id>.md`.** Rejected only because a sectional run needs several files, and one folder per run keeps them together and gives every run the same report path shape.

### 4. The report format

The report is Markdown with these sections, in this order:

1. **Header.** The run id, the mode (single read or sectional, with the section count), the chapters read in order with their files, each gap, and each unregistered file (see Decision 5). It also lists which bible files the agent used and which were absent or not adopted. A sectional report states once, in the header, that findings across sections rest on the carried reader state and are weaker than a single read's.
2. **Reader trace,** one block per chapter in reading order, each with five fixed headings:
   - **Knows:** what the reader has learned here that later chapters rely on, with locations.
   - **Believes:** the positions the reader now holds, including any the book is trying to change.
   - **Expects:** what the reader expects to come next, and the passage that set the expectation.
   - **Is owed:** each promise the text has opened and not yet paid, with the line where it opened. A promise paid in this chapter is listed with both lines.
   - **Energy:** rising, level or sagging, with the passages that show it and the reason. No numeric score is given. A number would suggest a precision the reading does not have, and consecutive runs would disagree on it more than on the words.
3. **First predictability point.** The first location at which a reader could correctly predict the book's remaining moves, with the evidence, or the words "not reached".
4. **Findings,** in three tiers: Critical, Important, Minor. Within a tier, findings run in book order: chapter reading order, then line number. Each finding is numbered within its tier (`C1`, `I1`, `M1`) and carries four parts:
   - **Location:** `<chapters-dir>/<file>:<line>` or a line range. This part is mandatory.
   - **Tie:** what the finding is measured against. It is one of a quoted element of `structure/thesis.md`, an entry of `structure/outline.md`, a line of `context/audience.md`, an earlier passage named by file and line, or the reader-trace entry the finding changes.
   - **Reader consequence:** what the reader loses, in one or two sentences.
   - **Direction:** what kind of change would address it, in one sentence, with no replacement text.
5. **Outside this read.** A short list of observations that belong to another component, each with the component's name. These are not findings and are not tiered.
6. **Carry-forward state,** in section files only (Decision 6).

**The tiers.**

- **Critical:** the book breaks a promise it made, in the thesis's promise to the reader or in its own text. Also Critical: the book tells the reader two incompatible things that change what the reader believes, or a chapter fails the core argument its outline entry assigns it. A reader who meets a Critical finding has reason to stop trusting the book.
- **Important:** a structural cost the reader pays without the book breaking. Examples are a retold anecdote or example, a sag that spans a section, a promise paid much later than the reader expects, or an order that makes the reader wait for something they need.
- **Minor:** a local structural issue within one chapter.

**This amends S-04's scope rule.** S-04 puts out of scope any finding that does not tie to the thesis or the outline. OPP-D04's own success test is a contradiction between chapters and a retold anecdote, and neither ties to the thesis or the outline. So a tie to an earlier passage, the audience file or the reader trace also counts. A finding with no tie at all is dropped.

**When `structure` is not adopted or its files are absent,** findings tie to the text, the audience file when `brief` is adopted, and the reader trace alone. The header says so, and the agent does not guess at a thesis.

**Out of scope, named in "Outside this read".** Sentence-level clarity, grammar and rhythm belong to `line-editor`. Voice and style drift belong to the gate's voice check in `nfs-check-chapter` today, and to `voice-guardian` once it ships. Whether a claim is true belongs to `nfs-fact-check`; the agent never reads `research/`, never judges a source and never touches a claim marker. A systematic sweep of names, capitalization, figures, dates and cross-references belongs to the continuity scan of ADR-0025 and to `continuity-checker` under ADR-0027's Decision 5. The agent still reports a contradiction between chapters when it changes what the reader believes or breaks the argument, because that is a developmental problem. The two may overlap on such a contradiction, and Consequences names that.

### 5. Chapter order comes from the registry, or from the author

The skill builds the reading order before any dispatch:

1. **When the `structure` element is adopted and `structure/chapter-list.md` exists,** the order is the registry's row order. The skill reads rows with the same shape as `loadRegistryOrder` in `hooks/post-tool-batch.mjs`: a numeric first cell, then the slug, then the title. A row whose `<chapters-dir>/<slug>.md` does not exist is a gap. The skill passes each gap to the agent with its outline entry when one exists, so the agent can say what the reader is owed by a chapter not yet written. The agent marks findings that depend on a gap as provisional.
2. **A chapter file the registry does not list** is read after the registered chapters, in plain code-unit order of file name. The header names it as unregistered.
3. **Without a usable registry,** the order is every `.md` file in `<chapters-dir>`, in plain code-unit order of file name. That order is a guess, as the adopted-book fixture shows, so the skill shows it to the author and asks for confirmation or a corrected order before dispatch. The corrected order applies to this run only. The skill suggests adopting `structure`, whose chapter list records an order once.
4. **When the outline's chapter sequence disagrees with the registry,** the registry still sets the reading order, because it names files and the outline names chapters. The agent reports the disagreement as a finding, because a reader meets the order of the files, not the order the outline planned.

The skill shows the final order to the author in every case, together with the size plan of Decision 6, and dispatches only after the author confirms.

Rejected alternatives:

- **`<state-dir>/progress.json` array order.** Rejected as the primary source. That file mirrors the registry where one exists, and it lists only chapters the hook has seen, which is two of six in the sample book.
- **Reading files in directory-listing order without a confirmation.** Rejected, because file names are not reading order in adopted books.

### 6. A book above the ceiling is read in sections that carry reader state through files

The skill counts the words of the chapter files it will read, with a Node one-liner over the ordered list, before any dispatch. Node is present wherever the plugin runs, under D-04 (Node everywhere). It compares the total with a single-read ceiling of 50,000 words.

The ceiling is a design default, not a statement about any model's context window. It was chosen conservatively, to leave room in one agent context for the chapters, the bible files the brief names, and a report of several thousand words. Tier B runs on larger fixtures should calibrate it. A config key was rejected, because a new key enters the settings precedence chain that ADR-0013 (wave 1 exit surfaces) governs. The author can override the plan for one run instead (below).

- **At or under the ceiling,** the skill dispatches the agent once, and the agent writes `read-through.md`.
- **Above the ceiling,** the skill splits the ordered chapters into consecutive sections. It fills each section greedily until the next chapter would pass the ceiling. A single chapter larger than the ceiling forms its own section, and the agent reads it in parts with Read offsets. The skill then dispatches one reading pass per section, in order:
  - Each section pass writes `section-NN.md`, with the reader trace and findings for its own chapters, plus a final "Carry-forward state" section.
  - The carry-forward state is cumulative. It holds the reader's current knows, believes, expects and is-owed lists, a register of every anecdote, example, case and named figure told so far with its location, the energy trend, and the first predictability point if one was found.
  - Each later pass reads the previous section's carry-forward state before its own chapters. The brief names that file.
  - A final merge pass reads every section file and writes `read-through.md`. It merges the traces and the findings in book order, removes duplicates, and turns promises still owed at the end into findings. It may re-read a cited passage to confirm a citation, but it does not re-read the book.
- **How the author is told.** Before dispatch, the skill states the total word count, the ceiling, the section count and the chapters in each section. It says plainly that a problem spanning two sections is caught only if the carried state recorded it. The author can answer "one read" to force a single read, or "sections" to force a sectional read under the ceiling. The report header records which mode ran and why.

Rejected alternatives:

- **A new CLI that counts tokens or splits the book.** Rejected under the standing hold on new CLIs. A word count is enough for a conservative ceiling.
- **The main loop relaying the carried state between dispatches.** Rejected for the fidelity reason in Decision 2.
- **Overlapping sections.** Rejected. An overlap repeats chapters at extra cost, and the cumulative register already carries what a later section needs to recognize a retelling.
- **The agent judging its own remaining context.** Rejected, because an agent cannot measure that reliably, and a read that fails partway wastes the most expensive run in the plugin.

### 7. The skill's flow and what it reads

The skill runs this flow:

1. It locates the state folder through the shared stanza.
2. It builds the order (Decision 5).
3. It counts words and plans the read (Decision 6).
4. It shows the plan and the cost note, and waits for the author's confirmation.
5. It computes the run id and dispatches the agent once, or once per section and then for the merge.
6. It confirms each expected file with Read.
7. It presents the tier counts, the Critical findings in one line each, the first predictability point, the report path and the previous run's report path.

Its `Elements this skill needs:` line names `chapters`. Adoption always adopts that element, and `ns-doctor` reports a book where it is not adopted, so the stop never fires in a valid book. The line still records what the skill cannot run without. The skill reads `structure/thesis.md`, `structure/outline.md` and `structure/chapter-list.md` only when `structure` is adopted. It reads `context/audience.md` only when `brief` is adopted. It never reads the `style` or `claims` files. The dispatch brief names both resolved folders and lists the exact bible files the agent may read, so the agent never reads a file of an element that is not adopted. The skill calls no `bin/ns-*` CLI, so it carries no plugin-root resolver.

### 8. How the skill joins the chain contract, the compliance stanza, the AI-use log and the evals

ADR-0027's Decision 5 lists what moves when a skill gains a chain edge. For this skill:

- **Chain contract.** `agents/_chain-permitted.yaml` gains `nfs-read-through: [developmental-editor]`, cited to this record. The skill's top-level `chain:` lists the same agent, and `scripts/check-frontmatter.mjs` holds the two in parity. The agent dispatches nothing, so it has no edge of its own. The file's header comment, which says no Phase 2 agent appears in it, is rewritten.
- **Compliance stanza.** The skill carries the shared stanza byte for byte, because the checker requires it of every skill with a `chain:` list. Its record template then states that this flow writes no bible content. Its only writes are the agent's report files under the state folder. They are working records like the fact-check reports, which `nfs-fact-check`'s template does not log either. So the stanza's two counts cover no file, and the flow appends no record. One precedent points the other way: `nfs-capture-voice` logs a write to the state folder's `config.json`. That write stores the `style` element's voice baseline, which is book data the gate scores against. A critique of the book is not book data, so the distinction holds. On Claude Code, the `PostToolBatch` hook still logs each dispatch with empty `targets`. The stanza's own text was not reworded. Rewording it would change every copy and the checker's sentinels, for no gain to the skills that do write bible content.
- **AI-use log format.** `docs/formats/ai-use-log.md` names the dispatching skills that carry the rule. It gains `nfs-read-through`, with a note that the skill writes no bible content and so never appends. Its `agent` field already allows a roster slug, and `developmental-editor` is on the Phase 2 roster.
- **Compliance test.** `tests/checks/check-compliance-stanza.test.mjs` expects six dispatching skills, and moves to seven.
- **Evals.** `evals/nfs-read-through-to-developmental-editor.eval.json` adds two chain cases under ADR-0018. The Tier B graded set grows from 18 cases in 10 files to 20 in 11. At the 70% threshold, 14 of 20 must pass.
- **Reference pages.** The agent and the skill each get a reference page, as `scripts/check-docs-completeness.mjs` requires, and each gets a worked example by convention.

## Consequences

- An author can get a whole-book developmental read for the first time. Its output is a report, not an edit. Turning a finding into a change still needs the author, until OPP-D06's hunks and the revision flow exist.
- The write-scope table grows from five agents to six. The guard binds `developmental-editor` to the whole state folder, not to its report subfolder. The agent could still write `config.json`, `progress.json` or the AI-use log against its own prose, and only its prose forbids that. Narrowing the guard is deferred to its own record.
- A read is costly: an `opus` agent reads every chapter, and a sectional read adds a merge pass. The confirmation step states the plan before any dispatch, so the author decides with the size in front of them.
- The report's quality is model judgment. Tier A can prove the files, edges, stanzas and counts. It cannot prove that the read finds a planted contradiction, or that consecutive runs agree. OPP-D04's success test needs a live run, and Tier B does not include one yet.
- `developmental-editor` and the future `continuity-checker` (since built, per [ADR-0029 (nfs-check-chapter deep mode)](ADR-0029-check-chapter-deep-mode.md)) can both report a contradiction between chapters. The read-through reports it as a developmental problem, and the continuity check reports it as a consistency problem. An author may see the same contradiction twice, from two angles.
- Prose that calls `developmental-editor` a Phase 2 agent "not yet in the pipeline" becomes stale. `agents/line-editor.md` and the agent reference pages are corrected in the same pull request. `skills/nfs-draft/SKILL.md` keeps its sentence, because `nfs-draft`'s own pipeline still does not run the agent, and editing it would need a version bump for no change in behavior.
- `nfs-start` does not route to the new skill in this version. Adding it later changes `nfs-start`'s routing pin test and its version.
- The state folder gains a `read-throughs/` subfolder. Nothing in the doctor, the scaffold or the adoption flow lists the state folder's subfolders, so nothing else needs to register it.

## Risks

- **The ceiling may be wrong.** Too high, and a read could run out of room partway. Too low, and books read in sections that did not need to be, with weaker findings across sections. The author's per-run override is the escape, and Tier B calibration is the fix.
- **The refused-name set may grow.** A later Claude Code version could refuse `read-through.md` or the section names. The fallback keeps the read, at the cost of the main-loop copy Decision 2 sought to avoid. Tier A cannot see the platform rule; only a live run can.
- **Run-to-run variance.** Two reads of one book may tier a finding differently. OPP-D04's test asks only that Critical findings agree. The fixed tier definitions and the mandatory tie are the mitigation, and only a live run can measure the result.
- **Carry-forward loss.** A sectional read catches a retold anecdote only when the earlier section's register recorded the first telling. The register's fixed content and the header's warning reduce the risk without removing it.
- **Router confusion.** `line-editor`'s description defers structural work to `developmental-editor`. Adding the agent may shift Tier B misses on the `nfs-draft` to `line-editor` edge. The next Tier B run shows whether it does.

## Not decided here

- The suggestion-hunk format and the flow that turns findings into hunks. Both belong to OPP-D06.
- A guard placeholder that narrows the agent to `<state-dir>/read-throughs/`.
- The ceiling's final value, which Tier B calibration should set.
- A live acceptance fixture for OPP-D04's success test, with a planted contradiction and a retold anecdote, and whether it runs in Tier B.
- A single-chapter or partial-range mode.
- Whether `nfs-start` routes authors to the read-through, and from which path.
- Whether the read-through should ever see the previous run's report. This version keeps runs independent, so that agreement between runs means something.
