# split-merge-move: hand truth

Each paragraph is a run of distinct plain words, so a paragraph's tokens equal its `countWords`, and no two unrelated paragraphs share a word.

1. The AI writes `v1.md`: a heading H, then Q1 (12 metals), M (10 colors), Y (10 directions) and Z (10 spices). All five are `ai`.
2. The author writes `v2.md`: it adds O (20 trees) after H and O2 (8 instruments) after Q1. Both are new, so both are `author`.
3. The AI writes `v2.md` again, unchanged. Its `PreToolUse` reconciles step 2 with the actor `author`.
4. The author writes `v4.md`, the final state, read by the doctor with the actor `author`:
   - **Split.** O becomes Oa (its first 12 trees) and Ob (its last 8). Pass 2 pairs Oa with O: similarity 2x12/(12+20) = 24/32 = 0.75, which beats Ob's 2x8/(8+20) = 16/28 = 0.571. Pass 3 gives Ob the source O: containment 8/8 = 1.0. Both are `author`, because the origin `author` and the actor `author` agree.
   - **Merge.** Q1 and O2 become one paragraph N, Q1's words followed by O2's. Pass 2 pairs N with Q1 (24/32 = 0.75 beats 16/28 = 0.571). Pass 4 adds O2 as a second source (containment 8/8 = 1.0). The origin is `ai` (12 source words against 8), and the flag is set because the sources mix origins, so N is `ai-edited-by-author`.
   - **Move with an edit.** Y becomes Y' ("forward" becomes "sideways") and now comes before M. Pass 2 pairs Y' with Y at 18/20 = 0.9. The origin `ai` and the actor `author` differ, so Y' is `ai-edited-by-author`.
   - **Pure move.** M is unchanged but now comes after Y'. Pass 1 pairs it by hash at its new position, so it stays `ai`.
   - **Delete.** Z is gone. It is absent from the record, and its 10 words are counted nowhere. No new paragraph contains 80 percent of it, so pass 4 attaches it to nothing.

| Paragraph | Class | Words |
|---|---|---|
| H | ai | 0 |
| Oa | author | 12 |
| Ob | author | 8 |
| N | ai-edited-by-author | 20 |
| Y' | ai-edited-by-author | 10 |
| M | ai | 10 |

By class: `ai` 10, `ai-edited-by-author` 30, `author` 20, out of 60 words.
