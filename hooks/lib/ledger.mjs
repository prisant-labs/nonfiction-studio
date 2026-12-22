// what-it-is:   the evidence-log, sources, and promise ledger parser and serializer
// what-it-does: parses research/evidence-log.md (S-08 section 6 grammar) and research/sources.md
//               (S-08 section 7 grammar), structure/promise-ledger.md (ADR-0033, promise ledger), and
//               research/permissions.md (ADR-0032, provenance and attestations, Decision 5) into
//               typed entry arrays; serializes them back byte-faithfully;
//               exports the resolvedStatuses set for coverage checks
// why:          the grammar docs are law; one shared parser eliminates drift between ns-claims,
//               ns-doctor, and the fact-checker agent; unknown fields round-trip untouched per S-08 Rule 2
// used-by:      imported by bin/ns-claims, bin/ns-notes, and by hooks/lib/claims-engine.mjs,
//               hooks/lib/doctor-engine.mjs, hooks/lib/gate-engine.mjs, hooks/lib/orientation.mjs,
//               hooks/lib/overlap-engine.mjs (parseEvidenceLog, for corpus discovery over
//               research/evidence-log.md's verbatim fields), and hooks/lib/promise-engine.mjs
//               (parsePromiseLedger); doctor-engine.mjs also reads parsePermissionsLog

// --- resolvedStatuses -----------------------------------------------------------
// Corrected coverage rule (adjudicated 2026-07-18, TSK-015 ledger grammar review):
// resolved statuses are 'verified' and 'interpretation'. Evidence entries with either
// of these two statuses count as resolved for claim-coverage computation. The prior
// rule ('verified' only) is superseded by this adjudication.
export const resolvedStatuses = new Set(['verified', 'interpretation']);

// The promise ledger (ADR-0033, promise ledger) is read by the same bullet grammar. Its ID
// prefix comes from hooks/lib/anchors.mjs, the one place the prefix is written.
import { PROMISE_ID_PATTERN } from './anchors.mjs';

// --- ID patterns ----------------------------------------------------------------
const EV_HEADING = /^### (EV-\d{4}) \(([^)]+)\)$/;
const SRC_HEADING = /^### (SRC-\d{4}) \(([^)]+)\)$/;
const PROM_HEADING = new RegExp('^### (' + PROMISE_ID_PATTERN + ') \\(([^)]+)\\)$');
const PERM_HEADING = /^### (PERM-\d{4}) \(([^)]+)\)$/;

// Known EV fields (in canonical order).
// 'verbatim' (D-07 (claim ledger with stable IDs) amendment, per OPP-D03: quote fidelity
// and source packets) is OPTIONAL: it holds the exact source text for a quoted span,
// compared character-for-character with no normalization by the quote-fidelity check in
// claims-engine.mjs. An entry without it parses and round-trips exactly as it did before
// this field existed.
// 'risk' (ADR-0031, claim risk field) is OPTIONAL too: one of RISK_VALUES below. A missing or
// invalid value is "unclassified", and riskOf is the one function every reader asks.
// 'risk-by' (ADR-0036, publish readiness and risk-by, Decision 8) is OPTIONAL: who set `risk`, the
// author or an agent's name. riskSetterOf is the one function that reads it.
const EV_KNOWN = new Set(['claim', 'source', 'locator', 'verbatim', 'confidence', 'risk', 'risk-by', 'status', 'added-by', 'date']);

// --- Claim risk (ADR-0031, claim risk field) -------------------------------------
// The five closed values, in the record's order. Only `routine` can soften a gate verdict, and
// only when the book opts in with claim_coverage.routine_mode; the other four are treated alike.
export const RISK_VALUES = new Set(['routine', 'named-living-person', 'legal-medical-financial', 'contested-science', 'quoted-material']);

/**
 * The risk value of an evidence entry, or null when the entry is unclassified. Unclassified covers
 * a missing field, an empty one, and any value outside RISK_VALUES (case and spacing count, so
 * `Routine` and `routine ` are not values). A missing value is NEVER read as `routine`: that is
 * the rule that keeps every existing book's gate unchanged (ADR-0031, Decision 2).
 *
 * @param {object|null|undefined} entry - a parsed EV entry
 * @returns {string|null}
 */
export function riskOf(entry) {
  if (!entry || typeof entry.risk !== 'string') return null;
  return RISK_VALUES.has(entry.risk) ? entry.risk : null;
}

