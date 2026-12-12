// tests/engines/claim-risk.test.mjs
// what-it-is:   tests for ADR-0031 (claim risk field), the engine half: the optional `risk` field on
//               evidence-log entries and the opt-in `claim_coverage.routine_mode` tiering in the gate
// what-it-does: pins the parser (risk is a known field, after confidence, round-trips byte-faithfully),
//               the one classifier (riskOf: five closed values, anything else is unclassified), and the
//               gate's rules on a sample-book clone: without the key nothing changes; with it, open claims
//               on `routine` entries take routine_mode and every other open claim keeps mode; the verdict
//               is the more severe of the two; routine_mode is clamped to mode and never raises; the top-level
//               cap still applies; the settings file never reaches the key
// why:          the record's safety rests on "missing means unclassified, and unclassified changes nothing",
//               so each way an open claim can be unclassified is pinned on its own
// mutation proof (ADR-0031, Consequences): a riskOf that reads a missing value as `routine` turns
//               "a missing risk is unclassified" red; dropping the clamp turns "routine_mode is clamped"
//               red; tiering without the key turns "no key, no change" red
// runner:       node --test "tests/engines/*.test.mjs"

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync, cpSync, mkdtempSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import { writeSyntheticV5Baseline } from '../lib/synthetic-v5-baseline.mjs';
import { runGate } from '../../hooks/lib/gate-engine.mjs';
import { parseEvidenceLog, serializeEvidenceLog, riskOf, RISK_VALUES } from '../../hooks/lib/ledger.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const GOLDEN = join(__dirname, '..', '..', 'examples', 'sample-book');
const SLUG = '03-tiering';

// ---- Fixture helpers -------------------------------------------------------------------

function clone() {
  const base = join(os.tmpdir(), 'ns-claim-risk-test');
  mkdirSync(base, { recursive: true });
  const tmp = mkdtempSync(base + '/clone-');
  cpSync(GOLDEN, tmp, { recursive: true });
  writeSyntheticV5Baseline(tmp);
  return tmp;
}

