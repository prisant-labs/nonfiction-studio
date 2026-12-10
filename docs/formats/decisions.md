# Decision Log Format

**Purpose.** This is the normative grammar for `context/decisions.md`, the append-only editorial and attestation trail defined in S-08 (schemas and file formats) section 12 and D-10 (compliance layer). The `SubagentStop` hook (Phase 2, not yet shipped) will write editorial outcome entries once built; the `publish-readiness` skill (Phase 2, not yet shipped) writes human-final-pass attestation entries; the export path reads the file. The `nfs-disclosure-report` skill neither reads nor writes it (ADR-0030, disclosure report). Every field name, value constraint, and structural rule below is authoritative. A parser author must be able to implement a conformant reader without consulting any other document.

Paths on this page use the default state folder, `_nonfiction-studio/`. A book can give that folder another name, recorded in `nonfiction-studio.json` at the book root; see [ADR-0015 (state folder name)](../adr/ADR-0015-state-folder-name.md).

**Shipped consumer: the chapter promotion ceremony.** `hooks/post-tool-batch.mjs` (`_nonfiction-studio/progress.json`'s sole writer) now reads and parses this file on every relevant write to decide whether a chapter may hold the terminal `final` status. A human-final-pass attestation entry, in the shape shown below, is what makes a chapter eligible; see "Promotion attestation shape" below for the exact rule and [`ns-status`'s ceremony section](../reference/cli/ns-status.md#the-promotion-ceremony-and-automatic-demotion) for the full lifecycle. This is a real, shipped reader - not a Phase 2 placeholder - even though the `publish-readiness` skill that will eventually WRITE these entries is still Phase 2; until that skill ships, a human writes the attestation entry directly.

## Entry structure

Each entry is a Markdown heading followed by a bullet list. The heading pattern is:

```
### YYYY-MM-DD - <label>
```

The date on the heading is the calendar date the entry was written. The label is a short phrase identifying the decision or attestation. Entries are never edited after they land.

Each entry body is a Markdown bullet list with the following fields:

| Field | Type | Required | Allowed values and notes |
|---|---|---|---|
| `actor` | string | required | Either `author` or a roster slug identifying who made the decision |
| `decision` | string | required | One plain sentence stating what was decided or attested |
| `rationale` | string | required | One plain sentence explaining the reason |
| `links` | string | optional | Comma-separated list of bible-relative paths and reference IDs relevant to the decision; may be left blank |

## Ordering and placement rules

- `context/decisions.md` is append-only. New entries are always added at the end of the file.
- Entries are never edited or deleted after they land.
- The heading date is the calendar date the entry was written, not the date of the event being recorded.
- The `SubagentStop` hook (Phase 2, not yet shipped) will append one entry per editorial outcome it records, once built.
- The `publish-readiness` skill (Phase 2, not yet shipped) appends one entry per human-final-pass attestation per D-10 (compliance layer).
- `hooks/lib/status-engine.mjs`'s `validateDecisionEntry` (called from `hooks/post-tool-batch.mjs`) validates field presence and reports entries missing a required field; this is the shipped validator for this grammar. `bin/ns-doctor` does not currently validate this file - an earlier version of this document overclaimed that it did.

## Promotion attestation shape

Reaching the `final` chapter status - the terminal state on the schema's `status` enum (`templates/book-scaffold/_nonfiction-studio/progress.schema.json`); some planning prose calls this same state "locked," but no separate enum value exists for it - requires a promotion attestation entry meeting all of the following, checked by `hooks/lib/status-engine.mjs`'s `isEligibleForFinal`:

- `actor` is the literal string `author`, exactly - not a roster slug. A roster-slug entry (for example `actor: fact-checker`) records an agent's editorial judgment, not the human final-pass sign-off `final` represents, and never confers eligibility on its own.
- `actor`, `decision`, and `rationale` are all present and non-empty (the ordinary required-field rule above).
- `links` names the chapter's slug - as a `chapters/<slug>.md` path, a `_nonfiction-studio/gate/<slug>.<timestamp>.json` gate-report path, or the bare slug - so the entry can be matched back to the chapter it attests.

`hooks/post-tool-batch.mjs` checks this on every relevant write and enforces it in both directions: a chapter set to `final` with no matching entry is reverted before the write ever surfaces to a reader, and a chapter whose file is edited AFTER reaching `final` is demoted regardless of whether a matching entry still exists - editing invalidates the prior attestation, because this grammar carries no content fingerprint to tell "reverted to the exact attested text" apart from "coincidentally identical." Promotion itself is always a human editing `_nonfiction-studio/progress.json` directly; no hook, skill, or CLI in this project ever assigns `final` on a chapter's behalf. Consequently, the attestation entry must be written in a batch that does NOT also write the chapter's own file - a batch that does both is demoted by the edit half before the promotion can stand.

## Claim-free attestation shape

A chapter with no claim markers and at least 200 words of prose is reported as unmarked by the `claim_coverage` check, per [ADR-0020 (zero-marker guard)](../adr/ADR-0020-zero-marker-guard.md). An author clears that warning for a chapter that truly makes no factual claims with an entry meeting all of the following, checked by `hooks/lib/claims-engine.mjs`'s `isAttestedClaimFree`:

- `actor` is exactly `author`, and `decision` and `rationale` are present, as for a promotion attestation.
- `decision` contains the phrase `no factual claims`, in any case, so that a promotion attestation for the same chapter does not clear the warning by accident.
- `links` names the chapter's slug, matched the same way as for a promotion attestation.

```markdown
### 2026-11-15 - no factual claims, chapter 03
- actor: author
- decision: Chapter 03 makes no factual claims that need a source.
- rationale: It is a personal reflection with no figures, quotations or attributions.
- links: chapters/03-the-signal.md
```

This attestation does not lapse when the chapter is edited, because the claims engine runs on demand and has no reliable edit signal. The log is append-only and no entry withdraws another, so the attestation stays in force for as long as the chapter has no markers. Adding any claim marker to the chapter takes it out of this rule.

## Example

A human-final-pass attestation written by the `publish-readiness` skill (Phase 2, not yet shipped):

```markdown
### 2026-07-17 - human final pass attestation, chapter 03
- actor: author
- decision: Chapter 03 approved for gate after a full manual read.
- rationale: Stylometry warned on drift but the technical section reads correctly for the audience.
- links: _nonfiction-studio/gate/03-the-signal.20260717T154022Z.json, EV-0031 (survey figure)
```

An editorial outcome that will be written by the `SubagentStop` hook (Phase 2, not yet shipped):

```markdown
### 2026-07-17 - outline approved, chapter 04
- actor: developmental-editor
- decision: Outline accepted with minor structural adjustments.
- rationale: Chapter flow matches the thesis arc established in chapter 01.
- links: structure/04-the-archive.md
```

## Consumed by

- `hooks/post-tool-batch.mjs` (shipped): reads and parses this file on every relevant write to decide chapter promotion and automatic demotion; see "Promotion attestation shape" above. The one parser and eligibility predicate it uses live in `hooks/lib/status-engine.mjs` (`parseDecisionsLog`, `validateDecisionEntry`, `isEligibleForFinal`), shared so the hook and the deterministic chapter board cannot drift on what "eligible" means.
- `SubagentStop` hook (Phase 2, not yet shipped): will append editorial outcome entries when a named agent completes a drafting or editorial turn, once built.
- `hooks/lib/claims-engine.mjs` (shipped): reads the log through `decisionEntriesAt` in `hooks/lib/status-engine.mjs` to clear the unmarked-chapter warning; see "Claim-free attestation shape" above. `bin/ns-claims` and `bin/ns-gate` both call it.

- `publish-readiness` skill (Phase 2, not yet shipped): appends the human-final-pass attestation entry required by D-10 (compliance layer) before clearing the publish gate; part of the TSK-045 era compliance flow.
- `nfs-disclosure-report` skill (shipped): does not read or write this file. Its report records the author's confirmed categories itself, and the typed compliance attestations wait for `publish-readiness`, so that no disclosure entry can make a chapter eligible for `final` (ADR-0030, disclosure report).
- `nfs-interview` flow: the structured author interview that seeds the initial voice profile; any decision entries from this flow are the earliest entries in the log.
- Export path: reads the log to include the attestation trail in the exported manuscript package.
