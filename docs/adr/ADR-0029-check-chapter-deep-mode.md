# ADR-0029: `nfs-check-chapter` Deep Mode

**TL;DR:** `nfs-check-chapter <chapter> deep` runs the deterministic gate exactly as the plain mode does, then dispatches two new reviewers, one after the other: `voice-guardian` and `continuity-checker`. `voice-guardian` explains each voice marker that `ns-stylometry` flagged, with a quoted passage and a direction, and never scores. `continuity-checker` finds what the continuity engine cannot see: figures, timelines, cross-references and, in a book that adopted claims, one claim phrased two ways. Both run on `sonnet`, return their findings as text, and write no file except their own memory under `.claude/agent-memory/`, which a new write-scope entry enforces. The gate verdict never changes. No new CLI and no new hook are added.

- Status: Accepted. The implementer drafted every decision below. The maintainer accepted the record as built on 2026-12-08, after a third live run showed the reviewers' replies pasted whole with their quoted passages.
- Date: 2026-12-08
- Related: [ADR-0027 (Wave 2 roster refresh)](ADR-0027-wave-2-roster-refresh.md), whose Decision 5 fixes the shape this record fills in. [ADR-0019 (Stop hook judgment layer)](ADR-0019-stop-hook-judgment-layer.md) keeps judgment off the Stop event. [ADR-0012 (voice verdict scope)](ADR-0012-voice-verdict-scope.md) keeps the voice verdict with the engine. [ADR-0025 (continuity chapter scope)](ADR-0025-continuity-chapter-scope.md) defines the chapter-scoped continuity scan. [ADR-0007 (agent identity resolution)](ADR-0007-agent-identity-resolution.md) defines the write-scope guard. [ADR-0004 (plugin agent memory)](ADR-0004-plugin-agent-memory.md) shows that `memory: project` works for a plugin agent. [ADR-0017 (per-skill versioning)](ADR-0017-per-skill-versioning.md) and [ADR-0018 (Tier B eval harness contract)](ADR-0018-tier-b-eval-harness-contract.md) govern the version bump and the new eval files. In the planning canon this record amends S-04 (drafting and voice agents), the `voice-guardian` and `continuity-checker` sections.
- Decision: DEEP MODE RUNS THE GATE UNCHANGED, THEN `voice-guardian` AND `continuity-checker` IN THE FOREGROUND, ONE AFTER THE OTHER, BOTH ON `sonnet`; THEIR FINDINGS STAY IN THE SESSION; EACH MAY WRITE ONLY UNDER `.claude/agent-memory/`, GUARDED BY THE WRITE-SCOPE TABLE; THE VERDICT NEVER CHANGES; NO NEW CLI, NO NEW HOOK.

---

## Context

ADR-0027's Decision 5 settled the frame. Deep mode runs `voice-guardian` and `continuity-checker`, not `fact-checker`. The gate runs first and unchanged. The reviewers run in the foreground, one after the other, and never change the verdict. Each respects adoption. Each reads the full engine output instead of the gate summary. Both keep `memory: project`. The skill joins the chain contract, and five other files move with it.

Decision 5 left these questions open: which model each agent runs on, what deep mode does when the gate blocks or fails, when each reviewer is skipped, where the findings go, and how the agents' writes are limited.

The shipped tree and the platform add four constraints:

1. Claude Code's subagent documentation says that `memory` adds Read, Write and Edit to a subagent's tools, and that those tools "work outside the memory directory too". An agent whose prose says it writes only its memory would therefore have no limit but that prose.
2. `AGENT_WRITE_SCOPES` in `hooks/lib/agent-identity.mjs` holds book-root-relative prefixes and constrains only the agents it lists. The `PreToolUse` hook also denies any write outside the book root, for every writer.
3. ADR-0004's probe found a plugin agent's memory folder at `.claude/agent-memory/nonfiction-studio-spike-memory/`, with the plugin's name in front of the agent's. The documentation shows `.claude/agent-memory/<name-of-agent>/`. The folder name is therefore observed, not promised.
4. On Claude Code 2.1.329, a subagent's write to `report.md`, `summary.md` or `findings.md` was refused with "Subagents should return findings as text, not write report files", as ADR-0028 (whole-manuscript read-through) records.

## Decisions

### 1. The flow: the gate first, then the reviewers, then two sections

The author types `/nonfiction-studio:nfs-check-chapter <chapter> deep`. The skill resolves the chapter and the voice baseline exactly as the plain mode does, and runs `ns-gate` with the same flags. It presents the gate verdict in the same words. Then deep mode adds three steps.

