// tests/engines/status-visuals.test.mjs
// what-it-is:   unit tests for the terminal micro-visuals (ADR-0023): hooks/lib/glyphs.mjs and the
//               history/render additions in hooks/lib/status-engine.mjs
// what-it-does: exercises the glyph tables, the trend level rule, the progress bar, the per-chapter
//               gate history collector, and the Markdown renderer's Trend and History columns and
//               Final line against synthetic objects and against the committed status-trend fixture
// runner:       node --test tests/engines/status-visuals.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, cpSync, rmSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

import * as glyphs from '../../hooks/lib/glyphs.mjs';
import * as engine from '../../hooks/lib/status-engine.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const FIXTURE = join(__dirname, 'fixtures', 'status-trend');

const cleanupDirs = [];
function cloneFixture() {
  const dir = mkdtempSync(join(tmpdir(), 'ns-status-visuals-'));
  cleanupDirs.push(dir);
  cpSync(FIXTURE, dir, { recursive: true });
  return dir;
}
test.after(() => {
  for (const dir of cleanupDirs) rmSync(dir, { recursive: true, force: true });
});

// ---- glyph tables -------------------------------------------------------------------------

test('historyGlyph: Unicode verdict glyphs are the named code points', () => {
  assert.equal(glyphs.historyGlyph('pass', false), '\u25CF');
  assert.equal(glyphs.historyGlyph('warn', false), '\u25C6');
  assert.equal(glyphs.historyGlyph('block', false), '\u2716');
  assert.equal(glyphs.historyGlyph('skip', false), '\u25CB');
  assert.equal(glyphs.historyGlyph('mystery', false), '?');
  assert.equal(glyphs.historyGlyph(null, false), '?');
});

test('historyGlyph: ASCII verdict glyphs', () => {
  assert.equal(glyphs.historyGlyph('pass', true), '+');
  assert.equal(glyphs.historyGlyph('warn', true), '~');
  assert.equal(glyphs.historyGlyph('block', true), 'X');
  assert.equal(glyphs.historyGlyph('skip', true), 'o');
  assert.equal(glyphs.historyGlyph('mystery', true), '?');
  assert.equal(glyphs.historyGlyph(undefined, true), '?');
});

test('trendGlyphs: a threshold scales that report\'s own statistic (statistic over threshold)', () => {
  // 2/4 = 0.5 -> level 4; 1/4 = 0.25 -> level 2; 0/4 -> level 0.
  assert.equal(glyphs.trendGlyphs([{ statistic: 2, threshold: 4 }], true), '=');
  assert.equal(glyphs.trendGlyphs([{ statistic: 1, threshold: 4 }], true), ':');
  assert.equal(glyphs.trendGlyphs([{ statistic: 0, threshold: 4 }], true), '_');
  assert.equal(glyphs.trendGlyphs([{ statistic: 2, threshold: 4 }], false), '\u2585');
});

test('trendGlyphs: a missing threshold scales against the largest statistic in the row', () => {
  // max is 10: 2.5/10 = 0.25 -> level 2; 10/10 = 1 -> level 7.
  const points = [{ statistic: 2.5, threshold: null }, { statistic: 10, threshold: null }];
  assert.equal(glyphs.trendGlyphs(points, true), ':#');
  assert.equal(glyphs.trendGlyphs(points, false), '\u2583\u2588');
});

test('trendGlyphs: the row maximum includes statistics that carry their own threshold', () => {
  // The max (10) comes from the report that HAS a threshold; the legacy report is still scaled by it.
  const points = [{ statistic: 3.9, threshold: null }, { statistic: 10, threshold: 4 }];
  assert.equal(glyphs.trendGlyphs(points, true), ';#');
});

test('trendGlyphs: when the row maximum is 0 the ratio is 0 and the lowest level is used', () => {
  assert.equal(glyphs.trendGlyphs([{ statistic: 0, threshold: null }, { statistic: 0, threshold: null }], true), '__');
});

test('trendGlyphs: a statistic above its threshold is clamped to the top level', () => {
  assert.equal(glyphs.trendGlyphs([{ statistic: 40, threshold: 4 }], true), '#');
  assert.equal(glyphs.trendGlyphs([{ statistic: 4, threshold: 4 }], true), '#');
  assert.equal(glyphs.trendGlyphs([{ statistic: 40, threshold: 4 }], false), '\u2588');
});

test('trendGlyphs: a negative statistic is clamped to the lowest level, never indexed out of range', () => {
  assert.equal(glyphs.trendGlyphs([{ statistic: -3, threshold: 4 }], true), '_');
  assert.equal(glyphs.trendGlyphs([{ statistic: -3, threshold: null }, { statistic: 6, threshold: null }], true), '_#');
});

