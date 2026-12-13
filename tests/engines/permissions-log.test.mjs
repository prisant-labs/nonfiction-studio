// tests/engines/permissions-log.test.mjs
// what-it-is:   tests for ADR-0032 (provenance and attestations), Decision 5: the permissions log at
//               research/permissions.md
// what-it-does: pins the parser (PERM headings, the ten known fields, unknown fields kept, CRLF read as
//               LF, a blank line before the first bullet skipped, a non-string read as no entries) and the
//               doctor's grammar check on sample-book clones: a valid log is silent; a missing item, type
//               or status, a status outside the four values, a not-required entry with no reason, and an
//               evidence item that is not an EV ID are each reported; a book that has not adopted the
//               claims element, or has no log, gets no new output
// why:          the log is how a book records what may need a rights holder's permission; the doctor
//               is the one place that tells the author an entry is malformed
// mutation proof: a doctor that skips the reason rule, accepts any status, or skips the EV ID test turns
//               the matching test red; a doctor that ignores adoption turns the adoption test red
// runner:       node --test "tests/engines/*.test.mjs"

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync, cpSync, mkdtempSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import { parsePermissionsLog, PERMISSION_STATUSES } from '../../hooks/lib/ledger.mjs';
import { runChecks } from '../../hooks/lib/doctor-engine.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO = join(__dirname, '..', '..');
const SAMPLE = join(REPO, 'examples', 'sample-book');

const tmpRoots = [];
function clone() {
  const base = join(os.tmpdir(), 'ns-permissions-log-test');
  mkdirSync(base, { recursive: true });
  const dir = mkdtempSync(base + '/clone-');
  cpSync(SAMPLE, dir, { recursive: true });
  tmpRoots.push(dir);
  return dir;
}
test.after(() => { for (const d of tmpRoots) rmSync(d, { recursive: true, force: true }); });

const VALID_LOG = [
  '# Permissions Log',
  '',
  'Free preamble text.',
  '',
  '### PERM-0001 (epigraph, opening lines)',
  '- item: Opening two sentences of the 1968 essay, 41 words',
  '- type: epigraph',
  '- holder: The estate',
  '- chapters: 01-listening-before-speaking',
  '- evidence: EV-0001',
  '- status: granted',
  '- grant: contracts/estate-permission.pdf',
  '- added-by: author',
  '- date: 2026-11-01',
  '',
  '### PERM-0002 (survey quotation)',
  '- item: One-sentence quotation from the 2024 survey report',
  '- type: quotation',
  '- holder:',
  '- chapters: 02-the-quiet-room',
  '- evidence: EV-0002, EV-0003',
  '- status: needed',
  '- added-by: research-librarian',
  '- date: 2026-12-12',
  '',
  '### PERM-0003 (court ruling excerpt)',
  '- item: Two sentences from a published court opinion',
  '- type: quotation',
  '- status: not-required',
  '- reason: A government court opinion; counsel confirmed it.',
  '- shelf: top drawer',
  '',
].join('\n');

function writeLog(root, text) {
  writeFileSync(join(root, 'research', 'permissions.md'), text, 'utf8');
}
function permFindings(root) {
  return runChecks(root).findings.filter(f => f.type.startsWith('perm-'));
}
/** A one-entry log with the given bullet lines under PERM-0001. */
function oneEntry(lines) {
  return '# Permissions Log\n\n### PERM-0001 (test item)\n' + lines.map(l => '- ' + l).join('\n') + '\n';
}

// ---- parser -------------------------------------------------------------------------------------

test('ADR-0032 D5: the parser reads PERM entries, their known fields, and keeps an unknown field', () => {
  const entries = parsePermissionsLog(VALID_LOG);
  assert.deepEqual(entries.map(e => e.id), ['PERM-0001', 'PERM-0002', 'PERM-0003']);
  assert.equal(entries[0].handle, 'epigraph, opening lines');
  assert.equal(entries[0].item, 'Opening two sentences of the 1968 essay, 41 words');
  assert.equal(entries[0].type, 'epigraph');
  assert.equal(entries[0].holder, 'The estate');
  assert.equal(entries[0].chapters, '01-listening-before-speaking');
  assert.equal(entries[0].evidence, 'EV-0001');
  assert.equal(entries[0].status, 'granted');
  assert.equal(entries[0].grant, 'contracts/estate-permission.pdf');
  assert.equal(entries[0]['added-by'], 'author');
  assert.equal(entries[0].date, '2026-11-01');
  assert.equal(entries[1].holder, '');
  assert.equal(entries[2].reason, 'A government court opinion; counsel confirmed it.');
  assert.equal(entries[2].extra.shelf, 'top drawer');
  assert.equal(entries[0].line, 5);
});

