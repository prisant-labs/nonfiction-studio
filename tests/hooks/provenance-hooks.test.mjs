// tests/hooks/provenance-hooks.test.mjs
// what-it-is:   behaviour tests for the provenance step in hooks/pre-tool-use.mjs and
//               hooks/post-tool-batch.mjs (ADR-0032, provenance and attestations; ADR-0034,
//               provenance record amendments)
// what-it-does: spawns the real hooks with crafted events against temp clones of the sample
//               book and checks the record pair they keep: the handshake, two writes in one
//               batch, failed and validation-failed calls (the 2026-12-12 platform probe),
//               missed handshakes, concurrent subagents, shell commands, fail-open, and the
//               renamed-state-folder and adopted layouts
// runner:       node --test "tests/hooks/*.test.mjs"

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdirSync, writeFileSync, readFileSync, existsSync, cpSync, readdirSync, rmSync
} from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { proseOf } from '../../hooks/lib/prose.mjs';
import { serializeRecord, toLf } from '../../hooks/lib/provenance.mjs';
import { PROVENANCE_FIXTURES, readFixture, stepsOf, replayEngine } from '../lib/provenance-replay.mjs';
import { cloneSampleBookWithStateDir } from '../lib/state-folder-books.mjs';
import { adoptFixture, FIXTURE_CHAPTERS_DIR, FIXTURE_BOUNDARY } from '../lib/adopted-books.mjs';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const REPO_ROOT = resolve(__dirname, '..', '..');
const PRE = join(REPO_ROOT, 'hooks', 'pre-tool-use.mjs');
const POST = join(REPO_ROOT, 'hooks', 'post-tool-batch.mjs');
const SAMPLE_BOOK = join(REPO_ROOT, 'examples', 'sample-book');
const STATE = '_nonfiction-studio';
const CH01 = '01-listening-before-speaking';

let counter = 0;
function cloneSample(label) {
  const dir = join(tmpdir(), 'ns-prov-' + label + '-' + process.pid + '-' + (counter++));
  rmSync(dir, { recursive: true, force: true });
  cpSync(SAMPLE_BOOK, dir, { recursive: true });
  return dir;
}

function spawnHook(script, event) {
  const env = { ...process.env };
  delete env.NS_HOOK_TRACE;
  return spawnSync('node', [script], { input: JSON.stringify(event), encoding: 'utf8', env });
}

let idCounter = 0;
const newId = () => 'toolu_test_' + (idCounter++);

function pre(root, toolName, toolInput, id, agentId) {
  const event = { session_id: 's', cwd: root, hook_event_name: 'PreToolUse', tool_name: toolName, tool_input: toolInput, tool_use_id: id };
  if (agentId) { event.agent_id = agentId; event.agent_type = 'general-purpose'; }
  const r = spawnHook(PRE, event);
  assert.equal(r.status, 0, 'pre-tool-use exit: ' + r.stderr);
  return r;
}

function post(root, calls, agentId) {
  const event = {
    session_id: 's', cwd: root, hook_event_name: 'PostToolBatch',
    tool_calls: calls.map((c) => ({ tool_name: c.toolName, tool_input: c.toolInput, tool_use_id: c.id, tool_response: c.response || 'ok' }))
  };
  if (agentId) { event.agent_id = agentId; event.agent_type = 'general-purpose'; }
  const r = spawnHook(POST, event);
  assert.equal(r.status, 0, 'post-tool-batch exit: ' + r.stderr);
  return r;
}

const chapterFile = (root, slug, chapters = 'chapters') => join(root, chapters, slug + '.md');
const recordFile = (root, slug, state = STATE) => join(root, state, 'provenance', slug + '.json');
const baselineFile = (root, slug, state = STATE) => join(root, state, 'provenance', slug + '.last.md');
const readRecord = (root, slug, state = STATE) => JSON.parse(readFileSync(recordFile(root, slug, state), 'utf8'));
const classesOf = (root, slug, state = STATE) => readRecord(root, slug, state).paragraphs.map((p) => p.class);
const pairBytes = (root, slug, state = STATE) =>
  readFileSync(recordFile(root, slug, state), 'utf8') + '\u0000' + readFileSync(baselineFile(root, slug, state), 'utf8');

