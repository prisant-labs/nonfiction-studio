// tests/engines/statusline-visuals.test.mjs
// what-it-is:   tests for the terminal micro-visuals in ns-statusline (ADR-0023)
// what-it-does: proves the one added segment, "final <bar> <chapters_final>/<chapters_total>", sits
//               right after the words segment, appears only for well-formed integer totals, and
//               degrades alone when the totals are malformed; and proves --ascii (with or without
//               --subagent) emits ASCII glyphs and the three-period promise truncation marker.
//               The statusline still always exits 0 and never writes to stderr.
// runner:       node --test tests/engines/statusline-visuals.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, cpSync, mkdtempSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import os from 'node:os';

import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';

import { renderStatusLine, deriveGateInfo, buildSubagentLines, buildMainStatusLine } from '../../hooks/lib/statusline-engine.mjs';
import { adoptFixture } from '../lib/adopted-books.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(__dirname, '..', '..');
const BIN = join(REPO_ROOT, 'bin', 'ns-statusline');
const SAMPLE = join(REPO_ROOT, 'examples', 'sample-book');

function withClone(fn) {
  const dir = mkdtempSync(join(os.tmpdir(), 'ns-statusline-visuals-'));
  cpSync(SAMPLE, dir, { recursive: true });
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function setTotals(dir, patch) {
  const p = join(dir, '_nonfiction-studio', 'progress.json');
  const progress = JSON.parse(readFileSync(p, 'utf8'));
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) delete progress.totals[k];
    else progress.totals[k] = v;
  }
  writeFileSync(p, JSON.stringify(progress, null, 2), 'utf8');
}

function setPromise(dir, promise) {
  const p = join(dir, '_nonfiction-studio', 'progress.json');
  const progress = JSON.parse(readFileSync(p, 'utf8'));
  progress.chapters[0].promise = promise;
  writeFileSync(p, JSON.stringify(progress, null, 2), 'utf8');
}

function statusline(dir, args = []) {
  return spawnSync(process.execPath, [BIN, ...args], {
    cwd: os.tmpdir(),
    input: JSON.stringify({ cwd: dir }),
    encoding: 'utf8',
    env: process.env,
  });
}

function segments(result) {
  assert.equal(result.status, 0, 'stderr: ' + result.stderr);
  assert.equal(result.stderr, '');
  return result.stdout.split(' | ');
}

// ---- the segment --------------------------------------------------------------------------

test('segment: "final <bar> <final>/<total>" sits directly after the words segment (ascii)', () => {
  withClone((dir) => {
    const segs = segments(statusline(dir, ['--ascii']));
    const words = segs.findIndex((s) => /^\d+w$/.test(s));
    assert.ok(words >= 0, 'words segment present; got: ' + segs.join(' | '));
    assert.equal(segs[words + 1], 'final [------] 0/6');
    assert.equal(segs[words + 2], 'claims:0');
  });
});

test('segment: Unicode glyphs by default, written as the named code points', () => {
  withClone((dir) => {
    setTotals(dir, { chapters_final: 2, chapters_total: 6 });
    const segs = segments(statusline(dir));
    assert.ok(segs.includes('final \u25B0\u25B0\u25B1\u25B1\u25B1\u25B1 2/6'), 'got: ' + segs.join(' | '));
  });
});

test('segment: a total over 10 is drawn with 10 cells, filled rounded down', () => {
  withClone((dir) => {
    setTotals(dir, { chapters_final: 10, chapters_total: 25 });
    assert.ok(segments(statusline(dir, ['--ascii'])).includes('final [####------] 10/25'));
    setTotals(dir, { chapters_final: 10, chapters_total: 10 });
    assert.ok(segments(statusline(dir, ['--ascii'])).includes('final [##########] 10/10'));
    setTotals(dir, { chapters_final: 3, chapters_total: 10 });
    assert.ok(segments(statusline(dir, ['--ascii'])).includes('final [###-------] 3/10'));
  });
});

