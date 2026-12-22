# ADR-0030: The AI-Use Disclosure Report

**TL;DR:** `nfs-disclosure-report` drafts the AI-use disclosure from the book's AI-use log without an agent. A new read-only mode, `ns-doctor --ai-use`, groups the log's records by file and proposes a category per chapter. The skill shows the proposals, asks the author to confirm or correct every one and to answer for images, translations and any AI-created text the table does not cover, and only then writes `production/disclosure-report.md`. Any `generated` record proposes `ai-generated`; a chapter with no record gets no proposal. The skill writes no log record, no decision entry and no chapter status. No new CLI, hook or agent is added.

- Status: Accepted. The implementer drafted every decision below and built the skill to it. The maintainer accepted the record, including Decision 1's departure from the planning spec, on 2026-12-09, after two live runs on the sample book.
- Date: 2026-12-09
- Related: [ADR-0027 (Wave 2 roster refresh)](ADR-0027-wave-2-roster-refresh.md), whose Decision 6 makes the log's `scope` a proposal the author confirms and fixes the output path. [ADR-0013 (wave 1 exit surfaces)](ADR-0013-wave-1-exit-surfaces.md), whose Decision 4 says this report inherits the doctor's coverage fraction rather than computing it again. [ADR-0016 (adopting an existing book)](ADR-0016-adopting-an-existing-book.md) is the precedent for a new `ns-doctor` mode instead of a new CLI. [ADR-0017 (per-skill versioning)](ADR-0017-per-skill-versioning.md) governs the skill's version. In the planning canon this record amends S-06 (skills and invocation surface) section 3.15 and R-03 (compliance, ethics and disclosure) FR-C-04 to FR-C-06.
- Decision: THE SKILL RUNS `ns-doctor --ai-use`, PRESENTS ONE PROPOSED CATEGORY PER CHAPTER, AND WRITES `production/disclosure-report.md` ONLY FROM CATEGORIES AND ANSWERS THE AUTHOR CONFIRMED IN THAT RUN; NO AGENT, NO CHAIN EDGE, NO NEW CLI; IT WRITES NOTHING ELSE.

---

## Context

Amazon KDP asks every author whether a book contains AI-generated content: text, images or translations that an AI tool created. It does not ask about AI-assisted content, meaning the author's own work that an AI tool edited or improved. Text an AI tool created stays AI-generated even after substantial human edits. These definitions come from KDP's content guidelines, read on 2026-12-09.

The plugin has kept `ai-use-log.jsonl` since Wave 1 so that a disclosure could be built from it, and `docs/privacy.md` promised the skill. The planning spec for it, S-06 section 3.15, predates the shipped log. It delegates categorization to a `compliance-auditor` agent, which is scheduled with the other compliance work in a later step, and it relies on log fields the shipped log does not have.

ADR-0027's Decision 6 already moved categorization to the author. The log's `scope` is assigned by tool, not by provenance: the `PostToolBatch` hook logs every chapter `Write` as `generated` and every chapter `Edit` as `assisted`. A chapter the author typed into a `Write` call would be logged as generated, and an `Edit` that inserts newly generated prose would be logged as assisted. So the log can propose a category, and only the author can confirm it.

## Decisions

### 1. No agent: the categorization is deterministic, and the author confirms it

S-06 section 3.15 has the skill delegate to `compliance-auditor` to sort records into generated and assisted. After ADR-0027, that sorting is a rule over the `scope` field followed by the author's confirmation, so an agent adds a model call and nothing else. The skill invokes no agent and joins the chain contract with no edge. The `disclosure-report` to `compliance-auditor` edge that S-05 lists is withdrawn. `compliance-auditor` keeps its role in `publish-readiness`, where it reviews this report with the other compliance files.

This is the decision that departs from the planning spec. The maintainer accepted it explicitly.

**Amended 2026-12-22.** [ADR-0036 (publish readiness and risk-by)](ADR-0036-publish-readiness-and-risk-by.md), Decision 7, takes `compliance-auditor` out of version 1 of publish readiness too. The sentence above that gives the agent a role there no longer holds: publish readiness is agentless.

### 2. A new `ns-doctor` mode, not a new CLI

The summary lives in `ns-doctor --ai-use`, like `--adopt-plan` under ADR-0016. The doctor is already the plugin's read-only inspector of the book folder, and it already reads this log for check 12. Adding a mode adds no CLI, so the hold on new CLIs does not apply.

The log is read in one module, `hooks/lib/ai-use-log.mjs`. Check 12 and `--ai-use` both call it, so the coverage sentence in the report is the doctor's own sentence, computed once, as ADR-0013's Decision 4 requires. The refactor keeps every check 12 message unchanged, and the doctor's existing tests pass without edits.

The summary is deterministic for a fixed tree and fixed modification times. One field, `modified_after_last_record`, depends on modification times, as check 12's notice does. A fresh checkout resets them, so the skill explains the field rather than treating it as a gap.

### 3. The proposal rule

Per file, any `generated` record proposes `ai-generated`; otherwise any `assisted` record proposes `ai-assisted`; otherwise `mechanical` records propose no AI content. A file with no usable record gets no proposal at all, and the author must choose. A `generated` record wins over later `assisted` ones, because KDP keeps generated text generated after edits. A file with no record is never presented as free of AI use, because the log sees only what the plugin's hooks and skills recorded.