/** One AI Write through both hooks, as one batch. */
function aiWrite(root, slug, content, { chapters = 'chapters', agentId } = {}) {
  const id = newId();
  const input = { file_path: chapterFile(root, slug, chapters), content };
  pre(root, 'Write', input, id, agentId);
  writeFileSync(input.file_path, content);
  return post(root, [{ toolName: 'Write', toolInput: input, id }], agentId);
}

/** The AI writes chapter 01 as a new file (its sample text), so every paragraph starts ai. */
function aiWritesChapter01(root) {
  const text = readFileSync(chapterFile(root, CH01), 'utf8');
  rmSync(chapterFile(root, CH01));
  aiWrite(root, CH01, text);
}

/** Replays a fixture through the real hooks into chapter `slug` of a temp clone. */
function replayHooks(root, dir, slug) {
  for (const s of stepsOf(dir)) {
    const text = readFixture(dir, s.state);
    if (s.actor === 'ai') aiWrite(root, slug, text);
    else writeFileSync(chapterFile(root, slug), text);
  }
}

// ---------------------------------------------------------------------------
// AC-8: the hooks agree with the engine
// ---------------------------------------------------------------------------

test('AC-8: replaying each fixture through the real hooks gives the engine replay bytes', () => {
  for (const name of readdirSync(PROVENANCE_FIXTURES).sort()) {
    const dir = join(PROVENANCE_FIXTURES, name);
    const root = cloneSample('ac8-' + name);
    const steps = stepsOf(dir);
    // At rest the record reflects the last AI write; a trailing author step is not seen yet,
    // in the hooks as in the engine replay.
    const lastAi = steps.map((s) => s.actor).lastIndexOf('ai');
    replayHooks(root, dir, '90-' + name);
    const engine = replayEngine(dir);
    assert.equal(readFileSync(recordFile(root, '90-' + name), 'utf8'), serializeRecord(engine.pair.record), name + ' record bytes');
    assert.equal(readFileSync(baselineFile(root, '90-' + name), 'utf8'), engine.pair.baseline, name + ' baseline bytes');
    assert.equal(engine.pair.baseline, toLf(readFixture(dir, steps[lastAi].state)), name + ' baseline is the last AI write');
  }
});

test('AC-8: after the first PreToolUse of an overwrite, the baseline is the first snapshot, LF', () => {
  const root = cloneSample('ac8-snap');
  aiWritesChapter01(root);
  // The author saves with CRLF, then the AI overwrites.
  const crlf = readFileSync(chapterFile(root, CH01), 'utf8').replace(/\n/g, '\r\n').replace('Before you say anything, listen.', 'Before you speak, listen.');
  writeFileSync(chapterFile(root, CH01), crlf);
  const snapsBefore = new Set(readdirSync(join(root, STATE, 'snapshots')));
  const id = newId();
  pre(root, 'Write', { file_path: chapterFile(root, CH01), content: 'x' }, id);
  const snap = readdirSync(join(root, STATE, 'snapshots')).find((f) => !snapsBefore.has(f) && f.startsWith(CH01));
  assert.ok(snap, 'a snapshot was taken');
  const snapText = readFileSync(join(root, STATE, 'snapshots', snap), 'utf8');
  assert.equal(readFileSync(baselineFile(root, CH01), 'utf8'), toLf(proseOf(snapText, null)));
});

// ---------------------------------------------------------------------------
// AC-9, AC-10: two writes in one batch; a failed write
// ---------------------------------------------------------------------------

test('AC-9: two Edits in one batch reconcile once, and nothing becomes author', () => {
  const root = cloneSample('ac9');
  aiWritesChapter01(root);
  const p = chapterFile(root, CH01);
  const e1 = { id: newId(), toolName: 'Edit', toolInput: { file_path: p, old_string: 'listen.', new_string: 'listen first.' } };
  const e2 = { id: newId(), toolName: 'Edit', toolInput: { file_path: p, old_string: 'The habit is simple', new_string: 'The habit is plain' } };
  pre(root, 'Edit', e1.toolInput, e1.id);
  writeFileSync(p, readFileSync(p, 'utf8').replace('listen.', 'listen first.'));
  pre(root, 'Edit', e2.toolInput, e2.id);
  assert.deepEqual(readRecord(root, CH01).pending.calls.map((c) => c.id), [e1.id, e2.id]);
  writeFileSync(p, readFileSync(p, 'utf8').replace('The habit is simple', 'The habit is plain'));
  post(root, [e1, e2]);
  const classes = classesOf(root, CH01);
  assert.ok(classes.every((c) => c === 'ai'), classes.join(','));
  assert.equal(readRecord(root, CH01).pending, null);
});

