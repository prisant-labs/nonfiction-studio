# Publish Checklist Format

**Purpose.** This page describes `production/publish-checklist.md`, the dated pre-publication checklist that the [nfs-publish-readiness skill](../reference/skills/nfs-publish-readiness.md) writes, per [ADR-0036 (publish readiness and risk-by)](../adr/ADR-0036-publish-readiness-and-risk-by.md). The checklist is a record for the author. No hook, CLI or skill reads it back, except to say when an earlier checklist was prepared.

## Who writes it, and when

- Only `nfs-publish-readiness` writes it, and only after the author answers yes to writing it. A later run replaces the file after saying so.
- The skill builds it from the JSON of `ns-doctor --publish-readiness`, read after any sign-off the author made in the same run. Every state and list in the file is the engine's, not the skill's.
- The skill never edits it in place, and nothing else should. Run the skill again for a current checklist.

## Structure

The file is Markdown, in this order:

1. **The title,** `# Publish-readiness checklist`.
2. **The `Prepared` line:** `Prepared YYYY-MM-DD with /nonfiction-studio:nfs-publish-readiness`, then whether the book is ready by this checklist, and that the plugin submits nothing.
3. **The standing statement** that the checklist is not legal advice, as a quotation block.
4. **A summary table** with one row per section: the section, its state (`clear` or `open`), and the date of the author's sign-off, or `none`. The human final pass row says that the skill writes no sign-off for it. Reasons and labels never go in a table cell.
5. **One heading per section,** each with its state, the reasons that keep it open as bullets, and its facts:
   - **Disclosure stance:** the disclosure report's `Prepared` date, and the sign-off's date and label.
   - **Permissions inventory:** one bullet per entry of `research/permissions.md`, with its status, item and who logged it, and "(open)" for an open entry. Then a `### Not required, in the author's words` list, each reason exactly as the author wrote it, followed by the statement that whether a use needs permission is a legal question the plugin does not answer. Then a `### May need a permissions entry` list of the `quoted-material` evidence entries that no permissions entry links.
   - **Sensitivity review:** the statement that no sensitivity reader has run, then the sign-off.
   - **Human final pass:** one bullet per chapter with its status and, for a chapter not yet final, whether it is eligible; then the promotion step, which the skill does not perform.

## What it is not

- **Not a sign-off.** The author's sign-offs are the typed entries in `context/decisions.md`, described in [the decisions file format](decisions.md#kinds). The checklist only reports them.
- **Not a clearance.** A checklist that says "Ready: yes" records what the plugin's files showed on its date. It is not legal advice, and it does not cover anything the plugin does not track.
- **Not a gate input.** No gate check reads it.

## Example

```markdown
# Publish-readiness checklist

Prepared 2026-12-22 with /nonfiction-studio:nfs-publish-readiness, from the read-only `ns-doctor --publish-readiness` summary. Ready to publish by this checklist: no. The plugin submits nothing to any platform.

> This checklist identifies potential concerns for your review. It is not legal advice. For material issues, consult a publishing attorney, a literary agent familiar with AI clauses, or the Authors Guild member services.

| Section | State | Author's sign-off |
|---|---|---|
| Disclosure stance | clear | 2026-12-22 |
| Permissions inventory | open | 2026-12-22 |
| Sensitivity review | clear | 2026-12-22 |
| Human final pass | open | not written by this skill |

## Permissions inventory

- Some permissions entries are not yet `granted` or `not-required`.
- PERM-0001 (epigraph): granted, Epigraph from a poem, added by author
- PERM-0002 (lyric): needed, Song lyric, added by research-librarian (open)

### Not required, in the author's words

None.
```
