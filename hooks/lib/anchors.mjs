// what-it-is:   the anchor family: every `[kind: target]` form a chapter's prose can carry
// what-it-does: holds one table, ANCHOR_KINDS, that defines each form; scanAnchors finds the
//               evaluated forms in any text and reports kind, target, file, line and column;
//               stripAnchors removes the same forms so that prose measurement ignores them
// why:          ADR-0033 (promise ledger) decision 3: the scanner and the stylometry strip must
//               read one table, so a later kind (OPP-D15, restructure impact analysis) adds a
//               row instead of a second grammar. `promise` and `pays` are evaluated now; `see`
//               and `defines` are reserved, and a reserved row is skipped by both the scanner
//               and the strip, so a reservation changes no current behavior. The claim family
//               ([claim:], [quote:], [UNVERIFIED], [SOURCE-UNVERIFIABLE]) keeps its own regexes
//               in docs/formats/claim-markers.md and is not moved here.
// used-by:      hooks/lib/promise-engine.mjs, hooks/lib/ledger.mjs (the ID grammar),
//               hooks/lib/stylometry-engine.mjs (preprocess), and hooks/lib/provenance.mjs
//               (paragraph tokens, through evaluatedAnchorRegex)

// The promise ID prefix lives here and nowhere else. Every grammar below, and the ledger's
// heading pattern in hooks/lib/ledger.mjs, is built from it.
export const PROMISE_ID_PREFIX = 'PROM';

/** The source of the regular expression for one promise ID, such as PROM-0001. */
export const PROMISE_ID_PATTERN = PROMISE_ID_PREFIX + '-\\d{4}';

/**
 * The anchor family, one row per kind.
 *   kind:   the word before the colon
 *   target: the source of the regular expression the target must match in full
 *   status: 'evaluated' (scanned and stripped now) or 'reserved' (skipped until a later record
 *           turns it on)
 *   note:   what the kind means
 */
export const ANCHOR_KINDS = [
  { kind: 'promise', target: PROMISE_ID_PATTERN, status: 'evaluated', note: 'the point where the promise is made' },
  { kind: 'pays', target: PROMISE_ID_PATTERN, status: 'evaluated', note: 'a passage that pays the promise' },
  { kind: 'see', target: '[A-Za-z0-9._-]+', status: 'reserved', note: 'reserved for OPP-D15: a cross-reference to another chapter' },
  { kind: 'defines', target: '[a-z0-9-]+', status: 'reserved', note: 'reserved for OPP-D15: the passage that defines a term' },
];

// One regular expression per evaluated kind, built from the table. The form is exact:
// `[kind: target]`, with a single space after the colon.
function evaluatedPatterns() {
  return ANCHOR_KINDS
    .filter(row => row.status === 'evaluated')
    .map(row => ({ kind: row.kind, re: new RegExp('\\[' + row.kind + ': (' + row.target + ')\\]', 'g') }));
}

/**
 * Finds every evaluated anchor in a text.
 *
 * The scanner is file-agnostic: it takes any text and a file path, so a later check can scan
 * bible files as well as chapters. It reads `\r\n` as `\n`, and it never throws; anything that
 * is not a string has no anchors.
 *
 * @param {string} text - the text to scan (a chapter's prose, already cut at the prose boundary)
 * @param {string} file - the path to record on each anchor, bible-relative with forward slashes
 * @returns {{ kind: string, target: string, file: string, line: number, column: number }[]}
 *   in document order: line, then column (both 1-based)
 */
export function scanAnchors(text, file) {
  if (typeof text !== 'string') return [];
  const patterns = evaluatedPatterns();
  const found = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].endsWith('\r') ? lines[i].slice(0, -1) : lines[i];
    const onLine = [];
    for (const { kind, re } of patterns) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(line)) !== null) {
        onLine.push({ kind, target: m[1], file, line: i + 1, column: m.index + 1 });
      }
    }
    onLine.sort((a, b) => a.column - b.column);
    for (const a of onLine) found.push(a);
  }
  return found;
}

/**
 * One global regular expression matching any evaluated anchor, built from the table. For a caller
 * that replaces anchors with a separator instead of deleting them, such as the provenance record,
 * which must not fuse the words on either side. Reserved kinds do not match.
 *
 * @returns {RegExp}
 */
export function evaluatedAnchorRegex() {
  const alts = ANCHOR_KINDS
    .filter(row => row.status === 'evaluated')
    .map(row => '\\[' + row.kind + ': (?:' + row.target + ')\\]');
  return new RegExp(alts.join('|'), 'g');
}

/**
 * Removes every evaluated anchor from a text, as the stylometry preprocessor removes claim
 * markers, so that adding an anchor never moves a word count or a voice measurement. Reserved
 * kinds are not removed. A non-string is returned unchanged.
 *
 * @param {string} text
 * @returns {string}
 */
export function stripAnchors(text) {
  if (typeof text !== 'string') return text;
  let t = text;
  for (const { re } of evaluatedPatterns()) {
    t = t.replace(re, '');
  }
  return t;
}

/**
 * Whether a change from one text to another only adds or removes evaluated anchors. The
 * `PostToolBatch` hook uses it to log such an `Edit` as `mechanical` in the AI-use log rather than
 * `assisted`, because an anchor changes no word of the chapter. Both sides are compared with their
 * anchors removed, line endings converted to LF, and every run of whitespace read as one space, so
 * the space placed before an inserted anchor does not count as a change. A change must actually
 * add, remove or reorder an anchor: a whitespace-only change is not anchor-only, even in a passage
 * that already holds one. Reserved kinds and
 * malformed anchors are ordinary text. A non-string is never anchor-only.
 *
 * @param {string} before
 * @param {string} after
 * @returns {boolean}
 */
export function isAnchorOnlyChange(before, after) {
  if (typeof before !== 'string' || typeof after !== 'string') return false;
  const lf = s => s.replace(/\r\n?/g, '\n');
  const b = lf(before);
  const a = lf(after);
  if (b === a) return false;
  const words = s => stripAnchors(s).replace(/\s+/g, ' ').trim();
  if (words(b) !== words(a)) return false;
  const anchorsIn = s => (s.match(evaluatedAnchorRegex()) || []).join('\n');
  return anchorsIn(b) !== anchorsIn(a);
}
