# ADR-0027: Wave 2 Roster Refresh

**TL;DR:** The Phase 2 roster specs were written before Wave 1 and no longer match the shipped plugin. This record brings them up to date before any Phase 2 agent or skill is built. It records four rulings the maintainer made on 2026-12-04: `cite-pass` is retired, `citation-manager` stays offline in Wave 2, an agent an author builds is written into the book's own `.claude/agents/` folder, and `revise-pass` proposes suggestion hunks instead of rewriting a chapter. It also moves the voice and continuity reviewers off the Stop event, which ADR-0019 closed to judgment, and into the deep mode that `nfs-check-chapter` already reserves. Fact-checking stays with `nfs-fact-check`, because the fact-checker writes files and a gate skill must not. It aligns the compliance agents with the AI-use log as it actually shipped, and it updates names and paths to the shipped tree.

- Status: Accepted. The maintainer made the four rulings in Decisions 1 to 4 on 2026-12-04, each as recommended. Everything else in this record is the implementer's judgment: Decision 3's handling of reference pages, chain edges and the write-scope guard, and all of Decisions 5, 6 and 7. A Codex adversarial review found thirteen problems in the first draft, and the section "Review" below records how each was resolved. The maintainer then delegated acceptance on 2026-12-04 ("move forward based on your best judgment"). The judgment calls and the acceptance therefore share an author, and this line records that provenance rather than hiding it.
- Date: 2026-12-04
- Related: [ADR-0019 (Stop hook judgment layer)](ADR-0019-stop-hook-judgment-layer.md), [ADR-0007 (agent identity resolution)](ADR-0007-agent-identity-resolution.md), [ADR-0004 (plugin agent memory)](ADR-0004-plugin-agent-memory.md), [ADR-0012 (voice verdict scope)](ADR-0012-voice-verdict-scope.md), [ADR-0015 (state folder name)](ADR-0015-state-folder-name.md), [ADR-0025 (continuity chapter scope)](ADR-0025-continuity-chapter-scope.md), [ADR-0026 (known bin warning in CI)](ADR-0026-known-bin-warning-in-ci.md), and the [AI use log format](../formats/ai-use-log.md). In the planning canon it amends S-03 (research and evidence agents), S-04 (drafting and voice agents), S-05 (production and governance agents), S-06 (skills and invocation surface), AR-04 (agent team and orchestration) and the X-02 (task catalog) entries TSK-058 to TSK-074.
- Decision: RECORD THE FOUR ROSTER RULINGS; RUN THE VOICE AND CONTINUITY REVIEWERS FROM `nfs-check-chapter` DEEP MODE, ONE AFTER ANOTHER, NEVER FROM STOP, AND KEEP FACT-CHECKING IN `nfs-fact-check`; ALIGN THE COMPLIANCE AGENTS TO THE SHIPPED SIX-FIELD AI-USE LOG; USE SHIPPED NAMES AND PATHS.

---

## Context

The Phase 2 roster is the set of agents and skills that Wave 2 builds: `developmental-editor`, `voice-guardian`, `continuity-checker`, `citation-manager`, `compliance-auditor` and `agent-builder`, plus the skills `revise-pass`, `cite-pass`, `build-agent`, `disclosure-report` and `publish-readiness`. The specs for them predate Wave 1. A readiness check on 2026-10-19 found that only `developmental-editor` was ready to build, and that the rest had drifted from the shipped plugin in these ways:

