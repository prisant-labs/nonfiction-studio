---
title: "nfs-promise-pass worked example"
description: "Condensed session of the nfs-promise-pass skill over a copy of the promise-ledger fixture - shows the current state, one proposed entry, the author's one-line answer, the append, a confirmed anchor and the closing report"
audience: "non-engineer"
level: "beginner"
tags: ["skill", "promise-ledger", "structure", "example"]
---

# nfs-promise-pass - worked example

This is a condensed session of the `nfs-promise-pass` skill over a copy of `examples/fixtures/promise-ledger`, the fixture built from the sample book "The Quiet Network". It follows the flow in [ADR-0033 (promise ledger)](../../adr/ADR-0033-promise-ledger.md).

**Provenance note.** This example is illustrative. It is not the output of a live run. The two CLI outputs are the real output of `ns-claims --promises` on a temporary copy of the fixture, before and after the entry and the anchor below were added to that copy. The proposal, the answers and the sentence are synthetic. The fixture itself is never changed: every run works on a copy.

---

## Step 2 - The current state

The skill runs `node "<plugin-root>/bin/ns-claims" --promises --project=. --json`. It exits 0. The ledger holds two entries: `PROM-0001` (choosing the inputs) is paid, and `PROM-0002` (the compounding effect) is pending because its due chapter, `06-the-compounding-effect`, has no file. The highest ID is `PROM-0002`. The plain-output form of the same result is:

```
[promise_coverage] pass: payoff coverage 1/1 (100.0%); 1 pending
  pending: PROM-0002 (the compounding effect) due 06-the-compounding-effect (no file)
```

## Step 3 - The proposal

The skill reads the `## Promise to the reader` section of `structure/thesis.md`. This outline predates the Promise and Payoff fields, so it contributes nothing. The thesis promise is not in the ledger yet. The chapter list registers `03-your-curation-practice`, which has no chapter file yet, and the thesis promise is about building and keeping the network, so the skill's guess for the due chapter is that one.

Skipped as already in the ledger: none.

## Step 4 - The table and the answer

| # | ID | Handle | Promise | Due | Source |
|---|---|---|---|---|---|
| 1 | PROM-0003 | building and keeping the network | The reader will be able to build and maintain a personal learning network that grows their expertise and keeps them current. | 03-your-curation-practice (no file yet, so it will stay pending) | `structure/thesis.md`, Promise to the reader |

> Answer in one line. `ok` accepts every row. Otherwise name each row to change.

**Author:** "ok"

## Step 5 - The append

The ledger file exists, so the skill reads it and adds one block after its last line. It changes no existing entry:

```
### PROM-0003 (building and keeping the network)
- promise: The reader will be able to build and maintain a personal learning network that grows their expertise and keeps them current.
- due: 03-your-curation-practice
- status: open
- added-by: author
- date: 2026-12-12
```

## Step 6 - The anchors

The due chapter has no file, so the skill proposes the promise anchor only and says that the payoff anchor waits for that chapter. It tells the author what an insertion does: it adds the anchor text after the sentence, changes no word, and is logged by the hook as a `mechanical` record for the chapter.

| # | Anchor | File | Sentence |
|---|---|---|---|
| 1 | `[promise: PROM-0003]` | `chapters/01-listening-before-speaking.md` | "This is the foundation of your learning network: a map of the conversation you are about to join." |

> Answer each insertion by number with `yes` or `no`. An insertion you do not name is not made.

**Author:** "1 yes"

The skill makes one edit to the chapter file. The sentence becomes the same sentence, one space, and `[promise: PROM-0003]`.

## Step 7 - The check again, and the report

The skill runs the check again. Plain output on the copy:

```
[promise_coverage] pass: payoff coverage 1/1 (100.0%); 2 pending
  pending: PROM-0002 (the compounding effect) due 06-the-compounding-effect (no file)
  pending: PROM-0003 (building and keeping the network) due 03-your-curation-practice (no file)
```

> One promise is paid, two are pending, and none is unpaid. `PROM-0002` and `PROM-0003` are pending because chapters 6 and 3 are not written yet, so nothing is wrong yet. When chapter 3 is drafted, add the `[pays: PROM-0003]` anchor to the sentence that delivers the promise. The gate's `promise_coverage` check only warns, so none of this blocks a chapter.
