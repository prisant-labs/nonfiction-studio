// what-it-is:   the provenance record engine (ADR-0032, provenance and attestations; ADR-0034,
//               provenance record amendments). One module shared by the PreToolUse hook, the
//               PostToolBatch hook, the SessionStart seeding and `ns-doctor --provenance`.
// what-it-does: splits a chapter's prose into paragraphs, normalizes and hashes them, matches the
//               last recorded state against the current text in four passes (exact, edit, split,
//               merge), and gives each current paragraph one class: ai, ai-edited-by-author,
//               author, author-edited-by-ai or unknown. It also reads and writes the record pair
//               `<state>/provenance/<slug>.json` and `<slug>.last.md`, and builds the doctor's
//               read-only summary. The record is a measured proxy for authorship, not proof.
// why:          the snapshots keep only pre-write copies, ten per chapter, so they cannot say who
//               wrote a paragraph. The baseline copy beside each record (ADR-0034 Decision 1) is
//               the text the next comparison runs from.
// contracts:    docs/formats/provenance.md is the format page. Determinism: no wall-clock value,
//               no file modification time and no locale-dependent sort reaches a record or the
//               doctor output; every sort is plain code-unit order.
// used-by:      hooks/pre-tool-use.mjs, hooks/post-tool-batch.mjs, hooks/lib/doctor-engine.mjs,
//               bin/ns-doctor
// failure:      the pure functions never throw on string input. The file helpers throw on I/O
//               errors; every hook caller wraps them and fails open.

import {
  readFileSync,
  writeFileSync,
  renameSync,
  mkdirSync,
  existsSync,
  readdirSync,
  statSync,
  rmdirSync,
  unlinkSync
} from 'node:fs';
import { join, basename, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { evaluatedAnchorRegex } from './anchors.mjs';
import { stateDirOf, stateDirNameOf, chaptersDirOf, chaptersDirNameOf } from './bible.mjs';
import { proseOf, proseBoundaryAt } from './prose.mjs';
import { countWords } from './stylometry-engine.mjs';

export const RECORD_VERSION = 1;
/** An edit keeps at least half of the combined tokens in order: sim >= 1/2 (ADR-0034 Decision 4). */
export const T_EDIT = { num: 1, den: 2 };
/** A split or merge source holds at least four fifths of the smaller paragraph. */
export const T_CONTAIN = { num: 4, den: 5 };
/** Passes 3 and 4 consider only paragraphs of at least this many tokens. */
export const MIN_TOKENS = 5;
/** LCS cells one update may spend before unpaired paragraphs become unknown. */
export const MATCH_BUDGET = 4000000;
/** The record keeps this many of the most recent gaps; gap_count counts all of them. */
export const GAP_LIMIT = 20;

export const CLASSES = ['ai', 'ai-edited-by-author', 'author', 'author-edited-by-ai', 'unknown'];
export const GAP_REASONS = [
  'pre-write-missed',
  'post-write-missed',
  'baseline-mismatch',
  'record-unreadable',
  'update-failed',
  'match-budget-exceeded'
];
export const PROXY_NOTICE =
  'A measured proxy for authorship, not ground truth. It cannot see text pasted from an AI tool ' +
  'outside the plugin, a session without hooks, or a shell command that does not name the chapters folder.';

const HASH_RE = /^[0-9a-f]{16}$/;
// The apparatus markers of docs/formats/claim-markers.md. An agent adding or swapping one must
// never change a paragraph's hash, or fact-checking would turn author prose into AI edits.
const MARKER_RE = /\[(?:claim|quote): EV-\d{4}\]|\[UNVERIFIED\]|\[SOURCE-UNVERIFIABLE\]/g;
// The evaluated promise anchors (ADR-0033, promise ledger, decision 7), from the one anchor table.
// Marking where a promise is made or paid must never change a paragraph's hash either, or adding
// a payoff anchor would turn an author's paragraph into an AI edit.
const ANCHOR_RE = evaluatedAnchorRegex();

// ---------------------------------------------------------------------------
// Paragraphs, normalization and hashing
// ---------------------------------------------------------------------------

/** CRLF and lone CR become LF; nothing else changes. */
export function toLf(text) {
  return typeof text === 'string' ? text.replace(/\r\n?/g, '\n') : '';
}

/** Maximal runs of lines that each hold a non-whitespace character, joined by LF. */
export function splitParagraphs(text) {
  const out = [];
  let cur = [];
  for (const line of toLf(text).split('\n')) {
    if (/\S/.test(line)) {
      cur.push(line);
    } else if (cur.length > 0) {
      out.push(cur.join('\n'));
      cur = [];
    }
  }
  if (cur.length > 0) out.push(cur.join('\n'));
  return out;
}

/** Claim markers and evaluated anchors removed, NFC applied, split on whitespace. Tokens compare exactly. */
export function tokensOf(paragraph) {
  if (typeof paragraph !== 'string') return [];
  return paragraph.replace(MARKER_RE, ' ').replace(ANCHOR_RE, ' ').normalize('NFC').split(/\s+/).filter((t) => t !== '');
}

/** First 16 lowercase hex characters of the SHA-256 of the tokens joined by single spaces. */
export function hashTokens(tokens) {
  return createHash('sha256').update(tokens.join(' '), 'utf8').digest('hex').slice(0, 16);
}

/** The prose's paragraphs, each with its tokens, hash and word weight. */
export function paragraphsOf(prose) {
  return splitParagraphs(prose).map((text) => {
    const tokens = tokensOf(text);
    return { tokens, hash: hashTokens(tokens), words: countWords(text) };
  });
}

// ---------------------------------------------------------------------------
// The measure
// ---------------------------------------------------------------------------

/** Word-level longest common subsequence length, in two rows. */
export function lcsLength(a, b) {
  if (a.length === 0 || b.length === 0) return 0;
  let prev = new Array(b.length + 1).fill(0);
  let cur = new Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    const ai = a[i - 1];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = ai === b[j - 1] ? prev[j - 1] + 1 : (prev[j] > cur[j - 1] ? prev[j] : cur[j - 1]);
    }
    const t = prev; prev = cur; cur = t;
    cur.fill(0);
  }
  return prev[b.length];
}