1. AR-04 runs `fact-checker`, `voice-guardian` and `continuity-checker` as a background fleet whose findings the Stop hook merges into the verdict. ADR-0019 removed every judgment handler from Stop, because on Stop such a handler can only keep the turn going and can never warn.
2. S-05 has `compliance-auditor` check a `tokens_approx` field and a `chapter-N-draft` scope. The shipped log has neither. It has six fields, and its `scope` is `generated`, `assisted` or `mechanical`.
3. The disclosure output has two names across the specs: `production/disclosure-draft.md` and `production/disclosure-report.md`.
4. S-06 gives `publish-readiness` three checklist items. S-05 expects four attestation records, and one of them, the sensitivity review, belongs to the Phase 3 `sensitivity-reader` agent.
5. Most of `cite-pass` already shipped, as `nfs-build-apparatus` and `ns-notes`. Its remaining step, online resolution of DOIs and URLs through `citation-manager`, has no shipped counterpart, and the `ns-claims --online` pass is a stub that exits 2.
6. The specs for `citation-manager` contradict each other. S-03 says it never looks anything up online. S-06 and TSK-060 say it resolves DOIs and URLs.
7. `build-agent` and `agent-builder` write new agents into the installed plugin, where the next plugin update would overwrite them.
8. `revise-pass` rewrites the chapter in place. The Wave 2 exit line requires layered, reversible revision.
9. TSK-058 to TSK-063 place agents at `agents/<slug>/AGENT.md`. Shipped agents are single files, `agents/<slug>.md`.
10. The specs use pre-rename names: skills without the `nfs-` prefix, and `.studio/` for the state folder.

ADR-0019 and the AI-use log format already govern the shipped plugin. This record applies them to the roster before anything is built from a stale spec.

## Decisions

### 1. `cite-pass` is retired (maintainer ruling)

`nfs-build-apparatus` is the citation pass. TSK-065, the `cite-pass` skill, is withdrawn. If the apparatus misses something an author needs, the fix extends `nfs-build-apparatus` under its own versioning, per ADR-0017 (per-skill versioning). `ns-claims --online` stays a stub, because nothing in Wave 2 calls it.

### 2. `citation-manager` stays offline in Wave 2 (maintainer ruling)

S-03's "sources only" contract wins. The agent formats citations from `research/sources.md` alone and never fetches bibliographic data. The online-resolution steps in S-06 section 3.13 and in TSK-060 are withdrawn. Online lookup waits for D-25 (optional integrations: probe, degrade, attribute) and OPP-P16 (reference-manager MCP contract), which are both Wave 3 preconditions.

Retiring `cite-pass` leaves `citation-manager` with no caller. This record does not schedule it. It is built only if a review of `nfs-build-apparatus` finds a citation step that needs judgment, which `ns-notes` cannot do deterministically. In that case, `nfs-build-apparatus` is its only caller, and the agent stays offline. The maintainer should confirm this reading of the two rulings.

### 3. Agents an author builds live in the book (maintainer ruling, details by the implementer)

`agent-builder` writes a new agent to `.claude/agents/<slug>.md` under the book root. It never writes anywhere in the installed plugin. The ruling settles that. The rest of this decision covers the parts of S-05 section 4.5 that also wrote into the plugin.

- **No reference page, registration or example in the plugin.** S-05 wrote `docs/reference/<slug>.md` into the plugin's own documentation tree, registered the agent in `library.json`, wrote a standalone worked example, and ran plugin validation over the result. All four touch the installed plugin. Instead, the agent file carries its own usage notes: what the agent does, when to use it, what it reads and writes, and one example request. The acceptance test for `agent-builder` validates a generated agent inside a book fixture, not inside the plugin.
- **No chain-contract edge.** S-05 appended an edge to `agents/_chain-permitted.yaml`. That file belongs to the installed plugin and describes only the plugin's own components. A book agent is invoked by the author or the main loop, so it needs no edge. The dispatch-time routing check in `hooks/pre-tool-use.mjs` judges only a target whose `subagent_type` carries the `nonfiction-studio:` namespace. A book agent's bare name exits that check silently, before either its model rule or its chain rule runs. A book agent is therefore outside routing entirely, as any non-plugin agent is today.
- **No shadowing.** Claude Code gives agents in a project's `.claude/agents/` priority over a plugin's agents. `agent-builder` therefore refuses a slug that matches any agent the plugin ships, as well as one that already exists in the book's folder. S-06 section 3.14 already asked for a collision check against the plugin's `agents/` folder; this record extends it to both.
- **The write-scope guard does not bind a book agent.** Under ADR-0007, the guard in `hooks/pre-tool-use.mjs` binds only an agent whose `agent_type` starts with `nonfiction-studio:`. A project agent is expected to report its bare name, as the generic subagent did in ADR-0007's probe. So the guard leaves a book agent unconstrained, and the `PostToolBatch` hook records its raw name in the AI-use log through `resolveAgentLabel`. This record keeps that behavior. The log format's `agent` field currently allows only a roster slug or the hook's own name, so the `agent-builder` pull request amends the format to allow a book agent's name and tests that every reader of the log accepts one. `agent-builder` writes the agent's intended write scope into its prose and its tool allowlist, and tells the author that the plugin does not enforce it. Binding a guard to book agents would need its own record. This behavior is inferred, not probed: no live run has captured the `agent_type` of a project agent.

