// hooks/lib/views/html.mjs
// what-it-is:   the shared view renderer's page shell, escaping helper and drawing primitives
//               (ADR-0035, view renderer)
// what-it-does: turns already-computed values into one self-contained HTML page. The page has
//               no script, a content security policy that blocks every request, ASCII bytes
//               and LF line endings only, and no clock value, so unchanged input renders a
//               byte-identical page. Every book-supplied string goes through escapeHtml; class
//               names come only from the fixed tables below, never from data.
// boundary:     imported lazily by a CLI's `--html` branch, never by a hook (a tree test checks)
//
// Zero dependencies: an installed plugin ships no node_modules/.

/** The content security policy every view carries. It blocks every request and every script. */
export const CSP = "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";

/**
 * Escapes any value for HTML text or a double-quoted attribute value. The five markup
 * characters become entities, every character outside printable ASCII becomes a numeric
 * character reference, and a control character other than tab and newline becomes U+FFFD.
 * null and undefined render as the empty string.
 * @param {unknown} value
 * @returns {string}
 */
export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  let out = '';
  for (const ch of String(value).replace(/\r\n?/g, '\n')) {
    const cp = ch.codePointAt(0);
    if (ch === '&') out += '&amp;';
    else if (ch === '<') out += '&lt;';
    else if (ch === '>') out += '&gt;';
    else if (ch === '"') out += '&quot;';
    else if (ch === "'") out += '&#39;';
    else if (ch === '\n' || ch === '\t') out += ch;
    else if (cp < 0x20 || cp === 0x7f) out += '&#65533;';
    else if (cp > 0x7e) out += '&#' + cp + ';';
    else out += ch;
  }
  return out;
}

/**
 * The tone class for a gate verdict. The class is looked up in a fixed table; any other value,
 * including a hostile one from a gate report, gets `none`.
 */
const VERDICT_TONE = { pass: 'ok', warn: 'warn', block: 'bad', skip: 'none' };
export function verdictTone(verdict) {
  return Object.prototype.hasOwnProperty.call(VERDICT_TONE, verdict) ? VERDICT_TONE[verdict] : 'none';
}

/** Plain number text: the default conversion, which is locale-independent. */
export function num(value) {
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : '-';
}

const STYLE = [
  ':root{color-scheme:light dark;--fg:#1d1d1f;--muted:#5f6368;--bg:#ffffff;--line:#d9d9de;--panel:#f5f5f7;',
  '--ok:#1a7f37;--warn:#9a6700;--bad:#cf222e;--none:#8c959f;--bar:#4c6ef5;}',
  '@media (prefers-color-scheme: dark){:root{--fg:#e6e6e9;--muted:#a1a1aa;--bg:#141416;--line:#34343a;--panel:#1d1d21;',
  '--ok:#3fb950;--warn:#d29922;--bad:#f85149;--none:#6e7681;--bar:#748ffc;}}',
  '*{box-sizing:border-box}',
  'body{margin:0;padding:24px;font:14px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--fg);background:var(--bg)}',
  'h1{font-size:20px;margin:0 0 4px}h2{font-size:16px;margin:24px 0 8px}',
  '.sub{color:var(--muted);margin:0 0 16px}',
  '.tiles{display:flex;flex-wrap:wrap;gap:12px;margin:0 0 16px;padding:0}',
  '.tile{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:8px 12px;min-width:140px}',
  '.tile dt{color:var(--muted);font-size:12px}.tile dd{margin:0;font-size:18px;font-weight:600}',
  'table{border-collapse:collapse;width:100%}',
  'th,td{border-bottom:1px solid var(--line);padding:6px 8px;text-align:left;vertical-align:middle}',
  'th{font-size:12px;color:var(--muted);font-weight:600}',
  'td.n{text-align:right;font-variant-numeric:tabular-nums}',
  '.tag{display:inline-block;border:1px solid currentColor;border-radius:4px;padding:0 6px;font-size:12px}',
  '.ok{color:var(--ok)}.warn{color:var(--warn)}.bad{color:var(--bad)}.none{color:var(--none)}',
  'svg{vertical-align:middle}',
  '.bar-track{fill:var(--line)}.bar-fill{fill:var(--bar)}',
  '.cell-ok{fill:var(--ok)}.cell-warn{fill:var(--warn)}.cell-bad{fill:var(--bad)}.cell-none{fill:var(--none)}',
  '.flag{font-weight:700;color:var(--bad)}',
  '.seg-0{fill:var(--none)}.seg-1{fill:#7c3aed}.seg-2{fill:#a78bfa}.seg-3{fill:#15803d}.seg-4{fill:#86efac}.seg-5{fill:#9ca3af}',
  '.key{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:4px;vertical-align:middle}',
  '.key.seg-1{background:#7c3aed}.key.seg-2{background:#a78bfa}.key.seg-3{background:#15803d}.key.seg-4{background:#86efac}.key.seg-5{background:#9ca3af}',
  '.scroll{overflow-x:auto}.col{fill:var(--panel);stroke:var(--line)}.col-unwritten{stroke-dasharray:4 3}',
  '.lbl{fill:var(--fg);font-size:12px}.lbl-muted{fill:var(--muted);font-size:11px}',
  '.tone-ok{fill:var(--ok)}.tone-warn{fill:var(--warn)}.tone-bad{fill:var(--bad)}.tone-none{fill:var(--muted)}',
  '.arc{stroke-width:2;fill:none}.arc-ok{stroke:var(--ok)}.arc-warn{stroke:var(--warn)}.arc-bad{stroke:var(--bad)}.arc-none{stroke:var(--none)}.arc-dash{stroke-dasharray:6 4}',
  '.due{fill:none;stroke:var(--fg);stroke-width:1.5}',
  '.notice{border:1px solid var(--warn);border-left-width:4px;border-radius:6px;padding:8px 12px;margin:0 0 16px;background:var(--panel)}',
  'ul.legend{list-style:none;padding:0;display:flex;flex-wrap:wrap;gap:16px;margin:0 0 12px}',
  '.foot{color:var(--muted);font-size:12px;margin-top:24px}',
  '@media print{body{padding:0}.tile{border-color:#999}}'
].join('\n');

