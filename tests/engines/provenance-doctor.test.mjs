// tests/engines/provenance-doctor.test.mjs
// what-it-is:   CLI tests for `ns-doctor --provenance` and doctor check 13 (ADR-0032, provenance
//               and attestations; ADR-0034, provenance record amendments)
// what-it-does: runs bin/ns-doctor against temp clones of the sample book and checks the
//               read-only reader: a book with no folder behaves as today, the half-rewritten
//               fixture reads its hand truth through the real hooks, the in-memory reading
//               writes nothing, orphans are listed, output is byte-identical, and a corrupt
//               record is the one new default finding
// runner:       node --test "tests/engines/*.test.mjs"

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdirSync, writeFileSync, readFileSync, existsSync, cpSync, readdirSync, rmSync, renameSync, statSync
} from 'node:fs';
import { join, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { PROXY_NOTICE } from '../../hooks/lib/provenance.mjs';
import { PROVENANCE_FIXTURES, readFixture, stepsOf } from '../lib/provenance-replay.mjs';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const REPO_ROOT = resolve(__dirname, '..', '..');
const DOCTOR = join(REPO_ROOT, 'bin', 'ns-doctor');
const PRE = join(REPO_ROOT, 'hooks', 'pre-tool-use.mjs');
const POST = join(REPO_ROOT, 'hooks', 'post-tool-batch.mjs');
const SAMPLE_BOOK = join(REPO_ROOT, 'examples', 'sample-book');
const STATE = '_nonfiction-studio';
const CH01 = '01-listening-before-speaking';

let counter = 0;
function cloneSample(label) {
  const dir = join(tmpdir(), 'ns-provdoc-' + label + '-' + process.pid + '-' + (counter++));
  rmSync(dir, { recursive: true, force: true });
  cpSync(SAMPLE_BOOK, dir, { recursive: true });
  return dir;
}

function doctor(root, args) {
  return spawnSync('node', [DOCTOR, ...args, '--project=' + root], { encoding: 'utf8' });
}

function treeHashes(root) {
  const out = {};
  const walk = (d) => {
    for (const name of readdirSync(d).sort()) {
      const p = join(d, name);
      if (statSync(p).isDirectory()) walk(p);
      else out[relative(root, p)] = createHash('sha256').update(readFileSync(p)).digest('hex');
    }
  };
  walk(root);
  return out;
}

let idc = 0;
function hook(script, event) {
  const env = { ...process.env };
  delete env.NS_HOOK_TRACE;
  const r = spawnSync('node', [script], { input: JSON.stringify(event), encoding: 'utf8', env });
  assert.equal(r.status, 0, r.stderr);
}
function aiWrite(root, slug, content) {
  const id = 'toolu_doc_' + (idc++);
  const file_path = join(root, 'chapters', slug + '.md');
  hook(PRE, { cwd: root, hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path, content }, tool_use_id: id });
  writeFileSync(file_path, content);
  hook(POST, { cwd: root, hook_event_name: 'PostToolBatch', tool_calls: [{ tool_name: 'Write', tool_input: { file_path, content }, tool_use_id: id, tool_response: 'ok' }] });
}

/** Replays half-rewritten into chapter 01 through the real hooks; the author's step stays unseen. */
function halfRewrittenBook(label) {
  const root = cloneSample(label);
  const dir = join(PROVENANCE_FIXTURES, 'half-rewritten');
  rmSync(join(root, 'chapters', CH01 + '.md'));
  for (const s of stepsOf(dir)) {
    if (s.actor === 'ai') aiWrite(root, CH01, readFixture(dir, s.state));
    else writeFileSync(join(root, 'chapters', CH01 + '.md'), readFixture(dir, s.state));
  }
  return root;
}

const chapterOf = (summary, slug) => summary.chapters.find((c) => c.path === 'chapters/' + slug + '.md');

// ---------------------------------------------------------------------------
// AC-14: a book with no provenance folder behaves as today
// ---------------------------------------------------------------------------

test('AC-14: --provenance on the sample book reports every chapter absent and unknown, and writes nothing', () => {
  const root = cloneSample('ac14');
  const before = treeHashes(root);
  const r = doctor(root, ['--provenance', '--json']);
  assert.equal(r.status, 0, r.stderr);
  const s = JSON.parse(r.stdout);
  assert.equal(s.check, 'provenance');
  assert.equal(s.proxy_notice, PROXY_NOTICE);
  assert.deepEqual(s.folder, { path: STATE + '/provenance', present: false });
  assert.equal(s.chapters.length, 2);
  for (const c of s.chapters) {
    assert.equal(c.record, 'absent');
    assert.equal(c.by_class.unknown, c.words);
    assert.equal(c.unrecorded_changes, 0);
  }
  assert.equal(s.book.words, 1055);
  assert.equal(s.book.chapters_without_record, 2);
  assert.deepEqual(s.orphans, []);
  assert.deepEqual(treeHashes(root), before);
});

test('AC-14: the default doctor output is byte-equal with and without an empty provenance folder', () => {
  const root = cloneSample('ac14b');
  const a = doctor(root, ['--json']);
  mkdirSync(join(root, STATE, 'provenance'));
  const b = doctor(root, ['--json']);
  assert.equal(b.stdout, a.stdout);
  assert.equal(b.status, a.status);
});

