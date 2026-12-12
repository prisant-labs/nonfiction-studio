// tests/hooks/provenance-seeding.test.mjs
// what-it-is:   behaviour tests for the provenance seeding step in hooks/session-start.mjs
//               (ADR-0034, provenance record amendments, Decision 3)
// what-it-does: spawns the real SessionStart hook against temp clones of the sample book and
//               the adopted-book fixture, and checks that it writes a record for every chapter
//               that has none, every paragraph unknown, and never touches an existing file. The
//               value test shows why seeding exists: an author's rewrite between the session
//               start and the first AI write reads author, where an unseeded chapter reads
//               unknown.
// runner:       node --test "tests/hooks/*.test.mjs"

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  writeFileSync, readFileSync, existsSync, cpSync, readdirSync, rmSync, mkdirSync
} from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { proseOf } from '../../hooks/lib/prose.mjs';
import { toLf, paragraphsOf } from '../../hooks/lib/provenance.mjs';
import { cloneSampleBookWithStateDir } from '../lib/state-folder-books.mjs';
import { adoptFixture, FIXTURE_CHAPTERS_DIR, FIXTURE_BOUNDARY, FIXTURE_CHAPTER_FILES } from '../lib/adopted-books.mjs';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const REPO_ROOT = resolve(__dirname, '..', '..');
const START = join(REPO_ROOT, 'hooks', 'session-start.mjs');
const PRE = join(REPO_ROOT, 'hooks', 'pre-tool-use.mjs');
const POST = join(REPO_ROOT, 'hooks', 'post-tool-batch.mjs');
const SAMPLE_BOOK = join(REPO_ROOT, 'examples', 'sample-book');
const STATE = '_nonfiction-studio';
const CH01 = '01-listening-before-speaking';

let counter = 0;
function cloneSample(label) {
  const dir = join(tmpdir(), 'ns-seed-' + label + '-' + process.pid + '-' + (counter++));
  rmSync(dir, { recursive: true, force: true });
  cpSync(SAMPLE_BOOK, dir, { recursive: true });
  return dir;
}

function spawnHook(script, event) {
  const env = { ...process.env };
  delete env.NS_HOOK_TRACE;
  return spawnSync('node', [script], { input: JSON.stringify(event), encoding: 'utf8', env });
}

function sessionStart(root) {
  const r = spawnHook(START, { session_id: 's', cwd: root, hook_event_name: 'SessionStart', source: 'startup' });
  assert.equal(r.status, 0, 'session-start exit: ' + r.stderr);
  return r;
}

let idCounter = 0;
/** One AI Write through both tool hooks, as one batch. */
function aiWrite(root, slug, content, chapters = 'chapters') {
  const file = join(root, chapters, slug + '.md');
  const id = 'toolu_seed_' + (idCounter++);
  const input = { file_path: file, content };
  let r = spawnHook(PRE, { session_id: 's', cwd: root, hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: input, tool_use_id: id });
  assert.equal(r.status, 0, r.stderr);
  writeFileSync(file, content);
  r = spawnHook(POST, { session_id: 's', cwd: root, hook_event_name: 'PostToolBatch', tool_calls: [{ tool_name: 'Write', tool_input: input, tool_use_id: id, tool_response: 'ok' }] });
  assert.equal(r.status, 0, r.stderr);
}

const provDir = (root, state = STATE) => join(root, state, 'provenance');
const recordFile = (root, slug, state = STATE) => join(provDir(root, state), slug + '.json');
const baselineFile = (root, slug, state = STATE) => join(provDir(root, state), slug + '.last.md');
const readRecord = (root, slug, state = STATE) => JSON.parse(readFileSync(recordFile(root, slug, state), 'utf8'));
const chapterSlugs = (root, chapters = 'chapters') =>
  readdirSync(join(root, chapters)).filter((f) => f.endsWith('.md')).sort().map((f) => f.slice(0, -3));

/** Every file under the provenance folder, name to bytes, for byte-identity checks. */
function folderBytes(root, state = STATE) {
  const dir = provDir(root, state);
  if (!existsSync(dir)) return {};
  return Object.fromEntries(readdirSync(dir).sort().map((f) => [f, readFileSync(join(dir, f), 'utf8')]));
}

test('seeding: a session start writes a record for every chapter, every paragraph unknown', () => {
  const root = cloneSample('all');
  assert.equal(existsSync(provDir(root)), false, 'the sample book ships without records');
  sessionStart(root);
  const slugs = chapterSlugs(root);
  assert.ok(slugs.length >= 2);
  for (const slug of slugs) {
    const rec = readRecord(root, slug);
    const prose = toLf(proseOf(readFileSync(join(root, 'chapters', slug + '.md'), 'utf8')));
    const expected = paragraphsOf(prose);
    assert.equal(rec.pending, null, slug + ' is not pending');
    assert.equal(rec.gap_count, 0, slug + ' has no gap');
    assert.deepEqual(rec.paragraphs.map((p) => p.hash), expected.map((p) => p.hash), slug + ' hashes');
    assert.ok(rec.paragraphs.every((p) => p.class === 'unknown'), slug + ' is all unknown');
    assert.equal(readFileSync(baselineFile(root, slug), 'utf8'), prose, slug + ' baseline is the prose');
  }
});

