// what-it-is:   bible integrity validation engine (TSK-028, ns-doctor)
// what-it-does: runs every check in the TSK-028 check inventory:
//               structure, progress.json schema, meta/config shapes, EV/SRC grammar,
//               orphan claim markers, orphan SRC refs, word-count coherence, config
//               coercion notice, snapshot naming conformance, schema-version check, and
//               style-profile structure and baseline-consistency (F-CI-08, voice quality
//               unchecked, deterministic half: closes docs/formats/style-profile.md's two
//               previously-unbuilt promises, config agreement and Exemplars path resolution)
//               the permissions-log grammar (ADR-0032, provenance and attestations,
//               Decision 5), and the decision-log kinds (ADR-0032, Decision 4)
// why:          one engine module isolates all logic for testing without CLI overhead;
//               integrates ledger.mjs parsers, claims-engine.mjs marker scan, and
//               stylometry-engine.mjs word counter as the single word-counting authority
// used-by:      bin/ns-doctor, and hooks/lib/gate-engine.mjs, which imports
//               checkWordCountCoherence directly
//
// READ-ONLY COVENANT: this module NEVER writes to any bible file or directory.
// All filesystem access is readFileSync / readdirSync / existsSync only.
// No writeFileSync, renameSync, mkdirSync, appendFileSync, or writeFile calls exist here.
// Proof: grep -n "writeFileSync\|renameSync\|mkdirSync\|appendFileSync\|writeFile"
//        hooks/lib/doctor-engine.mjs  (should produce zero matches)

import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { DEFAULT_STATE_DIR, stateDirOf, stateDirNameOf, chaptersDirNameOf } from './bible.mjs';
import { proseOf, proseBoundaryAt } from './prose.mjs';
import { ELEMENTS, adoptionAt } from './adoption.mjs';
import { decisionEntriesAt, linksNameChapter, DECISION_KINDS, COMPLIANCE_KINDS } from './status-engine.mjs';
import { fileURLToPath } from 'node:url';

import { parseEvidenceLog, parseSources, parsePermissionsLog, PERMISSION_STATUSES, RISK_VALUES, riskSetterOf } from './ledger.mjs';
import { scanChapter } from './claims-engine.mjs';
import { readAiUseLog, chapterCoverage } from './ai-use-log.mjs';
import { unreadableRecordFindings } from './provenance.mjs';
import { countWords } from './stylometry-engine.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirnameHere = dirname(__filename);

// Path to the canonical progress JSON Schema (banked adjudication: validate against
// THAT file, not a re-declaration; the schema file is the single source of truth).
const PROGRESS_SCHEMA_PATH = join(
  __dirnameHere, '..', '..', 'templates', 'book-scaffold', DEFAULT_STATE_DIR, 'progress.schema.json'
);

// Supported schema_version major for this plugin version.
export const SUPPORTED_MAJOR = '2';

// Scaffold-mandated paths every valid bible must contain.
// (bible.mjs isBookRoot already guarantees the state folder's meta.json, context/, and the
//  chapters folder exist before the doctor runs; these additional paths are checked here.)
// State-folder entries are relative to the state folder, whose name is resolved per book.
const REQUIRED_STATE_FILES = [
  'progress.json',
  'config.json',
  'ai-use-log.jsonl',
];
// Each bible path belongs to one element of ADR-0016 (adopting an existing book): an adopted
// book is required to have an element's files only once it has adopted that element.
const REQUIRED_BIBLE_PATHS = [
  { path: 'research/evidence-log.md', element: 'claims' },
  { path: 'research/sources.md', element: 'claims' },
  { path: 'context/style-profile.md', element: 'style' },
  { path: 'context/brief.md', element: 'brief' },
  { path: 'structure/thesis.md', element: 'structure' },
  { path: 'structure/outline.md', element: 'structure' },
];

// What each element brings, and how an adopted book takes it on, for the element-not-adopted
// notice. Adopting claims is left to a later record (ADR-0016, A book's own claim ledger is not
// converted), so its notice names no command.
const ELEMENT_NOTICES = {
  style: 'the style profile and voice baseline; the gate\'s stylometry check skips. Adopt it with /nonfiction-studio:nfs-adopt style.',
  brief: 'the brief, audience, and decision log. Adopt it with /nonfiction-studio:nfs-adopt brief.',
  structure: 'the thesis, outline, and chapter list. Adopt it with /nonfiction-studio:nfs-adopt structure once brief is adopted.',
  claims: 'the evidence log and sources; claim coverage, quote fidelity, fact-checking, the apparatus, and agent drafting are unavailable. Adopting claims is not available yet; the book\'s own claim system stays its record.',
};

const ELEMENT_STATES = new Set(['adopted', 'not-adopted']);
const ADOPTION_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Shape findings for meta.json's optional `adoption` object (ADR-0016). The adoption reader
 * fails closed, so a malformed state silently reads as "not adopted"; this check makes it visible.
 *
 * @param {object} meta - the parsed meta.json
 * @param {string} SD - the state folder's name
 * @returns {object[]} findings
 */
function checkAdoptionShape(meta, SD) {
  if (!Object.prototype.hasOwnProperty.call(meta, 'adoption')) return [];
  const findings = [];
  const at = (field, message) => findings.push({
    type: 'shape.meta-violation',
    path: SD + '/meta.json#adoption' + (field ? '.' + field : ''),
    message: 'meta.json: adoption' + (field ? '.' + field : '') + ' ' + message
  });
  const record = meta.adoption;
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    at('', 'must be an object; got ' + typeOf(record));
    return findings;
  }
  if (typeof record.date !== 'string' || !ADOPTION_DATE_RE.test(record.date)) {
    at('date', 'must be a YYYY-MM-DD date; got ' + JSON.stringify(record.date));
  }
  const states = record.elements;
  if (!states || typeof states !== 'object' || Array.isArray(states)) {
    at('elements', 'must be an object; got ' + typeOf(states));
  } else {
    for (const name of ELEMENTS) {
      if (!ELEMENT_STATES.has(states[name])) {
        at('elements.' + name, 'must be "adopted" or "not-adopted"; got ' + JSON.stringify(states[name]));
      } else if (name === 'chapters' && states[name] !== 'adopted') {
        at('elements.chapters', 'must be "adopted": adoption always adopts the chapters folder');
      }
    }
  }
  if (record.shared_folders !== undefined) {
    const list = record.shared_folders;
    const valid = Array.isArray(list) && list.every((e) =>
      e && typeof e === 'object' && typeof e.folder === 'string' && e.folder !== '' &&
      (e.consented === null || (typeof e.consented === 'string' && ADOPTION_DATE_RE.test(e.consented))));
    if (!valid) {
      at('shared_folders', 'must be a list of {"folder": name, "consented": YYYY-MM-DD or null}');
    }
  }
  return findings;
}

