# Golden Fixture: Promise Ledger

A copy of `examples/sample-book` with a promise ledger and three anchors. It is the passing counterpart to the `unpaid-promise` fixture, and the control for "an anchored book measures the same as an anchor-free one".

The sample book itself stays anchor-free and ledger-free. It is the control for "a book without a ledger behaves as today".

## What differs from the sample book

- `structure/promise-ledger.md` is new. It holds two entries.
- Anchors are appended to the end of three existing lines, so no line number moves.

## The two promises

| ID | Handle | Due | Anchors | Expected state |
|---|---|---|---|---|
| `PROM-0001` | choosing the inputs | `02-finding-your-network` | `[promise: PROM-0001]` ends line 19 of `chapters/01-listening-before-speaking.md`; `[pays: PROM-0001]` ends line 21 of `chapters/02-finding-your-network.md` | paid |
| `PROM-0002` | the compounding effect | `06-the-compounding-effect` | `[promise: PROM-0002]` ends line 27 of `chapters/02-finding-your-network.md` | pending (the due chapter has no file) |

## Expected engine behavior

- `ns-claims --promises` exits 0: no findings, one paid promise, one pending promise.
- `ns-gate` reports `promise_coverage` as `pass`.
- Every measuring engine (`ns-stylometry`, `ns-doctor`, `ns-scrub`, `ns-overlap`) behaves as it does on the sample book, because the anchors are invisible to measurement.

Tests copy this folder to a temporary location before running anything. Never run a CLI against it in place.
