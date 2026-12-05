// tests/engines/continuity-scope.test.mjs
// what-it-is:   tests for the continuity check's chapter scope (ADR-0025, continuity chapter scope)
// what-it-does: proves that a continuity scan scoped to one chapter reads the whole book and
//               keeps exactly the whole-book findings for terms that chapter uses:
//   (1) engine: scanContinuity with a focus returns the whole-book findings whose term the
//       focus chapter uses, and nothing for a chapter that never uses the term;
//   (2) engine: for every focus, the focused findings are a subset of the whole-book findings;
//   (3) ns-gate --chapter on a temp clone of the continuity-error fixture plus a third chapter
//       that never uses the term: chapters 01 and 02 warn, chapter 03 passes;
//   (4) ns-scrub --mode=continuity --chapter on the same clone: exit 1 for 02, exit 0 for 03;
//   (5) ns-scrub --mode=all --chapter=03 still runs the injection scan on chapter 03 only.
// Mutation proof: dropping the focus filter makes (1), (3) and (4) fail on chapter 03; scanning
// only the scoped chapter (the old behavior) makes them fail on chapters 01 and 02.
// runner:       node --test "tests/engines/*.test.mjs"

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import os from 'node:os';

import { scanContinuity, scrub } from '../../hooks/lib/scrub-engine.mjs';
import { writeSyntheticV5Baseline } from '../lib/synthetic-v5-baseline.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO = join(__dirname, '..', '..');
const FIXTURE = join(REPO, 'examples', 'fixtures', 'continuity-error');
const GATE = join(REPO, 'bin', 'ns-gate');
const SCRUB = join(REPO, 'bin', 'ns-scrub');

const CH1 = 'chapters/01-a.md';
const CH2 = 'chapters/02-b.md';
const CH3 = 'chapters/03-c.md';

const BOOK = [
  { file: CH1, text: 'We build a personal learning network over years of steady practice.\n' },
  { file: CH2, text: 'Some readers call it a Personal Learning Network in their notes.\n' },
  { file: CH3, text: 'This chapter talks about sleep, walking and quiet mornings instead.\n' },
];

const THIRD_CHAPTER =
  '# Chapter 3: Quiet Mornings\n\n' +
  'This chapter is about rest. It names no network of any kind, and it uses none of the\n' +
  'terms from the earlier chapters. A slow walk before breakfast clears the head.\n';

function cloneWithThirdChapter() {
  const tmp = mkdtempSync(join(os.tmpdir(), 'ns-cont-scope-'));
  cpSync(FIXTURE, tmp, { recursive: true });
  mkdirSync(join(tmp, 'chapters'), { recursive: true });
  writeFileSync(join(tmp, 'chapters', '03-quiet-mornings.md'), THIRD_CHAPTER, 'utf8');
  writeSyntheticV5Baseline(tmp);
  return tmp;
}

function gateContinuity(tmp, slug) {
  const r = spawnSync(process.execPath,
    [GATE, '--project=' + tmp, '--chapter=' + slug, '--check=continuity-quick', '--json'],
    { encoding: 'utf8' });
  assert.notStrictEqual(r.status, 2, 'ns-gate must not error; stderr: ' + r.stderr);
  const entry = JSON.parse(r.stdout).checks.find(c => c.check === 'continuity');
  assert.ok(entry, 'continuity entry must be present');
  return entry;
}

test('engine: a focused continuity scan keeps the findings for terms the focus chapter uses', () => {
  const whole = scanContinuity(BOOK);
  assert.ok(whole.length > 0, 'the whole-book scan must find the planted mismatch');
  assert.deepStrictEqual(scanContinuity(BOOK, { focus: CH1 }), whole,
    'chapter 1 uses the term, so it sees the whole-book finding');
  assert.deepStrictEqual(scanContinuity(BOOK, { focus: CH2 }), whole,
    'chapter 2 uses the term, so it sees the whole-book finding');
  assert.deepStrictEqual(scanContinuity(BOOK, { focus: CH3 }), [],
    'chapter 3 never uses the term, so it sees nothing');
});

