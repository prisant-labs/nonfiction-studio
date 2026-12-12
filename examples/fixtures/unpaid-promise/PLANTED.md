# Planted Defect: Unpaid Promise

The golden `promise-ledger` fixture with one anchor removed: the `[pays: PROM-0001]` anchor that ended line 21 of `chapters/02-finding-your-network.md`.

## Location

File: `chapters/01-listening-before-speaking.md`
Line: 19

The sentence "The inputs come first." ends with `[promise: PROM-0001]`. The ledger entry `PROM-0001 (choosing the inputs)` is due in `02-finding-your-network`, which is written, and no `[pays: PROM-0001]` anchor follows the promise.

## Expected Engine Behavior

- `ns-claims --promises` exits 1 with exactly one finding: `promise_coverage.unpaid` for `PROM-0001`, at `chapters/01-listening-before-speaking.md` line 19. `PROM-0002` is pending, not a finding, because its due chapter `06-the-compounding-effect` has no file.
- `ns-gate` reports `promise_coverage` as `warn` under the default configuration and exits 0.
- Every other engine behaves as it does on the sample book.

## Detection Criteria

The defect is structural, not semantic. The engine reports an anchored promise with no later payoff anchor once its due chapter is written. It does not judge whether any sentence is a good payoff.

Tests copy this folder to a temporary location before running anything. Never run a CLI against it in place.
