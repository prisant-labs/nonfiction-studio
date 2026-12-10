// tests/engines/ai-use-summary.test.mjs
// what-it-is:   unit and CLI tests for hooks/lib/ai-use-log.mjs and `ns-doctor --ai-use`
// what-it-does: pins the per-chapter category proposal rule (any `generated` record proposes
//               ai-generated, because KDP keeps AI-generated text AI-generated after human
//               edits); a chapter with no record is `no-record`, never "no AI use"; a renamed or
//               deleted chapter's records surface under other_targets instead of vanishing;
//               non-chapter targets (production front and back matter) are listed apart;
//               malformed, unusable and untargeted records are counted, not dropped; the
//               coverage sentence is the doctor's own, computed once; the summary is read-only
//               and deterministic for a fixed tree and fixed mtimes
// runner:       node --test tests/engines/ai-use-summary.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, cpSync, rmSync, writeFileSync, utimesSync, readdirSync, readFileSync, statSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';

import { proposeCategory, readAiUseLog, summarizeAiUse } from '../../hooks/lib/ai-use-log.mjs';
import { runChecks } from '../../hooks/lib/doctor-engine.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const EXAMPLES = join(__dirname, '..', '..', 'examples');
const BIN = join(__dirname, '..', '..', 'bin', 'ns-doctor');

const CH1 = 'chapters/01-listening-before-speaking.md';
const CH2 = 'chapters/02-finding-your-network.md';
const CH3 = 'chapters/03-recordless.md';
const OLD = 'chapters/00-old-name.md';

const PAST = new Date('2019-01-01T00:00:00Z');
const FUTURE = new Date('2030-01-01T00:00:00Z');

function rec(ts, agent, scope, targets, surface = 'claude-code') {
  return JSON.stringify({ ts, agent, surface, scope, targets, summary: 'test record' });
}

function makeFixture() {
  const dir = mkdtempSync(join(tmpdir(), 'ns-ai-use-'));
  cpSync(join(EXAMPLES, 'sample-book'), dir, { recursive: true });
  writeFileSync(join(dir, CH3), '# Recordless\n\nNo record names this chapter.\n', 'utf8');
  const lines = [
    rec('2020-01-01T00:00:00Z', 'drafting-partner', 'generated', [CH1]),
    rec('2020-01-02T00:00:00Z', 'line-editor', 'assisted', [CH1]),
    rec('2020-01-03T00:00:00Z', 'hook:PostToolBatch', 'mechanical', [CH1]),
    '',
    '{ not json',
    rec('2020-01-04T00:00:00Z', 'line-editor', 'assisted', ['chapters\\02-finding-your-network.md'], 'chat'),
    rec('2020-01-05T00:00:00Z', 'drafting-partner', 'generated', [OLD]),
    rec('2020-01-06T00:00:00Z', 'line-editor', 'assisted', ['production/front-matter.md']),
    rec('2020-01-07T00:00:00Z', 'hook:PostToolBatch', 'mechanical', []),
    rec('not-a-date', 'drafting-partner', 'generated', [CH2]),
    rec('2020-01-08T00:00:00Z', 'research-librarian', 'mechanical', ['research/sources.md']),
    ''
  ];
  writeFileSync(join(dir, '_nonfiction-studio', 'ai-use-log.jsonl'), lines.join('\n'), 'utf8');
  utimesSync(join(dir, CH1), PAST, PAST);
  utimesSync(join(dir, CH2), FUTURE, FUTURE);
  utimesSync(join(dir, CH3), PAST, PAST);
  return dir;
}

function byPath(list, path) {
  return list.find((e) => e.path === path);
}

// ---- proposal rule ----------------------------------------------------------

test('proposeCategory: any generated record proposes ai-generated, even with later assisted edits', () => {
  assert.equal(proposeCategory({ generated: 1, assisted: 5, mechanical: 2 }), 'ai-generated');
});

test('proposeCategory: assisted without generated proposes ai-assisted', () => {
  assert.equal(proposeCategory({ generated: 0, assisted: 1, mechanical: 3 }), 'ai-assisted');
});