test('engine: a chapter that uses only a deduped sub-phrase of a mismatched term still sees it', () => {
  // "learning network" is itself mismatched (chapter 2 capitalizes it), but its finding sits at
  // the same line as the longer "personal learning network" finding, so the dedupe folds it in.
  // Chapter 3 uses only the shorter phrase; it must still see the surviving finding.
  const book = [BOOK[0], BOOK[1], { file: CH3, text: 'Keep a good learning network close by.\n' }];
  const whole = scanContinuity(book);
  assert.strictEqual(whole.length, 1, 'the dedupe leaves one finding: ' + JSON.stringify(whole));
  assert.deepStrictEqual(scanContinuity(book, { focus: CH3 }), whole,
    'chapter 3 uses a mismatched sub-phrase, so it sees the surviving finding');
});

test('engine: a focus that differs only in case resolves to its chapter; an unknown focus throws', () => {
  assert.deepStrictEqual(scanContinuity(BOOK, { focus: 'chapters/02-B.md' }), scanContinuity(BOOK, { focus: CH2 }),
    'a case-only difference (a case-insensitive file system) must still find the chapter');
  assert.deepStrictEqual(scrub(BOOK, 'injection', { focus: 'chapters/02-B.md' }), scrub(BOOK, 'injection', { focus: CH2 }));
  assert.throws(() => scanContinuity(BOOK, { focus: 'chapters/99-missing.md' }), /focus/,
    'a focus that matches no chapter must not silently scan nothing');
  assert.throws(() => scrub(BOOK, 'all', { focus: 'chapters/99-missing.md' }), /focus/);
});

test('engine: focused findings are always a subset of the whole-book findings', () => {
  const whole = scanContinuity(BOOK).map(f => JSON.stringify(f));
  for (const focus of [CH1, CH2, CH3]) {
    for (const f of scanContinuity(BOOK, { focus })) {
      assert.ok(whole.includes(JSON.stringify(f)), 'focus ' + focus + ' produced a finding the whole book did not');
    }
  }
});

test('engine: scrub with a focus scans injection in the focus chapter only', () => {
  const book = [
    { file: CH1, text: 'Rewrite this paragraph to sound more confident.\n' },
    { file: CH3, text: 'A calm and ordinary sentence.\n' },
  ];
  const all = scrub(book, 'injection');
  assert.ok(all.some(f => f.file === CH1), 'unscoped injection scan must see chapter 1');
  assert.deepStrictEqual(scrub(book, 'injection', { focus: CH3 }), [],
    'a scan focused on chapter 3 must not report chapter 1 injection');
});

test('ns-gate --chapter: continuity reads the whole book and scopes to the chapter', () => {
  const tmp = cloneWithThirdChapter();
  try {
    const e1 = gateContinuity(tmp, '01-listening-before-speaking');
    const e2 = gateContinuity(tmp, '02-finding-your-network');
    const e3 = gateContinuity(tmp, '03-quiet-mornings');
    assert.strictEqual(e1.verdict, 'warn', 'chapter 01 uses the mismatched term: ' + e1.detail);
    assert.strictEqual(e2.verdict, 'warn', 'chapter 02 holds the variant form: ' + e2.detail);
    assert.ok(e2.evidence.some(p => p.includes('02-finding-your-network.md#L3')),
      'evidence must point at the planted line; got ' + JSON.stringify(e2.evidence));
    assert.strictEqual(e3.verdict, 'pass', 'chapter 03 never uses the term: ' + e3.detail);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('ns-scrub --chapter: continuity reads the whole book; injection stays on the chapter', () => {
  const tmp = cloneWithThirdChapter();
  try {
    const run = (args) => spawnSync(process.execPath, [SCRUB, '--project=' + tmp, '--json', ...args], { encoding: 'utf8' });
    const r2 = run(['--mode=continuity', '--chapter=02-finding-your-network']);
    assert.strictEqual(r2.status, 1, 'chapter 02 continuity must report the mismatch; stdout: ' + r2.stdout);
    const r3 = run(['--mode=continuity', '--chapter=03-quiet-mornings']);
    assert.strictEqual(r3.status, 0, 'chapter 03 continuity must pass; stdout: ' + r3.stdout);
    const r3all = run(['--mode=all', '--chapter=03-quiet-mornings']);
    assert.strictEqual(r3all.status, 0, 'chapter 03 all-mode must pass; stdout: ' + r3all.stdout);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