// EV field validation constants (S-08 section 6, corrected 2026-07-18 adjudication).
const EV_REQUIRED_FIELDS = ['claim', 'source', 'locator', 'confidence', 'status', 'added-by', 'date'];
const EV_STATUS_VALID = new Set(['pending', 'verified', 'unverified', 'source-unverifiable', 'interpretation']);
const EV_CONFIDENCE_VALID = new Set(['high', 'medium', 'low']);

// SRC field validation constants (S-08 section 7).
const SRC_TYPE_VALID = new Set(['book', 'article', 'web', 'interview', 'dataset', 'report', 'other']);
const SRC_RETRIEVAL_VALID = new Set(['stable', 'unstable', 'unverifiable']);

// Snapshot naming pattern: <slug>.<YYYYMMDDTHHMMSS[mmm]Z>[-N].md. The slug is the chapter's file
// name without .md, which may be any name in an adopted book (ADR-0016). The timestamp has whole
// seconds or, as hooks/pre-tool-use.mjs writes it, milliseconds; -N is that hook's collision
// counter. tests/hooks/snapshot-naming.test.mjs pins this against the hook's real output.
const SNAPSHOT_NAME_RE = /^[^.].*\.[0-9]{8}T[0-9]{6}(?:[0-9]{3})?Z(?:-[0-9]+)?\.md$/;

// Source-ID pattern
const SRC_ID_RE = /^SRC-\d{4}$/;
const EV_ID_RE = /^EV-\d{4}$/;

// ---------------------------------------------------------------------------
// Lightweight JSON Schema validator (handles the keywords used in progress.schema.json)
// Rule 2 (forward-compatibility): additionalProperties is always treated as true;
// unknown fields are never rejected, satisfying the banked adjudication for unknow-fields.
// ---------------------------------------------------------------------------

function typeOf(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

function checkTypes(value, types) {
  return types.some(t => {
    if (t === 'integer') return Number.isInteger(value);
    if (t === 'null') return value === null;
    if (t === 'array') return Array.isArray(value);
    if (t === 'object') return typeof value === 'object' && value !== null && !Array.isArray(value);
    return typeof value === t;
  });
}

/**
 * Recursively validates value against schema, accumulating violations.
 * Only the keywords used in progress.schema.json are handled.
 * additionalProperties is intentionally ignored per S-08 Rule 2.
 *
 * @param {object} schema - JSON Schema fragment
 * @param {*} value       - the value to validate
 * @param {string} path   - dot-path for error messages (e.g. 'chapters[0].word_count')
 * @returns {{ path: string, message: string }[]} array of violations
 */
function validateAgainstSchema(schema, value, path) {
  const errors = [];

  // Type check
  if (schema.type !== undefined) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!checkTypes(value, types)) {
      const expected = types.join('|');
      const actual = typeOf(value);
      errors.push({
        path,
        message: 'field "' + path + '": expected ' + expected + ', got ' + actual
      });
      // Stop deeper validation when the type is wrong (avoids misleading cascades).
      return errors;
    }
  }

  // const check
  if (schema.const !== undefined && value !== schema.const) {
    errors.push({
      path,
      message: 'field "' + path + '": expected const ' + JSON.stringify(schema.const) + ', got ' + JSON.stringify(value)
    });
  }

  // enum check
  if (schema.enum !== undefined && !schema.enum.includes(value)) {
    errors.push({
      path,
      message: 'field "' + path + '": expected one of [' + schema.enum.join(', ') + '], got ' + JSON.stringify(value)
    });
  }

  // Numeric bounds
  if (typeof value === 'number' || Number.isInteger(value)) {
    if (schema.minimum !== undefined && value < schema.minimum) {
      errors.push({ path, message: 'field "' + path + '": value ' + value + ' is below minimum ' + schema.minimum });
    }
    if (schema.maximum !== undefined && value > schema.maximum) {
      errors.push({ path, message: 'field "' + path + '": value ' + value + ' is above maximum ' + schema.maximum });
    }
  }

  // String pattern
  if (schema.pattern !== undefined && typeof value === 'string') {
    if (!new RegExp(schema.pattern).test(value)) {
      errors.push({
        path,
        message: 'field "' + path + '": value "' + value + '" does not match pattern ' + schema.pattern
      });
    }
  }

  const isObj = typeof value === 'object' && value !== null && !Array.isArray(value);

  // Required fields
  if (schema.required !== undefined && isObj) {
    for (const req of schema.required) {
      if (!Object.prototype.hasOwnProperty.call(value, req)) {
        const fieldPath = path ? path + '.' + req : req;
        errors.push({ path: fieldPath, message: 'required field "' + fieldPath + '" is missing' });
      }
    }
  }

  // Properties recursion
  if (schema.properties !== undefined && isObj) {
    for (const [key, propSchema] of Object.entries(schema.properties)) {
      if (Object.prototype.hasOwnProperty.call(value, key)) {
        const fieldPath = path ? path + '.' + key : key;
        const sub = validateAgainstSchema(propSchema, value[key], fieldPath);
        errors.push(...sub);
      }
    }
  }

  // Array items recursion
  if (schema.items !== undefined && Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const sub = validateAgainstSchema(schema.items, value[i], (path || '') + '[' + i + ']');
      errors.push(...sub);
    }
  }

  return errors;
}

// ---------------------------------------------------------------------------
// Exported functions
// ---------------------------------------------------------------------------

/**
 * Checks whether the meta.json schema_version is supported by this doctor version.
 * Returns { ok: true } when supported, { ok: false, current, supported, message }
 * when the version is older (exit-2 class: migration required).
 *
 * @param {object} meta - parsed _nonfiction-studio/meta.json
 * @returns {{ ok: boolean, current?: string, supported?: string, message?: string }}
 */
export function checkSchemaVersion(meta) {
  const current = meta && meta.schema_version != null ? String(meta.schema_version) : null;
  if (current === SUPPORTED_MAJOR) return { ok: true };
  const message = current === null
    ? 'meta.json missing schema_version field; supported major is "' + SUPPORTED_MAJOR + '"'
    : 'bible schema version "' + current + '" requires migration to supported major "' + SUPPORTED_MAJOR +
      '"; run ns-doctor --migrate to apply the migration';
  return { ok: false, current, supported: SUPPORTED_MAJOR, message };
}

/**
 * Checks word-count coherence between chapter files and progress.json.
 * The stylometry engine's tokenizer (countWords) is the SINGLE word-counting
 * authority (banked adjudication 2). Compares the recorded word_count in
 * progress.json against each chapter file's actual count. Tolerance: zero.
 *
 * Used by runChecks (section 8) and imported by gate-engine.mjs (state_coherence
 * check): one implementation, two callers, per TSK-029b (state-coherence gate check).
 *
 * [Extracted 2026-07-18 by TSK-029b (state-coherence gate check) per OQ-13
 *  (gate coherence check) decision: adding the check to the gate's deterministic
 *  set required an exported function so runChecks and the gate share one implementation.]
 *
 * @param {string} root - absolute path to the bible root
 * @returns {{ type: string, path: string, message: string }[]} findings array
 */
