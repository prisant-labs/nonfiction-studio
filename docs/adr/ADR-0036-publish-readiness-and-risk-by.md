# ADR-0036: Publish Readiness, and a `risk-by` Field on Evidence Entries

**TL;DR:** `nfs-publish-readiness` runs the pre-publication checklist with the author, without an agent. A read-only mode, `ns-doctor --publish-readiness`, reports four sections from files the book already keeps: the disclosure stance, the permissions inventory, the sensitivity review and the human final pass. The author attests a section with a typed entry in `context/decisions.md`, written only on that entry's own yes, and the skill writes `production/publish-checklist.md` on the author's yes. An attestation records a review; it never clears open items by itself. Separately, evidence-log entries gain an optional `risk-by` field that records who set `risk`, and the doctor's `routine` finding reads it, falling back to `added-by` when it is absent. No new `ns-*` CLI is added.

- Status: Accepted under the maintainer's 2026-12-22 walk rulings. Decisions 1 to 10 each record one ruling the maintainer made in that walk. Decision 11 records how this build carries them out, as the implementer's reading of the rulings; it decides nothing the maintainer left open.
- Date: 2026-12-22
- Related: D-10 (compliance layer), whose third promised part this record builds. [ADR-0027 (Wave 2 roster refresh)](ADR-0027-wave-2-roster-refresh.md), whose Decision 6 requires the four attestation records. [ADR-0030 (disclosure report)](ADR-0030-disclosure-report.md), the agentless precedent, and the report this checklist reads. [ADR-0031 (claim risk field)](ADR-0031-claim-risk-field.md), whose Decision 4 this record amends. [ADR-0032 (provenance and attestations)](ADR-0032-provenance-and-attestations.md), whose typed `kind` values and permissions log the checklist reads. [ADR-0035 (view renderer)](ADR-0035-view-renderer.md), whose four open items the same walk deferred.
- Decision: THE FACTS COME FROM A READ-ONLY `ns-doctor --publish-readiness` MODE; A SECTION CLEARS ONLY ON THE AUTHOR'S TYPED ATTESTATION AND THE FACTS IT NEEDS; THE SKILL IS AGENTLESS, WRITES ONE DECISION ENTRY PER ATTESTED SECTION ON THAT ENTRY'S OWN YES, AND WRITES NO FINAL-PASS ENTRY; EVIDENCE ENTRIES GAIN `risk-by`, AND THE ROUTINE FINDING KEYS ON IT.

---

## Context

D-10 (compliance layer) promised three parts: an AI-use log, a disclosure report and a publish-readiness checklist. The first two have shipped. ADR-0027 Decision 6 says the checklist checks four records: the disclosure stance confirmed, the permissions inventory reviewed, the sensitivity flags reviewed, and the human final pass attested. ADR-0032 gave those records a grammar, the `kind` field on decision entries, and added the permissions log the checklist reads.

The planning canon for this skill predates the shipped tree in four ways.

- It delegates to a `compliance-auditor` agent. ADR-0030 showed that a deterministic reading with the author's confirmation needs no agent.
- It reads a `type: third-party-content` field on evidence entries. No such field exists. ADR-0032 Decision 5 replaced it with `research/permissions.md`.
- It treats attestations as JSON lines. `context/decisions.md` holds Markdown entries, and ADR-0032 Decision 4 types them.
- It relies on a `sensitivity-reader` agent, which does not exist.

A spec drafted on 2026-12-12 adapted the canon to the tree and left seven questions open. The maintainer ruled on all of them on 2026-12-22, together with four questions the C2 compliance build had left open about ADR-0031 and the permissions log.

One of those four is a flaw in ADR-0031 Decision 4. The doctor reports a `risk: routine` entry whose `added-by` is not `author`. But `added-by` records who logged the entry, not who set its risk. So an author who marks an agent-created entry routine gets a finding that never clears, unless `added-by` is edited, which would falsify the log.

## Decisions

### 1. The facts come from a read-only `ns-doctor --publish-readiness` mode

The skill reads every fact through `ns-doctor --publish-readiness`. The mode prints JSON with `--json`, and text otherwise. Both forms are byte-identical across runs for a fixed tree, with every list sorted by code point. The mode writes nothing.

It is a flag on an existing CLI, on the precedent of `--ai-use` (ADR-0030) and `--provenance` (ADR-0032). The hold on new `ns-*` CLIs, pending the Cowork ruling, is not affected. Counting stays in code, where a test can pin it, rather than in the skill's prose.

