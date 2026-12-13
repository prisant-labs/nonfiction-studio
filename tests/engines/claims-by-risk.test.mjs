// tests/engines/claims-by-risk.test.mjs
// what-it-is:   tests for ADR-0031 (claim risk field), the visibility half: `ns-claims --by-risk` and
//               the doctor's risk and routine_mode findings
// what-it-does: spawns the real bin/ns-claims against sample-book clones and pins the listing: six
//               groups in code-point order, every entry with its status, added-by and citing chapters,
//               an invalid value shown under `unclassified`, --chapter scope, byte-identical --json, exit
//               codes, and mutual exclusion with the other modes. Runs the doctor engine on clones and
//               pins its two risk findings (an invalid value; a `routine` entry not added by the author)
//               and its two routine_mode reports (an invalid value is a config finding; a value stricter
//               than the check's mode is a notice)
// why:          ADR-0031 Decision 4 makes every `routine` entry visible, because marking a claim routine
//               is how its gap stops blocking, and only the author may do it
// mutation proof: a doctor that skips the added-by test, or reads an invalid value as valid, turns the
//               two finding tests red; a listing that drops the unclassified group turns the grouping
//               test red
// runner:       node --test "tests/engines/*.test.mjs"

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync, cpSync, mkdtempSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import { runChecks } from '../../hooks/lib/doctor-engine.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO = join(__dirname, '..', '..');
const SAMPLE = join(REPO, 'examples', 'sample-book');
const NS_CLAIMS = join(REPO, 'bin', 'ns-claims');
const CH1 = 'chapters/01-listening-before-speaking.md';
const CH3 = 'chapters/03-tiering.md';

const tmpRoots = [];
function clone() {
  const base = join(os.tmpdir(), 'ns-claims-by-risk-test');
  mkdirSync(base, { recursive: true });
  const dir = mkdtempSync(base + '/clone-');
  cpSync(SAMPLE, dir, { recursive: true });
  tmpRoots.push(dir);
  return dir;
}
test.after(() => { for (const d of tmpRoots) rmSync(d, { recursive: true, force: true }); });

function evBlock(id, handle, { risk, addedBy = 'author', status = 'pending' } = {}) {
  const lines = ['### ' + id + ' (' + handle + ')', '- claim: A claim about ' + handle + '.', '- source: none',
    '- locator:', '- confidence: low'];
  if (risk !== undefined) lines.push('- risk: ' + risk);
  lines.push('- status: ' + status, '- added-by: ' + addedBy, '- date: 2026-12-12');
  return lines.join('\n');
}

/** Appends entries to the ledger; chapter 03 cites each entry whose `cite` is not false. */
function plant(root, entries) {
  const ledgerPath = join(root, 'research', 'evidence-log.md');
  const ledger = readFileSync(ledgerPath, 'utf8').replace(/\s*$/, '\n');
  writeFileSync(ledgerPath, ledger + '\n' + entries.map(e => evBlock(e.id, e.handle, e)).join('\n\n') + '\n', 'utf8');
  const body = ['# Tiering', ''];
  for (const e of entries.filter(x => x.cite !== false)) body.push('A sentence about ' + e.handle + '. [claim: ' + e.id + ']', '');
  writeFileSync(join(root, CH3), body.join('\n'), 'utf8');
}

const PLANTED = [
  { id: 'EV-0011', handle: 'allegation', risk: 'named-living-person', addedBy: 'research-librarian' },
  { id: 'EV-0012', handle: 'trivia', risk: 'routine' },
  { id: 'EV-0013', handle: 'agent routine', risk: 'routine', addedBy: 'fact-checker' },
  { id: 'EV-0014', handle: 'bad value', risk: 'trivial' },
  { id: 'EV-0015', handle: 'uncited dosage', risk: 'legal-medical-financial', cite: false },
];

