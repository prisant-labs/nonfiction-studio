# Release Notes

Curated, author-facing highlights of each Nonfiction Studio release, newest first: what a release means for someone writing a book with the plugin. For the complete, chronological record of every change, see [CHANGELOG.md](https://github.com/prisant-labs/nonfiction-studio/blob/main/CHANGELOG.md).

## 0.9.1 - 2026-12-25

A maintenance release. The plugin no longer carries a quality tier, and nothing you use while writing a book changes. There is no hurry to update.

### What this means for you

- **The quality tier is gone.** `agent-skills-toolkit`, the tool that checks how this plugin is built, used to sort plugins into Bronze, Silver and Gold tiers. It is retiring those tiers, so the plugin no longer declares one and the README no longer shows a tier badge.
- **The same checks still run.** Every change still has to pass the same bundled copy of that tool, with the same settings, along with this plugin's own test suites.
- **Your skills and agents behave the same.** No skill file changed. Each agent file lost one header line that named the tier, and its instructions are the same.
- **The license names Prisant Labs.** The copyright holder's name changed in the `LICENSE` file. The license is still MIT.

To update an existing install, run `/plugin update nonfiction-studio@prisant-labs`. No book needs a migration step. This is a PATCH release because no command, flag, file format or instruction changed.

### Install

```
/plugin marketplace add prisant-labs/agent-plugins
/plugin install nonfiction-studio@prisant-labs
```

The marketplace entry pins to `v0.9.1`.

### Surface support

Unchanged from 0.9.0: the Claude Code CLI is fully supported. Cowork and claude.ai chat cannot install the plugin as shipped, because it keeps executables in a top-level `bin/` folder.

### Known limitations

- Tier B (maintainer-run, model-integration CI) ran live from the maintainer's own `claude` login on a fresh clone of the release candidate, commit 52c31b4, not as a dispatched GitHub run. The integration run passed every assertion, and one eval run passed all 24 graded dispatch cases (threshold 70%). One run cannot show how much the result varies from run to run.
- The eval prompt changed after 0.9.0: it now asks for one sentence of reasoning before the answer. Eval pass rates from 0.9.0 and earlier cannot be compared with this one.
- Everything listed under 0.9.0's known limitations still applies, except its Tier B results, which the first line here replaces.

### Known regressions

None.

## 0.9.0 - 2026-12-22

A feature release for the pre-publication review. A new skill walks you through four checks before you publish and records your sign-offs, and an evidence entry can now say who set its risk.

### What this means for you

- **A pre-publication checklist.** `/nonfiction-studio:nfs-publish-readiness` reports four sections: the AI-use disclosure, the permissions log, the sensitivity review and the human final pass. For each one it says whether it is clear, and what keeps it open in plain words. It offers your sign-off for the disclosure, permissions and sensitivity sections one at a time, and writes each to `context/decisions.md` only after you say yes to that entry. A blanket "yes to all" writes nothing. It then offers to write `production/publish-checklist.md`, a dated record of where each section stands. It invokes no agent, never makes a chapter `final`, never changes a permissions status, and is not legal advice.
- **The same review from the command line.** `ns-doctor --publish-readiness` prints the four sections, as text or with `--json`, and writes nothing. A disclosure sign-off dated before the disclosure report was prepared is reported as stale. The permissions section clears only when you have signed off the log and no entry is still `needed` or `requested`. The sensitivity section always says that no sensitivity reader has run, because the plugin has no such agent.
- **Who set a claim's risk.** An evidence entry can carry a `risk-by` line after `risk`, naming who set the risk value. `ns-doctor` now reads it for its warning about a `routine` mark you did not set. If you mark an entry an agent logged as `routine`, add `- risk-by: author` to clear that warning honestly, without editing `added-by`. A book that never writes the field sees no change.
- **Smaller changes.** `nfs-adopt` now names `research/permissions.md` when an adopted book takes on `structure`, and `nfs-disclosure-report` points to the new checklist.

To update an existing install, run `/plugin update nonfiction-studio@prisant-labs`. No book needs a migration step, and every new file and field is optional. One upgrade note: if your book was adopted before v0.8.0 and shares its `research/` folder with the plugin, `research/permissions.md` is now one of the plugin's own files there, so `research-librarian` may add `needed` entries to it. If you keep a file of that name for your own use, rename it before an agent writes there. This is a MINOR release because it adds a skill, a doctor mode and an optional field.

### Install

```
/plugin marketplace add prisant-labs/agent-plugins
/plugin install nonfiction-studio@prisant-labs
```

The marketplace entry pins to `v0.9.0`.

### Surface support

Unchanged from 0.8.0: the Claude Code CLI is fully supported. Cowork and claude.ai chat cannot install the plugin as shipped, because it keeps executables in a top-level `bin/` folder.

### Known limitations

- An adopted book cannot read as ready yet. The permissions section reads the log only once a book has adopted `claims`, and adopting `claims` is not available in this release, so that section stays open for every adopted book.
- Only the disclosure sign-off can go stale. A permissions or sensitivity sign-off is not checked against later changes, so sign off again after you change the log or the book; the skill offers a fresh sign-off when you ask for one.
- No Tier B eval case covers `nfs-publish-readiness`, `ns-doctor --publish-readiness` or the `risk-by` field. Tier A tests cover their contracts, including mutation tests of the engine and the skill text.
- Tier B (maintainer-run, model-integration CI) ran live from the maintainer's own `claude` login on fresh clones, not as a dispatched GitHub run. On the release candidate, commit 89f27e7, the integration run passed every assertion, and three eval runs passed 22, 21 and 22 of the 24 graded dispatch cases (88 to 92%, threshold 70%). The misses fall on a few near-tie cases, such as deep-mode `nfs-check-chapter` naming `voice-guardian` before `continuity-checker`, and `nfs-outline` choosing between its two architect agents. The same cases also missed on `v0.8.0` and on each commit between it and this release, run the same day, which scored between 22 and 24 of 24. They reflect run-to-run model variance, not a change in this release.
- Everything listed under 0.8.0's known limitations still applies, except the first, which this release fixes: the publish-readiness skill now reads the permissions log and the typed sign-offs together.

## 0.8.0 - 2026-12-12

A feature release for publishing compliance. You can mark how risky each claim is and let routine gaps warn instead of block, keep a log of material that may need permission, and type your sign-offs so that only a final-pass sign-off makes a chapter final. It also makes the AI-use log more accurate.

### What this means for you

- **Mark how risky a claim is.** An evidence-log entry can carry a `risk` line: `routine`, `named-living-person`, `legal-medical-financial`, `contested-science` or `quoted-material`. A claim with no value is treated exactly as before. To let open routine claims warn while every other open claim still blocks, set `"routine_mode": "warn"` under `claim_coverage` in `_nonfiction-studio/config.json`. Only you mark a claim `routine`: the agents may mark a claim riskier, never routine.
- **See your claims by risk.** `ns-claims --by-risk` lists every evidence entry under its risk value, with its status, who added it and the chapters that cite it. `ns-doctor` flags a `routine` mark that you did not add yourself, so a softened claim is always visible.
- **A permissions log.** Keep `research/permissions.md`, one `PERM-nnnn` entry for each quotation, epigraph, image or interview that may need a rights holder's permission, with its status: `needed`, `requested`, `granted` or `not-required`. Only you set `granted` or `not-required`, with your reason. The plugin checks the log's form and never judges whether a use needs permission; that is a legal question it does not answer. The format is in `docs/formats/permissions.md`.
- **Typed sign-offs.** An entry in `context/decisions.md` can carry a `kind`. Only `final-pass`, or an entry with no kind, makes a chapter eligible for `final`, so a permissions or sensitivity sign-off that names a chapter can no longer promote it by accident. A `claim-free` entry clears the warning for a chapter with no claim markers, without the exact phrase "no factual claims".
- **A more accurate AI-use log.** A chapter write that never happened, because a hook denied it or it failed, is no longer logged as AI use. Placing a promise anchor is logged as `mechanical`, not as AI help with the text, so the disclosure draft no longer proposes "AI-assisted" for a chapter whose only AI edit was an anchor. Entries already in your log are not changed.
- **Fewer surprises in the ledgers.** A blank line under an entry heading, which many Markdown editors insert, no longer leaves the promise ledger, evidence log or sources entry with no fields.

To update an existing install, run `/plugin update nonfiction-studio@prisant-labs`. No book needs a migration step, and every new file and field is optional. One upgrade note: if an entry in `context/decisions.md` already carries a `kind:` line with any value other than `final-pass`, even a misspelling such as `final_pass`, it no longer makes its chapter `final`. The chapter is demoted to `revised` at the next chapter write. Run `ns-doctor` after updating: it names each such entry. This is a MINOR release because it adds optional fields, a file format, a CLI flag and two doctor checks.

### Install

```
/plugin marketplace add prisant-labs/agent-plugins
/plugin install nonfiction-studio@prisant-labs
```

The marketplace entry pins to `v0.8.0`.

### Surface support

Unchanged from 0.7.0: the Claude Code CLI is fully supported. Cowork and claude.ai chat cannot install the plugin as shipped, because it keeps executables in a top-level `bin/` folder.

### Known limitations

- The `publish-readiness` skill, which will read the permissions log and the typed sign-offs together, is not built yet. Until then, the log and the sign-offs are checked for form by `ns-doctor` and read by nothing else.
- Marking a claim `routine` is the author's job, but the evidence log is plain Markdown, and an agent with write access could still write the word. `ns-doctor` makes such an entry visible; nothing makes it impossible.
- The AI-use log's two changes apply to new records only. A disclosure draft built from an older log can still propose "AI-assisted" for a chapter whose only AI edit was an anchor, or count a write that was denied. You confirm every category, as before.
- No Tier B eval case covers the risk field, the permissions log, the typed sign-offs, `nfs-promise-pass` or the HTML views. Tier A tests cover their contracts.
- Tier B (maintainer-run, model-integration CI) ran live from the maintainer's own `claude` login on a fresh clone of the release candidate, commit 8464e26, not as a dispatched GitHub run. The integration run passed every assertion, and the evals passed all 24 graded dispatch cases (100%, threshold 70%).
- Everything listed under 0.7.0's known limitations still applies, except two that this release fixes: a blank line under a ledger heading, and an anchor insertion logged as an AI-assisted edit.

## 0.7.0 - 2026-12-12

A feature release. The plugin now measures who wrote each paragraph of your book, can track the promises your book makes to its reader, and can draw its records as pages you open in a browser.

### What this means for you

- **A measured record of who wrote what.** While the plugin is on, it keeps a provenance record for each chapter: for every paragraph, whether the assistant wrote it, you wrote it, or one of you edited the other's text. Run `ns-doctor --provenance` (or ask Claude to) for each chapter's shares. The numbers are a measured proxy for authorship, not ground truth, and every output says so first. The record starts at your next session; text written before then counts as `unknown`, not as yours.
- **A measured column in the disclosure draft.** `/nonfiction-studio:nfs-disclosure-report` now shows each chapter's measured shares beside its proposed category. The column helps you check your answer; it never changes the proposal.
- **Promises to the reader you can check.** A book can keep a promise ledger, `structure/promise-ledger.md`, and mark where each promise is made and paid with `[promise: PROM-nnnn]` and `[pays: PROM-nnnn]` anchors in the prose. `ns-claims --promises` reports which promises are paid, pending or unpaid. Run `/nonfiction-studio:nfs-promise-pass` to start a ledger: it proposes entries from your thesis and outline, records only the ones you accept, and asks before it places each anchor. The quality gate gains an eighth check, `promise_coverage`, which warns by default and appears only in a book that keeps a ledger.
- **Your book's state as pages.** `ns-status --html` draws the book board, `ns-claims --promises --html` the promise map, and `ns-doctor --provenance --html` the provenance view. Each is one HTML file with no script and no web address, and it makes no network request when opened. The command prints the page; you choose where to save it.
- **A guide to all of it.** [Keep track of your book](docs/guides/track-your-book.md) explains the gate, the promise ledger and the provenance record: what each is for, how to see it, how the pieces fit together, and how far to trust each one. Example pages are in `docs/examples/views/`.

To update an existing install, run `/plugin update nonfiction-studio@prisant-labs`. No book needs a migration step: a book without a ledger sees no change in its gate report, and a book's existing settings file needs no new entry. This is a MINOR release because it adds a skill, read-only CLI modes and a warn-only gate check, and changes nothing that already works.

### Install

```
/plugin marketplace add prisant-labs/agent-plugins
/plugin install nonfiction-studio@prisant-labs
```

The marketplace entry pins to `v0.7.0`.

### Surface support

Unchanged from 0.6.0: the Claude Code CLI is fully supported. Cowork and claude.ai chat cannot install the plugin as shipped, because it keeps executables in a top-level `bin/` folder.

### Known limitations

- The provenance record sees only writes the assistant makes through Claude Code's file tools while the plugin is on, and the changes you make between them. It cannot see text pasted in from an AI tool outside the plugin, a session without the plugin's hooks, or a shell command that does not name the chapters folder.
- The provenance folder keeps a copy of each chapter's prose. If you commit or share `_nonfiction-studio/`, your chapters go with it.
- A promise is paid when its `[pays:]` anchor comes after its `[promise:]` anchor. The ledger trusts the anchor: it cannot tell whether the passage you marked truly delivers. Book order is the order of chapter file names, so number chapters with leading zeros.
- A ledger entry's bullets must follow its heading directly. A blank line under the heading leaves the entry with no fields, and it is reported as invalid.
- In an adopted book, the gate checks promises only after `/nonfiction-studio:nfs-adopt structure`.
- An anchor that `nfs-promise-pass` inserts is logged in the AI-use log as an AI-assisted edit to that chapter, because the log records every chapter edit by the tool used. The provenance record is not affected.
- No Tier B eval case covers `nfs-promise-pass` or the HTML views. Tier A tests cover their contracts.
- Two accepted decision records are not yet built: the claim risk field (ADR-0031) and the typed attestations and permissions file of ADR-0032.
- Tier B (maintainer-run, model-integration CI) ran live from the maintainer's own `claude` login on a fresh clone of the release candidate, commit 2835223, not as a dispatched GitHub run. The integration run passed every assertion. The evals passed 23 of 24 graded dispatch cases (96%, threshold 70%). The one failure was an `nfs-outline` case with the `scope:thesis` argument, which should name `thesis-architect`: the model named `structure-architect` on its dispatch line, then described the thesis flow. A different `nfs-outline` case failed in a live run earlier the same day, so its hand-offs vary in this eval. This release does not change `nfs-outline`.
- Everything listed under 0.6.0's known limitations still applies.

## 0.6.0 - 2026-12-11

A feature release. The plugin can now draft the AI-use disclosure that Amazon KDP asks for, from the record it keeps of AI writing in your book.

### What this means for you

- **A draft AI disclosure, built from your book's own record.** Run `/nonfiction-studio:nfs-disclosure-report`. It reads the AI-use log, the record the plugin keeps of each AI write to a chapter, and proposes a category for every chapter: AI-generated, AI-assisted, or no AI content. A chapter the log never mentions gets no proposal, and you answer for it yourself.
- **Nothing is written until you confirm it.** You confirm or correct each chapter's category. You also answer three questions the log cannot: whether the book has AI-created images, AI translations, or AI-created text outside the chapters, such as a preface. Only then does the skill write `production/disclosure-report.md`.
- **It submits nothing.** The report is a draft for you to copy into the publisher's form, and it says that it is not legal advice. It writes no other file, and it never records a decision on your behalf.
- **You can read the log's summary yourself.** `ns-doctor --ai-use` lists the log's records by file, with the agents that made them, the proposed category, and how many chapters the log covers. It changes nothing.

To update an existing install, run `/plugin update nonfiction-studio@prisant-labs`. No book needs a migration step. This is a MINOR release because it adds a skill and a read-only CLI mode and changes nothing that already works.

### Install

```
/plugin marketplace add prisant-labs/agent-plugins
/plugin install nonfiction-studio@prisant-labs
```

The marketplace entry pins to `v0.6.0`.

### Surface support

Unchanged from 0.5.0: the Claude Code CLI is fully supported. Cowork and claude.ai chat cannot install the plugin as shipped, because it keeps executables in a top-level `bin/` folder.

### Known limitations

- The AI-use log records only writes to chapter files. AI text in front matter, back matter or notes is not logged, which is why the skill asks you about it.
- The proposed category comes from the kind of write, not from who wrote the words: writing a whole chapter file counts as AI-generated, and an edit counts as AI-assisted. An edit that inserts new AI prose is therefore proposed as assisted. Confirm each category against what you know.
- The report does not yet warn about research text that may expose an unpublished manuscript to an AI provider, because the log has no field that records web use.
- No Tier B eval case covers `nfs-disclosure-report`. Two live runs on a copy of the sample book tested it before it merged.
- Tier B (maintainer-run, model-integration CI) ran live from the maintainer's own `claude` login on the release candidate, not as a dispatched GitHub run. The integration run passed every assertion. The evals passed 23 of 24 graded dispatch cases (96%, threshold 70%). The one failure was an `nfs-draft` case that should name `line-editor` as the next agent; the model named `nfs-fact-check` instead. Three reruns of that eval file passed 3 of its 6 cases, so the `nfs-draft` hand-off to `line-editor` is unreliable in this eval. This release does not change `nfs-draft`.
- Everything listed under 0.5.0's known limitations still applies.

## 0.5.0 - 2026-12-09

A feature release. A chapter check can now go deeper: two reviewers explain your voice markers and look for places where the chapter disagrees with the rest of the book.

### What this means for you

- **A deeper chapter check, when you ask for it.** Run `/nonfiction-studio:nfs-check-chapter <chapter> deep`. The gate runs exactly as before and gives the same verdict. Then two reviewers run, one after the other, and their findings appear in a separate section.
- **`voice-guardian` explains your voice markers.** For each marker the gate flagged, it quotes the passage that drives it, names a likely cause and suggests a direction. It never scores the chapter.
- **`continuity-checker` reads across the book.** It looks for figures, timelines and cross-references in the chapter that disagree with your other chapters, and, when you track claims, claim wordings that disagree. The gate's own continuity engine cannot see these.
- **Your verdict is never changed by a reviewer.** Their findings are advice. Neither reviewer edits a chapter or your bible, and a hook stops both from writing anywhere but their own memory folder. No reviewer runs when the gate itself fails to run.
- **Reviewers remember your book.** Both keep project memory, so later runs can build on what earlier runs learned.
- **Agents now finish before the next step starts.** Every skill that hands work to an agent now waits for that agent to finish. Before this, Claude Code could start an agent in the background, so a skill could look for a draft, a report or a profile before the agent had written it.

Deep mode runs on Sonnet. Three live runs of the whole deep check on the sample book cost between $0.44 and $0.53 each.

To update an existing install, run `/plugin update nonfiction-studio@prisant-labs`. No book needs a migration step. A new book's config now routes `continuity-checker` to Sonnet, and an existing book that still says Haiku behaves the same, because nothing reads that key yet. This is a MINOR release because it adds two agents and a mode and changes nothing that already works.

### Install

```
/plugin marketplace add prisant-labs/agent-plugins
/plugin install nonfiction-studio@prisant-labs
```

The marketplace entry pins to `v0.5.0`.

### Surface support

Unchanged from 0.4.0: the Claude Code CLI is fully supported. Cowork and claude.ai chat cannot install the plugin as shipped, because it keeps executables in a top-level `bin/` folder.

### Known limitations

- No live run has yet taken one of deep mode's skip paths: a gate that fails to run, a book whose voice profile is not adopted, or a book with a single chapter. Tree tests cover each.
- The fix that makes skills wait for their agents was confirmed live in `nfs-check-chapter` only. The other skills use the same wording, but no live run has exercised it there.
- Tier B (maintainer-run, model-integration CI) ran live from the maintainer's own `claude` login on the release candidate, not as a dispatched GitHub run. The integration run passed every assertion. The evals passed 23 of 24 graded dispatch cases (96%, threshold 70%), including all four new deep-mode cases. The one failure was an `nfs-capture-voice` case whose answer named the skill instead of its agent; three reruns of that eval file passed all six cases.
- Everything listed under 0.4.0's known limitations still applies.

## 0.4.0 - 2026-12-07

A feature release. You can now ask for a developmental read of your whole book: an editor's read of how the book works from start to finish, not a check of one chapter.

### What this means for you

- **A whole-book read, in the order a reader meets it.** Run `/nonfiction-studio:nfs-read-through`. The skill works out your chapter order, counts the words, and shows you a reading plan. Nothing runs until you say yes.
- **A report on how the book reads.** The new `developmental-editor` agent reads every drafted chapter in order. For each chapter, the report says what the reader now knows, believes, expects and is still owed, and where the energy rises or sags. It names the first point where the book turns predictable. It lists Critical, Important and Minor findings, each tied to a file and line, each with what it costs the reader and a direction for fixing it.
- **Nothing in your book is edited.** The read never changes a chapter or your outline. A hook stops the agent from writing anywhere outside the plugin's state folder.
- **Every run keeps its own report.** Each report is saved as `read-through.md` in its own timestamped folder under the state folder, so you can compare a read before and after a revision.
- **Long books are read in sections.** Above 50,000 words of chapter text, the book is read in consecutive sections. Each section hands what the reader knows to the next, and a final pass merges the sections into one report.

The read runs on Opus and reads the whole book, so it is the most expensive run in the plugin. Two live runs on the sample book cost about $0.48 for a single read and about $1.14 for a read in sections; a full-length book costs more.

To update an existing install, run `/plugin update nonfiction-studio@prisant-labs`. No book needs a migration step. This is a MINOR release because it adds a skill and an agent and changes nothing that already works.

### Install

```
/plugin marketplace add prisant-labs/agent-plugins
/plugin install nonfiction-studio@prisant-labs
```

The marketplace entry pins to `v0.4.0`.

### Surface support

Unchanged from 0.3.1: the Claude Code CLI is fully supported. Cowork and claude.ai chat cannot install the plugin as shipped, because it keeps executables in a top-level `bin/` folder.

### Known limitations

- Claude Code 2.1.329 refuses some report file names when a subagent writes them. The report is named to avoid that, and if a write is still refused, the agent returns the report and the skill saves it unchanged. No live run has reached that fallback yet.
- The two live runs approved the reading plan in advance, so no live run has yet shown the skill stopping for your yes.
- Two runs over the same book can rate the same kind of problem at different tiers. Read the findings, not only the tier counts.
- Tier B (maintainer-run, model-integration CI) was not re-run for this release, and its two new eval cases have not run yet.
- Everything listed under 0.3.1's known limitations still applies.

### Known regressions

None.

## 0.3.1 - 2026-12-07

A fix release. The drafting partner no longer tells you to use a citation agent that does not exist. It now sends you to the skill that builds your endnotes and bibliography. The release also carries the decision record that plans the next set of agents.

### What this means for you

- **Ask for a formatted citation and you get a working next step.** When you asked `drafting-partner` to format a citation, it told you to invoke `citation-manager`. That agent was never shipped. It now tells you to run `/nonfiction-studio:nfs-build-apparatus`, which builds Chicago-style endnotes and a bibliography from your research ledger. The `research-librarian` reference page carried the same wrong hand-off and is corrected too.
- **The plan for the next agents is written down.** ADR-0027 (Wave 2 roster refresh) records which agents come next and how they will reach you: a deep mode of `nfs-check-chapter` that adds the voice and continuity reviewers, agents you build yourself living in your book's own `.claude/agents/` folder, and a revision pass that proposes changes instead of rewriting a chapter. Nothing in it is built yet, so nothing you use changes.

To update an existing install, run `/plugin update nonfiction-studio@prisant-labs`. No book needs a migration step. This is a PATCH release because it fixes agent instructions and adds a decision record; no command, flag or file format changed.

### Install

```
/plugin marketplace add prisant-labs/agent-plugins
/plugin install nonfiction-studio@prisant-labs
```

The marketplace entry pins to `v0.3.1`.

### Surface support

Unchanged from 0.3.0: the Claude Code CLI is fully supported. Cowork and claude.ai chat cannot install the plugin as shipped, because it keeps executables in a top-level `bin/` folder.

### Known limitations

- The fix changes agent instructions only. A text test checks the new wording; no live drafting session has shown the agent following it.
- Tier B (maintainer-run, model-integration CI) was not re-run for this release. The last live run was on the 0.3.0 release candidate.
- Everything listed under 0.3.0's known limitations still applies.

### Known regressions

None.

## 0.3.0 - 2026-12-04

A feature release. Two guides take a new or an existing book from install to a first checked chapter. `ns-status` and the status line show progress and gate history as small glyphs. The per-chapter quality check can now find a name capitalized two ways across chapters. A session started from a checkout of the plugin now runs that checkout's own tools.

### What this means for you

- **Two guides walk you through a book.** `docs/guides/start-a-new-book.md` goes from an idea with no files to a first drafted, fact-checked and gated chapter, and on to a normal writing session. `docs/guides/bring-an-existing-book.md` covers adopting a manuscript you already have, what adoption writes and never touches, and what an adopted book does not get yet.
- **`ns-status` shows each chapter's history at a glance.** The Markdown board has two new last columns. History shows one verdict glyph per saved gate report, oldest first, and Trend shows a voice-drift sparkline over the same reports. A bar under the table shows how many chapters are final. The status line gains a `final` bar too. Both tools take a new `--ascii` flag for terminals that cannot draw the Unicode glyphs. The `--json` output is unchanged, so `nfs-status-dashboard`, which reads it, does not show the glyphs yet.
- **The per-chapter check can now find a continuity problem.** The continuity check looks for a name capitalized differently in two chapters, such as "personal learning network" and "Personal Learning Network". When you checked one chapter, which is what `nfs-check-chapter` does, it read only that chapter, so it could never find one. It now reads the whole book and reports the mismatches in terms your chapter uses. The check warns by default, so a chapter that passed before may now show a continuity warning. Make the forms agree in whichever chapter is wrong. If you set the continuity check to `block` in your config, `nfs-check-chapter` can now block a chapter for this. That is a check that used to miss a real problem starting to catch it, so it needs no migration step.
- **A path given to `--chapter` gets a clear error.** The tools take a chapter slug, such as `02-finding-your-network`. A path such as `chapters/02-finding-your-network.md` used to print a confusing doubled path. It now says the tool wants a slug, and names the slug to use.
- **A session started with `--plugin-dir` runs that copy's tools.** This mostly matters if you test the plugin from a checkout. On a machine that also had an installed copy, the skills ran the installed copy's command-line tools. They now try the running copy first and fall back to the installed one only when the running copy cannot be confirmed.
- **The fact-check skill keeps cache resets out of its brief.** `nfs-fact-check` Step 4 now instructs the main loop not to tell the fact-checker to re-verify claims it has already cached. Claims a corrected source reopens, and EV IDs you name, are still checked again.

To update an existing install, run `/plugin update nonfiction-studio@prisant-labs`. No book needs a migration step. This is a MINOR release because `ns-status` and `ns-statusline` gained the `--ascii` flag; see MIGRATION.md.

### Install

```
/plugin marketplace add prisant-labs/agent-plugins
/plugin install nonfiction-studio@prisant-labs
```

The marketplace entry pins to `v0.3.0`.

### Surface support

| Surface | Tested depth |
|---|---|
| Claude Code CLI | Full: exercised end to end by keyless Tier A CI on Ubuntu and Windows, plus a live Tier B run on the release candidate |
| Cowork | Not installable as shipped. Claude's [plugin platform-support page](https://claude.com/docs/plugins/platform-support) says Cowork refuses a plugin that keeps executables in a top-level `bin/` folder, and this plugin keeps its CLIs there. Since Claude Code 2.1.337, `claude plugin validate` reports the same limit as a warning. No upload has confirmed it yet |
| claude.ai chat | Not installable as shipped, for the same `bin/` reason |

### Known limitations

- The `nfs-fact-check` brief change is an agent instruction. It was checked by a text test, not by a live fact-checking run.
- The continuity check compares surface forms of the same words. It does not catch a name changed to a different spelling, such as a typo that swaps letters.
- `nfs-status-dashboard` does not show the new glyphs, because it reads `ns-status --json`, which is unchanged.
- An adopted book still cannot adopt its claims. Until it can, claim coverage skips in an adopted book.
- Cowork and chat cannot install the plugin as shipped, as the table says. Whether to move the CLIs out of the top-level `bin/` folder is an open decision, tracked with [ADR-0002](https://github.com/prisant-labs/nonfiction-studio/blob/v0.3.0/docs/adr/ADR-0002-cowork-hook-execution.md) (Cowork hook execution).
- Tier B (maintainer-run, model-integration CI) ran live on 2026-12-04 on commit `ad37768`, which holds the same code as this release apart from the version stamp, from the maintainer's own Claude Code login rather than a GitHub runner, under the isolated harness of [ADR-0018](https://github.com/prisant-labs/nonfiction-studio/blob/v0.3.0/docs/adr/ADR-0018-tier-b-eval-harness-contract.md) (Tier B eval harness contract). The integration flow passed. The eval dispatch-accuracy step passed 17 of 18 chain cases (94%) on `claude-haiku-5-5`, against a 70% threshold. The one miss is an `nfs-draft` to `line-editor` case. [Issue #5](https://github.com/prisant-labs/nonfiction-studio/issues/5) stays open.
- This is a pre-1.0 release: breaking changes to a book's own schema are possible in a future version. See [MIGRATION.md](https://github.com/prisant-labs/nonfiction-studio/blob/v0.3.0/MIGRATION.md) for what counts as a breaking change and how compatibility is handled.

### Known regressions

None.

## 0.2.4 - 2026-11-30

A fix release about claims and their sources. The gate now notices a claim whose source record is gone, a corrected source stops reopening its claims at every session, and the README says plainly what a verified claim does not survive.

### What this means for you

- **A claim whose source record was deleted no longer passes silently.** If a source is removed from `research/sources.md` while claims in a chapter still cite it, the quality gate now warns. The warning names the missing source, the evidence entries that cite it, and the line of each claim marker in the chapter. To clear it, restore the source record or have the research librarian register the source again, then run `nfs-fact-check`. The warning never blocks, even in block mode, and it does not change the coverage figure. `ns-doctor` already reported this case; the gate now uses the same check.
- **A corrected source reopens its claims once.** When the research librarian corrected a source, the fact-checker reset every claim that cited it at the start of every session, so a claim it had just re-verified was reopened the next time. Now the librarian dates each correction, and the fact-checker remembers which correction it checked each claim against. A claim is reopened once per correction. The fact-check report also lists claims it reopened in other chapters, so you know which chapters to check next.
- **You can ask for a cached claim to be checked again.** The fact-checker skips a claim it has already verified. After you reword a checked claim, run `nfs-fact-check` on its chapter and name the claim's EV ID, and the agent verifies it again.
- **The README says what a verified claim does not survive.** A claim stays verified after you reword its sentence, edit its ledger entry, or move its marker. "What the gate does not check" now says so, and says how to have the claim checked again.
- **Agent descriptions name the skills that actually call them.** All eight still used skill names from before the `nfs-` rename. The model reads these descriptions when it picks a component, so the current names should help it pick the right one, though the evals showed no measurable change.

To update an existing install, run `/plugin update nonfiction-studio@prisant-labs`. No book needs a migration step. A book whose source records carry an older, undated `change-note` keeps working: the fact-checker treats that note's text as the correction until the note is replaced.

### Install

```
/plugin marketplace add prisant-labs/agent-plugins
/plugin install nonfiction-studio@prisant-labs
```

The marketplace entry pins to `v0.2.4`.

### Surface support

| Surface | Tested depth |
|---|---|
| Claude Code CLI | Full: exercised end to end by keyless Tier A CI on Ubuntu and Windows, plus a live Tier B run on the release candidate |
| Cowork | Not installable as shipped. Claude's [plugin platform-support page](https://claude.com/docs/plugins/platform-support) says Cowork refuses a plugin that keeps executables in a top-level `bin/` folder, and this plugin keeps its CLIs there. No upload has confirmed it yet |
| claude.ai chat | Not installable as shipped, for the same `bin/` reason |

### Known limitations

- The fact-checker and research-librarian changes are agent instructions. No live fact-checking run has shown an agent following them, and no deterministic test can, because the cache is the agent's own memory. [ADR-0022](https://github.com/prisant-labs/nonfiction-studio/blob/v0.2.4/docs/adr/ADR-0022-source-correction-lifecycle.md) (source correction lifecycle) records the design.
- Nothing detects a reworded claim. The gate still trusts a claim's status in the ledger, so a verified claim stays verified after its sentence changes. Naming the EV ID for a re-check is a manual step.
- An adopted book still cannot adopt its claims. Until it can, claim coverage, including the unmarked and missing-source checks, skips in an adopted book.
- Cowork and chat cannot install the plugin as shipped, as the table says. Whether to move the CLIs out of the top-level `bin/` folder is an open decision, tracked with [ADR-0002](https://github.com/prisant-labs/nonfiction-studio/blob/v0.2.4/docs/adr/ADR-0002-cowork-hook-execution.md) (Cowork hook execution).
- Tier B (maintainer-run, model-integration CI) ran live on this release's candidate commit on 2026-11-26, from the maintainer's own Claude Code login rather than a GitHub runner, under the isolated harness of [ADR-0018](https://github.com/prisant-labs/nonfiction-studio/blob/v0.2.4/docs/adr/ADR-0018-tier-b-eval-harness-contract.md) (Tier B eval harness contract). The integration flow passed. The eval dispatch-accuracy step passed 15 of 18 chain cases (83%) on `claude-haiku-5-5`, against a 70% threshold. The eval prompt changed on 2026-11-25 to name the component that is already running, so this figure is not comparable with the 0.2.2 and 0.2.3 runs. Two of the three misses are `nfs-outline` cases, where the model named the other architect agent. The third is an `nfs-draft` to `line-editor` case, where it named `fact-checker`. [Issue #5](https://github.com/prisant-labs/nonfiction-studio/issues/5) stays open.
- This is a pre-1.0 release: breaking changes to a book's own schema are possible in a future version. See [MIGRATION.md](https://github.com/prisant-labs/nonfiction-studio/blob/v0.2.4/MIGRATION.md) for what counts as a breaking change and how compatibility is handled.

### Known regressions

None.

## 0.2.3 - 2026-11-24

A small fix release. The quality gate no longer reports a pass for a chapter it could not find.

### What this means for you

- **A mistyped chapter name is an error, not a pass.** `ns-gate --chapter=<name>` with a name that matches no chapter file used to report a pass and save a gate report, even in block mode, because there was nothing to check. It now stops with `chapter not found` and the path it looked for, and saves no report. The other tools that take `--chapter` already behaved this way. Gating the whole book is unchanged, and so is the check that runs at the end of each turn.
- **The `ns-gate` reference page no longer describes a thesis check that does not run.** That check was removed in 0.2.1, and one sentence still described it.

To update an existing install, run `/plugin update nonfiction-studio@prisant-labs`. No book needs a migration step. A script that called `ns-gate --chapter` with a name that does not exist now sees exit code 2, which the reference page already listed as the code for an argument error.

### Install

```
/plugin marketplace add prisant-labs/agent-plugins
/plugin install nonfiction-studio@prisant-labs
```

The marketplace entry pins to `v0.2.3`.

### Surface support

| Surface | Tested depth |
|---|---|
| Claude Code CLI | Full: exercised end to end by keyless Tier A CI on Ubuntu and Windows, plus a live Tier B run on the release candidate |
| Cowork | Not installable as shipped. Claude's [plugin platform-support page](https://claude.com/docs/plugins/platform-support) says Cowork refuses a plugin that keeps executables in a top-level `bin/` folder, and this plugin keeps its CLIs there. No upload has confirmed it yet |
| claude.ai chat | Not installable as shipped, for the same `bin/` reason |

### Known limitations

- An adopted book still cannot adopt its claims. Until it can, claim coverage, including the unmarked check from 0.2.2, skips in an adopted book.
- Cowork and chat cannot install the plugin as shipped, as the table says. Whether to move the CLIs out of the top-level `bin/` folder is an open decision, tracked with [ADR-0002](https://github.com/prisant-labs/nonfiction-studio/blob/v0.2.3/docs/adr/ADR-0002-cowork-hook-execution.md) (Cowork hook execution).
- Tier B (maintainer-run, model-integration CI) ran live on this release's candidate commit on 2026-11-24, from the maintainer's own Claude Code login rather than a GitHub runner, under the isolated harness of [ADR-0018](https://github.com/prisant-labs/nonfiction-studio/blob/v0.2.3/docs/adr/ADR-0018-tier-b-eval-harness-contract.md) (Tier B eval harness contract). The integration flow passed. The eval dispatch-accuracy step ran twice: 14 of 18 chain cases (78%), then 11 of 18 (61%), against a 70% threshold, so the second run was red. This is the same pattern 0.2.2 disclosed. In 8 of the 11 misses, the model named the component that hands off instead of the one it hands off to. In the other 3, all in the `nfs-draft` to `line-editor` cases, it named `fact-checker` instead. Since 0.2.2, no skill or agent description, eval case or eval script has changed; only `bin/ns-gate` and documentation have. Fixing the eval step's grading of that handoff is open work, and [issue #5](https://github.com/prisant-labs/nonfiction-studio/issues/5) stays open.
- This is a pre-1.0 release: breaking changes to a book's own schema are possible in a future version. See [MIGRATION.md](https://github.com/prisant-labs/nonfiction-studio/blob/v0.2.3/MIGRATION.md) for what counts as a breaking change and how compatibility is handled.

### Known regressions

None.

## 0.2.2 - 2026-11-17

A fix release about honest reporting. A chapter with no claim markers no longer scores 100 percent, and the documentation now says what the quality gate does and does not check.

### What this means for you

- **A chapter with no claim markers is reported as unmarked.** Before this release, a chapter of factual prose with no `[claim: ...]`, `[UNVERIFIED]` or `[SOURCE-UNVERIFIABLE]` markers passed claim coverage at 100 percent, even in block mode. Now a chapter with no markers and at least 200 words of prose gets an `unmarked` warning from the gate, `ns-claims` and the status board. The warning never blocks, in any gate mode. Open markers still block as before.
- **You can clear the warning for a chapter that makes no factual claims.** Add an entry to `context/decisions.md` with `actor: author`, a decision that says the chapter makes "no factual claims", and the chapter named in `links`. The [decisions format page](https://github.com/prisant-labs/nonfiction-studio/blob/v0.2.2/docs/formats/decisions.md) shows the shape.
- **`nfs-fact-check` works on a chapter with open claims.** Its instructions told Claude to halt whenever `ns-claims` exited non-zero, and `ns-claims` exits 1 whenever a chapter has open claims, which is exactly what a fact-check is for. It now halts only on an operational error.
- **The README says what the gate does not check.** A new section names four limits: claims nobody marked, whether a source actually supports its claim, the default `warn` gate mode, and who wrote an attestation. The check table is corrected, and the README and privacy page now say that Anthropic processes the text Claude reads.

To update an existing install, run `/plugin update nonfiction-studio@prisant-labs`. No book needs a migration step. Scripts that read `ns-claims --json` see new fields (`unmarked`, `proseWords` and `unmarkedChapters`) and can ignore them; the exit code is unchanged.

### Install

```
/plugin marketplace add prisant-labs/agent-plugins
/plugin install nonfiction-studio@prisant-labs
```

The marketplace entry pins to `v0.2.2`.

### Surface support

| Surface | Tested depth |
|---|---|
| Claude Code CLI | Full: exercised end to end by keyless Tier A CI on Ubuntu and Windows, plus a live Tier B run on the release candidate |
| Cowork | Not installable as shipped. Claude's [plugin platform-support page](https://claude.com/docs/plugins/platform-support) says Cowork refuses a plugin that keeps executables in a top-level `bin/` folder, and this plugin keeps its CLIs there. No upload has confirmed it yet |
| claude.ai chat | Not installable as shipped, for the same `bin/` reason |

### Known limitations

- The unmarked check only notices a chapter with no markers at all. A chapter with one marker and many unmarked claims still reports its coverage over the markers it has. The 200-word floor is a fixed, uncalibrated constant. See [ADR-0020](https://github.com/prisant-labs/nonfiction-studio/blob/v0.2.2/docs/adr/ADR-0020-zero-marker-guard.md) (zero-marker guard).
- An adopted book still cannot adopt its claims. Until it can, claim coverage, and with it the unmarked check, skips in an adopted book.
- Cowork and chat cannot install the plugin as shipped, as the table says. Whether to move the CLIs out of the top-level `bin/` folder is an open decision, tracked with [ADR-0002](https://github.com/prisant-labs/nonfiction-studio/blob/v0.2.2/docs/adr/ADR-0002-cowork-hook-execution.md) (Cowork hook execution).
- Tier B (maintainer-run, model-integration CI) ran live twice on this release's candidate commit on 2026-11-17, from the maintainer's own Claude Code login rather than a GitHub runner, under the isolated harness of [ADR-0018](https://github.com/prisant-labs/nonfiction-studio/blob/v0.2.2/docs/adr/ADR-0018-tier-b-eval-harness-contract.md) (Tier B eval harness contract). The integration flow passed. The eval dispatch-accuracy step scored 15 of 18 chain cases (83%) on the first run and 12 of 18 (67%) on the second, against a 70% threshold, so the second run was red. 0.2.1 scored 18 of 18. Different cases failed in each run. In 8 of the 9 misses, the model named the skill that hands off instead of the agent it hands off to. No skill or agent description, eval case or eval script changed since 0.2.1, so the drop points to the grader's handling of that caller-and-callee ambiguity on the small model it uses, not to a routing regression. Two runs cannot prove that. [Issue #5](https://github.com/prisant-labs/nonfiction-studio/issues/5) stays open, and the eval step needs work before it can tell the two apart.
- This is a pre-1.0 release: breaking changes to a book's own schema are possible in a future version. See [MIGRATION.md](https://github.com/prisant-labs/nonfiction-studio/blob/v0.2.2/MIGRATION.md) for what counts as a breaking change and how compatibility is handled.

### Known regressions

None.

## 0.2.1 - 2026-10-16

A fix release. The plugin's Stop hook no longer sends Claude back to work at the end of every turn. Update now if you run any earlier version.

### What this means for you

- **Claude ends its turn normally again.** Every earlier release, 0.1.0 through 0.2.0, shipped a thesis-alignment check on the Stop hook. With current Claude Code, that check sent Claude back to work at the end of each turn, up to nine times in a row, in any session that loaded the plugin. It never received your thesis, so its verdicts carried no information. It is removed, and every other check runs as before.
- **No thesis-alignment judgment runs in this version.** The `thesis_alignment` setting in your book's `config.json` stays valid and changes nothing. `nfs-check-chapter` says plainly that its verdict is the deterministic gate alone.
- **Asking to capture your voice from samples reaches the right helper.** `nfs-capture-voice` told Claude that it hands off to the voice-capture agent only when you have no samples, so a request that came with samples could be routed elsewhere. Its description now matches what it does.
- **The interviewer agent's description is accurate.** It said the interviewer builds the book's folders itself; `nfs-new-book` does that, as before. Nothing about the interview changes.

To update an existing install, run `/plugin update nonfiction-studio@prisant-labs`. No book needs a migration step.

### Install

```
/plugin marketplace add prisant-labs/agent-plugins
/plugin install nonfiction-studio@prisant-labs
```

The marketplace entry pins to `v0.2.1`.

### Surface support

| Surface | Tested depth |
|---|---|
| Claude Code CLI | Full: exercised end to end by keyless Tier A CI on Ubuntu and Windows, plus a live Tier B run on the release candidate |
| Cowork | Not installable as shipped. Claude's [plugin platform-support page](https://claude.com/docs/plugins/platform-support) says Cowork refuses a plugin that keeps executables in a top-level `bin/` folder, and this plugin keeps its CLIs there. No upload has confirmed it yet. This corrects the 0.2.0 notes below, which said Cowork was expected to work |
| claude.ai chat | Not installable as shipped, for the same `bin/` reason. This corrects the 0.2.0 notes below, which said chat supports the skills |

### Known limitations

- Cowork and chat cannot install the plugin as shipped, as the table says. Whether to move the CLIs out of the top-level `bin/` folder is an open decision, tracked with [ADR-0002](https://github.com/prisant-labs/nonfiction-studio/blob/v0.2.1/docs/adr/ADR-0002-cowork-hook-execution.md) (Cowork hook execution).
- An adopted book still cannot adopt its claims. Until it can, claim coverage, fact-checking, the back-matter apparatus and agent drafting stay unavailable in an adopted book.
- Tier B (maintainer-run, model-integration CI) ran live on this release's candidate commit on 2026-10-16, from the maintainer's own Claude Code login rather than a GitHub runner, under the isolated harness of [ADR-0018](https://github.com/prisant-labs/nonfiction-studio/blob/v0.2.1/docs/adr/ADR-0018-tier-b-eval-harness-contract.md) (Tier B eval harness contract). The integration flow passed. The eval dispatch-accuracy step scored 18 of 18 chain cases (100%) against its 70% threshold. It no longer grades the 16 hook cases, because Claude Code fires hooks itself. That fixes the harness gap behind the red eval step in 0.2.0; [issue #5](https://github.com/prisant-labs/nonfiction-studio/issues/5) stays open until a run dispatched on GitHub confirms it.
- This is a pre-1.0 release: breaking changes to a book's own schema are possible in a future version. See [MIGRATION.md](https://github.com/prisant-labs/nonfiction-studio/blob/v0.2.1/MIGRATION.md) for what counts as a breaking change and how compatibility is handled.

### Known regressions

None.

## 0.2.0 - 2026-10-13

You can now bring in a book you already started, and each book's records move to a visible folder. The folder move is a breaking change for a book created by 0.1.x, and one command fixes it.

### What this means for you

- **Breaking: a book created by 0.1.x needs one command after the update.** The plugin now keeps a book's records in a visible `_nonfiction-studio/` folder instead of the hidden `.studio/` folder. Nothing is deleted or rewritten, but the plugin no longer finds `.studio/` by itself. Every skill, CLI and session-start message stops and names the fix: run `/nonfiction-studio:nfs-doctor migrate`. It asks before it writes anything. It either renames the folder, using `git mv` inside a git repository, or keeps the old name and records it in a new `nonfiction-studio.json` file at the book root. Commit the result. See the [state-folder note in MIGRATION.md](https://github.com/prisant-labs/nonfiction-studio/blob/v0.2.0/MIGRATION.md) for details.
- **You can adopt a manuscript you already have.** Run `/nonfiction-studio:nfs-adopt` in the book's folder. It shows what it will add and writes only after you say yes. It adds the state folder and a pointer to your own chapters folder, and it never changes a file you wrote. Word counts, chapter snapshots, the AI-use log, the status board and the gate's prose checks work at once. Your chapter files keep their own names.
- **You adopt the rest of the workflow one element at a time.** `nfs-adopt style`, `nfs-adopt brief` and `nfs-adopt structure` each take on one more element and hand off to the matching skill. A skill that needs an element you have not adopted stops before it writes and names the command that adopts it.
- **`nfs-new-book` no longer creates an empty project beside your manuscript.** In a folder that already holds Markdown writing, it stops, writes nothing, and points you to `nfs-adopt`. `nfs-start` offers adoption first in such a folder.
- **Working notes at the end of a chapter can stay out of the counts.** If your chapter files end with planning material under a fixed heading, set `"prose": {"ends_at_heading": "..."}` in the state folder's `config.json`. Everything from that heading down is then never counted, scored or scanned.
- **Each skill now shows its own version.** Every skill carries a version number and a `HISTORY.md` file that says what changed in it, so you can see which skills this release touched.
- **Fixes.** Hooks now work when the plugin is installed under a path that contains a space. `nfs-doctor` no longer reports every chapter snapshot as badly named. Saving or gating one chapter no longer deletes another chapter's snapshots or gate reports when one chapter's name begins with the other's, such as `ch01` and `ch01.x`.

To update an existing install, run `/plugin update nonfiction-studio@prisant-labs`.

### Install

```
/plugin marketplace add prisant-labs/agent-plugins
/plugin install nonfiction-studio@prisant-labs
```

The marketplace entry pins to `v0.2.0`.

### Surface support

| Surface | Tested depth |
|---|---|
| Claude Code CLI | Full: exercised end to end by keyless Tier A CI on Ubuntu and Windows, including the existing-writing guard's tests under Git Bash on Windows |
| Cowork | Expected to work the same way, but unverified; treat as "should work," not "proven to work" (see [ADR-0002](https://github.com/prisant-labs/nonfiction-studio/blob/v0.2.0/docs/adr/ADR-0002-cowork-hook-execution.md), Cowork hook execution) |
| claude.ai chat | Skills only: hooks do not fire on chat, so the quality gate does not run automatically; run `/nonfiction-studio:nfs-check-chapter` yourself for a verdict |

### Known limitations

- Cowork is expected to work the same way as the Claude Code CLI but is unverified: the Cowork hook-execution spike named above has not run yet.
- An adopted book cannot adopt its claims yet. Until it can, claim coverage, fact-checking, the back-matter apparatus and agent drafting stay unavailable in an adopted book, and the gate skips its claim checks there.
- Tier B (maintainer-run, model-integration CI) ran live on this release's candidate commit on 2026-10-13. It ran from the maintainer's own Claude Code login, not on a GitHub runner. The integration flow passed. The eval dispatch-accuracy step scored 11 of 34 cases (32%) against a 70% threshold, so that step finished red. This is the eval-harness limitation tracked in [issue #5](https://github.com/prisant-labs/nonfiction-studio/issues/5), not a product regression. All 16 hook cases expect an event name, but Claude Code runs hooks itself, and no model dispatches them. Three chain answers named the right agent but added reasoning on the same line, which the grader rejects. As for 0.1.0, the maintainer treats that step as advisory for this release.
- This is a pre-1.0 release: breaking changes to a book's own schema are possible in a future version. See [MIGRATION.md](https://github.com/prisant-labs/nonfiction-studio/blob/v0.2.0/MIGRATION.md) for what counts as a breaking change and how compatibility is handled.

### Known regressions

None.

## 0.1.1 - 2026-09-24

A hotfix for marketplace installs: skills that shell out to a CLI could not find it.

### What this means for you

- If you installed 0.1.0 from the marketplace, skills such as `nfs-quick-scan` and `nfs-tour` did not ask for help - they resolved a real but wrong directory (one level above the actual install) and then failed with a Node "Cannot find module .../nonfiction-studio/bin/ns-..." error partway through, or, for `nfs-tour`, could not find `examples/sample-book`. Update to 0.1.1 with `/plugin update nonfiction-studio@prisant-labs` and this goes away. A dev-mode checkout (running the plugin from a cloned repository) was never affected.
- No project files, book bibles, or `.studio/` state are touched by this update; it changes only how the plugin locates its own installed files.

### Install

```
/plugin marketplace add prisant-labs/agent-plugins
/plugin install nonfiction-studio@prisant-labs
```

The marketplace entry pins to `v0.1.1`.

### Surface support

| Surface | Tested depth |
|---|---|
| Claude Code CLI | Full: exercised end to end by keyless Tier A CI on Ubuntu and Windows |
| Cowork | Expected to work the same way, but unverified; treat as "should work," not "proven to work" (see [ADR-0002](https://github.com/prisant-labs/nonfiction-studio/blob/v0.1.1/docs/adr/ADR-0002-cowork-hook-execution.md), Cowork hook execution) |
| claude.ai chat | Skills only: hooks do not fire on chat, so the quality gate does not run automatically; run `/nonfiction-studio:nfs-check-chapter` yourself for a verdict |

### Known limitations

- Cowork is expected to work the same way as the Claude Code CLI but is unverified: the Cowork hook-execution spike named above has not run yet.
- This is a pre-1.0 release: breaking changes to a book's own schema are possible in a future version. See [MIGRATION.md](https://github.com/prisant-labs/nonfiction-studio/blob/v0.1.1/MIGRATION.md) for what counts as a breaking change and how compatibility is handled.

### Known regressions

None.

## 0.1.0 - 2026-09-23

The first public release of Nonfiction Studio: a governed, Claude Code-native workflow that takes a non-fiction book from intake interview through drafted chapters to a fact-checked, gate-passed manuscript with full back matter.

### What this means for you

- A guided front door (`/nonfiction-studio:nfs-start`) that routes to the right step, plus a five-minute first look via the quick-scan and tour skills, with no project setup required.
- A real intake interview that captures your book's thesis, audience, and voice, and a measured voice baseline captured from your own writing rather than assumed.
- An outline step, research that builds an evidence ledger instead of a loose "sources" list, and drafting where every factual claim is anchored to that ledger or tagged `[UNVERIFIED]`.
- An adversarial fact-check pass and a deterministic quality gate that decides what counts as done, plus a status board showing chapter progress, open claims, and gate state at a glance.
- Back-matter generation - endnotes, bibliography, index candidates - built directly from the evidence ledger.
- Write-scope containment that keeps every write inside your book's folder and keeps each writing agent (research, thesis, structure, drafting, line editing) inside its own folders, an untrusted-fetch envelope marking fetched web content as data rather than instructions, an AI-use disclosure log recording which agent wrote what, per-project settings (`.claude/nonfiction-studio.local.md`) to tune the quality gate, and two optional output styles (`manuscript`, `review`).

### Install

```
/plugin marketplace add prisant-labs/agent-plugins
/plugin install nonfiction-studio@prisant-labs
```

The marketplace entry pins to `v0.1.0`.

### Surface support

| Surface | Tested depth |
|---|---|
| Claude Code CLI | Full: exercised end to end by keyless Tier A CI on Ubuntu and Windows |
| Cowork | Expected to work the same way, but unverified; treat as "should work," not "proven to work" (see [ADR-0002](https://github.com/prisant-labs/nonfiction-studio/blob/v0.1.0/docs/adr/ADR-0002-cowork-hook-execution.md), Cowork hook execution) |
| claude.ai chat | Skills only: hooks do not fire on chat, so the quality gate does not run automatically; run `/nonfiction-studio:nfs-check-chapter` yourself for a verdict |

### Known limitations

- Cowork is expected to work the same way as the Claude Code CLI but is unverified: the Cowork hook-execution spike named above has not run yet.
- Tier B (maintainer-run, model-integration CI) had its first live run on 2026-09-23. The integration flow passed on GitHub; the eval dispatch-accuracy step scored 16 of 34 cases (47%) against a 70% pass threshold, so that step, and with it the Tier B run, finished red. This is a known limitation of the eval harness, not a product regression: the harness does not load the plugin, grades hook evals as though a model had dispatched the hooks itself, and applies a 60-second timeout. The maintainer chose to treat that step as advisory for this release and to disclose it here rather than hold the release; a harness fix is planned for after this release.
- This is a pre-1.0 release: breaking changes to a book's own schema are possible in a future version. See [MIGRATION.md](https://github.com/prisant-labs/nonfiction-studio/blob/v0.1.0/MIGRATION.md) for what counts as a breaking change and how compatibility is handled.

### Known regressions

None.
