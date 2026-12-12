// tests/engines/provenance.test.mjs
// what-it-is:   unit tests for hooks/lib/provenance.mjs, the provenance record engine
//               (ADR-0032, provenance and attestations; ADR-0034, provenance record amendments)
// what-it-does: pins normalization, the similarity measure, the four-pass matching rule, the
//               class transitions, the fixture truths, determinism, cost and privacy. Every
//               fixture is read-only; nothing here writes a file.
// runner:       node --test "tests/engines/*.test.mjs"

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  RECORD_VERSION,
  MATCH_BUDGET,
  toLf,
  splitParagraphs,
  tokensOf,
  hashTokens,
  paragraphsOf,
  similarity,
  containment,
  matchParagraphs,
  reconcile,
  serializeRecord,
  parseRecord,
  byClassOf
} from '../../hooks/lib/provenance.mjs';
import { countWords } from '../../hooks/lib/stylometry-engine.mjs';
import { replayEngine } from '../lib/provenance-replay.mjs';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const REPO_ROOT = resolve(__dirname, '..', '..');
const FIXTURES = join(__dirname, 'fixtures', 'provenance');
const SAMPLE_CHAPTERS = join(REPO_ROOT, 'examples', 'sample-book', 'chapters');

const read = (...p) => readFileSync(join(...p), 'utf8');
/** a/b === c/d, compared as rationals. */
const ratEq = (r, num, den) => assert.equal(r.num * den, num * r.den, `${r.num}/${r.den} != ${num}/${den}`);

function samplePrograms() {
  return readdirSync(SAMPLE_CHAPTERS).filter((f) => f.endsWith('.md')).sort()
    .map((f) => read(SAMPLE_CHAPTERS, f));
}

// ---------------------------------------------------------------------------
// AC-1: normalization
// ---------------------------------------------------------------------------

test('AC-1: editor behaviour and claim markers never change a paragraph hash', () => {
  for (const text of samplePrograms()) {
    for (const p of splitParagraphs(toLf(text))) {
      const h = hashTokens(tokensOf(p));
      const variants = [
        p.replace(/\n/g, '\r\n'),
        p.split('\n').map((l) => l + '   ').join('\n'),
        p.split('\n').map((l) => '    ' + l).join('\n'),
        tokensOf(p).join('\n'),
        p.replace(/\[claim: EV-\d{4}\]/g, ''),
        p + ' [UNVERIFIED]',
        p.replace(/\.(\s|$)/, '. [SOURCE-UNVERIFIABLE]$1')
      ];
      for (const v of variants) assert.equal(hashTokens(tokensOf(v)), h, 'variant changed the hash of: ' + p.slice(0, 40));
      const toks = tokensOf(p);
      if (toks.length > 0) {
        const changed = toks.slice(); changed[0] = changed[0] + 'x';
        assert.notEqual(hashTokens(changed), h);
        assert.notEqual(hashTokens(toks.slice(1)), h);
        assert.notEqual(hashTokens([...toks, 'extra']), h);
      }
    }
  }
});

test('AC-1: hashes are 16 lowercase hex characters, and an all-marker paragraph is a paragraph', () => {
  const h = hashTokens(tokensOf('Hello world.'));
  assert.match(h, /^[0-9a-f]{16}$/);
  const paras = paragraphsOf('[UNVERIFIED]\n\nText here.\n');
  assert.equal(paras.length, 2);
  assert.equal(paras[0].tokens.length, 0);
});

test('AC-1: NFC keeps a decomposed accent equal to the composed one', () => {
  assert.equal(hashTokens(tokensOf('caf\u00e9 au lait')), hashTokens(tokensOf('cafe\u0301 au lait')));
});

// ---------------------------------------------------------------------------
// AC-2: the measure, against the hand-computed cases
// ---------------------------------------------------------------------------

test('AC-2: similarity and containment match the hand-computed rationals', () => {
  const old = tokensOf('The better entry strategy is to listen before you post anything at all.');
  const edit = tokensOf('The best entry strategy is to listen before you post anything.');
  const rewrite = tokensOf('Listening first is how newcomers earn the right to speak.');
  ratEq(similarity(old, edit), 18, 24); // case A
  ratEq(similarity(old, rewrite), 4, 23); // case B
  const ten = 'a b c d e f g h i j'.split(' ');
  ratEq(similarity(ten, 'a b c d e v w x y z'.split(' ')), 10, 20); // case C, the boundary
  ratEq(similarity(ten, 'a b c d v w x y z u'.split(' ')), 8, 20); // case D
  const o = Array.from({ length: 20 }, (_, i) => 't' + i);
  ratEq(similarity(o.slice(0, 12), o), 24, 32); // split example
  ratEq(similarity(o.slice(12), o), 16, 28);
  ratEq(containment(o.slice(12), o), 8, 8);
  const o1 = Array.from({ length: 12 }, (_, i) => 'p' + i);
  const o2 = Array.from({ length: 8 }, (_, i) => 'q' + i);
  ratEq(similarity([...o1, ...o2], o1), 24, 32); // merge example
  ratEq(containment(o2, [...o1, ...o2]), 8, 8);
  ratEq(similarity([], []), 1, 1);
});