test('segment: absent when chapters_total is missing, zero, negative, fractional, or not a number', () => {
  withClone((dir) => {
    for (const total of [undefined, 0, -3, 2.5, '6', null, true]) {
      setTotals(dir, { chapters_final: 1, chapters_total: total });
      const segs = segments(statusline(dir, ['--ascii']));
      assert.ok(!segs.some((s) => s.startsWith('final ')), 'total ' + String(total) + '; got: ' + segs.join(' | '));
      // The other segments are untouched by a malformed totals field.
      assert.ok(segs.includes('claims:0'), 'claims segment survives; got: ' + segs.join(' | '));
      assert.ok(segs.some((s) => /^\d+w$/.test(s)), 'words segment survives; got: ' + segs.join(' | '));
    }
  });
});

test('segment: absent when chapters_final is missing, negative, fractional, or not a number', () => {
  withClone((dir) => {
    for (const final of [undefined, -1, 1.5, '1', null]) {
      setTotals(dir, { chapters_final: final, chapters_total: 6 });
      const segs = segments(statusline(dir, ['--ascii']));
      assert.ok(!segs.some((s) => s.startsWith('final ')), 'final ' + String(final) + '; got: ' + segs.join(' | '));
      assert.ok(segs.includes('claims:0'));
    }
  });
});

test('segment: renderStatusLine omits it for a non-object totals value and never throws', () => {
  for (const totals of [null, 'x', 7, [], { chapters_final: 1 }, { chapters_total: 4 }]) {
    let line;
    assert.doesNotThrow(() => {
      line = renderStatusLine({ progress: { chapters: [], totals }, ascii: true });
    });
    assert.ok(!String(line).includes('final '), 'totals ' + JSON.stringify(totals) + '; got: ' + line);
  }
});

test('segment: renderStatusLine draws it for well-formed totals', () => {
  const line = renderStatusLine({
    progress: { chapters: [], totals: { word_count: 100, chapters_final: 1, chapters_total: 4, open_claim_count: 0 } },
    ascii: true,
  });
  assert.equal(line, '100w | final [#---] 1/4 | claims:0');
});

// ---- --ascii ------------------------------------------------------------------------------

test('--ascii: a long promise is truncated with three periods and no non-ASCII byte appears', () => {
  withClone((dir) => {
    setPromise(dir, 'the reader learns to listen before speaking and then keeps listening for a long while after');
    const result = statusline(dir, ['--ascii']);
    assert.equal(result.status, 0, 'stderr: ' + result.stderr);
    assert.ok(result.stdout.includes('...'), 'got: ' + result.stdout);
    assert.ok(!result.stdout.includes('\u2026'));
    assert.ok(Buffer.from(result.stdout, 'utf8').every((b) => b <= 0x7f), 'ASCII only; got: ' + result.stdout);
  });
});

test('default: a long promise is still truncated with U+2026, never three periods', () => {
  withClone((dir) => {
    setPromise(dir, 'the reader learns to listen before speaking and then keeps listening for a long while after');
    const result = statusline(dir, []);
    assert.equal(result.status, 0, 'stderr: ' + result.stderr);
    assert.ok(result.stdout.includes('\u2026"'), 'got: ' + result.stdout);
    assert.ok(!result.stdout.includes('..."'));
  });
});

test('--ascii: an ASCII-only book renders a line with no byte above 0x7F', () => {
  withClone((dir) => {
    const result = statusline(dir, ['--ascii']);
    assert.equal(result.status, 0, 'stderr: ' + result.stderr);
    assert.ok(result.stdout.length > 0);
    assert.ok(Buffer.from(result.stdout, 'utf8').every((b) => b <= 0x7f));
  });
});

test('--ascii with --subagent is accepted: exit 0, no stderr, the row is unchanged', () => {
  withClone((dir) => {
    const event = { columns: 80, tasks: [{ id: 't1', type: 'nonfiction-studio:drafting-partner', cwd: dir }] };
    const run = (args) => spawnSync(process.execPath, [BIN, ...args], {
      cwd: os.tmpdir(), input: JSON.stringify(event), encoding: 'utf8', env: process.env,
    });
    const plain = run(['--subagent']);
    const ascii = run(['--subagent', '--ascii']);
    const reversed = run(['--ascii', '--subagent']);
    for (const r of [plain, ascii, reversed]) {
      assert.equal(r.status, 0);
      assert.equal(r.stderr, '');
    }
    assert.ok(plain.stdout.length > 0, 'precondition: an owned task yields a row');
    assert.equal(ascii.stdout, plain.stdout);
    assert.equal(reversed.stdout, plain.stdout);
  });
});

