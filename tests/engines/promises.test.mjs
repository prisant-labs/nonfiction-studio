// tests/engines/promises.test.mjs
// what-it-is:   unit tests for hooks/lib/promise-engine.mjs (ADR-0033, promise ledger)
// what-it-does: proves the engine's states (paid, pending, unpaid, unanchored), each of the seven
//               finding types, that paid is computed and never stored, the written-chapter rule,
//               code-point book order and sorting, chapter scoping (ADR-0025), and totality.
//               The tests are also the kill targets of the mutation proofs M1, M2, M3 and M5:
//               M1 (any payoff counts, not a later one) is killed by the out-of-order tests;
//               M2 (a payoff pays any promise) by the cross-ID test; M3 (a chapter is written
//               when its file exists) by the written-floor tests; M5 (localeCompare) by the
//               code-point order tests. M4 is killed in promise-coverage-gate.test.mjs.
// runner:       node --test tests/engines/promises.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluatePromises, evaluatePromiseBook, isChapterWritten, summarizePromises, LEDGER_FILE
} from '../../hooks/lib/promise-engine.mjs';
import { parsePromiseLedger } from '../../hooks/lib/ledger.mjs';
import { scanAnchors } from '../../hooks/lib/anchors.mjs';

// ---- builders ------------------------------------------------------------------

const words = (n) => Array.from({ length: n }, () => 'filler').join(' ');
const FILL = words(250);

/** A written chapter: the given lines first (so their line numbers hold), then 250 words. */
const written = (...lines) => lines.join('\n') + '\n' + FILL + '\n';
/** A chapter that exists but is a stub: under the 200-word floor. */
const stub = (...lines) => lines.join('\n') + '\n';

/** One ledger entry block. `omit` drops fields; `status` and `due` are overridable. */
function entry(id, { due = '02-b', status = 'open', omit = [], more = [], handle = 'a promise' } = {}) {
  const fields = [
    ['promise', 'The reader will learn something.'],
    ['due', due],
    ['status', status],
    ['added-by', 'author'],
    ['date', '2026-12-12']
  ].filter(([k]) => !omit.includes(k)).map(([k, v]) => '- ' + k + (v === '' ? ':' : ': ' + v));
  return ['### ' + id + ' (' + handle + ')', ...fields, ...more].join('\n');
}
/** A ledger file: a heading line, a blank line, then the entries. The first entry is on line 3. */
const ledger = (...entries) => '# Promise Ledger\n\n' + entries.join('\n\n') + '\n';

const CH1 = 'chapters/01-a.md';
const CH2 = 'chapters/02-b.md';
const CH3 = 'chapters/03-c.md';

function book(ledgerText, files, scope = null) {
  const chapters = Object.keys(files).map(file => ({ file, text: files[file] }));
  return evaluatePromiseBook({ ledgerText, chapters, scope });
}
const types = (r) => r.findings.map(f => f.type.replace('promise_coverage.', ''));
const one = (r, type) => r.findings.filter(f => f.type === 'promise_coverage.' + type);
const stateOf = (r, id) => r.promises.find(p => p.id === id).state;

// ---- the written-chapter rule (M3's single target) --------------------------------

test('isChapterWritten: 199 words is not written, 200 is (the stub floor)', () => {
  assert.equal(isChapterWritten(words(199)), false);
  assert.equal(isChapterWritten(words(200)), true);
});

test('isChapterWritten: headings, claim markers and anchors are not counted as words', () => {
  const padded = '# A heading line\n' + words(199) + ' [claim: EV-0001] [UNVERIFIED] [promise: PROM-0001] [pays: PROM-0001]';
  assert.equal(isChapterWritten(padded), false);
});

test('isChapterWritten: anything that is not a string is not written', () => {
  for (const v of [undefined, null, 0, {}, []]) assert.equal(isChapterWritten(v), false);
  assert.equal(isChapterWritten(''), false);
});

// ---- states --------------------------------------------------------------------------

