// tests/lib/ledger.test.mjs
// what-it-is:   unit tests for hooks/lib/ledger.mjs
// what-it-does: verifies parseEvidenceLog, serializeEvidenceLog, parseSources, serializeSources,
//               and resolvedStatuses; the key invariant is byte-faithful round-trip with unknown fields
// runner:       node --test tests/lib/ledger.test.mjs (or node --test tests/lib/)

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

import {
  resolvedStatuses,
  parseEvidenceLog,
  serializeEvidenceLog,
  parseSources,
  serializeSources,
} from '../../hooks/lib/ledger.mjs';

// ---- resolvedStatuses ----------------------------------------------------------

test('resolvedStatuses is a Set containing exactly verified and interpretation', () => {
  assert.ok(resolvedStatuses instanceof Set, 'resolvedStatuses is a Set');
  assert.ok(resolvedStatuses.has('verified'), 'contains verified');
  assert.ok(resolvedStatuses.has('interpretation'), 'contains interpretation');
  assert.equal(resolvedStatuses.size, 2, 'contains exactly two values');
});

test('resolvedStatuses does not contain pending, unverified, or source-unverifiable', () => {
  assert.ok(!resolvedStatuses.has('pending'), 'pending is not resolved');
  assert.ok(!resolvedStatuses.has('unverified'), 'unverified is not resolved');
  assert.ok(!resolvedStatuses.has('source-unverifiable'), 'source-unverifiable is not resolved');
});

// ---- inline fixtures for ledger round-trip -------------------------------------

// A minimal EV entry with a custom unknown field for the round-trip test.
const EV_FIXTURE_SINGLE = [
  '### EV-0001 (test entry)',
  '- claim: Spaced repetition raises recall.',
  '- source: SRC-0001',
  '- locator: pp. 1-3',
  '- confidence: high',
  '- status: verified',
  '- added-by: research-librarian',
  '- date: 2026-07-18',
  '- custom-field: kept',
].join('\n');

// Two EV entries for multi-entry parsing test.
const EV_FIXTURE_TWO = [
  '### EV-0001 (entry one)',
  '- claim: First claim.',
  '- source: SRC-0001',
  '- locator:',
  '- confidence: high',
  '- status: verified',
  '- added-by: research-librarian',
  '- date: 2026-07-18',
  '',
  '### EV-0002 (entry two)',
  '- claim: Second claim.',
  '- source: none',
  '- locator:',
  '- confidence: low',
  '- status: pending',
  '- added-by: research-librarian',
  '- date: 2026-07-18',
].join('\n');

// A minimal SRC entry with a custom unknown field.
const SRC_FIXTURE_SINGLE = [
  '### SRC-0001 (Test Book)',
  '- type: book',
  '- nature: secondary',
  '- author: Test, Author',
  '- title: The Test Book',
  '- year: 2024',
  '- publisher: Test Press',
  '- identifier:',
  '- url:',
  '- accessed:',
  '- retrieval-status: stable',
  '- custom-field: kept',
].join('\n');

// ---- parseEvidenceLog: basic parsing -------------------------------------------

test('parseEvidenceLog returns an array of entries', () => {
  const entries = parseEvidenceLog(EV_FIXTURE_SINGLE);
  assert.ok(Array.isArray(entries), 'result is an array');
  assert.equal(entries.length, 1, 'one entry parsed');
});

test('parseEvidenceLog parses id and handle from the heading', () => {
  const entries = parseEvidenceLog(EV_FIXTURE_SINGLE);
  assert.equal(entries[0].id, 'EV-0001');
  assert.equal(entries[0].handle, 'test entry');
});

test('parseEvidenceLog parses all seven known fields', () => {
  const entries = parseEvidenceLog(EV_FIXTURE_SINGLE);
  const e = entries[0];
  assert.equal(e.claim, 'Spaced repetition raises recall.');
  assert.equal(e.source, 'SRC-0001');
  assert.equal(e.locator, 'pp. 1-3');
  assert.equal(e.confidence, 'high');
  assert.equal(e.status, 'verified');
  assert.equal(e['added-by'], 'research-librarian');
  assert.equal(e.date, '2026-07-18');
});

test('parseEvidenceLog puts unknown field into extra map', () => {
  const entries = parseEvidenceLog(EV_FIXTURE_SINGLE);
  assert.ok(entries[0].extra, 'extra map exists');
  assert.equal(entries[0].extra['custom-field'], 'kept', 'unknown field is in extra');
  assert.ok(!Object.prototype.hasOwnProperty.call(entries[0], 'custom-field'),
    'unknown field is not on the entry object directly');
});

