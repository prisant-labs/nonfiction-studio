// hooks/lib/views/provenance-view.mjs
// what-it-is:   the provenance view (ADR-0035, view renderer; ADR-0032 and ADR-0034, the
//               provenance record)
// what-it-does: draws the summary `ns-doctor --provenance --json` prints as one HTML page: the
//               proxy notice first, then the book's and each chapter's words by class, as numbers
//               and as a stacked bar. Shares use the same rounding as the CLI's text form. It
//               shows no prose: only paths, classes and counts.
// boundary:     loaded only by bin/ns-doctor's `--provenance --html` branch; pure, no filesystem access

import { escapeHtml, page, num, stackedBarSvg } from './html.mjs';

/** The five classes, in the record's order, each with its display label and bar slot. */
const CLASS_VIEW = [
  { key: 'ai', label: 'ai', slot: 1 },
  { key: 'ai-edited-by-author', label: 'ai, author-edited', slot: 2 },
  { key: 'author', label: 'author', slot: 3 },
  { key: 'author-edited-by-ai', label: 'author, ai-edited', slot: 4 },
  { key: 'unknown', label: 'unknown', slot: 5 }
];

/** A fraction as a percentage, rounded as the text form of `ns-doctor --provenance` rounds it. */
export function pct(fraction) {
  return typeof fraction === 'number' && Number.isFinite(fraction) ? (Math.round(fraction * 10000) / 100) + '%' : '-';
}

function classCells(byClass, fractions) {
  return CLASS_VIEW.map((c) =>
    '<td data-field="w-' + c.key + '" class="n">' + num(byClass && byClass[c.key]) + '</td>' +
    '<td data-field="p-' + c.key + '" class="n">' + pct(fractions && fractions[c.key]) + '</td>').join('');
}

function bar(byClass) {
  return stackedBarSvg(CLASS_VIEW.map((c) => {
    const v = byClass && typeof byClass[c.key] === 'number' ? byClass[c.key] : 0;
    return { slot: c.slot, value: v, label: c.label + ': ' + v + ' words' };
  }));
}

/**
 * @param {object} summary - summarizeProvenance()'s result, exactly what `ns-doctor --provenance --json` prints
 * @param {{bookTitle?: string|null}} [options]
 * @returns {string} the whole page
 */
export function renderProvenanceHtml(summary, options = {}) {
  const bookTitle = typeof options.bookTitle === 'string' && options.bookTitle !== '' ? options.bookTitle : null;
  const book = summary.book || {};
  const chapters = Array.isArray(summary.chapters) ? summary.chapters : [];
  const orphans = Array.isArray(summary.orphans) ? summary.orphans : [];
  const folder = summary.folder || {};

  const out = [];
  out.push('<h1>' + (bookTitle ? escapeHtml(bookTitle) + ' - provenance' : 'Provenance') + '</h1>');
  out.push('<p class="sub">Drawn by <code>ns-doctor --provenance --html</code> from the book\'s provenance record. ' +
    'Every number below is a field of <code>ns-doctor --provenance --json</code>.</p>');
  out.push('<div class="notice"><strong>Read this first.</strong> ' + escapeHtml(summary.proxy_notice) + '</div>');
  if (!folder.present) {
    out.push('<p data-field="no-folder">' + escapeHtml(folder.path) +
      ': no records yet; every word counts as unknown. The folder appears at the next session start.</p>');
  }

  out.push('<dl class="tiles">' +
    tile('Words', 'book-words', num(book.words)) +
    tile('Chapters without a record', 'chapters-without-record', num(book.chapters_without_record)) +
    tile('Chapters with gaps', 'chapters-with-gaps', num(book.chapters_with_gaps)) +
    tile('Orphan records', 'orphans', String(orphans.length)) +
    '</dl>');

  out.push('<ul class="legend">' + CLASS_VIEW.map((c) =>
    '<li><span class="key seg-' + c.slot + '"></span>' + escapeHtml(c.label) + '</li>').join('') + '</ul>');

  const head1 = '<tr><th rowspan="2">Chapter</th><th rowspan="2">Record</th><th rowspan="2">Words</th><th rowspan="2">By class</th>' +
    CLASS_VIEW.map((c) => '<th colspan="2">' + escapeHtml(c.label) + '</th>').join('') + '<th rowspan="2">Notes</th></tr>';
  const head2 = '<tr>' + CLASS_VIEW.map(() => '<th>words</th><th>share</th>').join('') + '</tr>';

  const rows = [];
  rows.push('<tr data-path="book">' +
    '<td data-field="path"><strong>Whole book</strong></td><td data-field="record"></td>' +
    '<td data-field="words" class="n">' + num(book.words) + '</td>' +
    '<td data-field="bar">' + bar(book.by_class) + '</td>' +
    classCells(book.by_class, book.fractions) + '<td data-field="notes"></td></tr>');
  for (const ch of chapters) {
    const notes = [];
    if (ch.record === 'absent') notes.push('no record yet');
    if (ch.record === 'unreadable') notes.push('record unreadable: its words count as unknown');
    if (ch.unrecorded_changes) notes.push(ch.unrecorded_changes + ' unrecorded change(s)');
    if (ch.pending) notes.push('write pending');
    if (ch.gap_count) {
      const reasons = Array.isArray(ch.gaps) ? ch.gaps.map((g) => g && g.reason).filter(Boolean) : [];
      notes.push(ch.gap_count + ' gap(s)' + (reasons.length ? ': ' + reasons.join(', ') : ''));
    }
    rows.push('<tr data-path="' + escapeHtml(ch.path) + '">' +
      '<td data-field="path"><code>' + escapeHtml(ch.path) + '</code></td>' +
      '<td data-field="record">' + escapeHtml(ch.record) + '</td>' +
      '<td data-field="words" class="n">' + num(ch.words) + '</td>' +
      '<td data-field="bar">' + bar(ch.by_class) + '</td>' +
      classCells(ch.by_class, ch.fractions) +
      '<td data-field="notes">' + escapeHtml(notes.join('; ')) + '</td></tr>');
  }

  out.push('<h2>Words by class</h2>');
  out.push('<table>\n<thead>' + head1 + head2 + '</thead>\n<tbody>\n' + rows.join('\n') + '\n</tbody>\n</table>');

  if (orphans.length) {
    out.push('<h2>Orphan records</h2>');
    out.push('<p>These records name no chapter file. A renamed or deleted chapter leaves one behind.</p>');
    out.push('<ul>' + orphans.map((o) => '<li><code>' + escapeHtml(o) + '</code></li>').join('') + '</ul>');
  }

  out.push('<p class="foot">"ai" is text the assistant wrote with Claude Code\'s file tools. "ai, author-edited" is such text the author then edited, ' +
    'and "author, ai-edited" is the reverse. "unknown" is text from before the record began, or text a shell command rewrote. ' +
    'Shares are of the words in each row. This page is a snapshot: run the command again to redraw it.</p>');

  return page({ title: (bookTitle ? bookTitle + ' - ' : '') + 'Provenance', body: out.join('\n') });
}

function tile(label, field, value) {
  return '<div class="tile"><dt>' + escapeHtml(label) + '</dt><dd data-field="' + field + '">' + escapeHtml(value) + '</dd></div>';
}