test('ADR-0032 D5: the parser reads CRLF exactly as LF, skips a blank line before the first bullet, and never throws', () => {
  const lf = parsePermissionsLog(VALID_LOG);
  const crlf = parsePermissionsLog(VALID_LOG.replace(/\n/g, '\r\n'));
  assert.deepEqual(crlf, lf);
  const gap = parsePermissionsLog('### PERM-0009 (gap)\n\n- item: x\n- type: image\n- status: needed\n');
  assert.equal(gap.length, 1);
  assert.equal(gap[0].status, 'needed');
  assert.deepEqual(parsePermissionsLog(undefined), []);
  assert.deepEqual(parsePermissionsLog(null), []);
  assert.deepEqual(parsePermissionsLog('### PERM-12 (bad id)\n- item: x\n'), []);
});

test('ADR-0032 D5: the four status values are exactly needed, requested, granted, not-required', () => {
  assert.deepEqual([...PERMISSION_STATUSES], ['needed', 'requested', 'granted', 'not-required']);
});

// ---- doctor -------------------------------------------------------------------------------------

test('ADR-0032 D5: a valid permissions log gets no doctor finding', () => {
  const root = clone();
  writeLog(root, VALID_LOG);
  assert.deepEqual(permFindings(root), []);
});

test('ADR-0032 D5: the doctor reports a missing item, type and status in one finding', () => {
  const root = clone();
  writeLog(root, oneEntry(['holder: Someone', 'added-by: author']));
  const f = permFindings(root);
  assert.equal(f.length, 1);
  assert.equal(f[0].type, 'perm-grammar.malformed-entry');
  assert.equal(f[0].path, 'research/permissions.md#PERM-0001');
  assert.match(f[0].message, /^PERM-0001: /);
  assert.match(f[0].message, /missing required field "item"/);
  assert.match(f[0].message, /missing required field "type"/);
  assert.match(f[0].message, /missing required field "status"/);
});

test('ADR-0032 D5: the doctor reports a status outside the four values', () => {
  const root = clone();
  writeLog(root, oneEntry(['item: An image', 'type: image', 'status: fair-use']));
  const f = permFindings(root);
  assert.equal(f.length, 1);
  assert.match(f[0].message, /status "fair-use" is not one of: needed, requested, granted, not-required/);
});

test('ADR-0032 D5: the doctor reports a not-required entry with a missing or blank reason', () => {
  for (const lines of [
    ['item: A lyric', 'type: lyrics', 'status: not-required'],
    ['item: A lyric', 'type: lyrics', 'status: not-required', 'reason:'],
  ]) {
    const root = clone();
    writeLog(root, oneEntry(lines));
    const f = permFindings(root);
    assert.equal(f.length, 1, JSON.stringify(lines));
    assert.match(f[0].message, /status is not-required but "reason" is missing; only a reason from the author clears an item without a grant/);
  }
  const ok = clone();
  writeLog(ok, oneEntry(['item: A lyric', 'type: lyrics', 'status: not-required', 'reason: Public domain, published 1890.']));
  assert.deepEqual(permFindings(ok), []);
});

test('ADR-0032 D5: the doctor reports an evidence item that is not an EV ID, and accepts a blank list', () => {
  const root = clone();
  writeLog(root, oneEntry(['item: A quote', 'type: quotation', 'status: needed', 'evidence: EV-0001, SRC-0002, EV-12']));
  const f = permFindings(root);
  assert.equal(f.length, 1);
  assert.match(f[0].message, /evidence "SRC-0002" is not an EV ID \(EV-nnnn\)/);
  assert.match(f[0].message, /evidence "EV-12" is not an EV ID \(EV-nnnn\)/);
  assert.doesNotMatch(f[0].message, /"EV-0001"/);
  const blank = clone();
  writeLog(blank, oneEntry(['item: A quote', 'type: quotation', 'status: needed', 'evidence:']));
  assert.deepEqual(permFindings(blank), []);
});

test('ADR-0032 D5: an agent-added entry with a clearing status is not a grammar finding', () => {
  // The record says only the author clears an item, but the doctor cannot tell who changed a status
  // after the entry was added: added-by records who logged it. A finding here would never clear.
  const root = clone();
  writeLog(root, oneEntry(['item: A quote', 'type: quotation', 'status: granted', 'added-by: research-librarian']));
  assert.deepEqual(permFindings(root), []);
});

test('ADR-0032 D5: a book that has not adopted the claims element gets no permissions finding', () => {
  const root = clone();
  writeLog(root, oneEntry(['status: fair-use']));
  assert.equal(permFindings(root).length, 1);
  const metaPath = join(root, '_nonfiction-studio', 'meta.json');
  const meta = JSON.parse(readFileSync(metaPath, 'utf8'));
  meta.adoption = {
    date: '2026-12-12',
    elements: { chapters: 'adopted', style: 'adopted', brief: 'adopted', structure: 'adopted', claims: 'not-adopted' },
    shared_folders: []
  };
  writeFileSync(metaPath, JSON.stringify(meta, null, 2) + '\n', 'utf8');
  assert.deepEqual(permFindings(root), []);
});

test('ADR-0032 D5: a book with no permissions log prints exactly what it printed before', () => {
  const root = clone();
  const before = runChecks(root);
  assert.deepEqual(permFindings(root), []);
  writeLog(root, '# Permissions Log\n\nNothing logged yet.\n');
  assert.deepEqual(runChecks(root), before);
});