export function checkWordCountCoherence(root) {
  const findings = [];
  const progressPath = join(stateDirOf(root), 'progress.json');
  if (!existsSync(progressPath)) return findings;

  let progress;
  try {
    progress = JSON.parse(readFileSync(progressPath, 'utf8'));
  } catch {
    return findings;
  }

  if (!progress || !Array.isArray(progress.chapters)) return findings;

  const chaptersName = chaptersDirNameOf(root);
  const chaptersDir = join(root, chaptersName);
  // ADR-0016 (adopting an existing book): progress.json records a count of prose only.
  const boundary = proseBoundaryAt(root);
  const where = boundary === null ? '' : ' above the prose boundary "' + boundary.replace(/\s+$/, '') + '"';
  for (const chEntry of progress.chapters) {
    if (!chEntry.slug || typeof chEntry.word_count !== 'number') continue;
    const chFile = join(chaptersDir, chEntry.slug + '.md');
    if (!existsSync(chFile)) continue;
    let chText;
    try {
      chText = proseOf(readFileSync(chFile, 'utf8'), boundary);
    } catch {
      continue;
    }
    const actualCount = countWords(chText);
    if (actualCount !== chEntry.word_count) {
      findings.push({
        type: 'coherence.word-count-mismatch',
        path: chaptersName + '/' + chEntry.slug + '.md',
        message:
          'chapter ' + chEntry.slug + ': progress.json records ' + chEntry.word_count +
          ' words but the file contains ' + actualCount + ' words' + where + ' (by stylometry tokenizer)'
      });
    }
  }

  return findings;
}

// ---------------------------------------------------------------------------
// Style profile structure and baseline-consistency check (F-CI-08, voice
// quality unchecked, deterministic half). Validates context/style-profile.md
// against the seven-section grammar in docs/formats/style-profile.md, honors
// the pre-capture stub state, and closes the format doc's two previously
// unbuilt promises: config.json agreement on the Baseline reference block,
// and Exemplars path resolution. Parsing is tolerant on purpose: a heading
// scan plus a small field-block parse, not a full Markdown parser.
// ---------------------------------------------------------------------------

const STYLE_PROFILE_SECTIONS = [
  '## Voice',
  '## Diction',
  '## Rhythm',
  '## Do',
  '## Do not',
  '## Exemplars',
  '## Baseline reference',
];

const STYLE_PROFILE_BASELINE_FIELDS = ['vector', 'captured', 'sample_count'];

const STYLE_PROFILE_REL_PATH = 'context/style-profile.md';

// Matches the top-level heading only when it is the sole content on its own
// line (a real H1, not a substring inside other text).
const STYLE_PROFILE_H1_RE = /^# Style profile\s*$/m;

function styleProfileExtractH2Headings(text) {
  return text
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(line => line.startsWith('## '));
}

// Returns the body lines of the named H2 section (everything after the
// heading line up to, but not including, the next '## ' heading or EOF), or
// null when the heading itself is absent (callers skip field/path checks in
// that case; the missing-section finding above already covers it).
function styleProfileSectionBody(text, heading) {
  const lines = text.split(/\r?\n/);
  const startIdx = lines.findIndex(line => line.trim() === heading);
  if (startIdx === -1) return null;
  const body = [];
  for (let i = startIdx + 1; i < lines.length; i++) {
    if (lines[i].trim().startsWith('## ')) break;
    body.push(lines[i]);
  }
  return body;
}

// Parses "- field: value" bullet lines into a { field: value } map. Tolerant:
// non-matching lines (blank lines, prose) are simply ignored.
function styleProfileParseFieldBlock(bodyLines) {
  const fields = {};
  const re = /^-\s*([A-Za-z_]+):\s*(.*)$/;
  for (const raw of bodyLines) {
    const m = re.exec(raw.trim());
    if (m) fields[m[1]] = m[2].trim();
  }
  return fields;
}

// A stylometry.baseline object counts as an actual captured baseline only if
// it carries at least one of the fields a real capture run would set. Without
// this, `stylometry.baseline: {}` (present but empty) would read as "config
// carries a baseline" for the stub rule below, when nothing has actually been
// captured. captured/sample_count are the fields this check itself compares;
// markers/marker_set_version are included too because a baseline captured
// before the voice-capture write contract (agents/voice-capture.md) was
// fixed to write the full v5 baseline may carry only those two fields - a
// real, older baseline that has never carried the two temporal fields must
// still count as substantive.
function styleProfileConfigBaselineHasSubstance(baseline) {
  return baseline.captured !== undefined ||
    baseline.sample_count !== undefined ||
    baseline.markers !== undefined ||
    baseline.marker_set_version !== undefined;
}

// Parses "- <path>" bullet lines into a plain array of trimmed path strings.
function styleProfileParseBulletPaths(bodyLines) {
  const paths = [];
  for (const raw of bodyLines) {
    const trimmed = raw.trim();
    if (trimmed.startsWith('- ')) {
      paths.push(trimmed.slice(2).trim());
    }
  }
  return paths;
}