/**
 * Who set an evidence entry's `risk` value, and which field said so (ADR-0036, publish readiness and
 * risk-by, Decision 8). A non-blank `risk-by` decides. When `risk-by` is absent or blank, `added-by`
 * stands in for it, so a book that has never written the field reads exactly as it did under ADR-0031.
 *
 * @param {object|null|undefined} entry - a parsed EV entry
 * @returns {{ by: string, field: 'risk-by'|'added-by' }} `by` is '' when neither field has a value
 */
export function riskSetterOf(entry) {
  const riskBy = entry && typeof entry['risk-by'] === 'string' ? entry['risk-by'].trim() : '';
  if (riskBy !== '') return { by: riskBy, field: 'risk-by' };
  const addedBy = entry && typeof entry['added-by'] === 'string' ? entry['added-by'] : '';
  return { by: addedBy, field: 'added-by' };
}

// Known SRC fields (in canonical order).
const SRC_KNOWN = new Set(['type', 'nature', 'author', 'title', 'year', 'publisher', 'identifier', 'url', 'accessed', 'retrieval-status']);

// Known PROM fields (ADR-0033). There is no `paid` field on purpose: paid is computed from the
// anchors, never stored, so a `paid` bullet an author adds lands in `extra` and changes nothing.
const PROM_KNOWN = new Set(['promise', 'due', 'status', 'added-by', 'date']);

// Known PERM fields (ADR-0032, provenance and attestations, Decision 5). The record names what the
// item is, its type, the rights holder, the chapters, linked EV entries, a status and where the grant
// is kept; `reason` carries the author's reason for `not-required`, and `added-by` and `date` follow
// the evidence log. `type` is free text: the plugin keeps no list of item types.
const PERM_KNOWN = new Set(['item', 'type', 'holder', 'chapters', 'evidence', 'status', 'grant', 'reason', 'added-by', 'date']);

// --- Shared parsing helpers -----------------------------------------------------

/**
 * Parses a single bullet line of the form '- key: value' or '- key:' (empty value).
 * Returns { key, value } or null if the line is not a bullet field.
 *
 * @param {string} line - a single text line (no trailing newline)
 * @returns {{ key: string, value: string }|null}
 */
function parseBulletLine(line) {
  if (!line.startsWith('- ')) return null;
  const content = line.slice(2);
  const sepIdx = content.indexOf(': ');
  if (sepIdx !== -1) {
    return { key: content.slice(0, sepIdx), value: content.slice(sepIdx + 2) };
  }
  // Empty-value case: '- key:' with no space after the colon.
  if (content.endsWith(':')) {
    return { key: content.slice(0, -1), value: '' };
  }
  return null;
}

/**
 * Serializes a single field to the canonical bullet format.
 * Empty values produce '- key:' (no trailing space); non-empty produce '- key: value'.
 *
 * @param {string} key   - field name
 * @param {string} value - field value (string representation)
 * @returns {string} the line without trailing newline
 */
function serializeBulletLine(key, value) {
  return value === '' ? '- ' + key + ':' : '- ' + key + ': ' + value;
}

/**
 * Core entry-block parser. Splits the text into per-entry blocks and parses each.
 *
 * @param {string} text       - full file content
 * @param {RegExp} headingRe  - regex matching the entry heading (EV_HEADING or SRC_HEADING)
 * @param {Set<string>} known - set of known field names for this entry type
 * @param {Function} coerce   - function(key, value) => coerced value (for typed fields)
 * @param {boolean} [trackLines] - when true, each entry also carries `line`, the 1-based line of
 *                                its heading (the promise ledger needs a location for its
 *                                findings; evidence and source entries keep their existing shape)
 * @returns {object[]} array of parsed entry objects
 */
