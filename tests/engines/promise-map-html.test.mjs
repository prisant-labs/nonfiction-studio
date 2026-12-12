// tests/engines/promise-map-html.test.mjs
// what-it-is:   tests for the promise map view, `ns-claims --promises --html` (ADR-0035, view
//               renderer; ADR-0033, promise ledger)
// what-it-does: runs bin/ns-claims on temp copies of the two promise fixtures and checks the page:
//               the view contract (CSP, no script, no URL, ASCII, LF, byte-identical), every count
//               and every promise's state, due chapter and anchor positions equal to
//               `ns-claims --promises --json`, the arc of each promise labeled with its state in
//               text, the mode's exit codes, and the option's refusals. A pure-function test feeds
//               the renderer hostile handles, slugs, file names and finding details.
// runner:       node --test "tests/engines/*.test.mjs"

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, rmSync, mkdtempSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { escapeHtml } from '../../hooks/lib/views/html.mjs';
import { renderPromiseMapHtml } from '../../hooks/lib/views/promise-map.mjs';

const REPO = resolve(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const CLAIMS = join(REPO, 'bin', 'ns-claims');
const FIXTURES = join(REPO, 'examples', 'fixtures');

function copyOf(name) {
  const dir = join(mkdtempSync(join(tmpdir(), 'ns-promise-map-')), 'book');
  cpSync(join(FIXTURES, name), dir, { recursive: true });
  return dir;
}
function claims(root, ...args) {
  return spawnSync(process.execPath, [CLAIMS, '--promises', '--project=' + root, ...args], { encoding: 'utf8' });
}
function textOf(html) {
  return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}
function rowCells(page, id) {
  const start = page.indexOf('<tr data-id="' + escapeHtml(id) + '"');
  assert.ok(start >= 0, 'a row for ' + id);
  const row = page.slice(start, page.indexOf('</tr>', start));
  const cells = {};
  for (const m of row.matchAll(/<td data-field="([a-z-]+)"[^>]*>([\s\S]*?)<\/td>/g)) cells[m[1]] = textOf(m[2]);
  return cells;
}
function at(pos) {
  return pos ? pos.file + ':' + pos.line : '-';
}

test('page contract: CSP, no script, no URL, ASCII and LF only, byte-identical', () => {
  const root = copyOf('promise-ledger');
  const page = claims(root, '--html').stdout;
  assert.ok(page.startsWith('<!DOCTYPE html>\n'));
  assert.match(page, /<meta http-equiv="Content-Security-Policy" content="default-src 'none';/);
  assert.doesNotMatch(page, /<script/i);
  assert.doesNotMatch(page, /\son[a-z]+\s*=\s*"/i);
  assert.doesNotMatch(page, /https?:/i);
  assert.doesNotMatch(page, /[^\x00-\x7f]/);
  assert.doesNotMatch(page, /\r/);
  assert.equal(claims(root, '--html').stdout, page, 'byte-identical on a second run');
});

for (const fixture of ['promise-ledger', 'unpaid-promise']) {
  test('parity on ' + fixture + ': every count and every promise equals --json', () => {
    const root = copyOf(fixture);
    const json = JSON.parse(claims(root, '--json').stdout);
    const page = claims(root, '--html').stdout;
    for (const key of ['entries', 'paid', 'unpaid', 'pending', 'unanchored', 'withdrawn', 'invalid']) {
      assert.match(page, new RegExp('<dd data-field="count-' + key + '">' + json.counts[key] + '</dd>'), key);
    }
    assert.match(page, new RegExp('<dd data-field="coverage">' + json.counts.coveragePaid + ' of ' + json.counts.coverageOf + '</dd>'));
    for (const p of json.promises) {
      const cells = rowCells(page, p.id);
      assert.equal(cells.state, p.state, p.id + ' state');
      assert.equal(cells.handle, p.handle || '', p.id + ' handle');
      assert.equal(cells.due, (p.due || '-') + (p.due && !p.dueFile ? ' (no file)' : ''), p.id + ' due');
      assert.equal(cells.promised, at(p.promiseAt), p.id + ' promised at');
      assert.equal(cells.paid, p.paidAt.length ? p.paidAt.map(at).join(', ') : '-', p.id + ' paid at');
      // The arc carries its state as text, so the map reads without color.
      const g = page.indexOf('<g data-id="' + p.id + '" data-state="' + p.state + '"');
      assert.ok(g >= 0, p.id + ' arc group');
      // The visible lane label, not only the tooltip, must name the state.
      const lane = page.slice(g, page.indexOf('</g>', g));
      const label = lane.match(/<text[^>]*text-anchor="end">([^<]*)<\/text>/);
      assert.ok(label && label[1] === escapeHtml(p.state), p.id + ' lane labeled ' + p.state);
    }
    assert.equal((page.match(/<li data-field="finding"/g) || []).length, json.findings.length, 'one item per finding');
  });
}

test('exit codes follow the mode: 0 without findings, 1 with them', () => {
  assert.equal(claims(copyOf('promise-ledger'), '--html').status, 0);
  const planted = claims(copyOf('unpaid-promise'), '--html');
  assert.equal(planted.status, 1);
  assert.ok(planted.stdout.startsWith('<!DOCTYPE html>'), 'the page is still printed');
});

test('--html needs --promises, and cannot be combined with --json', () => {
  const root = copyOf('promise-ledger');
  const alone = spawnSync(process.execPath, [CLAIMS, '--html', '--project=' + root], { encoding: 'utf8' });
  assert.equal(alone.status, 2);
  assert.match(alone.stderr, /--html/);
  const both = claims(root, '--html', '--json');
  assert.equal(both.status, 2);
  assert.match(both.stderr, /--html/);
});

test('escaping: hostile handles, slugs, files and details render as inert text', () => {
  const hostile = '<script>alert(1)</script>"><svg onload=alert(2)>';
  const page = renderPromiseMapHtml({
    findings: [{ file: 'chapters/' + hostile + '.md', line: 3, column: 1, type: 'promise_coverage.unpaid', id: 'PROM-0001', detail: hostile }],
    promises: [{
      id: 'PROM-0001', handle: hostile, due: hostile, status: 'open', state: hostile, line: 4,
      promiseAt: { file: 'chapters/' + hostile + '.md', line: 3, column: 1 }, paidAt: [], dueFile: null
    }],
    counts: { entries: 1, open: 1, paid: 0, unpaid: 1, unanchored: 0, pending: 0, withdrawn: 0, invalid: 0, coveragePaid: 0, coverageOf: 1, coveragePct: 0 }
  }, { chapters: [{ file: 'chapters/' + hostile + '.md', written: true }] });
  assert.doesNotMatch(page, /<script/i);
  assert.doesNotMatch(page, /<svg onload/i);
  assert.ok(page.includes(escapeHtml(hostile)));
  for (const m of page.matchAll(/class="([^"]*)"/g)) assert.match(m[1], /^[a-z0-9 -]*$/, 'class from a fixed table: ' + m[1]);
  for (const m of page.matchAll(/data-state="([^"]*)"/g)) assert.match(m[1], /^[a-z-]*$/, 'state attribute from a fixed table: ' + m[1]);
});

test('the map has a column per chapter in book order, and marks one that is not written', () => {
  const page = renderPromiseMapHtml({ findings: [], promises: [], counts: {} }, {
    chapters: [{ file: 'chapters/01-a.md', written: true }, { file: 'chapters/02-b.md', written: false }]
  });
  const a = page.indexOf('data-chapter="chapters/01-a.md"');
  const b = page.indexOf('data-chapter="chapters/02-b.md"');
  assert.ok(a > 0 && b > a, 'book order');
  assert.ok(textOf(page.slice(b, page.indexOf('</g>', b))).includes('not written'));
});
