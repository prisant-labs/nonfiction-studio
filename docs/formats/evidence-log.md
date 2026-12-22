# Evidence Log Format

**Purpose.** This is the normative grammar for `research/evidence-log.md`, the append-only structured claim ledger defined in S-08 (schemas and file formats) section 6 and D-07 (claim ledger with stable IDs). `bin/ns-claims` and `bin/ns-doctor` parse against this document; every field name, value constraint, and structural rule below is authoritative. A parser author must be able to implement a conformant reader without consulting any other document.

## ID format

Evidence entry headings follow this pattern:

```
### EV-NNNN (handle)
```

`NNNN` is a zero-padded four-digit decimal integer, starting at `0001` and incrementing monotonically. IDs are never reused. The parenthesized handle is required and must be a short, unique human-readable label for the entry (for example, `EV-0012 (retention study)`).

`research-librarian` is the sole allocator of EV IDs per the ledger interaction protocol in S-03 (agents: research and evidence) section 1.2. The allocator reads the highest existing EV number, increments by one, and writes the next entry at the end of the file.

## Field grammar

Each entry is a Markdown bullet list directly under its heading. The parser skips blank lines between the heading and the first bullet, but a blank line after the first bullet ends the entry. The parser reads each line as `- key: value`. All keys are lowercase with hyphens. The nine fields below are the complete set; no additional keys are permitted in a valid entry.

| Field | Type | Required | Allowed values and notes |
|---|---|---|---|
| `claim` | string | required | The factual assertion in the author's own words, as a single line |
| `source` | SRC-NNNN ID or literal `none` | required | A registered source ID (for example, `SRC-0004`) or the literal `none` when no source is yet identified |
| `locator` | string | optional | Page, section, timestamp, or paragraph pointer within the cited source; may be left blank |
| `verbatim` | string | optional | The exact source text for a quoted span, as a single line. Anchored in chapter prose with a `[quote: EV-nnnn]` marker (docs/formats/claim-markers.md form 4) and compared character-for-character, with no normalization, by the quote-fidelity check. An entry without `verbatim` is valid and behaves exactly as an entry predating this field |
| `confidence` | enum | required | One of `high`, `medium`, `low` |
| `risk` | enum | optional | One of `routine`, `named-living-person`, `legal-medical-financial`, `contested-science`, `quoted-material`; see "Risk values" below. A missing or invalid value means the entry is unclassified, and an unclassified entry behaves exactly as an entry predating this field |
| `risk-by` | roster slug or `author` | optional | Who set the `risk` value: `author`, or the agent that set it. Written on the line after `risk`. Absent or blank means `added-by` stands in for it; see "Who set the risk value" below |
| `status` | enum | required | One of `pending`, `verified`, `unverified`, `source-unverifiable`, `interpretation` |
| `added-by` | roster slug | required | The agent slug or `author` that logged this entry |
| `date` | YYYY-MM-DD | required | Calendar date the entry was added |

### The `verbatim` field is distinct from `claim`

`claim` is the assertion in the author's own words; it may paraphrase, summarize, or restate the source. `verbatim` is the source's own words, unedited, for the specific span a chapter quotes directly. Logging a `verbatim` excerpt does not change how `claim` is written or evaluated; the two fields serve different checks (`claim` feeds claim-coverage resolution; `verbatim` feeds quote-fidelity comparison) and may both be present on the same entry.

Comparison against `verbatim` is character-for-character with no normalization: typographic quote variants, Unicode normalization, ellipses, bracketed clarifications, and OCR or transcript cleanup are NOT reconciled automatically. This is deliberate. A normalization and adjudication policy for those benign mismatch classes is planned but not yet shipped, so the quote-fidelity check runs in warn mode only until it lands.

### Status values

