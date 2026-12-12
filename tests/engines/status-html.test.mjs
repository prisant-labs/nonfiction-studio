// tests/engines/status-html.test.mjs
// what-it-is:   tests for the book board view, `ns-status --html` (ADR-0035, view renderer)
// what-it-does: runs bin/ns-status on temp clones of the sample book and checks the page
//               contract: a strict content security policy, no script, no URL, ASCII and LF
//               only, byte-identical across runs, every number equal to `ns-status --json`,
//               and every book-supplied string escaped, including hostile chapter titles,
//               statuses and gate verdicts. A tree test keeps the renderer out of every hook.
// runner:       node --test "tests/engines/*.test.mjs"

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, rmSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { CSP, escapeHtml } from '../../hooks/lib/views/html.mjs';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const REPO_ROOT = resolve(__dirname, '..', '..');
const NS_STATUS = join(REPO_ROOT, 'bin', 'ns-status');
const SAMPLE_BOOK = join(REPO_ROOT, 'examples', 'sample-book');
const STATE = '_nonfiction-studio';

let counter = 0;
function cloneSample(label) {
  const dir = join(tmpdir(), 'ns-board-' + label + '-' + process.pid + '-' + (counter++));
  rmSync(dir, { recursive: true, force: true });
  cpSync(SAMPLE_BOOK, dir, { recursive: true });
  return dir;
}

function status(root, ...args) {
  return spawnSync(process.execPath, [NS_STATUS, '--project=' + root, ...args], { encoding: 'utf8' });
}

function html(root) {
  const r = status(root, '--html');
  assert.equal(r.status, 0, 'ns-status --html exit: ' + r.stderr);
  return r.stdout;
}

function editProgress(root, fn) {
  const p = join(root, STATE, 'progress.json');
  const progress = JSON.parse(readFileSync(p, 'utf8'));
  fn(progress);
  writeFileSync(p, JSON.stringify(progress, null, 2) + '\n');
}