1. **It decides which reviewers run**, by the rules in Decision 3, and names each skipped reviewer with its reason.
2. **It runs the engines the reviewers need.** For `voice-guardian` it runs `ns-stylometry --project=. --chapter=<slug> --json --explain`. For `continuity-checker` it runs `ns-scrub --project=. --mode=continuity --chapter=<slug> --json`. Both CLIs write nothing to disk. Exit 0 and exit 1 both carry a full JSON report: 1 means the engine found something, not that it failed. Exit 2 is an error, and then the reviewer that needed that output is skipped with the error named.
3. **It dispatches the reviewers**, `voice-guardian` first and then `continuity-checker`, each in the foreground and each started after the previous one returned. Neither dispatch carries a model override.

The skill then presents a second section under its own heading, "Judgment review (does not change the verdict)". Each reviewer's findings appear there as the agent returned them. When the gate's `claim_coverage` check warns or blocks, the section ends by naming `/nonfiction-studio:nfs-fact-check <slug>` as the next step, as ADR-0027 requires.

**When the gate blocks (exit 1), the reviewers still run.** The author asked for the deeper read, and a block on claim coverage says nothing about voice or continuity. **When the gate fails (exit 2), no reviewer runs**, because the skill cannot trust the book's state, and the plain mode's error path applies unchanged.

The plain mode's promise changes in one word. Today the skill says the gate is the one Bash call it makes and that it never runs `ns-stylometry` or `ns-scrub` itself. That stays true without `deep`. With `deep`, the skill runs those two read-only CLIs after the gate, and the skill's text says so.

Typing `deep` is the author's consent to the cost. Unlike `nfs-read-through`, deep mode shows no plan and waits for no yes, because it reviews one chapter on `sonnet`, not a whole book on `opus`.

Rejected alternatives:

- **Skip the reviewers when the gate blocks.** Rejected, because a block on one check makes the reviewers' findings no less true, and the author asked for them.
- **Let the agents run the CLIs themselves.** Rejected, because it would give both agents Bash, which neither needs to read a chapter, and the plugin root would have to be resolved twice.

### 2. Both agents run on `sonnet`

S-04 gives `voice-guardian` `sonnet` and `continuity-checker` `haiku`. This record keeps `sonnet` for `voice-guardian` and moves `continuity-checker` to `sonnet`.

S-04 chose `haiku` because it described `continuity-checker` as exhaustive pattern matching. ADR-0025 since moved the mechanical part into the engine: the deterministic scan already reports a name written two ways across chapters. What remains for the agent needs reading. It must notice that "three years later" in chapter 5 contradicts a date in chapter 2, that a figure changed between two chapters, and that a cross-reference points at a section that says something else. Those are judgments, and they are the categories where a cheaper model most often misses.

Rejected alternative:

- **`haiku` for `continuity-checker`, as specified.** Rejected for the reason above. Tier B calibration can move it down later if a run shows `haiku` finds the same discrepancies.

### 3. When each reviewer runs

**`voice-guardian` runs only when all three hold:**

1. The `style` element is adopted.
2. The gate ran the voice check: the full gate ran, not the degraded subset of Step 3, and the report's `stylometry` check is not `skip`.
3. The `ns-stylometry --explain` output marks at least one marker `flagged: true`.

The skill passes the agent the whole `ns-stylometry` JSON, the gate's `stylometry` verdict and detail, the chapter path, and whether `context/style-profile.md` may be read. The agent explains each flagged marker, worst `|z|` first. For each, it quotes the passage that drives it, found by reading the chapter, because the engine's `explain.passage` range belongs only to the largest-`|z|` marker, which may not be flagged. It then names the marker in plain language, states a likely cause, and gives one or two revision directions without rewriting the prose. It writes no note for a marker that did not flag. When the gate's voice verdict is `pass`, the agent says the flags are advisory and the chapter passed.

The engine's `flagged` mark is its advisory 2 percent band, which most markers of a passing chapter cross. So the agent orders its notes by `|z|` and keeps them short below the worst marker. A run that explains all eight markers at the same length would bury the one that matters.

**`continuity-checker` runs only when the book has at least two chapter files**, because a continuity finding is a relation between chapters. With one chapter, the skill skips it and says why. It checks claim phrasing across chapters only when the `claims` element is adopted, and then it may read `research/evidence-log.md`. Otherwise it treats that file as absent.

The skill passes the agent the whole `ns-scrub` continuity JSON, the target chapter, and the list of every other chapter file. The agent reads the target chapter in full and reads the other chapters to compare. It reports only discrepancies that involve the target chapter, matching the focus rule of ADR-0025. It does not repeat a finding the engine already made. Its categories are the four that S-04 names and the engine cannot see: figures with different values, timelines that disagree, cross-references that miss their target, and, with claims adopted, one claim phrased inconsistently. Each finding names the category, gives both locations as file and line, and quotes both passages. It proposes no correction, as S-04 requires.