test('paid: a promise anchor with a later payoff anchor has no finding', () => {
  const r = book(ledger(entry('PROM-0001')), {
    [CH1]: written('The inputs come first. [promise: PROM-0001]'),
    [CH2]: written('Start with ten sources. [pays: PROM-0001]')
  });
  assert.deepEqual(r.findings, []);
  assert.equal(stateOf(r, 'PROM-0001'), 'paid');
  assert.equal(r.counts.paid, 1);
  assert.equal(r.counts.coveragePct, 100);
});

test('pending: the due chapter has no file, so the promise is listed and is not a finding', () => {
  const r = book(ledger(entry('PROM-0002', { due: '06-z' })), { [CH1]: written('Pledge. [promise: PROM-0002]') });
  assert.deepEqual(r.findings, []);
  const p = r.promises[0];
  assert.equal(p.state, 'pending');
  assert.equal(p.due, '06-z');
  assert.equal(p.dueFile, null, 'a due slug that names no chapter shows "no file"');
  assert.equal(r.counts.pending, 1);
});

test('AC-3 pending then unpaid: a due chapter under the floor is pending; at the floor it is unpaid', () => {
  const stubbed = book(ledger(entry('PROM-0001')), {
    [CH1]: written('Pledge. [promise: PROM-0001]'),
    [CH2]: words(199)
  });
  assert.deepEqual(stubbed.findings, [], 'a 199-word due chapter is a stub: no finding');
  assert.equal(stateOf(stubbed, 'PROM-0001'), 'pending');
  assert.equal(stubbed.promises[0].dueFile, CH2, 'the file exists, so it is not "no file"');

  const grown = book(ledger(entry('PROM-0001')), {
    [CH1]: written('Pledge. [promise: PROM-0001]'),
    [CH2]: words(200)
  });
  assert.deepEqual(types(grown), ['unpaid']);
  assert.equal(stateOf(grown, 'PROM-0001'), 'unpaid');
});

test('unpaid: located at the promise anchor with file, line and column', () => {
  const r = book(ledger(entry('PROM-0001')), {
    [CH1]: written('One.', 'The inputs come first. [promise: PROM-0001]'),
    [CH2]: written('Nothing pays it.')
  });
  const f = one(r, 'unpaid');
  assert.equal(f.length, 1);
  assert.equal(f[0].file, CH1);
  assert.equal(f[0].line, 2);
  assert.equal(f[0].column, 24);
  assert.equal(f[0].id, 'PROM-0001');
  assert.equal(r.counts.unpaid, 1);
  assert.equal(r.counts.coveragePct, 0);
});

test('unanchored: due chapter written and no promise anchor is a finding at the ledger heading', () => {
  const r = book(ledger(entry('PROM-0001')), { [CH1]: written('No anchors here.'), [CH2]: written('Nor here.') });
  const f = one(r, 'unanchored');
  assert.equal(f.length, 1);
  assert.equal(f[0].file, LEDGER_FILE);
  assert.equal(f[0].line, 3);
  assert.equal(r.counts.unanchored, 1);
});

test('an unanchored entry whose due chapter is not written counts as pending, not a finding', () => {
  const r = book(ledger(entry('PROM-0001', { due: '09-later' })), { [CH1]: written('No anchors.') });
  assert.deepEqual(r.findings, []);
  assert.equal(stateOf(r, 'PROM-0001'), 'pending');
});

test('several payoffs for one ID are legal: a promise can be paid in parts', () => {
  const r = book(ledger(entry('PROM-0001')), {
    [CH1]: written('Pledge. [promise: PROM-0001]'),
    [CH2]: written('Part one. [pays: PROM-0001]', 'Part two. [pays: PROM-0001]')
  });
  assert.deepEqual(r.findings, []);
  assert.equal(r.promises[0].paidAt.length, 2);
});

// ---- out of order (M1 kill target) ----------------------------------------------------------

test('AC-4: a payoff before its promise, with no later payoff, is out-of-order and the entry stays unpaid', () => {
  const r = book(ledger(entry('PROM-0001')), {
    [CH1]: written('Early. [pays: PROM-0001]'),
    [CH2]: written('Later. [promise: PROM-0001]')
  });
  assert.deepEqual(types(r), ['out-of-order', 'unpaid'].sort(), 'types ' + types(r));
  const ooo = one(r, 'out-of-order')[0];
  assert.equal(ooo.file, CH1);
  assert.equal(ooo.line, 1);
  assert.equal(ooo.id, 'PROM-0001');
  assert.equal(stateOf(r, 'PROM-0001'), 'unpaid');
});