test('AC-2: case C is an edit and case D a rewrite (the comparison is >= 0.5)', () => {
  const old = [{ tokens: 'a b c d e f g h i j'.split(' '), hash: 'x', words: 10, class: 'ai' }];
  const mk = (s) => paragraphsOf(s);
  assert.deepEqual(matchParagraphs(old, mk('a b c d e v w x y z'), 'author').classes, ['ai-edited-by-author']);
  assert.deepEqual(matchParagraphs(old, mk('a b c d v w x y z u'), 'author').classes, ['author']);
});

// ---------------------------------------------------------------------------
// AC-3: no false pairing on the sample book
// ---------------------------------------------------------------------------

test('AC-3: distinct sample-book paragraphs never pair', () => {
  const paras = samplePrograms().flatMap((t) => paragraphsOf(toLf(t))).filter((p) => p.tokens.length >= 5);
  for (let i = 0; i < paras.length; i++) {
    for (let j = 0; j < paras.length; j++) {
      if (i === j || paras[i].hash === paras[j].hash) continue;
      const s = similarity(paras[i].tokens, paras[j].tokens);
      const c = containment(paras[i].tokens, paras[j].tokens);
      assert.ok(2 * s.num < s.den, `sim >= 0.5 for pair ${i},${j}`);
      assert.ok(5 * c.num < 4 * c.den, `cont >= 0.8 for pair ${i},${j}`);
    }
  }
});

// ---------------------------------------------------------------------------
// AC-4: every cell of the transition table
// ---------------------------------------------------------------------------

const BASE = 'alpha beta gamma delta epsilon zeta eta theta iota kappa';
const EDITED = 'alpha beta gamma delta epsilon zeta eta theta iota lambda';
const REWRITTEN = 'one two three four five six seven eight nine ten';
const TABLE = {
  // prior: [ai edits, ai rewrites, author edits, author rewrites, unknown edits, unknown rewrites]
  'ai': ['ai', 'ai', 'ai-edited-by-author', 'author', 'ai', 'unknown'],
  'ai-edited-by-author': ['ai-edited-by-author', 'ai', 'ai-edited-by-author', 'author', 'ai-edited-by-author', 'unknown'],
  'author': ['author-edited-by-ai', 'ai', 'author', 'author', 'author', 'unknown'],
  'author-edited-by-ai': ['author-edited-by-ai', 'ai', 'author-edited-by-ai', 'author', 'author-edited-by-ai', 'unknown'],
  'unknown': ['unknown', 'ai', 'unknown', 'author', 'unknown', 'unknown']
};

test('AC-4: the transition table, cell by cell', () => {
  const actors = ['ai', 'ai', 'author', 'author', 'unknown', 'unknown'];
  for (const [prior, row] of Object.entries(TABLE)) {
    const old = paragraphsOf(BASE).map((p) => ({ ...p, class: prior }));
    row.forEach((expected, k) => {
      const next = paragraphsOf(k % 2 === 0 ? EDITED : REWRITTEN);
      const got = matchParagraphs(old, next, actors[k]).classes[0];
      assert.equal(got, expected, `prior ${prior}, actor ${actors[k]}, ${k % 2 === 0 ? 'edit' : 'rewrite'}`);
    });
  }
  for (const actor of ['ai', 'author', 'unknown']) {
    assert.deepEqual(matchParagraphs([], paragraphsOf(REWRITTEN), actor).classes, [actor], 'new paragraph, ' + actor);
  }
});

test('AC-4: an exact match keeps its class whatever the actor', () => {
  for (const prior of Object.keys(TABLE)) {
    const old = paragraphsOf(BASE).map((p) => ({ ...p, class: prior }));
    for (const actor of ['ai', 'author', 'unknown']) {
      assert.deepEqual(matchParagraphs(old, paragraphsOf(BASE), actor).classes, [prior]);
    }
  }
});

// ---------------------------------------------------------------------------
// AC-5, AC-6 and the other fixtures: engine replay against hand truth
// ---------------------------------------------------------------------------

function checkFixture(name) {
  const dir = join(FIXTURES, name);
  const expected = JSON.parse(read(dir, 'expected.json'));
  const { final } = replayEngine(dir);
  assert.deepEqual(final.record.paragraphs.map((p) => p.class), expected.classes, name + ' classes');
  const tally = byClassOf(final.record.paragraphs);
  assert.deepEqual(tally.by_class, expected.by_class, name + ' by_class');
  assert.equal(tally.words, expected.words, name + ' words');
  if (expected.fractions) assert.deepEqual(tally.fractions, expected.fractions, name + ' fractions');
  return final;
}

