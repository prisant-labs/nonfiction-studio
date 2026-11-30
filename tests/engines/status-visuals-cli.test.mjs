// tests/engines/status-visuals-cli.test.mjs
// what-it-is:   CLI-level tests for the terminal micro-visuals in bin/ns-status (ADR-0023)
// what-it-does: spawns the real bin/ns-status against temp copies of the sample book and of the
//               status-trend fixture (never in place) to prove: the Trend and History columns and
//               the Final line appear in the Markdown board, --ascii switches every added glyph to
//               ASCII, --json output is byte-identical to golden output captured before the change
//               (with and without --ascii), and repeated runs are byte-identical.
// runner:       node --test tests/engines/status-visuals-cli.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, cpSync, mkdtempSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import os from 'node:os';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(__dirname, '..', '..');
const BIN = join(REPO_ROOT, 'bin', 'ns-status');
const SAMPLE = join(REPO_ROOT, 'examples', 'sample-book');
const TREND = join(__dirname, 'fixtures', 'status-trend');
const GOLDEN_DIR = join(__dirname, 'fixtures', 'status-json-golden');

function clone(sourceDir) {
  const dir = mkdtempSync(join(os.tmpdir(), 'ns-status-visuals-cli-'));
  cpSync(sourceDir, dir, { recursive: true });
  return dir;
}

function run(cwd, args = []) {
  return spawnSync(process.execPath, [BIN, ...args], { cwd, encoding: 'utf8', env: process.env });
}

function golden(name) {
  // Normalize line endings only: the golden file is checked out as LF (.gitattributes), but a
  // contributor's editor may rewrite it.
  return readFileSync(join(GOLDEN_DIR, name), 'utf8').replace(/\r\n/g, '\n');
}

