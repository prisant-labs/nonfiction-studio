// tests/engines/provenance-html.test.mjs
// what-it-is:   tests for the provenance view, `ns-doctor --provenance --html` (ADR-0035, view
//               renderer; ADR-0032 and ADR-0034, the provenance record)
// what-it-does: builds a provenance record on a temp clone of the sample book through the real
//               hooks, then checks the page: the view contract (CSP, no script, no URL, ASCII,
//               LF, byte-identical), the proxy notice stated verbatim and first, every number
//               equal to `ns-doctor --provenance --json`, and the option's refusals. A pure-
//               function test feeds the renderer hostile paths, gap reasons and orphans.
// runner:       node --test "tests/engines/*.test.mjs"

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, rmSync, readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { escapeHtml } from '../../hooks/lib/views/html.mjs';
import { renderProvenanceHtml, pct } from '../../hooks/lib/views/provenance-view.mjs';
import { CLASSES, PROXY_NOTICE } from '../../hooks/lib/provenance.mjs';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const REPO_ROOT = resolve(__dirname, '..', '..');
const DOCTOR = join(REPO_ROOT, 'bin', 'ns-doctor');
const PRE = join(REPO_ROOT, 'hooks', 'pre-tool-use.mjs');
const POST = join(REPO_ROOT, 'hooks', 'post-tool-batch.mjs');
const SAMPLE_BOOK = join(REPO_ROOT, 'examples', 'sample-book');
const CH01 = '01-listening-before-speaking';

let counter = 0;
function cloneSample(label) {
  const dir = join(tmpdir(), 'ns-provhtml-' + label + '-' + process.pid + '-' + (counter++));
  rmSync(dir, { recursive: true, force: true });
  cpSync(SAMPLE_BOOK, dir, { recursive: true });
  return dir;
}

let idc = 0;
function hook(script, event) {
  const env = { ...process.env };
  delete env.NS_HOOK_TRACE;
  const r = spawnSync(process.execPath, [script], { input: JSON.stringify(event), encoding: 'utf8', env });
  assert.equal(r.status, 0, r.stderr);
}
function aiWrite(root, slug, content) {
  const id = 'toolu_provhtml_' + (idc++);
  const file_path = join(root, 'chapters', slug + '.md');
  hook(PRE, { cwd: root, hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path, content }, tool_use_id: id });
  writeFileSync(file_path, content);
  hook(POST, { cwd: root, hook_event_name: 'PostToolBatch', tool_calls: [{ tool_name: 'Write', tool_input: { file_path, content }, tool_use_id: id, tool_response: 'ok' }] });
}

/** A book with a record: an AI paragraph appended to chapter 1 and an AI-written chapter 3. */
function bookWithRecord(label) {
  const root = cloneSample(label);
  const ch1 = readFileSync(join(root, 'chapters', CH01 + '.md'), 'utf8');
  aiWrite(root, CH01, ch1.replace(/\s*$/, '\n\n') + 'An appended paragraph that the assistant wrote in full, with enough words to count.\n');
  aiWrite(root, '03-new-ground', '# New Ground\n\nA chapter the assistant drafted from the outline, start to finish.\n\nIts second paragraph adds a few more words of the same kind.\n');
  return root;
}

function doctor(root, ...args) {
  return spawnSync(process.execPath, [DOCTOR, '--project=' + root, ...args], { encoding: 'utf8' });
}
function html(root) {
  const r = doctor(root, '--provenance', '--html');
  assert.equal(r.status, 0, 'exit: ' + r.stderr);
  return r.stdout;
}

