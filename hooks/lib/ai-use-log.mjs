// hooks/lib/ai-use-log.mjs
// what-it-is:   the one reader of the book's AI-use log, shared by ns-doctor's coverage check
//               (check 12) and its --ai-use summary mode
// what-it-does: readAiUseLog parses <state folder>/ai-use-log.jsonl tolerantly (blank lines
//               skipped, each malformed non-blank line named by its 1-based number);
//               chapterCoverage computes the coverage sentence the doctor prints; and
//               summarizeAiUse groups the records by target file and proposes a disclosure
//               category for each chapter, for the nfs-disclosure-report skill to put to the
//               author
// why:          ADR-0013 (wave 1 exit surfaces) Decision 4 says the disclosure report inherits
//               the doctor's coverage fraction rather than computing it a second time, so both
//               callers read the log through this module. ADR-0030 (disclosure report) records
//               the proposal rule.
// read-only:    nothing in this module writes. Every function reads the log and stats files.

import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { stateDirOf, stateDirNameOf, chaptersDirNameOf } from './bible.mjs';

const LOG_FILE = 'ai-use-log.jsonl';
const SCOPES = ['generated', 'assisted', 'mechanical'];

/**
 * Reads the AI-use log. A missing or unreadable log is `present: false` with no entries.
 *
 * @param {string} root - absolute path to the book root
 * @returns {{ path: string, present: boolean,
 *             entries: Array<{ line: number, record: any }>,
 *             malformed: Array<{ line: number, raw: string }> }}
 */
export function readAiUseLog(root) {
  const path = stateDirNameOf(root) + '/' + LOG_FILE;
  const abs = join(stateDirOf(root), LOG_FILE);
  const result = { path, present: false, entries: [], malformed: [] };
  if (!existsSync(abs)) return result;
  let text;
  try {
    text = readFileSync(abs, 'utf8');
  } catch {
    return result;
  }
  result.present = true;
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (raw.trim() === '') continue;
    try {
      result.entries.push({ line: i + 1, record: JSON.parse(raw) });
    } catch {
      result.malformed.push({ line: i + 1, raw });
    }
  }
  return result;
}

/**
 * A record is usable when it is an object with a targets array and a ts that parses.
 * Returns the ts as epoch ms, or NaN when the record is not usable.
 */
function usableTs(record) {
  if (!record || typeof record !== 'object' || Array.isArray(record) || !Array.isArray(record.targets)) {
    return NaN;
  }
  return typeof record.ts === 'string' ? Date.parse(record.ts) : NaN;
}

function normalizeTarget(target) {
  return target.split('\\').join('/');
}

function listChapterFiles(root, chaptersName) {
  const dir = join(root, chaptersName);
  if (!existsSync(dir)) return [];
  try {
    return readdirSync(dir).filter((f) => f.endsWith('.md')).sort();
  } catch {
    return [];
  }
}

/**
 * The doctor's coverage computation: for each chapter file on disk, the newest usable record
 * that names it. `covered` counts chapters with at least one such record (by presence, not
 * recency), and `message` is the sentence the doctor prints.
 *
 * @param {string} root - absolute path to the book root
 * @param {ReturnType<typeof readAiUseLog>} log
 */
export function chapterCoverage(root, log) {
  const chaptersName = chaptersDirNameOf(root);
  const chapterFiles = listChapterFiles(root, chaptersName);
  const newestTs = new Map();
  for (const f of chapterFiles) newestTs.set(chaptersName + '/' + f, -Infinity);
  for (const { record } of log.entries) {
    const tsMs = usableTs(record);
    if (Number.isNaN(tsMs)) continue;
    for (const target of record.targets) {
      if (typeof target !== 'string') continue;
      const rel = normalizeTarget(target);
      if (!newestTs.has(rel)) continue;
      if (tsMs > newestTs.get(rel)) newestTs.set(rel, tsMs);
    }
  }
  let covered = 0;
  for (const ts of newestTs.values()) if (ts !== -Infinity) covered++;
  return {
    chaptersName,
    chapterFiles,
    newestTs,
    covered,
    total: chapterFiles.length,
    message: 'ai-use-log covers ' + covered + ' of ' + chapterFiles.length + ' chapters with writes'
  };
}

