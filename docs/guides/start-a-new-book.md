---
title: "Start a new book"
description: "A step-by-step guide for an author with an idea and no files, from installing Nonfiction Studio to a first drafted chapter that has been fact-checked and put through the quality gate"
audience: "non-engineer"
level: "beginner"
tags: ["guide", "new-book", "getting-started", "intake", "drafting", "gate"]
---

# Start a new book

This guide takes you from an idea and an empty folder to a first drafted chapter. That chapter is fact-checked and put through the quality gate. The guide ends with what a normal writing session looks like.

Nonfiction Studio installs in Claude Code. The [README](../../README.md#surfaces) explains why the Cowork app and claude.ai chat cannot install it as shipped. Everything below assumes Claude Code.

If you already have a manuscript, read [Bring an existing book](bring-an-existing-book.md) instead. A new project must not be created beside existing writing.

## What you will end up with

- A project folder in plain Markdown, which this guide calls the project bible. You can read, edit, and version-control every file in it.
- A confirmed project brief, a measured voice baseline, a thesis, and a chapter-by-chapter outline.
- One drafted chapter whose factual claims are tied to an evidence ledger.
- A gate verdict for that chapter, written to a report file you can open.

## How long this takes

The intake interview alone takes 45 to 90 minutes. Plan for that honestly. A successful first session ends with a confirmed brief, not with a drafted chapter. The interview can be interrupted and resumed, so you can split it across days.

## Before you start

You need three things:

1. Claude Code, signed in with your own Claude login. The plugin needs no API key and no other account.
2. Node 22.12 or later, because the plugin's measurement tools are Node programs.
3. An empty folder for the book, ideally one you will put under git.

## Step 1. Install the plugin

Run these two commands inside a Claude Code session:

```
/plugin marketplace add prisant-labs/agent-plugins
/plugin install nonfiction-studio@prisant-labs
```

The first command adds the marketplace by its repository path. The second installs the plugin by the marketplace's registered name. The [README](../../README.md#install) also describes an install from a local clone.

## Step 2. Try it first (optional)

Both previews work in any folder and need no project. They take about five minutes together.

1. Run `/nonfiction-studio:nfs-quick-scan` and paste 500 to 1000 words of your own writing. You get a measured voice profile, a list of sentences that assert a fact needing a source, and a short editorial read. The measured part and the model-judged part are kept visibly separate. See [nfs-quick-scan](../reference/skills/nfs-quick-scan.md).
2. Run `/nonfiction-studio:nfs-tour` to watch the quality gate work on the bundled sample book. It passes, blocks on a planted defect with a named reason, and passes again once the defect is fixed. The tour runs on a disposable copy. See [nfs-tour](../reference/skills/nfs-tour.md).

Neither preview replaces the interview. They show you what the studio does before you spend the time.

## Step 3. Create the project

Open Claude Code in your empty book folder and run:

```
/nonfiction-studio:nfs-start
```

This is the guided front door. It shows six numbered paths. Choose "Start a new book". It then runs `/nonfiction-studio:nfs-new-book`, which you can also run directly. See [nfs-start](../reference/skills/nfs-start.md).

`nfs-new-book` asks for a book title. It also asks whether you want a guided setup, with explanations, or a blank setup, with a fast scaffold. You can name the title and the mode when you run it, or answer when it asks.

It creates these folders in one pass:

| Folder | What it holds |
|---|---|
| `context/` | The brief, the audience description, the decision log, and the style profile |
| `structure/` | The thesis, the outline, and comparable books |
| `chapters/` | Your chapters |
| `research/` | The evidence log, the source list, and open questions |
| `production/` | Front matter, back matter, and exports |
| `_nonfiction-studio/` | The plugin's own state: progress, configuration, the gate reports, snapshots, and the AI-use log |

Commit `_nonfiction-studio/` together with the book. It holds the AI-use log.

During this step you will also be offered two optional extras, each answered with a plain yes or no:

- An output style that changes how Claude's replies are shaped. Accepting one writes a single setting into `.claude/settings.local.json`, and nothing else changes.
- A generated `book-context` skill that summarizes your thesis, style rules, and chapter map for later sessions. It becomes usable at your next Claude Code session.

If the folder already holds Markdown writing, `nfs-new-book` stops and writes nothing. It names `nfs-adopt` instead.

## Step 4. Take the intake interview

Run `/nonfiction-studio:nfs-interview`. The `interviewer` agent walks you through ten sections. They run from project basics and thesis through audience, comparable books, scope, voice, research posture, logistics, and ethics, to your own definition of done. See [nfs-interview](../reference/skills/nfs-interview.md).

What to expect:

- Each section is saved to `context/brief.md` as a draft block before the next section begins.
- If the session stops, run the skill again. It reads the saved blocks, names the sections already captured, and skips them.
- At the end you review the whole brief and ask for corrections. Nothing is final until you confirm it.
- The interviewer is a model, so its questions differ from run to run. The saved brief is yours to edit by hand.

## Step 5. Capture your voice

Run `/nonfiction-studio:nfs-capture-voice`. It builds the numeric baseline that every later drift measurement compares against. See [nfs-capture-voice](../reference/skills/nfs-capture-voice.md).

- **If you have writing samples:** paste two to five samples of your own prose, at least 2,200 words in total. Passages from authors you admire are accepted as reference only and are not used to compute the baseline.
- **If you have no samples:** say so. The studio generates three candidate passages and you react to them. A baseline built this way starts with lower confidence.

The skill writes two things: `context/style-profile.md`, which holds readable rules you can edit, and the numeric baseline in `_nonfiction-studio/config.json`. Calibration takes from a few seconds to about a minute. The skill also tells you whether the baseline supports chapter-scale or book-scale verdicts.

You can re-run this skill later with more samples to strengthen the baseline.

## Step 6. Build the outline

Run `/nonfiction-studio:nfs-outline`. It needs a confirmed brief, so it stops if the interview is unfinished. See [nfs-outline](../reference/skills/nfs-outline.md).

1. If no thesis exists yet, the `thesis-architect` agent proposes one. You accept it or reject it with reasons. After two rejections the skill stops and asks you to edit `structure/thesis.md` yourself.
2. The `structure-architect` agent drafts `structure/outline.md` and `structure/chapter-list.md`.
3. You accept the outline or ask for amendments. Amendments go back to the agent.

The chapter list is the locked registry of chapter names, called slugs. Drafting, fact-checking, and the gate all find a chapter by its slug or its number.

You can run only part of the work. `/nonfiction-studio:nfs-outline thesis` runs the thesis alone. `/nonfiction-studio:nfs-outline chapters` builds the chapter structure from a thesis you already have.

## Step 7. Gather evidence

Run `/nonfiction-studio:nfs-research` for the whole book, or add a chapter, for example `/nonfiction-studio:nfs-research 1`. See [nfs-research](../reference/skills/nfs-research.md).

1. The skill shows you a research agenda and waits for your approval.
2. The `research-librarian` agent registers each source in `research/sources.md` first, and then adds evidence entries to `research/evidence-log.md`. Each new entry starts with the status `pending`.
3. You get a report of new sources, new entries, and the claims still open.

Online research is off by default. While it is off, you paste the text of the sources you want registered. To turn it on, set `research.web_enabled` to `true` in `_nonfiction-studio/config.json`.

A claim can only be fact-checked against a source that is already registered, so this step matters.

## Step 8. Draft a chapter

Run `/nonfiction-studio:nfs-draft` with a chapter, for example `/nonfiction-studio:nfs-draft 1`. See [nfs-draft](../reference/skills/nfs-draft.md).

1. The skill loads the chapter's outline entry, its evidence entries, your style profile, and the end of the previous chapter.
2. If the evidence log has nothing for this chapter, it warns you and waits. You can run `nfs-research` first, or confirm that you want to draft anyway. In that case every factual assertion is tagged `[UNVERIFIED]`.
3. The `drafting-partner` agent writes `chapters/<slug>.md`. Each factual assertion carries either `[claim: EV-nnnn]`, pointing to an evidence entry, or `[UNVERIFIED]`.
4. You accept the draft as structurally ready, or ask for revisions.
5. The `line-editor` agent then proposes polish. You accept or reject each proposal. The line editor never removes or changes a claim marker.

If the chapter file already exists, the drafting agent proposes additions and replacements, and you accept each one individually.

The drafting agent is a model, so the prose differs from run to run. The markers and the gate that checks them are what stay constant.

## Step 9. Fact-check the chapter

Run `/nonfiction-studio:nfs-fact-check` with the chapter. See [nfs-fact-check](../reference/skills/nfs-fact-check.md).

1. A measuring tool first counts the markers in the chapter and shows you the coverage.
2. The `fact-checker` agent then checks each evidence entry and moves its status from `pending` to `verified`, `unverified`, `interpretation`, or `source-unverifiable`.
3. You get three counts, verified, unresolved, and source-unverifiable, and the path of a report under `_nonfiction-studio/fact-check-reports/`.

Two limits matter here. The gate trusts the status the fact-checker sets and does not reread the source. And a verified claim stays verified after you reword it. After you change a checked claim, run the skill again and name the claim's evidence ID, for example EV-0012, so it is checked again.

If the chapter has no claim markers at all, the skill says it is unmarked and does not quote a percentage. Coverage has not been measured in that case.

## Step 10. Run the quality gate

Run `/nonfiction-studio:nfs-check-chapter` with the chapter. See [nfs-check-chapter](../reference/skills/nfs-check-chapter.md).

Add `deep` after the chapter, as in `/nonfiction-studio:nfs-check-chapter <chapter> deep`, for a closer review after the gate: one reviewer explains each voice marker the gate flagged, with a quoted passage, and another checks the chapter's figures, dates and cross-references against your other chapters. Their findings appear in a separate section and never change the verdict.

The gate runs seven checks, plus an eighth when your book keeps a promise ledger. Each returns `pass`, `warn`, or `block`, and a block names the check and the finding:

| Check | What it asks |
|---|---|
| `claim_coverage` | Does every claim marker resolve to a verified entry? |
| `quote_fidelity` | Does every marked quotation match its source text exactly? It only warns. |
| `stylometry` | Has the prose drifted from your voice baseline? |
| `prompt_scrub` | Is any AI instruction or scaffolding left in the chapter? |
| `continuity` | Is each name spelled the same way across chapters? |
| `state_coherence` | Do the recorded word counts match the files? |
| `overlap` | Does the prose repeat your own research packets or quotations without attribution? |
| `promise_coverage` | Is each promise in your promise ledger paid later in the book? It appears only when `structure/promise-ledger.md` exists, and it warns by default. |

Know these facts before you trust a green result:

- The shipped setting is `warn`. A failing check reports a warning until you set `gate.mode` to `block` in `_nonfiction-studio/config.json`.
- The gate counts markers, not sentences. A factual sentence with no marker is not counted.
- The voice check's reach depends on your baseline. With a chapter-scale baseline, each chapter of 50 words or more gets its own verdict. With a book-scale baseline, the check gives advice and not a verdict until the book reaches 2,200 scored words. `nfs-capture-voice` tells you which scale your baseline supports.
- If your voice baseline is missing or out of date, the gate runs the other checks and says the voice check was skipped.
- The report is saved in `_nonfiction-studio/gate/`. Where hooks are available, as in Claude Code, the same checks also run when a session stops, but only if a chapter was written during that session.

The report also carries an informational `session_write_flag` entry. It records whether a chapter was written in the current session, and it never blocks.

## Step 11. See where the book stands

Run `/nonfiction-studio:nfs-status-dashboard`. It shows one row per chapter with its status, word count, drift, open claims, and latest gate verdict, plus whole-book totals. A leading `!` marks a row the tool itself flagged. The skill computes nothing and writes nothing. See [nfs-status-dashboard](../reference/skills/nfs-status-dashboard.md).

To see the same board as a page in your browser, ask Claude to draw it, or run `ns-status --html` and save its output in `_nonfiction-studio/views/`. The page adds a words bar and a gate-history strip per chapter. [Keep track of your book](track-your-book.md) explains the page, the promise ledger and the provenance record.

## Step 12. Read the whole book

When several chapters are drafted, run `/nonfiction-studio:nfs-read-through`. It shows the reading order and a size plan first, and it waits for your yes before it starts. Then it reads every drafted chapter in order and writes a report under `_nonfiction-studio/read-throughs/`: what the reader knows, believes, expects and is owed after each chapter, where the energy sags, and where the book first turns predictable. It changes nothing in the book. See [nfs-read-through](../reference/skills/nfs-read-through.md).

## Step 13. Draft the AI-use disclosure

Before you publish, run `/nonfiction-studio:nfs-disclosure-report`. It reads the AI-use log the plugin has kept as you worked and proposes a category for each chapter: AI-generated, AI-assisted, or no AI content. You confirm or correct every row in one answer line, and say whether an AI tool made any image, translated any text, or created text the table does not cover, such as a preface, since the log records only chapter writes. Then it writes `production/disclosure-report.md`, a draft you read before answering any platform's AI question. It submits nothing.

The table also has a `Measured` column. It shows, for each chapter, the share of words the provenance record measured as written by the AI, by you, or neither. The plugin starts that record at your first session start and updates it on every chapter write. The measurement is a proxy, not proof, and the skill says so in the report. See [nfs-disclosure-report](../reference/skills/nfs-disclosure-report.md).

## Step 14. Check the book is ready to publish

When the disclosure draft is written, run `/nonfiction-studio:nfs-publish-readiness`. It reads `ns-doctor --publish-readiness` and shows four sections: the AI-use disclosure, permissions, sensitivity, and the final pass. Each section is clear or open, and an open section names what is missing. The skill then offers to record your sign-off for each open section as a dated entry in `context/decisions.md`. It writes one entry only after you say yes to that entry, and a blanket answer such as "do them all" writes nothing. Last, it offers to write `production/publish-checklist.md`, a record of where each section stands.

The review never sets a chapter to `final` and never decides whether a use needs permission. A disclosure sign-off dated before the report's `Prepared` date is stale, so redraft or re-sign after you change the report. The sensitivity sign-off is your own statement: no sensitivity reader has run, and the checklist says so. See [nfs-publish-readiness](../reference/skills/nfs-publish-readiness.md).

## What "final" requires

A chapter reaches `final` only through your own decision. The studio never sets it for you.

1. Run the gate and read the verdict. The plugin's code does not require a pass, but a chapter you attest without a passing gate has not been checked.
2. Append a dated entry to `context/decisions.md` with `actor: author`, `kind: final-pass` and the chapter's slug in `links`. The `kind` line is optional, and an entry without one still works. The format is described in [the decisions file format](../formats/decisions.md).
3. In a separate step from any edit to the chapter itself, set that chapter's `status` to `final` in `_nonfiction-studio/progress.json`.

An entry looks like this:

```
### 2026-12-01 - human final pass, chapter 01
- actor: author
- decision: Chapter 01 approved after a full manual read.
- rationale: The gate passed and I checked every marked claim myself.
- kind: final-pass
- links: chapters/01-your-chapter-slug.md
```

Only a `final-pass` entry, or one with no `kind` line, can make a chapter `final`. An entry that records another review, such as `kind: permissions-reviewed`, never does, even if it names the chapter.

Two protections follow. A `final` status with no matching author entry is reverted. And any later edit to the chapter's file drops it back to `revised`, even if the attestation still exists. The plugin records that an entry says `author`. It cannot prove who wrote it. See [the ns-status promotion ceremony](../reference/cli/ns-status.md#the-promotion-ceremony-and-automatic-demotion).

## What a normal writing session looks like

1. Open Claude Code in the book folder. The session start restores context.
2. Run `/nonfiction-studio:nfs-status-dashboard` to see what is next.
3. Pick a chapter. Run `/nonfiction-studio:nfs-research`, then `/nonfiction-studio:nfs-draft`, as the chapter needs.
4. Edit the chapter yourself. Your own edits are the point of the book. If you edit in another program, the word count recorded in `_nonfiction-studio/progress.json` falls behind the file, and the gate's `state_coherence` check warns. The doctor's guidance is that this normally clears at the next chapter write made through Claude Code.
5. Run `/nonfiction-studio:nfs-fact-check`, then `/nonfiction-studio:nfs-check-chapter`.
6. Fix what the gate named, and run it again.
7. Every so often, once several chapters are drafted, run `/nonfiction-studio:nfs-read-through` for a whole-book read.
   To see the whole book at a glance, draw the book board page with `ns-status --html`.
8. Commit the book folder, including `_nonfiction-studio/`.

When you are unsure what to do next, run `/nonfiction-studio:nfs-start`. It reads the project state and offers the next step.

## If something goes wrong

Run `/nonfiction-studio:nfs-doctor` first. It checks the folder structure, the file formats, the evidence and source entries, the word counts, and the style profile. It reports findings grouped by type, each with a suggested fix. It changes nothing unless you answer yes to a stated proposal. See [nfs-doctor](../reference/skills/nfs-doctor.md) and [the ns-doctor tool](../reference/cli/ns-doctor.md).

| Symptom | What to do |
|---|---|
| A skill says the project is not initialized | Run `/nonfiction-studio:nfs-new-book` in the book folder. |
| A skill reports a missing or malformed file | Run `/nonfiction-studio:nfs-doctor` and follow its routing hint. |
| The gate blocked | Read the named check. For `claim_coverage`, run `/nonfiction-studio:nfs-fact-check`. For `prompt_scrub`, remove the leftover scaffolding by hand. |
| The voice check was skipped | Run `/nonfiction-studio:nfs-capture-voice` again. |
| You want the state folder under another name | Run `/nonfiction-studio:nfs-doctor` with `move-state` and a new name. |

For the full picture, see the [documentation index](../README.md) and the [privacy note](../privacy.md).
