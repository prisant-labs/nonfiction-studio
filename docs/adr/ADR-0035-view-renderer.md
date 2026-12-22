# ADR-0035: View Renderer - Static HTML from One Renderer, Shipped as `--html` on Existing CLIs

**TL;DR:** Visual views of a book are self-contained, deterministic HTML pages written by one shared renderer in `hooks/lib/views/`. Each view ships as an `--html` option on the existing CLI whose JSON it draws, starting with `ns-status --html` for the book board; no new `ns-*` CLI is added. The CLI prints the page to stdout, as `--json` prints its object, so every CLI stays read-only, and the caller saves the page under the state folder's `views/`. Four further questions from the views prototype were recorded here as Proposed; the maintainer deferred all four until track C3 (the next round of views work) starts.

- Status: Decisions 1 and 2 accepted under the maintainer's 2026-12-12 walk rulings (D1, visual delivery form; D2, views under the CLI hold). Decision 3 records how this build carries them out and is accepted with them. The four items under "Deferred until track C3" were deferred under the maintainer's 2026-12-22 walk rulings (D12), until track C3 starts.
- Date: 2026-12-12
- Related: [ADR-0009 (apparatus CLI)](ADR-0009-apparatus-cli.md), whose growth policy the `--html` route satisfies without a new CLI. [ADR-0023 (terminal micro-visuals)](ADR-0023-terminal-micro-visuals.md), the text-side precedent for presentation that never changes `--json`. [ADR-0019 (Stop hook judgment layer)](ADR-0019-stop-hook-judgment-layer.md), whose lesson keeps rendering out of every hook. [ADR-0032 (provenance and attestations)](ADR-0032-provenance-and-attestations.md) and [ADR-0033 (promise ledger)](ADR-0033-promise-ledger.md), whose engines the promise map and the provenance view draw. OPP-V01 (shared view renderer) and OPP-V02 (visual book board), the portfolio items this record serves.
- Decision: VIEWS ARE STATIC, SELF-CONTAINED HTML PAGES FROM ONE RENDERER; EACH SHIPS AS `--html` ON THE EXISTING CLI WHOSE JSON IT DRAWS; THE PAGE GOES TO STDOUT AND THE CLI WRITES NOTHING; THE PAGE CARRIES NO SCRIPT AND A CONTENT SECURITY POLICY THAT BLOCKS EVERY REQUEST.

---

## Context

Every `ns-*` CLI already prints `--json`, and the plugin shows that state to an author only as text tables, chat narration and the status line. The innovation portfolio's section 6 proposes a family of visual views and a contract every view obeys: one local file, no network, read-only, deterministic, escaped, readable without color, and never rendered inside a hook.

A prototype built on 2026-11-25 drew twelve views from the shipped engines' JSON as one local HTML file. It recommended a static file first, then a localhost server, then a Claude Code mod, all as shells around one generator. It proposed a new CLI, `ns-view`, for the static shell.

Two facts shape the build. First, a hold on new `ns-*` CLIs is in force until the surfaces question is settled, so `ns-view` cannot ship now. Second, each first view draws the JSON of exactly one existing CLI: the book board draws `ns-status`, the promise map draws `ns-claims --promises`, and the provenance view draws `ns-doctor --provenance`.

The maintainer ruled on 2026-12-12: views are static HTML first, with a mod later as a viewer of the same files (walk D1), and they ship as `--html` on existing CLIs (walk D2).

## Decisions

### 1. Views are static, self-contained HTML from one renderer

A view is one HTML page with inline CSS and inline SVG. The author opens it from disk in a browser. One renderer in `hooks/lib/views/` holds the page shell, the escaping helper and the drawing primitives, so each view adds only its own layout.

The renderer has no dependencies, because an installed plugin ships no `node_modules/`. It never imports the `yaml` package. It is loaded only inside an `--html` branch, and no hook imports it: hooks must stay fast and fail open.

A later mod, if one is built, views the same pages. It is not part of this record.

### 2. Each view ships as `--html` on the existing CLI whose JSON it draws

`--html` is a third output format of the object a CLI mode already builds, beside its text and `--json` forms. The page and the JSON therefore come from one computation, and a test can compare every number on the page with the JSON.

- `ns-status --html` draws the book board.
- Later views follow the same route: `ns-claims --promises --html` for the promise map, and `ns-doctor --provenance --html` for the provenance view.
- `--html` and `--json` together exit 2, because a run prints one format.

This adds no CLI. The ADR-0009 growth test is met by the CLI that already exists for each view's data.

### 3. How this build carries out Decisions 1 and 2

These follow from the portfolio's view contract and from the rulings above; they decide nothing the maintainer left open.

- **The page goes to stdout; the CLI writes nothing.** Every CLI with an `--html` option stays read-only, which the `nfs-doctor` skill and the reference pages promise for `ns-doctor` in every mode. The caller saves the page. The documented place is the state folder's `views/` folder, for example `_nonfiction-studio/views/book-board.html`.
- **No script.** The page carries no `<script>` element and no event-handler attribute. Interaction uses HTML and CSS alone, such as `<details>` and SVG `<title>` tooltips. The content security policy is `default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'`. The browser then refuses every request and every script, even if escaping were ever to fail.
- **Every value is escaped by one helper.** Text and attribute values from book data go through it. Every attribute is double-quoted. Class names come from a fixed table in the renderer, never from data. No data reaches a `<style>` block or a URL-bearing attribute.
- **Deterministic and ASCII.** Unchanged state renders a byte-identical page. No clock value appears; a date shown comes from the data. The output uses LF line endings and ASCII bytes only, with any other character written as a numeric character reference, so a shell redirect cannot change its encoding.
- **Engine output only.** A view draws the numbers its CLI computes. It adds no estimate, such as a word target the engines do not emit, and no heuristic.
- **Readable without color.** Every colored mark carries a text label or a glyph. The page follows the light and dark preference and prints cleanly.

## Deferred until track C3

The views prototype raised four questions that the 2026-12-12 walk did not rule on. This record first listed them as Proposed. Under the maintainer's 2026-12-22 walk rulings (D12), all four are Deferred until track C3 starts, and none is decided. No view in this build depends on any of them. [ADR-0036 (publish readiness and risk-by)](ADR-0036-publish-readiness-and-risk-by.md) records the same walk's other rulings.

1. **The URL rule.** The portfolio proposes a check that fails any generated page containing an `http:` or `https:` URL. `research/sources.md` holds real source URLs, so a view of sources would need the rule reworded, for example to "no URL in a fetchable attribute". The first views show no source and contain no URL.
2. **An `--edges` field on `ns-claims --json`.** It would let an evidence map or a relationship graph draw claim-to-evidence-to-source edges without assembling them itself. No view in this build draws those edges.
3. **Heuristic suggestions in a shipped view.** The prototype's claim radar, a labeled heuristic, found a planted sentence and also a false positive. Whether any shipped view may show a heuristic is open. The first views show engine output only.
4. **A mod's render hook.** The view contract says rendering never runs inside a hook. Whether that covers a Claude Code mod's render hook, a different mechanism from the plugin's command hooks, is open, and a mod would need its own record.

## Consequences

- An author can see the book board, the promise map and the provenance view, without installing anything beyond the plugin and without a network.
- The pages contain only what the CLIs already print. A view that shows prose excerpts in a later build would publish them with the state folder, so that build must say so in the privacy page.
- `ns-status --json` and the Markdown board are unchanged. A test renders the sample book's board and compares every number on it with `ns-status --json`.
- Rendered examples for the documentation are generated from fixtures, never from a real book.