### 4. `revise-pass` proposes suggestion hunks (maintainer ruling)

`revise-pass` never rewrites a chapter in place. `developmental-editor` and `line-editor` propose changes as suggestion hunks under OPP-D06 (layered reversible revision). The author accepts or rejects each hunk. Accepted hunks are applied, and a record of the rejected ones stays with the chapter. This record fixes the model only. The hunk format is the main deliverable of the OPP-D06 spec, which is written before the skill. OPP-D06 names a new CLI, and a new CLI in `bin/` waits on the platform decision that ADR-0026 describes.

### 5. The two reading reviewers run from `nfs-check-chapter` deep mode, one after another (implementer's judgment)

AR-04's background fleet, merged by the Stop hook, is withdrawn, because ADR-0019 closed Stop to judgment. The entry point is `nfs-check-chapter <chapter> deep`, the mode the skill already reserves and declines today. [ADR-0029 (nfs-check-chapter deep mode)](ADR-0029-check-chapter-deep-mode.md) builds it.

- **Deep mode runs `voice-guardian` and `continuity-checker`, not `fact-checker`.** `fact-checker` writes: it changes evidence statuses in `research/evidence-log.md`, inserts or removes tags in the chapter, and writes a report. In a gate skill, those writes would land after the verdict, so the verdict the author reads could describe a manuscript that no longer exists. `nfs-check-chapter` also promises that every state write comes from `ns-gate`. And in an adopted book whose claims element is not adopted, reading the ledger would break the adoption contract. So claim verification stays with `nfs-fact-check`. When the gate's claim check warns or blocks, deep mode names `nfs-fact-check` as the next step instead of running it.
- **The gate runs first, unchanged.** Deep mode runs the deterministic gate exactly as the plain mode does. Then it runs the two reviewers in the foreground, one after another. Sequential dispatch is the design. It does not promise background or parallel runs, because the platform probe has not shown them on any surface. Support on a surface other than Claude Code is claimed only after a run on that surface shows it.
- **The reviewers never change the verdict, and they write no book files.** Their findings appear in a separate, clearly labeled judgment section. The gate verdict stays the single test of done, as D-03 (layered Stop gate) and ADR-0012 require. The only files deep mode writes, beyond the gate report, are the two agents' own memory files.
- **Each reviewer respects adoption.** `voice-guardian` runs only when the style element is adopted and the voice check produced drift statistics. `continuity-checker` reads chapters only. It checks claim phrasing across chapters only when the claims element is adopted. When a reviewer is skipped, deep mode says which one and why.
- **The reviewers read the engines' full output, not the gate summary.** The gate report keeps only the worst voice marker for each chapter and details only the first continuity finding. So deep mode passes `voice-guardian` the full `ns-stylometry --chapter=<slug> --json` output, and passes `continuity-checker` the full `ns-scrub --mode=continuity --chapter=<slug> --json` output.
- **`voice-guardian` interprets and never scores.** It explains each flagged marker with a quoted passage, under D-08 (hybrid voice scoring). Under ADR-0012, a voice warn stays the gate's verdict, and the agent cannot raise or lower it.
- **`continuity-checker` adds what the engine cannot see.** The deterministic scan of ADR-0025 already reports names capitalized differently across chapters. The agent does not repeat those findings. It adds the categories in S-04 that need reading: figures cited with different values, timelines that disagree, cross-references that miss their target, and, when claims are adopted, one claim phrased inconsistently across chapters.
- **Memory stays as specified, with a dependency named.** Both agents keep `memory: project`, which depends on ADR-0004 (plugin agent memory) still holding. The held platform probe re-checks that.
- **The skill becomes agent-dispatching, and several checks move together.** Deep mode gives `nfs-check-chapter` chain edges to the two agents. Five things then change in the same pull request:
  - the skill's top-level `chain:` field and `agents/_chain-permitted.yaml`, which `scripts/check-frontmatter.mjs` holds in parity;
  - the shared compliance stanza and its flow template, which `scripts/checks/check-compliance-stanza.mjs` requires of every skill with a `chain:` field;
  - `tests/checks/check-compliance-stanza.test.mjs`, which today expects exactly six dispatching skills;
  - the list of skill writers in the [AI use log format](../formats/ai-use-log.md), which names those six;
  - the skill's reference page, whose statement that the skill writes no files gains the memory-file exception.