test('AC-5: half-rewritten preconditions hold before anything else', () => {
  const dir = join(FIXTURES, 'half-rewritten');
  const v1 = paragraphsOf(toLf(read(dir, 'v1.md')));
  const v2 = paragraphsOf(toLf(read(dir, 'v2.md')));
  assert.equal(v1.length, 15);
  assert.equal(v1.reduce((a, p) => a + p.words, 0), 528);
  assert.equal(countWords(read(SAMPLE_CHAPTERS, '01-listening-before-speaking.md')), 528);
  assert.equal(read(dir, 'v1.md'), read(SAMPLE_CHAPTERS, '01-listening-before-speaking.md'));
  for (const pos of [2, 4, 6, 8, 10, 12, 14]) {
    const r = v2[pos - 1];
    assert.equal(r.words, v1[pos - 1].words, 'rewrite keeps the word count at ' + pos);
    for (const o of v1) {
      const s = similarity(o.tokens, r.tokens);
      assert.ok(2 * s.num < s.den, 'rewrite ' + pos + ' scores sim >= 0.5');
      if (r.tokens.length >= 5) { const c = containment(r.tokens, o.tokens); assert.ok(5 * c.num < 4 * c.den); }
      if (o.tokens.length >= 5) { const c = containment(o.tokens, r.tokens); assert.ok(5 * c.num < 4 * c.den); }
    }
  }
});

test('AC-5: the half-rewritten chapter matches its hand truth exactly', () => {
  checkFixture('half-rewritten');
});

test('AC-6: split, merge, move, move-with-edit and delete match their hand truth', () => {
  checkFixture('split-merge-move');
});

test('claim-marker swaps by an agent keep an author paragraph author', () => {
  checkFixture('markers');
});

test('a chapter that predates its record starts unknown and stays unknown under AI edits', () => {
  checkFixture('upgraded');
});

// ---------------------------------------------------------------------------
// Record states the hooks must handle
// ---------------------------------------------------------------------------

test('an unreadable record restarts as unknown with a record-unreadable gap', () => {
  const r = reconcile({ state: 'unreadable', record: null, baseline: null }, toLf(BASE + '\n'), 'author');
  assert.deepEqual(r.record.paragraphs.map((p) => p.class), ['unknown']);
  assert.deepEqual(r.record.gaps.map((g) => g.reason), ['record-unreadable']);
  assert.equal(r.record.gap_count, 1);
});

test('a baseline that disagrees with its record pairs by hash only and records baseline-mismatch', () => {
  const first = reconcile({ state: 'absent', record: null, baseline: null }, '', 'author');
  const written = reconcile({ state: 'present', record: first.record, baseline: first.baseline }, BASE + '\n\n' + REWRITTEN + '\n', 'ai');
  const r = reconcile({ state: 'present', record: written.record, baseline: 'something else entirely\n' }, BASE + '\n\n' + EDITED + '\n', 'author');
  assert.deepEqual(r.record.paragraphs.map((p) => p.class), ['ai', 'unknown']);
  assert.ok(r.record.gaps.some((g) => g.reason === 'baseline-mismatch'));
});

test('seq counts only updates that change paragraphs or gaps, and gaps keep the newest 20', () => {
  const a = reconcile({ state: 'absent', record: null, baseline: null }, BASE + '\n', 'ai');
  assert.equal(a.record.seq, 1);
  const same = reconcile({ state: 'present', record: a.record, baseline: a.baseline }, BASE + '\n', 'author');
  assert.equal(same.record.seq, 1);
  assert.equal(serializeRecord(same.record), serializeRecord(a.record));
  let pair = { state: 'present', record: a.record, baseline: a.baseline };
  for (let i = 0; i < 25; i++) {
    const r = reconcile(pair, BASE + '\n', 'unknown', { extraGaps: ['pre-write-missed'] });
    pair = { state: 'present', record: r.record, baseline: r.baseline };
  }
  assert.equal(pair.record.gap_count, 25);
  assert.equal(pair.record.gaps.length, 20);
  assert.equal(pair.record.gaps[19].seq, pair.record.seq);
});

// ---------------------------------------------------------------------------
// AC-12: determinism
// ---------------------------------------------------------------------------

test('AC-12: replaying every fixture twice, and from CRLF copies, gives identical bytes', () => {
  for (const name of readdirSync(FIXTURES).sort()) {
    const dir = join(FIXTURES, name);
    const a = replayEngine(dir);
    const b = replayEngine(dir);
    const c = replayEngine(dir, (t) => t.replace(/\n/g, '\r\n'));
    for (const other of [b, c]) {
      assert.equal(serializeRecord(other.pair.record), serializeRecord(a.pair.record), name + ' record');
      assert.equal(other.pair.baseline, a.pair.baseline, name + ' baseline');
      assert.equal(serializeRecord(other.final.record), serializeRecord(a.final.record), name + ' reading');
    }
  }
});