### 4. The findings stay in the session

Both agents return their findings as their final text, and the skill shows that text unchanged. Neither writes a report file.

Deep mode is a check of one chapter that the author reads at once. The gate already writes the durable record of the verdict, under `<state-dir>/gate/`. A chapter review is cheap to rerun, unlike a whole-book read. Returning text is also what Claude Code's refusal message asks of a subagent, so the refused-write fallback that `nfs-read-through` needs has no place here.

Rejected alternative:

- **A report file per run under the state folder, as `nfs-read-through` keeps.** Rejected for the reasons above. It would also widen both agents' write scope into the state folder.

### 5. Each agent may write only under `.claude/agent-memory/`

`AGENT_WRITE_SCOPES` gains two entries, `voice-guardian` and `continuity-checker`, each with the single prefix `.claude/agent-memory/`. The `PreToolUse` hook then denies either agent's write to a chapter, a bible file or the state folder. Without the entries, the Write and Edit tools that memory adds would leave the agents' prose as their only limit.

The prefix is the whole memory folder, not each agent's own subfolder, because the subfolder's name is observed, not documented (Context, item 3). A wrong subfolder name would deny every memory write and fail silently. Narrowing the entry waits for a documented name.

The two agents differ from `fact-checker`, which also has `memory: project` but is absent from the table. `fact-checker`'s prose claims writes across `research/`, the chapters and its report folder, so constraining it would change its behavior. These two agents' prose claims only their memory, and the table makes that claim true.

**Memory is optional.** The memory folder exists only while auto memory is on, and when the session's project folder is not the book root, the memory folder can fall outside the book, where the containment guard denies the write. In either case the agent works without memory and says so in one line. Memory holds only what helps the next run:

- `voice-guardian` keeps, for each chapter, the markers that flagged and the date. When the same marker has flagged in three or more chapters, it says so as a book-wide note.
- `continuity-checker` keeps a glossary of names, figures and dates with the chapter where each first appears. It never removes an entry without saying so to the author.

### 6. How the skill joins the chain contract, the compliance stanza, the AI-use log and the evals

- `nfs-check-chapter` gains `chain: [voice-guardian, continuity-checker]`, and `agents/_chain-permitted.yaml` gains the same two edges, which `scripts/check-frontmatter.mjs` holds in parity.
- The skill carries the shared verify-then-append compliance stanza, byte for byte. Its record template says that deep mode writes no bible content, so it appends no record. Memory files are the agents' working state, not bible content.
- The [AI use log format](../formats/ai-use-log.md) lists `nfs-check-chapter` among the skills that carry the rule.
- Two eval files cover the two edges, under ADR-0018, with two cases each. The graded set grows from 20 cases in 11 files to 24 in 13. At the 70 percent threshold, 17 of 24 must pass.
- This record amends ADR-0018's budget cap, from $0.50 to $0.60. ADR-0018 set the cap just above the worst case its design allows, every call retried once and taking three turns. At 24 cases that worst case is about $0.53, above the old cap. A live run of the 20 cases on v0.4.0 cost $0.068, so the cap still stops only a genuine spend regression.
- `library.json` lists both agents, and each gets a reference page and an example page.
- The skill's version moves from 0.2.2 to 0.3.0, a MINOR change under ADR-0017, because the author can see `deep` begin to work.

## Consequences

- An author gets a chapter's voice flags explained in words, with quoted passages, and continuity problems the engine cannot see, without leaving the chapter check.
- The gate verdict, the gate report and the Stop hook are unchanged. A run without `deep` behaves exactly as before.
- The roster's next build after this one is the compliance skills, per ADR-0027.
- The write-scope table lists eight agents.

## Risks

- **Most markers flag.** The engine's advisory band is wide, so `voice-guardian` runs on almost every chapter with a baseline. Decision 3 keeps its notes ordered and short. A tighter trigger, such as the worst marker only, can follow if authors find the notes long.
- **Cost on a long book.** `continuity-checker` reads every chapter to compare it with the target. On a long book, one deep run costs about as much as reading the book once on `sonnet`.
- **Run-to-run variance.** Two deep runs can word or rank the same finding differently. The verdict does not move, because the verdict is the engine's.
- **The memory folder.** The guard's prefix depends on the memory folder staying under `.claude/agent-memory/`, which Claude Code's documentation states.

## Not decided here

- Background or parallel runs of the reviewers, which wait for the platform probe.
- Narrowing each agent's guard entry to its own memory subfolder.
- A whole-book continuity review, outside the chapter check.
- Whether `nfs-start` or the status dashboard should suggest deep mode.
- Whether `continuity-checker` can move to `haiku` after calibration.