test('AC-4: with the due chapter unwritten, an out-of-order payoff leaves the entry pending', () => {
  const r = book(ledger(entry('PROM-0001', { due: '09-later' })), {
    [CH1]: written('Early. [pays: PROM-0001]'),
    [CH2]: written('Later. [promise: PROM-0001]')
  });
  assert.deepEqual(types(r), ['out-of-order']);
  assert.equal(stateOf(r, 'PROM-0001'), 'pending');
});

test('AC-4: a later payoff makes the entry paid, but the early anchor is still reported', () => {
  const r = book(ledger(entry('PROM-0001', { due: '03-c' })), {
    [CH1]: written('Early. [pays: PROM-0001]'),
    [CH2]: written('Pledge. [promise: PROM-0001]'),
    [CH3]: written('Late. [pays: PROM-0001]')
  });
  assert.deepEqual(types(r), ['out-of-order']);
  assert.equal(stateOf(r, 'PROM-0001'), 'paid');
  assert.equal(r.counts.paid, 1);
});

test('order within one line is by column: a payoff left of its promise is out-of-order', () => {
  const r = book(ledger(entry('PROM-0001')), {
    [CH1]: written('First [pays: PROM-0001] then [promise: PROM-0001]'),
    [CH2]: written('Nothing.')
  });
  assert.ok(types(r).includes('out-of-order'));
  assert.equal(stateOf(r, 'PROM-0001'), 'unpaid');
});

test('M2 target: a payoff pays only its own ID, never another promise', () => {
  const r = book(ledger(entry('PROM-0001'), entry('PROM-0002')), {
    [CH1]: written('First pledge. [promise: PROM-0001]', 'Second pledge. [promise: PROM-0002]'),
    [CH2]: written('Pays the second only. [pays: PROM-0002]')
  });
  assert.equal(stateOf(r, 'PROM-0001'), 'unpaid');
  assert.equal(stateOf(r, 'PROM-0002'), 'paid');
  const f = one(r, 'unpaid');
  assert.equal(f.length, 1);
  assert.equal(f[0].id, 'PROM-0001');
});

// ---- the remaining finding types (AC-5) ------------------------------------------------------

test('AC-5 orphan-promise: an ID missing from the ledger', () => {
  const r = book(ledger(entry('PROM-0001')), {
    [CH1]: written('One.', 'Pledge. [promise: PROM-0009]', '[promise: PROM-0001]'),
    [CH2]: written('[pays: PROM-0001]')
  });
  const f = one(r, 'orphan-promise');
  assert.equal(f.length, 1);
  assert.deepEqual([f[0].file, f[0].line, f[0].id], [CH1, 2, 'PROM-0009']);
  assert.match(f[0].detail, /not in the ledger/);
});

test('AC-5 orphan-promise: a withdrawn ID, and an ID whose entry is invalid', () => {
  const r = book(ledger(entry('PROM-0001', { status: 'withdrawn' }), entry('PROM-0002', { omit: ['due'] })), {
    [CH1]: written('A. [promise: PROM-0001]', 'B. [promise: PROM-0002]'),
    [CH2]: written('Nothing.')
  });
  const f = one(r, 'orphan-promise');
  assert.deepEqual(f.map(x => [x.id, x.line]), [['PROM-0001', 1], ['PROM-0002', 2]]);
  assert.match(f[0].detail, /withdrawn/);
  assert.match(f[1].detail, /invalid/);
});