test('--ascii outside a book project: exit 0, empty stdout, empty stderr', () => {
  const bare = mkdtempSync(join(os.tmpdir(), 'ns-statusline-visuals-bare-'));
  try {
    const result = statusline(bare, ['--ascii']);
    assert.equal(result.status, 0);
    assert.equal(result.stdout, '');
    assert.equal(result.stderr, '');
  } finally {
    rmSync(bare, { recursive: true, force: true });
  }
});

test('two runs over unchanged state are byte-identical', () => {
  withClone((dir) => {
    assert.equal(statusline(dir, ['--ascii']).stdout, statusline(dir, ['--ascii']).stdout);
    assert.equal(statusline(dir, []).stdout, statusline(dir, []).stdout);
  });
});

// ---- review findings: per-segment gate degradation, and the read count -----------------------

test('degradation: a non-string top-level verdict drops only the gate segment, not a valid drift band', () => {
  const lastGate = { verdict: 17, checks: [{ check: 'stylometry', verdict: 'pass' }] };
  assert.deepEqual(deriveGateInfo(lastGate), { gateToken: null, driftBand: 'pass' });
  const line = renderStatusLine({ meta: { book_title: 'T' }, progress: null, config: null, lastGate });
  assert.equal(line, 'T | drift:pass');
  assert.ok(!line.includes('gate:'));
});

test('degradation: a valid verdict with no stylometry entry still gives the gate segment alone', () => {
  assert.deepEqual(deriveGateInfo({ verdict: 'block', checks: [] }), { gateToken: 'BLOCK', driftBand: null });
  assert.deepEqual(deriveGateInfo({ verdict: '', checks: [{ check: 'stylometry', verdict: 'warn' }] }), { gateToken: null, driftBand: 'warn' });
  assert.deepEqual(deriveGateInfo(null), { gateToken: null, driftBand: null });
});

test('degradation: the subagent row for a non-string verdict carries no gate token and still renders', () => {
  withClone((dir) => {
    const p = join(dir, '_nonfiction-studio', 'gate', 'last-gate.json');
    writeFileSync(p, JSON.stringify({ verdict: 17, checks: [{ check: 'stylometry', verdict: 'pass' }] }), 'utf8');
    const event = { columns: 80, tasks: [{ id: 't1', type: 'nonfiction-studio:drafting-partner', cwd: dir }] };
    const lines = buildSubagentLines(event);
    assert.equal(lines.length, 1);
    assert.ok(!JSON.parse(lines[0]).content.includes('gate:'), lines[0]);
  });
});

function countPointerReads(fn) {
  const original = fs.readFileSync;
  let reads = 0;
  fs.readFileSync = function patched(path, ...rest) {
    if (typeof path === 'string' && path.endsWith('nonfiction-studio.json')) reads += 1;
    return original.call(this, path, ...rest);
  };
  syncBuiltinESMExports();
  try {
    fn();
  } finally {
    fs.readFileSync = original;
    syncBuiltinESMExports();
  }
  return reads;
}

test('reads: the status line computes the state directory once; an adopted book reads its pointer only during root discovery', () => {
  const root = adoptFixture('statusline-reads');
  try {
    let line = '';
    const reads = countPointerReads(() => { line = buildMainStatusLine({ cwd: root }); });
    assert.ok(line.length > 0, 'precondition: the adopted book renders a line');
    // Root discovery reads the pointer twice (the adoption probe, then the full pointer parse).
    // The status line itself adds none: it reuses the state directory discovery already resolved.
    assert.equal(reads, 2, 'pointer reads');
  } finally {
    rmSync(dirname(root), { recursive: true, force: true });
  }
});

test('reads: a book with no pointer file reads no pointer', () => {
  withClone((dir) => {
    const reads = countPointerReads(() => { buildMainStatusLine({ cwd: dir }); });
    assert.equal(reads, 0);
  });
});

test('reads: a standard-layout book that has a pointer file reads it once, during root discovery', () => {
  withClone((dir) => {
    writeFileSync(join(dir, 'nonfiction-studio.json'), JSON.stringify({ state_dir: '_nonfiction-studio' }), 'utf8');
    let line = '';
    const reads = countPointerReads(() => { line = buildMainStatusLine({ cwd: dir }); });
    assert.ok(line.length > 0, 'precondition: the book renders a line');
    assert.equal(reads, 1);
  });
});