function parseBlocks(text, headingRe, known, coerce, trackLines = false) {
  const lines = text.split('\n');
  const entries = [];
  let i = 0;

  while (i < lines.length) {
    const headMatch = headingRe.exec(lines[i]);
    if (!headMatch) {
      i++;
      continue;
    }

    const id = headMatch[1];
    const handle = headMatch[2];
    const entry = { id, handle, extra: {}, _fieldOrder: [] };
    if (trackLines) entry.line = i + 1;
    i++;

    // Skip blank lines between the heading and its first field bullet, which Markdown formatters
    // insert (ADR-0033 amendment, 2026-12-12). Only a bullet ends the skip: prose or another
    // heading after the blank lines leaves this entry with no fields, as before.
    let next = i;
    while (next < lines.length && lines[next].trim() === '') next++;
    if (next > i && next < lines.length && !headingRe.exec(lines[next]) && parseBulletLine(lines[next])) {
      i = next;
    }

    // Consume bullet lines until a blank line, another heading, or end of input.
    while (i < lines.length) {
      const line = lines[i];
      // Stop at blank line or next heading.
      if (line.trim() === '' || headingRe.exec(line)) {
        break;
      }
      const parsed = parseBulletLine(line);
      if (parsed) {
        const { key, value } = parsed;
        entry._fieldOrder.push(key);
        if (known.has(key)) {
          entry[key] = coerce(key, value);
        } else {
          entry.extra[key] = value;
        }
      }
      i++;
    }

    entries.push(entry);
  }

  return entries;
}

/**
 * Serializes a single entry back to its Markdown block form.
 * Fields are written in the order captured by _fieldOrder (preserving unknown field positions).
 * Falls back to a canonical order for entries that were created programmatically (no _fieldOrder).
 *
 * @param {object}  entry       - a parsed entry object
 * @param {string}  prefix      - heading prefix: 'EV' or 'SRC'
 * @param {string[]} canonical  - canonical field order for programmatic entries
 * @returns {string} the entry block text (heading + fields, no trailing blank line)
 */
function serializeEntry(entry, canonical) {
  const lines = [];
  lines.push('### ' + entry.id + ' (' + entry.handle + ')');

  const fieldOrder = entry._fieldOrder && entry._fieldOrder.length > 0
    ? entry._fieldOrder
    : canonical;

  for (const key of fieldOrder) {
    let value;
    if (Object.prototype.hasOwnProperty.call(entry, key) && key !== 'id' && key !== 'handle' && key !== 'extra' && key !== '_fieldOrder' && key !== 'line') {
      value = entry[key] == null ? '' : String(entry[key]);
    } else if (Object.prototype.hasOwnProperty.call(entry.extra, key)) {
      value = entry.extra[key];
    } else {
      // Field in _fieldOrder but not in entry: skip.
      continue;
    }
    lines.push(serializeBulletLine(key, value));
  }

  return lines.join('\n');
}

// --- Evidence Log (S-08 section 6) ---------------------------------------------

// Canonical EV field order for programmatic entries.
const EV_CANONICAL = ['claim', 'source', 'locator', 'verbatim', 'confidence', 'risk', 'risk-by', 'status', 'added-by', 'date'];

/**
 * Identity coercion for EV fields (all stored as strings; no numeric fields in EV).
 */
function coerceEv(key, value) {
  return value;
}

/**
 * Parses research/evidence-log.md text into an array of evidence entries.
 * Each entry contains typed known fields and an 'extra' map for unknown fields.
 * The '_fieldOrder' array records the original field sequence for byte-faithful serialization.
 *
 * Known fields: claim, source, locator, verbatim, confidence, risk, status, added-by, date.
 * All other fields land in entry.extra.
 *
 * @param {string} text - full content of research/evidence-log.md
 * @returns {object[]} array of EV entry objects
 */
export function parseEvidenceLog(text) {
  return parseBlocks(text, EV_HEADING, EV_KNOWN, coerceEv);
}

/**
 * Serializes an array of evidence entries back to the evidence-log entry block format.
 * Entries are joined with a blank line separator, matching the on-disk format.
 * Byte-faithful for entries that were parsed and not modified (preserves _fieldOrder).
 *
 * @param {object[]} entries - array of EV entry objects
 * @returns {string} serialized text (entries only, no preamble or file heading)
 */
export function serializeEvidenceLog(entries) {
  return entries.map(e => serializeEntry(e, EV_CANONICAL)).join('\n\n');
}

// --- Sources (S-08 section 7) --------------------------------------------------

// Canonical SRC field order for programmatic entries.
const SRC_CANONICAL = ['type', 'nature', 'author', 'title', 'year', 'publisher', 'identifier', 'url', 'accessed', 'retrieval-status'];

/**
 * Coercion for SRC fields: 'year' is stored as an integer; all other fields are strings.
 */
function coerceSrc(key, value) {
  if (key === 'year') {
    const n = parseInt(value, 10);
    return Number.isFinite(n) ? n : value;
  }
  return value;
}

