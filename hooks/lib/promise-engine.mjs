// what-it-is:   the promise engine: computes which promises a book has paid (ADR-0033, promise ledger)
// what-it-does: takes the parsed promise ledger, the anchors scanned from the chapters, and each
//               chapter's written flag; derives each entry's state (paid, pending, unpaid,
//               unanchored, withdrawn, invalid) from anchor positions in book order and nothing
//               else; raises the seven finding types with a file and a 1-based line; and returns
//               counts and the payoff-coverage number. evaluatePromiseBook is the whole path from
//               ledger text and chapter text to a result, so a CLI and the gate share it
// why:          "paid" is a function of where anchors sit, never of a stored status (ADR-0022,
//               source correction lifecycle, found that a stored status drifts from the text), and
//               bin/ns-claims --promises and the promise_coverage gate check must never compute it
//               differently. The module is pure: it reads no files, and it never throws, which is
//               what keeps the Stop hook fail-open through this check
// used-by:      bin/ns-claims (--promises) and hooks/lib/gate-engine.mjs (promise_coverage)

import { countWords } from './stylometry-engine.mjs';
import { UNMARKED_WORD_FLOOR } from './claims-engine.mjs';
import { parsePromiseLedger } from './ledger.mjs';
import { scanAnchors, PROMISE_ID_PREFIX } from './anchors.mjs';

/** Where the ledger lives, bible-relative. */
export const LEDGER_FILE = 'structure/promise-ledger.md';

const TYPE_PREFIX = 'promise_coverage.';
const REQUIRED_FIELDS = ['promise', 'due', 'status', 'added-by', 'date'];
const STATUSES = new Set(['open', 'withdrawn']);

// Plain code-unit comparison. Never localeCompare: its ordering depends on the ICU data bundled
// with a Node build, which is exactly the platform difference the Windows CI leg exists to catch.
function cmp(a, b) {
  return a < b ? -1 : (a > b ? 1 : 0);
}

/**
 * Whether a chapter counts as written: its prose has at least UNMARKED_WORD_FLOOR (200) words
 * by the plugin's one word counter, which ignores headings, claim markers and anchors. A
 * scaffolded stub is therefore not written. This is the only place the rule is stated; the CLI
 * and the gate both reach it through evaluatePromiseBook.
 *
 * @param {string} text - the chapter's prose, already cut at the prose boundary
 * @returns {boolean}
 */
export function isChapterWritten(text) {
  if (typeof text !== 'string') return false;
  return countWords(text) >= UNMARKED_WORD_FLOOR;
}

function slugOf(file) {
  const base = String(file).split('/').pop();
  return base.endsWith('.md') ? base.slice(0, -3) : base;
}

function isObject(v) {
  return v !== null && typeof v === 'object';
}

/** Compares two positions: chapter index, then line, then column. */
function comparePos(a, b) {
  return (a.index - b.index) || (a.line - b.line) || (a.column - b.column);
}

function loc(a) {
  return { file: a.file, line: a.line, column: a.column };
}

/**
 * Evaluates the promise ledger against the anchors in the chapters.
 *
 * Book order is the code-point order of the chapter file names, which the engine applies itself;
 * a position is (chapter index, line, column). Anchors in a file that is not among the chapters
 * are ignored. A run scoped to one chapter follows ADR-0025: every chapter is still read, the
 * findings are cut to those located in the chapter, those due in it, and every ledger-file
 * finding, and the counts stay whole-book.
 *
 * @param {object} input
 * @param {object[]} input.entries   - parsePromiseLedger output
 * @param {object[]} input.anchors   - scanAnchors output, for every chapter
 * @param {{file: string, written: boolean}[]} input.chapters - every chapter, written flag set by the caller
 * @param {string} [input.ledgerFile] - the path ledger findings are located in
 * @param {string|null} [input.scope] - a chapter slug to scope the findings to
 * @returns {{ findings: object[], promises: object[], counts: object }}
 */
