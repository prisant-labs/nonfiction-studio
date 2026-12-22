# Decision Log Format

**Purpose.** This is the normative grammar for `context/decisions.md`, the append-only editorial and attestation trail defined in S-08 (schemas and file formats) section 12 and D-10 (compliance layer). The `SubagentStop` hook (Phase 2, not yet shipped) will write editorial outcome entries once built; the `nfs-publish-readiness` skill writes the three book-level compliance entries (`disclosure-stance`, `permissions-reviewed`, `sensitivity-reviewed`) and never a final-pass entry; the export path reads the file. The `nfs-disclosure-report` skill neither reads nor writes it (ADR-0030, disclosure report). Every field name, value constraint, and structural rule below is authoritative. A parser author must be able to implement a conformant reader without consulting any other document.

Paths on this page use the default state folder, `_nonfiction-studio/`. A book can give that folder another name, recorded in `nonfiction-studio.json` at the book root; see [ADR-0015 (state folder name)](../adr/ADR-0015-state-folder-name.md).

**Shipped consumer: the chapter promotion ceremony.** `hooks/post-tool-batch.mjs` (`_nonfiction-studio/progress.json`'s sole writer) now reads and parses this file on every relevant write to decide whether a chapter may hold the terminal `final` status. A human-final-pass attestation entry, in the shape shown below, is what makes a chapter eligible; see "Promotion attestation shape" below for the exact rule and [`ns-status`'s ceremony section](../reference/cli/ns-status.md#the-promotion-ceremony-and-automatic-demotion) for the full lifecycle. This is a real, shipped reader. The author writes the final-pass entry directly: no skill writes one, because a final pass is the author's own sign-off on a chapter ([ADR-0036 (publish readiness and risk-by)](../adr/ADR-0036-publish-readiness-and-risk-by.md), Decision 3).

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
| `kind` | enum | optional | One of `final-pass`, `claim-free`, `disclosure-stance`, `permissions-reviewed`, `sensitivity-reviewed`; see "Kinds" below. Absent or blank means the entry is untyped |

## Kinds

An entry may carry an optional `kind` line, per [ADR-0032 (provenance and attestations)](../adr/ADR-0032-provenance-and-attestations.md), Decision 4. It says what the entry attests, so that only a human final pass can make a chapter `final`. Values are exact: case and spacing count.

| `kind` | Meaning | Scope | Confers `final` |
|---|---|---|---|
| `final-pass` | The author attests a human final pass of a chapter | One chapter, named in `links` | Yes |
| `claim-free` | The author attests that a chapter makes no factual claims ([ADR-0020 (zero-marker guard)](../adr/ADR-0020-zero-marker-guard.md)) | One chapter | No |
| `disclosure-stance` | The author confirms the book's AI disclosure | The book; `links` names `production/disclosure-report.md` | No |
| `permissions-reviewed` | The author has reviewed [the permissions log](permissions.md) | The book; `links` names `research/permissions.md` | No |
| `sensitivity-reviewed` | The author has reviewed sensitivity flags | The book | No |

The rules:

- **An untyped entry behaves exactly as before.** An entry with no `kind` line, or a blank one, is untyped. An untyped `author` entry that links a chapter still confers `final`, and the phrase rule for claim-free attestations still applies to it. Every entry written before this field existed is untyped.
- **A typed entry confers only what its kind says.** Only `final-pass` confers `final`. A `claim-free` entry clears the unmarked warning without the phrase. No other kind does either.
- **An unknown `kind` confers nothing.** `bin/ns-doctor` reports it as `decision-kind.unknown`. A stray `kind:` line with a misspelled value therefore takes away an entry's power to make a chapter `final`.
- **The three compliance kinds never name a chapter.** They link the book-level file they attest. `bin/ns-doctor` reports one whose `links` name a chapter slug as `decision-kind.compliance-names-chapter`. This also protects an older plugin version: its parser drops `kind`, so a compliance entry that named a chapter would look like a final-pass attestation to it.

## Ordering and placement rules

- `context/decisions.md` is append-only. New entries are always added at the end of the file.
- Entries are never edited or deleted after they land.
- The heading date is the calendar date the entry was written, not the date of the event being recorded.
- The `SubagentStop` hook (Phase 2, not yet shipped) will append one entry per editorial outcome it records, once built.
- The `nfs-publish-readiness` skill appends one entry per compliance section the author signs off, each only on a yes to that entry; it never appends a final-pass entry.
- `hooks/lib/status-engine.mjs`'s `validateDecisionEntry` (called from `hooks/post-tool-batch.mjs`) validates field presence and reports entries missing a required field; this is the shipped validator for this grammar. `bin/ns-doctor` validates only the `kind` rules above (its check 15), and only once the book has adopted the `brief` element.

## Promotion attestation shape

Reaching the `final` chapter status - the terminal state on the schema's `status` enum (`templates/book-scaffold/_nonfiction-studio/progress.schema.json`); some planning prose calls this same state "locked," but no separate enum value exists for it - requires a promotion attestation entry meeting all of the following, checked by `hooks/lib/status-engine.mjs`'s `isEligibleForFinal`:

- `kind` is absent, or exactly `final-pass` (see "Kinds" above). An entry of any other kind never confers eligibility, even when it names the chapter.
- `actor` is the literal string `author`, exactly - not a roster slug. A roster-slug entry (for example `actor: fact-checker`) records an agent's editorial judgment, not the human final-pass sign-off `final` represents, and never confers eligibility on its own.
- `actor`, `decision`, and `rationale` are all present and non-empty (the ordinary required-field rule above).
- `links` names the chapter's slug - as a `chapters/<slug>.md` path, a `_nonfiction-studio/gate/<slug>.<timestamp>.json` gate-report path, or the bare slug - so the entry can be matched back to the chapter it attests.

`hooks/post-tool-batch.mjs` checks this on every relevant write and enforces it in both directions: a chapter set to `final` with no matching entry is reverted before the write ever surfaces to a reader, and a chapter whose file is edited AFTER reaching `final` is demoted regardless of whether a matching entry still exists - editing invalidates the prior attestation, because this grammar carries no content fingerprint to tell "reverted to the exact attested text" apart from "coincidentally identical." Promotion itself is always a human editing `_nonfiction-studio/progress.json` directly; no hook, skill, or CLI in this project ever assigns `final` on a chapter's behalf. Consequently, the attestation entry must be written in a batch that does NOT also write the chapter's own file - a batch that does both is demoted by the edit half before the promotion can stand.

## Claim-free attestation shape

A chapter with no claim markers and at least 200 words of prose is reported as unmarked by the `claim_coverage` check, per [ADR-0020 (zero-marker guard)](../adr/ADR-0020-zero-marker-guard.md). An author clears that warning for a chapter that truly makes no factual claims with an entry meeting all of the following, checked by `hooks/lib/claims-engine.mjs`'s `isAttestedClaimFree`:

- `actor` is exactly `author`, and `decision` and `rationale` are present, as for a promotion attestation.
- Either the entry is untyped and `decision` contains the phrase `no factual claims`, in any case, so that a promotion attestation for the same chapter does not clear the warning by accident; or its `kind` is `claim-free`, which needs no phrase. An entry of any other kind never clears the warning.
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

A human-final-pass attestation, written by the author:

```markdown
### 2026-07-17 - human final pass attestation, chapter 03
- actor: author
- decision: Chapter 03 approved for gate after a full manual read.
- rationale: Stylometry warned on drift but the technical section reads correctly for the audience.
- links: _nonfiction-studio/gate/03-the-signal.20260717T154022Z.json, EV-0031 (survey figure)
```

A permissions sign-off written by the `nfs-publish-readiness` skill on the author's yes. It links the log it attests and never a chapter, so it cannot make any chapter `final`:

```markdown
### 2026-12-22 - permissions log reviewed
- actor: author
- decision: The author reviewed every entry in research/permissions.md, and 1 of 3 are still open.
- rationale: The author read each entry's status, rights holder and reason before publication.
- links: research/permissions.md
- kind: permissions-reviewed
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

- `hooks/post-tool-batch.mjs` (shipped): reads and parses this file on every relevant write to decide chapter promotion and automatic demotion; see "Promotion attestation shape" above. The one parser and eligibility predicate it uses live in `hooks/lib/status-engine.mjs` (`parseDecisionsLog`, `validateDecisionEntry`, `isEligibleForFinal`, and the `DECISION_KINDS` set), shared so the hook and the deterministic chapter board cannot drift on what "eligible" means.
- `bin/ns-doctor` (shipped): its check 15 reads the log through `decisionEntriesAt`, once `brief` is adopted, and reports an unknown `kind` and a compliance kind that names a chapter.
- `SubagentStop` hook (Phase 2, not yet shipped): will append editorial outcome entries when a named agent completes a drafting or editorial turn, once built.
- `hooks/lib/claims-engine.mjs` (shipped): reads the log through `decisionEntriesAt` in `hooks/lib/status-engine.mjs` to clear the unmarked-chapter warning; see "Claim-free attestation shape" above. `bin/ns-claims` and `bin/ns-gate` both call it.

- `nfs-publish-readiness` skill (shipped): appends a `disclosure-stance`, `permissions-reviewed` or `sensitivity-reviewed` entry when the author signs off that section, and reads every entry through `ns-doctor --publish-readiness`, where a sign-off counts only with `actor: author` and the exact kind ([ADR-0036 (publish readiness and risk-by)](../adr/ADR-0036-publish-readiness-and-risk-by.md)).
- `nfs-disclosure-report` skill (shipped): does not read or write this file. Its report records the author's confirmed categories itself, and the typed compliance attestations are written by `nfs-publish-readiness`, so that no disclosure entry can make a chapter eligible for `final` (ADR-0030, disclosure report).
- `nfs-interview` flow: the structured author interview that seeds the initial voice profile; any decision entries from this flow are the earliest entries in the log.
- Export path: reads the log to include the attestation trail in the exported manuscript package.