test('AC-5 orphan-payoff: an ID missing from the ledger, and a withdrawn ID', () => {
  const r = book(ledger(entry('PROM-0001', { status: 'withdrawn' })), {
    [CH1]: written('A. [pays: PROM-0001]', 'B. [pays: PROM-0009]'),
    [CH2]: written('Nothing.')
  });
  const f = one(r, 'orphan-payoff');
  assert.deepEqual(f.map(x => [x.file, x.line, x.id]), [[CH1, 1, 'PROM-0001'], [CH1, 2, 'PROM-0009']]);
  assert.match(f[0].detail, /withdrawn/);
  assert.match(f[1].detail, /not in the ledger/);
});

test('AC-5 orphan-payoff: a valid ID whose promise is never anchored in a chapter', () => {
  const r = book(ledger(entry('PROM-0001')), {
    [CH1]: written('Nothing here.'),
    [CH2]: written('Pays what was never promised. [pays: PROM-0001]')
  });
  const f = one(r, 'orphan-payoff');
  assert.deepEqual(f.map(x => [x.file, x.line, x.id]), [[CH2, 1, 'PROM-0001']]);
  assert.match(f[0].detail, /never anchored/);
  assert.ok(types(r).includes('unanchored'), 'the entry is also unanchored at the ledger heading');
});

test('AC-5 duplicate: a second ledger heading reuses an ID; the first wins', () => {
  const r = book(ledger(entry('PROM-0001'), entry('PROM-0001', { due: '09-later' })), {
    [CH1]: written('Pledge. [promise: PROM-0001]'),
    [CH2]: written('Pay. [pays: PROM-0001]')
  });
  const f = one(r, 'duplicate');
  assert.equal(f.length, 1);
  assert.deepEqual([f[0].file, f[0].line, f[0].id], [LEDGER_FILE, 10, 'PROM-0001']);
  assert.equal(r.promises.length, 1, 'the duplicate heading is not evaluated');
  assert.equal(r.promises[0].due, '02-b', 'the first heading wins');
  assert.equal(stateOf(r, 'PROM-0001'), 'paid');
});

test('AC-5 duplicate: a second promise anchor for the same ID; the first in book order is the promise', () => {
  const r = book(ledger(entry('PROM-0001')), {
    [CH1]: written('First. [promise: PROM-0001]'),
    [CH2]: written('Second. [promise: PROM-0001]', 'Pay. [pays: PROM-0001]')
  });
  const f = one(r, 'duplicate');
  assert.deepEqual(f.map(x => [x.file, x.line, x.id]), [[CH2, 1, 'PROM-0001']]);
  assert.equal(r.promises[0].promiseAt.file, CH1);
  assert.equal(stateOf(r, 'PROM-0001'), 'paid');
});

test('AC-5 invalid-entry: a missing field, an empty due, and a status outside the enum', () => {
  const r = book(ledger(
    entry('PROM-0001', { omit: ['added-by'] }),
    entry('PROM-0002', { due: '' }),
    entry('PROM-0003', { status: 'done' }),
    entry('PROM-0004')
  ), { [CH1]: written('Nothing.'), [CH2]: written('Nothing.') });
  const f = one(r, 'invalid-entry');
  assert.deepEqual(f.map(x => [x.file, x.line, x.id]), [
    [LEDGER_FILE, 3, 'PROM-0001'], [LEDGER_FILE, 9, 'PROM-0002'], [LEDGER_FILE, 16, 'PROM-0003']
  ]);
  assert.equal(r.counts.invalid, 3);
  assert.equal(stateOf(r, 'PROM-0001'), 'invalid');
  assert.ok(!r.findings.some(x => x.id === 'PROM-0001' && x.type !== 'promise_coverage.invalid-entry'),
    'an invalid entry is not evaluated further');
});

test('a blank line under an entry heading does not make the entry invalid', () => {
  const spaced = entry('PROM-0001').replace(')\n', ')\n\n');
  const r = book(ledger(spaced), {
    [CH1]: written('The inputs come first. [promise: PROM-0001]'),
    [CH2]: written('Start with ten sources. [pays: PROM-0001]')
  });
  assert.deepEqual(r.findings, []);
  assert.equal(stateOf(r, 'PROM-0001'), 'paid');
  assert.equal(r.counts.invalid, 0);
});

// ---- paid is computed, never stored (AC-6) -----------------------------------------------------

