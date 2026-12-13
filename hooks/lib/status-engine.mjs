// what-it-is:   the ns-status engine (deterministic project chapter board and completion numbers)
// what-it-does: computes a per-chapter board and whole-book totals from progress.json's chapters
//               and totals, config.json's drift threshold, and the newest gate report per chapter
//               slug under _nonfiction-studio/gate/; renders the result as JSON-ready data or a Markdown board
// why:          this module is the deterministic computation nfs-status-dashboard's skill body
//               narrates rather than computes: the skill no longer asks the language model to
//               list a directory, parse filenames, open reports, and read numbers out of prose
//               by eye (nothing asserted correctness the same way twice under that approach); it
//               invokes bin/ns-status and renders this module's JSON output directly, following
//               the same CLI-over-engine-module pattern the other eight CLIs already use
//               (ADR-0009 (apparatus CLI), growth-policy criterion 1: correctness here is a
//               byte-for-byte, machine-checkable property a failing test can be written against
//               before the feature exists)
// terminal micro-visuals (ADR-0023): the Markdown board also draws a Trend and a History cell per
//               chapter and a Final progress line, from computeGateHistories and hooks/lib/glyphs.mjs.
//               Presentation only: the board object and the --json output are built before, and
//               without, any of it.
// used-by:      bin/ns-status, and hooks/post-tool-batch.mjs, which imports
//               DEMOTION_FALLBACK_STATUS, parseDecisionsLog, and isEligibleForFinal directly
//
// GATE-SOURCE INVARIANT: gate verdict, drift statistic, and drift threshold for a chapter come
// ONLY from the newest report file per chapter slug under _nonfiction-studio/gate/, never from
// progress.json's per-chapter `last_gate` field, never from progress.json's per-chapter
// `drift_score` field, and (since ADR-0012, voice verdict scope, Decision 2) never from
// _nonfiction-studio/config.json's `thresholds.drift_score_max` either -- that knob is retired and read by
// nothing in this module. The drift statistic and its threshold are both per-report: each report
// already carries the calibration ladder's own resolved threshold for whatever scored word count
// it measured, so there is no longer a single board-wide number to read from config the way
// drift_score_max was. None of `last_gate`, `drift_score`, or config's retired threshold field is
// read by any function in this module. `last_gate` stays null in every v1 writer by design
// (finding F-HK-05 (last_gate never written), resolved by re-specification, not implementation);
// a hand-authored fixture may populate it for one chapter as sample content, which is exactly the
// trap a naive implementation would pass by accident. `drift_score` is a separate, hook-maintained
// convenience field that this board never treats as authoritative either, for the same reason.
// See computeStatusBoard below, whose only per-chapter fs read is a _nonfiction-studio/gate/ report file.
//
// DETERMINISM INVARIANT: no function in this module stamps a generation timestamp, reads the
// system clock, or formats a number with a locale-aware method (no toLocaleString, no
// Intl.NumberFormat); every path field emitted is book-root-relative, never an absolute
// filesystem path. This follows hooks/lib/statusline-engine.mjs's own stated convention, for
// exactly the same reason: this repo's CI runs both an Ubuntu and a Windows leg, and two runs
// against the same unchanged project must produce byte-identical output on either.
//
// PROMOTION ATTESTATION (the promotion ceremony and automatic demotion): the exports below this
// point (DEMOTION_FALLBACK_STATUS, parseDecisionsLog, validateDecisionEntry, linksNameChapter,
// isEligibleForFinal) are the ONE implementation of "is this chapter eligible for the terminal
// `final` status." hooks/post-tool-batch.mjs - the sole writer of progress.json per D-06
// (single-writer state discipline) - imports and calls isEligibleForFinal rather than
// re-deriving eligibility, so the hook (which enforces it) and this module (which reports the
// board) cannot drift on what "eligible" means. This mirrors why foldForCompare has exactly one
// implementation (hooks/lib/agent-identity.mjs) instead of the three this project once carried.
// All five are pure: they touch no filesystem. The hook itself reads and parses
// context/decisions.md and passes the result in.

import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { stateDirOf } from './bible.mjs';
import { historyGlyph, trendGlyphs, progressBar, isBarCount } from './glyphs.mjs';