test('AC-10: a batch whose Edit changes nothing leaves the pair byte-identical', () => {
  const root = cloneSample('ac10');
  aiWritesChapter01(root);
  const before = pairBytes(root, CH01);
  const e = { id: newId(), toolName: 'Edit', toolInput: { file_path: chapterFile(root, CH01), old_string: 'ABSENT', new_string: 'never' } };
  pre(root, 'Edit', e.toolInput, e.id);
  post(root, [{ ...e, response: '<tool_use_error>String to replace not found in file.</tool_use_error>' }]);
  assert.equal(pairBytes(root, CH01), before);
});

// ---------------------------------------------------------------------------
// The 2026-12-12 probe: a call that fails validation never fires PreToolUse
// ---------------------------------------------------------------------------

function handEdited(label) {
  const root = cloneSample(label);
  aiWritesChapter01(root);
  const p = chapterFile(root, CH01);
  writeFileSync(p, readFileSync(p, 'utf8').replace('Before you say anything, listen.', 'Silence earns your first turn.'));
  return root;
}

test('probe: a validation-failed Edit on a hand-edited chapter changes nothing, and the next write credits the author', () => {
  const root = handEdited('probe-edit');
  const before = pairBytes(root, CH01);
  post(root, [{ id: newId(), toolName: 'Edit', toolInput: { file_path: chapterFile(root, CH01), old_string: 'ZZZ', new_string: 'yyy' }, response: '<tool_use_error>String to replace not found in file.</tool_use_error>' }]);
  assert.equal(pairBytes(root, CH01), before);
  aiWrite(root, '02-finding-your-network', readFileSync(chapterFile(root, '02-finding-your-network'), 'utf8'));
  aiWrite(root, CH01, readFileSync(chapterFile(root, CH01), 'utf8'));
  assert.equal(classesOf(root, CH01)[1], 'author');
  assert.equal(readRecord(root, CH01).gap_count, 0);
});

test('probe: a validation-failed Write on a hand-edited chapter changes nothing', () => {
  const root = handEdited('probe-write');
  const before = pairBytes(root, CH01);
  post(root, [{ id: newId(), toolName: 'Write', toolInput: { file_path: chapterFile(root, CH01), content: 'never written' }, response: '<tool_use_error>File has not been read yet.</tool_use_error>' }]);
  assert.equal(pairBytes(root, CH01), before);
});

test('probe: a failed call on a chapter with no record creates no provenance file', () => {
  const root = cloneSample('probe-norecord');
  post(root, [{ id: newId(), toolName: 'Edit', toolInput: { file_path: chapterFile(root, CH01), old_string: 'ZZZ', new_string: 'yyy' } }]);
  assert.equal(existsSync(join(root, STATE, 'provenance')), false);
});

test('a changed chapter with no handshake still records pre-write-missed and turns the change unknown', () => {
  const root = handEdited('probe-landed');
  const p = chapterFile(root, CH01);
  const text = readFileSync(p, 'utf8').replace('The habit is simple to describe', 'A habit like this is easy to describe');
  writeFileSync(p, text);
  post(root, [{ id: newId(), toolName: 'Write', toolInput: { file_path: p, content: text } }]);
  const rec = readRecord(root, CH01);
  assert.deepEqual(rec.gaps.map((g) => g.reason), ['pre-write-missed']);
  assert.equal(rec.paragraphs[1].class, 'unknown', 'the rewrite is unknown');
});

// ---------------------------------------------------------------------------
// AC-11: missed handshakes; concurrent subagents
// ---------------------------------------------------------------------------

test('AC-11: a stale pending ID from the same context records post-write-missed', () => {
  const root = cloneSample('ac11');
  aiWritesChapter01(root);
  const p = chapterFile(root, CH01);
  // A batch whose PostToolBatch never runs (an interrupt, say): its ID stays pending.
  pre(root, 'Edit', { file_path: p, old_string: 'a', new_string: 'b' }, 'toolu_lost');
  writeFileSync(p, readFileSync(p, 'utf8').replace('Before you say anything, listen.', 'Silence earns your first turn.'));
  // The next batch joins the pending marker; its PostToolBatch finds toolu_lost stale.
  const id = newId();
  const input = { file_path: p, old_string: 'Do not post.', new_string: 'Do not post.' };
  pre(root, 'Edit', input, id);
  post(root, [{ id, toolName: 'Edit', toolInput: input }]);
  const rec = readRecord(root, CH01);
  assert.ok(rec.gaps.some((g) => g.reason === 'post-write-missed'));
  assert.equal(rec.paragraphs[1].class, 'unknown');
  assert.equal(rec.pending, null);
});

