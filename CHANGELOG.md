# Changelog

All notable changes to Nonfiction Studio are documented in this file. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); this project uses [Semantic Versioning](https://semver.org/) once a version is tagged. See `MIGRATION.md` for what counts as a breaking change to a book already in progress, and `RELEASE-NOTES.md` for curated, user-facing summaries of each release.

This file is written from the commit history of the branch it ships from, not from a plan or a roadmap: an entry here means the change actually landed, not that it was intended.

## Unreleased

## [0.9.1] - 2026-12-25

### Changed

- **The license names Prisant Labs as the copyright holder.** `LICENSE` and the README's license line changed. The license is still MIT.
- **The Tier B eval prompt asks for reasoning before the answer (ADR-0018, Tier B eval harness contract, note of 2026-12-22).** `scripts/run-evals.mjs` now asks the model for one sentence of reasoning first and the `DISPATCH:` line after it, where it used to ask for the `DISPATCH:` line first. In nine runs on 2026-12-22, 7 of 14 misses named a wrong component on the `DISPATCH:` line and the right one in the reasoning after it. The grader is unchanged. The first `nfs-check-chapter -> continuity-checker` case now says that `voice-guardian` has already returned, because deep mode dispatches both agents and the old text allowed either answer. Pass rates before this change are not comparable with later ones.

### Removed

- **The plugin no longer declares a quality tier.** The `tier` field is gone from `library.json`, from the header of each of the 11 agents, and from the agent template under `templates/agent-template/`. The README no longer shows a tier badge. CI still runs the bundled copy of the agent-skills-toolkit with the same profile (`plain-plugin`), the same `askit.config.json`, and the same Standard 0.12 declaration. Skills behave the same, and no skill file changed.

## [0.9.0] - 2026-12-22

### Added

- **ADR-0036 (publish readiness and the `risk-by` field), accepted.** A decision record, built by the three entries after it. It records the maintainer's 2026-12-22 walk rulings. A new `nfs-publish-readiness` skill runs the pre-publication checklist without an agent, reading its facts from a read-only `ns-doctor --publish-readiness` mode. The permissions section clears only when the author has attested the review and no entry is still open. A disclosure stance dated before the disclosure report is reported as stale. The final-pass section writes nothing. Evidence entries gain an optional `risk-by` field, and the doctor's `routine` finding keys on it, falling back to `added-by`. `routine_mode` stays limited to `warn` and `block`. ADR-0030 (disclosure report) and ADR-0031 (claim risk field) carry dated notes pointing at the new record.
- **The `risk-by` field (ADR-0036, publish readiness and risk-by, Decision 8).** An evidence-log entry may carry an optional `risk-by` line, after `risk`, that names who set the risk value: `author`, or the agent that set it. `ns-doctor`'s `ev-risk.routine-not-author` finding now reads `risk-by`, and reads `added-by` only when `risk-by` is absent or blank, so a book that never writes the field sees no change. An author who marks an entry an agent logged as `routine` can now clear the finding honestly by adding `- risk-by: author`, without editing `added-by`. `research-librarian` and `fact-checker` write `risk-by` with their own name whenever they set or raise `risk`. The gate and `ns-claims --by-risk` do not read the field. `nfs-doctor` 0.5.0 gives the new hint. The parser reads `risk-by` as a known field.
- **`ns-doctor --publish-readiness` (ADR-0036, publish readiness and risk-by, Decisions 1-6).** A read-only mode that reports four sections of the pre-publication review, each `clear` or `open` with sorted reason codes: the AI-use disclosure, permissions, sensitivity, and the final pass. The disclosure section clears when `production/disclosure-report.md` exists and the author's newest `disclosure-stance` entry in `context/decisions.md` is dated on or after the report's `Prepared` date; it compares dates only, never file times. The permissions section clears only when no entry in `research/permissions.md` is `needed` or `requested`, no entry is malformed, and the author has a `permissions-reviewed` entry. It lists every entry with its `added-by`, and it lists a `quoted-material` evidence entry that no permissions entry links as one that may need an entry, which never opens the section. The sensitivity section clears on the author's `sensitivity-reviewed` entry and always reports that no sensitivity reader has run. The final-pass section lists every chapter in `_nonfiction-studio/progress.json` with its status, stays open while any chapter is not `final`, and says for each one whether a `final-pass` attestation already makes it eligible. Only an entry with `actor: author` and the section's exact `kind` counts. Decisions are read only once `brief` is adopted, and the permissions log only once `claims` is. The mode writes nothing, prints JSON with `--json` and text otherwise, both byte-identical across runs, and exits 0 whatever the sections say, or 2 outside a book. `--html` stays limited to `--provenance`.
- **`nfs-publish-readiness` 0.1.0, the pre-publication checklist (ADR-0036, publish readiness and risk-by).** A new skill that invokes no agent. It reads `ns-doctor --publish-readiness`, explains each open section in plain words, and offers the author's sign-off for each one as a dated `disclosure-stance`, `permissions-reviewed` or `sensitivity-reviewed` entry in `context/decisions.md`. It writes one entry only after a yes to that entry, and a blanket answer writes nothing. It then offers to write `production/publish-checklist.md`, a dated record of where each section stands. It never sets a chapter to `final`, never writes a `final-pass` entry, never changes a permissions status, and never judges whether a use needs permission. The scaffold's `production/README.md` now names it, and the guides gain a step for it.

### Changed

- **ADR-0035 (view renderer): its four Proposed items are Deferred.** The URL rule, an `--edges` field on `ns-claims --json`, heuristic suggestions in a shipped view, and a mod's render hook are deferred until track C3 (the next round of views work) starts. None is decided.
- **`nfs-adopt` 0.1.3 names the permissions log.** When an adopted book takes on `structure`, Step 9 now also lists `research/permissions.md` among the plugin's files in `research/`, so the author's yes for that folder covers the file that `research-librarian` may later add `needed` entries to. If the author already keeps a file of that name, the skill says that `ns-doctor` will check it as the permissions log once `claims` is adopted.

### Fixed

- **`nfs-disclosure-report` 0.2.2 points to the pre-publication checklist.** Its `when_to_use` line said the pre-publication checklist was not shipped yet; it now names `nfs-publish-readiness`.

### Upgrade note

- **Books adopted before v0.8.0 with a shared `research/` folder.** `research/permissions.md` is now one of the plugin's own files in that folder (ADR-0032, provenance and attestations, Decision 5), so `research-librarian` may add `needed` entries to it. The author's earlier consent for the shared folder named a list without that file. If you keep a file of that name for your own use, rename it before an agent writes there. The 0.9.0 release notes carry this line.

## [0.8.0] - 2026-12-12

### Added

- **Claim risk and opt-in gate tiering (ADR-0031, claim risk field).** An evidence-log entry may carry an optional `risk` line with one of five values: `routine`, `named-living-person`, `legal-medical-financial`, `contested-science` or `quoted-material`. A book opts in to tiering with one key, `claim_coverage.routine_mode` in `_nonfiction-studio/config.json`: an open claim on a `routine` entry then takes that milder mode, and every other open claim keeps the check's own mode, including claims on entries with no value or an invalid one, `[UNVERIFIED]` tags and markers whose entry is missing. The gate report names the split. `routine_mode` accepts `warn` or `block`; a value stricter than the check's mode is clamped to it with a notice, any other value is ignored with a notice, the top-level `gate.mode` cap still applies, and the settings file cannot reach the key. Without the key, nothing changes. `research-librarian` may set the four higher values on entries it creates, and `fact-checker` may add or raise one; neither ever writes `routine`. The parser now reads `risk` as a known field, after `confidence`.
- **`ns-claims --by-risk` and the claim-risk doctor findings (ADR-0031, claim risk field).** `ns-claims --by-risk` lists every evidence entry under its risk value or `unclassified`, with its status, its `added-by` and the chapters that cite it; `--chapter` cuts the list to one chapter's citations, and `--json` is byte-identical across runs. `ns-doctor` now reports an invalid `risk` value inside the evidence-grammar finding, a `routine` entry whose `added-by` is not `author` as `ev-risk.routine-not-author`, a `claim_coverage.routine_mode` other than `warn` or `block` as a config finding, and a `routine_mode` the gate will clamp as a notice. `nfs-doctor` 0.4.0 routes the new `ev-risk` group.
- **The permissions log (ADR-0032, provenance and attestations, Decision 5).** A book may keep `research/permissions.md`, one `### PERM-nnnn (handle)` entry per item that may need a rights holder's permission, with its type, holder, chapters, linked `EV-nnnn` entries, a status of `needed`, `requested`, `granted` or `not-required`, where the grant is kept, and the author's reason for `not-required`. The format is in `docs/formats/permissions.md`. `research-librarian` may append a `needed` entry when it logs a `quoted-material` claim, and never sets another status or writes a reason. `ns-doctor` gains a fourteenth check, run once `claims` is adopted, that reports each malformed entry as `perm-grammar.malformed-entry`; it checks form only and never judges whether a use needs permission. `nfs-doctor` 0.4.0 routes the new group. In an adopted book whose `research/` folder is shared, `research/permissions.md` now counts as one of the plugin's own files, so `research-librarian` may write it there and `ns-doctor --adopt-plan` names it. A book without the file sees no change.
- **Typed decision entries (ADR-0032, provenance and attestations, Decision 4).** An entry in `context/decisions.md` may carry an optional `kind`: `final-pass`, `claim-free`, `disclosure-stance`, `permissions-reviewed` or `sensitivity-reviewed`. Only `final-pass`, or an untyped entry, makes a chapter eligible for `final`, so a permissions or sensitivity attestation that names a chapter can no longer promote it. A `claim-free` entry clears the unmarked-chapter warning without the phrase "no factual claims"; an untyped entry still needs the phrase. `ns-doctor` gains a fifteenth check, run once `brief` is adopted, that reports an unknown kind and a compliance kind whose `links` name a chapter. `nfs-doctor` 0.4.0 routes the new group. **Upgrade note:** every existing entry is untyped and keeps working. But an entry that already carries a `kind:` line with any value other than `final-pass` (a misspelling such as `final_pass` included) stops conferring `final` on upgrade, and the hook demotes its chapter to `revised` at the next chapter write or `progress.json` edit. Run `ns-doctor` after upgrading: it names each such entry. A blank `kind:` line counts as no kind.

### Changed

- **Blank lines under an entry heading are now skipped (ADR-0033 amendment).** The shared reader for the promise ledger, the evidence log and the sources file skips blank lines between an entry heading and its first bullet, which Markdown formatters insert. Before, such an entry read as having no fields, and a promise read as `invalid`. A blank line after the first bullet still ends the entry. On an existing book, an evidence entry or source record written this way now reads its fields, so a claim that was open can now resolve and a gate result can change. `nfs-promise-pass` 0.1.1 corrects its explanation of the rule.
- **The AI-use log no longer records chapter writes that did not land.** A `Write` or `Edit` to a chapter that another hook denied, that the permission mode refused, or that failed input validation still reaches the `PostToolBatch` hook, which used to log it as AI use, and the disclosure report then proposed a category from it. The hook now skips a chapter only when every call to it failed, and a call counts as failed only when its response is a known failure message and the file also does not show the call's text. A success message, an unrecognized message, or anything the file test cannot disprove is still recorded. Records already in a book's log are not changed. The rule is described in `docs/formats/ai-use-log.md`, with a dated amendment to ADR-0030 (disclosure report).
- **An edit that only places a promise anchor is logged as `mechanical`.** An `Edit` that only adds, removes or reorders `[promise:]` or `[pays:]` anchors changes no word of the chapter, so its AI-use record is now `mechanical` instead of `assisted`, and the disclosure report no longer reads it as AI help with the text. An edit that also changes a word stays `assisted`. `nfs-promise-pass` 0.1.1 tells the author so, and `nfs-disclosure-report` 0.2.1 names both exceptions when it explains where a proposal comes from.
- **`nfs-adopt` 0.1.2 names the promise ledger.** When an adopted book takes on `structure`, the skill now lists `structure/promise-ledger.md` among the plugin's files there, so the author's yes for that folder covers it.

### Fixed

- **Word counts and voice measurements no longer slow down on one very long token.** Two patterns in the stylometry engine retried from every position inside a long run of letters or periods, so a 100,000-letter token took several seconds in the hooks that run after a write and when a turn ends. Both now scan in linear time, and every count and measurement is unchanged, so no baseline needs recapturing.
- **The unit test runner now fails when a test writes into `examples/`.** `scripts/test-engines.mjs` takes a content-hash snapshot of the committed `examples/` folder before the suites run and compares it afterwards, as `scripts/test-fixtures.mjs` already did. Both runners share one module, `scripts/lib/examples-residue.mjs`.

## [0.7.0] - 2026-12-12

### Added

- **ADR-0031 (claim risk field), accepted.** A decision record, not yet built: evidence-log entries may carry one of five `risk` values, a missing value changes nothing, and a book can opt in so that open claims marked `routine` take a milder gate mode. Agents never write `routine`.
- **ADR-0032 (provenance record and typed attestations), accepted.** A decision record, not yet built: hooks keep a per-chapter record of which paragraphs came from AI writes and which from the author, decision entries gain an optional `kind` so that only a human final pass confers `final`, and `research/permissions.md` holds a permissions log.
- **ADR-0033 (promise ledger), accepted.** A decision record, built in later entries: a book may keep `structure/promise-ledger.md`, a ledger of `PROM-nnnn` promises to the reader, and mark the prose with `[promise:]` and `[pays:]` anchors. Paid is computed from where the anchors sit, never stored. A new `promise_coverage` gate check warns by default and does not appear at all for a book without a ledger.
- **ADR-0034 (provenance record amendments), accepted.** It amends ADR-0032: each chapter's provenance record keeps a text copy of the chapter as last seen, shell commands that name the chapters folder are watched, and a session-start hook seeds a record for every chapter that has none.
- **The provenance record (ADR-0032 and ADR-0034).** The `PreToolUse` and `PostToolBatch` hooks now keep `_nonfiction-studio/provenance/<slug>.json` for each chapter: per paragraph, a hash of its words and one of five classes (`ai`, `ai-edited-by-author`, `author`, `author-edited-by-ai`, `unknown`). Changes found before a tool write are credited to the author, changes a `Write` or `Edit` makes are credited to the AI, and changes from a shell command that names the chapters folder are `unknown`. Paragraphs are matched across edits, splits, merges and moves at word level. A write that did not land, such as one denied by a hook or one that failed validation, changes nothing. Every failure is logged, noted as a gap in the record, and never stops the tool call. The format is in `docs/formats/provenance.md`.
- **Provenance seeding at session start (ADR-0034 Decision 3).** The `SessionStart` hook writes a provenance record for every chapter that has none, every paragraph `unknown`, so that an author's rewrite before the next AI write reads `author` instead of `unknown`. It writes only missing records and never changes an existing or unreadable one. The hook tests that ran `SessionStart` on the committed sample book now run it on temp clones, because the hook now writes.
- **ADR-0035 (view renderer), decisions 1 and 2 accepted.** Visual views are self-contained, deterministic HTML pages from one shared renderer, shipped as `--html` on the existing CLI whose JSON each view draws. The page goes to stdout, so every CLI stays read-only. Four questions from the views prototype stay Proposed: a rule against URLs in pages, an `--edges` field on `ns-claims --json`, heuristic suggestions in a shipped view, and a mod's render hook.
- `ns-status --html`, the book board as one HTML page: totals tiles, one row per chapter with a words bar, drift and threshold, open claims, the gate verdict and a gate-history strip. Every number equals `ns-status --json`. The page has no script, no URL and a content security policy that blocks every request, and every book value is escaped. Save it under `_nonfiction-studio/views/` and open it in a browser.
- `ns-claims --promises --html`, the promise map: one column per chapter in book order and one lane per promise, with where it is made, where it is paid and the chapter it is due in, joined by a solid line when paid and a dashed one when not. Each lane names its state in text. Every number equals `ns-claims --promises --json`.
- `ns-doctor --provenance --html`, the provenance view: the measured-proxy caveat first, then the words and share of each provenance class for the whole book and each chapter, with a stacked bar per row and notes for unreadable records, unrecorded changes, pending writes and gaps. It shows paths, classes and counts only, never prose. Every number equals `ns-doctor --provenance --json`.
- `ns-doctor --provenance`, a read-only mode that reports, per chapter and for the whole book, the share of words in each provenance class. It leads with a caveat that the fractions are a measured proxy for authorship, not ground truth, and it lists unreadable records and records whose chapter is gone.
- **The promise ledger engine (ADR-0033), first pull request.** `ns-claims --promises` checks `structure/promise-ledger.md` against the `[promise: PROM-nnnn]` and `[pays: PROM-nnnn]` anchors in the chapters and exits 1 on findings: `unpaid`, `unanchored`, `out-of-order`, `orphan-promise`, `orphan-payoff`, `duplicate` and `invalid-entry`, each with a file and a line. A promise whose due chapter is not yet written (under 200 words) is pending, not a finding. The new `promise_coverage` gate check runs the same engine, warns by default, can block only under the double opt-in, and is left out of the report entirely when the book has no ledger, so a book without one gets the same gate report as before. The engine is `hooks/lib/promise-engine.mjs`, the anchor table and scanner are `hooks/lib/anchors.mjs`, and the format is on `docs/formats/promise-ledger.md`. There is no new CLI, agent or skill; `nfs-promise-pass` follows in a second pull request. Two fixtures carry the tests: `examples/fixtures/promise-ledger` (golden) and `examples/fixtures/unpaid-promise` (planted).
- **`nfs-promise-pass` (0.1.0), the promise ledger skill (ADR-0033, second pull request).** It reads the ledger's state through `ns-claims --promises`, proposes entries from the thesis's promise to the reader and from each chapter's Promise and Payoff fields in the outline, waits for one answer line that accepts, edits or drops each one, and only then appends the accepted entries to `structure/promise-ledger.md`. It then proposes where each `[promise: PROM-nnnn]` and `[pays: PROM-nnnn]` anchor goes, inserts only the insertions the author confirms one by one, runs the check again, and reports what is paid, pending and unpaid in plain words. It writes nothing before the author's answer, never rewrites an existing entry, and invokes no agent.
- **A guide to what the studio tracks, and example views.** `docs/guides/track-your-book.md` covers the quality gate, the promise ledger and the provenance record at four depths: what each is for, the commands and where the pages go, how the pieces fit together (three diagrams), and how far to trust each one. `docs/examples/views/` holds the book board, the provenance view and the promise map as rendered pages. `scripts/render-view-examples.mjs` draws them from a temp copy of the sample book after a short scripted session, and the promise map from a copy of a test fixture, and a test fails when a committed example differs from what the renderer draws.

### Changed

- `nfs-start` (0.3.0) offers `nfs-promise-pass` in Path 2 once an outline exists, and in Path 4 mentions once the three HTML views and the guide that explains them. `promise-ledger.md` also joins the plugin's own files in the `structure` folder (`PLUGIN_FILES` in `hooks/lib/adoption.mjs`), so an adopted book that shares `structure/` no longer counts the ledger as one of the author's own files.
- `nfs-disclosure-report` (0.2.0) shows a measured provenance column. When the book has a provenance record, each chapter row shows the share of its words in each provenance class, read from `ns-doctor --provenance`, and the report carries the record's proxy caveat. A measured share never changes the log's proposal and never confirms a category; a row proposed as no AI content that the record measures AI words in carries the note `measured AI text`.
- `ns-doctor` runs a thirteenth check: a provenance record that is not readable is a finding. The `nfs-doctor` skill (0.3.0) names the check and gives its routing hint.
- `nfs-check-chapter` (0.4.0) now includes the `promise_coverage` check in the gate it runs, and its degraded check subset gains `promises`. A book without a promise ledger sees no change.
- The provenance record ignores the `[promise:]` and `[pays:]` anchors, as it ignores claim markers, so marking where a promise is paid never turns an author's paragraph into an AI edit or raises the measured AI share.
- The stylometry preprocessor strips the `[promise:]` and `[pays:]` anchors, as it strips claim markers, so adding an anchor never moves a word count or a voice measurement. `[see:]` and `[defines:]` are reserved and are not stripped. The marker-set version stays 5.
- `nfs-status-dashboard` (0.3.0) ends with a note that `ns-status --html` draws the same board as a page. `nfs-tour` (0.2.0) offers, at its close, to draw the tour copy's board as a page inside the copy, and its recap counts the eighth gate check.
- The README, the start guide and the tour now say the gate runs seven checks plus an eighth, `promise_coverage`, in a book that keeps a promise ledger. The adopted-book guide says that check waits for `nfs-adopt structure`, and the promise ledger format page says the bullets follow an entry's heading with no blank line between.
- The provenance view's footer describes the classes as the record defines them: "unknown" is text from before the record began or text a shell command rewrote.

### Fixed

- The Tier B eval for the `nfs-draft -> line-editor` hand-off was flaky because its two case texts never said which step `nfs-draft` had reached. It passed 7 of 16 live cases around the v0.6.0 release. Both texts now name the step without naming the callee, and the edge passed 10 of 10 in five live runs. A new test fails if any eval case's own text names the agent it expects (ADR-0018, Tier B eval harness contract, note of 2026-12-12).

## [0.6.0] - 2026-12-11

### Added

- `nfs-disclosure-report`, which drafts the AI-use disclosure that Amazon KDP and similar platforms ask for. It proposes a category for each chapter from the AI-use log (any `generated` record proposes AI-generated, `assisted` alone proposes AI-assisted, `mechanical` alone proposes no AI content, and a chapter with no record gets no proposal), asks the author to confirm or correct every one and to answer for images, translations and any AI-created text the log does not cover (the hook logs only chapter writes), and only then writes `production/disclosure-report.md`. It invokes no agent, writes no log record and no decisions entry, and submits nothing (ADR-0030, disclosure report).
- `ns-doctor --ai-use`, a read-only mode that summarizes the AI-use log by file: record counts by scope, agents, surfaces, first and last record, a proposed category per chapter, and the coverage sentence. A chapter path the log names that is no longer on disk is reported instead of dropped.

### Changed

- The doctor's AI-use-log coverage check now reads the log through a shared module, `hooks/lib/ai-use-log.mjs`, which `--ai-use` also uses, so the two can never compute coverage differently. Its findings and notices are unchanged.

## [0.5.0] - 2026-12-09

### Added

- `nfs-check-chapter` deep mode. `/nonfiction-studio:nfs-check-chapter <chapter> deep` runs the gate exactly as before, then dispatches two new agents, one after the other. `voice-guardian` explains each voice marker the engine flagged, with the passage that drives it, a likely cause and a direction, and never scores. `continuity-checker` checks the chapter against the rest of the book for figures, timelines, cross-references and, when claims are adopted, claim phrasings that disagree, which the continuity engine cannot see. Both run on `sonnet`, return their findings as text in a section that never changes the verdict, and keep project memory. No reviewer runs on a gate error, and deep mode never runs `fact-checker` (ADR-0029, nfs-check-chapter deep mode).
- The write-scope guard now binds `voice-guardian` and `continuity-checker` to `.claude/agent-memory/`, because `memory: project` adds Write and Edit tools that would otherwise reach any file.

### Changed

- A new book's `_nonfiction-studio/config.json` now routes `continuity-checker` to `sonnet` rather than `haiku`, matching the agent's own model (ADR-0029). The shipped examples and fixtures say the same. No code reads this key today, so an existing book that still says `haiku` behaves the same.
- The Tier B eval budget cap rises from $0.50 to $0.60, because the graded set grows from 20 to 24 cases and the worst case the harness allows now costs about $0.53 (ADR-0029, amending ADR-0018, Tier B eval harness contract).

### Fixed

- `nfs-read-through` now runs every `developmental-editor` dispatch in the foreground by setting `run_in_background` to `false`. A live `nfs-check-chapter` run showed that a dispatch leaving the setting unset can start in the background. Here that would make the skill look for the report before the agent had written it, and start a later section before the section it reads existed.
- The same fix now covers every other skill that dispatches an agent: `nfs-capture-voice`, `nfs-draft` (both agents), `nfs-fact-check`, `nfs-interview`, `nfs-outline` (both agents, every thesis revision pass included) and `nfs-research`. Each reads the agent's reply or the files it wrote in its next step. A new tree test fails the build if any skill's dispatch step leaves the setting unset.

## [0.4.0] - 2026-12-07

### Added

- `nfs-read-through`, a whole-manuscript developmental read, and the `developmental-editor` agent it dispatches. The agent reads every drafted chapter in order and writes a report under the state folder: what the reader knows, believes, expects and is owed after each chapter, where energy rises and sags, the first predictability point, and Critical, Important and Minor findings tied to file and line. A book above 50,000 words is read in sections that carry the reader state forward. Nothing edits a chapter or the outline, and each run keeps its own report, `read-through.md`, in its own folder. If Claude Code refuses the agent's write, as version 2.1.329 does for a subagent's `report.md`, the agent returns the report and the skill saves it unchanged (ADR-0028, whole-manuscript read-through).
- The write-scope guard now binds `developmental-editor` to the state folder.

## [0.3.1] - 2026-12-07

### Added

- **ADR-0027 (Wave 2 roster refresh).** It updates the Phase 2 roster specs to the shipped plugin
  before anything is built from them. It records four maintainer rulings: `cite-pass` is retired,
  `citation-manager` stays offline in Wave 2, agents an author builds go into the book's own
  `.claude/agents/` folder, and `revise-pass` proposes suggestion hunks instead of rewriting a
  chapter. It moves the voice and continuity reviewers off the Stop event and into
  `nfs-check-chapter` deep mode, run one after another, and keeps fact-checking in `nfs-fact-check`.
  It aligns the compliance agents with the six-field AI-use log, treating its `scope` field as a
  classification the author confirms. A Codex adversarial review's thirteen findings are resolved in
  the record. No code changes.

### Fixed

- **`drafting-partner` no longer sends citation work to an agent that does not exist.** When an
  author asked for a formatted citation, the agent and its reference pages told them to invoke
  `citation-manager`, an agent that never shipped and that ADR-0027 left unscheduled. They now point
  to the `nfs-build-apparatus` skill, which builds Chicago-style endnotes and a bibliography from the
  ledger. The `research-librarian` reference page had the same hand-off and is corrected too. A new
  test, `tests/checks/citation-handoff.test.mjs`, keeps `citation-manager` out of shipped agent
  files and agent reference pages.

## [0.3.0] - 2026-12-04

### Added

- **Two author guides under `docs/guides/`.** `start-a-new-book.md` takes an author with an idea and
  no files from install through the intake interview, voice capture, outline, research, a first
  drafted chapter, fact-checking, the gate, and what `final` requires, and ends with a normal writing
  session. `bring-an-existing-book.md` covers `nfs-adopt` and its read-only plan, what adoption writes
  and never touches, and what an adopted book does not get yet: claim coverage is skipped, there is no
  claims importer, and the claims-dependent skills stay unavailable until `claims` can be adopted. Both link from the
  documentation index, the quickstart, and the README.

- **Terminal micro-visuals in `ns-status` and `ns-statusline`.** The `ns-status` Markdown board
  has two new last columns. `History` shows one verdict glyph per gate report on disk for the
  chapter, oldest first. `Trend` shows a drift sparkline over the same reports, each scaled
  against its own threshold, or against the chapter's largest statistic when the report has none.
  Both cells are written as inline code, so an ASCII glyph never renders as Markdown emphasis.
  A `Final: <bar> <final> of <total>` line follows the chapters-remaining line. `ns-statusline`
  gains one segment, `final <bar> <chapters_final>/<chapters_total>`, directly after the words
  segment; it reads only `progress.json`, so the status line's performance invariant holds. Both
  tools take a new `--ascii` flag that switches every glyph they add to ASCII, and in
  `ns-statusline` also changes the promise truncation marker to three periods. Unicode is the
  default; nothing detects the terminal or the locale, so output stays byte-identical across
  platforms. The `ns-status --json` output is unchanged, byte for byte, with or without
  `--ascii`; the `nfs-status-dashboard` skill reads that JSON and so does not show the new visuals.
  The glyph tables and arithmetic live in the new `hooks/lib/glyphs.mjs`. Recorded in
  ADR-0023 (terminal micro-visuals); tested in `tests/engines/status-visuals.test.mjs`,
  `tests/engines/status-visuals-cli.test.mjs`, and `tests/engines/statusline-visuals.test.mjs`.

### Fixed

- **Tier A passes again under Claude Code 2.1.337.** That release added a validator warning that
  claude.ai refuses a plugin with files in `bin/`, and `claude plugin validate --strict .` failed
  every branch on it, though the README already discloses the limit. The "Platform validation"
  step now runs `scripts/checks/check-plugin-validate.mjs`, which reads the validator's `--json`
  report and fails on any error or warning except that one known warning. The exception lifts when
  the Cowork decision moves the CLIs or declares the plugin Claude Code-only. See ADR-0026 (known
  bin warning in CI); tested in `tests/checks/check-plugin-validate.test.mjs`, with mutation proofs.

- **A per-chapter continuity check can now find a mismatch.** The continuity check reports a name
  capitalized differently in two chapters, but `ns-gate --chapter` and
  `ns-scrub --chapter` used to load only the scoped chapter, so the check always passed. Because
  `nfs-check-chapter` gates with `--chapter`, the check an author runs before calling a chapter
  done could never report a continuity problem. A scoped run now reads every chapter and reports
  the whole-book findings for terms the scoped chapter uses, whichever form that chapter uses. The
  default continuity mode is `warn`, so a chapter that passed before may now show a warning. The
  injection scan stays on the scoped chapter. See ADR-0025 (continuity chapter scope); tested in
  `tests/engines/continuity-scope.test.mjs`.

- **`--chapter` given a path is refused with a hint, not a doubled path.** `ns-claims`, `ns-gate`,
  `ns-overlap`, `ns-scrub`, and `ns-stylometry` built the chapter file name as `<slug>.md`, so
  `--chapter=chapters/01-foo.md` printed `chapters/chapters/01-foo.md.md` as not found. A value
  containing a slash or backslash, or ending in `.md`, now exits 2 with
  `--chapter takes a chapter slug, not a path; try --chapter=<derived-slug>`. A plain slug behaves
  as before. The check is one shared helper, `assertChapterSlug` in `hooks/lib/args.mjs`.

- **`nfs-fact-check` Step 4 tells the main loop not to reissue cache invalidation in the dispatch
  brief.** A live check found a brief that told the `fact-checker` to re-verify cached entries,
  which defeats the cache-skip in ADR-0022 (source correction lifecycle). Step 4 now says the brief
  carries no instruction to invalidate, reset, or re-verify cached entries and does not restate the
  agent's cache protocol; EV IDs the author names are still passed and re-checked. This is an
  instruction change that was not live-verified, and the diagnosis is inferred because the prompt
  was not logged. A text check in `tests/checks/` guards the wording.

- **A `--plugin-dir` session now runs its own copy's CLIs, not an installed copy's.** The shared
  plugin-root resolver in every CLI-backed skill never looked at the running plugin, so on a
  machine with an installed copy, `claude --plugin-dir <checkout>` ran the installed copy's `bin/`
  CLIs. The resolver stanza is now three lines. Claude Code writes the running plugin's root onto
  the middle line when the skill loads, and a quoted heredoc hands it to the resolver on stdin.
  Bash expands nothing in a quoted heredoc, so a path holding `$`, `$(...)`, a backtick, a quote,
  an apostrophe, `!`, a space, or a trailing backslash arrives byte for byte and runs nothing,
  including under `set -u`. The resolver tries that root first, but only when it is a fully
  qualified path, `bin/ns-stylometry` under it is a regular file, and its
  `.claude-plugin/plugin.json` names `nonfiction-studio`. Anything else falls through to the
  existing chain, which is unchanged. `nfs-capture-voice` now resolves the root itself and passes
  it to the `voice-capture` agent, which gets no substitution of its own, so a checkout session
  also calibrates with the checkout's engine. `nfs-new-book` Step 4b now compares the plugin root
  with the working directory instead of inferring which lookup tier answered. The canonical
  stanza lives in `scripts/checks/plugin-root-stanza.txt`. `check-plugin-root` allows only an
  exact copy of it, once per skill, and still fails every other use of the variable, including a
  look-alike with the same prefix. Each skill that carries the resolver moves one PATCH version.
  See ADR-0024 (running plugin root first).

- **The README no longer says a chapter needs a passing gate to reach `final`.** The promotion
  check requires only the author attestation; the gate informs that decision but does not grant it.
  The README's voice-check row now says the 2,200-word advice floor applies to a book-scale
  baseline, and that a chapter-scale baseline scores each chapter on its own.

- **A `|` in a chapter title no longer breaks the `ns-status` Markdown board.** The title (and the
  number, status, and gate cells) now escape `|` as `\|` and turn a CR or LF into a space, so a
  row always has the header's cell count. `--json` is unchanged.
- **`ns-statusline`: one malformed gate field no longer hides the other.** A non-string top-level
  `verdict` in `last-gate.json` used to suppress a valid stylometry `drift:` segment as well. The
  gate token and the drift band are now derived independently. The status line also reuses the
  state folder that root discovery resolved, so an adopted book's pointer file is read twice
  rather than four times; ADR-0023 (terminal micro-visuals) states the read count precisely.

## [0.2.4] - 2026-11-30

### Added

- **The gate warns when a claim's source record is missing.** Deleting a record from
  `research/sources.md` left every claim that cited it passing the gate, and only `ns-doctor`
  reported it. `claim_coverage` now adds `claim_coverage.orphan-source` when a claim marker in a
  scanned chapter resolves to a ledger entry whose SRC ID has no record. It names the missing
  source, the citing entries, and each marker's line. The finding is capped at `warn` in every
  mode and does not change coverage. The doctor and the gate share one computation,
  `missingSourceRefs` in `hooks/lib/doctor-engine.mjs`. Recorded in ADR-0021 (orphan sources in
  the gate); tested in `tests/engines/orphan-source.test.mjs`.

### Fixed

- **The README says that a verified claim stays verified after a later edit.** "What the gate
  does not check" now lists rewording the sentence, editing the ledger claim, and moving the
  marker, and says that an `nfs-fact-check` re-run skips entries it already verified.
- **`docs/formats/sources.md` no longer says `ns-claims` reports missing source IDs.** `ns-claims`
  never reads the source registry. The page now says so and names the gate's new check.
- **A corrected source reopens its claims once, not at every session.** The `fact-checker`
  reset every entry citing a source flagged `changed: true` at the start of every session, and
  nothing cleared the flag, so claims it re-verified after a correction were reopened the next
  time. The `research-librarian` now writes the `change-note` with the date of the correction
  first, and the fact-checker's cache records the `change-note` each entry was checked against.
  A flagged source resets only the entries not yet checked against its current note. The
  per-chapter report names the entries reset in other chapters. The `changed: true` flag on an
  evidence entry, which nothing read, is retired. An author can now name an EV ID when invoking
  `nfs-fact-check`, and the agent re-checks it even when cached, which the README's new advice
  on reworded claims relies on. `nfs-fact-check` moves to 0.4.0. Recorded in
  ADR-0022 (source correction lifecycle); these are agent instructions, and no live run proves
  them.
- **The fact-checker reference page no longer says engines read its report.** It said
  `ns-claims` and the Stop gate read the per-chapter fact-check report. They read the statuses
  in `research/evidence-log.md`; no engine reads the report.
- **The Tier B eval prompt names the component that is already running.** A chain eval tests one
  edge, but the prompt asked which component "would be dispatched in this situation", and the
  running component is itself dispatched. In the v0.2.2 and v0.2.3 runs, 16 of 20 misses named
  it. `scripts/run-evals.mjs` now names the edge's caller and asks what that caller itself
  dispatches or invokes. Three same-day runs averaged 80% with the old prompt and 93% with the
  new one. The run log also prints the model the `haiku` alias resolved to. Recorded as a dated
  note in ADR-0018 (Tier B eval harness contract); pass rates before 2026-11-25 are not comparable
  with later ones.
- **Every agent's description names its invoking skill by its current name.** All eight agent
  descriptions still named skills by names from before the `nfs-` rename, such as "the
  draft-chapter skill" for `nfs-draft` and "the studio dispatcher" for `nfs-start`. The model
  reads these descriptions when it picks which component to call. Each now names the skill that
  invokes it in `agents/_chain-permitted.yaml`. Four said the dispatcher routed straight to them,
  but `nfs-start` routes to skills, so those lines now name the skill in between; `voice-capture`
  no longer claims an `nfs-start` route that does not exist. A new test,
  `tests/checks/agent-skill-names.test.mjs`, fails when an agent's frontmatter omits a skill that
  the chain contract says invokes it, or names a skill that does not exist.

## [0.2.3] - 2026-11-24

### Fixed

- **`ns-gate --chapter` naming a chapter that does not exist is an argument error.** It exited 0
  and wrote a gate report whose verdict was `pass`, even in block mode, because every check saw
  no chapter to scan. It now exits 2 with `ns-gate: chapter not found: <path>` and writes no
  report, as `ns-claims`, `ns-stylometry`, `ns-scrub` and `ns-overlap` already did. A whole-book
  run with no chapters is unchanged, and the Stop hook never passes `--chapter`. Found by the
  2026-11-17 audit.
- **The ns-gate reference no longer describes a Stop-hook thesis prompt.** One sentence in
  `docs/reference/cli/ns-gate.md` still said `thesis_alignment` is the Stop hook's prompt, which
  ADR-0019 (Stop hook judgment layer) removed in 0.2.1. It now says the key is reserved.
- **`scripts/ATTRIBUTION.md` lists `lib/claude-isolation.mjs` as repository-authored.** The
  shared Tier B isolation helper was missing from the files a vendor re-sync must keep.

## [0.2.2] - 2026-11-17

### Changed

- **The README and docs describe what the gate actually checks.** Claim coverage counts claim
  markers, not sentences, so a chapter with no markers scores 100 percent. The README no
  longer says every factual assertion is anchored, and a new "What the gate does not check"
  section names four limits: unmarked claims, whether a source supports its claim, the default
  `warn` gate mode, and who wrote an attestation. The check table now says that quote fidelity
  never blocks, that voice drift gives advice below 2,200 scored words, that continuity
  compares name spelling only, and that overlap compares local files only. The README and
  `docs/privacy.md` now say that Anthropic, the model provider, processes the text Claude
  reads. `docs/reference/cli/ns-claims.md`, `docs/formats/claim-markers.md`, and
  `docs/reference/skills/nfs-check-chapter.md` no longer describe a gate judgment layer, which
  ADR-0019 (Stop hook judgment layer) removed. `docs/quickstart.md` gives the marketplace
  install instead of saying no listing exists.

### Fixed

- **A chapter with no claim markers is reported as unmarked, not 100 percent covered.**
  Before this change, a chapter of factual prose with no markers passed `claim_coverage` with
  "claim coverage 100%", even in block mode. Now a chapter with no markers and at least 200
  words of prose gives a `claim_coverage.unmarked` finding. The finding always warns and never
  blocks, in every gate mode, and open markers still block as before. An author clears it for
  a chapter that makes no factual claims with an attestation in `context/decisions.md`.
  `ns-claims --json` gains `unmarked` and `proseWords` on each chapter and a top-level
  `unmarkedChapters`; its exit code is unchanged. The status board shows `unmarked` in the
  Open Claims column. `nfs-fact-check` (0.3.0) and `nfs-status-dashboard` (0.2.0) report it.
  Recorded in
  [ADR-0020 (zero-marker guard)](docs/adr/ADR-0020-zero-marker-guard.md).
- **`nfs-fact-check` no longer tells the agent to halt on a chapter with open claims.** Its
  instructions said to halt whenever `ns-claims` exited non-zero, but `ns-claims` exits 1 whenever a chapter has open claims,
  which is the input a fact-check exists for. The skill now halts only on exit code 2, an
  operational error.

## [0.2.1] - 2026-10-16

### Changed

- **The README and the agent guides describe what this release found.** The README's surface
  table and "At a glance" row no longer say Cowork is expected to work or that chat is
  skills-only. Claude's plugin platform-support page says a plugin with executables in a
  top-level `bin/` folder cannot be installed in Cowork or chat, and this plugin keeps its CLIs
  there. That has not been confirmed by an upload, and whether to move the CLIs is an open
  decision (ADR-0002, Cowork hook execution). ADR-0002 and the SPK-02 protocol in
  `examples/spikes/spk-02/README.md` now say the Cowork probe is blocked for that reason.
  `.claude/CLAUDE.md` and `AGENTS.md` gain an engineering norm: no prompt or agent handler on
  Stop, per ADR-0019 (Stop hook judgment layer).

- **CONTRIBUTING.md and the release runbook describe the isolated eval run.** CONTRIBUTING.md
  no longer quotes ADR-0010's "$1 to $2.50 per run" for a local Tier B run. The runbook's caveat
  about a local run loading the maintainer's own configuration now applies to
  `scripts/run-integration.mjs` only.

- **The release runbook accepts a local Tier B run as release evidence.** Step 1 of
  `docs/releasing.md` named only a dispatched GitHub run, but 0.2.0's evidence came from the
  maintainer running both Tier B scripts on their own authenticated `claude` CLI, because the
  repository's token was not yet set. Step 1 now names both paths and how to tell a live run from
  a skip or a dry-run. The runbook's introduction also records that 0.2.0, like 0.1.0, released
  with the eval dispatch-accuracy step red and disclosed.

- **ADR-0010 points forward to ADR-0018.** ADR-0010 (Tier B trigger and credential) now notes, in
  its header and in Decision 5, that ADR-0018 (Tier B eval harness contract) replaces Decision 5's
  case counts and threshold rationale.

### Fixed

- **The Stop hook no longer keeps the turn from ending** (issue #21, ADR-0019 (Stop hook
  judgment layer)). The thesis-alignment prompt handler is gone from the Stop event in
  `hooks/hooks.json`. On Stop, Claude Code feeds a prompt handler's reason back to Claude and
  continues the turn whenever the handler judges its condition unmet, and the prompt never saw a
  thesis to judge. In a copy of the sample book, a one-word `claude -p` request ran to 10 turns
  until Claude Code's own cap ended it, in 2 of 2 probes. The deterministic gate in
  `hooks/stop-gate.mjs` is unchanged. `scripts/check-hooks-schema.mjs` now refuses a `prompt` or
  `agent` handler on Stop instead of requiring a prompt handler, with a mutation proof in
  `tests/hooks/hooks-json.test.mjs`. `templates/hook-starter/` no longer teaches the pattern.
  `nfs-check-chapter` (0.2.1), the `ns-gate` reference page, the architecture overview and both
  project-init templates no longer describe a thesis-alignment judgment; the `thesis_alignment`
  config key stays, reserved, and is still coerced to warn. The adoption notice for `structure`
  no longer says a thesis-alignment check skips.

