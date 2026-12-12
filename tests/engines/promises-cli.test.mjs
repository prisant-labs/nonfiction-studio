// tests/engines/promises-cli.test.mjs
// what-it-is:   CLI-level tests for `bin/ns-claims --promises` (ADR-0033, promise ledger)
// what-it-does: spawns the real bin/ns-claims against temporary copies of the two promise fixtures
//               and proves the mode's contract: exit codes (0 clean, 1 findings, 2 operational),
//               the planted unpaid promise, pending promises, chapter scope, byte-identical JSON
//               with no timestamp, independence from the evidence log, mutual exclusion with
//               --quotes and --packets, and that anchors are invisible to every measuring engine.
//               Every test copies a fixture first; nothing runs against examples/ in place.
// runner:       node --test tests/engines/promises-cli.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  readFileSync, writeFileSync, mkdirSync, cpSync, mkdtempSync, rmSync, existsSync, readdirSync
} from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import os from 'node:os';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO = join(__dirname, '..', '..');
const BIN = (name) => join(REPO, 'bin', name);
const EXAMPLES = join(REPO, 'examples');
const SAMPLE = join(EXAMPLES, 'sample-book');
const GOLDEN = join(EXAMPLES, 'fixtures', 'promise-ledger');
const PLANTED = join(EXAMPLES, 'fixtures', 'unpaid-promise');

const CH1 = 'chapters/01-listening-before-speaking.md';
const CH2 = 'chapters/02-finding-your-network.md';
const CH2_SLUG = '02-finding-your-network';

const tmpRoots = [];
function clone(source) {
  const base = join(os.tmpdir(), 'ns-promises-cli-test');
  mkdirSync(base, { recursive: true });
  const dir = mkdtempSync(base + '/clone-');
  cpSync(source, dir, { recursive: true });
  tmpRoots.push(dir);
  return dir;
}
test.after(() => { for (const d of tmpRoots) rmSync(d, { recursive: true, force: true }); });

function run(tool, root, args) {
  return spawnSync(process.execPath, [BIN(tool), '--project=' + root, ...args], { encoding: 'utf8', env: process.env });
}
const promises = (root, args = []) => run('ns-claims', root, ['--promises', ...args]);
const promisesJson = (root, args = []) => {
  const r = promises(root, ['--json', ...args]);
  return { status: r.status, stderr: r.stderr, stdout: r.stdout, json: r.stdout.trim() ? JSON.parse(r.stdout) : null };
};
const read = (root, rel) => readFileSync(join(root, rel), 'utf8');
const write = (root, rel, text) => writeFileSync(join(root, rel), text, 'utf8');

// ---- AC-1 and AC-2 ------------------------------------------------------------------------------------

test('AC-1: on the golden fixture it exits 0 with no findings, one paid promise and one pending promise', () => {
  const { status, json, stderr } = promisesJson(clone(GOLDEN));
  assert.equal(status, 0, stderr);
  assert.equal(json.check, 'promise_coverage');
  assert.equal(json.verdict, 'pass');
  assert.deepEqual(json.findings, []);
  assert.equal(json.counts.paid, 1);
  assert.equal(json.counts.pending, 1);
  assert.equal(json.counts.coveragePct, 100);
  const byId = Object.fromEntries(json.promises.map(p => [p.id, p]));
  assert.equal(byId['PROM-0001'].state, 'paid');
  assert.equal(byId['PROM-0001'].promiseAt.file, CH1);
  assert.equal(byId['PROM-0001'].promiseAt.line, 19);
  assert.deepEqual(byId['PROM-0001'].paidAt.map(a => [a.file, a.line]), [[CH2, 21]]);
  assert.equal(byId['PROM-0002'].state, 'pending');
  assert.equal(byId['PROM-0002'].due, '06-the-compounding-effect');
  assert.equal(byId['PROM-0002'].dueFile, null, 'the pending list shows the due chapter has no file');
});

test('AC-1: the text output prints a summary and the pending promise with its due slug and "no file"', () => {
  const r = promises(clone(GOLDEN));
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /payoff coverage 1\/1 \(100\.0%\)/);
  assert.match(r.stdout, /1 pending/);
  assert.match(r.stdout, /PROM-0002 .*06-the-compounding-effect.*no file/);
});

test('AC-2: on the planted fixture it exits 1 with exactly one finding: promise_coverage.unpaid, PROM-0001, chapter 1 line 19', () => {
  const { status, json } = promisesJson(clone(PLANTED));
  assert.equal(status, 1);
  assert.equal(json.verdict, 'block');
  assert.equal(json.findings.length, 1);
  const f = json.findings[0];
  assert.deepEqual([f.type, f.id, f.file, f.line], ['promise_coverage.unpaid', 'PROM-0001', CH1, 19]);
  assert.deepEqual(json.evidence, [CH1 + '#L19']);
  assert.equal(json.counts.pending, 1, 'PROM-0002 is pending, not a finding');
});