### 6. The compliance agents follow the shipped AI-use log (implementer's judgment)

The [AI use log format](../formats/ai-use-log.md) is authoritative, and the compliance specs follow it.

- **The scope field proposes a classification, and the author confirms it.** The `generated`, `assisted` and `mechanical` values map to the KDP disclosure categories. But the `PostToolBatch` hook assigns them by tool, not by provenance: every chapter `Write` is `generated`, and every chapter `Edit` is `assisted`. An `Edit` that inserts newly generated prose is therefore logged as `assisted`. So `compliance-auditor` treats `scope` as a proposed classification. `nfs-disclosure-report` asks the author to confirm or correct the category for each chapter, and the report never states a category the author has not confirmed. S-05's checklist item 2, which flagged heavy generation by a `tokens_approx` count, is withdrawn, because the log has no token field.
- **Log completeness comes from chapter coverage, not record counts.** Counting records cannot reveal a chapter that has none, and a dispatch record can have empty `targets`. So the auditor takes the chapter-coverage result that `ns-doctor` already computes: the fraction of chapters with a covering record, and each uncovered writing window. It reports those apart from the record counts. Every writer the format names contributes: the `PostToolBatch` hook, the agent-dispatching skills under the verify-then-append rule, and the `SubagentStop` hook once it is built. TSK-069, the `SubagentStop` hook, stays a Phase 2 task, but the compliance skills do not wait for it.
- **One disclosure file.** The disclosure output is `production/disclosure-report.md`, named after the skill that writes it. `disclosure-draft.md` is withdrawn.
- **Four attestation records, and only one confers `final`.** `publish-readiness` checks all four records that S-05 names: disclosure stance confirmed, permissions inventory reviewed, sensitivity flags reviewed, and human final pass attested. The sensitivity record is the author's own attestation, so it does not need the Phase 3 `sensitivity-reader` agent, and the checklist says when that agent has not run. Today `isEligibleForFinal` in `hooks/lib/status-engine.mjs` accepts any valid author entry in `context/decisions.md` that links the chapter. A permissions or sensitivity record that linked a chapter would therefore make it eligible for `final` too. So the four records get distinct, typed shapes, and the compliance pull request adds a test that only a human final pass confers eligibility, while the attestations authors have already written keep working.
- **The auditor's narrow read set stays.** S-05's rule holds: the auditor reads only the compliance files and the doctor's coverage result, never chapters or the ledger.

### 7. Names and paths follow the shipped tree (implementer's judgment)

- **New skills take the `nfs-` prefix.** The spec names are pre-rename. Working names are `nfs-revise`, `nfs-build-agent`, `nfs-disclosure-report` and `nfs-publish-readiness`. Each skill's own pull request fixes its final name.
- **Agents are single files.** A new agent is `agents/<slug>.md`. The `agents/<slug>/AGENT.md` path in TSK-058 to TSK-063 is superseded.
- **State paths use the state folder.** Every `.studio/` path in the roster specs means the book's state folder, `_nonfiction-studio/` by default, under ADR-0015.