The summary keeps three kinds of record that a simpler reader would drop:

- **A chapter path that is no longer on disk.** Check 12 ignores a target that is not a chapter file today, so a chapter generated under an old name and then renamed would read as having no record. The summary lists such paths. The skill gives each its own row, whose confirmed category counts toward the draft answers because its text may still be in the book, and asks which chapter it became.
- **Files outside the chapters folder.** Front and back matter under `production/` are published, so the skill asks the author to confirm them like chapters. Research and context files are listed as working files.
- **Unusable or untargeted records, and malformed lines.** Each is counted and reported.

### 4. Confirmation is explicit, and every run asks again

Only an explicit answer confirms a category. `ok` confirms every proposal that exists, never a file with no proposal, and never the three questions the log cannot answer: images, translations, and AI-created text the table does not cover.

The third question exists because the `PostToolBatch` hook logs only writes to chapter files. Text Claude writes elsewhere in the book, such as a preface in the front matter, leaves no record, so without the question the draft could answer "No" to AI-generated text for a book that has some. The skill repeats the question for whatever is unanswered. If the author stops, or the session cannot ask, nothing is written.

A rerun asks again from the start and replaces the earlier report, after saying that it will. It does not read answers from an earlier report, because the book may have changed since.

### 5. One file, and nothing else written

The skill writes `production/disclosure-report.md` and nothing else.

- **No AI-use log record.** The report is not book content, and the hook logs only chapter writes.
- **No entry in `context/decisions.md`.** ADR-0027 gives the four compliance attestations typed shapes, and `isEligibleForFinal` in `hooks/lib/status-engine.mjs` accepts any author entry that links a chapter. An untyped disclosure entry written now could make a chapter eligible for `final`. The attestations wait for `publish-readiness`.
- **No submission.** The report is a draft. It carries the plugin's standing no-legal-advice statement, a link to KDP's current guidelines with the date they were checked, and a section on what the log could not see.

### 6. Requirements carried, adapted, or deferred

| Requirement | Outcome |
|---|---|
| FR-C-04 (map log entries to KDP definitions) | Carried, adapted to the shipped `scope` values, with the author confirming every category |
| FR-C-05 (draft disclosure in two forms) | Adapted: the report has draft platform answers and a per-file record. The output file is `production/disclosure-report.md`, per ADR-0027 |
| FR-C-06 (training-data caution) | Deferred: the shipped log has no field that records web use, so the skill cannot detect it |
| FR-C-10 (no-legal-advice statement) | Carried: the report includes the statement verbatim |
| FR-C-13 (no auto-attest) and FR-C-14 (no auto-publish) | Carried: the skill writes no attestation and submits nothing |

## Consequences

- The plugin gains its seventeenth skill. `ns-doctor` gains one mode, and the shared log reader moves to `hooks/lib/ai-use-log.mjs`.
- `docs/privacy.md`, the AI-use log format page, the decisions format page and the scaffold's production README no longer describe the report as unshipped.
- `publish-readiness` can read `production/disclosure-report.md` when it is built.

## Risks

- **The author confirms without reading.** `ok` accepts every proposal in one word. The table shows each file's records and agents first, and the report states that the categories are the author's account. The skill cannot do more without refusing a legitimate answer.
- **KDP changes its wording.** The report links the guidelines and dates the check, and tells the author to check the platform's current wording before answering.
- **Writes the log never saw.** Writes outside the chapters folder, edits outside the plugin, and edits in a session without hooks leave no record. The skill asks about such text directly, and the report names the limit.

## Amendment (2026-12-12): two exceptions to scope by tool

The maintainer approved this change on 2026-12-12 as part of the v0.7.1 cleanup. Both exceptions came out of the v0.7.0 build. The proposal rule in Decision 3 is unchanged; what changes is the input it reads.

- **An edit that only places a promise anchor is `mechanical`.** The `PostToolBatch` hook used to log such an `Edit` as `assisted`, so a chapter the author wrote alone, with only anchors added by `nfs-promise-pass`, was proposed as AI-assisted. An anchor changes no word of the chapter (ADR-0033, promise ledger), so the hook now logs it as `mechanical`, and that chapter is proposed as no AI content.
- **A write that did not land is not logged.** A chapter `Write` or `Edit` that another hook denied, that the permission mode refused, or that failed input validation still reached the hook, which logged it as AI use. The hook now skips a chapter only when every call to it failed. A call counts as failed only when its response is a known failure message and the file also does not show the call's text. Anything less certain is still logged, so the log errs toward recording AI use.

Records already in a book's log are not rewritten, so a proposal drawn from them stays as it was. The author still confirms every category. The rule is described in `docs/formats/ai-use-log.md`.

## Not decided here

- **The training-data caution (FR-C-06).** It needs a log field that records web use, which is a change to the log format.
- **Images and translations in the log.** The plugin does not produce either, so the skill asks the author instead.
- **The typed attestation records.** They belong to `publish-readiness`, under ADR-0027's Decision 6.