test('seeding: a second session start changes nothing', () => {
  const root = cloneSample('idem');
  sessionStart(root);
  const before = folderBytes(root);
  sessionStart(root);
  assert.deepEqual(folderBytes(root), before);
});

test('seeding: an existing record, an unreadable record and their baselines are never touched', () => {
  const root = cloneSample('keep');
  const [first, second] = chapterSlugs(root);
  aiWrite(root, first, readFileSync(join(root, 'chapters', first + '.md'), 'utf8') + '\nOne more paragraph from the AI, five words.\n');
  mkdirSync(provDir(root), { recursive: true });
  writeFileSync(recordFile(root, second), '{ not json');
  writeFileSync(baselineFile(root, second), 'stale baseline\n');
  const before = folderBytes(root);
  sessionStart(root);
  const after = folderBytes(root);
  for (const f of Object.keys(before)) assert.equal(after[f], before[f], f + ' unchanged');
});

test('seeding: a baseline left without its record is replaced by a seeded pair', () => {
  const root = cloneSample('orphan-baseline');
  mkdirSync(provDir(root), { recursive: true });
  writeFileSync(baselineFile(root, CH01), 'left over from an interrupted write\n');
  sessionStart(root);
  const rec = readRecord(root, CH01);
  assert.ok(rec.paragraphs.length > 0 && rec.paragraphs.every((p) => p.class === 'unknown'));
  assert.notEqual(readFileSync(baselineFile(root, CH01), 'utf8'), 'left over from an interrupted write\n');
});

test('seeding: the value - an author rewrite before the first AI write reads author, unseeded reads unknown', () => {
  const rewrite = (root) => {
    const p = join(root, 'chapters', CH01 + '.md');
    const text = readFileSync(p, 'utf8');
    const paras = text.split('\n\n');
    const k = paras.findIndex((x, i) => i > 0 && x.split(/\s+/).length > 20);
    paras[k] = 'The author wrote this paragraph again from nothing, in words that share almost none of the ones that stood here before, so it reads as a rewrite.';
    writeFileSync(p, paras.join('\n\n'));
    // The first AI write after the author's rewrite adds one paragraph at the end.
    aiWrite(root, CH01, paras.join('\n\n') + '\n\nA closing paragraph the AI added in its first write.\n');
    return paragraphsOf(toLf(proseOf(paras[k]))).map((p) => p.hash)[0];
  };
  const seeded = cloneSample('value-seeded');
  sessionStart(seeded);
  const h1 = rewrite(seeded);
  assert.equal(readRecord(seeded, CH01).paragraphs.find((p) => p.hash === h1).class, 'author');

  const unseeded = cloneSample('value-unseeded');
  const h2 = rewrite(unseeded);
  assert.equal(readRecord(unseeded, CH01).paragraphs.find((p) => p.hash === h2).class, 'unknown');
});

test('seeding: a book with an empty chapters folder gets no provenance folder', () => {
  const root = cloneSample('empty');
  for (const f of readdirSync(join(root, 'chapters'))) rmSync(join(root, 'chapters', f), { recursive: true, force: true });
  sessionStart(root);
  assert.equal(existsSync(provDir(root)), false);
});

test('seeding: fail-open - an unwritable provenance folder still yields the orientation and logs the error', () => {
  const root = cloneSample('failopen');
  writeFileSync(provDir(root), 'a file where the folder should be');
  const r = sessionStart(root);
  const out = JSON.parse(r.stdout);
  assert.ok(out.hookSpecificOutput.additionalContext.length > 0, 'orientation still emitted');
  const log = readFileSync(join(root, STATE, 'logs', 'errors.jsonl'), 'utf8');
  assert.match(log, /provenance seeding failed/);
});

test('seeding: a renamed state folder holds the seeded records', () => {
  const root = cloneSampleBookWithStateDir('seed-renamed', 'records');
  sessionStart(root);
  assert.ok(existsSync(recordFile(root, CH01, 'records')));
  assert.equal(existsSync(join(root, STATE)), false);
});

test('seeding: an adopted book seeds its own chapters folder and ignores text below the boundary', () => {
  const root = adoptFixture('seed-adopted');
  sessionStart(root);
  const slugs = FIXTURE_CHAPTER_FILES.map((f) => f.slice(0, -3));
  for (const slug of slugs) assert.ok(existsSync(recordFile(root, slug)), slug + ' seeded');
  const slug = 'ch01-the-first-question';
  const raw = readFileSync(join(root, FIXTURE_CHAPTERS_DIR, slug + '.md'), 'utf8');
  assert.ok(raw.includes(FIXTURE_BOUNDARY));
  assert.equal(readFileSync(baselineFile(root, slug), 'utf8').includes(FIXTURE_BOUNDARY), false);
});