test('AC-6: a `paid: yes` field changes no state; a `status: paid` makes the entry invalid', () => {
  const files = {
    [CH1]: written('Pledge. [promise: PROM-0001]'),
    [CH2]: written('Nothing pays it.')
  };
  const plain = book(ledger(entry('PROM-0001')), files);
  const withPaidField = book(ledger(entry('PROM-0001', { more: ['- paid: yes'] })), files);
  assert.equal(stateOf(plain, 'PROM-0001'), 'unpaid');
  assert.equal(stateOf(withPaidField, 'PROM-0001'), 'unpaid');
  assert.deepEqual(withPaidField.findings, plain.findings);
  assert.deepEqual(withPaidField.counts, plain.counts);

  const statusPaid = book(ledger(entry('PROM-0001', { status: 'paid' })), files);
  assert.deepEqual(types(statusPaid).filter(t => t === 'invalid-entry'), ['invalid-entry']);
  assert.equal(stateOf(statusPaid, 'PROM-0001'), 'invalid');
});

// ---- withdrawn and the number ---------------------------------------------------------------------

test('a withdrawn entry is excluded from every count except withdrawn', () => {
  const r = book(ledger(entry('PROM-0001', { status: 'withdrawn' }), entry('PROM-0002')), {
    [CH1]: written('Pledge. [promise: PROM-0002]'),
    [CH2]: written('Pay. [pays: PROM-0002]')
  });
  assert.equal(r.counts.withdrawn, 1);
  assert.equal(r.counts.paid, 1);
  assert.equal(r.counts.unpaid + r.counts.unanchored + r.counts.pending, 0);
  assert.equal(stateOf(r, 'PROM-0001'), 'withdrawn');
});

test('the number: paid over paid + unpaid + unanchored; pending never lowers it; 100 when nothing counts', () => {
  const half = book(ledger(entry('PROM-0001'), entry('PROM-0002'), entry('PROM-0003', { due: '09-later' })), {
    [CH1]: written('A. [promise: PROM-0001]', 'B. [promise: PROM-0002]', 'C. [promise: PROM-0003]'),
    [CH2]: written('Pays one. [pays: PROM-0001]')
  });
  assert.equal(half.counts.paid, 1);
  assert.equal(half.counts.unpaid, 1);
  assert.equal(half.counts.pending, 1);
  assert.equal(half.counts.coveragePct, 50);

  const none = book(ledger(entry('PROM-0001', { due: '09-later' })), { [CH1]: written('A. [promise: PROM-0001]') });
  assert.equal(none.counts.coveragePct, 100, 'a pending promise alone leaves the number at 100');
  const empty = book('', {});
  assert.equal(empty.counts.coveragePct, 100);
});

test('the number is taken over open entries whose due chapter is written: a promise paid early, with its due chapter unwritten, is paid but is not in the number', () => {
  const r = book(ledger(entry('PROM-0001', { due: '09-later' }), entry('PROM-0002')), {
    [CH1]: written('A. [promise: PROM-0001]', 'B. [promise: PROM-0002]'),
    [CH2]: written('Pays the early one. [pays: PROM-0001]')
  });
  assert.equal(stateOf(r, 'PROM-0001'), 'paid', 'the state is still paid');
  assert.equal(stateOf(r, 'PROM-0002'), 'unpaid');
  assert.equal(r.counts.paid, 1, 'the state count includes it');
  assert.deepEqual([r.counts.coveragePaid, r.counts.coverageOf, r.counts.coveragePct], [0, 1, 0], 'the number does not');
  assert.match(summarizePromises(r).detail, /payoff coverage 0\/1; 0 pending$/);
});

// ---- order, sorting, determinism (AC-12, M5 kill target) -------------------------------------------

test('AC-12: book order is code-point order of file names, never locale order (02-B.md before 02-a.md)', () => {
  const files = {
    'chapters/02-a.md': written('Pay. [pays: PROM-0001]'),
    'chapters/02-B.md': written('Pledge. [promise: PROM-0001]')
  };
  // Code-point order puts "02-B.md" first, so the promise precedes its payoff and is paid.
  const r = book(ledger(entry('PROM-0001', { due: '02-a' })), files);
  assert.deepEqual(r.findings, []);
  assert.equal(stateOf(r, 'PROM-0001'), 'paid');
});