/**
 * Wraps a body in the page shell. `title` is escaped here; `body` must already be markup built
 * from escaped values.
 * @param {{title: string, body: string}} parts
 * @returns {string}
 */
export function page({ title, body }) {
  const text = [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta http-equiv="Content-Security-Policy" content="' + CSP + '">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<title>' + escapeHtml(title) + '</title>',
    '<style>',
    STYLE,
    '</style>',
    '</head>',
    '<body>',
    body,
    '</body>',
    '</html>',
    ''
  ].join('\n');
  // The shell and every escaped value are ASCII; this guards a primitive that forgot to escape.
  return text.replace(/[^\x00-\x7f]/gu, (ch) => '&#' + ch.codePointAt(0) + ';');
}

/**
 * A horizontal bar: `value` against `max`, with an SVG title carrying the number. A max of 0
 * or less draws an empty track.
 * @returns {string}
 */
export function barSvg(value, max, width = 120) {
  const v = typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : 0;
  const w = max > 0 ? Math.round((Math.min(v, max) / max) * width) : 0;
  return '<svg width="' + width + '" height="10" role="img" aria-label="' + escapeHtml(num(value)) + '">' +
    '<title>' + escapeHtml(num(value)) + '</title>' +
    '<rect class="bar-track" x="0" y="0" width="' + width + '" height="10" rx="2"></rect>' +
    '<rect class="bar-fill" x="0" y="0" width="' + w + '" height="10" rx="2"></rect></svg>';
}

/**
 * One square per gate verdict, oldest first, each with its verdict as a tooltip.
 * @param {Array<string|null>} verdicts
 * @returns {string}
 */
export function verdictStripSvg(verdicts) {
  if (!Array.isArray(verdicts) || verdicts.length === 0) return '-';
  const size = 10, gap = 3;
  const width = verdicts.length * (size + gap) - gap;
  const cells = verdicts.map((v, i) => '<rect class="cell-' + verdictTone(v) + '" x="' + (i * (size + gap)) +
    '" y="0" width="' + size + '" height="' + size + '" rx="2"><title>' + escapeHtml(v || 'no verdict') + '</title></rect>');
  return '<svg width="' + width + '" height="' + size + '" role="img" aria-label="' +
    escapeHtml(verdicts.map((v) => v || 'none').join(', ')) + '">' + cells.join('') + '</svg>';
}

/**
 * A stacked horizontal bar. Each segment names a slot from 1 to 5, which picks its fill from the
 * page style; any other slot draws as slot 0. Each segment carries its label as a tooltip, and the
 * whole bar carries every label as its accessible name.
 * @param {Array<{slot: number, value: number, label: string}>} segments
 * @returns {string}
 */
export function stackedBarSvg(segments, width = 160) {
  const parts = Array.isArray(segments) ? segments.filter((g) => typeof g.value === 'number' && g.value > 0) : [];
  const total = parts.reduce((t, g) => t + g.value, 0);
  const name = parts.map((g) => g.label).join(', ') || 'no words';
  let x = 0;
  let sum = 0;
  const rects = parts.map((g, i) => {
    sum += g.value;
    const end = i === parts.length - 1 ? width : Math.round((sum / total) * width);
    const w = Math.max(0, end - x);
    const slot = Number.isInteger(g.slot) && g.slot >= 1 && g.slot <= 5 ? g.slot : 0;
    const r = '<rect class="seg-' + slot + '" x="' + x + '" y="0" width="' + w + '" height="12"><title>' + escapeHtml(g.label) + '</title></rect>';
    x = end;
    return r;
  });
  return '<svg width="' + width + '" height="12" role="img" aria-label="' + escapeHtml(name) + '">' +
    (rects.length ? rects.join('') : '<rect class="bar-track" x="0" y="0" width="' + width + '" height="12"></rect>') + '</svg>';
}