/** sim(a, b) = 2L / (|a| + |b|), as an unreduced rational. Two empty sequences score 1. */
export function similarity(a, b) {
  if (a.length + b.length === 0) return { num: 1, den: 1 };
  return { num: 2 * lcsLength(a, b), den: a.length + b.length };
}

/** cont(a in b) = L / |a|, as an unreduced rational. */
export function containment(a, b) {
  if (a.length === 0) return { num: 0, den: 1 };
  return { num: lcsLength(a, b), den: a.length };
}

/** Size of the multiset intersection: an upper bound on the LCS, used to prune. */
function bagOverlap(a, b) {
  const counts = new Map();
  for (const t of a) counts.set(t, (counts.get(t) || 0) + 1);
  let n = 0;
  for (const t of b) {
    const c = counts.get(t);
    if (c) { n++; counts.set(t, c - 1); }
  }
  return n;
}

// ---------------------------------------------------------------------------
// Classes
// ---------------------------------------------------------------------------

function parseClass(cls) {
  switch (cls) {
    case 'ai': return { origin: 'ai', flag: false };
    case 'ai-edited-by-author': return { origin: 'ai', flag: true };
    case 'author': return { origin: 'author', flag: false };
    case 'author-edited-by-ai': return { origin: 'author', flag: true };
    default: return { origin: 'unknown', flag: false };
  }
}

function classOf(origin, flag) {
  if (origin === 'ai') return flag ? 'ai-edited-by-author' : 'ai';
  if (origin === 'author') return flag ? 'author-edited-by-ai' : 'author';
  return 'unknown';
}

const ORIGIN_TIE_RANK = { ai: 0, unknown: 1, author: 2 };

/**
 * The class of a paragraph with one or more sources. The origin is the source origin holding
 * the most source words (ties: ai, then unknown, then author). The flag is set when any source
 * was flagged, when the sources hold two known origins, or when a known actor differs from a
 * known origin. `unknown` ignores the flag.
 */
function classFromSources(sources, actor) {
  const weight = new Map();
  let anyFlag = false;
  const known = new Set();
  for (const s of sources) {
    const c = parseClass(s.class);
    weight.set(c.origin, (weight.get(c.origin) || 0) + s.words);
    if (c.flag) anyFlag = true;
    if (c.origin !== 'unknown') known.add(c.origin);
  }
  const origin = [...weight.entries()]
    .sort((x, y) => (y[1] - x[1]) || (ORIGIN_TIE_RANK[x[0]] - ORIGIN_TIE_RANK[y[0]]))[0][0];
  const flag = anyFlag || known.size > 1 ||
    (actor !== 'unknown' && origin !== 'unknown' && actor !== origin);
  return classOf(origin, flag);
}

// ---------------------------------------------------------------------------
// The matching rule
// ---------------------------------------------------------------------------

/**
 * Matches old paragraphs (with classes) to new paragraphs and classes the new ones.
 *
 * @param {{tokens:string[],hash:string,words:number,class:string}[]} oldParas
 * @param {{tokens:string[],hash:string,words:number}[]} newParas
 * @param {'ai'|'author'|'unknown'} actor
 * @param {{budget?:number}} [opts]
 * @returns {{classes:string[], exact:boolean[], cells:number, budgetExceeded:boolean}}
 */