/**
 * Parses a _nonfiction-studio/gate/ filename against the two significant patterns documented in
 * docs/formats/gate-report.md ("Filename pattern"):
 *   per-chapter: <slug>.<YYYYMMDDTHHMMSSZ>.json
 *   whole-book:  all.<YYYYMMDDTHHMMSSZ>.json (slug is the literal string "all")
 * Returns null for anything else - for example last-gate.json (only two dot-separated
 * segments, no timestamp segment) or .session-write-flag. The name is parsed from the right:
 * the last dot-separated segment must be "json", the one before it must match the compact
 * YYYYMMDDTHHMMSSZ shape hooks/lib/gate-engine.mjs's own formatTimestamp produces, and
 * everything before that, joined back with its dots, is the slug. A chapter slug is the
 * chapter's file name without .md, which in an adopted book may contain dots or spaces
 * (ADR-0016, adopting an existing book), so the slug cannot be read as "the first segment".
 * Because the slug is everything before the timestamp, a slug that is a prefix of another
 * slug (for example "01-a" against a file named "01-ab.<ts>.json") never false-matches.
 *
 * @param {string} filename
 * @returns {{slug: string, timestamp: string}|null}
 */
export function parseGateFilename(filename) {
  const parts = filename.split('.');
  if (parts.length < 3) return null;
  const ext = parts[parts.length - 1];
  const timestamp = parts[parts.length - 2];
  const slug = parts.slice(0, -2).join('.');
  if (ext !== 'json') return null;
  if (!/^\d{8}T\d{6}Z$/.test(timestamp)) return null;
  if (!slug) return null;
  return { slug, timestamp };
}

/**
 * Selects the newest report filename per chapter slug, plus the newest whole-book
 * (all.<ts>.json) report filename, from a _nonfiction-studio/gate/ directory listing.
 *
 * Sorts the ENTIRE input array lexicographically before grouping, rather than trusting the
 * caller's array order: Node's readdirSync order is filesystem- and platform-dependent, not
 * guaranteed lexicographic on every OS, and this repo's CI runs both Ubuntu and Windows, so
 * "newest" must never depend on directory-enumeration order. Because every filename for a
 * given slug shares that slug as a literal prefix, sorting the full filename string also sorts
 * each slug's own files by timestamp (the shared prefix contributes nothing to the
 * comparison), so a single global sort is sufficient - the last filename encountered per slug,
 * in sorted order, is the newest. Lexicographic order over the compact YYYYMMDDTHHMMSSZ shape
 * equals chronological order by construction, the same equivalence
 * hooks/lib/gate-engine.mjs's own pruneGateReports also relies on. skills/nfs-status-dashboard/
 * SKILL.md no longer restates this rule itself; it narrates whatever this module already
 * selected.
 *
 * @param {string[]} filenames - a _nonfiction-studio/gate/ directory listing, any order
 * @returns {{perSlug: Map<string,string>, wholeBook: string|null}}
 */
export function selectNewestGateFilenames(filenames) {
  const bySlug = new Map();
  const wholeBookCandidates = [];

  for (const filename of [...filenames].sort()) {
    const parsed = parseGateFilename(filename);
    if (!parsed) continue;
    if (parsed.slug === 'all') {
      wholeBookCandidates.push(filename);
      continue;
    }
    if (!bySlug.has(parsed.slug)) bySlug.set(parsed.slug, []);
    bySlug.get(parsed.slug).push(filename);
  }

  const perSlug = new Map();
  for (const [slug, files] of bySlug) {
    perSlug.set(slug, files[files.length - 1]);
  }

  const wholeBook = wholeBookCandidates.length > 0
    ? wholeBookCandidates[wholeBookCandidates.length - 1]
    : null;

  return { perSlug, wholeBook };
}

/**
 * Reads and JSON-parses a file, returning null on ANY failure (missing file, unreadable,
 * malformed JSON) instead of throwing. Used for individual _nonfiction-studio/gate/ report files: one
 * corrupt or unreadable report degrades that one chapter's drift/gate cells to null, rather
 * than failing the whole board - mirrors hooks/lib/statusline-engine.mjs's readJsonSafe, which
 * exists for the same reason over a different optional file.
 *
 * @param {string} absPath
 * @returns {object|null}
 */
export function readJsonSafe(absPath) {
  try {
    return JSON.parse(readFileSync(absPath, 'utf8'));
  } catch {
    return null;
  }
}

/**
 * Extracts the top-level `verdict` from a parsed gate report object (docs/formats/gate-report.md).
 * Returns null when the report is null/malformed or carries no non-empty string verdict.
 *
 * @param {object|null} report
 * @returns {string|null}
 */
export function extractGateVerdict(report) {
  if (!report || typeof report.verdict !== 'string' || report.verdict === '') return null;
  return report.verdict;
}

/**
 * Whether a parsed per-chapter gate report found the chapter unmarked (ADR-0020, zero-marker
 * guard): its `claim_coverage` entry carries the `claim_coverage.unmarked` signal token in
 * `detail`. Read from the gate report, never recomputed here, per the gate-source invariant.
 *
 * @param {object|null} report
 * @returns {boolean}
 */
