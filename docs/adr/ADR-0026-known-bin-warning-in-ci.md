# ADR-0026: Tier A Accepts One Known Validator Warning About `bin/`

**TL;DR:** Claude Code 2.1.337 added a validator warning: "claude.ai refuses a plugin with files in its bin/ folder, though Claude Code loads it." Tier A ran `claude plugin validate --strict .`, and `--strict` turns every warning into a failure, so Tier A failed on every branch. The limit itself is not new. The README already says chat and Cowork refuse this plugin for its `bin/` folder, and ADR-0002 (Cowork hook execution) is blocked on it. Tier A now runs `scripts/checks/check-plugin-validate.mjs`. That script reads the validator's `--json` report and fails, as `--strict` does, on any error or warning, except this one warning. The exception lifts when the Cowork decision moves the CLIs out of `bin/` or declares the plugin Claude Code-only.

- Status: Accepted
- Date: 2026-12-04
- Decision: ACCEPT EXACTLY ONE KNOWN WARNING, BY ITS MESSAGE TEXT, AND KEEP EVERY OTHER STRICT FAILURE.

---

## Context

The Tier A workflow installs the latest Claude Code on every run, so a validator release can change the result of an unchanged branch. On 2026-12-04, pull request 41 failed its "Platform validation" step on both legs. The validator reported one warning, on a new `bin` entry in its report, and `--strict` failed the step. The same branch passed locally on Claude Code 2.1.329, which does not emit the warning.

The warning restates a platform limit the project already knows and discloses: the [plugin platform-support page](https://claude.com/docs/plugins/platform-support) says chat and Cowork refuse a plugin with executables in a top-level `bin/` folder. Whether to move the CLIs out of `bin/`, or to declare the plugin Claude Code-only, is an open decision for the maintainer. Until that decision is made, the warning stays true, and `--strict` would fail every branch.

## Decision

The "Platform validation" step runs `node scripts/checks/check-plugin-validate.mjs .`. The script:

- runs `claude plugin validate --json` on the plugin folder;
- fails when the report does not say `success: true`, or holds any error;
- fails on every warning in the manifest section or any contents section, unless the warning's text matches an entry in `ACCEPTED_WARNINGS`;
- accepts only one entry today, the `bin/` refusal warning, and prints each accepted warning so the log shows it.

Every entry in `ACCEPTED_WARNINGS` must name the condition that removes it, and a test enforces that. Notes, such as the `subagentStatusLine` deprecation notice, never failed `--strict` and do not fail this script.

## Consequences

- Tier A goes green again without moving `bin/`, so the Cowork decision is not forced by a CI break.
- Any other validator warning, including a new one in a later Claude Code release, still fails Tier A.
- When the Cowork decision lands, either the warning disappears (the CLIs move) or the plugin is declared Claude Code-only, and the entry is then kept with that declaration as its reason.
- Contributors run the same script locally in place of `claude plugin validate --strict .`.

## Alternatives considered

- **Pin Claude Code in CI to the last version without the warning.** Rejected. A pin hides every later validator check, not just this one, and it drifts away from what authors install.
- **Drop `--strict`.** Rejected. It would let every new warning through silently.
- **Move the CLIs out of `bin/` now.** Rejected here, because that is the open Cowork decision, which belongs to the maintainer.
