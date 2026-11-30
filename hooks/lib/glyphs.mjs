// what-it-is:   the shared glyph tables and glyph builders for the terminal micro-visuals
//               (ADR-0023): a verdict glyph, a drift trend ramp, and a progress bar
// what-it-does: maps a gate verdict to one glyph, maps a run of drift statistics to a sparkline,
//               and draws a filled-over-total bar, each in a Unicode form (the default) or an ASCII
//               form (the --ascii flag). Every non-ASCII glyph is written as a \u escape, so this
//               source file is ASCII.
// why:          bin/ns-status and bin/ns-statusline both draw the same final-chapters bar. One
//               module owns the glyphs and the arithmetic, so the two tools cannot disagree about
//               a glyph or about how a bar rounds. This follows the reason hooks/lib/status-engine.mjs
//               is shared by its hook and its CLI.
// used-by:      hooks/lib/status-engine.mjs, hooks/lib/statusline-engine.mjs
//
// PRESENTATION ONLY: nothing here reads a file or changes a computed value. The glyphs appear in
// human-readable output only; the --json output of bin/ns-status is built before any glyph exists.
//
// DETERMINISM INVARIANT: the choice between Unicode and ASCII is the caller's explicit boolean.
// This module reads no environment variable, no locale, and no terminal capability, because a
// choice that depended on any of them would make the output differ between the Ubuntu and Windows
// CI legs. Arithmetic uses Math.floor and plain comparison only.

const UNICODE = {
  // pass U+25CF BLACK CIRCLE, warn U+25C6 BLACK DIAMOND, block U+2716 HEAVY MULTIPLICATION X,
  // skip U+25CB WHITE CIRCLE.
  verdict: { pass: '\u25CF', warn: '\u25C6', block: '\u2716', skip: '\u25CB', other: '?' },
  // U+2581 LOWER ONE EIGHTH BLOCK up to U+2588 FULL BLOCK.
  ramp: ['\u2581', '\u2582', '\u2583', '\u2584', '\u2585', '\u2586', '\u2587', '\u2588'],
  // U+00B7 MIDDLE DOT: a report that carries no drift statistic.
  noStatistic: '\u00B7',
  // U+25B0 BLACK PARALLELOGRAM filled, U+25B1 WHITE PARALLELOGRAM empty.
  bar: { open: '', filled: '\u25B0', empty: '\u25B1', close: '' },
};

const ASCII = {
  verdict: { pass: '+', warn: '~', block: 'X', skip: 'o', other: '?' },
  // No level is "-": a one-report Trend cell would then read like the board's "-" no-report
  // sentinel.
  ramp: ['_', '.', ':', ';', '=', '+', '*', '#'],
  noStatistic: '?',
  bar: { open: '[', filled: '#', empty: '-', close: ']' },
};

function tableFor(ascii) {
  return ascii ? ASCII : UNICODE;
}

/**
 * The glyph for one gate report's verdict. A verdict outside pass, warn, block, and skip, and a
 * report that could not be read (verdict null), both give the "other" glyph.
 *
 * @param {string|null|undefined} verdict
 * @param {boolean} [ascii]
 * @returns {string}
 */
export function historyGlyph(verdict, ascii = false) {
  const table = tableFor(ascii).verdict;
  if (verdict === 'pass' || verdict === 'warn' || verdict === 'block' || verdict === 'skip') {
    return table[verdict];
  }
  return table.other;
}

/**
 * The ramp level, 0 through 7, for one report's drift statistic, or null when the report has no
 * statistic. A report with a usable threshold (a number above zero) is scaled against its own
 * threshold. A report without one is scaled against the largest statistic in its chapter's row,
 * and against nothing (ratio 0) when that largest statistic is 0 or less. The ratio is clamped
 * to the range 0 through 1, then mapped with floor(ratio * 8), capped at 7.
 *
 * @param {number|null} statistic
 * @param {number|null} threshold
 * @param {number} rowMax - the largest statistic among the chapter's reports
 * @returns {number|null}
 */
export function trendLevel(statistic, threshold, rowMax) {
  if (typeof statistic !== 'number' || !Number.isFinite(statistic)) return null;
  let ratio;
  if (typeof threshold === 'number' && Number.isFinite(threshold) && threshold > 0) {
    ratio = statistic / threshold;
  } else {
    ratio = rowMax > 0 ? statistic / rowMax : 0;
  }
  if (!(ratio > 0)) ratio = 0;
  if (ratio > 1) ratio = 1;
  return Math.min(7, Math.floor(ratio * 8));
}

/**
 * A drift sparkline: one glyph per report, in the order given (oldest first).
 *
 * @param {Array<{statistic: number|null, threshold: number|null}>} points
 * @param {boolean} [ascii]
 * @returns {string}
 */
export function trendGlyphs(points, ascii = false) {
  const table = tableFor(ascii);
  let rowMax = 0;
  for (const point of points) {
    if (typeof point.statistic === 'number' && Number.isFinite(point.statistic) && point.statistic > rowMax) {
      rowMax = point.statistic;
    }
  }
  let out = '';
  for (const point of points) {
    const level = trendLevel(point.statistic, point.threshold, rowMax);
    out += level === null ? table.noStatistic : table.ramp[level];
  }
  return out;
}

/**
 * Whether `done` and `total` are counts a progress bar can draw: both finite integers, `done` at
 * least 0, `total` above 0. Both callers (the Markdown board's Final line and the status line's
 * final segment) gate on this one predicate, so they accept and reject the same inputs.
 *
 * @param {unknown} done
 * @param {unknown} total
 * @returns {boolean}
 */
export function isBarCount(done, total) {
  return Number.isInteger(done) && done >= 0 && Number.isInteger(total) && total > 0;
}

/**
 * A progress bar. When `total` is at most `maxWidth`, the bar has one cell per unit of `total`.
 * Otherwise it has `maxWidth` cells and floor((done / total) * maxWidth) of them are filled. The
 * division comes first so a huge `done` and `total` (for example 2e307 of 1e308) cannot overflow
 * the product to Infinity and draw a full bar. A `done` below 0 or above the bar's width is
 * clamped. The ASCII form is wrapped in brackets. Callers check isBarCount first.
 *
 * @param {number} done
 * @param {number} total - above zero
 * @param {number} maxWidth
 * @param {boolean} [ascii]
 * @returns {string}
 */
export function progressBar(done, total, maxWidth, ascii = false) {
  const bar = tableFor(ascii).bar;
  const width = total <= maxWidth ? Math.floor(total) : maxWidth;
  const rawFilled = total <= maxWidth ? Math.floor(done) : Math.floor((done / total) * maxWidth);
  const filled = Math.max(0, Math.min(width, rawFilled));
  return bar.open + bar.filled.repeat(filled) + bar.empty.repeat(width - filled) + bar.close;
}