test('the record serializes with the schema key order and round-trips through parseRecord', () => {
  const { pair } = replayEngine(join(FIXTURES, 'split-merge-move'));
  const text = serializeRecord(pair.record);
  assert.ok(text.endsWith('\n'));
  assert.deepEqual(Object.keys(JSON.parse(text)), ['version', 'seq', 'pending', 'gap_count', 'gaps', 'paragraphs']);
  const parsed = parseRecord(text);
  assert.equal(parsed.ok, true);
  assert.equal(serializeRecord(parsed.record), text);
  assert.equal(pair.record.version, RECORD_VERSION);
  for (const bad of ['', '{', '[]', '{"version":2,"seq":0,"pending":null,"gap_count":0,"gaps":[],"paragraphs":[]}',
    '{"version":1,"seq":0,"pending":null,"gap_count":0,"gaps":[],"paragraphs":[{"hash":"zz","words":1,"class":"ai"}]}',
    '{"version":1,"seq":0,"pending":null,"gap_count":0,"gaps":[],"paragraphs":[{"hash":"0123456789abcdef","words":1,"class":"robot"}]}']) {
    assert.equal(parseRecord(bad).ok, false, 'accepted: ' + bad);
  }
});

// ---------------------------------------------------------------------------
// AC-19: cost
// ---------------------------------------------------------------------------

test('AC-19: sample-book fixtures stay under 200,000 LCS cells per update', () => {
  for (const name of readdirSync(FIXTURES).sort()) {
    const { cellsPerUpdate } = replayEngine(join(FIXTURES, name));
    for (const c of cellsPerUpdate) assert.ok(c < 200000, name + ' used ' + c + ' cells');
  }
});

test('AC-19: a 10,000-word chapter rewritten in one write is bounded and deterministic', () => {
  const para = (seed) => Array.from({ length: 100 }, (_, i) => 'w' + seed + '_' + (i % 37)).join(' ');
  const before = Array.from({ length: 100 }, (_, k) => para('a' + k)).join('\n\n') + '\n';
  const after = Array.from({ length: 100 }, (_, k) => para('b' + k)).join('\n\n') + '\n';
  const start = reconcile({ state: 'absent', record: null, baseline: null }, before, 'ai');
  const pair = { state: 'present', record: start.record, baseline: start.baseline };
  const r1 = reconcile(pair, after, 'author');
  const r2 = reconcile(pair, after, 'author');
  assert.equal(serializeRecord(r1.record), serializeRecord(r2.record));
  assert.ok(r1.cells <= MATCH_BUDGET);
  const exceeded = r1.record.gaps.some((g) => g.reason === 'match-budget-exceeded');
  if (!exceeded) assert.ok(r1.record.paragraphs.every((p) => p.class === 'author'));
});

test('AC-19: an exhausted budget makes unpaired paragraphs unknown and records the gap', () => {
  // A first AI write: the record starts empty, then the write makes both paragraphs ai.
  const empty = reconcile({ state: 'absent', record: null, baseline: null }, '', 'author');
  const start = reconcile({ state: 'present', record: empty.record, baseline: empty.baseline },
    BASE + '\n\n' + REWRITTEN + '\n', 'ai');
  assert.deepEqual(start.record.paragraphs.map((p) => p.class), ['ai', 'ai']);
  const pair = { state: 'present', record: start.record, baseline: start.baseline };
  const r = reconcile(pair, EDITED + '\n\n' + REWRITTEN + '\n', 'author', { budget: 10 });
  assert.deepEqual(r.record.paragraphs.map((p) => p.class), ['unknown', 'ai']);
  assert.ok(r.record.gaps.some((g) => g.reason === 'match-budget-exceeded'));
});

// ---------------------------------------------------------------------------
// AC-20: privacy
// ---------------------------------------------------------------------------

test('AC-20: no record holds three consecutive tokens of its chapter, and keys are the schema', () => {
  for (const name of readdirSync(FIXTURES).sort()) {
    const dir = join(FIXTURES, name);
    const { pair } = replayEngine(dir);
    const text = serializeRecord(pair.record);
    const steps = JSON.parse(read(dir, 'steps.json'));
    for (const s of steps) {
      const toks = tokensOf(read(dir, s.state));
      for (let i = 0; i + 2 < toks.length; i++) {
        assert.ok(!text.includes(toks.slice(i, i + 3).join(' ')), name + ' leaks ' + toks.slice(i, i + 3).join(' '));
      }
    }
    for (const p of pair.record.paragraphs) assert.deepEqual(Object.keys(p), ['hash', 'words', 'class']);
  }
});