export function extractUnmarked(report) {
  if (!report || !Array.isArray(report.checks)) return false;
  const entry = report.checks.find((c) => c && c.check === 'claim_coverage');
  return !!entry && typeof entry.detail === 'string' && entry.detail.includes('claim_coverage.unmarked');
}

// Matches the live hooks/lib/gate-engine.mjs pre-ADR-0012 detail-string shape ("drift score
// 10.86 within threshold 25" / "... exceeds threshold 25; stylometry.drift-threshold") and the
// underscore-joined shape docs/formats/gate-report.md's own worked example uses ("drift_score 38
// exceeds threshold 25"). Kept as the fallback path for reports written before the structured
// `drift` field existed (ADR-0012, voice verdict scope, Decision 2, PF-14): the CURRENT engine
// still writes a "drift statistic N.NN ..." phrase inside `detail` (worded differently -
// "statistic", not "score" - see gate-engine.mjs), which this pattern does NOT match by design,
// so a present-day report is read through `drift.statistic` (see extractDriftScore below) and
// only an older report without that structured field falls back to parsing this phrase out of
// prose at all.
const DRIFT_SCORE_PATTERN = /drift[ _]score\s+(-?\d+(?:\.\d+)?)/i;

/**
 * Extracts the numeric drift statistic from a parsed gate report's `stylometry` check entry.
 * Prefers the structured `drift.statistic` field (ADR-0012 voice verdict scope, Decision 2,
 * PF-14) when it is present and a finite number; falls back to parsing the legacy "drift score
 * N.NN ..." prose out of `detail` (DRIFT_SCORE_PATTERN) for a report written before that field
 * existed. Returns null when: the report is null/malformed, no `checks[]` entry has `check ===
 * "stylometry"`, that entry's own verdict is "skip" (the same "Drift cell is -" rule
 * bin/ns-status's JSON reports and skills/nfs-status-dashboard/SKILL.md narrates verbatim, rather
 * than re-deriving), or neither the structured field nor the prose fallback yields a number.
 * Never throws: an unparseable detail string degrades to null (an honest "no drift score
 * available" cell) rather than failing the whole board over one chapter's report.
 *
 * @param {object|null} report
 * @returns {number|null}
 */
export function extractDriftScore(report) {
  if (!report || !Array.isArray(report.checks)) return null;
  const styloCheck = report.checks.find((c) => c && c.check === 'stylometry');
  if (!styloCheck || styloCheck.verdict === 'skip') return null;

  if (styloCheck.drift && typeof styloCheck.drift.statistic === 'number' && Number.isFinite(styloCheck.drift.statistic)) {
    return styloCheck.drift.statistic;
  }

  if (typeof styloCheck.detail !== 'string') return null;
  const match = DRIFT_SCORE_PATTERN.exec(styloCheck.detail);
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : null;
}

/**
 * Extracts the numeric drift threshold from a parsed gate report's `stylometry` check entry's
 * structured `drift.threshold` field (ADR-0012 voice verdict scope, Decision 2, PF-14) -- the
 * calibration ladder's own resolved threshold for whatever scored word count that report
 * measured. Unlike extractDriftScore, there is no prose fallback here: a report written before
 * the structured field existed carried no threshold number a reader could recover honestly
 * (the retired `thresholds.drift_score_max` config value was a single board-wide number, not
 * per-report, and this module no longer reads it at all -- see the GATE-SOURCE INVARIANT
 * comment above). Returns null when the report is null/malformed, no `checks[]` entry has
 * `check === "stylometry"`, that entry's own verdict is "skip", or `drift.threshold` is absent
 * or not a finite number.
 *
 * @param {object|null} report
 * @returns {number|null}
 */
export function extractDriftThreshold(report) {
  if (!report || !Array.isArray(report.checks)) return null;
  const styloCheck = report.checks.find((c) => c && c.check === 'stylometry');
  if (!styloCheck || styloCheck.verdict === 'skip') return null;
  if (!styloCheck.drift || typeof styloCheck.drift.threshold !== 'number' || !Number.isFinite(styloCheck.drift.threshold)) {
    return null;
  }
  return styloCheck.drift.threshold;
}

/**
 * The two-digit numeric prefix of a chapter slug (for example "01" from
 * "01-listening-before-speaking"), the shape every chapter of a book the plugin created has.
 * Returns null for a slug that does not start with that shape, rather than guessing: an
 * adopted book's chapters keep their own file names (ADR-0016, adopting an existing book), so
 * "introduction" or "ch01-the-first-question" has no number to show, and a hand-edited
 * progress.json is never trusted to carry one (the same defensive posture
 * hooks/lib/statusline-engine.mjs's formatChapterSegment takes against the same file).
 *
 * @param {string} slug
 * @returns {string|null}
 */