test('parseEvidenceLog parses two entries from two-entry text', () => {
  const entries = parseEvidenceLog(EV_FIXTURE_TWO);
  assert.equal(entries.length, 2, 'two entries parsed');
  assert.equal(entries[0].id, 'EV-0001');
  assert.equal(entries[1].id, 'EV-0002');
  assert.equal(entries[1].status, 'pending');
});

test('parseEvidenceLog handles empty locator field', () => {
  const entries = parseEvidenceLog(EV_FIXTURE_TWO);
  assert.equal(entries[0].locator, '', 'empty locator is stored as empty string');
});

test('parseEvidenceLog ignores preamble lines (HTML comment, headings)', () => {
  const withPreamble = [
    '<!-- some comment -->',
    '',
    '# Evidence Log',
    '',
    '### EV-0001 (entry)',
    '- claim: Test.',
    '- source: none',
    '- locator:',
    '- confidence: low',
    '- status: pending',
    '- added-by: research-librarian',
    '- date: 2026-07-18',
  ].join('\n');
  const entries = parseEvidenceLog(withPreamble);
  assert.equal(entries.length, 1, 'preamble lines are skipped; one entry parsed');
  assert.equal(entries[0].id, 'EV-0001');
});

// ---- round-trip: byte-faithful for evidence log --------------------------------

test('serializeEvidenceLog round-trips a single entry byte-faithfully', () => {
  const entries = parseEvidenceLog(EV_FIXTURE_SINGLE);
  const serialized = serializeEvidenceLog(entries);
  assert.equal(serialized, EV_FIXTURE_SINGLE,
    'serialized output is byte-for-byte identical to the parsed input');
});

test('serializeEvidenceLog round-trips preserves unknown field (custom-field: kept)', () => {
  const entries = parseEvidenceLog(EV_FIXTURE_SINGLE);
  const serialized = serializeEvidenceLog(entries);
  assert.ok(serialized.includes('- custom-field: kept'), 'unknown field appears in serialized output');
});

test('serializeEvidenceLog round-trips two entries byte-faithfully', () => {
  const entries = parseEvidenceLog(EV_FIXTURE_TWO);
  const serialized = serializeEvidenceLog(entries);
  assert.equal(serialized, EV_FIXTURE_TWO,
    'two-entry serialized output is byte-for-byte identical to the parsed input');
});

test('serializeEvidenceLog reproduces empty locator as "- locator:" (no trailing space)', () => {
  const entries = parseEvidenceLog(EV_FIXTURE_TWO);
  const serialized = serializeEvidenceLog(entries);
  assert.ok(serialized.includes('- locator:\n'), 'empty locator serializes without trailing space');
});

// ---- parseSources: basic parsing -----------------------------------------------

test('parseSources returns an array of entries', () => {
  const entries = parseSources(SRC_FIXTURE_SINGLE);
  assert.ok(Array.isArray(entries), 'result is an array');
  assert.equal(entries.length, 1, 'one entry parsed');
});

test('parseSources parses id and handle from the heading', () => {
  const entries = parseSources(SRC_FIXTURE_SINGLE);
  assert.equal(entries[0].id, 'SRC-0001');
  assert.equal(entries[0].handle, 'Test Book');
});

test('parseSources parses all ten known fields', () => {
  const entries = parseSources(SRC_FIXTURE_SINGLE);
  const e = entries[0];
  assert.equal(e.type, 'book');
  assert.equal(e.nature, 'secondary');
  assert.equal(e.author, 'Test, Author');
  assert.equal(e.title, 'The Test Book');
  assert.equal(e.year, 2024, 'year is stored as integer');
  assert.equal(e.publisher, 'Test Press');
  assert.equal(e.identifier, '');
  assert.equal(e.url, '');
  assert.equal(e.accessed, '');
  assert.equal(e['retrieval-status'], 'stable');
});

test('parseSources coerces year to integer', () => {
  const entries = parseSources(SRC_FIXTURE_SINGLE);
  assert.equal(typeof entries[0].year, 'number', 'year is a number');
  assert.equal(entries[0].year, 2024);
});

test('parseSources puts unknown field into extra map', () => {
  const entries = parseSources(SRC_FIXTURE_SINGLE);
  assert.ok(entries[0].extra, 'extra map exists');
  assert.equal(entries[0].extra['custom-field'], 'kept', 'unknown field is in extra');
  assert.ok(!Object.prototype.hasOwnProperty.call(entries[0], 'custom-field'),
    'unknown field is not on the entry object directly');
});