/** The text of every `<td data-field="...">` cell in the row for one slug. */
function rowCells(page, slug) {
  const start = page.indexOf('<tr data-slug="' + escapeHtml(slug) + '"');
  assert.ok(start >= 0, 'a row for ' + slug);
  const row = page.slice(start, page.indexOf('</tr>', start));
  const cells = {};
  for (const m of row.matchAll(/<td data-field="([a-z-]+)"[^>]*>([\s\S]*?)<\/td>/g)) {
    cells[m[1]] = m[2].replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  return cells;
}

const HOSTILE = '<script>alert(1)</script>"><svg onload=alert(2)> & \'x\'';

test('page contract: CSP, no script, no URL, ASCII and LF only', () => {
  const page = html(cloneSample('contract'));
  assert.ok(page.startsWith('<!DOCTYPE html>\n'), 'starts with the doctype');
  assert.ok(page.includes('<meta http-equiv="Content-Security-Policy" content="' + CSP + '">'), 'carries the CSP');
  assert.equal(CSP, "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'");
  assert.doesNotMatch(page, /<script/i, 'no script element');
  assert.doesNotMatch(page, /\son[a-z]+\s*=/i, 'no event-handler attribute');
  assert.doesNotMatch(page, /https?:/i, 'no URL of any kind');
  assert.doesNotMatch(page, /[^\x00-\x7f]/, 'ASCII bytes only');
  assert.doesNotMatch(page, /\r/, 'LF line endings only');
});

test('determinism: two renders of unchanged state are byte-identical', () => {
  const root = cloneSample('determinism');
  assert.equal(html(root), html(root));
});

test('parity: every number on the board equals ns-status --json', () => {
  const root = cloneSample('parity');
  const board = JSON.parse(status(root, '--json').stdout);
  const page = html(root);
  for (const row of board.chapters) {
    const cells = rowCells(page, row.slug);
    assert.equal(cells.words, String(row.wordCount), row.slug + ' words');
    const claims = row.unmarked && row.openClaimCount === 0 ? 'unmarked' : String(row.openClaimCount);
    assert.equal(cells['open-claims'], claims, row.slug + ' open claims');
    assert.equal(cells.drift, typeof row.drift === 'number' ? String(row.drift) : '-', row.slug + ' drift');
    assert.equal(cells.threshold, typeof row.threshold === 'number' ? String(row.threshold) : '-', row.slug + ' threshold');
    assert.equal(cells.gate, row.gate || '-', row.slug + ' gate');
    assert.equal(cells.status, row.status || '-', row.slug + ' status');
  }
  const t = board.totals;
  assert.match(page, new RegExp('<dd data-field="total-words">' + t.wordCount + '</dd>'));
  assert.match(page, new RegExp('<dd data-field="total-open-claims">' + t.openClaimCount + '</dd>'));
  const finalText = t.chaptersTotal !== null ? t.chaptersFinal + ' of ' + t.chaptersTotal : String(t.chaptersFinal);
  assert.match(page, new RegExp('<dd data-field="chapters-final">' + finalText + '</dd>'));
});

test('escaping: a hostile chapter title and status render as inert text', () => {
  const root = cloneSample('hostile-title');
  editProgress(root, (p) => { p.chapters[0].title = HOSTILE; p.chapters[1].status = HOSTILE; });
  const page = html(root);
  assert.doesNotMatch(page, /<script/i);
  assert.doesNotMatch(page, /<svg onload/i);
  assert.ok(page.includes(escapeHtml(HOSTILE)), 'the escaped text is shown');
});

test('escaping: a hostile gate verdict never becomes markup or a class name', () => {
  const root = cloneSample('hostile-verdict');
  const gateDir = join(root, STATE, 'gate');
  const name = readdirSync(gateDir).find((f) => f.startsWith('01-'));
  const report = JSON.parse(readFileSync(join(gateDir, name), 'utf8'));
  report.verdict = 'x" onmouseover="alert(3)';
  writeFileSync(join(gateDir, name), JSON.stringify(report));
  editProgress(root, (p) => { p.chapters[0].last_gate.verdict = report.verdict; });
  const page = html(root);
  // The word may appear as inert text; an attribute needs a real quote after the "=".
  assert.doesNotMatch(page, /onmouseover="/i);
  assert.ok(page.includes(escapeHtml(report.verdict)), 'the verdict is shown escaped');
  for (const m of page.matchAll(/class="([^"]*)"/g)) assert.match(m[1], /^[a-z0-9 -]*$/, 'class from the fixed table: ' + m[1]);
});

test('escaping: a non-ASCII title becomes a numeric character reference', () => {
  const root = cloneSample('nonascii');
  editProgress(root, (p) => { p.chapters[0].title = 'Café — 📖'; });
  const page = html(root);
  assert.ok(page.includes('Caf&#233; &#8212; &#128214;'));
});

test('escapeHtml: the five markup characters and control characters', () => {
  assert.equal(escapeHtml('<a href="x">&\'</a>'), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;');
  assert.equal(escapeHtml('a\u0000b'), 'a&#65533;b');
  // escapeHtml itself converts non-ASCII; page() repeats it only as a second line of defense.
  assert.equal(escapeHtml('café 📖'), 'caf&#233; &#128214;');
  assert.equal(escapeHtml(null), '');
  assert.equal(escapeHtml(42), '42');
});

test('--html with --json exits 2', () => {
  const r = status(cloneSample('both'), '--html', '--json');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /--html/);
});

test('the Markdown board and --json are unchanged by the new option', () => {
  const root = cloneSample('unchanged');
  const md = status(root).stdout;
  assert.ok(md.startsWith('| # | Title | Status |'));
  assert.doesNotMatch(status(root, '--json').stdout, /<html/i);
});

test('no hook imports the view renderer', () => {
  const offenders = [];
  const scan = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) { if (e.name !== 'views') scan(p); continue; }
      if (!e.name.endsWith('.mjs')) continue;
      if (/from\s+['"][^'"]*views\//.test(readFileSync(p, 'utf8'))) offenders.push(p);
    }
  };
  scan(join(REPO_ROOT, 'hooks'));
  assert.deepEqual(offenders, []);
});