function withClone(source, fn) {
  const dir = clone(source);
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// ---- --json is unchanged ------------------------------------------------------------------

test('--json on the sample book is byte-identical to the output captured before the change', () => {
  withClone(SAMPLE, (dir) => {
    const result = run(dir, ['--json']);
    assert.equal(result.status, 0, 'stderr: ' + result.stderr);
    assert.equal(result.stdout, golden('sample-book.json'));
  });
});

test('--json on the status-trend fixture is byte-identical to the output captured before the change', () => {
  withClone(TREND, (dir) => {
    const result = run(dir, ['--json']);
    assert.equal(result.status, 0, 'stderr: ' + result.stderr);
    assert.equal(result.stdout, golden('status-trend.json'));
  });
});

test('--json --ascii is accepted and changes nothing, in either flag order', () => {
  withClone(TREND, (dir) => {
    const a = run(dir, ['--json', '--ascii']);
    const b = run(dir, ['--ascii', '--json']);
    assert.equal(a.status, 0, 'stderr: ' + a.stderr);
    assert.equal(b.status, 0, 'stderr: ' + b.stderr);
    assert.equal(a.stdout, golden('status-trend.json'));
    assert.equal(b.stdout, golden('status-trend.json'));
  });
  withClone(SAMPLE, (dir) => {
    const result = run(dir, ['--json', '--ascii']);
    assert.equal(result.status, 0, 'stderr: ' + result.stderr);
    assert.equal(result.stdout, golden('sample-book.json'));
  });
});

// ---- Markdown board -----------------------------------------------------------------------

const ASCII_BOARD = [
  '| # | Title | Status | Words | Drift | Threshold | Open Claims | Gate | Trend | History |',
  '|---|---|---|---|---|---|---|---|---|---|',
  '| 01 | Opening Moves | drafted | 640 | - | - | 2 | skip | `:=##??` | `++~X?o` |',
  '| 02 | Second Wind | outlined | 0 | - | - | 0 | - | - | - |',
  '| **Totals** | | | **640** | | | **2** | **0 of 5 final** (whole-book gate: warn) | | |',
  '',
  '5 chapter(s) remaining to final.',
  'Final: [-----] 0 of 5',
  '',
].join('\n');

test('--ascii board for the status-trend fixture: exact columns, glyphs, and Final line', () => {
  withClone(TREND, (dir) => {
    const result = run(dir, ['--ascii']);
    assert.equal(result.status, 0, 'stderr: ' + result.stderr);
    assert.equal(result.stdout, ASCII_BOARD);
  });
});

test('default board uses Unicode glyphs written as the named code points', () => {
  withClone(TREND, (dir) => {
    const result = run(dir, []);
    assert.equal(result.status, 0, 'stderr: ' + result.stderr);
    const lines = result.stdout.split('\n');
    assert.equal(
      lines[2],
      '| 01 | Opening Moves | drafted | 640 | - | - | 2 | skip | `\u2583\u2585\u2588\u2588\u00B7\u00B7` | `\u25CF\u25CF\u25C6\u2716?\u25CB` |',
    );
    assert.equal(lines[7], 'Final: \u25B1\u25B1\u25B1\u25B1\u25B1 0 of 5');
  });
});

test('--ascii output contains no byte above 0x7F for an ASCII-titled fixture', () => {
  withClone(TREND, (dir) => {
    const result = run(dir, ['--ascii']);
    assert.equal(result.status, 0, 'stderr: ' + result.stderr);
    const bytes = Buffer.from(result.stdout, 'utf8');
    assert.ok(bytes.every((b) => b <= 0x7f), 'every byte must be ASCII');
  });
});

test('default output is not pure ASCII (the Unicode glyphs are really emitted as UTF-8)', () => {
  withClone(TREND, (dir) => {
    const bytes = Buffer.from(run(dir, []).stdout, 'utf8');
    assert.ok(bytes.some((b) => b > 0x7f));
  });
});

test('a chapter with no reports shows "-" in both new cells, on the sample book too', () => {
  withClone(SAMPLE, (dir) => {
    const result = run(dir, ['--ascii']);
    assert.equal(result.status, 0, 'stderr: ' + result.stderr);
    const lines = result.stdout.split('\n');
    assert.ok(lines[0].endsWith('| Gate | Trend | History |'), 'got: ' + lines[0]);
    assert.equal(lines[3], '| 02 | Finding Your Network | drafted | 527 | - | - | 0 | - | - | - |');
    // Chapter 01's single committed report is a legacy prose-only pass: one glyph each, and the
    // lone statistic is the row maximum, so its trend level is the top one.
    assert.equal(lines[2], '| 01 | Listening Before Speaking | drafted | 528 | 10.86 | - | 0 | pass | `#` | `+` |');
    assert.equal(lines[7], 'Final: [------] 0 of 6');
  });
});

test('the Final bar for a total over 20 uses 20 cells with filled rounded down', () => {
  withClone(TREND, (dir) => {
    const p = join(dir, '_nonfiction-studio', 'progress.json');
    const progress = JSON.parse(readFileSync(p, 'utf8'));
    progress.totals.chapters_final = 10;
    progress.totals.chapters_total = 30;
    writeFileSync(p, JSON.stringify(progress, null, 2), 'utf8');
    const result = run(dir, ['--ascii']);
    assert.equal(result.status, 0, 'stderr: ' + result.stderr);
    assert.ok(result.stdout.includes('Final: [######--------------] 10 of 30'), 'got:\n' + result.stdout);
  });
});

test('no Final line when progress.json carries no chapters_total', () => {
  withClone(TREND, (dir) => {
    const p = join(dir, '_nonfiction-studio', 'progress.json');
    const progress = JSON.parse(readFileSync(p, 'utf8'));
    delete progress.totals.chapters_total;
    writeFileSync(p, JSON.stringify(progress, null, 2), 'utf8');
    const result = run(dir, ['--ascii']);
    assert.equal(result.status, 0, 'stderr: ' + result.stderr);
    assert.ok(!result.stdout.includes('Final:'), 'got:\n' + result.stdout);
  });
});

test('the history reads every report on disk: a report newer than the rest becomes the last glyph', () => {
  withClone(TREND, (dir) => {
    const report = { version: 2, chapter: '01-opening-moves', ts: '2026-08-09T09:00:00Z', verdict: 'pass', checks: [] };
    writeFileSync(
      join(dir, '_nonfiction-studio', 'gate', '01-opening-moves.20260809T090000Z.json'),
      JSON.stringify(report),
      'utf8',
    );
    const lines = run(dir, ['--ascii']).stdout.split('\n');
    assert.ok(lines[2].endsWith('| `++~X?o+` |'), 'got: ' + lines[2]);
  });
});

test('two runs over unchanged state are byte-identical, with and without --ascii', () => {
  withClone(TREND, (dir) => {
    for (const args of [[], ['--ascii']]) {
      const first = run(dir, args);
      const second = run(dir, args);
      assert.equal(first.status, 0, 'stderr: ' + first.stderr);
      assert.equal(first.stdout, second.stdout);
    }
  });
});
