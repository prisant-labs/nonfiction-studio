// tests/engines/promise-coverage-gate.test.mjs
// what-it-is:   gate tests for the promise_coverage check (ADR-0033, promise ledger)
// what-it-does: proves the check's entry rules in the order the ADR states them (no ledger means no
//               entry at all, even under an explicit --check list; disabled or off is skip; the
//               structure element not adopted is skip; otherwise findings take the configured mode),
//               its precedence under the double opt-in with no coercion, chapter scope (ADR-0025),
//               and that a book without a ledger gets exactly the gate report it got before the
//               check existed. AC-10's explicit-list case is the kill target of mutation M4
//               (emitting a skip entry when no ledger exists).
// runner:       node --test tests/engines/promise-coverage-gate.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, cpSync, mkdtempSync, rmSync
} from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import { runGate, DEFAULT_GATE, ALL_FLAGS, CHECK_REGISTRY } from '../../hooks/lib/gate-engine.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO = join(__dirname, '..', '..');
const EXAMPLES = join(REPO, 'examples');
const FIXTURES = join(EXAMPLES, 'fixtures');
const SAMPLE = join(EXAMPLES, 'sample-book');
const GOLDEN = join(FIXTURES, 'promise-ledger');
const PLANTED = join(FIXTURES, 'unpaid-promise');
const NS_GATE = join(REPO, 'bin', 'ns-gate');

const CH1 = 'chapters/01-listening-before-speaking.md';
const CH2_SLUG = '02-finding-your-network';

const tmpRoots = [];
function clone(source) {
  const base = join(os.tmpdir(), 'ns-promise-gate-test');
  mkdirSync(base, { recursive: true });
  const dir = mkdtempSync(base + '/clone-');
  cpSync(source, dir, { recursive: true });
  tmpRoots.push(dir);
  return dir;
}
test.after(() => { for (const d of tmpRoots) rmSync(d, { recursive: true, force: true }); });

const quiet = () => {};
const gate = (root, opts = {}) => runGate(root, Object.assign({ stderrFn: quiet }, opts));
const entry = (report, name) => report.checks.find(c => c.check === name);
const names = (report) => report.checks.map(c => c.check);
const withoutTs = (r) => (r.report ? Object.assign({}, r, { report: Object.assign({}, r.report, { ts: undefined }) }) : r);

function editConfig(root, fn) {
  const p = join(root, '_nonfiction-studio', 'config.json');
  const cfg = JSON.parse(readFileSync(p, 'utf8'));
  fn(cfg);
  writeFileSync(p, JSON.stringify(cfg, null, 2) + '\n', 'utf8');
}
function setGate(root, { mode, check }) {
  editConfig(root, cfg => {
    cfg.gate = cfg.gate || { mode: 'warn', checks: {} };
    cfg.gate.checks = cfg.gate.checks || {};
    if (mode !== undefined) cfg.gate.mode = mode;
    if (check !== undefined) cfg.gate.checks.promise_coverage = check;
  });
}

// The check names a book received before promise_coverage existed.
const BEFORE = [
  'claim_coverage', 'quote_fidelity', 'stylometry', 'prompt_scrub', 'continuity',
  'state_coherence', 'overlap', 'session_write_flag'
];

// ---- registration and defaults ---------------------------------------------------------

test('promise_coverage is registered under the flag `promises`, and warns by default', () => {
  assert.ok(ALL_FLAGS.includes('promises'));
  assert.deepEqual(CHECK_REGISTRY.find(r => r.flag === 'promises'), { flag: 'promises', reportName: 'promise_coverage' });
  assert.deepEqual(DEFAULT_GATE.checks.promise_coverage, { enabled: true, mode: 'warn' });
});

test('both shipped config templates carry promise_coverage with the default', () => {
  for (const p of [['templates', 'config-defaults.json'], ['templates', 'book-scaffold', '_nonfiction-studio', 'config.json']]) {
    const cfg = JSON.parse(readFileSync(join(REPO, ...p), 'utf8'));
    assert.deepEqual(cfg.gate.checks.promise_coverage, { enabled: true, mode: 'warn' }, p.join('/'));
  }
});

// ---- rule 1 and AC-10: no ledger, no entry, today's report ---------------------------------------

function ledgerlessBooks() {
  const books = [['sample-book', SAMPLE]];
  for (const d of readdirSync(FIXTURES).sort()) {
    const p = join(FIXTURES, d);
    if (existsSync(join(p, 'structure', 'promise-ledger.md'))) continue;
    if (!existsSync(join(p, '_nonfiction-studio')) && !existsSync(join(p, 'chapters')) && !existsSync(join(p, 'manuscript'))) continue;
    books.push([d, p]);
  }
  return books;
}