function checkStyleProfile(root, config, findings, notices) {
  const SD = stateDirNameOf(root);
  const absPath = join(root, 'context', 'style-profile.md');
  // Absence is already a structure.missing-path finding (REQUIRED_STATE_FILES); this
  // check only validates CONTENT, so it has nothing to do when the file is gone.
  if (!existsSync(absPath)) return;

  let text;
  try {
    text = readFileSync(absPath, 'utf8');
  } catch {
    return;
  }

  const rawConfigBaseline =
    config && config.stylometry && config.stylometry.baseline &&
    typeof config.stylometry.baseline === 'object' && config.stylometry.baseline !== null
      ? config.stylometry.baseline
      : null;
  // An empty (or field-less) baseline object is treated as no baseline at
  // all: nothing has actually been captured yet, so it must not trip the
  // stub-with-baseline finding below (see styleProfileConfigBaselineHasSubstance).
  const configBaseline =
    rawConfigBaseline && styleProfileConfigBaselineHasSubstance(rawConfigBaseline)
      ? rawConfigBaseline
      : null;

  const hasH1 = STYLE_PROFILE_H1_RE.test(text);

  if (!hasH1) {
    // Pre-capture stub state (e.g. templates/book-scaffold's HTML-comment
    // stub): legitimate on its own, but only when config.json has not already
    // captured a baseline. nfs-capture-voice writes the profile and the baseline
    // together, so a baseline with no captured profile is inconsistent state.
    if (configBaseline) {
      findings.push({
        type: 'style-profile.stub-with-baseline',
        path: STYLE_PROFILE_REL_PATH,
        message:
          STYLE_PROFILE_REL_PATH + ' has no "# Style profile" heading (an uncaptured stub) but ' +
          SD + '/config.json already carries a stylometry baseline; nfs-capture-voice writes both ' +
          'together, so a baseline with no captured profile is inconsistent state. Run nfs-capture-voice ' +
          'to write the profile, or clear the baseline.'
      });
    } else {
      notices.push({
        type: 'style-profile.not-captured',
        path: STYLE_PROFILE_REL_PATH,
        message: 'style profile not yet captured; run nfs-capture-voice'
      });
    }
    return;
  }

  // ---- Populated state: seven required sections, present and in order -----
  const headings = styleProfileExtractH2Headings(text);
  const presentSet = new Set(headings);

  for (const section of STYLE_PROFILE_SECTIONS) {
    if (!presentSet.has(section)) {
      findings.push({
        type: 'style-profile.missing-section',
        path: STYLE_PROFILE_REL_PATH,
        message: STYLE_PROFILE_REL_PATH + ' is missing required section "' + section + '"'
      });
    }
  }

  // Order check, restricted to whichever expected sections are actually
  // present (a missing section is already reported above; this only catches
  // sections that exist but are sequenced wrong relative to each other).
  const seen = new Set();
  const actualOrder = [];
  for (const h of headings) {
    if (STYLE_PROFILE_SECTIONS.includes(h) && !seen.has(h)) {
      seen.add(h);
      actualOrder.push(h);
    }
  }
  const expectedOrder = STYLE_PROFILE_SECTIONS.filter(s => seen.has(s));
  if (actualOrder.join('|') !== expectedOrder.join('|')) {
    findings.push({
      type: 'style-profile.section-order',
      path: STYLE_PROFILE_REL_PATH,
      message:
        STYLE_PROFILE_REL_PATH + ' sections are out of order: expected order ' +
        expectedOrder.join(', ') + ' but found ' + actualOrder.join(', ')
    });
  }

  // ---- Baseline reference: required fields, then config agreement ---------
  const baselineBody = styleProfileSectionBody(text, '## Baseline reference');
  if (baselineBody !== null) {
    const baselineFields = styleProfileParseFieldBlock(baselineBody);

    for (const field of STYLE_PROFILE_BASELINE_FIELDS) {
      if (baselineFields[field] === undefined || baselineFields[field] === '') {
        findings.push({
          type: 'style-profile.baseline-field-missing',
          path: STYLE_PROFILE_REL_PATH,
          message:
            STYLE_PROFILE_REL_PATH + ' Baseline reference section is missing required field "' +
            field + '"'
        });
      }
    }

    // Config agreement (the format doc's first promised behavior): only
    // checked when config.json actually carries a baseline to compare against,
    // AND only per-field when config's own baseline actually carries that
    // field. The voice-capture write contract (agents/voice-capture.md) now
    // writes captured/sample_count on every capture, but a baseline captured
    // before that fix may carry only markers/marker_set_version; comparing
    // against an absent config field would otherwise report a false
    // "disagrees with ... undefined" finding on an otherwise-correct profile.
    if (configBaseline) {
      if (configBaseline.captured !== undefined &&
          baselineFields.captured !== undefined &&
          String(baselineFields.captured) !== String(configBaseline.captured)) {
        findings.push({
          type: 'style-profile.captured-disagreement',
          path: STYLE_PROFILE_REL_PATH,
          message:
            STYLE_PROFILE_REL_PATH + ' Baseline reference captured "' + baselineFields.captured +
            '" disagrees with ' + SD + '/config.json stylometry.baseline.captured "' +
            configBaseline.captured + '"'
        });
      }
      if (configBaseline.sample_count !== undefined && baselineFields.sample_count !== undefined) {
        const profileCount = Number(baselineFields.sample_count);
        if (profileCount !== configBaseline.sample_count) {
          findings.push({
            type: 'style-profile.sample-count-disagreement',
            path: STYLE_PROFILE_REL_PATH,
            message:
              STYLE_PROFILE_REL_PATH + ' Baseline reference sample_count "' +
              baselineFields.sample_count + '" disagrees with ' + SD + '/config.json ' +
              'stylometry.baseline.sample_count "' + configBaseline.sample_count + '"'
          });
        }
      }
    }
  }

  // ---- Exemplars: every listed path must resolve (the format doc's second
  //      promised behavior) ------------------------------------------------
  const exemplarsBody = styleProfileSectionBody(text, '## Exemplars');
  if (exemplarsBody !== null) {
    const exemplarPaths = styleProfileParseBulletPaths(exemplarsBody);
    for (const p of exemplarPaths) {
      const normalized = p.split('\\').join('/');
      const segments = normalized.split('/').filter(Boolean);
      if (segments.length === 0) continue;
      const absExemplar = join(root, ...segments);
      if (!existsSync(absExemplar)) {
        findings.push({
          type: 'style-profile.broken-exemplar-path',
          path: STYLE_PROFILE_REL_PATH,
          message:
            STYLE_PROFILE_REL_PATH + ' Exemplars section lists "' + normalized +
            '" but that path does not exist relative to the book root'
        });
      }
    }
  }
}

// ---------------------------------------------------------------------------
// ai-use-log coverage and uncovered-writing-window check (check 12, Task 5 of the
// Wave 1 exit wave: chat compliance parity). Parses _nonfiction-studio/ai-use-log.jsonl
// tolerantly: blank lines are skipped, never a finding; a non-blank line that
// fails JSON.parse IS a finding naming its 1-based line number. This is
// deliberately stricter than a runtime reader's "a partial final line from an
// interrupted write is discarded" tolerance (docs/formats/ai-use-log.md) --
// ns-doctor's job here is to surface log corruption to the author, not to read
// through it silently; see that doc's ns-doctor reader entry for the same note.
//
// For each *.md file in the chapters folder on disk, compares its filesystem mtime against the
// newest record whose `targets` array names it (parsed from the record's `ts`
// field). A chapter with no covering record at all, or whose mtime is strictly
// newer than its newest covering record, is an "uncovered writing window" --
// reported as a NOTICE (never a finding; never affects exit code). A fresh git
// checkout stamps every file's mtime to checkout time, which postdates every
// committed log record, so this notice can fire even on an otherwise-clean,
// fully-covered book; that is expected, not a bug (see the roadmap/ADR note this
// check's own P5 design pin calls out).
//
// The coverage-fraction notice is always printed, independent of mtime: "ai-use-log
// covers N of M chapters with writes", where M is chapters on disk and N is the
// count of those with at least one covering record (by presence, not recency).
// ---------------------------------------------------------------------------