test('concurrent subagents: another context\'s pending ID is kept and is not a gap', () => {
  const root = cloneSample('concurrent');
  aiWritesChapter01(root);
  const p = chapterFile(root, CH01);
  const a = { id: newId(), toolName: 'Edit', toolInput: { file_path: p, old_string: 'listen.', new_string: 'listen now.' } };
  const b = { id: newId(), toolName: 'Edit', toolInput: { file_path: p, old_string: 'The habit is simple', new_string: 'The habit is plain' } };
  pre(root, 'Edit', a.toolInput, a.id, 'agent-a');
  pre(root, 'Edit', b.toolInput, b.id, 'agent-b');
  writeFileSync(p, readFileSync(p, 'utf8').replace('listen.', 'listen now.').replace('The habit is simple', 'The habit is plain'));
  post(root, [a], 'agent-a');
  let rec = readRecord(root, CH01);
  assert.equal(rec.gap_count, 0);
  assert.deepEqual(rec.pending.calls.map((c) => c.id), [b.id]);
  post(root, [b], 'agent-b');
  rec = readRecord(root, CH01);
  assert.equal(rec.pending, null);
  assert.equal(rec.gap_count, 0);
  assert.ok(rec.paragraphs.every((x) => x.class === 'ai'));
});

// ---------------------------------------------------------------------------
// AC-18: shell commands
// ---------------------------------------------------------------------------

function shellBatch(root, command, mutate, extraCalls = []) {
  const id = newId();
  pre(root, 'Bash', { command }, id);
  for (const c of extraCalls) pre(root, c.toolName, c.toolInput, c.id);
  if (mutate) mutate();
  return post(root, [{ id, toolName: 'Bash', toolInput: { command } }, ...extraCalls]);
}

test('AC-18: a shell-only change to a recorded chapter is unknown where rewritten, kept where edited', () => {
  const root = cloneSample('ac18a');
  aiWritesChapter01(root);
  const p = chapterFile(root, CH01);
  shellBatch(root, "sed -i 's/x/y/' chapters/" + CH01 + '.md', () => {
    writeFileSync(p, readFileSync(p, 'utf8')
      .replace('Before you say anything, listen.', 'Silence earns your first turn.')
      .replace('They share opinions on debates they have not followed long.', 'They share opinions on debates they have not followed closely.'));
  });
  const classes = classesOf(root, CH01);
  assert.equal(classes[1], 'unknown');
  assert.equal(classes[2], 'ai');
});

test('AC-18: the same command in a batch that also Edits the chapter counts as AI', () => {
  const root = cloneSample('ac18b');
  aiWritesChapter01(root);
  const p = chapterFile(root, CH01);
  const edit = { id: newId(), toolName: 'Edit', toolInput: { file_path: p, old_string: 'Do not post.', new_string: 'Do not post yet.' } };
  shellBatch(root, 'sed -i s/x/y/ chapters/' + CH01 + '.md', () => {
    writeFileSync(p, readFileSync(p, 'utf8').replace('Before you say anything, listen.', 'Silence earns your first turn.').replace('Do not post.', 'Do not post yet.'));
  }, [edit]);
  assert.equal(classesOf(root, CH01)[1], 'ai');
});

test('AC-18: a shell command naming chapters/ that changes nothing leaves every pair byte-identical', () => {
  const root = cloneSample('ac18c');
  aiWritesChapter01(root);
  const before = pairBytes(root, CH01);
  shellBatch(root, 'cat chapters/' + CH01 + '.md', null);
  assert.equal(pairBytes(root, CH01), before);
});

test('AC-18: a shell command that does not name the folder reads and writes no record', () => {
  const root = cloneSample('ac18d');
  aiWritesChapter01(root);
  const before = pairBytes(root, CH01);
  const id = newId();
  pre(root, 'Bash', { command: 'ls' }, id);
  assert.equal(readRecord(root, CH01).pending, null);
  post(root, [{ id, toolName: 'Bash', toolInput: { command: 'ls' } }]);
  assert.equal(pairBytes(root, CH01), before);
});

