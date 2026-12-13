// tests/lib/anchors.test.mjs
// what-it-is:   unit tests for hooks/lib/anchors.mjs (the anchor family of ADR-0033, promise ledger)
// what-it-does: proves the one-table grammar: `promise` and `pays` are evaluated, `see` and
//               `defines` are reserved and so invisible to the scanner and the strip; the scanner
//               reports kind, target, file, line and column; and it never throws on any input
// runner:       node --test tests/lib/anchors.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ANCHOR_KINDS, PROMISE_ID_PREFIX, scanAnchors, stripAnchors, isAnchorOnlyChange
} from '../../hooks/lib/anchors.mjs';

test('the prefix constant is PROM and every evaluated target grammar is built from it', () => {
  assert.equal(PROMISE_ID_PREFIX, 'PROM');
  for (const row of ANCHOR_KINDS.filter(r => r.status === 'evaluated')) {
    assert.ok(row.target.includes(PROMISE_ID_PREFIX), row.kind + ' target grammar must use the constant');
  }
});

test('ANCHOR_KINDS: promise and pays are evaluated; see and defines are reserved', () => {
  const byKind = Object.fromEntries(ANCHOR_KINDS.map(r => [r.kind, r.status]));
  assert.deepEqual(byKind, { promise: 'evaluated', pays: 'evaluated', see: 'reserved', defines: 'reserved' });
});

test('scanAnchors reports kind, target, file, line (1-based) and column (1-based)', () => {
  const text = 'First line.\nThe inputs come first. [promise: PROM-0001]\nStart with ten. [pays: PROM-0001]\n';
  const found = scanAnchors(text, 'chapters/01-a.md');
  assert.deepEqual(found, [
    { kind: 'promise', target: 'PROM-0001', file: 'chapters/01-a.md', line: 2, column: 24 },
    { kind: 'pays', target: 'PROM-0001', file: 'chapters/01-a.md', line: 3, column: 17 }
  ]);
});

test('several anchors and claim markers on one line: anchors come back in column order, markers do not', () => {
  const text = 'A claim. [claim: EV-0001] Then a pledge. [promise: PROM-0003] And a payoff. [pays: PROM-0002] [UNVERIFIED]';
  const found = scanAnchors(text, 'f.md');
  assert.deepEqual(found.map(a => [a.kind, a.target, a.line]), [['promise', 'PROM-0003', 1], ['pays', 'PROM-0002', 1]]);
  assert.ok(found[0].column < found[1].column);
});

test('the form is exact: one space after the colon, four digits, nothing else', () => {
  const text = [
    '[promise:PROM-0001]',
    '[promise:  PROM-0001]',
    '[promise: PROM-1]',
    '[promise: PROM-00012]',
    '[promise: EV-0001]',
    '[Promise: PROM-0001]',
    '[pays: PROM-0001 ]',
    '[pays: prom-0001]'
  ].join('\n');
  assert.deepEqual(scanAnchors(text, 'f.md'), []);
});

test('CRLF text gives the same lines and columns as LF text', () => {
  const lf = 'one\ntwo [promise: PROM-0007]\nthree [pays: PROM-0007]\n';
  const crlf = lf.replace(/\n/g, '\r\n');
  assert.deepEqual(scanAnchors(crlf, 'f.md'), scanAnchors(lf, 'f.md'));
});

test('reserved kinds yield no anchors from the scanner (AC-17)', () => {
  const text = 'See [see: 03-your-curation-practice] and the term [defines: weak-ties] here.';
  assert.deepEqual(scanAnchors(text, 'f.md'), []);
});

test('stripAnchors removes the evaluated kinds and leaves reserved kinds and claim markers alone (AC-17)', () => {
  const text = 'Pledge. [promise: PROM-0001] Pay. [pays: PROM-0001] See [see: 03-your-curation-practice] and [defines: weak-ties] [claim: EV-0001]';
  assert.equal(
    stripAnchors(text),
    'Pledge.  Pay.  See [see: 03-your-curation-practice] and [defines: weak-ties] [claim: EV-0001]'
  );
});