function checkAiUseLogCoverage(root, findings, notices) {
  // The log is read and the coverage computed in ai-use-log.mjs, which ns-doctor --ai-use
  // shares, so the disclosure summary and this check can never disagree (ADR-0013 Decision 4).
  const log = readAiUseLog(root);
  for (const m of log.malformed) {
    findings.push({
      type: 'ai-use-log.malformed-line',
      path: log.path + ':' + m.line,
      message: log.path + ' line ' + m.line + ' is not valid JSON: "' + m.raw + '"'
    });
  }

  const coverage = chapterCoverage(root, log);
  const chaptersDir = join(root, coverage.chaptersName);
  for (const f of coverage.chapterFiles) {
    const rel = coverage.chaptersName + '/' + f;
    const newestTs = coverage.newestTs.get(rel);
    const hasAnyRecord = newestTs !== -Infinity;

    let mtimeMs;
    try {
      mtimeMs = statSync(join(chaptersDir, f)).mtimeMs;
    } catch {
      continue; // file vanished between readdir and stat; skip rather than crash
    }

    const isUncovered = !hasAnyRecord || mtimeMs > newestTs;
    if (isUncovered) {
      notices.push({
        type: 'ai-use-log.uncovered-writing-window',
        path: rel,
        message: hasAnyRecord
          ? 'uncovered writing window: ' + rel + ' was modified after its newest covering record in ' +
            log.path + '; the most recent edit may not be reflected in the compliance ledger'
          : 'uncovered writing window: ' + rel + ' has no covering record in ' + log.path + ' at all'
      });
    }
  }

  notices.push({
    type: 'ai-use-log.coverage-fraction',
    path: log.path,
    message: coverage.message
  });
}

/**
 * Runs all checks in the TSK-028 check inventory against the given bible root.
 *
 * Returns { findings, notices } where:
 *   findings - exit-1 class issues (array of { type, path, message })
 *   notices  - informational coercion reports that do NOT affect exit code
 *              (array of { type, path, message })
 *
 * Checks run in order:
 *   1. Bible structure (scaffold-mandated paths)
 *   2. progress.json schema (via committed progress.schema.json)
 *   3. meta.json / config.json shape (required fields, enums; additionalProperties-tolerant)
 *   4. EV grammar (required fields, enum validation)
 *   5. SRC grammar (required fields, enum validation)
 *   6. Orphan claim markers (chapter markers referencing absent EV IDs)
 *   7. Orphan SRC references (SRC IDs in EV entries absent from sources.md, and vice versa)
 *   8. Word-count coherence (via checkWordCountCoherence; one implementation shared with gate)
 *   9. Config coercion notice (thesis_alignment mode block; REPORT only, not a finding)
 *  10. Snapshot naming conformance
 *  11. Style profile structure and baseline consistency (context/style-profile.md; F-CI-08,
 *      voice quality unchecked, deterministic half): seven required sections present and in
 *      order once the profile is populated; a pre-capture stub is a NOTICE, not a finding,
 *      unless config.json already carries a stylometry baseline (then it is a finding); the
 *      Baseline reference block's three required fields; captured/sample_count agreement with
 *      config.json's stylometry baseline when one exists; and Exemplars path resolution.
 *  12. ai-use-log coverage and uncovered writing windows (Task 5, Wave 1 exit: chat compliance
 *      parity): _nonfiction-studio/ai-use-log.jsonl is parsed tolerantly (blank lines ok; a malformed
 *      non-blank line is a finding naming its line number); a chapter file whose mtime is newer
 *      than its newest covering record (or that has no covering record at all) is an "uncovered
 *      writing window" NOTICE; the report always prints the coverage-fraction NOTICE "ai-use-log
 *      covers N of M chapters with writes" (M = chapters on disk, N = chapters with at least one
 *      covering record, independent of mtime).
 *
 * @param {string} root - absolute path to the bible root
 * @returns {{ findings: object[], notices: object[] }}
 */
/**
 * The SRC IDs that evidence entries cite but the source registry does not define, each with
 * the IDs of the entries that cite it. One implementation, two callers: the doctor's orphan
 * SRC check (section 7 of runChecks) and the gate's claim_coverage check, per ADR-0021
 * (orphan sources in the gate). Both lists sort by plain code-unit comparison, never
 * localeCompare, so the output is the same on every platform.
 *
 * @param {object[]} evEntries  - parsed EV entries ({ id, source })
 * @param {object[]} srcEntries - parsed SRC records ({ id })
 * @returns {{ srcId: string, evIds: string[] }[]}
 */
export function missingSourceRefs(evEntries, srcEntries) {
  const defined = new Set(srcEntries.map(e => e.id));
  const bySrc = new Map();
  for (const ev of evEntries) {
    const src = ev.source;
    if (!src || src === 'none' || !SRC_ID_RE.test(src) || defined.has(src)) continue;
    if (!bySrc.has(src)) bySrc.set(src, []);
    bySrc.get(src).push(ev.id);
  }
  const byCodeUnit = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  return [...bySrc.keys()].sort(byCodeUnit).map(srcId => ({
    srcId,
    evIds: bySrc.get(srcId).slice().sort(byCodeUnit),
  }));
}