export function matchParagraphs(oldParas, newParas, actor, opts = {}) {
  const budget = Number.isFinite(opts.budget) ? opts.budget : MATCH_BUDGET;
  const nOld = oldParas.length;
  const nNew = newParas.length;
  const pairOfNew = new Array(nNew).fill(-1); // index of the old paragraph paired in pass 1 or 2
  const pairedOld = new Array(nOld).fill(false);
  const exact = new Array(nNew).fill(false);
  const sources = Array.from({ length: nNew }, () => []);
  let cells = 0;
  let budgetExceeded = false;
  const lcsCache = new Map();

  // Returns the LCS length, or null when the budget cannot cover this pair.
  const lcsOf = (i, j) => {
    const key = i + ':' + j;
    if (lcsCache.has(key)) return lcsCache.get(key);
    const a = newParas[i].tokens;
    const b = oldParas[j].tokens;
    const cost = a.length * b.length;
    if (cells + cost > budget) { budgetExceeded = true; return null; }
    cells += cost;
    const L = lcsLength(a, b);
    lcsCache.set(key, L);
    return L;
  };

  // Pass 1, exact: the k-th occurrence of a hash in old pairs with the k-th in new.
  const oldByHash = new Map();
  oldParas.forEach((p, j) => {
    if (!oldByHash.has(p.hash)) oldByHash.set(p.hash, []);
    oldByHash.get(p.hash).push(j);
  });
  const used = new Map();
  newParas.forEach((p, i) => {
    const list = oldByHash.get(p.hash);
    if (!list) return;
    const k = used.get(p.hash) || 0;
    if (k < list.length) {
      const j = list[k];
      used.set(p.hash, k + 1);
      pairOfNew[i] = j;
      pairedOld[j] = true;
      exact[i] = true;
    }
  });

  // Pass 2, edit: every free pair at or above T_EDIT, taken in descending similarity.
  const candidates = [];
  outer:
  for (let i = 0; i < nNew; i++) {
    if (pairOfNew[i] !== -1) continue;
    for (let j = 0; j < nOld; j++) {
      if (pairedOld[j]) continue;
      const a = newParas[i].tokens;
      const b = oldParas[j].tokens;
      const den = a.length + b.length;
      if (den === 0) { candidates.push({ i, j, num: 1, den: 1 }); continue; }
      // Bound: 2 * overlap / den must reach 1/2 for an LCS to be worth computing.
      if (4 * bagOverlap(a, b) < den) continue;
      const L = lcsOf(i, j);
      if (L === null) break outer;
      if (4 * L >= den) candidates.push({ i, j, num: 2 * L, den });
    }
  }
  candidates.sort((x, y) => (y.num * x.den - x.num * y.den) || (x.i - y.i) || (x.j - y.j));
  for (const c of candidates) {
    if (pairOfNew[c.i] !== -1 || pairedOld[c.j]) continue;
    pairOfNew[c.i] = c.j;
    pairedOld[c.j] = true;
    sources[c.i].push(c.j);
  }

  if (!budgetExceeded) {
    // Pass 3, split: an unpaired new paragraph takes the old one that best contains it.
    for (let i = 0; i < nNew && !budgetExceeded; i++) {
      if (pairOfNew[i] !== -1 || newParas[i].tokens.length < MIN_TOKENS) continue;
      const a = newParas[i].tokens;
      let best = null;
      for (let j = 0; j < nOld; j++) {
        if (5 * bagOverlap(a, oldParas[j].tokens) < 4 * a.length) continue;
        const L = lcsOf(i, j);
        if (L === null) break;
        if (5 * L >= 4 * a.length && (best === null || L > best.L)) best = { j, L };
      }
      if (best !== null && !budgetExceeded) sources[i].push(best.j);
    }
  }

  if (!budgetExceeded) {
    // Pass 4, merge: an unpaired old paragraph joins the new one that best contains it.
    for (let j = 0; j < nOld && !budgetExceeded; j++) {
      if (pairedOld[j] || oldParas[j].tokens.length < MIN_TOKENS) continue;
      const b = oldParas[j].tokens;
      let best = null;
      for (let i = 0; i < nNew; i++) {
        if (exact[i]) continue;
        if (5 * bagOverlap(b, newParas[i].tokens) < 4 * b.length) continue;
        const L = lcsOf(i, j);
        if (L === null) break;
        if (5 * L >= 4 * b.length && (best === null || L > best.L)) best = { i, L };
      }
      if (best !== null && !budgetExceeded && !sources[best.i].includes(j)) sources[best.i].push(j);
    }
  }

  const classes = newParas.map((p, i) => {
    if (exact[i]) return oldParas[pairOfNew[i]].class;
    if (sources[i].length > 0) {
      return classFromSources(sources[i].map((j) => oldParas[j]), actor);
    }
    if (budgetExceeded) return 'unknown';
    return classOf(actor, false);
  });
  return { classes, exact, cells, budgetExceeded };
}

