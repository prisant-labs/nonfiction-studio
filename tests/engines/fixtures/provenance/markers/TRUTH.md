# markers: hand truth

1. The AI writes a heading and paragraph A. Both are `ai`.
2. The author adds paragraph P, ending in `[UNVERIFIED]`. It is new, so it is `author`.
3. The AI (in practice `fact-checker`) swaps `[UNVERIFIED]` for `[claim: EV-0012]` and changes nothing else.

Normalization removes claim markers before hashing, so P hashes the same before and after step 3. Pass 1 pairs it exactly and it keeps `author`. Without marker stripping it would become `author-edited-by-ai`, which is the mutation this fixture catches.

Words by `countWords`, which also ignores markers: A has 13, P has 12.
