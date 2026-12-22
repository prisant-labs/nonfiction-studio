// tests/engines/risk-by.test.mjs
// what-it-is:   tests for the optional `risk-by` field on evidence-log entries, which ADR-0036
//               (publish readiness and risk-by), Decision 8, adds to ADR-0031 (claim risk field)
// what-it-does: pins the parser (risk-by is a known field, placed after `risk` in the canonical order,
//               and an entry with or without it round-trips byte-faithfully) and the doctor's routine
//               finding, which reads `risk-by` and falls back to `added-by` only when `risk-by` is absent
//               or blank. Runs the doctor engine on sample-book clones with planted entries.
// why:          `added-by` records who logged an entry, not who set its risk, so an author who marked an
//               agent-created entry routine used to get a finding that never cleared (ADR-0036 Decision 8)
// mutation proof: a doctor that ignores `risk-by` and reads only `added-by` fails both direction tests
//               ("the author's risk-by clears it" and "an agent's risk-by keeps it"); a doctor that reads
//               only `risk-by`, with no fallback, fails the fallback test; a doctor that treats a blank
//               `risk-by:` line as a value fails the blank-line test; a parser that leaves `risk-by` out
//               of the known fields fails the parser tests
// runner:       node --test "tests/engines/*.test.mjs"

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync, cpSync, mkdtempSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import { runChecks } from '../../hooks/lib/doctor-engine.mjs';
import { parseEvidenceLog, serializeEvidenceLog } from '../../hooks/lib/ledger.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO = join(__dirname, '..', '..');
const SAMPLE = join(REPO, 'examples', 'sample-book');

const tmpRoots = [];
function clone() {
  const base = join(os.tmpdir(), 'ns-risk-by-test');
  mkdirSync(base, { recursive: true });
  const dir = mkdtempSync(base + '/clone-');
  cpSync(SAMPLE, dir, { recursive: true });
  tmpRoots.push(dir);
  return dir;
}
test.after(() => { for (const d of tmpRoots) rmSync(d, { recursive: true, force: true }); });

/**
 * One evidence entry. `riskBy` undefined writes no risk-by line; an empty string writes a blank
 * `- risk-by:` line.
 */
function evBlock(id, handle, { risk, riskBy, addedBy = 'author' } = {}) {
  const lines = ['### ' + id + ' (' + handle + ')', '- claim: A claim about ' + handle + '.', '- source: none',
    '- locator:', '- confidence: low'];
  if (risk !== undefined) lines.push('- risk: ' + risk);
  if (riskBy !== undefined) lines.push(riskBy === '' ? '- risk-by:' : '- risk-by: ' + riskBy);
  lines.push('- status: pending', '- added-by: ' + addedBy, '- date: 2026-12-22');
  return lines.join('\n');
}

function plant(root, entries) {
  const ledgerPath = join(root, 'research', 'evidence-log.md');
  const ledger = readFileSync(ledgerPath, 'utf8').replace(/\s*$/, '\n');
  writeFileSync(ledgerPath, ledger + '\n' + entries.map(e => evBlock(e.id, e.handle, e)).join('\n\n') + '\n', 'utf8');
}

function routineFindings(entries) {
  const root = clone();
  plant(root, entries);
  return runChecks(root).findings.filter(f => f.type === 'ev-risk.routine-not-author');
}

// ---- parser ---------------------------------------------------------------------------------------

test('ADR-0036: the parser reads risk-by as a known field, not an extra one', () => {
  const [entry] = parseEvidenceLog(evBlock('EV-0001', 'one', { risk: 'routine', riskBy: 'author', addedBy: 'research-librarian' }) + '\n');
  assert.equal(entry['risk-by'], 'author');
  assert.ok(!Object.prototype.hasOwnProperty.call(entry.extra, 'risk-by'), JSON.stringify(entry.extra));
});

