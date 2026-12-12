# upgraded: hand truth

A chapter that existed before the book had any provenance record.

0. `v0.md` is on disk before any hook runs: a heading and U1, U2, U3 (10 words each).
1. The AI edits U1 (one word changes) and appends a new paragraph A. Its `PreToolUse` finds no record, so the record starts with every existing paragraph `unknown`. After the write, U1' pairs with U1 as an edit; the origin `unknown` ignores the flag, so it stays `unknown`. A is new and takes the actor's origin, `ai`.
2. The author rewrites U3 entirely (no shared word). U3 is unmatched and the rewrite takes the actor's origin, `author`.

| Paragraph | Class | Words |
|---|---|---|
| heading | unknown | 0 |
| U1' | unknown | 10 |
| U2 | unknown | 10 |
| U3 rewritten | author | 10 |
| A | ai | 10 |