test('proposeCategory: mechanical only proposes mechanical-only, and nothing proposes no-record', () => {
  assert.equal(proposeCategory({ generated: 0, assisted: 0, mechanical: 1 }), 'mechanical-only');
  assert.equal(proposeCategory({ generated: 0, assisted: 0, mechanical: 0 }), 'no-record');
});

// ---- the shared reader -------------------------------------------------------

test('readAiUseLog: tolerates blank lines, names malformed lines by 1-based number, keeps record order', () => {
  const dir = makeFixture();
  try {
    const log = readAiUseLog(dir);
    assert.equal(log.present, true);
    assert.equal(log.path, '_nonfiction-studio/ai-use-log.jsonl');
    assert.deepEqual(log.malformed.map((m) => m.line), [5]);
    assert.equal(log.entries.length, 9);
    assert.equal(log.entries[0].line, 1);
    assert.equal(log.entries[0].record.agent, 'drafting-partner');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('readAiUseLog: a missing log is present=false with no entries, not an error', () => {
  const dir = makeFixture();
  try {
    rmSync(join(dir, '_nonfiction-studio', 'ai-use-log.jsonl'));
    const log = readAiUseLog(dir);
    assert.equal(log.present, false);
    assert.deepEqual(log.entries, []);
    assert.deepEqual(log.malformed, []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ---- the summary --------------------------------------------------------------

test('summarizeAiUse: every chapter on disk appears, with the proposal its records support', () => {
  const dir = makeFixture();
  try {
    const s = summarizeAiUse(dir);
    assert.equal(s.check, 'ai-use');
    assert.deepEqual(s.chapters.map((c) => c.path), [CH1, CH2, CH3]);

    const c1 = byPath(s.chapters, CH1);
    assert.equal(c1.proposed, 'ai-generated');
    assert.deepEqual(c1.scopes, { generated: 1, assisted: 1, mechanical: 1, other: 0 });
    assert.deepEqual(c1.agents, ['drafting-partner', 'hook:PostToolBatch', 'line-editor']);
    assert.equal(c1.first_ts, '2020-01-01T00:00:00Z');
    assert.equal(c1.last_ts, '2020-01-03T00:00:00Z');

    const c2 = byPath(s.chapters, CH2);
    assert.equal(c2.proposed, 'ai-assisted', 'a backslash target counts for its chapter; the bad-ts record does not');
    assert.deepEqual(c2.surfaces, ['chat']);

    const c3 = byPath(s.chapters, CH3);
    assert.equal(c3.proposed, 'no-record');
    assert.equal(c3.records, 0);
    assert.equal(c3.first_ts, null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('summarizeAiUse: a chapter path no longer on disk surfaces under other_targets, flagged, instead of vanishing', () => {
  const dir = makeFixture();
  try {
    const s = summarizeAiUse(dir);
    const old = byPath(s.other_targets, OLD);
    assert.ok(old, 'the renamed chapter record is reported');
    assert.equal(old.on_disk, false);
    assert.equal(old.in_chapters_folder, true);
    assert.equal(old.proposed, 'ai-generated');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('summarizeAiUse: non-chapter targets such as front matter are listed apart, sorted by path', () => {
  const dir = makeFixture();
  try {
    const s = summarizeAiUse(dir);
    assert.deepEqual(s.other_targets.map((t) => t.path), [OLD, 'production/front-matter.md', 'research/sources.md']);
    const fm = byPath(s.other_targets, 'production/front-matter.md');
    assert.equal(fm.on_disk, true);
    assert.equal(fm.in_chapters_folder, false);
    assert.equal(fm.proposed, 'ai-assisted');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('summarizeAiUse: malformed, unusable and untargeted records are counted, never silently dropped', () => {
  const dir = makeFixture();
  try {
    const s = summarizeAiUse(dir);
    assert.equal(s.log.present, true);
    assert.equal(s.log.records, 9);
    assert.deepEqual(s.log.malformed_lines, [5]);
    assert.equal(s.log.unusable_records, 1, 'the record whose ts does not parse');
    assert.equal(s.log.untargeted_records, 1, 'the record with an empty targets list');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('summarizeAiUse: the coverage sentence is the doctor\'s own, not a second computation', () => {
  const dir = makeFixture();
  try {
    const s = summarizeAiUse(dir);
    const { notices } = runChecks(dir);
    const doctorLine = notices.find((n) => n.type === 'ai-use-log.coverage-fraction').message;
    assert.equal(s.coverage.message, doctorLine);
    assert.equal(s.coverage.covered, 2);
    assert.equal(s.coverage.total, 3);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('summarizeAiUse: modified_after_last_record follows mtime against the newest record (set explicitly)', () => {
  const dir = makeFixture();
  try {
    const s = summarizeAiUse(dir);
    assert.equal(byPath(s.chapters, CH1).modified_after_last_record, false);
    assert.equal(byPath(s.chapters, CH2).modified_after_last_record, true);
    assert.equal(byPath(s.chapters, CH3).modified_after_last_record, true, 'no record at all counts as uncovered');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('summarizeAiUse: a missing log leaves every chapter at no-record and coverage at 0', () => {
  const dir = makeFixture();
  try {
    rmSync(join(dir, '_nonfiction-studio', 'ai-use-log.jsonl'));
    const s = summarizeAiUse(dir);
    assert.equal(s.log.present, false);
    assert.equal(s.log.records, 0);
    assert.ok(s.chapters.every((c) => c.proposed === 'no-record'));
    assert.equal(s.coverage.message, 'ai-use-log covers 0 of 3 chapters with writes');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('summarizeAiUse: honors a renamed chapters folder', () => {
  const dir = makeFixture();
  try {
    writeFileSync(join(dir, 'nonfiction-studio.json'), JSON.stringify({ chapters_dir: 'manuscript' }), 'utf8');
    mkdirSync(join(dir, 'manuscript'));
    writeFileSync(join(dir, 'manuscript', '01-one.md'), '# One\n', 'utf8');
    writeFileSync(join(dir, '_nonfiction-studio', 'ai-use-log.jsonl'),
      rec('2020-01-01T00:00:00Z', 'drafting-partner', 'generated', ['manuscript/01-one.md']) + '\n', 'utf8');
    const s = summarizeAiUse(dir);
    assert.deepEqual(s.chapters.map((c) => c.path), ['manuscript/01-one.md']);
    assert.equal(s.chapters[0].proposed, 'ai-generated');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ---- the CLI ------------------------------------------------------------------

function snapshotTree(dir) {
  const out = [];
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else out.push(p + ':' + statSync(p).size + ':' + readFileSync(p, 'utf8').length);
    }
  };
  walk(dir);
  return out.sort().join('\n');
}

test('ns-doctor --ai-use --json: exit 0, the summary as JSON, byte-identical across runs, and read-only', () => {
  const dir = makeFixture();
  try {
    const before = snapshotTree(dir);
    const a = spawnSync('node', [BIN, '--ai-use', '--json', '--project=' + dir], { encoding: 'utf8' });
    const b = spawnSync('node', [BIN, '--ai-use', '--json', '--project=' + dir], { encoding: 'utf8' });
    assert.equal(a.status, 0, a.stderr);
    assert.equal(a.stdout, b.stdout, 'same tree, same mtimes, same bytes');
    const s = JSON.parse(a.stdout);
    assert.equal(s.check, 'ai-use');
    assert.equal(byPath(s.chapters, CH1).proposed, 'ai-generated');
    assert.equal(snapshotTree(dir), before, 'the mode writes nothing');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('ns-doctor --ai-use (text): names each chapter with its proposal and prints the coverage sentence', () => {
  const dir = makeFixture();
  try {
    const r = spawnSync('node', [BIN, '--ai-use', '--project=' + dir], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(r.stdout.includes('ai-use-log covers 2 of 3 chapters with writes'), r.stdout);
    assert.ok(r.stdout.includes(CH1 + ': proposed ai-generated'), r.stdout);
    assert.ok(r.stdout.includes(CH3 + ': proposed no-record'), r.stdout);
    assert.ok(r.stdout.includes('line 5 is not valid JSON'), r.stdout);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('ns-doctor --ai-use: exit 2 outside a book project', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ns-ai-use-empty-'));
  try {
    const r = spawnSync('node', [BIN, '--ai-use', '--json', '--project=' + dir], { encoding: 'utf8' });
    assert.equal(r.status, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