export function deriveChapterNumber(slug) {
  if (typeof slug !== 'string') return null;
  const match = /^(\d{2})-/.exec(slug);
  return match ? match[1] : null;
}

/**
 * The Title cell: the chapter's own `title` field when present and non-empty, else derived
 * from the slug by dropping the two-digit numeric prefix and replacing hyphens with spaces
 * (for example "listening before speaking" from "01-listening-before-speaking").
 * skills/nfs-status-dashboard/SKILL.md documents no derivation of its own; it reads whatever this
 * function already produced in bin/ns-status's JSON `title` field.
 *
 * @param {object} chapter - a progress.json chapters[] entry
 * @returns {string}
 */
export function deriveChapterTitle(chapter) {
  if (typeof chapter.title === 'string' && chapter.title !== '') return chapter.title;
  const slug = typeof chapter.slug === 'string' ? chapter.slug : '';
  return slug.replace(/^\d{2}-/, '').split('-').join(' ');
}

/**
 * A chapter row is highlighted when its drift statistic exceeds ITS OWN report's threshold, or
 * its gate verdict is "block" - the same two conditions this engine alone applies. Since
 * ADR-0012 (voice verdict scope, Decision 2), the threshold is per-report (the calibration
 * ladder's own resolved value for whatever scored word count that chapter's report measured),
 * not a single board-wide config value, so both `row.drift` and `row.threshold` must come from
 * the SAME report and both must be present: a chapter with no drift statistic (null) or no
 * threshold (null, for example a report written before the structured `drift` field existed)
 * can never be highlighted on the drift condition alone. skills/nfs-status-dashboard/SKILL.md
 * reads the resulting `highlighted` field verbatim rather than re-deriving it.
 *
 * @param {{drift: number|null, threshold: number|null, gate: string|null}} row
 * @returns {boolean}
 */
export function isHighlighted(row) {
  const driftExceeds = typeof row.drift === 'number' && typeof row.threshold === 'number' && row.drift > row.threshold;
  const blocked = row.gate === 'block';
  return driftExceeds || blocked;
}

/**
 * Computes the full chapter board: one row per progress.json chapters[] entry (array order
 * preserved), whole-book totals, and the newest whole-book gate annotation if any
 * all.<ts>.json report exists. The sole fs access here beyond what the caller already performed
 * to obtain `progress` and `config` is listing and reading _nonfiction-studio/gate/; a missing or empty
 * gate directory is not an error (skills/nfs-status-dashboard/SKILL.md: "not a halt condition")
 * - it simply leaves every chapter's drift, threshold, and gate null. `config` is accepted for
 * forward compatibility (a caller may still hand it in) but is not read by this function: since
 * ADR-0012 (voice verdict scope, Decision 2) retired `thresholds.drift_score_max`, there is no
 * longer a config-sourced value this board computes - each row's own threshold comes from that
 * SAME row's newest gate report (see extractDriftThreshold).
 *
 * @param {string} root - absolute book root (used only to locate _nonfiction-studio/gate/)
 * @param {object} progress - already-parsed progress.json (hooks/lib/bible.mjs readProgress)
 * @param {object|null} config - already-parsed config.json, or null (findBookRoot's loadBible);
 *   unused by this function, kept in the signature for caller compatibility
 * @returns {{
 *   chapters: Array<{slug: string, number: string|null, title: string, status: string|null,
 *                     wordCount: number, openClaimCount: number, drift: number|null,
 *                     threshold: number|null, gate: string|null, unmarked: boolean,
 *                     reportPath: string|null,
 *                     highlighted: boolean}>,
 *   totals: {wordCount: number, openClaimCount: number, chaptersFinal: number,
 *            chaptersTotal: number|null, chaptersRemaining: number|null},
 *   wholeBookGate: string|null,
 * }}
 */