/**
 * The category a file's records support. Any `generated` record proposes ai-generated,
 * because Amazon KDP counts AI-generated text as AI-generated even after substantial human
 * edits. This is a proposal only: the author confirms or corrects it (ADR-0027, roster
 * refresh, Decision 6), and a chapter with no record is `no-record`, never "no AI use".
 *
 * @param {{ generated: number, assisted: number, mechanical: number }} scopes
 * @returns {'ai-generated' | 'ai-assisted' | 'mechanical-only' | 'no-record'}
 */
export function proposeCategory(scopes) {
  if (scopes.generated > 0) return 'ai-generated';
  if (scopes.assisted > 0) return 'ai-assisted';
  if (scopes.mechanical > 0) return 'mechanical-only';
  return 'no-record';
}

function emptyTally() {
  return {
    records: 0,
    scopes: { generated: 0, assisted: 0, mechanical: 0, other: 0 },
    agents: new Set(),
    surfaces: new Set(),
    firstMs: Infinity,
    firstTs: null,
    lastMs: -Infinity,
    lastTs: null
  };
}

function finishTally(path, t) {
  return {
    path,
    records: t.records,
    scopes: { ...t.scopes },
    agents: [...t.agents].sort(),
    surfaces: [...t.surfaces].sort(),
    first_ts: t.firstTs,
    last_ts: t.lastTs,
    proposed: proposeCategory(t.scopes)
  };
}

/**
 * Groups the AI-use log by target file. Deterministic for a fixed tree and fixed file
 * modification times: every list is sorted by code point, and no wall-clock value is read.
 *
 * @param {string} root - absolute path to the book root
 */
export function summarizeAiUse(root) {
  const log = readAiUseLog(root);
  const coverage = chapterCoverage(root, log);
  const tallies = new Map();
  let unusable = 0;
  let untargeted = 0;

  for (const { record } of log.entries) {
    const tsMs = usableTs(record);
    if (Number.isNaN(tsMs)) {
      unusable++;
      continue;
    }
    const targets = [...new Set(record.targets.filter((t) => typeof t === 'string').map(normalizeTarget))];
    if (targets.length === 0) {
      untargeted++;
      continue;
    }
    for (const rel of targets) {
      if (!tallies.has(rel)) tallies.set(rel, emptyTally());
      const t = tallies.get(rel);
      t.records++;
      if (SCOPES.includes(record.scope)) t.scopes[record.scope]++;
      else t.scopes.other++;
      if (typeof record.agent === 'string') t.agents.add(record.agent);
      if (typeof record.surface === 'string') t.surfaces.add(record.surface);
      if (tsMs < t.firstMs) {
        t.firstMs = tsMs;
        t.firstTs = record.ts;
      }
      if (tsMs > t.lastMs) {
        t.lastMs = tsMs;
        t.lastTs = record.ts;
      }
    }
  }

  const chapters = coverage.chapterFiles.map((f) => {
    const rel = coverage.chaptersName + '/' + f;
    const entry = finishTally(rel, tallies.get(rel) || emptyTally());
    let modifiedAfter = true;
    const newest = coverage.newestTs.get(rel);
    if (newest !== -Infinity) {
      try {
        modifiedAfter = statSync(join(root, coverage.chaptersName, f)).mtimeMs > newest;
      } catch {
        modifiedAfter = false;
      }
    }
    entry.modified_after_last_record = modifiedAfter;
    return entry;
  });

  const chapterPaths = new Set(chapters.map((c) => c.path));
  const otherTargets = [...tallies.keys()]
    .filter((rel) => !chapterPaths.has(rel))
    .sort()
    .map((rel) => {
      const entry = finishTally(rel, tallies.get(rel));
      entry.on_disk = existsSync(join(root, rel));
      entry.in_chapters_folder = rel.startsWith(coverage.chaptersName + '/');
      return entry;
    });

  return {
    check: 'ai-use',
    log: {
      path: log.path,
      present: log.present,
      records: log.entries.length,
      malformed_lines: log.malformed.map((m) => m.line),
      unusable_records: unusable,
      untargeted_records: untargeted
    },
    coverage: { covered: coverage.covered, total: coverage.total, message: coverage.message },
    chapters,
    other_targets: otherTargets
  };
}
