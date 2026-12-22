# ADR-0031: A Risk Field on Ledger Entries, and Opt-In Gate Tiering

**TL;DR:** An evidence-log entry may carry one `risk` value from a closed list of five. A missing value means "unclassified," and the gate treats an unclassified claim exactly as it does today. A book can opt in to tiering with one config key. When it does, an open claim whose entry says `risk: routine` is reported at the milder mode the author chose, and every other open claim keeps the check's own mode. Tiering can only soften `routine` claims. It never raises a verdict, and it never lifts the top-level `gate.mode` cap. Agents never write `routine`.

- Status: Accepted. The implementer drafted every decision below. The maintainer accepted the record as written on 2026-12-11.
- Date: 2026-12-11
- Related: D-07 (claim ledger with stable IDs), the canon decision this record amends. OPP-D08 (claim risk tiering and permissions), the portfolio item this record enables. [ADR-0013 (wave 1 exit surfaces)](ADR-0013-wave-1-exit-surfaces.md), whose precedence chain this record must not loosen. [ADR-0020 (zero-marker guard)](ADR-0020-zero-marker-guard.md) and [ADR-0021 (orphan sources in the gate)](ADR-0021-orphan-sources-in-the-gate.md), which set the pattern for a finding with a fixed verdict inside `claim_coverage`. [ADR-0032 (provenance record and typed attestations)](ADR-0032-provenance-and-attestations.md), which takes the permissions log that OPP-D08 also proposed.
- Decision: ADD AN OPTIONAL, CLOSED-VOCABULARY `risk` FIELD TO EVIDENCE-LOG ENTRIES; MISSING MEANS UNCLASSIFIED AND CHANGES NOTHING; A BOOK OPTS IN TO TIERING WITH `claim_coverage.routine_mode`; TIERING ONLY SOFTENS ENTRIES MARKED `routine`, AND ONLY THE AUTHOR MARKS THEM.

---

## Context

The `claim_coverage` check treats every open claim alike. An open claim is a `[claim: EV-nnnn]` marker whose entry is missing or not yet verified, or an `[UNVERIFIED]` tag. The check's default mode is `block`, so one unsourced date in a footnote stops a chapter as firmly as an unsourced allegation about a living person.

OPP-D08 (claim risk tiering and permissions) proposes a risk value on each ledger entry, so that the gate can block on the claims that matter most and only warn on the rest. Its proposed list has five values: `routine`, `named-living-person`, `legal-medical-financial`, `contested-science` and `quoted-material`. Its success test is a fixture with one unsourced allegation about a named person and four unsourced trivia claims: the gate blocks on the allegation only.

The canon amendment queue has carried this field since Wave 1 as the open part of D-07 (claim ledger). The `verbatim` field and the `[quote: EV-nnnn]` marker, the other two parts of that amendment, shipped in Wave 1.

Four facts about the shipped tree shape the decisions below.

- **No existing ledger has the field.** Any rule that reads a missing value as `routine` would soften every book's gate at once, without the author choosing it.
- **The ledger parser keeps fields it does not know.** `hooks/lib/ledger.mjs` round-trips unknown fields untouched, per S-08 (schemas and file formats) Rule 2. A book that gains `risk` values stays readable by older plugin versions, which ignore them.
- **The gate's precedence chain only tightens.** Under ADR-0013, settings can raise `gate.mode` toward `block`, and nothing can move a structurally coerced check out of `warn`. Under D-03 (layered gate) Invariant 2, the top-level `gate.mode` caps the aggregate verdict.
- **An `[UNVERIFIED]` tag has no ledger entry,** so it has no place to carry a risk value.

## Decisions

### 1. One optional field, five closed values

An evidence-log entry may carry `risk`, with exactly one of these values:

| Value | Use it for |
|---|---|
| `routine` | A low-stakes fact whose error would embarrass but not harm: a date, a figure of speech, a well-known statistic |
| `named-living-person` | A claim about an identifiable living person, especially one that could damage a reputation |
| `legal-medical-financial` | A claim a reader might act on in law, health or money |
| `contested-science` | A claim on which qualified sources disagree |
| `quoted-material` | A quotation or close reproduction of someone else's words, which may also need permission (see ADR-0032's permissions log) |

The field sits after `confidence` in the canonical field order. The parser adds it to its known fields. A value outside the list is a doctor finding, and the gate treats that entry as unclassified.

One value per entry keeps the rule simple. An entry that fits two values takes the stricter one. All four values other than `routine` are treated alike by the gate, so the order among them matters only to the author.

### 2. A missing value means unclassified, and unclassified changes nothing

An entry with no `risk`, or with an invalid one, is unclassified. An unclassified open claim is reported at the check's configured mode, exactly as today. An `[UNVERIFIED]` tag is always unclassified, because it has no entry.

This is the decision that keeps the change safe. Only an explicit `routine` on an entry can soften anything, so no existing book changes behavior on upgrade.

### 3. Tiering is opt-in, and it only softens