export function evaluatePromises(input) {
  const opts = isObject(input) ? input : {};
  const ledgerFile = typeof opts.ledgerFile === 'string' ? opts.ledgerFile : LEDGER_FILE;
  const scope = typeof opts.scope === 'string' && opts.scope !== '' ? opts.scope : null;
  const entries = Array.isArray(opts.entries) ? opts.entries.filter(e => isObject(e) && typeof e.id === 'string') : [];

  // Book order: the engine sorts, so the result never depends on the caller's order.
  const chapterList = (Array.isArray(opts.chapters) ? opts.chapters : [])
    .filter(c => isObject(c) && typeof c.file === 'string')
    .map(c => ({ file: c.file, slug: slugOf(c.file), written: c.written === true }))
    .sort((a, b) => cmp(a.file, b.file));
  const indexOfFile = new Map();
  chapterList.forEach((c, i) => { if (!indexOfFile.has(c.file)) indexOfFile.set(c.file, i); });

  const anchors = (Array.isArray(opts.anchors) ? opts.anchors : [])
    .filter(a => isObject(a) && typeof a.file === 'string' && typeof a.target === 'string' &&
      Number.isFinite(a.line) && Number.isFinite(a.column) && indexOfFile.has(a.file))
    .map(a => ({ kind: a.kind, target: a.target, file: a.file, line: a.line, column: a.column, index: indexOfFile.get(a.file) }))
    .sort(comparePos);

  const raised = []; // { finding, dueSlug }
  const raise = (type, where, id, detail, dueSlug = null) => {
    raised.push({
      finding: { file: where.file, line: where.line, column: where.column || 1, type: TYPE_PREFIX + type, id, detail },
      dueSlug
    });
  };

  // ---- the ledger entries: first wins, then valid, withdrawn or invalid ----
  const infoById = new Map();
  const infos = [];
  for (const e of entries) {
    const heading = { file: ledgerFile, line: Number.isFinite(e.line) ? e.line : 1, column: 1 };
    const first = infoById.get(e.id);
    if (first) {
      raise('duplicate', heading, e.id,
        'the ledger heading reuses ' + e.id + '; the entry at line ' + first.line + ' is the one evaluated');
      continue;
    }
    const str = (k) => (typeof e[k] === 'string' ? e[k].trim() : '');
    const missing = REQUIRED_FIELDS.filter(k => str(k) === '');
    const problems = [];
    if (missing.length > 0) problems.push('missing or empty field(s): ' + missing.join(', '));
    if (str('status') !== '' && !STATUSES.has(str('status'))) {
      problems.push('status "' + str('status') + '" is not open or withdrawn');
    }
    const info = {
      id: e.id,
      handle: typeof e.handle === 'string' ? e.handle : '',
      due: str('due') === '' ? null : str('due'),
      status: str('status') === '' ? null : str('status'),
      line: heading.line,
      state: problems.length > 0 ? 'invalid' : (str('status') === 'withdrawn' ? 'withdrawn' : 'open'),
      promiseAt: null,
      paidAt: []
    };
    infoById.set(e.id, info);
    infos.push(info);
    if (problems.length > 0) {
      raise('invalid-entry', heading, e.id, 'ledger entry ' + e.id + ' is invalid and is not evaluated: ' + problems.join('; '));
    }
  }

  const whyNot = (info) => (!info ? 'is not in the ledger' : (info.state === 'withdrawn' ? 'names a withdrawn entry' : 'names an invalid ledger entry'));

  // ---- promise anchors first, so the position of each promise is known ----
  for (const a of anchors) {
    if (a.kind !== 'promise') continue;
    const info = infoById.get(a.target);
    if (!info || info.state !== 'open') {
      raise('orphan-promise', a, a.target, '[promise: ' + a.target + '] ' + (info ? whyNot(info) : 'names an ID that is not in the ledger'));
    } else if (info.promiseAt) {
      raise('duplicate', a, a.target,
        'a second [promise: ' + a.target + '] anchor; the first, at ' + info.promiseAt.file + ':' + info.promiseAt.line + ', is the promise');
    } else {
      info.promiseAt = a;
    }
  }

  // ---- payoff anchors: a payoff pays only its own ID, and only from a later position ----
  for (const a of anchors) {
    if (a.kind !== 'pays') continue;
    const info = infoById.get(a.target);
    if (!info || info.state !== 'open') {
      raise('orphan-payoff', a, a.target, '[pays: ' + a.target + '] ' + (info ? whyNot(info) : 'names an ID that is not in the ledger'));
    } else if (!info.promiseAt) {
      raise('orphan-payoff', a, a.target, '[pays: ' + a.target + '] names a promise that is never anchored in a chapter');
    } else if (comparePos(a, info.promiseAt) < 0) {
      raise('out-of-order', a, a.target,
        '[pays: ' + a.target + '] comes before the [promise: ' + a.target + '] anchor at ' + info.promiseAt.file + ':' + info.promiseAt.line + ', so it does not pay it');
    } else {
      info.paidAt.push(a);
    }
  }

  // ---- states of the open entries ----
  const counts = { entries: infos.length, open: 0, paid: 0, unpaid: 0, unanchored: 0, pending: 0, withdrawn: 0, invalid: 0, coveragePaid: 0, coverageOf: 0, coveragePct: 100 };
  for (const info of infos) {
    if (info.state === 'withdrawn') { counts.withdrawn++; continue; }
    if (info.state === 'invalid') { counts.invalid++; continue; }
    counts.open++;
    const dueChapter = info.due === null ? null : chapterList.find(c => c.slug === info.due) || null;
    const dueWritten = dueChapter !== null && dueChapter.written;
    const label = info.id + (info.handle ? ' (' + info.handle + ')' : '');
    if (info.promiseAt && info.paidAt.length > 0) {
      info.state = 'paid';
    } else if (info.promiseAt) {
      if (dueWritten) {
        info.state = 'unpaid';
        raise('unpaid', info.promiseAt, info.id,
          label + ' is promised here, its due chapter ' + info.due + ' is written, and no later [pays: ' + info.id + '] anchor exists', info.due);
      } else {
        info.state = 'pending';
      }
    } else if (dueWritten) {
      info.state = 'unanchored';
      raise('unanchored', { file: ledgerFile, line: info.line, column: 1 }, info.id,
        label + ' is due in ' + info.due + ', which is written, but no [promise: ' + info.id + '] anchor exists in any chapter', info.due);
    } else {
      info.state = 'pending';
    }
    counts[info.state]++;
    // The number is taken over open entries whose due chapter is written, so an entry paid early
    // with its due chapter still unwritten is paid, but is not part of the number.
    if (dueWritten && info.state === 'paid') counts.coveragePaid++;
    info.dueFile = dueChapter ? dueChapter.file : null;
  }
  counts.coverageOf = counts.coveragePaid + counts.unpaid + counts.unanchored;
  counts.coveragePct = counts.coverageOf === 0 ? 100 : Math.round((counts.coveragePaid / counts.coverageOf) * 1000) / 10;

  // ---- scope (ADR-0025): every chapter was read; the findings are cut here ----
  let kept = raised;
  if (scope !== null) {
    kept = raised.filter(({ finding, dueSlug }) =>
      finding.file === ledgerFile || slugOf(finding.file) === scope || dueSlug === scope);
  }

  // ---- sort: file, line, column, type, ID, by code unit ----
  const findings = kept.map(r => r.finding).sort((a, b) =>
    cmp(a.file, b.file) || (a.line - b.line) || (a.column - b.column) || cmp(a.type, b.type) || cmp(a.id, b.id));

  const promises = infos
    .map(i => ({
      id: i.id,
      handle: i.handle,
      due: i.due,
      status: i.status,
      state: i.state,
      line: i.line,
      promiseAt: i.promiseAt ? loc(i.promiseAt) : null,
      paidAt: i.paidAt.map(loc),
      dueFile: i.dueFile === undefined ? null : i.dueFile
    }))
    .sort((a, b) => cmp(a.id, b.id));

  return { findings, promises, counts };
}