| Value | Meaning | Set by |
|---|---|---|
| `pending` | Logged; not yet reviewed by `fact-checker` | `research-librarian` on creation |
| `verified` | Claim confirmed against the cited source | `fact-checker` |
| `unverified` | `fact-checker` could not confirm the claim against the cited source | `fact-checker` |
| `source-unverifiable` | Online resolution pass failed to resolve the DOI or URL for the linked source | `fact-checker` (online pass only) |
| `interpretation` | `fact-checker` judges the assertion to be opinion or interpretation rather than a falsifiable claim, per the S-03 (research and evidence) transition table | `fact-checker` |

### Confidence values

| Value | Meaning |
|---|---|
| `high` | Directly stated in a primary source |
| `medium` | Inferred from a reliable secondary source or corroborated across multiple sources |
| `low` | Single secondary source or paraphrase |

### Risk values

The optional `risk` field, added by [ADR-0031 (claim risk field)](../adr/ADR-0031-claim-risk-field.md), says how much harm an error in the claim could do. An entry carries at most one value. An entry that fits two takes the stricter one.

| Value | Use it for | Who may write it |
|---|---|---|
| `routine` | A low-stakes fact whose error would embarrass but not harm: a date, a figure of speech, a well-known statistic | The author only |
| `named-living-person` | A claim about an identifiable living person, especially one that could damage a reputation | The author, `research-librarian`, `fact-checker` |
| `legal-medical-financial` | A claim a reader might act on in law, health or money | The author, `research-librarian`, `fact-checker` |
| `contested-science` | A claim on which qualified sources disagree | The author, `research-librarian`, `fact-checker` |
| `quoted-material` | A quotation or close reproduction of someone else's words, which may also need permission; an item that may need it is logged in [the permissions log](permissions.md) | The author, `research-librarian`, `fact-checker` |

A missing value means "unclassified", and so does any value outside this list, including a different case (`Routine`) or a trailing space. The gate treats an unclassified entry exactly as it treated every entry before this field existed, and it never reads a missing value as `routine`.