test('AC-10: the sample book and every committed fixture without a ledger get the same report, exit code and checks, with no --check, the full explicit list, and the list without `promises`', () => {
  const books = ledgerlessBooks();
  assert.ok(books.length >= 6, 'the sample book and the five older fixtures at least; got ' + books.length);
  for (const [label, source] of books) {
    const root = clone(source);
    const bare = withoutTs(gate(root));
    const explicit = withoutTs(gate(root, { checkSubset: ALL_FLAGS }));
    const before = withoutTs(gate(root, { checkSubset: ALL_FLAGS.filter(f => f !== 'promises') }));
    assert.deepEqual(explicit, bare, label + ': the full explicit list changes nothing');
    assert.deepEqual(before, bare, label + ': naming `promises` changes nothing');
    if (bare.report) {
      assert.ok(!names(bare.report).includes('promise_coverage'), label + ': no promise_coverage entry');
    }
  }
});

test('AC-10: under the full explicit --check list, the sample book gets exactly the pre-change check names and verdicts', () => {
  const root = clone(SAMPLE);
  const { exitCode, report } = gate(root, { checkSubset: ALL_FLAGS });
  assert.equal(exitCode, 0);
  assert.deepEqual(names(report), BEFORE);
  assert.deepEqual(report.checks.map(c => c.verdict), ['pass', 'pass', 'pass', 'pass', 'pass', 'pass', 'pass', 'skip']);
});

test('AC-10: the same holds through bin/ns-gate with the explicit list the Stop hook passes', () => {
  const root = clone(SAMPLE);
  const r = spawnSync(process.execPath, [NS_GATE, '--project=' + root, '--json', '--check=' + ALL_FLAGS.join(',')], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).checks.map(c => c.check), BEFORE);
});

test('a ledger file that exists but is empty still gets an entry (the file, not its content, is rule 1)', () => {
  const root = clone(SAMPLE);
  writeFileSync(join(root, 'structure', 'promise-ledger.md'), '', 'utf8');
  const e = entry(gate(root).report, 'promise_coverage');
  assert.equal(e.verdict, 'pass');
  assert.equal(e.detail, 'no promise findings; payoff coverage 0/0; 0 pending');
});

test('with a ledger but `promises` left out of --check, there is no entry', () => {
  const root = clone(PLANTED);
  const { report } = gate(root, { checkSubset: ['claims'] });
  assert.deepEqual(names(report), ['claim_coverage', 'session_write_flag']);
});

test('--check=promises alone reports promise_coverage and session_write_flag only', () => {
  const root = clone(PLANTED);
  const { report } = gate(root, { checkSubset: ['promises'] });
  assert.deepEqual(names(report), ['promise_coverage', 'session_write_flag']);
});

// ---- rule 4 and AC-8: findings take the configured mode ----------------------------------------------------

test('AC-8: on the planted fixture with default config the entry is warn, with the detail, evidence and next action; exit 0', () => {
  const root = clone(PLANTED);
  const { exitCode, report } = gate(root);
  assert.equal(exitCode, 0);
  assert.equal(report.verdict, 'warn');
  const e = entry(report, 'promise_coverage');
  assert.equal(e.verdict, 'warn');
  assert.equal(e.detail, '1 unpaid promise(s); promise_coverage.unpaid; payoff coverage 0/1; 1 pending');
  assert.deepEqual(e.evidence, [CH1 + '#L19']);
  assert.match(e.next, /ns-claims --promises/);
  assert.deepEqual(Object.keys(e).sort(), ['check', 'detail', 'evidence', 'next', 'verdict'], 'the exact entry keys, no extras');
});

test('the golden fixture passes, and says what is pending', () => {
  const root = clone(GOLDEN);
  const { exitCode, report } = gate(root);
  assert.equal(exitCode, 0);
  const e = entry(report, 'promise_coverage');
  assert.equal(e.verdict, 'pass');
  assert.equal(e.detail, 'no promise findings; payoff coverage 1/1; 1 pending');
  assert.deepEqual(e.evidence, []);
  assert.equal(e.next, null);
  assert.deepEqual(names(report), BEFORE.slice(0, 7).concat(['promise_coverage', 'session_write_flag']));
});

// ---- AC-9: precedence -----------------------------------------------------------------------------------------

test('AC-9: check mode block with gate.mode block gives a block entry and exit 1', () => {
  const root = clone(PLANTED);
  setGate(root, { mode: 'block', check: { enabled: true, mode: 'block' } });
  const { exitCode, report } = gate(root);
  assert.equal(entry(report, 'promise_coverage').verdict, 'block');
  assert.equal(report.verdict, 'block');
  assert.equal(exitCode, 1);
});

