# ADR-0025: A Chapter-Scoped Continuity Check Reads the Whole Book

**TL;DR:** The continuity check finds a name capitalized differently in two chapters, such as "personal learning network" and "Personal Learning Network". That is a relation between chapters, so a scan of one chapter alone can never find it. Before this decision, `ns-gate --chapter=<slug>` and `ns-scrub --chapter=<slug>` loaded only the scoped chapter, and their continuity check therefore always passed. `nfs-check-chapter` runs the gate with `--chapter`, so the check an author runs before calling a chapter done could never report a continuity problem. Now a scoped run reads every chapter and keeps exactly the whole-book findings whose term the scoped chapter uses.

- Status: Accepted
- Date: 2026-12-04
- Decision: A CHAPTER-SCOPED CONTINUITY SCAN READS EVERY CHAPTER AND KEEPS THE WHOLE-BOOK FINDINGS FOR TERMS THE SCOPED CHAPTER USES. THE INJECTION SCAN STAYS ON THE SCOPED CHAPTER.

---

## Context

`scanContinuity` in `hooks/lib/scrub-engine.mjs` indexes every two-to-five-word phrase by its case-folded form. It reports a term when two chapters use different surface forms of it, and it points the finding at the first occurrence of a form other than the most frequent one. A term that only one chapter uses is skipped, because no cross-chapter comparison is possible.

Both `bin/ns-gate` (through `loadChapters` in `hooks/lib/gate-engine.mjs`) and `bin/ns-scrub` built the chapter list from the `--chapter` scope before calling the engine. With one chapter in the list, every term is used by one chapter only, so the scan could not fire. A live run against the `continuity-error` fixture showed it: the whole-book gate warned on the planted mismatch, and the per-chapter gate passed both chapters. The `ns-scrub` reference page even showed a single-chapter continuity scan as an example, though that scan could never report anything.

The overlap check already had the same shape of problem and the same answer: its corpus is discovered from the whole book regardless of `--chapter`, because an author's corpus does not shrink when one chapter is gated.

## Decision

### The scoped run reads the whole book

When `--chapter` is given, the continuity check loads every chapter through the same loader the unscoped run uses, so the prose-only reading of ADR-0016 (adopting an existing book) and the book's own chapters folder apply unchanged. The scoped chapter's bible-relative path is passed to the engine as the focus.

### The engine filters, after the dedupe

`scanContinuity(chapters, { focus })` computes the whole-book findings exactly as before, including the sub-phrase dedupe, and then keeps each finding whose term the focus chapter uses. The filter runs inside the engine because only the engine holds the set of chapters that use each term. A finding records only one chapter in `file` and one other in `detail`, so a filter outside the engine would miss a chapter that uses the term but is named in neither. Filtering after the dedupe keeps one invariant: a scoped run's findings are always a subset of the whole-book run's findings, byte for byte. A test checks that invariant for every focus.

The dedupe folds a shorter phrase's finding into a longer phrase's finding at the same line. A chapter can use only the shorter phrase, for example "learning network" beside another chapter's "Personal Learning Network". So when the dedupe suppresses a finding, it adds that finding's chapters to every finding that contains it. A chapter that uses only the shorter phrase still sees the surviving finding. A test covers that case.

The focus is matched against the chapters the engine was given: an exact match first, then a match that differs only in case. A case-insensitive file system accepts `--chapter` in any case, while the directory listing returns the file's real case, so an exact match alone would silently scan nothing. A focus that matches no chapter throws, and the gate reports that as an engine error rather than a pass.

### What a scoped finding means

A scoped run reports a mismatch whenever the scoped chapter uses the term, whichever form it uses. A chapter that uses the most frequent form still warns when another chapter uses a variant. The decision is deliberate. The most frequent form is only a count, and on a tie it is simply the form seen first, so it is not evidence of which chapter is right. The mismatch belongs to every chapter that uses the term, and the author decides which form to keep.

The finding itself is unchanged. Its evidence still points at the variant occurrence, which may sit in another chapter, and its detail still names both forms and both chapters.

### The injection scan stays scoped

Prompt-injection residue is a property of one chapter's text. `scrub(chapters, modes, { focus })` scans injection in the focus chapter only, so `ns-scrub --mode=all --chapter=<slug>` reports injection for that chapter alone, as before. The gate's `prompt_scrub` check still loads only the scoped chapter.

## Consequences

- `nfs-check-chapter`, which gates with `--chapter`, now reports continuity mismatches. The default continuity mode is `warn`, so a chapter that was passing now shows a warning, not a block. Under an opt-in `block` mode for continuity, a chapter can be blocked by a variant that another chapter introduced. The author resolves it by making the forms agree, in whichever chapter is wrong.
- A scoped continuity run reads every chapter, so it costs as much as a whole-book continuity run. The Stop hook already runs the gate on the whole book, so its cost does not change.
- On the committed fixtures, only two per-chapter verdicts change: both chapters of `continuity-error` move from `pass` to `warn`. The sample book and every other fixture keep their verdicts, checked by running the per-chapter gate on temp copies before and after the change.
- The output shape of `ns-scrub --json` and of the gate report is unchanged.

## Alternatives considered

- **Report a mismatch only to the chapter holding the variant form.** Rejected. The variant is chosen by count, so on a tie or a near tie it would attribute the fault arbitrarily, and the chapter using the most frequent form could be the wrong one.
- **Filter in the gate engine by the finding's `file` and `detail`.** Rejected. A finding names at most two chapters, so a third chapter that uses the term would silently pass.
- **Leave the scoped check as it was and document it as whole-book only.** Rejected. A check that can never fire in the flow authors use reads as a pass it never earned.