- **`nfs-capture-voice` says when it hands work to `voice-capture`** (issue #22). Its
  description said the skill delegates to the `voice-capture` agent only when no samples are
  available, but the skill delegates every time: the agent calibrates from the author's samples,
  or takes its bootstrap path when there are none. A request that came with samples was routed
  elsewhere in all three earlier eval runs. The skill moves to 0.2.1.

- **The `interviewer` agent no longer claims to scaffold the book tree** (issue #23). Its
  description, its Role section and its "New project" bullet said it scaffolds the tree itself.
  It has only the Read and Write tools, and its own Process steps hand scaffolding to
  `nfs-new-book`, as `agents/_chain-permitted.yaml` declares. The agent's reference page agrees.

- **The Tier B integration step loads the plugin and nothing of the caller's configuration**
  (issue #24). `scripts/run-integration.mjs` ran every `claude -p` call with the caller's own
  settings, hooks, plugins and `CLAUDE.md` files, and without this repository's plugin: a local
  run on 2026-10-13 passed with no copy of the plugin loaded. Its calls now take `--plugin-dir`,
  `--setting-sources project`, `--no-session-persistence` and `CLAUDE_CODE_DISABLE_CLAUDE_MDS=1`
  from a new shared module, `scripts/lib/claude-isolation.mjs`, which `scripts/run-evals.mjs`
  now uses too. The integration step keeps the plugin's own hooks on and its tools allowed, on
  purpose. Its main flow no longer runs on import, and `tests/checks/run-integration.test.mjs`
  pins every flag with zero model calls; a mutation proof covers the shared module and both
  runners. A live integration run passed for $0.018, and the first eval run after the two
  description fixes scored 18 of 18 for $0.068; neither left a record in a user-level
  session-capture log. `docs/releasing.md`, `CONTRIBUTING.md` and ADR-0018 (Tier B eval harness
  contract) are updated to match.

- **The Tier B eval harness now measures dispatch, not guessing** (issue #5, ADR-0018 (Tier B
  eval harness contract)). `scripts/run-evals.mjs` loads the plugin with `--plugin-dir` and runs
  every call from an empty temporary folder, with user settings, every hook and every
  `CLAUDE.md` turned off and no tool allowed. Before, the model was never shown the plugin, could
  read the repository instead, loaded the maintainer's own instructions, and fired the
  maintainer's own hooks; loading the plugin alone also let its Stop hook replace the answer.
  Only the 18 chain cases count toward dispatch accuracy. The 16 hook cases stay under `evals/`
  for the G3 conformance rule, but no model dispatches a hook, so none is graded. The grader
  reads the component name at the start of the `DISPATCH:` line, strips the
  `nonfiction-studio:` namespace and ignores reasoning after the name, but still fails a hedge
  such as "drafting-partner or line-editor". The prompt asks for an agent or skill, never a hook
  handler. Each call gets 180 seconds, with one retry on timeout only, and the run logs the
  `claude` CLI version. Five eval case texts that did not name their caller, contradicted the
  shipped skill, or read two ways now say what they mean; no `expect` changed. Three live runs
  scored 14, 16 and 15 of 18 for about 7 cents each. The 70% threshold stays, re-examined
  against 18 cases, and the budget cap falls from $1.50 to $0.50; both rationales are recorded
  beside their constants.

## [0.2.0] - 2026-10-13

### Added

- **`scripts/checks/check-agent-guide-mirror.mjs`, a new Tier A check.** AGENTS.md says it
  mirrors `.claude/CLAUDE.md` for other agent tools and that the two "must change together,"
  but nothing checked that. The new checker requires their bodies - everything from the shared
  "Operating guide for AI coding agents" line onward - to be byte-identical once each file's own
  header and `.claude/CLAUDE.md`'s one-directory-deeper `../` link prefixes are normalized away.
  `scripts/check-links.mjs` now also scans `.claude/CLAUDE.md` specifically (not the rest of
  `.claude/`, which holds local, untracked settings): both the root-level and `docs/` scans
  silently skip hidden directories, so a broken relative link inside the coding-agent guide after
  its move to `.claude/CLAUDE.md` was invisible to CI; one was found and fixed by hand before this
  check closed the gap.
- **ADR-0017 (per-skill versioning), accepted 2026-10-06.** Every skill now carries its own
  semantic version as `metadata.version` in its frontmatter, with `metadata.updated`, and keeps a
  `HISTORY.md` beside its `SKILL.md`, newest first. The plugin's own version is unchanged and still
  versions the plugin as a whole. The starting history was derived from git: every skill that
  shipped in 0.1.0 starts there, the plugin-root fix adds a 0.1.1 row where it touched a skill, and
  the unreleased state-folder and adoption work moves each changed skill to an `unreleased` 0.2.0,
  or 0.1.2 where only wording changed. Standard 0.12, which this plugin pins, already required the
  version field; nothing checked it.
- **`scripts/checks/check-skill-versions.mjs`, a new Tier A check** (ADR-0017). It requires the
  two frontmatter fields, a `HISTORY.md` whose first row matches them, and well-formed rows in
  order. Against the latest release tag, a skill that changed must carry a version not yet
  released. Tier A now checks out the full history so the check can see the tag, and under CI a
  check that cannot see a tag fails instead of passing. With `--release <tag>`, `release.yml` runs
  it on a tag push and refuses the release while any history row still says `unreleased`.
- **ADR-0016 (adopting an existing book), accepted 2026-10-02.** The record decides how an
  author brings in a manuscript the plugin did not create. A new skill, `nfs-adopt`, adds only
  the state folder and a pointer that can name the book's own chapters folder, after an explicit
  yes; the author's files stay canonical and untouched. Word counts, snapshots, the AI-use log,
  the status board, and the gate's prose checks work at once. The style, brief, structure and
  claims elements are adopted one at a time, or never, and a book's own claim ledger is not
  converted. A book can name a heading after which its chapter files hold no prose. The
  implementation is described in the entries below.
- **`nfs-adopt`, a new skill: adopt an existing book in place** (ADR-0016). It plans with
  `ns-doctor --adopt-plan`, shows what it will add, what works at once and what stays
  unadopted, and only on an explicit yes writes the state folder, its README, and
  `nonfiction-studio.json` naming the book's own chapters folder. It never changes an author
  file, and it states how to undo the adoption. `nfs-adopt style`, `brief` or `structure` then
  takes on one more element, asks once before the plugin writes into a folder that holds the
  author's files, and hands off to `nfs-capture-voice`, `nfs-interview` or `nfs-outline`.
  Adopting `claims` is not available yet, so claim coverage, fact-checking, the apparatus and
  agent drafting stay unavailable in an adopted book.
- **`ns-doctor --adopt-plan [--chapters-dir=<name>]`, a read-only adoption plan** (ADR-0016).
  For one directory, without walking up, it reports the candidate chapters folders and their
  chapters with titles and word counts, a repeated trailing heading to propose as the prose
  boundary, bible folders that already hold the author's files, files that look like the
  author's own claim ledger, the README's title, any state folder or pointer already there, and
  uncommitted git changes. Its JSON is byte-identical across runs.
- **The pointer can name the chapters folder** (ADR-0016). `nonfiction-studio.json` may hold
  `"chapters_dir"` as well as, or instead of, `"state_dir"`. The name follows the state
  folder's name rule, and may not be a bible folder other than the chapters folder, `.git`,
  `.claude` or the state folder. Every hook, CLI and engine reads chapters from that folder,
  and the drafting agents' write scope follows it.
- **A prose boundary** (ADR-0016). `config.json` may set
  `"prose": {"ends_at_heading": "## Drafting apparatus"}`; everything from the first line equal
  to that heading to the end of a chapter file is working material, never counted, scored or
  scanned. One function, `hooks/lib/prose.mjs`, applies it wherever a chapter is read: word
  counts, the gate, the doctor, and the chapter loops of the CLIs. A book without the setting
  is measured exactly as before, and snapshots still copy the whole file.
- **The adoption record** (ADR-0016). An adopted book's `meta.json` carries an `adoption`
  object: the date, each element's state, and the bible folders shared with the author's files.
  The doctor reports each unadopted element as an `element-not-adopted` notice and reads none
  of its files; a malformed record is a finding. The gate skips `claim_coverage` and
  `quote_fidelity` without `claims`, and `stylometry` without `style`, naming the element. The
  session start's orientation block ends with a `Not adopted:` line. In a shared folder, agent
  write scopes narrow to the plugin's own files, so the author's files there stay out of reach.
- **ADR-0015 (state folder name), accepted 2026-09-30.** The record decides that each book's
  machine-managed state folder defaults to `_nonfiction-studio/` instead of `.studio/`. The new
  name identifies the plugin that owns the folder and stays visible in file browsers, and the
  folder gains a short README that explains it. An author can choose a different name, which is
  recorded in a committed, visible pointer file, `nonfiction-studio.json`, at the book root. A
  bad pointer never falls back to the default, and no flow creates a second state folder beside
  an existing book.
  The `nfs-doctor` skill performs every move with the author's consent. The implementation is
  described under Changed below.
- **`nonfiction-studio.json`, an optional state-folder pointer at the book root** (ADR-0015).
  It holds `{"state_dir": "<name>"}` and is read only from the book root. The name must be one
  folder name of 1 to 64 letters, digits, `_`, `-` or `.`, and may not be a bible folder,
  `.git` or `.claude`; the research-librarian's write scope follows the folder, so these limits
  are a security control. A missing, malformed or dangling pointer stops every write in the
  book, except a write that repairs the pointer itself, and never falls back to the default.
- **`nfs-doctor migrate` moves a legacy or unpointed state folder, and `nfs-doctor move-state
  <name>` renames a healthy one.** Both run one move routine after an explicit yes: refuse an
  existing target, change the pointer, rename with `git mv` inside a git working tree, add the
  folder's README, and re-run the doctor. `bin/ns-doctor` stays read-only and reports an
  unpointed folder or a bad pointer as a finding (exit 2).
- **The state folder carries a `README.md`.** It says what the folder holds, that it belongs in
  version control, that `config.json` is the only hand-edited file, and how to rename it.
  `nfs-new-book` writes it, and its re-initialize branch re-stamps it when it is missing.
- **`scripts/checks/check-state-folder-stanza.mjs`, a new Tier A check.** Every skill that reads
  or writes the state folder carries one byte-identical "Locate the state folder" section, whose
  name rule is checked against `hooks/lib/bible.mjs`. No skill or agent may name the state
  folder literally.

### Changed

- **Breaking: the default state folder is `_nonfiction-studio/`, no longer `.studio/`**
  (ADR-0015). Every hook, CLI, skill and agent finds the folder through one resolver, and the
  sample book, the fixture books and the book scaffold have moved. A book created by an earlier
  release keeps working once `/nonfiction-studio:nfs-doctor migrate` renames its folder or
  records the old name in `nonfiction-studio.json`; until then, every surface names the folder
  and the doctor rather than treating the book as missing, and `nfs-new-book` refuses to stamp a
  second state folder. `schema_version` stays "2". See MIGRATION.md, "State-folder note".
- A `state_dir` key in the personal settings file `.claude/nonfiction-studio.local.md` is
  dropped with a warning that names `nonfiction-studio.json`, because the folder's name belongs
  to the book, not to one author's settings.
- **Skills stop on an element the book has not adopted** (ADR-0016). The shared "Locate the
  state folder" section also resolves the chapters folder (`<chapters-dir>`), reads the
  adoption record, and stops before any write when an element on the skill's new "Elements
  this skill needs:" line is not adopted, naming `nfs-adopt <element>`. The files of any other
  unadopted element are treated as absent, because in an adopted book they are the author's.
  `nfs-build-apparatus` now carries the section, for its claims stop. Skills and agents name
  `<chapters-dir>/` instead of `chapters/`, and `check-state-folder-stanza.mjs` enforces the
  section, the Elements line and the new placeholder.
- **Chapter file names can be free-form** (ADR-0016). An adopted book keeps its own file names,
  such as `introduction.md` or `ch01-the-first-question.md`. The progress schema accepts any
  name that is not hidden and has no path separator, the chapter-list registry reads any slug,
  and a decision entry can attest `final` for any slug, matched as a whole token.
- **`overlap` says when it had nothing to compare against.** In any book, an empty source corpus
  is still a pass, but its detail now says that nothing was compared, rather than reporting a
  clean result over zero texts. In a book that has not adopted `claims`, `research/` is left out
  of the corpus.
- **`nfs-start` offers adoption first in a folder of existing writing**, in place of a new book.
  In an adopted book, it offers adopting another element in place of a new book, and marks the
  paths whose elements are missing instead of hiding them. `nfs-new-book` stops in an adopted
  book. Its description now names the adoption path as well.
- **Contributor records state what the code already does.** The coding-agent guides say the
  rule against planning-register IDs governs new content, which is how it has been applied.
  `agents/_chain-permitted.yaml` records that top-level `chain:` is a deliberate divergence from
  Standard section 3.7 and names its three readers. `scripts/ATTRIBUTION.md` lists the
  repository-authored files that sit inside the vendored folders. The U13 suppression in
  `askit.config.json` no longer states a skill count.
- **The Stop hook's thesis-alignment prompt skips without a thesis.** The prompt is told to
  reply with a skip, naming `nfs-adopt structure`, when its input states no thesis to compare
  against. A prompt hook cannot read the adoption record, so this skip lives in the prompt text.
- **The contributor guide for coding agents moved from `CLAUDE.md` to `.claude/CLAUDE.md`.** The
  repository root is also the plugin root, and Claude Code's strict plugin validator now flags a
  `CLAUDE.md` there, because a plugin cannot ship context that way. Claude Code still loads the
  file as project instructions from its new place. `AGENTS.md` stays at the root as the mirror
  for other agent tools.
- **The existing-writing guard's behavior tests now run on the Windows leg of Tier A, under Git
  Bash.** They were skipped on win32, because `bash` on PATH can resolve to WSL there, so the
  guard was never tested in the shell Claude Code uses on Windows. The test file now finds Git
  Bash from `git --exec-path` (or `NFS_TEST_GIT_BASH`), never uses WSL, and skips only when Git
  Bash is absent.
- **`.gitignore` now ignores Claude Code's local settings files**, `.claude/settings.json` and
  `.claude/settings.local.json`. Since the coding-agent guide became the one tracked file in
  `.claude/`, both showed as untracked in any checkout where Claude Code had written them.
- **The release runbook names the skill-history step.** `docs/releasing.md` now tells the
  maintainer to stamp every `unreleased` row in `skills/*/HISTORY.md` with the new tag and to
  bump `package-lock.json` with the three manifests, and it describes the release workflow's
  second check, which refuses a tag while any row still says `unreleased` (ADR-0017, per-skill
  versioning). It also says the version bump lands through a release-preparation pull request.

### Fixed

- **The SPK-02 Cowork execution probe could not produce a valid result.** Three defects, each a
  guaranteed false negative that would have fired a fail branch of ADR-0002 (Cowork hook
  execution) for reasons unrelated to Cowork, were corrected before the probe's first run:
  - The probe hook printed its context marker at the top level of its JSON output, which Claude
    Code silently ignores for SessionStart. It now nests the marker under
    `hookSpecificOutput.additionalContext`, the form the production hook already uses.
  - The subagent target, the `spike-memory` stub, was removed with the Phase 0 spike stubs.
    A dedicated stub, `examples/spikes/spk-02/spk02-probe-agent.md`, replaces it; the protocol
    copies it into `agents/` for the probe's duration and deletes it at cleanup.
  - The protocol branched from `build/phase-1`, which no longer exists; it now uses `main`.

  A Claude Code CLI run showed the original probe missing its context marker and the corrected
  probe passing all three observations. ADR-0002 records the corrections in a dated section;
  its decision rule is unchanged.
- **`nfs-new-book` no longer stamps an empty project beside an existing manuscript.** A folder
  with no book project holds existing writing when it contains Markdown files outside hidden
  folders and files (names beginning with a dot), other than a top-level `README.md`; ADR-0016 (adopting an existing book)
  records this definition. In such a folder, the skill's first check now stops and writes
  nothing. It names `nfs-adopt`, which adopts the writing in place, and suggests an empty folder
  for a new book. The SessionStart hook recognizes the same folders through the new
  `hooks/lib/existing-writing.mjs`. It sends a message there that names `nfs-adopt` and neither
  the new-book flow nor `nfs-start`, in place of the two-sentence D-17 (guided front door)
  message.
- **`nfs-doctor` no longer reports every chapter snapshot as badly named.** The PreToolUse hook
  writes snapshot timestamps with milliseconds and adds a `-N` counter on a collision, but doctor
  check 10 accepted only whole seconds and no counter. After any chapter overwrite, the doctor
  reported a `snapshot.bad-name` finding and exited 1. The check now accepts both timestamp
  forms, the counter, and any chapter file name. The hook's prune also stopped treating another
  chapter's snapshots as its own when that chapter's name starts with the same text followed by a
  dot: chapter `ch01` used to prune, and could delete, the snapshots of `ch01.x`.
- **Gating one chapter no longer prunes another chapter's gate reports.** The gate keeps the ten
  newest timestamped reports per chapter under `_nonfiction-studio/gate/`. It matched them by
  file-name prefix alone, so gating chapter `ch01` counted, and could delete, the reports of a
  chapter named `ch01.x`. The prune now accepts only `<slug>.<timestamp>.json` for the chapter
  being gated. The status board also parses a report's file name from the right, so a chapter
  whose name contains dots keeps its gate verdict on the board.
- **Every hook command now quotes `${CLAUDE_PLUGIN_ROOT}`.** The plugin system substitutes the
  install path before the shell runs a hook, so an install path containing a space split each
  command into several words and every hook failed. Claude Code's strict plugin validator now
  rejects the unquoted form, which failed Tier A's platform-validation step on every pull
  request. `scripts/check-hooks-schema.mjs` now requires the quoted form, and it takes each
  script path from its pattern match, so a checkout whose path contains a space no longer
  breaks it. The hook-starter template follows the same form.
- **The plugin-root `settings.json` had the same unquoted `${CLAUDE_PLUGIN_ROOT}` defect in
  `subagentStatusLine.command`, and nothing caught it.** `claude plugin validate` does not
  inspect `settings.json`, and `scripts/check-hooks-schema.mjs` read only `hooks/hooks.json`, so
  the fix above left this command splitting on an install path containing a space. The command
  is now quoted the same way, and `scripts/check-hooks-schema.mjs` now also reads the
  plugin-root `settings.json`, when one is present, and applies the identical quoting rule to
  `subagentStatusLine.command`.

## [0.1.1] - 2026-09-24

### Fixed

- **Marketplace installs: skills could not find their CLIs.** All eight CLI-backed skills
  (`nfs-build-apparatus`, `nfs-check-chapter`, `nfs-doctor`, `nfs-fact-check`, `nfs-new-book`,
  `nfs-quick-scan`, `nfs-status-dashboard`, `nfs-tour`) resolved the plugin root with a
  three-step lookup whose cache fallback (`find ... -maxdepth 3 -name "nonfiction-studio*" |
  head -1`) matched the marketplace-name-then-`nonfiction-studio` directory one level above a
  real marketplace install's actual root - the directory before the version folder - where
  `bin/ns-stylometry` does not exist. Every CLI-backed skill failed for a marketplace-installed
  author; `CLAUDE_CONFIG_DIR` was also ignored entirely. Found by the post-release clean-install
  test, 2026-09-24. Plugin-root resolution now reads `installed_plugins.json` in the Claude
  config directory first (the authoritative install record; a project- or local-scope entry is
  skipped unless the current working directory is its own `projectPath` or a descendant of it,
  so one project's install can never shadow another's; the newest installed version wins among
  what remains when more than one is present), then a local self-marketplace entry in
  `settings.json`, then a plugins-cache scan (both the versioned marketplace-cache layout and the
  legacy flat layout), then the current working directory for a dev-mode checkout - every
  candidate verified by confirming `bin/ns-stylometry` actually exists under it, and
  `CLAUDE_CONFIG_DIR` honored throughout plugin-root resolution. A `not-found` result also prints the config directory
  checked on stderr, so a halting skill can report it without a second resolver call. See
  ADR-0014 (plugin-root resolution) for the design.
  `tests/checks/plugin-root-resolver.test.mjs` is a layout-simulation test suite that guards it:
  it extracts the resolver line from all eight skills (byte-for-byte parity across all eight),
  executes it against fixture layouts covering a marketplace install, multiple installed
  versions, project/user install scope, a stale `installed_plugins.json` entry whose version
  folder is missing, cross-project isolation for project/local-scope entries, a missing
  `installed_plugins.json`, the legacy cache layout, a local self-marketplace, dev mode,
  malformed JSON, and `CLAUDE_CONFIG_DIR` precedence, and proves the old maxdepth-3 scan fails on
  exactly the layout this bug describes.
- `tests/checks/check-release-tag.test.mjs` hardcoded `v0.1.0` as its passing fixture and `0.1.1`
  as its drifted-manifest fixture; both assertions would have inverted the moment the tree
  crossed 0.1.1. It now reads `library.json`'s own version at test time and derives a
  guaranteed-different value for the drift case, so it cannot go stale against its own subject
  again. Its `after(cleanupGoldenClone)` hook was also dropped in the same edit as that fixture
  change and is restored here: every other `clone-helper.mjs`-based test file keeps it, and its
  absence here left a full tracked-tree copy behind in the OS temp directory on every run of this
  file.

## [0.1.0] - 2026-09-23

### Added

- **Checker coverage: three CI blind spots closed**, in three pieces:
  - The CLI routing-target checker (`scripts/checks/check-skill-cli-targets.mjs`) now also scans non-Markdown shipped files - `hooks/`, `bin/`, `scripts/`, `agents/`, `templates/`, `evals/`, `examples/`, and root-level non-.md files - for the same `bin/ns-<name>` routing-target shape it already caught inside Markdown, closing PF-30 (non-Markdown reference blind spot): a stale routing target inside a hook module's own comment, a scripts/ helper, or a root-level config file had nothing to catch it before, even though the same defect inside a SKILL.md already failed the check. The Markdown scope also now covers `output-styles/` (a shipped plugin folder that names live `bin/ns-<name>` routing targets in ordinary prose exactly as a SKILL.md does) and `.md` files under `hooks/`, `bin/`, `scripts/`, and `evals/`, which previously fell between the Markdown and non-Markdown scopes and were scanned by neither; `tests/`, home to this checker's own planted-violation fixtures, stays excluded from both scopes, and a file with a NUL byte in its first 8 KB is skipped as binary. No live defect was found in any of the newly scanned scope.
  - A new checker, `scripts/checks/check-link-labels.mjs`, runs as a new Tier A step, bringing the workflow to nineteen live steps: once an inline Markdown link's href resolves to a component's own reference page, `SKILL.md`, agent page, or `bin/` CLI, the link's label must still name that component as a whole token, closing PF-33 (label-versus-href blind spot). A fragment link (`#section`) is accepted when the label's GitHub-style slug matches the fragment, and a link inside a fenced code block or an inline code span is skipped as an illustrative example rather than a live cross-reference. Replayed against the earlier skill-rename history, the checker reproduces the exact 32 label defects that rename left behind on a pre-fix revision (14 README catalog labels plus 18 reference-page labels, each naming an old skill name next to an href already repointed at the renamed page) and the 18 reference-page labels alone on a later, partially fixed revision, with zero findings on the current tree's 117 component-page links. The scan scope also covers `output-styles/`, added for consistency with the sibling Markdown-scope checkers (`check-advertised-invocations.mjs` gained the same addition); the two shipped output styles carry no links today, so this adds no finding. A secondary rule flagging any bare component-name label whose href resolves to no component page at all was built and measured (0 failures on the live tree), then dropped after it reproduced a false positive on a plausible constructed shape: a bare component-name label intentionally linking to that component's own discussion on a different page. The shipped checker carries only the href-to-label rule.
  - The workspace-reference guard (`scripts/checks/check-workspace-refs.mjs`) gains a committed, hashed basename manifest (`scripts/checks/workspace-refs-manifest.json`: sha256 hashes only, no clear-text scratch-file names) that a clean CI checkout, with no scratch tree on disk at all, can read to enforce the guard's bare-filename form, closing PF-35 (workspace-refs blind on CI): that form previously derived its forbidden-basename set from a live walk of local scratch directories alone, so it could never fire in CI. The manifest is unioned with any live-derived basenames on a local run and reduced by every git-tracked basename, so a name that becomes tracked stops being forbidden with no manifest edit; `--write-manifest` regenerates it deterministically. One class stays local-only: a basename containing a character outside `[A-Za-z0-9_.-]` cannot be reduced to a hashable token, so it is enforced locally only, not on CI - today a single scratch-tree basename. The scan scope also now covers `output-styles/`, a shipped plugin folder that had nothing scanning it for any of this guard's three reference forms before.
- **Wave 1 exit** (ADR-0013, wave 1 exit surfaces), closing roadmap rows 1.8 and 1.10, the last two rows of Wave 1, in eight pieces:
  - A per-project settings file, `.claude/nonfiction-studio.local.md` (`hooks/lib/settings.mjs`, OPP-P11 per-project studio settings): a YAML-frontmatter-fenced schema v1 (`gate_mode`, `thresholds`, `routing_enforce`, `output_style`), found by walking up from the current directory the same way the book root itself is found. Corruption is warn-and-default at two granularities: a whole-file failure (unreadable, no frontmatter fence, invalid YAML, or non-map frontmatter) yields empty settings and one warning sentence; a per-key type or enum failure drops only that key, keeps every valid sibling, and names the dropped key in a `droppedKeys` array. `hooks/lib/gate-engine.mjs`'s `loadGateConfig` overlays `gate_mode` onto the top-level `gate.mode` and shallow-merges `thresholds` over `config.json`'s own, strictly before the D-03 (layered Stop gate) structural coercions - a settings file can raise gate strictness but can never un-coerce `thesis_alignment` or `quote_fidelity` back to blocking, because the settings schema has no per-check mode key for the coercion to be bypassed through. `docs/formats/settings.md` is the normative page.
  - Two output styles, `manuscript` and `review` (`output-styles/`, OPP-P17), shipped as a new plugin component class: prose-first drafting responses and terse verdict-first tabular responses, respectively. `nfs-new-book` offers a consented choice once per project; neither is ever forced (`force-for-plugin` is unset on both). A live platform probe found that activation requires the **namespaced** settings value `nonfiction-studio:<style name>` - a bare frontmatter name, a bare filename slug, or a wrong-casing namespaced form all silently fail with no error - so the offer composes and writes this exact value into the project's own `.claude/settings.local.json` on explicit consent, merging rather than overwriting. This is a second, project-scoped consented-write path alongside the `doctor` skill's pre-existing, still-sole USER-scope write (the one-time statusline install); see `docs/reference/output-styles.md`.
  - `SessionStart` gains `initialUserMessage` (OPP-P12 zero-friction first session) and `reloadSkills`, both nested under `hookSpecificOutput` per a live probe (a top-level placement is silently ignored). `initialUserMessage` opens the studio dispatcher unprompted, but only when no book project is found and the directory is truly empty (an allowlist guard against hijacking an unrelated project's first turn). `reloadSkills` fires when a generated project `book-context` skill exists (see the next item). The same-session-liveness half of this acceptance criterion is adapted, not met: a skill written mid-session is invocable only starting the next session or a resume, confirmed by probe, and every document describing the feature says so.
  - `nfs-new-book` can generate a project-committed `book-context` skill at `.claude/skills/book-context/SKILL.md` (OPP-P12 zero-friction first session): a quick-reference assembled from the bible content at generation time - thesis one-liner, top three style rules, chapter map, and open-claims count - each line naming the file or CLI it was read from. Generated only on an explicit yes; declining, or running in a non-interactive session, writes nothing, and the offer repeats on a later `nfs-new-book` run only while the file remains absent. See `docs/privacy.md` for what it contains and how to remove it.
  - Chat-surface compliance parity (OPP-P09): the six agent-dispatching skills (`nfs-capture-voice`, `nfs-draft`, `nfs-fact-check`, `nfs-interview`, `nfs-outline`, `nfs-research`) now carry a byte-identical verify-then-append compliance stanza, checked for byte-identical presence by a new Tier A checker (`scripts/checks/check-compliance-stanza.mjs`) that derives the dispatching-skill set from each skill's own frontmatter `chain:` list rather than a hardcoded roster. A skill counts existing `ai-use-log.jsonl` records targeting each file it is about to write, re-counts after writing, and appends its own record only when the count did not increase - so a hook-backed surface never gets a duplicate. `ns-doctor` gains a twelfth check reporting per-chapter "uncovered writing window" notices and the exact coverage fraction; the fraction lives on the doctor report because the disclosure-report skill that would otherwise host it is Phase 2, unshipped.
  - `ns-overlap`, the ninth shipped CLI, and its engine (`hooks/lib/overlap-engine.mjs`, OPP-D10 local overlap check): local n-gram overlap detection between chapter prose and an author's own research corpus, with no network access. The corpus is every file in `research/packets/*.md`, every non-empty `verbatim` field in `research/evidence-log.md`, and (when present) every file in `context/prior-work/*.md`. Both the chapter text and every corpus text are normalized identically (Unicode NFC, case-fold, typographic-to-straight quotes, whitespace-run collapse) before an 8-word shingle comparison chains matching shingles into maximal spans; a merged span of at least 15 words (overridable via `thresholds.overlap_min_words` or the CLI's `--min-words`) is a finding naming both locations. A chapter span sitting inside a properly quoted-and-anchored passage is excluded as already attributed, reusing the claims engine's own quoted-span helper, and that exclusion is reported as an informational count rather than dropped silently. `overlap` also registers as the seventh gate check, warn-mode by default and, unlike `quote_fidelity` and `thesis_alignment`, not structurally coerced - it is fully deterministic, so an author can opt it all the way to `block` via the normal double opt-in. The gate check calls the identical `findOverlaps`/`discoverCorpora` functions the CLI does, so the two can never compute overlap differently, satisfying two of D-05 (five shipped CLIs)'s three growth-policy questions. Ships with `docs/reference/cli/ns-overlap.md` and a fixture set at `tests/engines/fixtures/overlap/`.
  - Model-tier and chain-edge enforcement at agent dispatch (`hooks/pre-tool-use.mjs`, D-18 in-plugin model routing, OPP-P05 routing enforced at dispatch): dispatching a plugin agent (`nonfiction-studio:<slug>`, matched on a `tool_name` of `Agent` or `Task`) with an explicit model override that disagrees with the agent's own declared `model:` frontmatter now warns, citing both the declaration and the request; an agent declaring `model: inherit` never warns on model, and omitting the override entirely stays silent, since the platform then resolves to the declaration anyway. `agents/_chain-permitted.yaml`, previously enforced only at lint time, is now also a runtime contract: when the dispatching context is itself a plugin agent, dispatching a further agent along an edge that file does not list warns, naming both agents; a main-session dispatch never triggers this chain check. No separate routing-registry file was built - both rules read `agents/<slug>.md` frontmatter and `agents/_chain-permitted.yaml` directly, on demand, rather than duplicating either into a new file that could drift out of sync. Both checks default to a warn-only `additionalContext`; the settings file's `routing_enforce` key (`off`, `warn`, or `block`) can turn a warning into a deny with the identical wording, or silence the branch entirely. A settings-file problem silences this branch only on a whole-file failure or when `routing_enforce` itself is the individually dropped key; a warning naming a different, unrelated key no longer silences a validly configured `routing_enforce` - a narrower rule adopted after a live review reproduced the broader rule letting an explicitly configured `routing_enforce: block` go silently dark beside an unrelated typo elsewhere in the same file.
  - Both shipped config templates (`templates/config-defaults.json`, `templates/book-scaffold/.studio/config.json`) are now proven, by a gate-suite parity test, to carry exactly `DEFAULT_GATE.checks`'s key set, closing PF-28 (config template divergence): the divergence was latent, not live, since `loadGateConfig` already merged from `DEFAULT_GATE` for any check name a template omitted.
- The `nfs-` skill naming convention is now machine-enforced in `scripts/check-frontmatter.mjs`, beside the pre-existing agent name-matches-filename check, closing PF-29 (skill-directory existence gaps): every directory under `skills/` must contain a `SKILL.md` (rule 4; the per-skill loop already read every SKILL.md at this point to validate its frontmatter, so this rule formalizes and pins enforcement the per-skill loop already provided rather than adding a new enforcement mechanism); every directory that does must carry a name matching `^nfs-[a-z0-9]+(-[a-z0-9]+)*$`; every `SKILL.md`'s `name:` frontmatter field must equal its containing directory name; and every `library.json` `components.skills[]` entry must also match the naming pattern. Each rule is mutation-tested against a planted violation in `tests/checks/check-frontmatter.test.mjs`, so the convention binds every skill added from here on rather than living only in a planning document.
- ADR-0012 (voice verdict scope), accepted 2026-08-29: the chapter voice verdict will move from the shipped capped-sum drift score to the largest standardized deviation against a null calibrated from the author's own corpus (measured AUC 0.984 and 0.987 on two genuine prose sources against 0.532 and 0.667 for what ships); a second tier moves the blocking verdict to book scale for authors whose base rates cannot support a chapter-scale verdict; the baseline gains per-marker noise scales at the next `marker_set_version`; and voice registers ship advisory-only, which closes roadmap row 1.7 (voice registers)'s feature half on honest terms. The ADR records decisions only and authorizes no code; implementation is scheduled as its own wave, which will also rework the capture flow (PF-25, voice-capture write contract). ADR-0011 (tranche 2 decisions) gains an amended-by pointer, since its Decision 3 (budget 25, per-marker bound) retires when the implementation lands.

- Agent identity resolution from the hook envelope, activating two previously dormant guards: the research-agent write-scope containment, F-AG-01 (dormant write-path containment), and the web research gate that blocks unapproved online lookups, F-AG-02 (web gate unenforced). `ai-use-log` entries now attribute chapter writes to the real acting agent instead of a placeholder, D-10 (compliance layer is a feature). Recorded in ADR-0007 (agent identity resolution).
- A verbatim quote ledger field and a quote-fidelity engine, D-07 (claim ledger), plus a `quote_fidelity` quality-gate check registered warn-only by construction, D-03 (layered Stop gate).
- The untrusted-fetch envelope hook, OPP-P04 (untrusted-source envelope): wraps every WebFetch and WebSearch result in an untrusted-content envelope (a preamble stating the content is data, not instructions, plus a per-fetch nonce fence a hostile payload cannot forge) before Claude sees it, and appends one append-only record per fetch to `.studio/logs/fetches.jsonl`, D-06 (single-writer state discipline).
- `ns-notes`, the seventh shipped CLI, OPP-D05 (apparatus generator): generates Chicago-style endnotes, a deduplicated bibliography, index-term candidates, and a needs-attention list from the evidence ledger. Read-then-emit only - it never writes to `research/evidence-log.md`, `research/sources.md`, or `chapters/*.md`, only to `production/{endnotes,bibliography,index-candidates,apparatus-attention}.md`. Ships with `hooks/lib/citation-styles/chicago.json` (the Chicago style expressed as data) and the `nfs-build-apparatus` skill. Recorded in ADR-0009 (apparatus CLI and D-05 (five CLIs) growth).
- `nfs-quick-scan` and `nfs-tour`, two onboarding skills closing OPP-D17 (five-minute first win): `nfs-quick-scan` measures 500 to 1000 pasted words with the existing `ns-stylometry --measure` mode and reads the same prose for sentences needing a source, writing only to a temp file, never the repo. `nfs-tour` runs a disposable copy of the sample book through a real gate pass, a planted AI-residue violation, a real block, and a recovery, without ever modifying `examples/`. `docs/quickstart.md` documents the fast path, and `README.md`'s Quickstart now leads with it.
- `scripts/checks/check-workspace-refs.mjs`, a Tier A check closing C2 (enforcement theater): derives the forbidden-directory set from `.gitignore` and scans the shipped tree for three plain-text forms of a reference to scratch workspace content that vanishes on a clean checkout.
- `ns-statusline`, the sixth shipped CLI, and its engine: a zero-token deterministic status view of active chapter, word progress against target, open claims, drift band, and gate state, per OPP-P03 (studio HUD). Ships via a `subagentStatusLine` declaration plus an explicitly consented, one-time install step in the `nfs-doctor` skill; `ns-doctor` itself stays read-only without exception. Recorded in ADR-0008 (status HUD and CANON 3.5).
- Tier B model-integration CI, triggered by manual `workflow_dispatch` only, on `CLAUDE_CODE_OAUTH_TOKEN` subscription authentication rather than an API key; a shared, honest three-state credential decision (`scripts/lib/credential-mode.mjs`) used by both `scripts/run-integration.mjs` and `scripts/run-evals.mjs`, replacing a probe that could only prove the `claude` binary existed, never that anyone was authenticated - F-CI-02 (Tier B trigger contradicts D-20). A dispatch-accuracy failure threshold (`scripts/lib/dispatch-threshold.mjs`) so a genuinely broken dispatch table now turns a live Tier B run red. Recorded in ADR-0010 (Tier B trigger and credential).
- A tag-triggered release workflow (`.github/workflows/release.yml`) that verifies a pushed version tag agrees with `library.json`, `package.json`, and `.claude-plugin/plugin.json` before publishing a GitHub release from `RELEASE-NOTES.md`.
- `CHANGELOG.md`, `RELEASE-NOTES.md`, and `MIGRATION.md`, closing F-ST-11 (no release automation), F-DX-13 (no shipped versioning policy), and F-DX-14 (no changelog).
- `ns-status`, the eighth shipped CLI (D-05, five shipped CLIs, now eight): a deterministic, read-only project chapter board and whole-book totals computed from `.studio/progress.json`, `.studio/config.json`, and the newest gate report per chapter slug under `.studio/gate/`. The `nfs-status-dashboard` skill now narrates this CLI's JSON output in a single Bash call instead of listing `.studio/gate/`, parsing filenames, or extracting a drift number out of report prose itself.
- The chapter promotion ceremony and automatic demotion: reaching the terminal `final` status now requires a dated human attestation entry in `context/decisions.md` (actor `author`, all required fields present, `links` naming the chapter slug). `hooks/post-tool-batch.mjs` automatically falls a chapter back to `revised` when it is edited after reaching `final`, or found `final` with no matching attestation even with no chapter write in the current batch, so the board cannot claim a chapter is finished after it changed. The eligibility predicate has one shared implementation between the hook and the board.
- A frozen, labeled drift-calibration scenario suite (`tests/engines/fixtures/drift-scenarios/`), used to recalibrate the stylometry drift budget against measured, ground-truthed scenarios rather than by inspection.
- `scripts/checks/check-skill-cli-targets.mjs`, a Tier A checker that scans `skills/**/SKILL.md` for `bin/ns-<name>` routing-target references and asserts each named CLI is actually shipped under `bin/`, closing F-CI-07 (dispatcher and CLI-wrapper skills uncovered).
- `scripts/checks/check-component-counts.mjs`, a Tier A checker that derives the true CLI and skill counts from the tree at run time and fails on a stale prose claim about either total, naming the file, line, claimed value, and true value, and reporting every violation rather than stopping at the first - the same remedy `check-workspace-refs.mjs` already proved, applied to the stale-component-count defect that recurred across four separate fixes in the previous wave.
- `scripts/checks/check-advertised-invocations.mjs`, a Tier A checker that scans every shipped Markdown location for the advertised invocation form `/nonfiction-studio:<name>` and fails on any name with no matching `skills/<name>/` directory, excluding `docs/adr/` and `docs/gates/` (dated historical records) - closing PF-09 (revise-pass phantom) and the remaining half of F-CI-07 (dispatcher and CLI-wrapper skills uncovered), the CLI-wrapper half of which `check-skill-cli-targets.mjs` already closed in tranche 2. A companion pin test, `tests/checks/studio-routing-pin.test.mjs`, asserts `skills/nfs-start/SKILL.md`'s own routing summary line still names its current eleven targets in order, so a route silently dropped, renamed, or added fails loudly instead of shipping unnoticed.
- `ns-stylometry --explain`, closing half of roadmap row 1.7 (voice registers): renders the per-marker data `computeDrift` already computed but never returned or printed - each marker's baseline value, measured value, honest (uncapped) deviation, actual contribution to the score, whether the per-marker contribution bound was binding for it, and whether it crossed the per-marker tolerance band, ordered by contribution descending so the marker that drove the verdict reads first. Composes with both the human-readable and `--json` output modes rather than replacing either, leaves the exit-code taxonomy unchanged, and writes nothing to disk; a `--json` consumer who never passes the flag sees the same output shape as before it existed.
- `ns-doctor` gained an eleventh check, style-profile structure and baseline consistency, closing the deterministic half of F-CI-08 (voice quality unchecked) and making true two behaviors `docs/formats/style-profile.md` already promised but nothing enforced: a `captured`/`sample_count` disagreement between `context/style-profile.md`'s `Baseline reference` block and `config.json`'s stylometry baseline, and a broken `Exemplars` sample path. A pre-capture stub (no `# Style profile` heading, the legitimate state `templates/book-scaffold/context/style-profile.md` ships in) is a NOTICE, not a finding, unless `config.json` already carries a baseline, in which case the mismatch (a baseline with no captured profile) is a finding. Once populated, the seven required sections must be present and in order, and the `Baseline reference` block's three fields must all be present. Parsing stays tolerant by design: a heading scan plus a small field-block parse, not a full Markdown parser. `examples/sample-book/context/style-profile.md` carried a stale `captured` timestamp against its own `config.json` (a re-capture, roadmap row 1.7, updated one file and not the other, the same defect class PF-17 (stale word counts) named); it is now reconciled. The weakened 3-of-7-section test in `tests/schemas/schemas.test.mjs` is superseded by the dedicated engine-level tests in `tests/engines/doctor.test.mjs`, which drive the new check directly instead of re-checking section-header strings against a golden fixture with no owning validator behind them.
- `tests/engines/scaffold-instantiation.test.mjs`, closing F-CI-06 (scaffold untested): clones `templates/book-scaffold/` into a temp dir, applies the exact `{{DATE}}`, `{{DATETIME}}`, `{{BOOK_TITLE}}`, and `{{PLUGIN_VERSION}}` substitutions `skills/nfs-new-book/SKILL.md` Steps 5-6 specify with fixed deterministic values, and proves the result doctors clean: `bin/ns-doctor --json` exits 0 with zero findings and the `style-profile.not-captured` NOTICE present, cross-checked against a direct `runChecks` call, closing the seam with the eleventh check above. The raw, un-substituted scaffold was checked directly and already doctors clean today, because none of the four templated fields is validated for format or content, only for being a string, so it cannot serve as a load-bearing negative control; the negative control instead corrupts a clone's `.studio/progress.json` into invalid JSON and asserts doctor fails on it.
- `scripts/verify-sample-book.mjs`, the existing 45-check sample-book integrity verifier, now runs as a Tier A step, closing F-CI-12 (orphaned integrity script). The three resolution checks (progress.json schema, marker-to-ledger, ledger-to-SRC) previously shipped with no CI enforcement; they are now wired into `.github/workflows/tier-a.yml` to run on every PR.
- The repository's public-facing contributor guides, written ahead of the public flip: `CONTRIBUTING.md` (prerequisites, setup, the Tier A battery as it runs locally, the two test suites, TDD and mutation-proof expectations for a new check or engine, commit-message style, the `nfs-` skill naming convention, the hook fail-open posture, where architecture decisions live, the Tier B contract, and the release process), `SECURITY.md` (private vulnerability reporting, the hook security surface, and what fail-open means for a reporter), `CODE_OF_CONDUCT.md` (Contributor Covenant 2.1 by reference), `CLAUDE.md` with an `AGENTS.md` mirror (the operating guide for a coding agent working in this repository), and `docs/architecture.md` (a contributor-facing map of the component model, the project bible, the deterministic quality gate, the enforcement layer, and the CI tiers, grounded in the shipped code and ADRs).
- GitHub issue forms (`.github/ISSUE_TEMPLATE/bug_report.yml`, `feature_request.yml`, `config.yml`) and a pull request template (`.github/pull_request_template.md`), the repository's first structured intake for public issues and pull requests.
- `docs/releasing.md`, the maintainer's release runbook (the `RELEASE-NOTES.md` entry shape and the version-bump-to-tag-push sequence), moved out of `RELEASE-NOTES.md` so that file, which `.github/workflows/release.yml` publishes verbatim as the GitHub release body, carries only release entries; `CONTRIBUTING.md`'s release-process section and `MIGRATION.md` now point to it.

### Changed

- All fourteen skills renamed to the `nfs-` prefix convention, closing PF-02 (short skill names) and PF-03 (quality gate skill name): `build-apparatus` to `nfs-build-apparatus`, `capture-voice` to `nfs-capture-voice`, `doctor` to `nfs-doctor`, `draft-chapter` to `nfs-draft`, `fact-check-pass` to `nfs-fact-check`, `init-project` to `nfs-new-book`, `intake-interview` to `nfs-interview`, `outline-book` to `nfs-outline`, `quick-scan` to `nfs-quick-scan`, `research-pass` to `nfs-research`, `run-quality-gate` to `nfs-check-chapter`, `status-dashboard` to `nfs-status-dashboard`, `studio` to `nfs-start`, and `tour` to `nfs-tour`. A skill's short invocation form shares a namespace with every other installed plugin, and most of these names were ordinary enough words or phrases that any other plugin could plausibly claim them first; the house convention across sibling plugin libraries is to prefix for exactly this reason. Four names also improve on the original rather than merely prefixing it, because the old name no longer named the job well: `run-quality-gate` becomes `nfs-check-chapter` and `init-project` becomes `nfs-new-book` because those are the words an author actually reaches for, `intake-interview` becomes `nfs-interview` for the same reason, and `studio` is renamed rather than prefixed to `nfs-start` because `nfs-studio` would stutter (`nfs` already expands to non-fiction studio) and exempting the single most collision-prone name in the set from the convention would defeat the point of adopting it. All eight fake verb-alias clauses (`/draft`, `/factcheck`, `/book-init`, `/interview`, `/outline`, `/research`, `/gate`, `/status`) are deleted from every SKILL.md's frontmatter and reference page, closing PF-05 (verb aliases) and PF-11 (verb aliases unregistered): this plugin ships no `commands/` directory, so none of these was ever a registered command to migrate, only documentation shorthand, and the new short skill names are now the typeable verbs themselves. Recorded in ADR-0003 (skill invocation ergonomics)'s dated amendment. See `MIGRATION.md` for the full old-to-new invocation table.
- `README.md` rewritten as a full front page, replacing the 63-line placeholder: hero block with badges and section navigation, a table of contents, marketplace-first install instructions for the `prisant-labs/agent-plugins` catalog, the six quality-gate checks explained with a diagram of the governed loop, and a complete catalog of every shipped skill, subagent, and CLI with a description of each. The Surfaces table, the self-sufficiency statement, the privacy note, and the MIT-plus-Apache-2.0 license split carry over unchanged in substance, including the Cowork caveat, which stays as written until SPK-02 (Cowork execution spike) runs per ADR-0002 (Cowork hook execution). Component counts in the new text are the ones `scripts/checks/check-component-counts.mjs` enforces; no unenforced count was introduced.
- Six skill verb triggers rephrased from "legacy" framing (implying a deprecated slash command) to "alias" framing (this plugin has no `commands/` directory at all, so no verb was ever a registered command to deprecate) - F4 (verb vocabulary).
- The Stop hook's check list now derives from the quality gate engine's own registry instead of a separately hand-maintained copy, and a third duplicated `foldForCompare` implementation was collapsed into the shared module.
- Self-sufficiency scanning closed blind spots in its scanned-file set (`examples/` was previously unscanned for provider-key patterns) and gained negative tests proving each checker can genuinely fail on a planted violation, not only pass - F6 (checker negative tests), F7 (scan-set blind spots).
- A second detector, `scanPromptInjection`, was built to flag instruction-override phrasing directed at an assistant in fetched web content, then adversarially tested and removed across four review rounds: every narrowing tried, down to its tightest form, false-positived on realistic content in the exact domains the untrusted-fetch hook scans (support FAQs, changelogs, security blogs, and ordinary developer documentation), because pattern matching could not separate an imperative addressed to an assistant from the same words used to describe, report, or instruct a human reader. This hook does not attempt instruction-override detection, by deliberate decision, not oversight; the unconditional wrap and fence remain the actual defense regardless of scanner findings, per AR-07 (security, privacy and safety) and D-13 (security posture).
- Stylometry drift scoring corrected: `type_token_ratio` is now a length-invariant moving average over 100-token windows instead of a flat ratio that fell monotonically as text grew, and no single marker's contribution to the drift score may exceed one third of the configured budget (`MARKER_CONTRIBUTION_DIVISOR`), so a single near-zero-baseline marker can no longer decide a verdict alone.
- The default drift budget (`DEFAULT_DRIFT_SCORE_MAX`) recalibrated from 35 to 25 against the new labeled scenario suite, closing a gap where a chapter stripped of every contraction and every first-person pronoun (the canonical ghostwriting signature) passed at the old default. Every scaffolded book carries an explicit `thresholds.drift_score_max`, so only a book that omits the key from `.studio/config.json` sees the new default.
- A stylometry baseline now carries a `stylometry.baseline.marker_set_version` field; `computeDrift` refuses to score a baseline captured under a different marker set version, raising a named `StaleBaselineError` that names `nfs-capture-voice` as the remedy. `bin/ns-stylometry --measure` emits the version alongside the marker vector so the capture path carries it by construction.
- The voice verdict is now the largest standardized deviation (max `|z|`) against a null calibrated from the author's own voice corpus, replacing the capped-sum rule ADR-0011 (tranche 2 decisions) set: that rule was measured, on ADR-0012 (voice verdict scope)'s own probe, to discriminate a planted ghostwriting signature from ordinary chapter-to-chapter voice variation at AUC 0.53 on real prose - a coin flip. Each marker's deviation is standardized against a per-marker noise scale read from a five-rung calibration ladder (`spans: [550, 1100, 2200, 4400, 8800]` words, log-linear interpolation between rungs, clamped beyond either end), and the threshold is the stored empirical 0.99 null quantile at that same word count - never an assumed constant. `marker_set_version` moves to 5; a v4 baseline is rejected outright, with recapture via `nfs-capture-voice` as the only remedy (every book needs a fresh baseline before this release's gate can score any of its chapters again). The gate's stylometry check is now two-tier and regime-aware (ADR-0012 Decision 2): capture measures detectability (the ghostwritten-vs-honest AUC at the shortest rung against a 0.95 bar) and assigns `"chapter"` or `"book"` regime accordingly. Chapter regime scores and blocks each chapter individually, skipping stub or empty chapters under 50 scorable words as advice; book regime blocks on the aggregate alone, and only once it reaches 2,200 scored words - below that floor the check reports pass-with-advice and never blocks. The gate report's `stylometry` check entry gains a structured `drift` sibling to `detail` (`{ regime, statistic, threshold, worst_marker, worst_chapter, per_chapter, skipped }`), closing PF-14 (structured drift field) - a consumer no longer has to parse the statistic and threshold out of prose. `bin/ns-stylometry` gains `--calibrate` (runs the five-rung calibration recipe over a voice corpus, refusing under 2,200 usable words), `--by-register` (advisory-only comparison against author-labeled register buckets configured in the new `stylometry.registers`, verbatim-labeled so it is never mistaken for a blocking verdict), and passage attribution in `--explain` (the worst marker's most locally deviant 100-token window, reported as a 1-indexed word-offset range) - closing roadmap row 1.7 (voice registers) on honest terms. `nfs-capture-voice` is now computational (PF-25, voice-capture write contract, closed): the agent persists every writing sample under `context/samples/` before calibrating, then writes the full v5 baseline (`markers`, `marker_set_version`, `calibration`, `captured`, `sample_count`, and a one-sentence `method` provenance field) via read-modify-write, and discloses the calibration cost and the resulting regime in plain language before and after the run. A new independent voice corpus (`examples/sample-book/context/samples/voice-corpus-01.md` through `-03.md`, three files, ~3,500 words, disjoint from the two scored chapters) calibrates the shipped sample book's baseline; its sparse first-person voice lands it honestly in the book-scale regime, which is the demonstration, not a defect. `examples/fixtures/voice-drift` becomes the chapter-regime demonstration fixture instead, with its own calibrated author voice and its own independent corpus, planted to block per chapter. `thresholds.drift_score_max` is retired: it is readable but ignored for one release (a config that still sets it draws a one-time deprecation notice, once in the gate check's `detail` and once on `ns-stylometry`'s stderr, before becoming an error in a future release); `MARKER_CONTRIBUTION_DIVISOR` is gone outright. `thresholds.stylometry_marker_tolerance` (the advisory per-marker flag band) is unchanged.
- `README.md`'s Install section corrected the marketplace install suffix from the marketplace repository's name to the marketplace's registered name (`/plugin install nonfiction-studio@prisant-labs`, not `@agent-plugins`), and the "Runtime" row in "At a glance" no longer claims a runtime dependency, since hooks and CLIs parse YAML with a vendored subset parser and the `yaml` package in `package.json` is a CI-checker-only dependency.
- `CLAUDE.md`, `AGENTS.md`, `CONTRIBUTING.md`, and `docs/architecture.md` restated the plugin's component totals directly instead of pointing at the README's canonical "At a glance" table, which would have added four more sites for `scripts/checks/check-component-counts.mjs` to see go stale at the next growth event and broken that checker's forward-growth simulation's exact count of real sites; all four now point at the table instead of restating the numbers.

### Fixed

- The vendored YAML-subset parser (`hooks/lib/mini-yaml.mjs`) now throws, naming the 1-based line number, on a repeated key within one mapping and on a nested child line whose leading indentation mixes spaces and tabs, instead of silently taking the last value or misparsing the line into a garbled scalar - closing PF-36 (mini-yaml parser residual gaps). Both consumers already fail safe on any parse throw: the settings reader (`hooks/lib/settings.mjs`) returns empty settings with a one-sentence warning naming the file, never a partially-applied value, and the chain-permission reader (`hooks/lib/routing.mjs`) returns a null contract, leaving the dispatch hook fail-open to silence on a malformed `agents/_chain-permitted.yaml`, the same posture it already held for any other unreadable chain file. A companion test now pins that the real, shipped `agents/_chain-permitted.yaml` itself parses cleanly, so an accidental duplicate key landing in that file would fail loudly instead of only going silent in theory.
- Overlap-finding and evidence-log sort order (`hooks/lib/overlap-engine.mjs`) now uses plain code-unit comparison instead of `localeCompare`, matching the precedent already set in `hooks/lib/apparatus-engine.mjs`, closing PF-37 (overlap findings sort unpinned across ICU builds): `localeCompare`'s collation order depends on the ICU data a given Node build ships with, so identical overlap findings could sort differently across otherwise-identical CI runners. `ns-overlap`'s sample-book output is unchanged byte-for-byte.
- `skills/nfs-new-book/SKILL.md` Step 6 restated the plugin version as a literal `0.1.0`, both for the `{{PLUGIN_VERSION}}` substitution and in the illustrative `.studio/meta.json` block: the same defect class PF-23 (stale version literal) named, a shipped instruction copying a value a manifest owns. The step now instructs reading the `version` field from `PLUGIN_ROOT/.claude-plugin/plugin.json` (`PLUGIN_ROOT` is already resolved by Step 4) at instantiation time instead of writing a number, so a future plugin version bump can no longer leave this skill scaffolding a stale `plugin_version_at_creation`. PF-26 (init-project version literal). `tests/checks/version-literals.test.mjs`'s hand-curated whitelist was evaluated for this site and found unable to cover it: its comparison pattern matches only a bare integer inside backticks, the shape built for `marker_set_version` comparisons such as "equals `2`", and cannot match a dotted version string like `0.1.0`, confirmed by testing the regex directly against both the corrected and the uncorrected prose. Extending it would mean rewriting the mechanism rather than curating an entry into it, so no whitelist entry was added; `tests/engines/scaffold-instantiation.test.mjs` (which already reads `plugin.json` at runtime rather than trusting a literal) needed no change and its five tests still pass unmodified.
- `node scripts/check.mjs --profile plain-plugin` surfaced fourteen `skill-registration` (U13) warnings, one per shipped skill, after the rename. The vendored `scripts/checks/skill-registration.mjs` resolves the registered-skill set only from `library.json` `components.skills[]` entries that carry a `path` field, an object shape; this plugin's `library.json` declares `components.skills[]` as a flat array of bare skill name strings: the inventory contract ADR-0006 (manifest authority split) assigns to `library.json`, whose flat string-array shape `scripts/checks/check-inventory.mjs` enforces as the exact, bidirectional component-inventory contract. Converting the array to path-object entries was tested directly: U13 then reports 0 warnings, but `check-inventory.mjs` fails with 28 errors, because its inventory-equality check treats each array element as a hashable name, not a descriptor object. The two checks require mutually exclusive shapes for the same field, so U13 cannot observe this plugin's registration as shipped. Ruled and recorded as a suppression in `askit.config.json` (reqId `U13`, with the full reason inline), the documented, never-silent local-mode waiver mechanism `scripts/lib/suppressions.mjs` provides; `check.mjs --profile plain-plugin` now reports 0 errors, 0 warnings, with all fourteen U13 findings still produced internally, each marked `suppressed: true` and carrying the recorded reason rather than being silently dropped. PF-31 (unregistered skills warnings).
- `MIGRATION.md`'s marker-set paragraph restated a value the engine owns and had gone stale: it said the current version is 3 and it moved twice, while `CURRENT_MARKER_SET_VERSION` is 4 and it has moved three times. The paragraph now names the constant as the value's owner instead of restating the number, per the pattern PF-23 (stale version literal) established, and enumerates all three moves as dated history. The same file also gained a temporary caveat that a fresh voice capture may draw doctor findings until the voice-verdict wave reworks the capture flow (PF-25, voice-capture write contract), with `docs/formats/style-profile.md` named as the normative grammar in the interim. PF-27 (MIGRATION marker-set note stale).

- `scripts/checks/check-skill-cli-targets.mjs` scanned only `skills/**/SKILL.md`, so a broken `bin/ns-<name>` routing-target reference anywhere else in shipped Markdown - an agent's own prose, a reference doc, an example fixture note, a scaffold template, or a root-level doc - had nothing to catch it, the exact same defect class the checker already caught inside a SKILL.md file. The scan scope now covers every git-tracked `.md` file under `agents/`, `docs/`, `examples/`, `skills/`, and `templates/`, plus root-level `.md` files, excluding `docs/adr/` and `docs/gates/` (dated historical records, the same rationale and path-prefix-skip mechanism as `check-component-counts.mjs`'s `HISTORICAL_RECORD_PREFIXES`) - PF-22 (checker coverage shapes) widening 1. No broken reference was found in the newly scanned scope on the real tree; a real historical instance the exemption protects was confirmed by mutation: `docs/adr/ADR-0005-bin-path-windows.md` names a routing target for a CLI called "ns-probe" that no longer exists, and would be a false finding without the exemption.
- `scripts/check-self-sufficiency.mjs`'s doc-misleading-phrase class (class 5) matched five literal phrases only, so a paraphrase of any of them ("an API key is required" against the literal "requires an api key", "you will need an access token" against nothing in the list at all) shipped in a doc with nothing to catch it - PF-22 (checker coverage shapes) widening 3. The five literals are now two pattern classes instead: requirement-of-credential (verb-first, "requires/needs/will need/must set-provide-supply-have ... an API key/access token/credential", and object-first, "an API key/access token/credential ... is required/needed") and paid-service ("sign up for a paid ...", "requires a paid subscription/plan", "purchase a license", "subscription is required/needed"), case-insensitive with a bounded window between verb and object (no unbounded wildcard scan across a line). A negation guard (a no/not/never/without/zero/none word within a short window of the matched clause) keeps this repo's own negated guarantees from tripping the wider patterns: `README.md`'s "you never need an API key" and "none require a separate API key, account, or paid service" both pass, confirmed directly against the real tree, which still exits 0. Mutation-proven: reverting the class back to the five literals fails the new paraphrase assertions.
- `scripts/checks/check-component-counts.mjs` had two remaining false-positive shapes in its decision-identifier exemption, plus no protection at all for `CHANGELOG.md` and `RELEASE-NOTES.md`. A handle-opening parenthetical wrapped as a markdown link's own label defeated the link-resolution step, because the candidate match starts inside the link's label and the window never contains the link's closing target; `normalizeMarkdown` now strips a trailing, otherwise-unmatched opening square bracket so the handle is recognized. A handle wrapping across two line breaks (an ID token, its opening punctuation alone, and the count phrase each on their own line) was invisible to the single-previous-line join; the preceding-text window is now built by a bounded backward walk that stops at the first blank line, so a real paragraph break can never be silently bridged into a false exemption. `CHANGELOG.md` and `RELEASE-NOTES.md` previously got no exemption at all, which is correct today only because neither file yet carries a dated section, and `RELEASE-NOTES.md` is published verbatim as the GitHub release body by `.github/workflows/release.yml`, so a blanket path exemption (the shape `docs/adr/` and `docs/gates/` get) would blind the checker on the most public artifact of a release the moment either file gained one. Both files now get a section-scoped toggle instead: text under a dated release heading is skipped, text under any other heading (a plain or compare-link "Unreleased" heading, or one of `RELEASE-NOTES.md`'s permanent maintainer sections) stays checked, and fenced code state is tracked separately so a documented worked example that itself shows a dated-heading shape cannot silently exempt real content that follows it. Found by the 2026-08-21 pre-flight audit, PF-15 (count checker exemption gaps) and PF-16 (changelog path protection).
- `hooks/lib/bible.mjs`'s header claimed "thirteen importers total," undercounting the true fifteen by omitting `hooks/lib/orientation.mjs` and `hooks/lib/statusline-engine.mjs`, and its "not ns-statusline" phrasing read as ns-statusline having no dependency on the module at all, when it reaches `findBookRoot` one hop away through `hooks/lib/statusline-engine.mjs`. The `used-by:` line now states the rule instead of a bare count ("every CLI under bin/ imports this directly except ns-statusline, which reaches it one hop away through hooks/lib/statusline-engine.mjs"), so it cannot go stale the way a number does as new CLIs ship, at the cost of trading two machine-checked claims for one unchecked rule: the checker could verify a count and cannot verify a rule, and a future CLI that does not import the module would falsify this one with nothing to catch it; `tests/checks/check-component-counts.test.mjs`'s forward-growth simulation is mutation-proven for this: reverting the header to its old wording reintroduces both `bible.mjs:5` and `bible.mjs:7` as stale-count findings and fails the assertion added to guard against it. Four sibling `hooks/lib/` headers carried the same defect class and are corrected alongside it: `ledger.mjs` named `hooks/subagent-stop.mjs`, a file never built (TSK-069, Phase 2 scope), and now names its six real direct importers; `gate-engine.mjs`, `doctor-engine.mjs`, and `status-engine.mjs` each omitted one real direct importer from their `used-by:` line (`hooks/stop-gate.mjs`, `hooks/lib/gate-engine.mjs`, and `hooks/post-tool-batch.mjs` respectively) and now name every direct caller. Found by the 2026-08-21 pre-flight audit, PF-10 (bible.mjs importer counts).
- Stale word counts across the sample book and four example transcripts, plus one shipped example invoking a skill that does not exist. `examples/sample-book/structure/chapter-list.md` recorded 420, 462, and 882 against a true 528, 527, and 1055; `.studio/progress.json` was updated at some point and its sibling registry never was, and the wrong numbers propagated into three example transcripts. `docs/reference/skills/nfs-start.example.md` additionally claimed "all values are read directly from the committed fixtures" while showing a 2026-07-18 snapshot with `drift_score: 0`; its quoted block is now regenerated from the committed file rather than hand-patched, so the claim is true by construction. `docs/reference/cli/ns-doctor.md` documented a findings line reading 485 words where the CLI actually prints 481, verified by running it. `docs/reference/skills/nfs-check-chapter.example.md` told the reader to run a phantom revise-pass invocation, naming a skill that has never existed; it now names `nfs-draft` and states plainly that a dedicated revision pass is Phase 2 scope. Found by the 2026-08-21 pre-flight audit, PF-09 (revise-pass phantom) and PF-17 (stale word counts). The word counts under `examples/fixtures/` were checked and left alone: each fixture has its own chapters, its counts are correct for them, and the unsourced-claim mismatch is deliberate, since that fixture exists to trip the coherence check.
- The voice-drift check was silently skipped on every run through `/nonfiction-studio:nfs-check-chapter`. Its `SKILL.md` instructed the model to treat a baseline as stale unless `marker_set_version` equalled a literal 2, and the engine constant had since moved to 3, so every correctly captured baseline read as stale: the gate ran its four-check degraded subset and told the author to re-capture a baseline that was already current. The instruction now names `CURRENT_MARKER_SET_VERSION` and sends the reader to `hooks/lib/stylometry-engine.mjs` rather than restating its value, so it cannot drift again. `tests/checks/version-literals.test.mjs` is the durable guard: it scans every shipped instruction for a comparison against a bare numeric literal where a code constant is the source of truth, ignores fenced code blocks where a real number belongs, and is mutation-proven (restoring the literal fails the live scan). Found by the 2026-08-21 pre-flight audit, PF-23 (stale version literal); the file carried its own inline note to re-check the number by hand, which is what a value maintained by human vigilance across two files always comes to.
- `WORD_RE` in the stylometry engine matched only `[a-zA-Z]`, so an accented letter split a word in two: "cafe" with an acute measured as "caf" plus a lost fragment, "Munchen" with an umlaut as "M" plus "nchen". A 13-word sentence containing four accented words measured as 16 tokens (three of the four split in two; the fourth ends in its accent, so it lost only the trailing fragment), moving `avg_word_length` by 26 percent. Seven of the eight markers move with it for any chapter mentioning an accented name or a borrowed word: `function_word_rate`, `first_person_rate`, `second_person_rate`, `type_token_ratio` and `avg_word_length` share the word denominator directly, `avg_sentence_length` is words per sentence, and `punctuation_rate` is punctuation per hundred words. Only `contraction_rate` is unaffected, because its denominator is sentences. `WORD_RE` now matches `\p{L}`, the Unicode letter category, so a precomposed accented Latin word, or a Cyrillic or Greek word, tokenizes as one whole word; `marker_set_version` moves from 3 to 4 to record the change in meaning. Two residual limits are left alone by deliberate decision rather than fixed by this change: a script written without spaces between words (CJK, Thai, Khmer) has no word boundary for this regex to find, so a whole run of such letters still matches as one token, not one token per intended word; and NFD-decomposed text (a base letter followed by a separate combining mark) still fragments at the combining mark, the same way the old regex fragmented every accented letter. `CONTRACTION_RE` in the same engine, and two near-clone ASCII-only regexes in `hooks/lib/scrub-engine.mjs` that feed the `prompt_scrub` gate check, carry the identical defect class and are deliberately not touched here; they are recorded as their own register item rather than silently bundled, since widening any of them changes gate-check behavior on non-ASCII input with no verified test plan behind it. No baseline value stored in this repository moves, because no tracked chapter or fixture uses a non-ASCII letter, verified by scanning every committed chapter and fixture file. **One consequence falls outside the versioned surface and is disclosed in `MIGRATION.md` rather than guarded by the version bump:** `WORD_RE` also backs `countWords`, the single word-counting authority that `hooks/post-tool-batch.mjs` uses to write `progress.json` chapter counts and that the doctor's coherence check reads back. Nothing versions those counts, so a book already in progress that contains accented words will recount differently after this update and raise `coherence.word-count-mismatch` on its next gate or doctor run, at warn severity, until the counts are refreshed. Found by the 2026-08-21 pre-flight audit, PF-07 (accented words fragment).
- The stylometry engine now folds typographic quotation characters to their ASCII equivalents before measuring, and `marker_set_version` moves from 2 to 3 to record the change in meaning. `CONTRACTION_RE` matched only U+0027, so `contraction_rate` read exactly 0 for prose written with the U+2019 apostrophe that Word, Google Docs, and Obsidian emit by default; an author who pasted writing samples from any of them captured a zeroed contraction marker, and every chapter they later wrote with a plain apostrophe read as a 100 percent deviation on it. `PUNCT_RE` had the same ASCII-only assumption and omitted every smart double quote. U+2026 (ellipsis) is deliberately NOT folded, because expanding it to three periods would count as three punctuation characters and could introduce a spurious sentence boundary; a test pins that decision. No baseline value stored in this repository moves, because no tracked file uses those characters; the version bump is for baselines captured outside it. Found while preparing corpus material for the drift-calibration work, not by a report.
- The dormant write-scope guard and web research gate were activated for real; the agent prose that had claimed this enforcement existed is now literally true rather than aspirational - F-AG-01 (dormant write-path containment), F-AG-02 (web gate unenforced).
- A corrupt `.studio/config.json` no longer silently suppresses the shell destructive-command caution for non-write tools - F8 (corrupt config suppresses the shell caution).
- Sample-book gate fixtures and chapter voice now reflect genuine `ns-gate`/`ns-doctor` output instead of hand-authored approximations, including synced word-count and fixture-name assertions - F5 (gate fixture shape).
- Claims-ledger entries now use durable IDs, a dead field was dropped, and mutually exclusive CLI flags are now enforced rather than silently accepted together.
- A self-sufficiency test that was tripping on scanning its own source file is fixed.
- Removed stale scratch-workspace path references left behind in an earlier task's tests.
- Sample-book and fixture baselines recaptured under the corrected stylometry engine and stamped `marker_set_version: 2`.
- A gate run against a baseline missing `marker_set_version` (every baseline captured before this release) now surfaces plainly instead of going silent: the status-dashboard skill's next-actions list names the affected chapter and the `nfs-capture-voice` remedy instead of reaching a false all-clear, the Stop hook's error detail names the same remedy instead of a generic exit-code line, and `nfs-check-chapter`'s pre-check warns before the gate runs instead of only after.
- Stale threshold and CLI-count claims scattered across docs and code comments (a leftover default of 35 quoted in several example gate reports and comments after the budget moved to 25; CLI counts left at five, six, or seven after later CLIs shipped) corrected against the current tree.
- `scripts/run-evals.mjs`'s dispatch-accuracy grader was checking whether the model echoed a callee name it had just been handed, not whether it could name that callee cold - F-CI-10 (weak eval grading). The old prompt included an explicit `Expected callee: <name>` line and told the model to "name the expected callee explicitly," and the old grader OR'd a whole-sentence substring match against the eval file's `expect` field with a raw `includes(callee)` check, so any reply that repeated the handed-over name passed regardless of whether the model actually reasoned to it. The construction code now injects nothing that names the expected callee, in any form, except where an eval case's own "given" text names its hook literally, a pre-existing eval-content property this change does not touch: all 16 cases across the 6 hook eval files (post-tool-batch, post-tool-use, pre-compact, pre-tool-use, session-start, stop) name their hook this way, while the 10 chain eval files' 18 cases describe a triggering situation without naming the callee. The model must answer with exactly one line of the form `DISPATCH: <component-name>`, optionally followed by one sentence of reasoning. Grading is now fail-closed on that exclusive token, modeled on `scripts/run-integration.mjs`'s SCAFFOLD_OK / SCAFFOLD_MISSING design: only the FIRST `DISPATCH:` line in the reply is consulted, normalized (trim, lowercase, strip whitespace and hyphens so a hook name written `PostToolUse` compares equal to a reply's `post-tool-use`), and compared against the expected callee; no `DISPATCH:` line, an empty name, or a different name all fail, including a reply that names the correct callee only in prose with no `DISPATCH:` line - exactly the shape the deleted echo fallback used to pass. `gradeResponse` is now exported and unit-tested directly with zero model calls. Each eval case's `expect` field keeps its documentation value but is no longer read by the grader. Pass rates from before this change are not comparable to pass rates after it, since the new contract is strictly harder; `DISPATCH_ACCURACY_THRESHOLD` (0.70) is deliberately left untouched pending the maintainer's next live Tier B run against the stricter grading.
- Two stale claims found by a full-branch truth sweep after the two new Tier A steps, the doctor's eleventh check, and the eval grading rewrite above all landed. `scripts/lib/dispatch-threshold.mjs`'s header still rationalized the 0.70 dispatch-accuracy threshold as tolerance for "an intentionally loose match," a description of the grading contract F-CI-10 (weak eval grading) replaced above; the header now states the honest current reason the threshold stays 0.70: it is carried forward pending the maintainer's next live Tier B run under the stricter contract, not re-derived from a match style that no longer exists. `docs/formats/style-profile.md`'s "Consumed by" list credited `bin/ns-stylometry` with reading the `Baseline reference` block and cross-checking the `captured` timestamp; `bin/ns-stylometry` reads the numeric vector directly from `config.json` and never opens this file, and the `captured`/`sample_count` cross-check the rest of the same document already describes correctly belongs to `bin/ns-doctor`'s eleventh check. Both are comment or doc text only; no behavior changed.
- `skills/nfs-doctor/SKILL.md`'s `description` field grew past the frontmatter schema's 1024-character limit when the eleventh-check wording landed above, and nothing re-ran `node scripts/check.mjs` afterward to catch it: Tier A's spine-conformance step (live step 2) has been failing at HEAD since that commit, a real regression, not a stale claim. The `install-statusline` clause is reworded shorter without losing any of the three facts it states (one-time write, explicit consent required, Phase 2+ fix mode), bringing the field to 954 characters. Found by the 2026-08-28 Tier A backfill's backward re-verification battery.
- The nfs- rename wave's own close-out orphan sweep found old-name residue the earlier tasks' checker-driven passes had no way to catch, because none of it took a shape any Tier A check scans for. `README.md`'s entire skill catalog (all fourteen entries under "The catalog") displayed the pre-rename name as the bold link label while already linking to the correctly renamed reference page, for example `**[doctor](docs/reference/skills/nfs-doctor.md)**`; every label now names the shipped skill it links to. The same file's "Ready to start a book" quickstart bullet still advertised the bare pre-rename form `` `/studio` `` instead of `` `/nfs-start` ``. Three SKILL.md files still carried old names in their own `when_to_use` or `description` prose: `skills/nfs-build-apparatus/SKILL.md` named `/build-apparatus`, `fact-check-pass`, and `run-quality-gate`; `skills/nfs-doctor/SKILL.md` named `/doctor`, `studio`, `status-dashboard`, `run-quality-gate`, and `init-project`; `skills/nfs-start/SKILL.md` named `/studio` twice and routed its sixth path to `quick-scan` and `tour`. Two test-file comments describing earlier, unrelated task history (`tests/checks/check-plugin-root.test.mjs` and `tests/checks/clone-helper.mjs`) still named `skills/draft-chapter/SKILL.md`, and one test header's historical note (`tests/checks/version-literals.test.mjs`) still named `skills/run-quality-gate/SKILL.md`; all three now name the current path. None of these were mutation-tested fixtures: the two `skills/tour/SKILL.md` mentions inside `tests/checks/check-frontmatter.test.mjs` are a deliberate rule-1 planted-violation input proven never to reach the live tree by that file's own `WATCHED_LIVE_PATHS` diff assertion, and are left as they are by design.
- A follow-up sweep of `scripts/`, `hooks/`, and `bin/` for old skill names outside the four rewrite rules' shapes (a bare, unbackticked prose word, which the four rewrite rules categorically exclude from automated rewriting) found 28 hand-verified sites across six files still naming a pre-rename skill: `bin/ns-notes`, `bin/ns-status`, and `bin/ns-stylometry`'s own header/inline comments (one each); `scripts/checks/check-skill-cli-targets.mjs`'s historical rationale comment (one); `scripts/run-evals.mjs`'s illustrative logging-format comment (one, comment-only, its grading logic untouched); and `scripts/run-integration.mjs` (23: six flow-step comments, five `log()` step-announcement calls, and twelve `` 'FAIL [<name>]: ...' ``/`` 'pass [<name>]: ...' `` message strings across its five Tier B live-model flow steps). The twelve bracket-form messages and five `log()` announcements are runtime strings, not comments: they print to the console during an actual live Tier B run of `run-integration.mjs`, so a maintainer running it would read a skill name that no longer exists. All 28 now name the current `nfs-` skill (`nfs-build-apparatus`, `nfs-status-dashboard`, `nfs-capture-voice`, `nfs-new-book`, `nfs-interview`, `nfs-draft`, `nfs-fact-check`, `nfs-check-chapter`). No test asserts on any of these exact strings (`tests/checks/run-integration.test.mjs` covers the credential-decision skip/dry-run/failure paths only, none of which reach the live-mode flow-step messages), so nothing else needed updating; `run-evals.mjs`'s grading logic and `check-skill-cli-targets.mjs`'s scan logic are unchanged, comment edits only.
- Workstation paths (the maintainer's local clone location, a temporary gate-run directory, and a home-directory plugin-cache path), and, in two of the same pasted directory listings, the operating-system account name, are replaced with neutral placeholders (`<repo-root>`, `<path-to-your-clone>`, `<plugin-root>`, `<user>`, `<group>`, or a plain description) ahead of the repository going public. The redaction is content-neutral and changes no recorded result, command shape, or finding: `docs/adr/ADR-0001-hooks-json-schema.md`, `docs/adr/ADR-0003-skill-invocation-ergonomics.md`, `docs/adr/ADR-0004-plugin-agent-memory.md`, `docs/adr/ADR-0005-bin-path-windows.md`, `docs/gates/phase-1-gate.md`, `docs/reference/skills/nfs-check-chapter.example.md`, `docs/reference/skills/nfs-check-chapter.md`, `docs/reference/skills/nfs-new-book.example.md`, and `examples/spikes/spk-02/README.md`.