test('AC-12: the engine orders the chapters itself, whatever order the caller supplies', () => {
  const a = { file: CH1, text: written('Pledge. [promise: PROM-0001]') };
  const b = { file: CH2, text: written('Pay. [pays: PROM-0001]') };
  const forward = evaluatePromiseBook({ ledgerText: ledger(entry('PROM-0001')), chapters: [a, b] });
  const backward = evaluatePromiseBook({ ledgerText: ledger(entry('PROM-0001')), chapters: [b, a] });
  assert.deepEqual(backward, forward);
  assert.equal(stateOf(backward, 'PROM-0001'), 'paid');
});

test('AC-12: findings sort by file, line, column, type and ID; promises sort by ID, all by code unit', () => {
  const r = book(ledger(entry('PROM-0002'), entry('PROM-0001')), {
    'chapters/02-a.md': written('Pledge. [promise: PROM-0002]', 'Again. [promise: PROM-0001] [promise: PROM-0009]'),
    'chapters/02-B.md': written('Pledge. [promise: PROM-0007]'),
    'chapters/01-z.md': written('Early. [pays: PROM-0099]')
  });
  const order = r.findings.map(f => [f.file, f.line, f.column, f.type.replace('promise_coverage.', ''), f.id]);
  const sorted = [...order].sort((x, y) => {
    for (let i = 0; i < x.length; i++) {
      if (x[i] === y[i]) continue;
      return x[i] < y[i] ? -1 : 1;
    }
    return 0;
  });
  assert.deepEqual(order, sorted);
  assert.deepEqual(r.promises.map(p => p.id), ['PROM-0001', 'PROM-0002']);
  const files = r.findings.map(f => f.file);
  assert.ok(files.indexOf('chapters/02-B.md') < files.indexOf('chapters/02-a.md'), 'B sorts before a by code unit');
});

test('anchors in a file that is not a chapter are ignored by the evaluation', () => {
  const r = evaluatePromises({
    entries: parsePromiseLedger(ledger(entry('PROM-0001'))),
    anchors: scanAnchors('Pledge. [promise: PROM-0001]', 'structure/thesis.md'),
    chapters: [{ file: CH2, written: true }]
  });
  assert.deepEqual(types(r), ['unanchored']);
});

// ---- chapter scope (AC-14, ADR-0025) ------------------------------------------------------------------

test('AC-14 scope: a finding is kept when it is located in the chapter or its entry is due in it', () => {
  const files = {
    [CH1]: written('Pledge. [promise: PROM-0001]'),
    [CH2]: written('Nothing pays it.'),
    [CH3]: written('Another pledge. [promise: PROM-0002]')
  };
  const led = ledger(entry('PROM-0001'), entry('PROM-0002', { due: '03-c' }));
  const whole = book(led, files);
  assert.deepEqual(whole.findings.map(f => f.id), ['PROM-0001', 'PROM-0002']);

  const scopedDue = book(led, files, '02-b');
  assert.deepEqual(scopedDue.findings.map(f => f.id), ['PROM-0001'], 'due in 02-b, though anchored in 01-a');
  const scopedHere = book(led, files, '01-a');
  assert.deepEqual(scopedHere.findings.map(f => f.id), ['PROM-0001'], 'located in 01-a');
  const scopedOther = book(led, files, '03-c');
  assert.deepEqual(scopedOther.findings.map(f => f.id), ['PROM-0002']);
  assert.deepEqual(scopedOther.counts, whole.counts, 'counts and the number stay whole-book');
  assert.deepEqual(scopedOther.promises, whole.promises);
});

test('AC-14 scope: every ledger-file finding is kept, whatever the scope', () => {
  const led = ledger(entry('PROM-0001', { omit: ['date'] }));
  const r = book(led, { [CH1]: written('x'), [CH2]: written('y') }, '01-a');
  assert.deepEqual(types(r), ['invalid-entry']);
});

// ---- totality (AC-15) ------------------------------------------------------------------------------------