export function runChecks(root) {
  const SD = stateDirNameOf(root);
  const findings = [];
  const notices = [];

  // ---- 0. Adoption (ADR-0016, adopting an existing book) ---------------------
  // An unadopted element is a notice, never a finding, and the doctor reads none of its files:
  // the author's own files in a shared folder stay the author's.
  const adoption = adoptionAt(root);
  for (const name of ELEMENTS) {
    if (adoption.elements[name] || !ELEMENT_NOTICES[name]) continue;
    notices.push({
      type: 'element-not-adopted',
      element: name,
      path: SD + '/meta.json#adoption.elements.' + name,
      message: 'element "' + name + '" is not adopted: ' + ELEMENT_NOTICES[name]
    });
  }

  // ---- 1. Bible structure ---------------------------------------------------
  const requiredPaths = REQUIRED_STATE_FILES.map((f) => SD + '/' + f).concat(
    REQUIRED_BIBLE_PATHS.filter((p) => adoption.elements[p.element]).map((p) => p.path)
  );
  for (const rel of requiredPaths) {
    const parts = rel.split('/');
    if (!existsSync(join(root, ...parts))) {
      findings.push({
        type: 'structure.missing-path',
        path: rel,
        message: 'required bible path is absent: ' + rel
      });
    }
  }

  // ---- 2. progress.json schema validation -----------------------------------
  const progressPath = join(stateDirOf(root), 'progress.json');
  let progress = null;
  if (existsSync(progressPath)) {
    let progressRaw;
    try {
      progressRaw = JSON.parse(readFileSync(progressPath, 'utf8'));
    } catch (err) {
      findings.push({
        type: 'schema.invalid-json',
        path: SD + '/progress.json',
        message: 'progress.json is not valid JSON: ' + err.message
      });
    }
    if (progressRaw !== undefined) {
      progress = progressRaw;
      // Validate against the committed progress.schema.json (banked adjudication).
      let schema = null;
      if (existsSync(PROGRESS_SCHEMA_PATH)) {
        try {
          schema = JSON.parse(readFileSync(PROGRESS_SCHEMA_PATH, 'utf8'));
        } catch {
          // Schema file unreadable; skip schema validation, don't fail doctor itself.
        }
      }
      if (schema) {
        const schemaErrors = validateAgainstSchema(schema, progressRaw, '');
        for (const e of schemaErrors) {
          findings.push({
            type: 'schema.progress-violation',
            path: SD + '/progress.json#' + e.path,
            message: e.message
          });
        }
      }
    }
  }

  // ---- 3. meta.json and config.json shape checks ----------------------------
  // meta.json is already confirmed readable (findBookRoot guarantees it); re-read for shape.
  const metaPath = join(stateDirOf(root), 'meta.json');
  let meta = null;
  try {
    meta = JSON.parse(readFileSync(metaPath, 'utf8'));
  } catch {
    // parse failure caught below
  }
  if (meta) {
    if (typeof meta.schema_version !== 'string') {
      findings.push({
        type: 'shape.meta-violation',
        path: SD + '/meta.json#schema_version',
        message: 'meta.json: schema_version must be a string; got ' + typeOf(meta.schema_version)
      });
    }
    if (typeof meta.created !== 'string') {
      findings.push({
        type: 'shape.meta-violation',
        path: SD + '/meta.json#created',
        message: 'meta.json: created must be a string (RFC 3339 UTC); got ' + typeOf(meta.created)
      });
    }
    if (typeof meta.plugin_version_at_creation !== 'string') {
      findings.push({
        type: 'shape.meta-violation',
        path: SD + '/meta.json#plugin_version_at_creation',
        message: 'meta.json: plugin_version_at_creation must be a string; got ' +
                 typeOf(meta.plugin_version_at_creation)
      });
    }
    for (const f of checkAdoptionShape(meta, SD)) findings.push(f);
    // additionalProperties: unknown fields are tolerated per S-08 Rule 2 and banked adjudication 1.
  }

  const configPath = join(stateDirOf(root), 'config.json');
  let config = null;
  if (existsSync(configPath)) {
    try {
      config = JSON.parse(readFileSync(configPath, 'utf8'));
    } catch (err) {
      findings.push({
        type: 'shape.config-violation',
        path: SD + '/config.json',
        message: 'config.json is not valid JSON: ' + err.message
      });
    }
    if (config) {
      if (!Number.isInteger(config.version)) {
        findings.push({
          type: 'shape.config-violation',
          path: SD + '/config.json#version',
          message: 'config.json: version must be an integer; got ' + typeOf(config.version)
        });
      }
      if (typeof config.gate !== 'object' || config.gate === null || Array.isArray(config.gate)) {
        findings.push({
          type: 'shape.config-violation',
          path: SD + '/config.json#gate',
          message: 'config.json: gate must be an object'
        });
      } else {
        const validGateModes = new Set(['off', 'warn', 'block']);
        if (config.gate.mode !== undefined && !validGateModes.has(config.gate.mode)) {
          findings.push({
            type: 'shape.config-violation',
            path: SD + '/config.json#gate.mode',
            message: 'config.json: gate.mode must be one of off, warn, block; got "' + config.gate.mode + '"'
          });
        }
      }
      // ADR-0031 (claim risk field): claim_coverage.routine_mode accepts warn or block. The gate
      // ignores any other value with a notice; the doctor reports it as a shape finding.
      const ccCheck = config.gate && config.gate.checks && config.gate.checks.claim_coverage;
      if (ccCheck && typeof ccCheck === 'object' && Object.prototype.hasOwnProperty.call(ccCheck, 'routine_mode') &&
          ccCheck.routine_mode !== 'warn' && ccCheck.routine_mode !== 'block') {
        findings.push({
          type: 'shape.config-violation',
          path: SD + '/config.json#gate.checks.claim_coverage.routine_mode',
          message: 'config.json: gate.checks.claim_coverage.routine_mode must be "warn" or "block"; got ' +
                   JSON.stringify(ccCheck.routine_mode) + '; the gate ignores it, so no claim is tiered'
        });
      }
      // additionalProperties: unknown fields tolerated per banked adjudication 1.

      // ---- 9. Config coercion notice (thesis_alignment mode block) ----------
      // READ-ONLY SEMANTICS: the doctor REPORTS the coercion but does NOT rewrite
      // config.json. The coercion notice is informational; exit code is NOT affected.
      // This implements the D-03 (layered Stop gate) invariant: judgment checks
      // never block in v1. bin/ns-gate performs the actual coercion at gate time.
      if (
        config.gate &&
        config.gate.checks &&
        config.gate.checks.thesis_alignment &&
        config.gate.checks.thesis_alignment.mode === 'block'
      ) {
        notices.push({
          type: 'config-coercion.thesis-alignment',
          path: SD + '/config.json#gate.checks.thesis_alignment.mode',
          message:
            '[D-03 notice] thesis_alignment mode "block" will be coerced to "warn" at gate time ' +
            'per D-03 (layered Stop gate): judgment checks never block in v1. ' +
            'The doctor does not rewrite your config; this is an informational report only.'
        });
      }

      // ---- 9a. Config clamp notice (claim_coverage routine_mode) -------------
      // ADR-0031 (claim risk field): a routine_mode stricter than the check's own mode is clamped
      // to that mode at gate time, because tiering only softens. Same READ-ONLY semantics as the
      // two coercion notices: the doctor reports and never rewrites config.json.
      if (ccCheck && ccCheck.routine_mode === 'block' && ccCheck.mode === 'warn') {
        notices.push({
          type: 'config-coercion.routine-mode',
          path: SD + '/config.json#gate.checks.claim_coverage.routine_mode',
          message:
            '[ADR-0031 notice] claim_coverage.routine_mode "block" will be clamped to the mode of the check, "warn", at gate time: ' +
            'tiering only softens routine claims, never raises them. ' +
            'The doctor does not rewrite your config; this is an informational report only.'
        });
      }

      // ---- 9b. Config coercion notice (quote_fidelity mode block) -----------
      // Symmetric to the thesis_alignment notice above: same READ-ONLY semantics (the doctor
      // reports, never rewrites config.json), same structural guarantee this mirrors --
      // roadmap row 1.5 (quote fidelity and source packets), not D-03 -- quote_fidelity cannot
      // block until the quote normalization and adjudication policy ships. bin/ns-gate performs
      // the actual coercion at gate time (hooks/lib/gate-engine.mjs).
      if (
        config.gate &&
        config.gate.checks &&
        config.gate.checks.quote_fidelity &&
        config.gate.checks.quote_fidelity.mode === 'block'
      ) {
        notices.push({
          type: 'config-coercion.quote-fidelity',
          path: SD + '/config.json#gate.checks.quote_fidelity.mode',
          message:
            '[roadmap row 1.5 notice] quote_fidelity mode "block" will be coerced to "warn" at gate time ' +
            'per roadmap row 1.5 (quote fidelity requires the normalization and adjudication policy, not yet shipped). ' +
            'The doctor does not rewrite your config; this is an informational report only.'
        });
      }
    }
  }

  // ---- 4. EV grammar validation ---------------------------------------------
  // Sections 4 to 7 read the claims element's files, so they run only once claims is adopted:
  // in a shared research/ folder, an evidence-log.md before then is the author's (ADR-0016).
  const ledgerPath = join(root, 'research', 'evidence-log.md');
  let evEntries = [];
  if (adoption.elements.claims && existsSync(ledgerPath)) {
    let ledgerText;
    try {
      ledgerText = readFileSync(ledgerPath, 'utf8');
    } catch {
      ledgerText = null;
    }
    if (ledgerText !== null) {
      evEntries = parseEvidenceLog(ledgerText);
      for (const entry of evEntries) {
        const bad = [];
        // Required field presence (empty is allowed for locator; all others must be present)
        for (const field of EV_REQUIRED_FIELDS) {
          if (field === 'locator') continue; // locator may be blank (empty value)
          const val = entry[field];
          if (val === undefined || val === null || val === '') {
            bad.push('missing required field "' + field + '"');
          }
        }
        // Enum checks
        if (entry.confidence !== undefined && entry.confidence !== '' &&
            !EV_CONFIDENCE_VALID.has(entry.confidence)) {
          bad.push('confidence "' + entry.confidence + '" is not one of: ' +
                   [...EV_CONFIDENCE_VALID].join(', '));
        }
        if (entry.status !== undefined && entry.status !== '' &&
            !EV_STATUS_VALID.has(entry.status)) {
          bad.push('status "' + entry.status + '" is not one of: ' +
                   [...EV_STATUS_VALID].join(', '));
        }
        // ADR-0031 (claim risk field): `risk` is optional, but a value outside the five is a
        // finding. The gate already treats such an entry as unclassified; this tells the author.
        if (entry.risk !== undefined && !RISK_VALUES.has(entry.risk)) {
          bad.push('risk "' + entry.risk + '" is not one of: ' + [...RISK_VALUES].join(', '));
        }
        // Source ID format: must be SRC-nnnn or literal 'none'
        if (entry.source !== undefined && entry.source !== '' &&
            entry.source !== 'none' && !SRC_ID_RE.test(entry.source)) {
          bad.push('source "' + entry.source + '" is not a valid SRC ID (SRC-nnnn) or "none"');
        }
        if (bad.length > 0) {
          findings.push({
            type: 'ev-grammar.malformed-entry',
            path: 'research/evidence-log.md#' + entry.id,
            message: entry.id + ': ' + bad.join('; ')
          });
        }
        // ADR-0031 (claim risk field), Decision 4: only the author marks a claim routine, because
        // that is how its gap stops blocking a book that opts in to tiering. A routine entry whose risk
        // someone else set is reported, so a lowered tier the author did not make is visible. Who set
        // it is `risk-by`, or `added-by` when `risk-by` is absent or blank (ADR-0036, publish readiness
        // and risk-by, Decision 8), so an author can confirm a routine mark on an agent's entry.
        const setter = riskSetterOf(entry);
        if (entry.risk === 'routine' && setter.by !== 'author') {
          findings.push({
            type: 'ev-risk.routine-not-author',
            path: 'research/evidence-log.md#' + entry.id,
            message: entry.id + ': risk is routine but ' + setter.field + ' "' + setter.by +
                     '"; only the author marks a claim routine. If the author chose it, add "- risk-by: author" ' +
                     'to the entry and leave added-by as it is (ADR-0031, claim risk field; ADR-0036, risk-by)'
          });
        }
      }
    }
  }

  // ---- 5. SRC grammar validation -------------------------------------------
  const sourcesPath = join(root, 'research', 'sources.md');
  let srcEntries = [];
  if (adoption.elements.claims && existsSync(sourcesPath)) {
    let sourcesText;
    try {
      sourcesText = readFileSync(sourcesPath, 'utf8');
    } catch {
      sourcesText = null;
    }
    if (sourcesText !== null) {
      srcEntries = parseSources(sourcesText);
      for (const entry of srcEntries) {
        const bad = [];
        if (!entry.type || entry.type === '') {
          bad.push('missing required field "type"');
        } else if (!SRC_TYPE_VALID.has(entry.type)) {
          bad.push('type "' + entry.type + '" is not one of: ' + [...SRC_TYPE_VALID].join(', '));
        }
        const rs = entry['retrieval-status'];
        if (rs !== undefined && rs !== '' && !SRC_RETRIEVAL_VALID.has(rs)) {
          bad.push('retrieval-status "' + rs + '" is not one of: ' + [...SRC_RETRIEVAL_VALID].join(', '));
        }
        if (bad.length > 0) {
          findings.push({
            type: 'src-grammar.malformed-entry',
            path: 'research/sources.md#' + entry.id,
            message: entry.id + ': ' + bad.join('; ')
          });
        }
      }
    }
  }

  // ---- 6. Orphan claim markers ----------------------------------------------
  // Uses claims-engine.mjs scanChapter to find [claim: EV-nnnn] markers that
  // reference EV IDs absent from the ledger (same logic as ns-claims coverage), in prose only
  // (ADR-0016, adopting an existing book), as ns-claims reads it.
  const chaptersName = chaptersDirNameOf(root);
  const proseBoundary = proseBoundaryAt(root);
  const chaptersDir = join(root, chaptersName);
  let chapterFiles = [];
  if (adoption.elements.claims && existsSync(chaptersDir)) {
    try {
      chapterFiles = readdirSync(chaptersDir)
        .filter(f => f.endsWith('.md'))
        .sort();
    } catch {
      chapterFiles = [];
    }
  }

  for (const filename of chapterFiles) {
    const absPath = join(chaptersDir, filename);
    let chText;
    try {
      chText = proseOf(readFileSync(absPath, 'utf8'), proseBoundary);
    } catch {
      continue;
    }
    // scanChapter resolves [claim: EV-nnnn] markers against the ledger.
    // Unresolved markers with reason containing "not found" are orphan references.
    const markers = scanChapter(chText, evEntries);
    for (const m of markers) {
      if (!m.resolved && m.form === 'claim' && m.reason && m.reason.includes('not found')) {
        findings.push({
          type: 'claim-marker.orphan-ev',
          path: chaptersName + '/' + filename + ':' + m.line,
          message: 'chapter ' + filename + ' line ' + m.line + ': [claim: ' + m.id +
                   '] references ' + m.id + ' which is absent from research/evidence-log.md'
        });
      }
    }
  }

  // ---- 7. Orphan SRC references --------------------------------------------
  // Check: SRC IDs referenced in EV entries but absent from sources.md. The computation is
  // shared with the gate's claim_coverage check (ADR-0021, orphan sources in the gate).
  const referencedSrcIds = new Set();
  for (const ev of evEntries) {
    if (ev.source && ev.source !== 'none' && SRC_ID_RE.test(ev.source)) {
      referencedSrcIds.add(ev.source);
    }
  }
  for (const { srcId } of missingSourceRefs(evEntries, srcEntries)) {
    findings.push({
      type: 'src-ref.orphan-referenced',
      path: 'research/sources.md',
      message: 'SRC ID ' + srcId + ' is referenced in research/evidence-log.md but absent from research/sources.md'
    });
  }
  // Check: SRC IDs defined in sources.md but referenced by no EV entry
  for (const src of srcEntries) {
    if (!referencedSrcIds.has(src.id)) {
      findings.push({
        type: 'src-ref.orphan-defined',
        path: 'research/sources.md#' + src.id,
        message: 'SRC ID ' + src.id + ' is defined in research/sources.md but referenced by no evidence entry'
      });
    }
  }

  // ---- 8. Word-count coherence (shared with gate-engine.mjs via export) ----
  // [TSK-029b (state-coherence gate check) 2026-07-18: extracted to checkWordCountCoherence
  //  above; gate-engine.mjs imports and calls the same export. One implementation, two callers.]
  for (const f of checkWordCountCoherence(root)) {
    findings.push(f);
  }

  // ---- 10. Snapshot naming conformance ------------------------------------
  const snapshotDir = join(stateDirOf(root), 'snapshots');
  if (existsSync(snapshotDir)) {
    let snapshotFiles;
    try {
      snapshotFiles = readdirSync(snapshotDir);
    } catch {
      snapshotFiles = [];
    }
    for (const fname of snapshotFiles) {
      // Skip .gitkeep and other housekeeping files
      if (fname.startsWith('.')) continue;
      if (!SNAPSHOT_NAME_RE.test(fname)) {
        findings.push({
          type: 'snapshot.bad-name',
          path: SD + '/snapshots/' + fname,
          message: 'snapshot file "' + fname + '" does not match naming convention ' +
                   '<slug>.<YYYYMMDDTHHMMSS[mmm]Z>[-N].md'
        });
      }
    }
  }

  // ---- 11. Style profile structure and baseline consistency ---------------
  // Only once style is adopted: before then, context/style-profile.md is not the plugin's.
  if (adoption.elements.style) checkStyleProfile(root, config, findings, notices);

  // ---- 12. ai-use-log coverage and uncovered writing windows ---------------
  checkAiUseLogCoverage(root, findings, notices);

  // ---- 13. Provenance records that cannot be read (ADR-0032, ADR-0034) -----
  // Only an unparseable record, or one whose version is not 1, is a finding. A book whose
  // records parse, or that has no provenance folder, prints exactly what it printed before.
  // The rest of the record is read through `ns-doctor --provenance`.
  findings.push(...unreadableRecordFindings(root));

  // ---- 14. Permissions log grammar (ADR-0032, provenance and attestations, Decision 5) ----
  // research/permissions.md belongs to the claims element, like the evidence log, so it is read
  // only once claims is adopted. The check is grammar only: whether an item needs permission is the
  // author's legal judgment, which the plugin never makes. It does not test who set a clearing
  // status, because `added-by` records who logged an entry, not who last changed its status.
  if (adoption.elements.claims) findings.push(...permissionsFindings(root));

  // ---- 15. Decision-log kinds (ADR-0032, provenance and attestations, Decision 4) ----
  // context/decisions.md belongs to the brief element. An unknown kind confers nothing, and a
  // compliance kind that names a chapter would read as a final-pass attestation to an older plugin
  // whose parser drops `kind`, so both are reported. An untyped entry is never a finding here.
  if (adoption.elements.brief) findings.push(...decisionKindFindings(root, chaptersDir));

  return { findings, notices };
}