export function computeStatusBoard(root, progress, config) {
  const gateDir = join(stateDirOf(root), 'gate');
  let filenames = [];
  if (existsSync(gateDir)) {
    try {
      filenames = readdirSync(gateDir);
    } catch {
      filenames = [];
    }
  }
  const { perSlug, wholeBook } = selectNewestGateFilenames(filenames);

  const chaptersRaw = Array.isArray(progress.chapters) ? progress.chapters : [];
  const chapters = chaptersRaw.map((chapter) => {
    const reportFilename = perSlug.get(chapter.slug) || null;
    const report = reportFilename ? readJsonSafe(join(gateDir, reportFilename)) : null;
    const reportPath = reportFilename
      ? relative(root, join(gateDir, reportFilename)).split('\\').join('/')
      : null;

    const row = {
      slug: typeof chapter.slug === 'string' ? chapter.slug : null,
      number: deriveChapterNumber(chapter.slug),
      title: deriveChapterTitle(chapter),
      status: typeof chapter.status === 'string' ? chapter.status : null,
      wordCount: typeof chapter.word_count === 'number' ? chapter.word_count : 0,
      openClaimCount: typeof chapter.open_claim_count === 'number' ? chapter.open_claim_count : 0,
      drift: extractDriftScore(report),
      threshold: extractDriftThreshold(report),
      gate: extractGateVerdict(report),
      unmarked: extractUnmarked(report),
      reportPath,
    };
    row.highlighted = isHighlighted(row);
    return row;
  });

  const totalsRaw = (progress.totals && typeof progress.totals === 'object') ? progress.totals : {};
  const chaptersTotal = typeof totalsRaw.chapters_total === 'number' ? totalsRaw.chapters_total : null;
  const chaptersFinal = typeof totalsRaw.chapters_final === 'number' ? totalsRaw.chapters_final : 0;

  const totals = {
    wordCount: typeof totalsRaw.word_count === 'number' ? totalsRaw.word_count : 0,
    openClaimCount: typeof totalsRaw.open_claim_count === 'number' ? totalsRaw.open_claim_count : 0,
    chaptersFinal,
    chaptersTotal,
    chaptersRemaining: chaptersTotal === null ? null : chaptersTotal - chaptersFinal,
  };

  let wholeBookGate = null;
  if (wholeBook) {
    wholeBookGate = extractGateVerdict(readJsonSafe(join(gateDir, wholeBook)));
  }

  return { chapters, totals, wholeBookGate };
}

// The widest the Final progress bar is drawn, in cells (ADR-0023). A book with more chapters than
// this scales the bar down.
const FINAL_BAR_MAX_WIDTH = 20;

/**
 * Reads every per-chapter gate report on disk for each given chapter and returns, per chapter
 * slug, one entry per report ordered oldest to newest: `{verdict, statistic, threshold}`, each
 * null when the report is unreadable or lacks the field (ADR-0023, terminal micro-visuals).
 *
 * This is a SEPARATE function from computeStatusBoard on purpose. The board holds each chapter's
 * NEWEST report only, and its JSON output is a stable contract; the history is consumed only by
 * the Markdown renderer, so nothing computed here can reach `--json`. It does not weaken the
 * GATE-SOURCE INVARIANT above: it too reads only report files under gate/, never progress.json's
 * last_gate or drift_score.
 *
 * Reports are the dot-form `<slug>.<timestamp>.json` files (parseGateFilename). Whole-book
 * `all.<timestamp>.json` reports are excluded. Order is plain string comparison of the compact
 * timestamp, which equals chronological order, the same rule selectNewestGateFilenames uses (no
 * localeCompare). A missing or unreadable gate directory gives an empty map.
 *
 * @param {string} root - absolute book root
 * @param {Array<{slug: string|null}>} chapters - the board's chapter rows
 * @returns {Map<string, Array<{verdict: string|null, statistic: number|null, threshold: number|null}>>}
 */
export function computeGateHistories(root, chapters) {
  const gateDir = join(stateDirOf(root), 'gate');
  const result = new Map();
  let filenames = [];
  try {
    if (existsSync(gateDir)) filenames = readdirSync(gateDir);
  } catch {
    filenames = [];
  }

  const wanted = new Set();
  for (const chapter of chapters) {
    if (chapter && typeof chapter.slug === 'string') wanted.add(chapter.slug);
  }

  const bySlug = new Map();
  for (const filename of filenames) {
    const parsed = parseGateFilename(filename);
    if (!parsed || parsed.slug === 'all' || !wanted.has(parsed.slug)) continue;
    if (!bySlug.has(parsed.slug)) bySlug.set(parsed.slug, []);
    bySlug.get(parsed.slug).push({ filename, timestamp: parsed.timestamp });
  }

  for (const [slug, files] of bySlug) {
    files.sort((a, b) => (a.timestamp < b.timestamp ? -1 : a.timestamp > b.timestamp ? 1 : 0));
    result.set(slug, files.map(({ filename }) => {
      const report = readJsonSafe(join(gateDir, filename));
      return {
        verdict: extractGateVerdict(report),
        statistic: extractDriftScore(report),
        threshold: extractDriftThreshold(report),
      };
    }));
  }
  return result;
}

/**
 * Makes one user-supplied value safe inside a Markdown table cell: each pipe becomes an escaped
 * pipe so it cannot start a new column, and each CR, LF, or CRLF run becomes a single space so it
 * cannot end the row. Applied by renderBoardMarkdown only; the JSON output never passes through it.
 *
 * @param {unknown} value
 * @returns {string}
 */
function cell(value) {
  return String(value).replace(/\r\n|\r|\n/g, ' ').replace(/\|/g, '\\|');
}