// ---------------------------------------------------------------------------
// The record
// ---------------------------------------------------------------------------

export function emptyRecord() {
  return { version: RECORD_VERSION, seq: 0, pending: null, gap_count: 0, gaps: [], paragraphs: [] };
}

/** JSON with the schema's key order, two-space indent, trailing newline. */
export function serializeRecord(record) {
  const ordered = {
    version: record.version,
    seq: record.seq,
    pending: record.pending
      ? { calls: record.pending.calls.map((c) => ({ id: c.id, agent: c.agent, kind: c.kind })) }
      : null,
    gap_count: record.gap_count,
    gaps: record.gaps.map((g) => ({ seq: g.seq, reason: g.reason })),
    paragraphs: record.paragraphs.map((p) => ({ hash: p.hash, words: p.words, class: p.class }))
  };
  return JSON.stringify(ordered, null, 2) + '\n';
}

const isInt = (n) => Number.isInteger(n) && n >= 0;

/** Parses and validates a record. Never throws. */
export function parseRecord(text) {
  let r;
  try {
    r = JSON.parse(text);
  } catch {
    return { ok: false };
  }
  if (!r || typeof r !== 'object' || Array.isArray(r)) return { ok: false };
  if (r.version !== RECORD_VERSION || !isInt(r.seq) || !isInt(r.gap_count)) return { ok: false };
  if (!Array.isArray(r.gaps) || !Array.isArray(r.paragraphs)) return { ok: false };
  for (const g of r.gaps) {
    if (!g || !isInt(g.seq) || !GAP_REASONS.includes(g.reason)) return { ok: false };
  }
  for (const p of r.paragraphs) {
    if (!p || typeof p.hash !== 'string' || !HASH_RE.test(p.hash) || !isInt(p.words) ||
        !CLASSES.includes(p.class)) return { ok: false };
  }
  let pending = null;
  if (r.pending !== null) {
    if (!r.pending || !Array.isArray(r.pending.calls)) return { ok: false };
    for (const c of r.pending.calls) {
      if (!c || typeof c.id !== 'string' || typeof c.agent !== 'string' ||
          (c.kind !== 'write' && c.kind !== 'shell')) return { ok: false };
    }
    pending = { calls: r.pending.calls.map((c) => ({ id: c.id, agent: c.agent, kind: c.kind })) };
  }
  return {
    ok: true,
    record: {
      version: r.version,
      seq: r.seq,
      pending,
      gap_count: r.gap_count,
      gaps: r.gaps.map((g) => ({ seq: g.seq, reason: g.reason })),
      paragraphs: r.paragraphs.map((p) => ({ hash: p.hash, words: p.words, class: p.class }))
    }
  };
}

function sameParagraphs(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].hash !== b[i].hash || a[i].words !== b[i].words || a[i].class !== b[i].class) return false;
  }
  return true;
}

/**
 * One update: compares the record's last state with the current prose and returns the new
 * record and baseline. Pure. `pair.state` is 'absent', 'present' or 'unreadable'. The record's
 * `pending` passes through untouched; the hooks manage it.
 *
 * @param {{state:string, record:object|null, baseline:string|null}} pair
 * @param {string} current - the chapter's prose, LF line endings
 * @param {'ai'|'author'|'unknown'} actor
 * @param {{extraGaps?:string[], budget?:number}} [opts]
 * @returns {{record:object, baseline:string, cells:number, unrecorded:number}}
 */
