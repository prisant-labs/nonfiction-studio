// hooks/lib/views/promise-map.mjs
// what-it-is:   the promise map view (OPP-V06, structure and arc map; ADR-0035, view renderer;
//               ADR-0033, promise ledger)
// what-it-does: draws the result `ns-claims --promises --json` prints as one HTML page: tiles for
//               the counts, then a map with one column per chapter in book order and one lane per
//               promise. Each lane shows where the promise is made (a circle), where it is paid (a
//               square) and the chapter it is due in (a diamond), joined by a line that is solid
//               when the promise is paid and dashed when it is not. Every lane states its state in
//               text, so the map reads without color. A table and the findings follow.
// boundary:     loaded only by bin/ns-claims's `--promises --html` branch; pure, no filesystem
//               access. The chapter axis (each chapter's file and whether it counts as written) is
//               passed in by the CLI from the same inputs the engine evaluated.

import { escapeHtml, page, num } from './html.mjs';

/** Each state's tone and line style. Any other value draws as `other`. */
const STATE_VIEW = {
  paid: { tone: 'ok', dashed: false },
  unpaid: { tone: 'bad', dashed: true },
  pending: { tone: 'none', dashed: true },
  unanchored: { tone: 'warn', dashed: true },
  withdrawn: { tone: 'none', dashed: true },
  invalid: { tone: 'warn', dashed: true }
};
function stateKey(state) {
  return Object.prototype.hasOwnProperty.call(STATE_VIEW, state) ? state : 'other';
}
function stateView(state) {
  return STATE_VIEW[stateKey(state)] || { tone: 'none', dashed: true };
}

const LABEL_W = 260;
const COL_W = 120;
const HEAD_H = 52;
const LANE_H = 34;

/** Cuts a raw string to n characters, with a trailing "..." when cut. Escape the result after. */
function cut(value, n) {
  const s = String(value == null ? '' : value);
  return s.length > n ? s.slice(0, n - 3) + '...' : s;
}
function baseName(file) {
  const s = String(file == null ? '' : file);
  const name = s.split('/').pop();
  return name.endsWith('.md') ? name.slice(0, -3) : name;
}
function at(pos) {
  return pos && pos.file ? pos.file + ':' + pos.line : '-';
}

/**
 * @param {{findings?: object[], promises?: object[], counts?: object}} result - what
 *   `ns-claims --promises --json` prints (its findings, promises and counts)
 * @param {{chapters?: Array<{file: string, written: boolean}>, bookTitle?: string|null}} [options]
 * @returns {string} the whole page
 */