/** The cell texts of the row whose data-path is `path`. */
function rowCells(page, path) {
  const start = page.indexOf('<tr data-path="' + escapeHtml(path) + '"');
  assert.ok(start >= 0, 'a row for ' + path);
  const row = page.slice(start, page.indexOf('</tr>', start));
  const cells = {};
  for (const m of row.matchAll(/<td data-field="([a-z-]+)"[^>]*>([\s\S]*?)<\/td>/g)) {
    cells[m[1]] = m[2].replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  return cells;
}

test('page contract: CSP, no script, no URL, ASCII and LF only, byte-identical', () => {
  const root = bookWithRecord('contract');
  const page = html(root);
  assert.ok(page.startsWith('<!DOCTYPE html>\n'));
  assert.match(page, /<meta http-equiv="Content-Security-Policy" content="default-src 'none';/);
  assert.doesNotMatch(page, /<script/i);
  assert.doesNotMatch(page, /\son[a-z]+\s*=\s*"/i);
  assert.doesNotMatch(page, /https?:/i);
  assert.doesNotMatch(page, /[^\x00-\x7f]/);
  assert.doesNotMatch(page, /\r/);
  assert.equal(html(root), page, 'byte-identical on a second run');
});

test('the proxy notice is stated verbatim, before any number', () => {
  const page = html(bookWithRecord('notice'));
  const at = page.indexOf(escapeHtml(PROXY_NOTICE));
  assert.ok(at > 0, 'the notice is on the page');
  assert.ok(at < page.indexOf('data-field="w-'), 'the notice comes before the first number');
});

test('parity: every word count and share equals ns-doctor --provenance --json', () => {
  const root = bookWithRecord('parity');
  const summary = JSON.parse(doctor(root, '--provenance', '--json').stdout);
  const page = html(root);
  assert.ok(summary.chapters.length >= 3);
  for (const ch of summary.chapters) {
    const cells = rowCells(page, ch.path);
    assert.equal(cells.words, String(ch.words), ch.path + ' words');
    assert.equal(cells.record, ch.record, ch.path + ' record');
    for (const c of CLASSES) {
      assert.equal(cells['w-' + c], String(ch.by_class[c]), ch.path + ' ' + c + ' words');
      assert.equal(cells['p-' + c], pct(ch.fractions[c]), ch.path + ' ' + c + ' share');
    }
  }
  const book = rowCells(page, 'book');
  assert.equal(book.words, String(summary.book.words));
  for (const c of CLASSES) {
    assert.equal(book['w-' + c], String(summary.book.by_class[c]), 'book ' + c);
    assert.equal(book['p-' + c], pct(summary.book.fractions[c]), 'book share ' + c);
  }
  assert.match(page, new RegExp('<dd data-field="chapters-without-record">' + summary.book.chapters_without_record + '</dd>'));
  assert.match(page, new RegExp('<dd data-field="chapters-with-gaps">' + summary.book.chapters_with_gaps + '</dd>'));
});

test('pct matches the text form of ns-doctor --provenance', () => {
  assert.equal(pct(0), '0%');
  assert.equal(pct(1), '100%');
  assert.equal(pct(0.12345), '12.35%');
  assert.equal(pct(1 / 3), '33.33%');
});

test('a book with no provenance folder says so and shows every word as unknown', () => {
  const root = cloneSample('nofolder');
  const summary = JSON.parse(doctor(root, '--provenance', '--json').stdout);
  assert.equal(summary.folder.present, false);
  const page = html(root);
  assert.match(page, /no records yet/);
  assert.equal(rowCells(page, 'book')['w-unknown'], String(summary.book.words));
});

test('escaping: hostile paths, gap reasons and orphans render as inert text', () => {
  const hostile = '<script>alert(1)</script>"><svg onload=alert(2)>';
  const zero = Object.fromEntries(CLASSES.map((c) => [c, 0]));
  const summary = {
    check: 'provenance', proxy_notice: PROXY_NOTICE,
    folder: { path: '_nonfiction-studio/provenance', present: true },
    book: { words: 3, by_class: { ...zero, ai: 3 }, fractions: { ...zero, ai: 1 }, chapters_without_record: 0, chapters_with_gaps: 1 },
    chapters: [{
      path: 'chapters/' + hostile + '.md', record: hostile, paragraphs: 1, words: 3,
      by_class: { ...zero, ai: 3 }, fractions: { ...zero, ai: 1 }, unrecorded_changes: 0, pending: false,
      gap_count: 1, gaps: [{ reason: hostile }]
    }],
    orphans: ['_nonfiction-studio/provenance/' + hostile + '.json']
  };
  const page = renderProvenanceHtml(summary);
  assert.doesNotMatch(page, /<script/i);
  assert.doesNotMatch(page, /<svg onload/i);
  assert.ok(page.includes(escapeHtml(hostile)));
  for (const m of page.matchAll(/class="([^"]*)"/g)) assert.match(m[1], /^[a-z0-9 -]*$/, 'class from a fixed table: ' + m[1]);
});

test('--html needs --provenance, and cannot be combined with --json', () => {
  const root = cloneSample('refuse');
  const alone = doctor(root, '--html');
  assert.equal(alone.status, 2);
  assert.match(alone.stderr, /--html/);
  const both = doctor(root, '--provenance', '--html', '--json');
  assert.equal(both.status, 2);
  assert.match(both.stderr, /--html/);
});

test('--provenance --html writes nothing to the book', () => {
  const root = bookWithRecord('readonly');
  const before = listing(root);
  html(root);
  assert.deepEqual(listing(root), before);
});

function listing(dir) {
  const out = [];
  const walk = (d) => {
    for (const n of readdirSync(d).sort()) {
      const p = join(d, n);
      const st = statSync(p);
      if (st.isDirectory()) walk(p); else out.push(p + ':' + st.size + ':' + st.mtimeMs);
    }
  };
  walk(dir);
  return out;
}

test('stackedBarSvg: a slot outside 1 to 5 draws as slot 0, never as data', async () => {
  const { stackedBarSvg } = await import('../../hooks/lib/views/html.mjs');
  const svg = stackedBarSvg([{ slot: '1" onload="x', value: 2, label: 'a' }, { slot: 9, value: 1, label: 'b' }, { slot: 3, value: 1, label: '<b>' }]);
  const classes = [...svg.matchAll(/class="([^"]*)"/g)].map((m) => m[1]);
  assert.deepEqual(classes, ['seg-0', 'seg-0', 'seg-3']);
  assert.ok(svg.includes('&lt;b&gt;'));
  assert.match(svg, /width="160" height="12"/);
});