/**
 * Renders a computeStatusBoard() result as a Markdown table (columns: #, Title, Status, Words,
 * Drift, Threshold, Open Claims, Gate, Trend, History - the first eight are the same column set
 * skills/nfs-status-dashboard/SKILL.md's JSON-driven render also uses) plus the chapters-remaining-to-final count when progress.json's
 * totals carry a chapters_total. The Threshold column replaces the pre-ADR-0012 single-value
 * footer line ("Drift threshold: thresholds.drift_score_max = N ..."): since ADR-0012 (voice
 * verdict scope, Decision 2) retired that config field, there is no longer one board-wide number
 * to state in a footer - each row's threshold is its own report's calibration-ladder value for
 * whatever scored word count that chapter measured, so it is rendered per row instead. A
 * highlighted row (see isHighlighted) carries a leading "!" in its # cell;
 * skills/nfs-status-dashboard/SKILL.md's own render applies that same leading "!" by reading the
 * `highlighted` field directly, not by re-deriving it. Deterministic: no timestamp, no
 * locale-formatted number (plain string concatenation only - JavaScript's default
 * Number-to-string conversion is locale-independent, unlike toLocaleString/Intl.NumberFormat),
 * no absolute path (reportPath, when present, is always book-root-relative).
 *
 * The Trend cell (a drift sparkline) and the History cell (one verdict glyph per report) are
 * drawn from `options.histories`, computeGateHistories's result, oldest report first; a chapter
 * with no entry there shows "-" in both. When progress.json's totals carry a chapters_total above
 * zero, a `Final: <bar> <final> of <total>` line follows the chapters-remaining line. Glyphs are
 * Unicode unless `options.ascii` is true (ADR-0023); the choice is the caller's, never detected.
 *
 * @param {ReturnType<typeof computeStatusBoard>} board
 * @param {{ascii?: boolean, histories?: ReturnType<typeof computeGateHistories>|null}} [options]
 * @returns {string}
 */