// ---------------------------------------------------------------------------
// AC-5 (doctor paths), AC-12, AC-16
// ---------------------------------------------------------------------------

test('AC-5 and AC-16: through the real hooks, the in-memory reading gives the hand truth and writes nothing', () => {
  const root = halfRewrittenBook('ac5');
  const expected = JSON.parse(readFixture(join(PROVENANCE_FIXTURES, 'half-rewritten'), 'expected.json'));
  const before = treeHashes(root);
  const r = doctor(root, ['--provenance', '--json']);
  assert.equal(r.status, 0, r.stderr);
  const c = chapterOf(JSON.parse(r.stdout), CH01);
  assert.equal(c.record, 'present');
  assert.deepEqual(c.by_class, expected.by_class);
  assert.deepEqual(c.fractions, expected.fractions);
  assert.equal(c.unrecorded_changes, 8, 'seven rewrites and one edit are unrecorded');
  assert.deepEqual(treeHashes(root), before);
});

test('AC-5: one more no-op AI write records the same truth', () => {
  const root = halfRewrittenBook('ac5c');
  aiWrite(root, CH01, readFileSync(join(root, 'chapters', CH01 + '.md'), 'utf8'));
  const expected = JSON.parse(readFixture(join(PROVENANCE_FIXTURES, 'half-rewritten'), 'expected.json'));
  const rec = JSON.parse(readFileSync(join(root, STATE, 'provenance', CH01 + '.json'), 'utf8'));
  assert.deepEqual(rec.paragraphs.map((p) => p.class), expected.classes);
  const c = chapterOf(JSON.parse(doctor(root, ['--provenance', '--json']).stdout), CH01);
  assert.deepEqual(c.fractions, expected.fractions);
  assert.equal(c.unrecorded_changes, 0);
});

test('AC-12: --provenance --json is byte-identical across runs, and the text form leads with the proxy notice', () => {
  const root = halfRewrittenBook('ac12');
  const a = doctor(root, ['--provenance', '--json']);
  const b = doctor(root, ['--provenance', '--json']);
  assert.equal(a.stdout, b.stdout);
  const t = doctor(root, ['--provenance']);
  assert.equal(t.status, 0);
  const lines = t.stdout.trim().split('\n');
  assert.equal(lines[0], '[provenance] ' + PROXY_NOTICE);
  assert.ok(lines.some((l) => l.startsWith('[provenance] chapters/' + CH01 + '.md: ') && l.includes('author 50.95%')), t.stdout);
});

// ---------------------------------------------------------------------------
// AC-17, AC-13, AC-21
// ---------------------------------------------------------------------------

test('AC-17: a chapter renamed outside the tool leaves an orphan that is listed, never deleted', () => {
  const root = halfRewrittenBook('ac17');
  renameSync(join(root, 'chapters', CH01 + '.md'), join(root, 'chapters', '01-renamed.md'));
  const s = JSON.parse(doctor(root, ['--provenance', '--json']).stdout);
  assert.deepEqual(s.orphans, [STATE + '/provenance/' + CH01 + '.json']);
  assert.equal(chapterOf(s, '01-renamed').record, 'absent');
  assert.ok(existsSync(join(root, STATE, 'provenance', CH01 + '.json')));
  const t = doctor(root, ['--provenance']);
  assert.ok(t.stdout.includes('NOTICE: orphan record ' + STATE + '/provenance/' + CH01 + '.json'));
});

test('AC-13 and AC-21: a corrupt record is unreadable in --provenance and is the one new default finding', () => {
  const root = cloneSample('ac21');
  const base = JSON.parse(doctor(root, ['--json']).stdout);
  mkdirSync(join(root, STATE, 'provenance'));
  writeFileSync(join(root, STATE, 'provenance', CH01 + '.json'), '{ not json');
  const r = doctor(root, ['--json']);
  const s = JSON.parse(r.stdout);
  const added = s.findings.filter((f) => !base.findings.some((g) => g.type === f.type && g.path === f.path));
  assert.equal(added.length, 1);
  assert.equal(added[0].type, 'provenance.unreadable');
  assert.equal(added[0].path, STATE + '/provenance/' + CH01 + '.json');
  const p = JSON.parse(doctor(root, ['--provenance', '--json']).stdout);
  const c = chapterOf(p, CH01);
  assert.equal(c.record, 'unreadable');
  assert.ok(c.gaps.some((g) => g.reason === 'record-unreadable'));
});

test('AC-21: valid records add nothing to the default doctor output', () => {
  const root = cloneSample('ac21b');
  const a = doctor(root, ['--json']);
  aiWrite(root, CH01, readFileSync(join(root, 'chapters', CH01 + '.md'), 'utf8'));
  const b = doctor(root, ['--json']);
  assert.deepEqual(JSON.parse(b.stdout).findings.filter((f) => f.type.startsWith('provenance')), []);
  assert.equal(JSON.parse(a.stdout).findings.length, JSON.parse(b.stdout).findings.length);
});

test('--provenance exits 2 when no book is found', () => {
  const dir = join(tmpdir(), 'ns-provdoc-nobook-' + process.pid);
  mkdirSync(dir, { recursive: true });
  assert.equal(doctor(dir, ['--provenance']).status, 2);
});