/**
 * Findings for the optional `kind` on context/decisions.md entries: a kind outside the five, and a
 * compliance kind (`disclosure-stance`, `permissions-reviewed`, `sensitivity-reviewed`) whose
 * `links` name a chapter slug, matched as the promotion ceremony matches it (linksNameChapter).
 *
 * @param {string} root - book root
 * @param {string} chaptersDir - absolute path of the book's chapters folder
 * @returns {object[]} findings of type decision-kind.unknown and decision-kind.compliance-names-chapter
 */
export function decisionKindFindings(root, chaptersDir) {
  const entries = decisionEntriesAt(root);
  if (entries.length === 0) return [];
  let slugs = [];
  try {
    slugs = readdirSync(chaptersDir).filter(f => f.endsWith('.md')).map(f => f.slice(0, -3)).sort();
  } catch {
    slugs = [];
  }
  const out = [];
  for (const entry of entries) {
    if (entry.kind == null) continue;
    const where = 'context/decisions.md#' + entry.date + ' - ' + entry.label;
    const name = 'entry "' + entry.date + ' - ' + entry.label + '"';
    if (!DECISION_KINDS.has(entry.kind)) {
      out.push({
        type: 'decision-kind.unknown',
        path: where,
        message: name + ': kind "' + entry.kind + '" is not one of: ' + [...DECISION_KINDS].join(', ') +
                 '; an unknown kind confers nothing (ADR-0032, provenance and attestations)'
      });
      continue;
    }
    if (COMPLIANCE_KINDS.has(entry.kind)) {
      const named = slugs.filter(slug => linksNameChapter(entry.links, slug));
      if (named.length > 0) {
        out.push({
          type: 'decision-kind.compliance-names-chapter',
          path: where,
          message: name + ': kind "' + entry.kind + '" is book-level but links name chapter ' +
                   named.map(x => '"' + x + '"').join(', ') + '; link the book-level file it attests instead ' +
                   '(ADR-0032, provenance and attestations)'
        });
      }
    }
  }
  return out;
}