The value matters to the gate only when the book opts in to tiering with `claim_coverage.routine_mode` in `_nonfiction-studio/config.json` (see [the gate report format](gate-report.md#the-claim_coverage-entry)). Then an open claim on a `routine` entry is reported at the milder mode, and every other open claim keeps the check's own mode. The four values other than `routine` are treated alike by the gate; the difference among them is for the author.

Only the author marks an entry `routine`, because marking a claim `routine` is how its gap stops blocking. `research-librarian` may set any of the other four values on an entry it creates. `fact-checker` may add one of those four to an unclassified entry, or replace `routine` with one of them when the claim's wording calls for it; it never writes `routine`, never removes a value, and never changes one of the four into another. An entry an agent cannot classify stays unclassified. `ns-doctor` reports a `routine` entry whose risk was not set by the author, and an invalid value.

### Who set the risk value

The optional `risk-by` field, added by [ADR-0036 (publish readiness and risk-by)](../adr/ADR-0036-publish-readiness-and-risk-by.md), records who set the entry's `risk` value. `added-by` records who logged the entry, which is often someone else.

- `research-librarian` and `fact-checker` write `risk-by` with their own name whenever they set or raise `risk`.
- An author who marks an entry `routine` writes `risk-by: author` beside it. This matters most on an entry an agent logged: `added-by` stays as it was, so the log still says who found the claim.
- `ns-doctor` reads `risk-by` to decide whether a `routine` entry was marked by the author. When `risk-by` is absent or blank, it reads `added-by` instead, so an entry written before this field existed is judged exactly as before.
- The gate and `ns-claims --by-risk` do not read `risk-by`. It changes who the doctor reports, never a verdict.

```markdown
### EV-0031 (founding year)
- claim: The library opened in 1895.
- source: SRC-0006
- locator: p. 4
- confidence: high
- risk: routine
- risk-by: author
- status: verified
- added-by: research-librarian
- date: 2026-12-22
```

## Ordering and placement rules

- `research/evidence-log.md` is append-only. New entries are always added at the end of the file.
- EV IDs are assigned in strict ascending order with no gaps.
- If a claim is superseded or retracted, the `status` field is updated; the entry is never deleted.
- A blank `locator` line (for example, `- locator:`) is valid when no locator is available.
- `bin/ns-claims` parses the file from top to bottom; entry order does not affect coverage computation.
- `fact-checker` may update the `status` field of an existing entry, and may add or raise its `risk` value as "Risk values" above describes, setting `risk-by: fact-checker` with it; it never modifies the `claim`, `source`, `locator`, `confidence`, `added-by`, or `date` fields.
- `SubagentStop` hook (Phase 2, not yet shipped): will write entries on the same append-only basis as `research-librarian`, once built.

## Example

A sourced and verified entry:

```markdown
### EV-0012 (retention study)
- claim: Spaced repetition raises thirty-day recall by roughly forty percent over massed practice.
- source: SRC-0004
- locator: pp. 112-114
- confidence: high
- status: verified
- added-by: research-librarian
- date: 2026-07-17
```

A sourced and verified entry that also anchors a direct quote, carrying `verbatim`:

```markdown
### EV-0013 (direct quote)
- claim: The researchers describe the effect as durable across study populations.
- source: SRC-0004
- locator: p. 116
- verbatim: The effect held across every population we sampled, with no measurable decay at thirty days.
- confidence: high
- status: verified
- added-by: research-librarian
- date: 2026-07-17
```

A pending entry about a named person, classified by `research-librarian`:

```markdown
### EV-0040 (board resignation)
- claim: The company's former chair resigned after the audit committee questioned his expense claims.
- source: SRC-0011
- locator: para. 6
- confidence: medium
- risk: named-living-person
- status: pending
- added-by: research-librarian
- date: 2026-12-12
```

A pending entry with no source yet identified:

```markdown
### EV-0031 (survey figure)
- claim: More than half of surveyed authors disclose AI assistance to their editor.
- source: none
- locator:
- confidence: low
- status: pending
- added-by: research-librarian
- date: 2026-07-17
```

## Consumed by

- `bin/ns-claims` (TSK-025 (ns-claims engine)): resolves every `[claim: EV-NNNN]` chapter marker against this file, computes per-chapter `open_claim_count`, and produces the coverage report. With `--quotes` (OPP-D03 (quote fidelity and source packets)), resolves every `[quote: EV-nnnn]` marker against `verbatim` instead; with `--packets`, generates the per-chapter research packets under `research/packets/`.
- `bin/ns-claims --by-risk` ([ADR-0031 (claim risk field)](../adr/ADR-0031-claim-risk-field.md)): lists every entry grouped by its `risk` value, with its `status`, `added-by` and the chapters that cite it.
- `bin/ns-doctor` (TSK-028 (ns-doctor engine)): validates field presence and value constraints, including an optional `risk` value, cross-references every `source` field against `research/sources.md`, reports orphaned or missing EV IDs, and reports a `risk: routine` entry whose `risk-by`, or `added-by` when `risk-by` is absent, is not `author`.
- `fact-checker`: reads entries, updates the `status` field, and may add or raise a `risk` value (never `routine`); never modifies claim text.
- `drafting-partner`: reads entries regardless of status and anchors `[claim: EV-nnnn]` markers to any EV ID that exists in the ledger at drafting time, per the agent's own claim-marking rule; requiring `status: verified` entries only would mark every drafted sentence `[UNVERIFIED]` given the pipeline order.
- `citation-manager`: reads entries for export-path citation assembly.
- `Stop` gate (via `bin/ns-claims`): warns or blocks when `open_claim_count` is non-zero, per `config.json` gate settings. With `claim_coverage.routine_mode` set, open claims on `routine` entries take that milder mode ([ADR-0031 (claim risk field)](../adr/ADR-0031-claim-risk-field.md)).
- `Stop` gate `quote_fidelity` check (D-03 (layered Stop gate), `hooks/lib/gate-engine.mjs`): compares each `[quote: EV-nnnn]` anchor's preceding quoted span against `verbatim` character-for-character. Warn mode only; block mode is structurally coerced to warn until the normalization and adjudication policy ships (roadmap row 1.5).