function withClone(fn) {
  const tmp = clone();
  try {
    return fn(tmp);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** One pending evidence entry; `risk` is written only when given (undefined = no field). */
function evBlock(id, handle, { risk, addedBy = 'author' } = {}) {
  const lines = [
    '### ' + id + ' (' + handle + ')',
    '- claim: A claim about ' + handle + '.',
    '- source: none',
    '- locator:',
    '- confidence: low',
  ];
  if (risk !== undefined) lines.push('- risk: ' + risk);
  lines.push('- status: pending', '- added-by: ' + addedBy, '- date: 2026-12-12');
  return lines.join('\n');
}

/** Appends entries to the clone's ledger and writes chapter 03 with one marker line per entry. */
function plant(tmp, entries, extraLines = []) {
  const ledgerPath = join(tmp, 'research', 'evidence-log.md');
  const ledger = readFileSync(ledgerPath, 'utf8').replace(/\s*$/, '\n');
  writeFileSync(ledgerPath, ledger + '\n' + entries.map(e => evBlock(e.id, e.handle, e)).join('\n\n') + '\n', 'utf8');
  const body = ['# Tiering', ''];
  for (const e of entries) body.push('A sentence about ' + e.handle + '. [claim: ' + e.id + ']', '');
  for (const l of extraLines) body.push(l, '');
  writeFileSync(join(tmp, 'chapters', SLUG + '.md'), body.join('\n'), 'utf8');
}

/** Sets claim_coverage's mode (and routine_mode when given) and the top-level gate.mode. */
function setModes(tmp, { top = 'block', mode = 'block', routine } = {}) {
  const configPath = join(tmp, '_nonfiction-studio', 'config.json');
  const config = JSON.parse(readFileSync(configPath, 'utf8'));
  config.gate.mode = top;
  const cc = { enabled: true, mode };
  if (routine !== undefined) cc.routine_mode = routine;
  config.gate.checks.claim_coverage = cc;
  writeFileSync(configPath, JSON.stringify(config, null, 2) + '\n', 'utf8');
}

function gateOn(tmp) {
  const result = runGate(tmp, { checkSubset: ['claims'], chapterSlug: SLUG, stderrFn: () => {} });
  assert.ok(result.report, 'the gate produced a report');
  const entry = result.report.checks.find(c => c.check === 'claim_coverage');
  assert.ok(entry, 'the report has a claim_coverage entry');
  return { entry, exitCode: result.exitCode, coercionNotice: result.coercionNotice };
}

// The OPP-D08 success fixture: one unsourced allegation about a named person, four unsourced trivia claims.
const ALLEGATION_AND_TRIVIA = [
  { id: 'EV-0011', handle: 'allegation', risk: 'named-living-person', addedBy: 'research-librarian' },
  { id: 'EV-0012', handle: 'trivia one', risk: 'routine' },
  { id: 'EV-0013', handle: 'trivia two', risk: 'routine' },
  { id: 'EV-0014', handle: 'trivia three', risk: 'routine' },
  { id: 'EV-0015', handle: 'trivia four', risk: 'routine' },
];
const TRIVIA_ONLY = ALLEGATION_AND_TRIVIA.slice(1);

// ---- Parser and classifier ---------------------------------------------------------------

test('ADR-0031: risk is a known evidence-log field and round-trips byte-faithfully', () => {
  const text = evBlock('EV-0001', 'one', { risk: 'contested-science' }) + '\n\n' + evBlock('EV-0002', 'two');
  const entries = parseEvidenceLog(text);
  assert.strictEqual(entries[0].risk, 'contested-science');
  assert.ok(!('risk' in entries[0].extra), 'risk no longer lands in extra');
  assert.strictEqual(entries[1].risk, undefined, 'an entry without the field has no risk');
  assert.strictEqual(serializeEvidenceLog(entries), text);
});

test('ADR-0031: a programmatic entry writes risk after confidence', () => {
  const out = serializeEvidenceLog([{
    id: 'EV-0009', handle: 'new', claim: 'c', source: 'none', locator: '', confidence: 'low',
    risk: 'quoted-material', status: 'pending', 'added-by': 'research-librarian', date: '2026-12-12', extra: {}
  }]);
  const keys = out.split('\n').slice(1).map(l => l.slice(2).split(':')[0]);
  assert.deepStrictEqual(keys, ['claim', 'source', 'locator', 'confidence', 'risk', 'status', 'added-by', 'date']);
});

test('ADR-0031: the five values, in the record\'s order', () => {
  assert.deepStrictEqual([...RISK_VALUES],
    ['routine', 'named-living-person', 'legal-medical-financial', 'contested-science', 'quoted-material']);
});

test('ADR-0031: riskOf returns a valid value and null for everything else (mutation proof: missing is never routine)', () => {
  for (const v of RISK_VALUES) assert.strictEqual(riskOf({ risk: v }), v);
  assert.strictEqual(riskOf({}), null, 'a missing value is unclassified');
  assert.strictEqual(riskOf({ risk: '' }), null, 'an empty value is unclassified');
  assert.strictEqual(riskOf({ risk: 'Routine' }), null, 'values are case-sensitive');
  assert.strictEqual(riskOf({ risk: 'routine ' }), null, 'a value with a trailing space is not a value');
  assert.strictEqual(riskOf({ risk: 'trivial' }), null, 'an unknown value is unclassified');
  assert.strictEqual(riskOf(null), null);
  assert.strictEqual(riskOf(undefined), null);
});

// ---- Without the key, nothing changes ------------------------------------------------------

test('ADR-0031: without routine_mode, risk values change nothing (no key, no change)', () => {
  const withRisk = withClone(tmp => {
    plant(tmp, ALLEGATION_AND_TRIVIA);
    setModes(tmp, { top: 'block', mode: 'block' });
    return gateOn(tmp);
  });
  const withoutRisk = withClone(tmp => {
    plant(tmp, ALLEGATION_AND_TRIVIA.map(e => Object.assign({}, e, { risk: undefined })));
    setModes(tmp, { top: 'block', mode: 'block' });
    return gateOn(tmp);
  });
  assert.deepStrictEqual(withRisk.entry, withoutRisk.entry);
  assert.strictEqual(withRisk.exitCode, withoutRisk.exitCode);
  assert.strictEqual(withRisk.entry.verdict, 'block');
  assert.doesNotMatch(withRisk.entry.detail, /routine/, 'detail: ' + withRisk.entry.detail);
});

// ---- With the key: OPP-D08's success test ------------------------------------------------------

test('ADR-0031: with routine_mode warn, the gate blocks on the allegation only and names the split', () => {
  withClone(tmp => {
    plant(tmp, ALLEGATION_AND_TRIVIA);
    setModes(tmp, { top: 'block', mode: 'block', routine: 'warn' });
    const { entry, exitCode } = gateOn(tmp);
    assert.strictEqual(entry.verdict, 'block', 'detail: ' + entry.detail);
    assert.strictEqual(exitCode, 1);
    assert.match(entry.detail, /1 open claim\(s\) at block \(named-living-person\)/, 'detail: ' + entry.detail);
    assert.match(entry.detail, /4 open routine claim\(s\) at warn/, 'detail: ' + entry.detail);
    assert.match(entry.detail, /claim_coverage\.claim/, 'the signal token stays');
    assert.strictEqual(entry.evidence.length, 5, 'every open claim keeps its anchor: ' + JSON.stringify(entry.evidence));
  });
});

test('ADR-0031: with routine_mode warn and only routine claims open, the entry warns and the gate passes', () => {
  withClone(tmp => {
    plant(tmp, TRIVIA_ONLY);
    setModes(tmp, { top: 'block', mode: 'block', routine: 'warn' });
    const { entry, exitCode } = gateOn(tmp);
    assert.strictEqual(entry.verdict, 'warn', 'detail: ' + entry.detail);
    assert.strictEqual(exitCode, 0);
    assert.match(entry.detail, /4 open routine claim\(s\) at warn/, 'detail: ' + entry.detail);
  });
});

// ---- Unclassified stays at mode, each way ---------------------------------------------------------

test('ADR-0031: a missing risk is unclassified and keeps mode under tiering (mutation proof: missing read as routine)', () => {
  withClone(tmp => {
    plant(tmp, [{ id: 'EV-0011', handle: 'no risk field' }]);
    setModes(tmp, { top: 'block', mode: 'block', routine: 'warn' });
    const { entry, exitCode } = gateOn(tmp);
    assert.strictEqual(entry.verdict, 'block', 'detail: ' + entry.detail);
    assert.strictEqual(exitCode, 1);
    assert.match(entry.detail, /1 open claim\(s\) at block \(unclassified\)/, 'detail: ' + entry.detail);
  });
});

test('ADR-0031: an invalid risk value is unclassified and keeps mode under tiering', () => {
  withClone(tmp => {
    plant(tmp, [{ id: 'EV-0011', handle: 'bad value', risk: 'trivial' }]);
    setModes(tmp, { top: 'block', mode: 'block', routine: 'warn' });
    assert.strictEqual(gateOn(tmp).entry.verdict, 'block');
  });
});

test('ADR-0031: an [UNVERIFIED] tag, an orphan [SOURCE-UNVERIFIABLE] and a marker with no entry keep mode', () => {
  for (const line of ['An untagged figure. [UNVERIFIED]', 'A dead link. [SOURCE-UNVERIFIABLE]', 'A lost entry. [claim: EV-0999]']) {
    withClone(tmp => {
      plant(tmp, TRIVIA_ONLY, [line]);
      setModes(tmp, { top: 'block', mode: 'block', routine: 'warn' });
      const { entry } = gateOn(tmp);
      assert.strictEqual(entry.verdict, 'block', line + ' -> detail: ' + entry.detail);
      assert.match(entry.detail, /1 open claim\(s\) at block \(unclassified\)/, line + ' -> detail: ' + entry.detail);
    });
  }
});

// ---- Tiering only softens ------------------------------------------------------------------------

test('ADR-0031: routine_mode stricter than mode is clamped to mode, with a notice (mutation proof: the clamp)', () => {
  withClone(tmp => {
    plant(tmp, TRIVIA_ONLY);
    setModes(tmp, { top: 'block', mode: 'warn', routine: 'block' });
    const { entry, exitCode, coercionNotice } = gateOn(tmp);
    assert.strictEqual(entry.verdict, 'warn', 'detail: ' + entry.detail);
    assert.strictEqual(exitCode, 0);
    assert.match(entry.detail, /4 open routine claim\(s\) at warn/, 'detail: ' + entry.detail);
    assert.match(coercionNotice || '', /routine_mode/, 'notice: ' + coercionNotice);
  });
});

test('ADR-0031: tiering never lifts the top-level cap', () => {
  withClone(tmp => {
    plant(tmp, ALLEGATION_AND_TRIVIA);
    setModes(tmp, { top: 'warn', mode: 'block', routine: 'warn' });
    const { entry, exitCode } = gateOn(tmp);
    assert.strictEqual(entry.verdict, 'block', 'the entry still says block');
    assert.strictEqual(exitCode, 0, 'the top-level warn cap still holds the exit code');
  });
});

test('ADR-0031: a routine_mode other than warn or block is ignored with a notice, and nothing is tiered', () => {
  for (const routine of ['off', 'banana', 1, null]) {
    withClone(tmp => {
      plant(tmp, TRIVIA_ONLY);
      setModes(tmp, { top: 'block', mode: 'block', routine });
      const { entry, coercionNotice } = gateOn(tmp);
      assert.strictEqual(entry.verdict, 'block', JSON.stringify(routine) + ' -> detail: ' + entry.detail);
      assert.doesNotMatch(entry.detail, /routine/, JSON.stringify(routine) + ' -> detail: ' + entry.detail);
      assert.match(coercionNotice || '', /routine_mode/, JSON.stringify(routine) + ' -> notice: ' + coercionNotice);
    });
  }
});

// ---- The settings file does not reach the key ----------------------------------------------------

test('ADR-0031: a routine_mode in the settings file is ignored', () => {
  withClone(tmp => {
    plant(tmp, TRIVIA_ONLY);
    setModes(tmp, { top: 'block', mode: 'block' });
    mkdirSync(join(tmp, '.claude'), { recursive: true });
    writeFileSync(join(tmp, '.claude', 'nonfiction-studio.local.md'), [
      '---',
      'routine_mode: warn',
      'claim_coverage:',
      '  routine_mode: warn',
      'thresholds:',
      '  routine_mode: warn',
      'gate:',
      '  checks:',
      '    claim_coverage:',
      '      routine_mode: warn',
      '---',
      '',
    ].join('\n'), 'utf8');
    const { entry, exitCode } = gateOn(tmp);
    assert.strictEqual(entry.verdict, 'block', 'detail: ' + entry.detail);
    assert.strictEqual(exitCode, 1);
    assert.doesNotMatch(entry.detail, /routine/, 'detail: ' + entry.detail);
  });
});