test('AC-15: the parser and the evaluator never throw on malformed ledgers and anchor texts', () => {
  const ledgers = [
    '', '###', '### PROM-0001 (', '### PROM-0001 ()', '### PROM-0001 (x)', '### PROM-0001 (x)\n- promise',
    '### PROM-0001 (x)\n- :\n- : :\n-\n- due:', '### PROM-0001 (x)\r\n- promise: p\r\n- due: d\r\n- status: open\r\n- added-by: a\r\n- date: 2026-12-12\r\n',
    '\u0000\u0001\u0002\ufffe\uffff', '### PROM-0001 (x)\n- status: \u0000', 'x'.repeat(100000),
    '### PROM-0001 (x)\n'.repeat(500), '\r\r\r\n\r\n', undefined, null, 7, {}
  ];
  const chapterSets = [
    {}, { [CH1]: '' }, { [CH1]: '[promise: PROM-0001' }, { [CH1]: '\u0000[pays: PROM-0001]\u0000' },
    { [CH1]: '[promise: PROM-0001][pays: PROM-0001]' }, { [CH1]: 'x'.repeat(5000) }
  ];
  for (const led of ledgers) {
    for (const files of chapterSets) {
      assert.doesNotThrow(() => book(led, files), 'ledger ' + JSON.stringify(String(led).slice(0, 40)));
    }
  }
  assert.doesNotThrow(() => evaluatePromises({}));
  assert.doesNotThrow(() => evaluatePromises(undefined));
  assert.doesNotThrow(() => evaluatePromises({ entries: 'x', anchors: 5, chapters: null }));
  assert.doesNotThrow(() => evaluatePromiseBook({ ledgerText: 'x', chapters: [null, {}, { file: 5, text: 5 }] }));
  assert.doesNotThrow(() => summarizePromises(evaluatePromises({})));
});

test('a ledger with Windows line endings evaluates identically', () => {
  const files = { [CH1]: written('Pledge. [promise: PROM-0001]'), [CH2]: written('Nothing.') };
  const lf = book(ledger(entry('PROM-0001')), files);
  const crlf = book(ledger(entry('PROM-0001')).replace(/\n/g, '\r\n'), files);
  assert.deepEqual(crlf, lf);
});

// ---- the summary the CLI and the gate share ------------------------------------------------------------------

test('summarizePromises: the detail names the count, the first type, the number and the pending count', () => {
  const r = book(ledger(entry('PROM-0001'), entry('PROM-0002', { due: '06-z' })), {
    [CH1]: written('The inputs come first. [promise: PROM-0001]', 'Later. [promise: PROM-0002]'),
    [CH2]: written('Nothing pays it.')
  });
  const s = summarizePromises(r);
  assert.equal(s.hasFindings, true);
  assert.equal(s.detail, '1 unpaid promise(s); promise_coverage.unpaid; payoff coverage 0/1; 1 pending');
  assert.deepEqual(s.evidence, ['chapters/01-a.md#L1']);
  assert.match(s.next, /ns-claims --promises/);
});

test('summarizePromises: mixed types read as promise finding(s); a clean book has no next action', () => {
  const mixed = book(ledger(entry('PROM-0001')), {
    [CH1]: written('Pledge. [promise: PROM-0001]', 'Orphan. [promise: PROM-0009]'),
    [CH2]: written('Nothing.')
  });
  // The first finding in sorted order is the unpaid promise (line 1); the orphan anchor is line 2.
  assert.match(summarizePromises(mixed).detail, /^2 promise finding\(s\); promise_coverage\.unpaid; payoff coverage 0\/1; 0 pending$/);

  const clean = book(ledger(entry('PROM-0001')), {
    [CH1]: written('Pledge. [promise: PROM-0001]'),
    [CH2]: written('Pay. [pays: PROM-0001]')
  });
  const s = summarizePromises(clean);
  assert.equal(s.hasFindings, false);
  assert.equal(s.next, null);
  assert.deepEqual(s.evidence, []);
  assert.match(s.detail, /payoff coverage 1\/1; 0 pending/);
});
