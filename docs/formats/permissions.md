# Permissions Log Format

**Purpose.** This is the normative grammar for `research/permissions.md`, the log of items in a book that may need a rights holder's permission, decided by [ADR-0032 (provenance and attestations)](../adr/ADR-0032-provenance-and-attestations.md), Decision 5. `bin/ns-doctor` parses against this document. A parser author must be able to implement a conformant reader without consulting any other document.

The file is optional. A book without it behaves exactly as before. Nothing in the plugin decides whether a use needs permission: the log records what the author decided and where the grant is kept. It is not legal advice.

## What goes in the log

One entry per item that may need permission: a long quotation, an epigraph, song lyrics, an image, an interview release, or anything else the author is unsure about. An item used in several chapters is one entry that names every chapter.

## ID format

Permission entry headings follow this pattern:

```
### PERM-NNNN (handle)
```

`NNNN` is a zero-padded four-digit decimal integer, starting at `0001` and incrementing by one. IDs are never reused. The parenthesized handle is required and must be a short, unique human-readable label for the entry, for example `PERM-0003 (epigraph, Didion)`.

## Field grammar

Each entry is a Markdown bullet list directly under its heading, read by the same parser as the evidence log. The parser skips blank lines between the heading and the first bullet, but a blank line after the first bullet ends the entry. Each line reads as `- key: value`. Keys are lowercase with hyphens. A key the parser does not know is kept and ignored, so an author may add one.

| Field | Required | Allowed values and notes |
|---|---|---|
| `item` | required | What the item is, in one line, for example `Opening lines of the 1968 essay, 62 words` |
| `type` | required | What kind of item it is, in a word or two, for example `epigraph`, `quotation`, `lyrics`, `image`, `interview release`. Free text: the plugin keeps no list |
| `holder` | optional | Who holds the rights, if known; may be blank |
| `chapters` | optional | The chapter slugs that use the item, separated by commas, for example `01-the-signal, 04-the-noise` |
| `evidence` | optional | Linked evidence entries, separated by commas, each an `EV-nnnn` ID, for example `EV-0013, EV-0021` |
| `status` | required | One of `needed`, `requested`, `granted`, `not-required`; see "Status values" below |
| `grant` | optional | Where the author keeps the grant: a file path, a folder, or a note such as `email from the estate, 2026-11-02, in the contracts folder` |
| `reason` | required when `status` is `not-required` | The author's reason the use needs no permission. The plugin repeats it and never judges it |
| `added-by` | optional | `author`, or `research-librarian` for an entry that agent logged |
| `date` | optional | `YYYY-MM-DD`, the date the entry was added |

### Status values

| Value | Meaning | Who sets it |
|---|---|---|
| `needed` | The item may need permission, and none has been asked for yet | The author, or `research-librarian` when it logs the entry |
| `requested` | The author has asked the rights holder | The author only |
| `granted` | The rights holder has granted permission | The author only |
| `not-required` | The author has decided the use needs no permission, for the reason in `reason` | The author only |

`granted` and `not-required` clear an item. They are the author's statements, and no agent ever sets them. Whether a use is fair use, or otherwise free of permission, is a legal judgment. The plugin never makes it: it records the author's reason, and repeats it with a "not legal advice" note wherever it shows the log.

## Who writes the log

- **The author** writes any entry and any status, and is the only one who moves an entry past `needed`.
- **`research-librarian`** may append a new entry with `status: needed`, `added-by: research-librarian` and the date, when it logs an evidence entry whose `risk` is `quoted-material` ([ADR-0031 (claim risk field)](../adr/ADR-0031-claim-risk-field.md)) and the quotation may need permission. It links that evidence entry in `evidence`. It allocates the next `PERM-nnnn` ID the way it allocates EV IDs: it reads the whole file for the highest ID and adds one. It never changes an existing entry and never sets any other status.
- **No other agent** writes the log.

In an adopted book whose `research/` folder is shared with the author's own files ([ADR-0016 (adopting an existing book)](../adr/ADR-0016-adopting-an-existing-book.md)), `research/permissions.md` counts as one of the plugin's own files, beside the evidence log and the sources file, so `research-librarian` may write it there and no other file of the author's.

The log is append-only in the sense the evidence log is: an entry is never deleted. An item that is cut from the book keeps its entry, with its `chapters` updated.

## Ordering and placement rules

- New entries are added at the end of the file. PERM IDs are assigned in ascending order.
- Text before the first `### PERM-nnnn` heading is a free preamble.
- A blank optional field (for example `- holder:`) is valid.

## Example

```markdown
# Permissions Log

### PERM-0001 (epigraph, opening lines)
- item: Opening two sentences of the 1968 essay, 41 words
- type: epigraph
- holder: The author's estate
- chapters: 01-the-signal
- evidence: EV-0013
- status: granted
- grant: contracts/estate-permission-2026-11-02.pdf
- added-by: author
- date: 2026-11-01

### PERM-0002 (survey quotation)
- item: One-sentence quotation from the 2024 member survey report
- type: quotation
- holder:
- chapters: 03-the-noise
- evidence: EV-0031
- status: needed
- added-by: research-librarian
- date: 2026-12-12

### PERM-0003 (court ruling excerpt)
- item: Two sentences from a published court opinion
- type: quotation
- chapters: 05-the-ruling
- status: not-required
- reason: A government court opinion; my publisher's counsel confirmed it needs no permission.
- added-by: author
- date: 2026-12-12
```

## Consumed by

- `bin/ns-doctor`: its check 14 reads the log once the book has adopted the `claims` element, through `parsePermissionsLog` in `hooks/lib/ledger.mjs`. It reports each malformed entry as one `perm-grammar.malformed-entry` finding that lists every problem: a missing `item`, `type` or `status`, a status outside the four values, a `not-required` entry with a missing or blank `reason`, or an `evidence` item that is not an `EV-nnnn` ID. It does not check who set a status, because `added-by` records who logged an entry, not who last changed it. It never reads `chapters` against the chapter files.
- `research-librarian`: appends `needed` entries, as above.
- `nfs-publish-readiness` (shipped), through `ns-doctor --publish-readiness`: lists every entry with its status and `added-by`, repeats each `not-required` reason verbatim, and clears the permissions section only when every entry is `granted` or `not-required` and the author has a `permissions-reviewed` sign-off in `context/decisions.md` ([ADR-0036 (publish readiness and risk-by)](../adr/ADR-0036-publish-readiness-and-risk-by.md)). It also lists each `quoted-material` evidence entry that no permissions entry links, as one that may need an entry.