function byRisk(root, args = []) {
  return spawnSync(process.execPath, [NS_CLAIMS, '--project=' + root, '--by-risk', ...args], { encoding: 'utf8' });
}
function byRiskJson(root, args = []) {
  const r = byRisk(root, ['--json', ...args]);
  return { status: r.status, stderr: r.stderr, stdout: r.stdout, json: r.stdout.trim() ? JSON.parse(r.stdout) : null };
}
const group = (json, risk) => json.groups.find(g => g.risk === risk);

// ---- ns-claims --by-risk ------------------------------------------------------------------------

test('ADR-0031: --by-risk --json lists six groups in code-point order and exits 0', () => {
  const root = clone();
  plant(root, PLANTED);
  const { status, json, stderr } = byRiskJson(root);
  assert.equal(status, 0, stderr);
  assert.deepEqual(json.groups.map(g => g.risk),
    ['contested-science', 'legal-medical-financial', 'named-living-person', 'quoted-material', 'routine', 'unclassified']);
  assert.deepEqual(group(json, 'contested-science').entries, []);
  assert.deepEqual(json.counts, {
    'contested-science': 0, 'legal-medical-financial': 1, 'named-living-person': 1,
    'quoted-material': 0, 'routine': 2, 'unclassified': 11,
  });
});

test('ADR-0031: each entry carries its status, added-by and the chapters that cite it', () => {
  const root = clone();
  plant(root, PLANTED);
  const { json } = byRiskJson(root);
  assert.deepEqual(group(json, 'named-living-person').entries, [
    { id: 'EV-0011', handle: 'allegation', status: 'pending', 'added-by': 'research-librarian', chapters: [CH3] },
  ]);
  assert.deepEqual(group(json, 'routine').entries.map(e => [e.id, e['added-by']]),
    [['EV-0012', 'author'], ['EV-0013', 'fact-checker']]);
  assert.deepEqual(group(json, 'legal-medical-financial').entries[0].chapters, [], 'an uncited entry lists no chapters');
  const ev1 = group(json, 'unclassified').entries.find(e => e.id === 'EV-0001');
  assert.deepEqual(ev1.chapters, [CH1]);
  assert.equal(ev1.status, 'verified');
});

test('ADR-0031: a [quote: EV-nnnn] anchor counts as a citation too', () => {
  const root = clone();
  plant(root, PLANTED);
  writeFileSync(join(root, CH3), readFileSync(join(root, CH3), 'utf8') + '\nShe said "take it daily." [quote: EV-0015]\n', 'utf8');
  const { json } = byRiskJson(root);
  assert.deepEqual(group(json, 'legal-medical-financial').entries[0].chapters, [CH3]);
});

test('ADR-0031: an invalid value is listed as unclassified, with the value it carries', () => {
  const root = clone();
  plant(root, PLANTED);
  const { json } = byRiskJson(root);
  const bad = group(json, 'unclassified').entries.find(e => e.id === 'EV-0014');
  assert.equal(bad.invalid, 'trivial');
  const plain = group(json, 'unclassified').entries.find(e => e.id === 'EV-0001');
  assert.ok(!('invalid' in plain), 'an entry with no value has no invalid key');
});

test('ADR-0031: --by-risk --json is byte-identical across runs and entries are sorted by ID', () => {
  const root = clone();
  plant(root, PLANTED);
  const a = byRisk(root, ['--json']).stdout;
  const b = byRisk(root, ['--json']).stdout;
  assert.equal(a, b);
  const ids = group(JSON.parse(a), 'unclassified').entries.map(e => e.id);
  assert.deepEqual(ids, [...ids].sort());
});

test('ADR-0031: --by-risk --chapter lists only entries that chapter cites', () => {
  const root = clone();
  plant(root, PLANTED);
  const { status, json } = byRiskJson(root, ['--chapter=03-tiering']);
  assert.equal(status, 0);
  assert.equal(json.scope, '03-tiering');
  const all = json.groups.flatMap(g => g.entries.map(e => e.id));
  assert.deepEqual(all.sort(), ['EV-0011', 'EV-0012', 'EV-0013', 'EV-0014']);
});