export function reconcile(pair, current, actor, opts = {}) {
  const prose = toLf(current);
  const now = paragraphsOf(prose);
  const gaps = [...(opts.extraGaps || [])];
  const before = pair.state === 'present' && pair.record ? pair.record : emptyRecord();
  let classes;
  let cells = 0;
  let unrecorded = 0;

  if (pair.state !== 'present' || !pair.record) {
    // No usable record: every paragraph that exists now is unknown.
    if (pair.state === 'unreadable') gaps.unshift('record-unreadable');
    classes = now.map(() => 'unknown');
    unrecorded = now.length;
  } else {
    const recorded = pair.record.paragraphs;
    const base = typeof pair.baseline === 'string' ? paragraphsOf(pair.baseline) : null;
    const consistent = base !== null && base.length === recorded.length &&
      base.every((p, i) => p.hash === recorded[i].hash);
    if (!consistent) {
      // Pair by hash only against the recorded hashes; everything else becomes unknown.
      gaps.unshift('baseline-mismatch');
      const old = recorded.map((p) => ({ tokens: [], hash: p.hash, words: p.words, class: p.class }));
      const m = matchParagraphs(old, now.map((p) => ({ ...p, tokens: [] })), 'unknown', { budget: 0 });
      classes = m.classes.map((c, i) => (m.exact[i] ? c : 'unknown'));
      unrecorded = m.exact.filter((e) => !e).length;
    } else {
      const old = base.map((p, i) => ({ ...p, class: recorded[i].class }));
      const m = matchParagraphs(old, now, actor, { budget: opts.budget });
      classes = m.classes;
      cells = m.cells;
      unrecorded = m.exact.filter((e) => !e).length;
      if (m.budgetExceeded) gaps.push('match-budget-exceeded');
    }
  }

  const paragraphs = now.map((p, i) => ({ hash: p.hash, words: p.words, class: classes[i] }));
  const changed = gaps.length > 0 || !sameParagraphs(paragraphs, before.paragraphs);
  const seq = changed ? before.seq + 1 : before.seq;
  const allGaps = [...before.gaps, ...gaps.map((reason) => ({ seq, reason }))];
  const record = {
    version: RECORD_VERSION,
    seq,
    pending: before.pending || null,
    gap_count: before.gap_count + gaps.length,
    gaps: allGaps.slice(Math.max(0, allGaps.length - GAP_LIMIT)),
    paragraphs
  };
  return { record, baseline: prose, cells, unrecorded };
}

/** Words per class, the total, and word-weighted fractions rounded to 4 decimals. */
export function byClassOf(paragraphs) {
  const by_class = Object.fromEntries(CLASSES.map((c) => [c, 0]));
  let words = 0;
  for (const p of paragraphs) {
    by_class[p.class] += p.words;
    words += p.words;
  }
  return { words, by_class, fractions: fractionsOf(by_class, words) };
}

function fractionsOf(by_class, words) {
  return Object.fromEntries(CLASSES.map((c) => [c, words === 0 ? 0 : Math.round((by_class[c] / words) * 10000) / 10000]));
}

// ---------------------------------------------------------------------------
// Files: the record pair, the lock, and the chapter's prose
// ---------------------------------------------------------------------------

const fold = (s, platform = process.platform) => (platform === 'win32' ? s.toLowerCase() : s);

export function provenanceDirOf(root) {
  return join(stateDirOf(root), 'provenance');
}

const recordPath = (root, slug) => join(provenanceDirOf(root), slug + '.json');
const baselinePath = (root, slug) => join(provenanceDirOf(root), slug + '.last.md');
const chapterPath = (root, slug) => join(chaptersDirOf(root), slug + '.md');

/** The slug of a top-level chapter file (`<chapters>/<slug>.md`), or null for anything else. */
export function chapterSlugOf(root, absPath, platform = process.platform) {
  if (typeof absPath !== 'string' || absPath === '') return null;
  if (fold(dirname(absPath), platform) !== fold(chaptersDirOf(root, platform), platform)) return null;
  const base = basename(absPath);
  if (!base.endsWith('.md') || base === '.md') return null;
  return base.slice(0, -3);
}

/** The chapter's prose: the text above the prose boundary, LF line endings. Empty if no file. */
export function chapterProse(root, slug) {
  const p = chapterPath(root, slug);
  if (!existsSync(p)) return { raw: null, prose: '' };
  const raw = readFileSync(p, 'utf8');
  return { raw, prose: toLf(proseOf(raw, proseBoundaryAt(root))) };
}

/** Reads a record and its baseline. state: absent, present or unreadable. */
export function readRecordPair(root, slug) {
  const rp = recordPath(root, slug);
  if (!existsSync(rp)) return { state: 'absent', record: null, baseline: null };
  let parsed;
  try {
    parsed = parseRecord(readFileSync(rp, 'utf8'));
  } catch {
    parsed = { ok: false };
  }
  if (!parsed.ok) return { state: 'unreadable', record: null, baseline: null };
  let baseline = null;
  try {
    baseline = readFileSync(baselinePath(root, slug), 'utf8');
  } catch {
    baseline = null;
  }
  return { state: 'present', record: parsed.record, baseline };
}

function writeAtomic(path, text) {
  // A per-process temporary name: two hook processes never share one (concurrent subagents).
  const tmp = path + '.' + process.pid + '.tmp';
  writeFileSync(tmp, text, 'utf8');
  renameSync(tmp, path);
}