/**
 * Grammar findings for research/permissions.md: a missing `item`, `type` or `status`, a status
 * outside the four values, a `not-required` entry with no `reason`, and an `evidence` item that is
 * not an EV ID. A missing or unreadable file has no findings.
 *
 * @param {string} root - book root
 * @returns {object[]} findings of type perm-grammar.malformed-entry
 */
export function permissionsFindings(root) {
  const logPath = join(root, 'research', 'permissions.md');
  if (!existsSync(logPath)) return [];
  let text;
  try {
    text = readFileSync(logPath, 'utf8');
  } catch {
    return [];
  }
  const out = [];
  for (const entry of parsePermissionsLog(text)) {
    const bad = [];
    for (const field of ['item', 'type', 'status']) {
      if (entry[field] === undefined || entry[field] === '') bad.push('missing required field "' + field + '"');
    }
    if (entry.status !== undefined && entry.status !== '' && !PERMISSION_STATUSES.has(entry.status)) {
      bad.push('status "' + entry.status + '" is not one of: ' + [...PERMISSION_STATUSES].join(', '));
    }
    if (entry.status === 'not-required' && (entry.reason === undefined || entry.reason === '')) {
      bad.push('status is not-required but "reason" is missing; only a reason from the author clears an item without a grant');
    }
    if (typeof entry.evidence === 'string' && entry.evidence !== '') {
      for (const item of entry.evidence.split(',').map(x => x.trim())) {
        if (!EV_ID_RE.test(item)) bad.push('evidence "' + item + '" is not an EV ID (EV-nnnn)');
      }
    }
    if (bad.length > 0) {
      out.push({
        type: 'perm-grammar.malformed-entry',
        path: 'research/permissions.md#' + entry.id,
        message: entry.id + ': ' + bad.join('; ')
      });
    }
  }
  return out;
}
