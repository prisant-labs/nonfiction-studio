// hooks/lib/views/book-board.mjs
// what-it-is:   the book board view (OPP-V02, visual book board; ADR-0035, view renderer)
// what-it-does: draws the object `ns-status --json` prints, plus the gate history the Markdown
//               board already reads, as one HTML page. Every number on the page is a field of
//               that object, so a test compares them one by one. It computes nothing of its own:
//               the word bar scales each chapter against the longest one, which is a drawing of
//               the numbers, not a new number.
// boundary:     loaded only by bin/ns-status's `--html` branch; pure, no filesystem access

import { escapeHtml, page, num, verdictTone, barSvg, verdictStripSvg } from './html.mjs';

/**
 * @param {object} board - computeStatusBoard()'s result, exactly what `ns-status --json` prints
 * @param {{histories?: Map<string, Array<{verdict: string|null}>>, bookTitle?: string|null}} [options]
 * @returns {string} the whole page
 */
export function renderBookBoardHtml(board, options = {}) {
  const histories = options.histories instanceof Map ? options.histories : new Map();
  const bookTitle = typeof options.bookTitle === 'string' && options.bookTitle !== '' ? options.bookTitle : null;
  const chapters = Array.isArray(board.chapters) ? board.chapters : [];
  const totals = board.totals || {};
  const maxWords = chapters.reduce((m, c) => (typeof c.wordCount === 'number' && c.wordCount > m ? c.wordCount : m), 0);

  const finalText = totals.chaptersTotal !== null && totals.chaptersTotal !== undefined
    ? num(totals.chaptersFinal) + ' of ' + num(totals.chaptersTotal)
    : num(totals.chaptersFinal);

  const tiles = [
    tile('Words', 'total-words', num(totals.wordCount)),
    tile('Open claims', 'total-open-claims', num(totals.openClaimCount)),
    tile('Chapters final', 'chapters-final', finalText)
  ];
  if (totals.chaptersRemaining !== null && totals.chaptersRemaining !== undefined) {
    tiles.push(tile('Remaining to final', 'chapters-remaining', num(totals.chaptersRemaining)));
  }
  if (board.wholeBookGate) {
    tiles.push('<div class="tile"><dt>Whole-book gate</dt><dd data-field="whole-book-gate">' +
      tag(board.wholeBookGate) + '</dd></div>');
  }

  const rows = chapters.map((row) => {
    const claims = row.unmarked && row.openClaimCount === 0 ? 'unmarked' : num(row.openClaimCount);
    const history = row.slug !== null && histories.has(row.slug) ? histories.get(row.slug).map((h) => h.verdict) : [];
    const flag = row.highlighted
      ? '<span class="flag" title="drift above its threshold, or a blocking gate">! </span>'
      : '';
    return '<tr data-slug="' + escapeHtml(row.slug || '') + '">' +
      '<td data-field="number">' + flag + escapeHtml(row.number || '') + '</td>' +
      '<td data-field="title">' + escapeHtml(row.title) + '</td>' +
      '<td data-field="status">' + escapeHtml(row.status || '-') + '</td>' +
      '<td data-field="words" class="n">' + num(row.wordCount) + '</td>' +
      '<td data-field="words-bar">' + barSvg(row.wordCount, maxWords) + '</td>' +
      '<td data-field="drift" class="n">' + num(row.drift) + '</td>' +
      '<td data-field="threshold" class="n">' + num(row.threshold) + '</td>' +
      '<td data-field="open-claims" class="n">' + claims + '</td>' +
      '<td data-field="gate">' + (row.gate ? tag(row.gate) : '-') + '</td>' +
      '<td data-field="history">' + verdictStripSvg(history) + '</td>' +
      '</tr>';
  });

  const body = [
    '<h1>' + (bookTitle ? escapeHtml(bookTitle) + ' - book board' : 'Book board') + '</h1>',
    '<p class="sub">Drawn by <code>ns-status --html</code> from the book\'s own files. Every number below is a field of <code>ns-status --json</code>.</p>',
    '<dl class="tiles">' + tiles.join('') + '</dl>',
    '<h2>Chapters</h2>',
    '<table>',
    '<thead><tr><th>#</th><th>Title</th><th>Status</th><th>Words</th><th></th><th>Drift</th><th>Threshold</th><th>Open claims</th><th>Gate</th><th>Gate history</th></tr></thead>',
    '<tbody>',
    rows.join('\n'),
    '</tbody>',
    '</table>',
    '<p class="foot">"!" marks a chapter whose drift is above its own threshold, or whose latest gate blocked. ' +
      'Drift and threshold come from the chapter\'s latest gate report; "-" means that report has no value. ' +
      'Gate history shows one square per gate report, oldest first, with its verdict as a tooltip. ' +
      'This page is a snapshot: run the command again to redraw it.</p>'
  ].join('\n');

  return page({ title: (bookTitle ? bookTitle + ' - ' : '') + 'Book board', body });
}

function tile(label, field, value) {
  return '<div class="tile"><dt>' + escapeHtml(label) + '</dt><dd data-field="' + field + '">' + escapeHtml(value) + '</dd></div>';
}

/** A verdict as a text label in its tone; the tone class comes from the fixed table. */
function tag(verdict) {
  return '<span class="tag ' + verdictTone(verdict) + '">' + escapeHtml(verdict) + '</span>';
}