/**
 * The whole path from text to result: parses the ledger, scans every chapter for anchors, sets
 * each chapter's written flag, and evaluates. A CLI or a check reads the files and calls this,
 * so every caller computes the same thing. Never throws.
 *
 * @param {object} input
 * @param {string} input.ledgerText - content of structure/promise-ledger.md
 * @param {{file: string, text: string}[]} input.chapters - every chapter's prose, cut at the prose boundary
 * @param {string} [input.ledgerFile]
 * @param {string|null} [input.scope]
 * @returns {{ findings: object[], promises: object[], counts: object }}
 */
export function evaluatePromiseBook(input) {
  const opts = isObject(input) ? input : {};
  const entries = parsePromiseLedger(opts.ledgerText);
  const chapterTexts = (Array.isArray(opts.chapters) ? opts.chapters : [])
    .filter(c => isObject(c) && typeof c.file === 'string');
  const anchors = [];
  for (const c of chapterTexts) {
    for (const a of scanAnchors(c.text, c.file)) anchors.push(a);
  }
  return evaluatePromises({
    entries,
    anchors,
    chapters: chapterTexts.map(c => ({ file: c.file, written: isChapterWritten(c.text) })),
    ledgerFile: opts.ledgerFile,
    scope: opts.scope
  });
}