export function renderBoardMarkdown(board, options = {}) {
  const ascii = !!(options && options.ascii);
  const histories = options && options.histories instanceof Map ? options.histories : null;
  const lines = [];
  lines.push('| # | Title | Status | Words | Drift | Threshold | Open Claims | Gate | Trend | History |');
  lines.push('|---|---|---|---|---|---|---|---|---|---|');

  for (const row of board.chapters) {
    const numCell = (row.highlighted ? '! ' : '') + (row.number || '');
    const drift = typeof row.drift === 'number' ? String(row.drift) : '-';
    const threshold = typeof row.threshold === 'number' ? String(row.threshold) : '-';
    const gate = row.gate || '-';
    // ADR-0020 (zero-marker guard): a chapter with no markers is unmeasured, not "0 open".
    const claims = row.unmarked && row.openClaimCount === 0 ? 'unmarked' : String(row.openClaimCount);
    const history = histories && row.slug !== null ? histories.get(row.slug) : null;
    const hasHistory = Array.isArray(history) && history.length > 0;
    // A glyph run is inline code in both modes: the ASCII ramp and verdict glyphs include "*" and
    // "~", which GitHub Markdown would otherwise read as emphasis or strikethrough. No glyph is a
    // backtick or a pipe. The no-report sentinel stays a bare "-".
    const trend = hasHistory ? '`' + trendGlyphs(history, ascii) + '`' : '-';
    const verdicts = hasHistory ? '`' + history.map((entry) => historyGlyph(entry.verdict, ascii)).join('') + '`' : '-';
    lines.push(
      '| ' + cell(numCell) + ' | ' + cell(row.title) + ' | ' + cell(row.status || '-') + ' | ' + row.wordCount +
      ' | ' + drift + ' | ' + threshold + ' | ' + claims + ' | ' + cell(gate) + ' | ' + trend + ' | ' + verdicts + ' |'
    );
  }

  const chaptersFinalCell = board.totals.chaptersTotal !== null
    ? board.totals.chaptersFinal + ' of ' + board.totals.chaptersTotal + ' final'
    : board.totals.chaptersFinal + ' final';
  const wholeBookAnnotation = board.wholeBookGate ? ' (whole-book gate: ' + cell(board.wholeBookGate) + ')' : '';
  lines.push(
    '| **Totals** | | | **' + board.totals.wordCount + '** | | | **' + board.totals.openClaimCount +
    '** | **' + chaptersFinalCell + '**' + wholeBookAnnotation + ' | | |'
  );

  lines.push('');

  if (board.totals.chaptersRemaining !== null) {
    lines.push(board.totals.chaptersRemaining + ' chapter(s) remaining to final.');
  }

  const total = board.totals.chaptersTotal;
  const finalCount = board.totals.chaptersFinal;
  if (isBarCount(finalCount, total)) {
    lines.push('Final: ' + progressBar(finalCount, total, FINAL_BAR_MAX_WIDTH, ascii) +
      ' ' + finalCount + ' of ' + total);
  }

  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// PROMOTION ATTESTATION
//
// docs/formats/decisions.md is the normative grammar for context/decisions.md:
// append-only, heading `### YYYY-MM-DD - <label>`, body fields `actor` (either
// the literal string "author" or a roster slug), `decision`, `rationale`, and
// optional `links`. The functions below are the ONE parser and the ONE
// eligibility predicate for that grammar (see the module header above for why
// they live here). All four are pure - no filesystem access - so they are
// unit tested directly against synthetic and doc-verbatim text, independent
// of any hook.
// ---------------------------------------------------------------------------

// The status a chapter falls back to when it is found `final` but ineligible
// (hooks/post-tool-batch.mjs is the only writer that ever assigns this). NOT
// `gated`: `gated` asserts a gate run passed against the CURRENT content,
// which is never true for a chapter whose eligibility just failed - either it
// was just edited and has not been re-gated, or its `final` status was never
// legitimate to begin with. `revised` is accurate in both cases: this
// project's own chapter-lifecycle prose reads `revised` as "after a revise
// pass," exactly the state a demoted chapter is in, and it asserts nothing
// about a gate outcome the hook cannot vouch for.
export const DEMOTION_FALLBACK_STATUS = 'revised';

const DECISION_HEADING_RE = /^###\s+(\d{4}-\d{2}-\d{2})\s+-\s+(.+?)\s*$/;
const DECISION_FIELD_RE = /^-\s*([a-zA-Z]+):\s?(.*)$/;
const DECISION_FIELD_NAMES = new Set(['actor', 'decision', 'rationale', 'links', 'kind']);

// ADR-0032 (provenance and attestations), Decision 4: an entry may carry an optional `kind`. Only
// `final-pass`, or an untyped legacy entry, confers `final`. The three compliance kinds are
// book-level and never name a chapter. Values are exact: case and spacing count.
export const DECISION_KINDS = new Set(['final-pass', 'claim-free', 'disclosure-stance', 'permissions-reviewed', 'sensitivity-reviewed']);
export const COMPLIANCE_KINDS = new Set(['disclosure-stance', 'permissions-reviewed', 'sensitivity-reviewed']);
const REQUIRED_DECISION_FIELDS = ['actor', 'decision', 'rationale'];

/**
 * Parses context/decisions.md text into an array of entries in file order:
 * { date, label, actor, decision, rationale, links, kind }. `kind` (ADR-0032, Decision 4) is null
 * for an untyped entry, including one whose `kind:` line is blank. A field absent from an
 * entry's bullet list comes back as null (validateDecisionEntry below is what
 * turns that into a finding); links is the one field the grammar itself
 * allows to be genuinely absent or blank. Content before the first heading
 * (the HTML comment, the "# Decision Log" title) is ignored. Never throws on
 * malformed content - at worst, an unparseable file yields zero entries,
 * which isEligibleForFinal correctly reads as "no attestation exists" rather
 * than crashing its caller.
 *
 * @param {string} text - raw context/decisions.md content
 * @returns {Array<{date: string, label: string, actor: string|null,
 *                   decision: string|null, rationale: string|null, links: string|null,
 *                   kind: string|null}>}
 */
export function parseDecisionsLog(text) {
  const entries = [];
  if (typeof text !== 'string') return entries;

  let current = null;
  for (const rawLine of text.split('\n')) {
    const headingMatch = DECISION_HEADING_RE.exec(rawLine);
    if (headingMatch) {
      if (current) entries.push(current);
      current = {
        date: headingMatch[1],
        label: headingMatch[2],
        actor: null,
        decision: null,
        rationale: null,
        links: null,
        kind: null,
      };
      continue;
    }
    if (!current) continue; // preamble before the first heading
    const fieldMatch = DECISION_FIELD_RE.exec(rawLine);
    if (!fieldMatch) continue;
    const key = fieldMatch[1].toLowerCase();
    if (!DECISION_FIELD_NAMES.has(key)) continue;
    const value = fieldMatch[2].trim();
    // A blank `kind:` line is the same as no kind: the entry stays untyped (ADR-0032, Decision 4).
    if (key === 'kind' && value === '') continue;
    current[key] = value;
  }
  if (current) entries.push(current);
  return entries;
}

/**
 * Reads and parses the book's context/decisions.md. Fails open: a missing or unreadable file
 * yields zero entries, which every reader treats as "no attestation exists". Used by the
 * claim-coverage callers (ADR-0020, zero-marker guard); hooks/post-tool-batch.mjs keeps its
 * own read because it needs to tell a missing log apart in its notices.
 *
 * @param {string} root - absolute book root
 * @returns {ReturnType<typeof parseDecisionsLog>}
 */
export function decisionEntriesAt(root) {
  try {
    const path = join(root, 'context', 'decisions.md');
    if (!existsSync(path)) return [];
    return parseDecisionsLog(readFileSync(path, 'utf8'));
  } catch {
    return [];
  }
}

/**
 * Validates one parsed entry against docs/formats/decisions.md's required-
 * field rule: `actor`, `decision`, and `rationale` are required and must be
 * non-empty strings; `links` is optional and may be blank or absent. This is
 * the field-presence validator for the decision-log grammar.
 *
 * @param {{actor: *, decision: *, rationale: *}} entry
 * @returns {{valid: boolean, missing: string[]}}
 */
export function validateDecisionEntry(entry) {
  const missing = [];
  for (const field of REQUIRED_DECISION_FIELDS) {
    const val = entry ? entry[field] : undefined;
    if (typeof val !== 'string' || val === '') missing.push(field);
  }
  return { valid: missing.length === 0, missing };
}

/**
 * Whether a decision entry's free-text `links` field names the given chapter
 * slug. A slug is the chapter file's name without `.md`, so since ADR-0016
 * (adopting an existing book) it can be free-form ("ch01-the-first-question",
 * "Author's Note", "ch01.x"). It matches as a whole token:
 *   - before it: a string edge or a character that is not a letter, digit,
 *     underscore, hyphen, or dot;
 *   - after it: a string edge, such a character, or a dot that starts `.md`,
 *     a gate or snapshot timestamp, or the end of a sentence.
 * So "03-the-signal" matches inside "chapters/03-the-signal.md" and
 * "_nonfiction-studio/gate/03-the-signal.20260717T154022Z.json" (both real
 * shapes used in docs/formats/decisions.md's own worked examples), but never
 * inside the longer, different slug "03-the-signal-appendix", and "ch01"
 * never matches inside "ch01.x.md". An empty slug never matches anything:
 * this function gates a `final` status, not a place to guess at a caller's
 * typo.
 *
 * @param {string|null} links
 * @param {string} slug
 * @returns {boolean}
 */
export function linksNameChapter(links, slug) {
  if (typeof links !== 'string' || links === '') return false;
  if (typeof slug !== 'string' || slug.trim() === '') return false;
  const escaped = slug.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
  const before = '(?:^|[^\\p{L}\\p{N}_.-])';
  const after = '(?=$|[^\\p{L}\\p{N}_.-]|\\.(?:md(?![\\p{L}\\p{N}_-])|\\d{8}T\\d{6}|\\s|$))';
  return new RegExp(before + escaped + after, 'u').test(links);
}

/**
 * THE SHARED ELIGIBILITY PREDICATE for the `final` status. A chapter is
 * eligible only when `entries` (parseDecisionsLog's output) contains at least
 * one entry that is BOTH:
 *   1. structurally valid (validateDecisionEntry), and
 *   2. attested by a human: `actor` is EXACTLY the literal string "author",
 *      never a roster slug. docs/formats/decisions.md allows `actor` to be
 *      "author" OR a roster slug (e.g. "fact-checker") for entries in
 *      general, but reaching `final` specifically requires a dated HUMAN
 *      attestation: a roster slug records an agent's editorial judgment, not
 *      the author's human final-pass sign-off `final` represents.
 * and whose `links` field names this exact slug (linksNameChapter), and whose `kind` is either
 * absent (an untyped legacy entry, which keeps working exactly as before) or exactly `final-pass`
 * (ADR-0032, Decision 4). Every other kind, known or not, confers nothing, so a permissions or
 * sensitivity attestation that names a chapter can never promote it.
 *
 * Pure: takes already-parsed entries, touches no filesystem.
 * hooks/post-tool-batch.mjs is the only caller that ever acts on this result;
 * nothing in this module assigns a chapter's status. One-directional by
 * construction: this function only ever answers "may this chapter BE final,"
 * never "should this chapter BECOME final" - promotion is always a human
 * editing progress.json directly, never a hook or CLI write.
 *
 * @param {string} slug
 * @param {ReturnType<typeof parseDecisionsLog>} entries
 * @returns {boolean}
 */
export function isEligibleForFinal(slug, entries) {
  if (!Array.isArray(entries)) return false;
  for (const entry of entries) {
    if (!entry || entry.actor !== 'author') continue;
    if (entry.kind != null && entry.kind !== 'final-pass') continue;
    if (!validateDecisionEntry(entry).valid) continue;
    if (linksNameChapter(entry.links, slug)) return true;
  }
  return false;
}