/** Writes the baseline first and the record second, each through a rename. */
export function writeRecordPair(root, slug, record, baseline) {
  mkdirSync(provenanceDirOf(root), { recursive: true });
  writeAtomic(baselinePath(root, slug), baseline);
  writeAtomic(recordPath(root, slug), serializeRecord(record));
}

function removeRecordPair(root, slug) {
  for (const p of [recordPath(root, slug), baselinePath(root, slug)]) {
    try { unlinkSync(p); } catch { /* already gone */ }
  }
}

const sleepBuffer = new Int32Array(new SharedArrayBuffer(4));

/**
 * Runs fn while holding `<slug>.lock`, a directory, so two hook processes (two subagents
 * writing at once) never interleave a read-modify-write of one record. A lock older than ten
 * seconds is a crashed holder's and is broken. Throws if the lock stays busy for two seconds.
 */
function withLock(root, slug, fn) {
  const dir = provenanceDirOf(root);
  mkdirSync(dir, { recursive: true });
  const lock = join(dir, slug + '.lock');
  const deadline = Date.now() + 2000;
  for (;;) {
    try {
      mkdirSync(lock);
      break;
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
      try {
        if (Date.now() - statSync(lock).mtimeMs > 10000) { rmdirSync(lock); continue; }
      } catch { /* the holder released it meanwhile */ }
      if (Date.now() > deadline) throw new Error('provenance lock busy for ' + slug);
      Atomics.wait(sleepBuffer, 0, 0, 20);
    }
  }
  try {
    return fn();
  } finally {
    try { rmdirSync(lock); } catch { /* best effort */ }
  }
}

/** Slugs of every `<slug>.json` in the provenance folder, in code-unit order. */
export function recordedSlugs(root) {
  const dir = provenanceDirOf(root);
  let names;
  try {
    if (!statSync(dir).isDirectory()) return [];
    names = readdirSync(dir);
  } catch {
    return [];
  }
  return names.filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort();
}

// ---------------------------------------------------------------------------
// The hooks' entry points
// ---------------------------------------------------------------------------

/**
 * PreToolUse, for one call that may write one chapter. With a pending marker, the call joins it
 * and nothing is reconciled. Otherwise the author's changes since the last update are recorded,
 * and the call becomes the pending marker.
 *
 * @param {string} root
 * @param {string} slug
 * @param {{id:string, agent:string, kind:'write'|'shell'}} call
 */
export function beforeChapterWrite(root, slug, call) {
  withLock(root, slug, () => {
    const pair = readRecordPair(root, slug);
    if (pair.state === 'present' && pair.record.pending) {
      if (!pair.record.pending.calls.some((c) => c.id === call.id)) pair.record.pending.calls.push(call);
      writeAtomic(recordPath(root, slug), serializeRecord(pair.record));
      return;
    }
    const r = reconcile(pair, chapterProse(root, slug).prose, 'author');
    r.record.pending = { calls: [call] };
    writeRecordPair(root, slug, r.record, r.baseline);
  });
}

/** Whether a shell command's text names the chapters folder followed by a path separator. */
export function commandNamesChapters(root, command, platform = process.platform) {
  if (typeof command !== 'string') return false;
  const name = fold(chaptersDirNameOf(root, platform), platform);
  const text = fold(command, platform);
  return text.includes(name + '/') || text.includes(name + '\\');
}

/**
 * PreToolUse, for a Bash or PowerShell call. A command that names the chapters folder is a
 * possible write to every chapter that already has a record (ADR-0034 Decision 2).
 */
export function beforeShellCommand(root, command, call) {
  const errors = [];
  if (!commandNamesChapters(root, command)) return errors;
  for (const slug of recordedSlugs(root)) {
    if (!existsSync(chapterPath(root, slug))) continue;
    try {
      beforeChapterWrite(root, slug, { ...call, kind: 'shell' });
    } catch (err) {
      errors.push({ slug, err });
      recordUpdateFailed(root, slug);
    }
  }
  return errors;
}

/**
 * Whether a Write or Edit call could have changed the file. A call that failed input
 * validation never fires PreToolUse but still appears in PostToolBatch (2026-12-12 probe), so
 * PostToolBatch must not read its absence as a missed handshake. Ambiguous cases count as
 * landed, which records a gap rather than hiding a change.
 *
 * Exported because the PostToolBatch hook applies the same rule to the AI-use log: a chapter
 * whose every call in the batch provably did not land gets no AI-use record, so one meaning of
 * "landed" serves both.
 *
 * @param {{toolName:string, toolInput:object}} call
 * @param {string|null} raw - the file's text now, or null when it cannot be read
 * @returns {boolean}
 */