test('trendGlyphs: a report with no statistic shows the placeholder glyph', () => {
  const points = [{ statistic: null, threshold: null }, { statistic: 2, threshold: 4 }];
  assert.equal(glyphs.trendGlyphs(points, true), '?=');
  assert.equal(glyphs.trendGlyphs(points, false), '\u00B7\u2585');
});

test('trendGlyphs: the Unicode ramp climbs eight levels from U+2581 to U+2588', () => {
  const points = [];
  for (let i = 0; i < 8; i += 1) points.push({ statistic: i / 8 + 0.01, threshold: 1 });
  assert.equal(glyphs.trendGlyphs(points, false), '\u2581\u2582\u2583\u2584\u2585\u2586\u2587\u2588');
  assert.equal(glyphs.trendGlyphs(points, true), '_.:;=+*#');
});

test('trendGlyphs: no ASCII level can be mistaken for the board\'s "-" no-report sentinel', () => {
  // A chapter with a single report renders a one-glyph Trend cell. If any ramp level were "-",
  // that cell would read exactly like the "-" a chapter with no report at all shows.
  for (let i = 0; i < 8; i += 1) {
    const cell = glyphs.trendGlyphs([{ statistic: i / 8 + 0.01, threshold: 1 }], true);
    assert.notEqual(cell, '-', 'ASCII Trend level ' + i + ' renders as the no-report sentinel');
  }
});

// ---- progress bar --------------------------------------------------------------------------

test('progressBar: a total at or under the maximum width draws one cell per unit', () => {
  assert.equal(glyphs.progressBar(2, 5, 20, true), '[##---]');
  assert.equal(glyphs.progressBar(2, 5, 20, false), '\u25B0\u25B0\u25B1\u25B1\u25B1');
  assert.equal(glyphs.progressBar(0, 5, 20, true), '[-----]');
  assert.equal(glyphs.progressBar(5, 5, 20, true), '[#####]');
});

test('progressBar: a total over the maximum width is scaled to the maximum, filled rounded down', () => {
  assert.equal(glyphs.progressBar(10, 30, 20, true), '[######--------------]');
  assert.equal(glyphs.progressBar(10, 30, 20, false), '\u25B0'.repeat(6) + '\u25B1'.repeat(14));
  assert.equal(glyphs.progressBar(10, 20, 20, true), '[##########----------]');
  assert.equal(glyphs.progressBar(10, 25, 10, true), '[####------]');
});

test('progressBar: a count above the total fills the bar and never overflows it', () => {
  assert.equal(glyphs.progressBar(9, 5, 20, true), '[#####]');
  assert.equal(glyphs.progressBar(-2, 5, 20, true), '[-----]');
});

// ---- history collection --------------------------------------------------------------------

test('computeGateHistories: lists every dot-form report for the chapter, oldest first, excluding all.* reports', () => {
  const root = cloneFixture();
  const histories = engine.computeGateHistories(root, [{ slug: '01-opening-moves' }, { slug: '02-second-wind' }]);
  const entries = histories.get('01-opening-moves');
  assert.equal(entries.length, 6, 'six per-chapter reports; the whole-book report is excluded');
  assert.deepEqual(entries.map((e) => e.verdict), ['pass', 'pass', 'warn', 'block', null, 'skip']);
  assert.deepEqual(entries.map((e) => e.statistic), [2.5, 2, 3.9, 10, null, null]);
  assert.deepEqual(entries.map((e) => e.threshold), [null, 4, 4, 4, null, null]);
  assert.equal(histories.has('02-second-wind') ? histories.get('02-second-wind').length : 0, 0);
});

test('computeGateHistories: a missing gate directory yields no history and does not throw', () => {
  const root = cloneFixture();
  rmSync(join(root, '_nonfiction-studio', 'gate'), { recursive: true, force: true });
  const histories = engine.computeGateHistories(root, [{ slug: '01-opening-moves' }]);
  assert.equal(histories.has('01-opening-moves') ? histories.get('01-opening-moves').length : 0, 0);
});

// ---- Markdown renderer ---------------------------------------------------------------------

function fixtureBoardAndHistories() {
  const root = cloneFixture();
  const progress = JSON.parse(readFileSync(join(root, '_nonfiction-studio', 'progress.json'), 'utf8'));
  const board = engine.computeStatusBoard(root, progress, null);
  const histories = engine.computeGateHistories(root, board.chapters);
  return { board, histories };
}