// ---- round-trip: byte-faithful for sources ------------------------------------

test('serializeSources round-trips a single entry byte-faithfully', () => {
  const entries = parseSources(SRC_FIXTURE_SINGLE);
  const serialized = serializeSources(entries);
  assert.equal(serialized, SRC_FIXTURE_SINGLE,
    'serialized output is byte-for-byte identical to the parsed input');
});

test('serializeSources round-trips preserves unknown field (custom-field: kept)', () => {
  const entries = parseSources(SRC_FIXTURE_SINGLE);
  const serialized = serializeSources(entries);
  assert.ok(serialized.includes('- custom-field: kept'), 'unknown field appears in serialized output');
});

// ---- parse against the committed sample book files (read-only) -----------------

test('parseEvidenceLog handles the committed sample book evidence-log.md', () => {
  const samplePath = join(__dirname, '..', '..', 'examples', 'sample-book', 'research', 'evidence-log.md');
  const text = readFileSync(samplePath, 'utf8');
  const entries = parseEvidenceLog(text);
  assert.equal(entries.length, 10, 'ten EV entries in the sample book');
  assert.equal(entries[0].id, 'EV-0001');
  assert.equal(entries[9].id, 'EV-0010');
  // Spot-check: EV-0005 has status interpretation, which is a resolvedStatus.
  const ev5 = entries.find(e => e.id === 'EV-0005');
  assert.ok(ev5, 'EV-0005 is present');
  assert.ok(resolvedStatuses.has(ev5.status), 'EV-0005 status (interpretation) is in resolvedStatuses');
});

test('parseSources handles the committed sample book sources.md', () => {
  const samplePath = join(__dirname, '..', '..', 'examples', 'sample-book', 'research', 'sources.md');
  const text = readFileSync(samplePath, 'utf8');
  const entries = parseSources(text);
  assert.equal(entries.length, 6, 'six SRC entries in the sample book (SRC-0006 added per TSK-057 (Phase 1 gate verification) review fixture correction)');
  assert.equal(entries[0].id, 'SRC-0001');
  assert.equal(entries[3].id, 'SRC-0004');
  assert.equal(entries[4].id, 'SRC-0005');
  assert.equal(entries[5].id, 'SRC-0006');
  // Spot-check: year is parsed as integer.
  assert.equal(typeof entries[0].year, 'number', 'year is a number');
  assert.equal(entries[0].year, 2015);
});

// ---- verbatim field (OPP-D03: quote fidelity and source packets) ---------------
// D-07 (claim ledger with stable IDs) amendment: verbatim is an OPTIONAL, named,
// validated EV field holding the exact source text for quote-fidelity checking.
// An EV entry without it must parse and round-trip exactly as before (case 2).

const EV_FIXTURE_VERBATIM = [
  '### EV-0001 (verbatim field)',
  '- claim: The source is quoted directly in the chapter.',
  '- source: SRC-0001',
  '- locator: p. 8',
  '- verbatim: The exact words as they appear in the source.',
  '- confidence: high',
  '- status: verified',
  '- added-by: research-librarian',
  '- date: 2026-07-18',
].join('\n');

test('parseEvidenceLog parses the optional verbatim field as a named, known field (case 1)', () => {
  const entries = parseEvidenceLog(EV_FIXTURE_VERBATIM);
  assert.equal(entries[0].verbatim, 'The exact words as they appear in the source.');
  assert.ok(!Object.prototype.hasOwnProperty.call(entries[0].extra, 'verbatim'),
    'verbatim is a named field, not routed through the extra map');
});

test('serializeEvidenceLog round-trips an entry with verbatim byte-faithfully, preserving field order (case 1)', () => {
  const entries = parseEvidenceLog(EV_FIXTURE_VERBATIM);
  const serialized = serializeEvidenceLog(entries);
  assert.equal(serialized, EV_FIXTURE_VERBATIM,
    'serialized output is byte-for-byte identical, including the verbatim field position');
});

test('parseEvidenceLog: an EV entry WITHOUT verbatim still parses and behaves exactly as before (case 2)', () => {
  // EV_FIXTURE_SINGLE (defined above) has no verbatim field.
  const entries = parseEvidenceLog(EV_FIXTURE_SINGLE);
  assert.equal(entries[0].verbatim, undefined, 'verbatim is undefined when absent, like any other optional field');
  const serialized = serializeEvidenceLog(entries);
  assert.equal(serialized, EV_FIXTURE_SINGLE, 'entries without verbatim round-trip unchanged (case 2)');
});