export function callMayHaveLanded(call, raw) {
  if (raw === null) return false;
  const input = call.toolInput && typeof call.toolInput === 'object' ? call.toolInput : {};
  const text = toLf(raw);
  if (call.toolName === 'Write') {
    return typeof input.content === 'string' ? toLf(input.content) === text : true;
  }
  if (call.toolName === 'Edit') {
    const added = typeof input.new_string === 'string' ? toLf(input.new_string) : '';
    return added === '' ? true : text.includes(added);
  }
  return true;
}

/**
 * PostToolBatch: closes the handshake for every chapter this batch may have written.
 *
 * @param {string} root
 * @param {{id:string, toolName:string, toolInput:object, absPath:string|null}[]} calls
 * @param {string} agent - the batch's agent_id, or '' for the main loop
 * @returns {{slug:string, err:Error}[]} the chapters whose update failed; each also gains an
 *          update-failed gap when its record is still writable
 */
export function afterToolBatch(root, calls, agent = '') {
  const ids = new Set(calls.map((c) => c.id).filter((id) => typeof id === 'string' && id !== ''));
  const direct = new Map();
  let hasShell = false;
  for (const c of calls) {
    if (c.toolName === 'Bash' || c.toolName === 'PowerShell') hasShell = true;
    if (c.toolName === 'Write' || c.toolName === 'Edit') {
      const slug = chapterSlugOf(root, c.absPath);
      if (slug !== null) {
        if (!direct.has(slug)) direct.set(slug, []);
        direct.get(slug).push(c);
      }
    }
  }
  const slugs = new Set(direct.keys());
  if (hasShell) {
    for (const slug of recordedSlugs(root)) {
      const pair = readRecordPair(root, slug);
      if (pair.state === 'present' && pair.record.pending &&
          pair.record.pending.calls.some((c) => ids.has(c.id))) slugs.add(slug);
    }
  }
  const errors = [];
  for (const slug of [...slugs].sort()) {
    try {
      closeChapter(root, slug, ids, direct.get(slug) || [], agent);
    } catch (err) {
      errors.push({ slug, err });
      recordUpdateFailed(root, slug);
    }
  }
  return errors;
}

function closeChapter(root, slug, ids, directCalls, agent) {
  if (!existsSync(recordPath(root, slug))) {
    // No record and no pending marker: only a call that may have landed starts one.
    const { raw } = chapterProse(root, slug);
    if (directCalls.length === 0 || raw === null) return;
    if (directCalls.every((c) => !callMayHaveLanded(c, raw))) return;
  }
  withLock(root, slug, () => {
    const pair = readRecordPair(root, slug);
    const { raw, prose } = chapterProse(root, slug);
    const pending = pair.state === 'present' ? pair.record.pending : null;

    if (!pending || pending.calls.length === 0) {
      if (directCalls.length === 0) return;
      if (directCalls.every((c) => !callMayHaveLanded(c, raw))) return;
      // Nothing changed since the last update: there is nothing to attribute to anyone.
      if (pair.state === 'present' && typeof pair.baseline === 'string' && pair.baseline === prose) return;
      const r = reconcile(pair, prose, 'unknown', { extraGaps: ['pre-write-missed'] });
      r.record.pending = null;
      writeRecordPair(root, slug, r.record, r.baseline);
      return;
    }

    const mine = pending.calls.filter((c) => ids.has(c.id));
    if (mine.length === 0) return;
    const stale = pending.calls.filter((c) => !ids.has(c.id) && c.agent === agent);
    const others = pending.calls.filter((c) => !ids.has(c.id) && c.agent !== agent);
    const actor = stale.length > 0 ? 'unknown' : (mine.some((c) => c.kind === 'write') ? 'ai' : 'unknown');
    const r = reconcile(pair, prose, actor, { extraGaps: stale.length > 0 ? ['post-write-missed'] : [] });
    r.record.pending = others.length > 0 ? { calls: others } : null;
    // A record opened for a write that never created the file holds nothing: leave no trace.
    if (raw === null && r.record.seq === 0 && r.record.gap_count === 0 && r.record.paragraphs.length === 0 &&
        !r.record.pending) {
      removeRecordPair(root, slug);
      return;
    }
    writeRecordPair(root, slug, r.record, r.baseline);
  });
}

/**
 * Seeds a record for every chapter that has none (ADR-0034, provenance record amendments,
 * Decision 3), every paragraph `unknown`. Called by the SessionStart hook. It writes only a
 * record that does not exist yet, checked again under the chapter's lock, so it never changes
 * an existing or unreadable record; a baseline left without its record is replaced, because
 * the pair it belonged to is incomplete. Each chapter is seeded on its own: one failure is
 * returned and the rest still run.
 * @returns {{seeded:string[], errors:{slug:string, err:Error}[]}}
 */