test('stripAnchors on text with no anchors returns it unchanged', () => {
  const text = 'Plain prose, with [brackets] and [a: b] and nothing to strip.';
  assert.equal(stripAnchors(text), text);
});

test('totality: the scanner and the strip never throw, whatever they are given', () => {
  const inputs = [
    undefined, null, 0, 42, {}, [], '', ' ', '\0\0\0', '\u0000[promise: PROM-0001]\u0000', '[promise: PROM-0001',
    '[[promise: PROM-0001]]', '[promise: PROM-0001][promise: PROM-0001]', 'x'.repeat(100000),
    '\ud800 lone surrogate [pays: PROM-0001]', '\r\r\r\n\n'
  ];
  for (const input of inputs) {
    assert.doesNotThrow(() => scanAnchors(input, 'f.md'), 'scanAnchors(' + JSON.stringify(input) + ')');
    assert.doesNotThrow(() => stripAnchors(input), 'stripAnchors(' + JSON.stringify(input) + ')');
  }
  assert.deepEqual(scanAnchors(undefined, 'f.md'), []);
  assert.deepEqual(scanAnchors('[promise: PROM-0001][promise: PROM-0001]', 'f.md').map(a => a.column), [1, 21]);
});

test('scanner is file-agnostic: it takes any text and any path', () => {
  const found = scanAnchors('A thesis line. [promise: PROM-0001]', 'structure/thesis.md');
  assert.equal(found[0].file, 'structure/thesis.md');
});

// isAnchorOnlyChange: the AI-use log calls an Edit "mechanical" when it only adds or removes
// evaluated anchors, because an anchor changes no word of the chapter (2026-12-12 follow-up).
test('isAnchorOnlyChange: an anchor added after a sentence is anchor-only', () => {
  assert.equal(isAnchorOnlyChange('The tide turns.', 'The tide turns. [promise: PROM-0001]'), true);
  assert.equal(isAnchorOnlyChange('It paid off.', 'It paid off. [pays: PROM-0002]'), true);
});

test('isAnchorOnlyChange: an anchor removed is anchor-only, and CRLF does not matter', () => {
  assert.equal(isAnchorOnlyChange('Line one. [pays: PROM-0003]\r\nLine two.', 'Line one.\nLine two.'), true);
});

test('isAnchorOnlyChange: a word change beside an anchor is not anchor-only', () => {
  assert.equal(isAnchorOnlyChange('The tide turns.', 'The tide turned. [promise: PROM-0001]'), false);
});

test('isAnchorOnlyChange: identical text, and a whitespace-only change with no anchor, are not anchor-only', () => {
  assert.equal(isAnchorOnlyChange('Same text. [promise: PROM-0001]', 'Same text. [promise: PROM-0001]'), false);
  assert.equal(isAnchorOnlyChange('Two  spaces.', 'Two spaces.'), false);
  assert.equal(isAnchorOnlyChange('Held. [pays: PROM-0004]  Next.', 'Held. [pays: PROM-0004] Next.'), false,
    'an existing anchor does not make a whitespace-only change anchor-only');
});

test('isAnchorOnlyChange: a reserved kind is ordinary text, so adding one is not anchor-only', () => {
  assert.equal(isAnchorOnlyChange('See the map.', 'See the map. [see: 03-maps]'), false);
});

test('isAnchorOnlyChange: a malformed anchor is ordinary text, and non-strings are never anchor-only', () => {
  assert.equal(isAnchorOnlyChange('Text.', 'Text. [promise: PROM-1]'), false);
  assert.equal(isAnchorOnlyChange(undefined, 'Text. [promise: PROM-0001]'), false);
  assert.equal(isAnchorOnlyChange('Text.', null), false);
});