test('AC-9: check mode block with gate.mode warn gives a block entry, a capped warn verdict, and exit 0', () => {
  const root = clone(PLANTED);
  setGate(root, { mode: 'warn', check: { enabled: true, mode: 'block' } });
  const { exitCode, report } = gate(root);
  assert.equal(entry(report, 'promise_coverage').verdict, 'block', 'no coercion: the entry keeps its mode');
  assert.equal(report.verdict, 'warn');
  assert.equal(exitCode, 0);
});

test('AC-9: settings gate_mode block with the check left at its default gives a warn entry, and exit 0', () => {
  const root = clone(PLANTED);
  mkdirSync(join(root, '.claude'), { recursive: true });
  writeFileSync(join(root, '.claude', 'nonfiction-studio.local.md'), '---\ngate_mode: block\n---\n', 'utf8');
  const { exitCode, report } = gate(root);
  assert.equal(entry(report, 'promise_coverage').verdict, 'warn', 'the settings file has no per-check key');
  assert.equal(exitCode, 0);
});

// ---- rule 2: disabled and off ------------------------------------------------------------------------------------

test('rule 2: a disabled check and a check in mode off are both skip', () => {
  const off = clone(PLANTED);
  setGate(off, { check: { enabled: true, mode: 'off' } });
  assert.deepEqual(
    [entry(gate(off).report, 'promise_coverage').verdict, entry(gate(off).report, 'promise_coverage').detail],
    ['skip', 'check mode is off in config']
  );
  const disabled = clone(PLANTED);
  setGate(disabled, { check: { enabled: false, mode: 'warn' } });
  const e = entry(gate(disabled).report, 'promise_coverage');
  assert.deepEqual([e.verdict, e.detail], ['skip', 'check disabled in config']);
});

// ---- AC-11 / rule 3: adoption ----------------------------------------------------------------------------------------

test('AC-11: an adopted book that has a ledger but has not adopted structure gets the shared not-adopted skip', () => {
  const root = clone(PLANTED);
  const metaPath = join(root, '_nonfiction-studio', 'meta.json');
  const meta = JSON.parse(readFileSync(metaPath, 'utf8'));
  meta.adoption = {
    date: '2026-12-12',
    elements: { chapters: 'adopted', style: 'adopted', brief: 'adopted', structure: 'not-adopted', claims: 'adopted' },
    shared_folders: []
  };
  writeFileSync(metaPath, JSON.stringify(meta, null, 2) + '\n', 'utf8');
  const e = entry(gate(root).report, 'promise_coverage');
  assert.equal(e.verdict, 'skip');
  assert.match(e.detail, /element "structure" is not adopted; promise_coverage\.not-adopted/);
  assert.match(e.next, /nfs-adopt structure/);
});

// ---- chapter scope (AC-14, ADR-0025) ---------------------------------------------------------------------------------------

test('AC-14: a scoped gate run keeps the finding in chapter 1 (located there) and in chapter 2 (due there)', () => {
  for (const slug of ['01-listening-before-speaking', CH2_SLUG]) {
    const root = clone(PLANTED);
    const e = entry(gate(root, { chapterSlug: slug }).report, 'promise_coverage');
    assert.equal(e.verdict, 'warn', slug);
    assert.deepEqual(e.evidence, [CH1 + '#L19'], slug);
  }
});

test('AC-14: a scoped run reads every chapter, drops findings outside the scope, and keeps whole-book counts', () => {
  const root = clone(PLANTED);
  // A third, written chapter with nothing in it: the planted finding is neither located nor due there.
  writeFileSync(join(root, 'chapters', '03-a-third-chapter.md'), 'word '.repeat(250) + '\n', 'utf8');
  const e = entry(gate(root, { chapterSlug: '03-a-third-chapter' }).report, 'promise_coverage');
  assert.equal(e.verdict, 'pass');
  assert.equal(e.detail, 'no promise findings; payoff coverage 0/1; 1 pending');
});

// ---- totality through the gate ------------------------------------------------------------------------------------------------

test('a ledger of garbage bytes does not break the gate: no entries, a pass entry, exit 0', () => {
  const root = clone(SAMPLE);
  writeFileSync(join(root, 'structure', 'promise-ledger.md'), Buffer.from([0, 1, 2, 255, 254, 35, 35, 35, 32, 80, 82, 79, 77]));
  const { exitCode, report } = gate(root);
  assert.equal(exitCode, 0);
  assert.equal(entry(report, 'promise_coverage').verdict, 'pass');
});