### 2. An attestation records the review, not the clearance

The permissions section clears only when both of these hold:

- the author has written a `permissions-reviewed` entry; and
- no permissions entry is still open, which means every entry's status is `granted` or `not-required`.

An open entry keeps the section open even after the attestation. The attestation says that the author read the list. It does not say that every item is cleared.

### 3. The final-pass section writes nothing

`final-pass` is a per-chapter kind, and it gates `final` through the promotion ceremony in `hooks/post-tool-batch.mjs`. A book-level "human final pass" entry would need a new kind. So the final-pass section writes nothing and adds no kind. It lists the chapters that are not yet `final`, and it points to the existing promotion step: a `final-pass` entry for the chapter, then the author's edit of `progress.json`.

### 4. A stale disclosure stance is reported by date

A `disclosure-stance` entry dated before the disclosure report's `Prepared` date is reported as stale. The comparison uses the entry's heading date and the report's `Prepared` date only. It never uses file modification times, because a fresh clone or checkout resets them.

### 5. Unlinked quoted material may need an entry, and is never a failure

An evidence entry with `risk: quoted-material` that no permissions entry links in its `evidence` field is listed as "may need an entry". The listing is a heuristic, because not every quotation needs permission. It never opens or closes a section.

### 6. The author's own sensitivity attestation is enough in version 1

The sensitivity section reads no file. It clears on the author's `sensitivity-reviewed` entry. The checklist states that no sensitivity reader has run, as ADR-0027 Decision 6 requires.

### 7. No agent

`compliance-auditor` is out of scope for version 1. The skill is agentless, like `nfs-disclosure-report`, and it joins the chain contract with no edge. This supersedes the sentence in ADR-0030 Decision 1 that gives `compliance-auditor` a role in publish readiness.

### 8. A `risk-by` field, which amends ADR-0031 Decision 4

An evidence-log entry may carry an optional `risk-by` line that names who set its `risk` value: `author`, or an agent's name.

- **The doctor's routine finding keys on `risk-by`.** It reports a `risk: routine` entry whose `risk-by` is not `author`. When `risk-by` is absent or blank, it reads `added-by` instead, so a book that has never written the field sees no change.
- **Agents name themselves.** `research-librarian` and `fact-checker` set `risk-by` to their own name whenever they set or raise `risk`.
- **An author confirms a routine mark by naming themselves.** An author who marks an agent-created entry routine writes `risk-by: author` beside it. `added-by` stays as it was, so the log still says who logged the claim.

The honest limit in ADR-0031 Decision 4 is unchanged. The ledger is plain Markdown, and an agent with write access could still write `risk-by: author`. The write-scope guard and the agent instructions are the controls, and the doctor finding makes the rest visible.

### 9. Only the author clears a permissions entry, and that stays an agent instruction

ADR-0032 Decision 5 says only the author sets `granted` or `not-required`. The doctor does not enforce it, for the reason Decision 8 fixes for risk: `added-by` records who logged an entry, not who last changed its status, so a finding would fire after the author legitimately cleared an agent-logged entry, and never clear. The rule stays an instruction to the agents. The publish-readiness review is the backstop: it shows every cleared entry, with who logged it, for the author to read before attesting. No code changes for this decision.

### 10. `routine_mode` stays strict

`claim_coverage.routine_mode` accepts only `warn` and `block`, as built. Any other value, `off` included, is ignored with a gate notice and a doctor finding. Supporting `off` would be a further softening, and the maintainer declined it.

### 11. How this build carries out Decisions 1 to 10

These follow from the rulings and from the spec's acceptance criteria. They decide nothing the maintainer left open.

**The mode's output.**

- Each section reports a `state` of `clear` or `open`, and a sorted list of fixed reason codes that say why a section is open. A list of open section names leads the output.
- The mode exits 0 with a summary, whatever the sections' states, and exits 2 only when it finds no book. It is a report, not a check, like `--ai-use`.
- No clock value appears in the output. The skill, not the mode, dates the checklist.

**Which attestations count.** An entry counts as a section's attestation only when its `actor` is exactly `author`, its required fields are present, and its `kind` is exactly the section's kind. An entry by an agent, or with a misspelled kind, attests nothing. When several entries count, the newest heading date is the attestation date. Decision entries are read only when the book has adopted the `brief` element, because in an adopted book without it `context/decisions.md` is the author's own file (ADR-0016, adopting an existing book). Every attestation then reads as absent, and the skill writes none.

