# half-rewritten: hand truth

The OPP-D02 success test. `v1.md` is the sample book's chapter 01 prose, unchanged: 15 paragraphs and 528 words by `countWords`. The AI writes it as a new file, so every paragraph starts `ai`.

The author then produces `v2.md`:

- Paragraphs 2, 4, 6, 8, 10, 12 and 14 are rewritten. Each rewrite keeps its paragraph's `countWords` (5, 32, 67, 60, 36, 35 and 34 words, 269 in all). Against every old paragraph, each rewrite scores similarity below 0.5 and containment below 0.8 (the test asserts this first; the highest similarity is 0.147 and the highest containment 0.4).
- Paragraph 3 changes one word ("long" becomes "closely"). Its similarity to the old paragraph is 104/106, about 0.981, so it is an edit.
- Every other paragraph is unchanged. Paragraph 1 and paragraph 11 are headings and weigh 0 words.

Classes after the author's change: the rewrites are `author` (a rewrite takes the actor's origin), paragraph 3 is `ai-edited-by-author`, and the rest stay `ai`.

| Class | Words | Fraction (4 decimals) |
|---|---|---|
| author | 269 | 269/528 = 0.5095 |
| ai-edited-by-author | 52 | 52/528 = 0.0985 |
| ai | 528 - 269 - 52 = 207 | 207/528 = 0.3920 |
| unknown | 0 | 0 |

These fractions were recomputed independently from the sample chapter with `countWords` before the engine was written, and they agree with the provenance specification's figures.