// ---- fieldOrder preservation ---------------------------------------------------

test('_fieldOrder captures the original field sequence including unknown fields', () => {
  const entries = parseEvidenceLog(EV_FIXTURE_SINGLE);
  const fieldOrder = entries[0]._fieldOrder;
  assert.ok(Array.isArray(fieldOrder), '_fieldOrder is an array');
  // custom-field should appear after date (it is the last field in the fixture).
  const dateIdx = fieldOrder.indexOf('date');
  const customIdx = fieldOrder.indexOf('custom-field');
  assert.ok(dateIdx !== -1, 'date is in _fieldOrder');
  assert.ok(customIdx !== -1, 'custom-field is in _fieldOrder');
  assert.ok(customIdx > dateIdx, 'custom-field appears after date in the original order');
});

// ---- Promise ledger (ADR-0033, promise ledger) -----------------------------------

import * as ledgerModule from '../../hooks/lib/ledger.mjs';

const PROM_ENTRIES =
  '### PROM-0001 (choosing the inputs)\n' +
  '- promise: The reader will learn how to choose the first sources.\n' +
  '- due: 02-finding-your-network\n' +
  '- status: open\n' +
  '- added-by: author\n' +
  '- date: 2026-12-12\n' +
  '- note: an unknown field that must round-trip\n' +
  '\n' +
  '### PROM-0002 (the compounding effect)\n' +
  '- promise: The reader will see why a small network compounds.\n' +
  '- due: 06-the-compounding-effect\n' +
  '- status: withdrawn\n' +
  '- added-by: structure-architect\n' +
  '- date: 2026-12-13';

const PROM_FIXTURE = '# Promise Ledger\n\nFree preamble the parser must ignore.\n\n' + PROM_ENTRIES + '\n';

test('parsePromiseLedger reads the five known fields, the handle, and the heading line number', () => {
  const entries = ledgerModule.parsePromiseLedger(PROM_FIXTURE);
  assert.equal(entries.length, 2);
  assert.equal(entries[0].id, 'PROM-0001');
  assert.equal(entries[0].handle, 'choosing the inputs');
  assert.equal(entries[0].promise, 'The reader will learn how to choose the first sources.');
  assert.equal(entries[0].due, '02-finding-your-network');
  assert.equal(entries[0].status, 'open');
  assert.equal(entries[0]['added-by'], 'author');
  assert.equal(entries[0].date, '2026-12-12');
  assert.equal(entries[0].line, 5, 'the heading is on line 5 of the file');
  assert.equal(entries[1].line, 13, 'the second heading is on line 13');
  assert.equal(entries[1].status, 'withdrawn');
});

test('parsePromiseLedger keeps unknown fields in extra and round-trips them (S-08 Rule 2)', () => {
  const entries = ledgerModule.parsePromiseLedger(PROM_FIXTURE);
  assert.deepEqual(entries[0].extra, { note: 'an unknown field that must round-trip' });
  assert.equal(ledgerModule.serializePromiseLedger(entries), PROM_ENTRIES);
});

test('parsePromiseLedger: a field called `line` or `paid` stays an unknown field and serializes untouched', () => {
  const text = '### PROM-0003 (odd)\n- promise: p\n- due: d\n- status: open\n- added-by: author\n- date: 2026-12-12\n- line: not a number\n- paid: yes';
  const entries = ledgerModule.parsePromiseLedger(text);
  assert.equal(entries[0].line, 1, 'the entry line is the heading line');
  assert.deepEqual(entries[0].extra, { line: 'not a number', paid: 'yes' });
  assert.equal(ledgerModule.serializePromiseLedger(entries), text);
});

test('parsePromiseLedger reads \r\n endings exactly as \n endings', () => {
  const lf = ledgerModule.parsePromiseLedger(PROM_FIXTURE);
  const crlf = ledgerModule.parsePromiseLedger(PROM_FIXTURE.replace(/\n/g, '\r\n'));
  assert.deepEqual(crlf, lf);
});

test('parsePromiseLedger: missing and empty fields are left for the engine to judge, never thrown on', () => {
  const entries = ledgerModule.parsePromiseLedger('### PROM-0004 (bare)\n- promise:\n- due: x\n');
  assert.equal(entries.length, 1);
  assert.equal(entries[0].promise, '');
  assert.equal(entries[0].status, undefined);
});