**The disclosure section.**

- It is open when there is no `production/disclosure-report.md`, when the report has no readable `Prepared` date, when there is no attestation, or when the newest attestation is stale under Decision 4.
- An attestation dated the same day as the report is not stale. Only an earlier date is.

**The permissions section.**

- The log is read only when the book has adopted the `claims` element, as doctor check 14 reads it. Without that element, the section is open with the reason that `claims` is not adopted.
- A book with no `research/permissions.md` reports "no log kept". That section is open, even with an attestation: a missing log is not a cleared one. An author whose book quotes nothing that needs permission can keep a log with no entries, and attest it.
- An entry is open when its status is anything but `granted` or `not-required`, including a missing or invalid status. A malformed entry, as check 14 reports it, also keeps the section open.
- The mode lists every entry with its `added-by`, not only the open ones, because Decision 9 makes this review the backstop for clearances an agent should not have made. It repeats each `not-required` reason verbatim, and the skill shows the reasons beside the "not legal advice" disclaimer from ADR-0032 Decision 5.

**The final-pass section.** The chapter list is the one `ns-status` shows, from `progress.json`. For each chapter not yet `final`, the mode also says whether it is already eligible, using the promotion ceremony's own predicate, so the author can see which chapters need only the `progress.json` edit.

**The skill's writes.**

- The skill shows each attestation's exact text and writes it only on a yes for that entry. A blanket answer never writes an attestation.
- A compliance entry links the book-level file it attests and never a chapter, per ADR-0032 Decision 4.
- The skill writes `production/publish-checklist.md` from a second run of the mode, after any attestations, so the checklist shows the states the engine computed, not the skill's own count. It replaces an earlier checklist only on the author's yes.

**`risk-by`.**

- The field sits after `risk` in the canonical field order. The parser reads it as a known field, and an entry without it parses and round-trips exactly as before.
- The doctor checks no vocabulary for it, because an agent's name is free text. The gate and `ns-claims --by-risk` do not read it: it changes who is reported, never a verdict or a grouping.
- The finding keeps its type, `ev-risk.routine-not-author`, which the `nfs-doctor` skill routes on. Its message names the field it read.

## Consequences

- The compliance layer promised by D-10 is complete. An author can see, in one place, every compliance question the plugin knows about, with the author's dated answer or the word "open".
- `context/decisions.md` gains its first writer of typed compliance entries. None of them can make a chapter `final`, because only `final-pass` or an untyped entry confers it.
- An author can mark an agent-created claim routine and clear the doctor finding honestly, without editing `added-by`.
- Two agent files change: `research-librarian` and `fact-checker` write `risk-by` whenever they write `risk`.
- The build needs failing tests first. The `risk-by` change needs a mutation proof that a doctor reading only `added-by` fails the suite. The mode needs proofs that an agent's entry attests nothing, that an attestation never clears an open entry, that the unlinked-quotation list never changes a state, and that staleness never reads a file time.
- **Upgrade note.** Books adopted before v0.8.0 with a shared `research/` folder consented to a plugin-file list that did not name `research/permissions.md`. Since v0.8.0 it is one of the plugin's own files there (ADR-0032 Decision 5). The next release notes say so in one line.

## Risks

- **The author attests without reading.** An attestation is one yes. The skill shows the facts first, asks for each entry separately, and never lets one answer stand for several.
- **A checklist is read as clearance.** The checklist states that it is not legal advice, that no sensitivity reader has run, and that the plugin submits nothing.
- **An attestation outlives a change.** Only the disclosure stance has a date to compare. A `permissions-reviewed` entry does not go stale when the log changes, because the log keeps no change date. The open-entry rule in Decision 2 still catches any new entry that is not cleared.

## Not decided here

- **A sensitivity reader agent.** Version 2 may add one. The checklist says it has not run.
- **`compliance-auditor`.** Out of scope for version 1, per Decision 7.
- **Staleness for permissions and sensitivity attestations.** Neither has a date to compare with. A content fingerprint, as ADR-0022 (source correction lifecycle) discusses for claims, would be its own record.
- **Unverified high-risk claims in the checklist.** ADR-0031 names this as a use of the risk field. The spec's four sections do not include it, and `ns-claims --by-risk` already lists them.
- **The four open items of ADR-0035 (view renderer).** The same walk deferred them until track C3 (the next round of views work) starts.