test('ADR-0031: --by-risk text output names each group, its entries and the routine entries\' added-by', () => {
  const root = clone();
  plant(root, PLANTED);
  const r = byRisk(root);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^routine \(2\)$/m);
  assert.match(r.stdout, /EV-0013 \(agent routine\): pending, added-by fact-checker; cited in chapters\/03-tiering\.md/);
  assert.match(r.stdout, /EV-0014 \(bad value\): pending, added-by author; invalid risk "trivial"; cited in chapters\/03-tiering\.md/);
  assert.match(r.stdout, /EV-0015 \(uncited dosage\): pending, added-by author; not cited/);
  assert.match(r.stdout, /^contested-science \(0\)$/m);
});

test('ADR-0031: --by-risk is a distinct mode', () => {
  const root = clone();
  for (const other of ['--quotes', '--packets', '--promises', '--html']) {
    const r = byRisk(root, [other]);
    assert.equal(r.status, 2, other + ': ' + r.stdout);
  }
});

test('ADR-0031: --by-risk exits 2 without an evidence log', () => {
  const root = clone();
  rmSync(join(root, 'research', 'evidence-log.md'));
  assert.equal(byRisk(root).status, 2);
});

// ---- ns-doctor --------------------------------------------------------------------------------------

test('ADR-0031: the doctor reports an invalid risk value as an evidence-grammar finding', () => {
  const root = clone();
  plant(root, PLANTED);
  const { findings } = runChecks(root);
  const f = findings.find(x => x.type === 'ev-grammar.malformed-entry' && x.path === 'research/evidence-log.md#EV-0014');
  assert.ok(f, JSON.stringify(findings, null, 2));
  assert.match(f.message, /risk "trivial" is not one of: routine, named-living-person/);
  assert.ok(!findings.some(x => x.path === 'research/evidence-log.md#EV-0011' && x.type.startsWith('ev-grammar')),
    'a valid value is not a finding');
});

test('ADR-0031: the doctor reports a routine entry whose added-by is not author, and only that one', () => {
  const root = clone();
  plant(root, PLANTED);
  const { findings } = runChecks(root);
  const risk = findings.filter(x => x.type === 'ev-risk.routine-not-author');
  assert.deepEqual(risk.map(x => x.path), ['research/evidence-log.md#EV-0013']);
  assert.match(risk[0].message, /added-by "fact-checker"/);
});

test('ADR-0031: the doctor reports a routine_mode other than warn or block as a config finding', () => {
  const root = clone();
  const configPath = join(root, '_nonfiction-studio', 'config.json');
  const config = JSON.parse(readFileSync(configPath, 'utf8'));
  config.gate.checks.claim_coverage.routine_mode = 'off';
  writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf8');
  const { findings } = runChecks(root);
  const f = findings.find(x => x.path === '_nonfiction-studio/config.json#gate.checks.claim_coverage.routine_mode');
  assert.ok(f, JSON.stringify(findings, null, 2));
  assert.equal(f.type, 'shape.config-violation');
});

test('ADR-0031: the doctor notes a routine_mode stricter than the check\'s mode, which the gate clamps', () => {
  const root = clone();
  const configPath = join(root, '_nonfiction-studio', 'config.json');
  const config = JSON.parse(readFileSync(configPath, 'utf8'));
  config.gate.checks.claim_coverage = { enabled: true, mode: 'warn', routine_mode: 'block' };
  writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf8');
  const { findings, notices } = runChecks(root);
  assert.ok(notices.some(n => n.type === 'config-coercion.routine-mode'), JSON.stringify(notices, null, 2));
  assert.ok(!findings.some(x => x.path.includes('routine_mode')), 'a clamped value is valid, so not a finding');
});

test('ADR-0031: a sample book with no risk values and no routine_mode gets no new doctor output', () => {
  const root = clone();
  const { findings, notices } = runChecks(root);
  assert.ok(!findings.some(x => x.type.startsWith('ev-risk') || /risk|routine/.test(x.message)), JSON.stringify(findings));
  assert.ok(!notices.some(n => /routine/.test(n.type)), JSON.stringify(notices));
});