test('ADR-0036: an entry with risk-by, and one without, round-trip byte-faithfully', () => {
  const text = evBlock('EV-0001', 'one', { risk: 'routine', riskBy: 'author', addedBy: 'research-librarian' }) + '\n\n' +
    evBlock('EV-0002', 'two', { risk: 'contested-science' }) + '\n\n' +
    evBlock('EV-0003', 'three', { risk: 'routine', riskBy: '' });
  // The serializer joins entries with one blank line and adds no trailing newline.
  assert.equal(serializeEvidenceLog(parseEvidenceLog(text)), text);
});

test('ADR-0036: a programmatic entry writes risk-by right after risk', () => {
  const out = serializeEvidenceLog([{
    id: 'EV-0009', handle: 'built', extra: {},
    claim: 'A claim.', source: 'none', locator: '', confidence: 'low',
    risk: 'named-living-person', 'risk-by': 'research-librarian',
    status: 'pending', 'added-by': 'research-librarian', date: '2026-12-22'
  }]);
  const lines = out.split('\n');
  const at = lines.indexOf('- risk: named-living-person');
  assert.ok(at > 0, out);
  assert.equal(lines[at + 1], '- risk-by: research-librarian', out);
});

// ---- doctor: the routine finding reads risk-by --------------------------------------------------------

test('ADR-0036: the author\'s risk-by clears the finding on an entry an agent added', () => {
  const found = routineFindings([
    { id: 'EV-0021', handle: 'agent logged, author routine', risk: 'routine', riskBy: 'author', addedBy: 'research-librarian' },
  ]);
  assert.deepEqual(found, []);
});

test('ADR-0036: an agent\'s risk-by keeps the finding on an entry the author added', () => {
  const found = routineFindings([
    { id: 'EV-0022', handle: 'author logged, agent routine', risk: 'routine', riskBy: 'fact-checker', addedBy: 'author' },
  ]);
  assert.deepEqual(found.map(f => f.path), ['research/evidence-log.md#EV-0022']);
  assert.match(found[0].message, /risk-by "fact-checker"/);
});

test('ADR-0036: with no risk-by line, the finding falls back to added-by, as before', () => {
  const found = routineFindings([
    { id: 'EV-0023', handle: 'agent routine, no risk-by', risk: 'routine', addedBy: 'fact-checker' },
    { id: 'EV-0024', handle: 'author routine, no risk-by', risk: 'routine', addedBy: 'author' },
  ]);
  assert.deepEqual(found.map(f => f.path), ['research/evidence-log.md#EV-0023']);
  assert.match(found[0].message, /added-by "fact-checker"/);
});

test('ADR-0036: a blank risk-by line counts as absent, so added-by decides', () => {
  const found = routineFindings([
    { id: 'EV-0025', handle: 'blank, agent added', risk: 'routine', riskBy: '', addedBy: 'research-librarian' },
    { id: 'EV-0026', handle: 'blank, author added', risk: 'routine', riskBy: '', addedBy: 'author' },
  ]);
  assert.deepEqual(found.map(f => f.path), ['research/evidence-log.md#EV-0025']);
  assert.match(found[0].message, /added-by "research-librarian"/);
});

test('ADR-0036: risk-by never raises a finding on an entry that is not routine', () => {
  const found = routineFindings([
    { id: 'EV-0027', handle: 'agent higher value', risk: 'named-living-person', riskBy: 'research-librarian', addedBy: 'research-librarian' },
    { id: 'EV-0028', handle: 'no risk at all', riskBy: 'fact-checker', addedBy: 'fact-checker' },
  ]);
  assert.deepEqual(found, []);
});

test('ADR-0036: the finding tells the author how to confirm a routine mark they made', () => {
  const found = routineFindings([
    { id: 'EV-0029', handle: 'agent routine', risk: 'routine', addedBy: 'fact-checker' },
  ]);
  assert.match(found[0].message, /risk-by: author/);
});