export function renderPromiseMapHtml(result, options = {}) {
  const promises = Array.isArray(result.promises) ? result.promises : [];
  const findings = Array.isArray(result.findings) ? result.findings : [];
  const counts = result.counts || {};
  const chapters = Array.isArray(options.chapters) ? options.chapters.filter((c) => c && typeof c.file === 'string') : [];
  const bookTitle = typeof options.bookTitle === 'string' && options.bookTitle !== '' ? options.bookTitle : null;

  // The chapter axis, plus one "no file" column when a promise is due in a chapter that has none.
  const columns = chapters.map((c) => ({ file: c.file, label: baseName(c.file), written: !!c.written, missing: false }));
  const index = new Map(columns.map((c, i) => [c.file, i]));
  const needsMissing = promises.some((p) => p.due && !p.dueFile);
  if (needsMissing) columns.push({ file: null, label: 'no file', written: false, missing: true });
  const missingCol = needsMissing ? columns.length - 1 : -1;
  const cx = (i) => LABEL_W + i * COL_W + COL_W / 2;
  const colOf = (file) => (index.has(file) ? index.get(file) : -1);

  const width = LABEL_W + Math.max(columns.length, 1) * COL_W + 16;
  const height = HEAD_H + Math.max(promises.length, 1) * LANE_H + 12;

  const svg = [];
  svg.push('<svg width="' + width + '" height="' + height + '" role="img" aria-label="Promise map: ' +
    promises.length + ' promise(s) across ' + chapters.length + ' chapter(s)">');
  columns.forEach((c, i) => {
    const x = LABEL_W + i * COL_W + 4;
    const cls = 'col' + (c.written ? '' : ' col-unwritten');
    svg.push('<g data-chapter="' + escapeHtml(c.file || 'no-file') + '">' +
      '<title>' + escapeHtml(c.missing ? 'a due chapter with no file' : c.file) + '</title>' +
      '<rect class="' + cls + '" x="' + x + '" y="4" width="' + (COL_W - 8) + '" height="' + (height - 8) + '" rx="6"></rect>' +
      '<text class="lbl" x="' + cx(i) + '" y="22" text-anchor="middle">' + escapeHtml(cut(c.label, 16)) + '</text>' +
      (c.written || c.missing ? '' : '<text class="lbl-muted" x="' + cx(i) + '" y="38" text-anchor="middle">not written</text>') +
      '</g>');
  });

  promises.forEach((p, k) => {
    const y = HEAD_H + k * LANE_H + LANE_H / 2;
    const view = stateView(p.state);
    const parts = [];
    parts.push('<title>' + escapeHtml(p.id + (p.handle ? ' (' + p.handle + ')' : '') + ': ' + p.state) + '</title>');
    parts.push('<text class="lbl" x="8" y="' + (y + 4) + '">' + escapeHtml(cut(p.id + ' ' + (p.handle || ''), 26)) + '</text>');
    parts.push('<text class="lbl tone-' + view.tone + '" x="' + (LABEL_W - 10) + '" y="' + (y + 4) + '" text-anchor="end">' + escapeHtml(p.state) + '</text>');

    const from = p.promiseAt ? colOf(p.promiseAt.file) : -1;
    const paidCols = (Array.isArray(p.paidAt) ? p.paidAt : []).map((a) => colOf(a && a.file)).filter((i) => i >= 0);
    const dueCol = p.dueFile ? colOf(p.dueFile) : (p.due ? missingCol : -1);
    const to = paidCols.length ? Math.max(...paidCols) : dueCol;
    if (from >= 0 && to >= 0 && to !== from) {
      parts.push('<line class="arc arc-' + view.tone + (view.dashed ? ' arc-dash' : '') + '" x1="' + cx(from) + '" y1="' + y +
        '" x2="' + cx(to) + '" y2="' + y + '"></line>');
    }
    if (dueCol >= 0) {
      const d = cx(dueCol);
      parts.push('<polygon class="due" points="' + d + ',' + (y - 8) + ' ' + (d + 8) + ',' + y + ' ' + d + ',' + (y + 8) + ' ' + (d - 8) + ',' + y + '">' +
        '<title>due here</title></polygon>');
    }
    if (from >= 0) {
      parts.push('<circle class="cell-' + view.tone + '" cx="' + cx(from) + '" cy="' + y + '" r="6"><title>' +
        escapeHtml('promised at ' + at(p.promiseAt)) + '</title></circle>');
    }
    for (const a of (Array.isArray(p.paidAt) ? p.paidAt : [])) {
      const i = colOf(a && a.file);
      if (i < 0) continue;
      parts.push('<rect class="cell-ok" x="' + (cx(i) - 6) + '" y="' + (y - 6) + '" width="12" height="12" rx="2"><title>' +
        escapeHtml('paid at ' + at(a)) + '</title></rect>');
    }
    svg.push('<g data-id="' + escapeHtml(p.id) + '" data-state="' + stateKey(p.state) + '">' + parts.join('') + '</g>');
  });
  svg.push('</svg>');

  const tiles = [
    ['Promises', 'count-entries', num(counts.entries)],
    ['Paid', 'count-paid', num(counts.paid)],
    ['Unpaid', 'count-unpaid', num(counts.unpaid)],
    ['Pending', 'count-pending', num(counts.pending)],
    ['Unanchored', 'count-unanchored', num(counts.unanchored)],
    ['Withdrawn', 'count-withdrawn', num(counts.withdrawn)],
    ['Invalid', 'count-invalid', num(counts.invalid)],
    ['Payoff coverage', 'coverage', num(counts.coveragePaid) + ' of ' + num(counts.coverageOf)]
  ].map(([label, field, value]) =>
    '<div class="tile"><dt>' + escapeHtml(label) + '</dt><dd data-field="' + field + '">' + escapeHtml(value) + '</dd></div>');

  const rows = promises.map((p) => {
    const view = stateView(p.state);
    const due = (p.due || '-') + (p.due && !p.dueFile ? ' (no file)' : '');
    const paid = Array.isArray(p.paidAt) && p.paidAt.length ? p.paidAt.map(at).join(', ') : '-';
    return '<tr data-id="' + escapeHtml(p.id) + '">' +
      '<td data-field="id"><code>' + escapeHtml(p.id) + '</code></td>' +
      '<td data-field="handle">' + escapeHtml(p.handle || '') + '</td>' +
      '<td data-field="state"><span class="tag ' + view.tone + '">' + escapeHtml(p.state) + '</span></td>' +
      '<td data-field="due">' + escapeHtml(due) + '</td>' +
      '<td data-field="promised"><code>' + escapeHtml(at(p.promiseAt)) + '</code></td>' +
      '<td data-field="paid"><code>' + escapeHtml(paid) + '</code></td>' +
      '</tr>';
  });

  const body = [];
  body.push('<h1>' + (bookTitle ? escapeHtml(bookTitle) + ' - promise map' : 'Promise map') + '</h1>');
  body.push('<p class="sub">Drawn by <code>ns-claims --promises --html</code> from the promise ledger and the anchors in the chapters. ' +
    'Every number below is a field of <code>ns-claims --promises --json</code>.</p>');
  body.push('<dl class="tiles">' + tiles.join('') + '</dl>');
  body.push('<h2>Map</h2>');
  body.push('<p class="sub">A circle marks where a promise is made, a square where it is paid, and a diamond the chapter it is due in. ' +
    'A solid line is a paid promise; a dashed line is one not paid yet. Each lane names its state.</p>');
  body.push('<div class="scroll">' + svg.join('\n') + '</div>');
  body.push('<h2>Promises</h2>');
  body.push('<table>\n<thead><tr><th>ID</th><th>Handle</th><th>State</th><th>Due</th><th>Promised at</th><th>Paid at</th></tr></thead>\n<tbody>\n' +
    rows.join('\n') + '\n</tbody>\n</table>');
  body.push('<h2>Findings</h2>');
  body.push(findings.length
    ? '<ul>' + findings.map((f) => '<li data-field="finding"><code>' + escapeHtml(f.file + ':' + f.line) + '</code> [' +
      escapeHtml(f.type) + '] ' + escapeHtml(f.detail) + '</li>').join('') + '</ul>'
    : '<p>No findings.</p>');
  body.push('<p class="foot">Paid is worked out from where the anchors sit in book order; the ledger never stores it. ' +
    'A chapter counts as written at 200 words, so a promise due in a shorter chapter is pending, not unpaid. ' +
    'The map shows where anchors are, not whether a passage truly delivers. This page is a snapshot: run the command again to redraw it.</p>');

  return page({ title: (bookTitle ? bookTitle + ' - ' : '') + 'Promise map', body: body.join('\n') });
}