const NOUNS = {
  unpaid: 'unpaid promise(s)',
  unanchored: 'unanchored promise(s)',
  'out-of-order': 'out-of-order payoff(s)',
  'orphan-promise': 'orphan promise anchor(s)',
  'orphan-payoff': 'orphan payoff anchor(s)',
  duplicate: 'duplicate(s)',
  'invalid-entry': 'invalid ledger entry(ies)'
};

/**
 * The detail, evidence pointers and next action both callers print, so the CLI and the gate say
 * the same thing. The detail names the count and the first type, then the number and the pending
 * count, for example "1 unpaid promise(s); promise_coverage.unpaid; payoff coverage 0/1; 1 pending".
 *
 * @param {{findings: object[], counts: object}} result - evaluatePromises output
 * @returns {{ hasFindings: boolean, detail: string, evidence: string[], next: string|null }}
 */
export function summarizePromises(result) {
  const findings = isObject(result) && Array.isArray(result.findings) ? result.findings : [];
  const counts = isObject(result) && isObject(result.counts) ? result.counts : {};
  const tail = 'payoff coverage ' + (counts.coveragePaid || 0) + '/' + (counts.coverageOf || 0) + '; ' + (counts.pending || 0) + ' pending';
  if (findings.length === 0) {
    return { hasFindings: false, detail: 'no promise findings; ' + tail, evidence: [], next: null };
  }
  const first = findings[0].type;
  const sameType = findings.every(f => f.type === first);
  const noun = sameType ? (NOUNS[first.slice(TYPE_PREFIX.length)] || 'promise finding(s)') : 'promise finding(s)';
  const evidence = [];
  for (const f of findings) {
    const pointer = f.file + '#L' + f.line;
    if (!evidence.includes(pointer)) evidence.push(pointer);
  }
  return {
    hasFindings: true,
    detail: findings.length + ' ' + noun + '; ' + first + '; ' + tail,
    evidence,
    next: 'Add a [pays: ' + PROMISE_ID_PREFIX + '-nnnn] anchor where each unpaid promise is delivered, or fix the listed anchors and ledger entries, then run ns-claims --promises again.'
  };
}