test('AC-2: deleting the same anchor from a copy of the golden fixture gives the identical result', () => {
  const planted = promisesJson(clone(PLANTED));
  const root = clone(GOLDEN);
  write(root, CH2, read(root, CH2).replace(' [pays: PROM-0001]', ''));
  const edited = promisesJson(root);
  assert.equal(edited.status, 1);
  assert.equal(edited.stdout, planted.stdout);
});

test('the text output for the planted fixture lists the finding as file:line [type]: detail', () => {
  const r = promises(clone(PLANTED));
  assert.equal(r.status, 1);
  assert.match(r.stdout, new RegExp('^' + CH1.replace(/[./]/g, '\\$&') + ':19 \\[promise_coverage\\.unpaid\\]: ', 'm'));
});

// ---- AC-3: pending is not a finding ---------------------------------------------------------------------

test('AC-3: a due chapter with no file, or under the floor, is no finding; grown past the floor without a payoff it is one', () => {
  const root = clone(GOLDEN);
  assert.equal(promises(root).status, 0, 'no file for 06-the-compounding-effect');

  write(root, 'chapters/06-the-compounding-effect.md', '# Compounding\n\n' + 'word '.repeat(150) + '\n');
  const stubbed = promisesJson(root);
  assert.equal(stubbed.status, 0, 'a 150-word stub is not written');
  assert.deepEqual(stubbed.json.findings, []);
  const p2 = stubbed.json.promises.find(p => p.id === 'PROM-0002');
  assert.equal(p2.state, 'pending');
  assert.equal(p2.dueFile, 'chapters/06-the-compounding-effect.md', 'the file exists now, so it is no longer "no file"');

  write(root, 'chapters/06-the-compounding-effect.md', '# Compounding\n\n' + 'word '.repeat(250) + '\n');
  const grown = promisesJson(root);
  assert.equal(grown.status, 1);
  assert.equal(grown.json.findings.length, 1);
  const f = grown.json.findings[0];
  assert.deepEqual([f.type, f.id, f.file, f.line], ['promise_coverage.unpaid', 'PROM-0002', CH2, 27]);
});

// ---- AC-12: determinism ----------------------------------------------------------------------------------

test('AC-12: --json run twice is byte-identical, has no ts, and has the documented keys in order', () => {
  for (const source of [GOLDEN, PLANTED]) {
    const root = clone(source);
    const a = promises(root, ['--json']);
    const b = promises(root, ['--json']);
    assert.equal(a.stdout, b.stdout);
    const json = JSON.parse(a.stdout);
    assert.ok(!('ts' in json));
    assert.deepEqual(Object.keys(json), ['check', 'verdict', 'detail', 'evidence', 'next', 'findings', 'promises', 'counts']);
    assert.ok(!a.stdout.includes('\\\\'), 'forward-slash paths only');
  }
});

test('AC-12: a clone made later gives the same bytes as a clone made now (nothing depends on the path or the clock)', () => {
  assert.equal(promises(clone(PLANTED), ['--json']).stdout, promises(clone(PLANTED), ['--json']).stdout);
});

// ---- AC-14: chapter scope -----------------------------------------------------------------------------------

test('AC-14: --chapter on the planted fixture reports PROM-0001 for both the due chapter and the anchor chapter', () => {
  for (const slug of [CH2_SLUG, '01-listening-before-speaking']) {
    const { status, json } = promisesJson(clone(PLANTED), ['--chapter=' + slug]);
    assert.equal(status, 1, slug);
    assert.deepEqual(json.findings.map(f => [f.id, f.file, f.line]), [['PROM-0001', CH1, 19]], slug);
  }
});

test('AC-14: a finding outside the scope is dropped, and the counts stay whole-book', () => {
  const root = clone(PLANTED);
  write(root, 'chapters/03-a-third-chapter.md', 'A third chapter. [promise: PROM-0003]\n' + 'word '.repeat(250) + '\n');
  const ledger = read(root, 'structure/promise-ledger.md') +
    '\n### PROM-0003 (a third promise)\n- promise: The reader will see the third thing.\n- due: 03-a-third-chapter\n- status: open\n- added-by: author\n- date: 2026-12-12\n';
  write(root, 'structure/promise-ledger.md', ledger);

  const whole = promisesJson(root);
  assert.deepEqual(whole.json.findings.map(f => f.id), ['PROM-0001', 'PROM-0003']);
  const scopedOne = promisesJson(root, ['--chapter=01-listening-before-speaking']);
  assert.deepEqual(scopedOne.json.findings.map(f => f.id), ['PROM-0001']);
  const scopedThree = promisesJson(root, ['--chapter=03-a-third-chapter']);
  assert.deepEqual(scopedThree.json.findings.map(f => f.id), ['PROM-0003']);
  assert.deepEqual(scopedThree.json.counts, whole.json.counts);
  assert.equal(scopedThree.json.counts.unpaid, 2);
  assert.equal(scopedThree.status, 1);
});