/**
 * Parses research/sources.md text into an array of source record entries.
 * Each entry contains typed known fields and an 'extra' map for unknown fields.
 * The '_fieldOrder' array records the original field sequence for byte-faithful serialization.
 *
 * Known fields: type, nature, author, title, year, publisher, identifier, url, accessed, retrieval-status.
 * All other fields land in entry.extra.
 *
 * @param {string} text - full content of research/sources.md
 * @returns {object[]} array of SRC entry objects
 */
export function parseSources(text) {
  return parseBlocks(text, SRC_HEADING, SRC_KNOWN, coerceSrc);
}

/**
 * Serializes an array of source record entries back to the sources entry block format.
 * Entries are joined with a blank line separator, matching the on-disk format.
 * Byte-faithful for entries that were parsed and not modified (preserves _fieldOrder).
 *
 * @param {object[]} entries - array of SRC entry objects
 * @returns {string} serialized text (entries only, no preamble or file heading)
 */
export function serializeSources(entries) {
  return entries.map(e => serializeEntry(e, SRC_CANONICAL)).join('\n\n');
}

// --- Promise ledger (ADR-0033, promise ledger) ---------------------------------

// Canonical PROM field order for programmatic entries.
const PROM_CANONICAL = ['promise', 'due', 'status', 'added-by', 'date'];

/**
 * Identity coercion for PROM fields (all stored as strings).
 */
function coerceProm(key, value) {
  return value;
}

/**
 * Parses structure/promise-ledger.md text into an array of promise entries.
 * Only `### PROM-nnnn (handle)` headings and their bullet fields are read; any other text is a
 * free preamble. Each entry carries the five known fields (left undefined when absent, for the
 * engine to judge), an 'extra' map for unknown fields, '_fieldOrder' for faithful serialization,
 * and 'line', the 1-based line of its heading. A `\r\n` ending reads exactly as `\n`. Never
 * throws: a value that is not a string has no entries, and malformed text is ignored as preamble.
 *
 * Known fields: promise, due, status, added-by, date. All other fields land in entry.extra.
 *
 * @param {string} text - full content of structure/promise-ledger.md
 * @returns {object[]} array of PROM entry objects
 */
export function parsePromiseLedger(text) {
  if (typeof text !== 'string') return [];
  return parseBlocks(text.replace(/\r\n/g, '\n'), PROM_HEADING, PROM_KNOWN, coerceProm, true);
}

/**
 * Serializes an array of promise entries back to the entry block format. Entries are joined with
 * a blank line separator. Byte-faithful for entries that were parsed and not modified (preserves
 * _fieldOrder). The preamble is not part of the entries and is not reproduced.
 *
 * @param {object[]} entries - array of PROM entry objects
 * @returns {string} serialized text (entries only, no preamble or file heading)
 */
export function serializePromiseLedger(entries) {
  return entries.map(e => serializeEntry(e, PROM_CANONICAL)).join('\n\n');
}

// --- Permissions log (ADR-0032, provenance and attestations, Decision 5) ----------

/**
 * The four status values of a permissions entry, in the record's order. `granted` and
 * `not-required` clear an item, and only the author sets them; the doctor checks only that a status
 * is one of the four, because `added-by` records who logged an entry, not who last changed it.
 */
export const PERMISSION_STATUSES = new Set(['needed', 'requested', 'granted', 'not-required']);

/**
 * Identity coercion for PERM fields (all stored as strings, including the comma-separated
 * `chapters` and `evidence` lists, which a reader splits itself).
 */
function coercePerm(key, value) {
  return value;
}

/**
 * Parses research/permissions.md text into an array of permission entries. Only
 * `### PERM-nnnn (handle)` headings and their bullet fields are read; any other text is a free
 * preamble. Each entry carries the known fields (left undefined when absent, for the doctor to
 * judge), an 'extra' map for unknown fields, '_fieldOrder', and 'line', the 1-based line of its
 * heading. A `\r\n` ending reads exactly as `\n`. Never throws: a value that is not a string has no
 * entries.
 *
 * Known fields: item, type, holder, chapters, evidence, status, grant, reason, added-by, date.
 *
 * @param {string} text - full content of research/permissions.md
 * @returns {object[]} array of PERM entry objects
 */
export function parsePermissionsLog(text) {
  if (typeof text !== 'string') return [];
  return parseBlocks(text.replace(/\r\n/g, '\n'), PERM_HEADING, PERM_KNOWN, coercePerm, true);
}
