---
title: "Bring an existing book"
description: "A step-by-step guide for an author who already has a manuscript, covering how to adopt it in place without moving a file, what works on day one, what an adopted book does not get yet, and the daily loop"
audience: "non-engineer"
level: "beginner"
tags: ["guide", "adopt", "existing-book", "manuscript", "gate"]
---

# Bring an existing book

This guide is for an author who already has chapters written. You will connect the book to Nonfiction Studio where it sits. The plugin moves, renames, edits, and deletes none of your files.

Read the next section before you start. An adopted book gets measurement and checking. It does not get everything a book created with the plugin gets, and this guide says exactly where the line is.

Nonfiction Studio installs in Claude Code. The [README](../../README.md#surfaces) explains why the Cowork app and claude.ai chat cannot install it as shipped. Everything below assumes Claude Code.

If you have no manuscript yet, read [Start a new book](start-a-new-book.md) instead.

## What an adopted book gets, and what it does not

This table reflects the current release. Adoption is described in [ADR-0016 (adopting an existing book)](../adr/ADR-0016-adopting-an-existing-book.md).

| Works on day one | Needs one more step | Not available yet |
|---|---|---|
| Word counts per chapter, counted on prose only | The voice check: run `nfs-adopt style` | Claim coverage and quote fidelity |
| The status board and the status line | A project brief: run `nfs-adopt brief` | Fact-checking with `nfs-fact-check` |
| A snapshot before each chapter edit Claude makes | A thesis, outline, and chapter list: run `nfs-adopt structure` after the brief | Research sessions with `nfs-research` |
| The AI-use log for chapter writes Claude makes, and a disclosure draft from it with `nfs-disclosure-report` (text written before adoption has no record, so you choose its category) | | Drafting with the plugin's agents (`nfs-draft`) |
| The doctor's integrity report | | Back matter with `nfs-build-apparatus` |
| The gate's `prompt_scrub`, `continuity`, `state_coherence`, and `overlap` checks | | |
| The final-pass section of the pre-publication review, `nfs-publish-readiness` | Its sign-offs, which are entries in `context/decisions.md`: run `nfs-adopt brief` | Its permissions section, which reads the permissions log only once claim tracking is adopted |

## What happens to claim coverage

This is the most important limit, so it gets its own section.

**In an adopted book, claim coverage is skipped for every chapter.**

The gate does not count markers, and it does not score a chapter at 100 percent. Instead, `claim_coverage` and `quote_fidelity` report `skip`. Each names the `claims` element as not adopted. A skip is neither a pass nor a failure. The overall gate verdict can still read `pass`, because the checks that did run found nothing. A pass in an adopted book therefore does not mean your claims were checked.

The same is true elsewhere:

- The status board shows 0 in its Open Claims column, even though no claims were examined. Read that 0 as "not checked".
- `ns-claims`, the claim-counting tool, exits with an error because the book has no evidence log.
- `overlap` reports that it had no source material to compare against. It does not pass silently.

**There is no importer for existing prose.** Nothing in the plugin reads your chapters and works out which sentences are factual claims. Marking a claim is manual: you add the marker beside the sentence yourself.

**Your own claim ledger stays yours.** If you track claims in your own file, the plugin never reads it and never converts it. Adopting `claims` is not available in this release. `nfs-adopt claims` stops and says so.

For comparison, this is what the claim check does in a book the plugin created, where the `claims` element is in place. The rule comes from [ADR-0020 (zero-marker guard)](../adr/ADR-0020-zero-marker-guard.md):

| Chapter | Result |
|---|---|
| 200 or more words of prose and no claim markers | `claim_coverage` warns that the chapter is unmarked. It never blocks, in any gate mode. |
| Under 200 words and no claim markers | No warning. |
| At least one marker | Coverage is the share of markers that resolve. One resolved marker in a long chapter still reads 100 percent. |

An author can clear that warning for a chapter that truly makes no factual claims. The author adds a dated entry to `context/decisions.md` with `actor: author`, the chapter's file in `links`, and the words "no factual claims" in the `decision` field. The gate counts markers and not sentences, so a factual sentence without a marker is never counted.

## Before you start

1. Put your chapters directly inside one folder as Markdown files. A folder named `manuscript/` works as well as one named `chapters/`. Subfolders are not read as chapters.
2. Commit your current work if the book is in git. The plan recommends this, so that the adoption shows up as one reviewable change.
3. Install the plugin:

```
/plugin marketplace add prisant-labs/agent-plugins
/plugin install nonfiction-studio@prisant-labs
```

The plugin needs Node 22.12 or later. The [README](../../README.md#install) describes an install from a local clone.

## Step 1. Start adoption

Open Claude Code in the folder that holds your book. This folder is the book root. Then run:

```
/nonfiction-studio:nfs-adopt
```

If you run `/nonfiction-studio:nfs-start` in a folder of existing writing, it offers adoption as its first path. If you run `/nonfiction-studio:nfs-new-book` there, it stops and names `nfs-adopt`. See [nfs-adopt](../reference/skills/nfs-adopt.md).

Each Markdown file directly inside the chapters folder is treated as a chapter. That includes an introduction or an author's note. A chapter's name for later commands is its file name without `.md`.

## Step 2. Read the plan

Before it writes anything, the skill runs a read-only planning tool and shows you the result. The plan names:

- the folder it believes holds your chapters, with each chapter's title and word count;
- other folders that could be the chapters folder, if there are any;
- a prose boundary, if the same last heading closes most of your chapter files;
- bible folders that already hold your own files, such as a `research/` folder;
- files whose names suggest a claim ledger of your own;
- uncommitted changes in your git working tree.

You can run the same planning tool yourself, outside the skill. It needs the folder where the plugin is installed, which the skill finds for you:

```
node "<plugin-root>/bin/ns-doctor" --project=. --adopt-plan
```

To plan a different candidate folder, add `--chapters-dir=<folder>`. A name that is not a candidate exits with code 2 and lists the real candidates. The output is JSON, it never changes, and it writes nothing. Its fields are listed in [the ns-doctor reference](../reference/cli/ns-doctor.md#adoption-plan---adopt-plan).

The prose boundary needs a word of explanation. Some authors end each chapter file with working notes under a heading such as `## Drafting notes`. If most of your files end that way, the plan proposes that heading as the boundary. Everything from that heading to the end of the file is then treated as working material. It is never counted, scored, or scanned. The plan shows both counts so you can compare.

## Step 3. Answer three questions and say yes

The skill asks for:

1. **The book's title.** It proposes the first heading in your top-level `README.md` when there is one.
2. **The chapters folder.** It proposes the folder with the most Markdown files. You can pick another candidate.
3. **The prose boundary,** if one was proposed. You can decline it.

Then it asks whether to adopt the book as planned. Only an explicit yes writes anything. Any other answer writes nothing.

### What adoption writes

Exactly two additions at the book root:

| Addition | What it is |
|---|---|
| `_nonfiction-studio/` | The plugin's state folder. It holds a README that explains it, `meta.json` with the adoption record, `config.json`, `progress.json` with each chapter at status `drafting`, a schema file, an empty AI-use log, and empty `gate/`, `logs/`, and `snapshots/` folders. |
| `nonfiction-studio.json` | A small pointer file that names your chapters folder. |

### What adoption never touches

Your chapters, your notes, your README, your claim ledger, and every folder you already have. The plugin never moves or renames them, and it never reads one of your files as evidence or as a source. It writes the pointer last, so a failed write leaves a state folder you can simply delete.

### How to undo it

Delete `_nonfiction-studio/` and `nonfiction-studio.json`. In a git working tree, `git status` shows exactly those two additions. Later steps that adopt more of the book add plugin files, which you would delete too.

## Step 4. Take your first look

The skill finishes by running the doctor. Expect no findings, and one notice for each of the four elements you have not adopted. Then try:

1. `/nonfiction-studio:nfs-status-dashboard` shows each chapter with its status, word count, and latest gate verdict. See [nfs-status-dashboard](../reference/skills/nfs-status-dashboard.md).
2. `/nonfiction-studio:nfs-check-chapter ch01-the-first-question` runs the gate on one chapter. Replace the example with one of your file names, without `.md`. See [nfs-check-chapter](../reference/skills/nfs-check-chapter.md). Add `deep` for a closer review after the gate. The voice review needs the `style` element, and the continuity review needs at least two chapters. Its findings never change the verdict.
3. `/nonfiction-studio:nfs-doctor` re-runs the integrity report whenever you want it. See [nfs-doctor](../reference/skills/nfs-doctor.md).

In an adopted book with nothing else adopted, the gate runs `prompt_scrub`, `continuity`, `state_coherence`, and `overlap`. It skips `claim_coverage` and `quote_fidelity` because `claims` is not adopted. It skips `stylometry` and names `nfs-adopt style` as the way to turn it on. A fresh book may also show `session_write_flag` as skipped, because no chapter was written in the current session. If you keep a promise ledger, the gate checks it only after `/nonfiction-studio:nfs-adopt structure`; until then `promise_coverage` shows as not adopted. [Keep track of your book](track-your-book.md) covers the ledger, the provenance record and the HTML views.

## Step 5. Capture your voice from your own chapters

Run:

```
/nonfiction-studio:nfs-adopt style
```

The skill shows which files the voice flow will create and asks for a yes. It then runs `/nonfiction-studio:nfs-capture-voice`. Offer your own chapters as the writing samples. You need at least 2,200 words in total. See [nfs-capture-voice](../reference/skills/nfs-capture-voice.md).

The flow creates `context/style-profile.md`, saves the samples under `context/samples/`, and writes the numeric baseline into `_nonfiction-studio/config.json`. The gate's `stylometry` check then runs.

Treat this as a capture of how you write. It is not a ghostwriting detector. At chapter scale, the drift check cannot tell ghostwritten prose from your own. With a book-scale baseline, the check gives advice and not a verdict until the book reaches 2,200 scored words. With a chapter-scale baseline, each chapter of 50 words or more gets its own verdict.

If `context/` already holds your own files, the skill tells you which file it will add there and asks once. It never touches your files in that folder.

## Step 6. Take on more of the bible (optional)

Each of these is optional, and you can stop at any point.

| Command | What it creates | Needs first |
|---|---|---|
| `/nonfiction-studio:nfs-adopt brief` | `context/brief.md`, `context/audience.md`, and `context/decisions.md`, through the 45 to 90 minute intake interview | Nothing |
| `/nonfiction-studio:nfs-adopt structure` | `structure/thesis.md`, `structure/outline.md`, `structure/chapter-list.md`, and `research/open-questions.md`, through the outline flow | The brief |

The interview and outline flows use model agents, so their questions and drafts differ from run to run. Everything they write is a plain Markdown file you can edit. To see what each flow does, read [nfs-interview](../reference/skills/nfs-interview.md) and [nfs-outline](../reference/skills/nfs-outline.md).

A skill that needs an element you have not adopted stops before writing anything. It names the element and the command that adopts it. That is expected behavior, not an error.

## Who wrote what

At the first session start after adoption, the plugin seeds a provenance record for each chapter. Every word you already wrote starts as `unknown`, because the plugin did not see it written. From then on, the record notes which changes the AI makes and which you make. A paragraph you rewrite after adoption reads as yours. One you only touch up keeps its earlier class, so text from before adoption stays `unknown` until it is rewritten. `ns-doctor --provenance` shows the shares, and [Keep track of your book](track-your-book.md) explains how far to trust them.

## The daily loop

In an adopted book, you write. The plugin measures and checks. These skills stay unavailable until `claims` can be adopted: `nfs-research`, `nfs-draft`, `nfs-fact-check`, and `nfs-build-apparatus`.

1. Open Claude Code in the book root.
2. Write or revise a chapter in your own editor, or ask Claude to edit it.
3. Run `/nonfiction-studio:nfs-check-chapter` with the chapter's file name.
4. Run `/nonfiction-studio:nfs-status-dashboard` to see the book as a whole.
5. Run `/nonfiction-studio:nfs-read-through` for a whole-book read. Without the `structure` element, the skill guesses the reading order from file names and asks you to confirm it. Adopting `structure` records the order once. See [nfs-read-through](../reference/skills/nfs-read-through.md).
6. Run `/nonfiction-studio:nfs-doctor` if anything looks off.
7. Commit your chapters together with `_nonfiction-studio/`. The state folder holds the AI-use log.

One effect of writing outside Claude Code is worth knowing. The plugin updates word counts and the snapshot trail when Claude edits a chapter. If you edit in another program, the recorded count falls behind the file. The `state_coherence` check then warns and the doctor reports a word-count finding. This is expected. The doctor's guidance is that it normally clears at the next chapter write made through Claude Code. If it persists, update that chapter's `word_count` in `_nonfiction-studio/progress.json`.

## Marking a chapter final

A chapter reaches `final` only through your own decision, and the studio never sets it for you. The shipped code requires a dated entry in `context/decisions.md` with `actor: author` and the chapter's name in `links`, and either no `kind` line or `kind: final-pass`. Your own editing of `_nonfiction-studio/progress.json` sets the status, in a step that does not also edit the chapter. Any later edit to the chapter drops it back to `revised`. The full rule is in [the decisions file format](../formats/decisions.md) and [the ns-status promotion ceremony](../reference/cli/ns-status.md#the-promotion-ceremony-and-automatic-demotion).

That decisions file is created by `nfs-adopt brief`, so adopt the brief before you promote a chapter. The plugin records that an entry says `author`. It cannot prove who wrote it.

## If something goes wrong

Run `/nonfiction-studio:nfs-doctor` first. It reports findings grouped by type, each with a suggested fix, and it changes nothing unless you say yes to a stated proposal. See [the ns-doctor tool](../reference/cli/ns-doctor.md).

| Symptom | What to do |
|---|---|
| `nfs-new-book` or `nfs-start` says the folder already holds writing | This is expected. Run `/nonfiction-studio:nfs-adopt`. |
| `nfs-adopt` says no folder holds Markdown files directly | Move your chapters into one folder yourself, because the plugin moves no files, and run it again. |
| `nfs-adopt` says the folder holds plugin records that do not resolve | Run `/nonfiction-studio:nfs-doctor`, which reads the pointer file and the state folder. |
| A skill says an element is not adopted | Run the `nfs-adopt` command it names, or accept that the skill is unavailable for now. |
| The doctor reports a word-count mismatch | See "The daily loop" above. |
| You want to undo adoption of a single element | Set that element back to `not-adopted` in `_nonfiction-studio/meta.json` and delete the files its flow created. |
| You want to undo adoption entirely | Delete `_nonfiction-studio/` and `nonfiction-studio.json`. |

For the full picture, see the [documentation index](../README.md) and the [privacy note](../privacy.md).