test('--all and --chapter naming a missing chapter: --all is the default; a missing chapter exits 2', () => {
  const root = clone(PLANTED);
  assert.equal(promises(root, ['--all', '--json']).stdout, promises(root, ['--json']).stdout);
  const r = promises(root, ['--chapter=99-not-there']);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /chapter not found/);
});

// ---- AC-16: the CLI contract ------------------------------------------------------------------------------------

test('AC-16: --promises runs in a book with no research/evidence-log.md', () => {
  const root = clone(GOLDEN);
  rmSync(join(root, 'research', 'evidence-log.md'));
  const r = promises(root, ['--json']);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).verdict, 'pass');
});

test('AC-16: a missing ledger exits 2 with a message, and prints nothing on stdout', () => {
  const r = promises(clone(SAMPLE));
  assert.equal(r.status, 2);
  assert.match(r.stderr, /promise ledger not found at .*promise-ledger\.md/);
  assert.equal(r.stdout, '');
});

test('AC-16: combining --promises with --quotes or --packets exits 2', () => {
  for (const other of ['--quotes', '--packets']) {
    const root = clone(GOLDEN);
    const packetsDir = join(root, 'research', 'packets');
    const before = existsSync(packetsDir) ? readdirSync(packetsDir).sort() : null;
    const r = promises(root, [other]);
    assert.equal(r.status, 2, other);
    assert.match(r.stderr, /mutually exclusive/, other);
    assert.deepEqual(existsSync(packetsDir) ? readdirSync(packetsDir).sort() : null, before, other + ' wrote nothing');
  }
});

test('AC-16: the default and --quotes modes of ns-claims are unchanged on the sample book', () => {
  const root = clone(SAMPLE);
  const def = run('ns-claims', root, ['--json']);
  assert.equal(def.status, 0);
  assert.equal(JSON.parse(def.stdout).check, 'claim_coverage');
  const quotes = run('ns-claims', root, ['--quotes', '--json']);
  assert.equal(quotes.status, 0);
  const qj = JSON.parse(quotes.stdout);
  assert.equal(qj.check, 'quote_fidelity');
  assert.ok('ts' in qj, 'the --quotes JSON still carries ts');
  assert.ok('ts' in JSON.parse(def.stdout), 'the default JSON still carries ts');
});

// ---- AC-13: anchors are invisible to measurement ----------------------------------------------------------------------

function normalize(text, root) {
  return text.split(root).join('<ROOT>').replace(/"ts":\s*"[^"]*"/g, '"ts": "<TS>"').replace(/\\\\/g, '/');
}

test('AC-13: ns-scrub (both modes) and ns-overlap give the same output on the golden fixture as on the sample book', () => {
  const sample = clone(SAMPLE);
  const golden = clone(GOLDEN);
  for (const [tool, args] of [['ns-scrub', ['--mode=injection', '--json']], ['ns-scrub', ['--mode=continuity', '--json']], ['ns-overlap', ['--json']]]) {
    const a = run(tool, sample, args);
    const b = run(tool, golden, args);
    assert.equal(b.status, a.status, tool + ' ' + args.join(' ') + ' exit code');
    assert.equal(normalize(b.stdout, golden), normalize(a.stdout, sample), tool + ' ' + args.join(' ') + ' output');
  }
});

test('AC-13: ns-doctor reports the golden fixture valid, and the gate\'s state_coherence passes', () => {
  const root = clone(GOLDEN);
  const doctor = run('ns-doctor', root, ['--check']);
  assert.equal(doctor.status, 0, doctor.stdout + doctor.stderr);
  const gate = run('ns-gate', root, ['--json']);
  const state = JSON.parse(gate.stdout).checks.find(c => c.check === 'state_coherence');
  assert.equal(state.verdict, 'pass');
});

test('AC-13: ns-stylometry gives the golden fixture the same verdict it gives the sample book', () => {
  const a = run('ns-stylometry', clone(SAMPLE), []);
  const b = run('ns-stylometry', clone(GOLDEN), []);
  assert.equal(b.status, a.status);
  assert.equal(a.status, 0);
});