test('renderBoardMarkdown (ascii): Trend and History are the last two columns, in that order', () => {
  const { board, histories } = fixtureBoardAndHistories();
  const lines = engine.renderBoardMarkdown(board, { ascii: true, histories }).split('\n');
  assert.equal(lines[0], '| # | Title | Status | Words | Drift | Threshold | Open Claims | Gate | Trend | History |');
  assert.equal(lines[1], '|---|---|---|---|---|---|---|---|---|---|');
  assert.equal(lines[2], '| 01 | Opening Moves | drafted | 640 | - | - | 2 | skip | :=##?? | ++~X?o |');
  assert.equal(lines[3], '| 02 | Second Wind | outlined | 0 | - | - | 0 | - | - | - |');
  assert.equal(lines[4], '| **Totals** | | | **640** | | | **2** | **0 of 5 final** (whole-book gate: warn) | | |');
});

test('renderBoardMarkdown (ascii): the Final line follows the chapters-remaining line', () => {
  const { board, histories } = fixtureBoardAndHistories();
  const md = engine.renderBoardMarkdown(board, { ascii: true, histories });
  assert.ok(md.endsWith('5 chapter(s) remaining to final.\nFinal: [-----] 0 of 5'), 'got:\n' + md);
});

test('renderBoardMarkdown (unicode, the default): glyphs are the named code points', () => {
  const { board, histories } = fixtureBoardAndHistories();
  const md = engine.renderBoardMarkdown(board, { histories });
  const row = md.split('\n')[2];
  assert.ok(row.endsWith('| \u2583\u2585\u2588\u2588\u00B7\u00B7 | \u25CF\u25CF\u25C6\u2716?\u25CB |'), 'got: ' + row);
  assert.ok(md.endsWith('Final: \u25B1\u25B1\u25B1\u25B1\u25B1 0 of 5'), 'got:\n' + md);
});

test('renderBoardMarkdown: with no histories supplied, both new cells are "-" and the table stays aligned', () => {
  const { board } = fixtureBoardAndHistories();
  const lines = engine.renderBoardMarkdown(board, { ascii: true }).split('\n');
  assert.equal(lines[2], '| 01 | Opening Moves | drafted | 640 | - | - | 2 | skip | - | - |');
});

test('renderBoardMarkdown: no Final line when chaptersTotal is null or not above zero', () => {
  const { board, histories } = fixtureBoardAndHistories();
  for (const total of [null, 0]) {
    const b = { ...board, totals: { ...board.totals, chaptersTotal: total, chaptersRemaining: total === null ? null : 0 } };
    const md = engine.renderBoardMarkdown(b, { ascii: true, histories });
    assert.ok(!md.includes('Final:'), 'total ' + total + ' must not draw a bar; got:\n' + md);
  }
});

test('renderBoardMarkdown: the Final bar scales past 20 chapters and uses the chaptersFinal count', () => {
  const { board, histories } = fixtureBoardAndHistories();
  const b = { ...board, totals: { ...board.totals, chaptersFinal: 10, chaptersTotal: 30, chaptersRemaining: 20 } };
  const md = engine.renderBoardMarkdown(b, { ascii: true, histories });
  assert.ok(md.endsWith('Final: [######--------------] 10 of 30'), 'got:\n' + md);
});

test('renderBoardMarkdown (ascii): output for an ASCII-titled fixture contains no byte above 0x7F', () => {
  const { board, histories } = fixtureBoardAndHistories();
  const md = engine.renderBoardMarkdown(board, { ascii: true, histories });
  assert.ok(!/[^\x00-\x7F]/.test(md), 'ASCII mode must not emit non-ASCII; got:\n' + md);
});

test('renderBoardMarkdown: pure function of board, options, and histories', () => {
  const { board, histories } = fixtureBoardAndHistories();
  assert.equal(
    engine.renderBoardMarkdown(board, { ascii: false, histories }),
    engine.renderBoardMarkdown(board, { ascii: false, histories }),
  );
});

test('computeStatusBoard: the board object carries no history, trend, or glyph field (JSON shape unchanged)', () => {
  const { board } = fixtureBoardAndHistories();
  assert.deepEqual(Object.keys(board).sort(), ['chapters', 'totals', 'wholeBookGate']);
  for (const row of board.chapters) {
    assert.deepEqual(Object.keys(row).sort(), [
      'drift', 'gate', 'highlighted', 'number', 'openClaimCount', 'reportPath', 'slug', 'status',
      'threshold', 'title', 'unmarked', 'wordCount',
    ]);
  }
});