// ---------------------------------------------------------------------------
// AC-13: fail-open
// ---------------------------------------------------------------------------

function batchOutputs(root) {
  const p = chapterFile(root, CH01);
  const text = readFileSync(p, 'utf8').replace('Do not post.', 'Do not post yet.');
  const id = newId();
  const input = { file_path: p, content: text };
  const a = pre(root, 'Write', input, id);
  writeFileSync(p, text);
  const b = post(root, [{ toolName: 'Write', toolInput: input, id }]);
  const log = readFileSync(join(root, STATE, 'ai-use-log.jsonl'), 'utf8').trim().split('\n')
    .filter(Boolean).map((l) => { const r = JSON.parse(l); delete r.ts; return JSON.stringify(r); });
  const snaps = readdirSync(join(root, STATE, 'snapshots')).filter((f) => f.endsWith('.md')).length;
  // progress.json carries an `updated` timestamp; everything else must match.
  const progress = readFileSync(join(root, STATE, 'progress.json'), 'utf8').replace(/"updated": "[^"]*"/, '"updated": ""');
  return { pre: a.stdout, post: b.stdout, progress, log, snaps };
}

test('AC-13: a file where the provenance folder should be, a corrupt record, a corrupt baseline: hooks fail open', () => {
  const clean = batchOutputs(cloneSample('ac13-clean'));
  const blocked = cloneSample('ac13-file');
  writeFileSync(join(blocked, STATE, 'provenance'), 'not a folder');
  assert.deepEqual(batchOutputs(blocked), clean);

  const corrupt = cloneSample('ac13-record');
  mkdirSync(join(corrupt, STATE, 'provenance'));
  writeFileSync(recordFile(corrupt, CH01), '{ not json');
  assert.deepEqual(batchOutputs(corrupt), clean);
  assert.ok(readRecord(corrupt, CH01).gaps.some((g) => g.reason === 'record-unreadable'));

  const badBase = cloneSample('ac13-baseline');
  aiWritesChapter01(badBase);
  writeFileSync(baselineFile(badBase, CH01), 'garbage\n');
  const r = batchOutputs(badBase);
  assert.equal(r.pre, clean.pre);
  assert.ok(readRecord(badBase, CH01).gaps.some((g) => g.reason === 'baseline-mismatch'));
});

// ---------------------------------------------------------------------------
// AC-14, AC-15: no folder until a write; layouts
// ---------------------------------------------------------------------------

test('AC-14: no provenance file appears until a hook observes a chapter write', () => {
  const root = cloneSample('ac14');
  const id = newId();
  pre(root, 'Read', { file_path: chapterFile(root, CH01) }, id);
  post(root, [{ id, toolName: 'Read', toolInput: { file_path: chapterFile(root, CH01) } }]);
  const sid = newId();
  pre(root, 'Bash', { command: 'cat chapters/' + CH01 + '.md' }, sid);
  post(root, [{ id: sid, toolName: 'Bash', toolInput: { command: 'cat chapters/x' } }]);
  assert.equal(existsSync(join(root, STATE, 'provenance')), false);
  aiWritesChapter01(root);
  assert.ok(existsSync(recordFile(root, CH01)));
});

test('AC-15: under a renamed state folder, records land in the renamed folder', () => {
  const root = cloneSampleBookWithStateDir('prov-renamed', 'records');
  aiWritesChapter01(root);
  assert.ok(existsSync(recordFile(root, CH01, 'records')));
  assert.equal(existsSync(join(root, STATE)), false);
});

test('AC-15: in an adopted book, records land in the state folder and text below the boundary is ignored', () => {
  const root = adoptFixture('prov-adopted');
  const slug = 'ch01-the-first-question';
  const p = chapterFile(root, slug, FIXTURE_CHAPTERS_DIR);
  aiWrite(root, slug, readFileSync(p, 'utf8'), { chapters: FIXTURE_CHAPTERS_DIR });
  const before = readRecord(root, slug).paragraphs;
  const text = readFileSync(p, 'utf8');
  const cut = text.indexOf(FIXTURE_BOUNDARY);
  assert.ok(cut > 0, 'the fixture chapter has a boundary heading');
  writeFileSync(p, text + '\nA note added below the boundary by the author.\n');
  aiWrite(root, slug, readFileSync(p, 'utf8'), { chapters: FIXTURE_CHAPTERS_DIR });
  assert.deepEqual(readRecord(root, slug).paragraphs, before);
});