A new key turns tiering on for a book:

```json
"claim_coverage": { "enabled": true, "mode": "block", "routine_mode": "warn" }
```

- **Without the key, nothing changes.** Every open claim follows `mode`, whatever its `risk` value.
- **With the key, open claims split in two.** Open claims on `routine` entries take `routine_mode`. All other open claims, including unclassified ones and `[UNVERIFIED]` tags, take `mode`. The check's verdict is the more severe of the two, the same way ADR-0020 and ADR-0021 combine their fixed-verdict findings.
- **`routine_mode` can never be stricter than `mode`.** A value stricter than `mode` is clamped to `mode`, and the gate prints a notice. Tiering exists to soften routine gaps, not to add a second way to raise the gate.
- **Tiering never lifts a cap.** The top-level `gate.mode` cap from D-03 (layered gate) Invariant 2 still applies to the aggregate. The ADR-0020 and ADR-0021 findings keep their fixed `warn`.
- **The settings file does not reach the key.** Like every per-check mode, `routine_mode` lives in the book's `config.json`. The per-project settings file maps only the keys ADR-0013 names.

With the defaults, `mode` is `block`. A book that sets `routine_mode` to `warn` therefore blocks on every open claim except those its author marked routine. That is OPP-D08's success test.

### 4. Agents never write `routine`, and the author can see every `routine` entry

Marking a claim `routine` is how a gap stops blocking. So only the author may do it.

- **Agent instructions.** `research-librarian`, which creates ledger entries, may set any of the four higher values on a new entry. `fact-checker` today changes only `status`. It gains one narrow permission: it may add a higher value or raise an existing one, never lower or remove one. Neither agent ever writes `routine`. An entry an agent cannot classify stays unclassified.
- **Visibility.** `ns-claims --by-risk` lists entries grouped by value, with each entry's `added-by`. The doctor reports every `routine` entry whose `added-by` is not `author`, so a lowered tier the author did not make is visible.
- **Honest limit.** The ledger is plain Markdown, and an agent with write access could still write the word. The write-scope guard from ADR-0007 (agent identity resolution) limits which agents can write the ledger at all, and the doctor finding makes the remaining case visible. Nothing makes it impossible.

**Amended 2026-12-22.** [ADR-0036 (publish readiness and risk-by)](ADR-0036-publish-readiness-and-risk-by.md), Decision 8, adds an optional `risk-by` field that records who set `risk`. The doctor finding above keys on `risk-by`, and falls back to `added-by` when the field is absent, so an author can confirm a routine mark on an entry an agent created without editing `added-by`. Both agents set `risk-by` to their own name whenever they set `risk`.

### 5. Surfaces, and no new CLI

- **`ns-claims --by-risk`** is a new flag on an existing CLI. It prints each value with its entries, their status, and the chapters that cite them. With `--json` it emits the same grouping, sorted by code point.
- **The gate report** names the tier split in the `claim_coverage` detail when tiering is on, for example "1 open claim at block (named-living-person); 4 open routine claims at warn."
- **No new `ns-*` CLI.** The hold on new CLIs, pending the Cowork ruling, stays untouched.

### 6. Documents that change with the build

- The evidence-log format page gains the `risk` row and the five values.
- The gate-report and config reference pages describe `routine_mode` and the clamp.
- The `research-librarian` and `fact-checker` agent files gain the rule in Decision 4.
- D-07 (claim ledger) gains a dated note pointing at this record. D-03 (layered gate) gains one for the opt-in split.

## Consequences

- An author can let routine gaps warn while serious gaps still block, by marking routine claims and setting one key.
- An existing book behaves exactly as before, on upgrade and afterward, until its author does both.
- `publish-readiness` can list unverified high-risk claims by value, which the four-attestation checklist from ADR-0027 (Wave 2 roster refresh) needs.
- The ledger parser, the claims engine, the gate engine and `ns-claims` change. The build needs failing tests first, including a mutation proof that reading a missing value as `routine` fails the suite.

## Risks

- **The author marks too much as routine.** The gate then softens claims that deserved a block. `--by-risk` and the gate report make the count visible, and the author owns the choice, as they own the threshold keys today.
- **A tier is wrong because the claim changed.** A claim reworded from trivia into an allegation keeps its old value. The fact-checker's review is the place to catch it, because Decision 4 lets it raise a value when the wording calls for one.
- **Older plugin versions ignore the field.** A book opened by a version before this change keeps every claim at full mode, which is the safe direction.

## Not decided here

- **The permissions log.** OPP-D08 bundles a `PERM-nnnn` log with this field. It belongs to D-10 (compliance layer), and ADR-0032 decides it.
- **Per-tier coverage thresholds.** OPP-D08 mentions tiered thresholds. This record tiers the verdict mode only, because `claim_coverage_min` is a coverage fraction and the gate already blocks on any open claim.
- **Per-tier fact-check depth.** Whether `fact-checker` reviews high-risk entries more deeply is an agent-instruction question for the build.