## Consequences

- No code changes with this record. Each component's pull request adds its own chain edges, tests and reference page, and bumps its skill's version under ADR-0017.
- `nfs-check-chapter` loses the "not available in v1" decline for `deep` when deep mode is built. That change is a MINOR skill version.
- The roster specs carry dated notes that point at this record. Those notes are local planning files and are not published.
- The Wave 2 build order for the roster becomes: `developmental-editor` with OPP-D04 (whole-manuscript read-through), then `nfs-check-chapter` deep mode, then the compliance skills. `revise-pass` follows the OPP-D06 spec.
- The shipped `drafting-partner` agent and its reference pages still tell the author to hand citation formatting to `citation-manager`, which does not exist and is not scheduled. That hand-off should point at `nfs-build-apparatus` instead. It is a change to shipped agent text, so it lands in its own pull request, not in this record.
- In the task catalog, TSK-073 (full-roster chain contract) and TSK-077 (Phase 2 gate verification) still depend on `citation-manager` and the withdrawn `cite-pass`. Those dependencies are dropped. That is a change to local planning files only.

## Review

A Codex adversarial review of the first draft, on 2026-12-04, raised thirteen findings. The main loop checked each one against the cited file and line, and every one held, apart from one detail noted below. The record changed as follows.

| Finding | Severity | Resolution |
|---|---|---|
| `fact-checker` writes after the gate, so the verdict could describe an earlier manuscript, and the gate skill promises that only `ns-gate` writes | High | Decision 5: deep mode no longer runs `fact-checker`; claim verification stays in `nfs-fact-check` |
| Running `fact-checker` reads the ledger in an adopted book whose claims element is not adopted | High | Decision 5: removed with `fact-checker`; each remaining reviewer checks adoption |
| The hook sets `scope` by tool (`Write` is generated, `Edit` is assisted), so the field cannot classify provenance alone | High | Decision 6: `scope` is a proposal that the author confirms for each chapter |
| `isEligibleForFinal` accepts any author entry that links the chapter, so a new attestation could confer `final` | High | Decision 6: typed attestation shapes, and a test that only the human final pass confers eligibility |
| The builder spec still registers the agent in `library.json`, writes a worked example, and validates the plugin | Medium | Decision 3: replaced by validation in a book fixture |
| Counting records cannot find a chapter with no records | Medium | Decision 6: completeness comes from the doctor's chapter coverage |
| The gate keeps only the worst voice marker and the first continuity finding | Medium | Decision 5: the reviewers read the full engine JSON |
| Adding chain edges moves several checks, a test and the log format together | Medium | Decision 5: the five changes are listed |
| The log format's `agent` field does not allow a book agent's name | Medium | Decision 3: the `agent-builder` pull request amends the format |
| `citation-manager` is still a dependency in the catalog and a hand-off in shipped agent text | Medium | Consequences: both named as follow-ups |
| The routing description conflated the model rule and the chain rule | Medium | Decision 3 rewritten. The review said a book agent still meets the model rule. In fact, `hooks/pre-tool-use.mjs` exits before both rules for any target without the plugin namespace, and the decision now says so |
| `cite-pass` did not rely on `ns-claims --online` | Low | Context item 5 corrected |
| Loading agents does not show that sequential dispatch works on a surface | Low | Decision 5: sequential is the design, and surface support is claimed only after a run shows it |

## Not decided here

- The suggestion-hunk format, which belongs to the OPP-D06 spec.
- The shape of OPP-D04 (whole-manuscript read-through).
- Any write-scope enforcement for agents an author builds.
- Background or parallel runs of the review agents, which wait for the platform probe.
- Whether a book's `.claude/agents/` folder loads in the merged Claude chat and Cowork experience. Only Claude Code is known to load it.