export function seedMissingRecords(root) {
  const seeded = [];
  const errors = [];
  for (const f of listChapterFiles(root)) {
    const slug = f.slice(0, -3);
    if (existsSync(recordPath(root, slug))) continue;
    try {
      withLock(root, slug, () => {
        if (existsSync(recordPath(root, slug))) return;
        const r = reconcile({ state: 'absent', record: null, baseline: null }, chapterProse(root, slug).prose, 'unknown');
        writeRecordPair(root, slug, r.record, r.baseline);
        seeded.push(slug);
      });
    } catch (err) {
      errors.push({ slug, err });
    }
  }
  return { seeded, errors };
}

/**
 * Appends an `update-failed` gap after a hook's provenance step threw. Best effort: a second
 * failure is swallowed, because the hook must still exit 0.
 */
export function recordUpdateFailed(root, slug) {
  try {
    withLock(root, slug, () => {
      const pair = readRecordPair(root, slug);
      if (pair.state !== 'present') return;
      const r = pair.record;
      r.seq += 1;
      r.gap_count += 1;
      r.gaps = [...r.gaps, { seq: r.seq, reason: 'update-failed' }].slice(-GAP_LIMIT);
      writeAtomic(recordPath(root, slug), serializeRecord(r));
    });
  } catch {
    /* fail open */
  }
}

// ---------------------------------------------------------------------------
// The reader: `ns-doctor --provenance` and doctor check 13
// ---------------------------------------------------------------------------

function listChapterFiles(root) {
  try {
    return readdirSync(chaptersDirOf(root)).filter((f) => f.endsWith('.md')).sort();
  } catch {
    return [];
  }
}

/**
 * The doctor's read-only summary. For each top-level chapter it applies the author-side
 * comparison in memory (actor `author`, or `unknown` while a write is pending) and writes
 * nothing. Byte-identical across runs for a fixed tree.
 */
export function summarizeProvenance(root) {
  const stateName = stateDirNameOf(root);
  const chaptersName = chaptersDirNameOf(root);
  let present = false;
  try { present = statSync(provenanceDirOf(root)).isDirectory(); } catch { present = false; }
  const chapterFiles = listChapterFiles(root);
  const onDisk = new Set(chapterFiles.map((f) => f.slice(0, -3)));
  const book = Object.fromEntries(CLASSES.map((c) => [c, 0]));
  let bookWords = 0;
  let withoutRecord = 0;
  let withGaps = 0;
  const chapters = [];

  for (const f of chapterFiles) {
    const slug = f.slice(0, -3);
    const { prose } = chapterProse(root, slug);
    const pair = present ? readRecordPair(root, slug) : { state: 'absent', record: null, baseline: null };
    const pending = pair.state === 'present' && pair.record.pending !== null;
    const r = reconcile(pair, prose, pending ? 'unknown' : 'author');
    const tally = byClassOf(r.record.paragraphs);
    for (const c of CLASSES) book[c] += tally.by_class[c];
    bookWords += tally.words;
    if (pair.state !== 'present') withoutRecord++;
    if (r.record.gap_count > 0) withGaps++;
    chapters.push({
      path: chaptersName + '/' + f,
      record: pair.state,
      paragraphs: r.record.paragraphs.length,
      words: tally.words,
      by_class: tally.by_class,
      fractions: tally.fractions,
      unrecorded_changes: pair.state === 'present' ? r.unrecorded : 0,
      pending,
      gap_count: r.record.gap_count,
      gaps: r.record.gaps
    });
  }

  const orphans = recordedSlugs(root).filter((s) => !onDisk.has(s))
    .map((s) => stateName + '/provenance/' + s + '.json');

  return {
    check: 'provenance',
    proxy_notice: PROXY_NOTICE,
    folder: { path: stateName + '/provenance', present },
    book: {
      words: bookWords,
      by_class: book,
      fractions: fractionsOf(book, bookWords),
      chapters_without_record: withoutRecord,
      chapters_with_gaps: withGaps
    },
    chapters,
    orphans
  };
}

/** Doctor check 13: one finding per record that does not parse or is not version 1. */
export function unreadableRecordFindings(root) {
  const stateName = stateDirNameOf(root);
  const findings = [];
  for (const slug of recordedSlugs(root)) {
    if (readRecordPair(root, slug).state === 'unreadable') {
      const path = stateName + '/provenance/' + slug + '.json';
      findings.push({
        type: 'provenance.unreadable',
        path,
        message: path + ' is not a readable version ' + RECORD_VERSION + ' provenance record; the next ' +
          'chapter write restarts it with every paragraph unknown and a record-unreadable gap'
      });
    }
  }
  return findings;
}