test('parsePromiseLedger ignores a heading that is not a PROM ID with four digits, and non-strings', () => {
  const text = '### PROM-12 (short)\n- promise: p\n\n### PRM-0001 (wrong prefix)\n- promise: p\n\n### PROM-0001 truncated\n### PROM-0002 (ok)\n';
  const entries = ledgerModule.parsePromiseLedger(text);
  assert.deepEqual(entries.map(e => e.id), ['PROM-0002']);
  assert.deepEqual(ledgerModule.parsePromiseLedger(undefined), []);
  assert.deepEqual(ledgerModule.parsePromiseLedger(null), []);
  assert.deepEqual(ledgerModule.parsePromiseLedger(42), []);
});

test('parsePromiseLedger never throws on malformed text', () => {
  const inputs = ['', '###', '### PROM-0001 (', '### PROM-0001 ()\n- ', '\0\0\0', '\u0001\u0002### PROM-0001 (x)', '- promise: orphan bullet', 'x'.repeat(50000)];
  for (const input of inputs) {
    assert.doesNotThrow(() => ledgerModule.parsePromiseLedger(input));
  }
});

test('parseEvidenceLog entries gain no `line` property (the new line field is promise-ledger only)', () => {
  const entries = parseEvidenceLog('### EV-0001 (a)\n- claim: c\n- status: verified\n');
  assert.equal(Object.prototype.hasOwnProperty.call(entries[0], 'line'), false);
});

// ---- Blank lines between a heading and its first field ------------------------------
// An author naturally leaves a blank line under a heading. The parser once ended the entry
// there, so the entry read as having no fields and the bullets below it were dropped
// without a word. Blank lines before the first field are now skipped; once a field has been
// read, a blank line still ends the entry.

test('parsePromiseLedger reads the fields under a heading followed by blank lines', () => {
  const text = '### PROM-0001 (spaced)\n\n- promise: p\n- due: 02-b\n- status: open\n- added-by: author\n- date: 2026-12-12\n\n\n### PROM-0002 (tight)\n- promise: q\n';
  const entries = ledgerModule.parsePromiseLedger(text);
  assert.deepEqual(entries.map(e => e.id), ['PROM-0001', 'PROM-0002']);
  assert.equal(entries[0].promise, 'p');
  assert.equal(entries[0].status, 'open');
  assert.equal(entries[0].date, '2026-12-12');
  assert.equal(entries[0].line, 1, 'the entry line is still the heading line');
  assert.equal(entries[1].promise, 'q');
});

test('parseEvidenceLog and parseSources read fields under a heading followed by blank lines', () => {
  const ev = parseEvidenceLog('### EV-0001 (spaced)\n\n\n- claim: c\n- status: verified\n');
  assert.equal(ev[0].claim, 'c');
  assert.equal(ev[0].status, 'verified');
  const src = parseSources('### SRC-0001 (spaced)\n\n- type: book\n- year: 1999\n');
  assert.equal(src[0].type, 'book');
  assert.equal(src[0].year, 1999);
});

test('a blank line after the first field still ends the entry', () => {
  const entries = parseEvidenceLog('### EV-0001 (a)\n- claim: c\n\n- status: verified\n');
  assert.equal(entries[0].claim, 'c');
  assert.equal(entries[0].status, undefined, 'a bullet after the blank line is not a field');
  assert.deepEqual(entries[0]._fieldOrder, ['claim']);
});

test('blank lines under a heading never reach past the next heading', () => {
  const entries = parseEvidenceLog('### EV-0001 (empty)\n\n### EV-0002 (b)\n- claim: c\n');
  assert.deepEqual(entries.map(e => e.id), ['EV-0001', 'EV-0002']);
  assert.deepEqual(entries[0]._fieldOrder, [], 'the empty entry stays empty');
  assert.equal(entries[1].claim, 'c');
});

test('a spaced entry serializes back in the standard form, with no blank line under its heading', () => {
  const entries = ledgerModule.parsePromiseLedger('### PROM-0003 (spaced)\n\n- promise: p\n- due: d\n');
  assert.equal(ledgerModule.serializePromiseLedger(entries), '### PROM-0003 (spaced)\n- promise: p\n- due: d');
});

test('serializePromiseLedger writes a programmatic entry in the canonical field order', () => {
  const text = ledgerModule.serializePromiseLedger([{
    id: 'PROM-0009', handle: 'built in code', extra: {}, _fieldOrder: [],
    date: '2026-12-12', 'added-by': 'author', status: 'open', due: 'x', promise: 'p'
  }]);
  assert.equal(text, '### PROM-0009 (built in code)\n- promise: p\n- due: x\n- status: open\n- added-by: author\n- date: 2026-12-12');
});
