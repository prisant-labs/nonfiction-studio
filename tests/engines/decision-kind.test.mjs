// tests/engines/decision-kind.test.mjs
// what-it-is:   tests for ADR-0032 (provenance and attestations), Decision 4: the optional `kind` on
//               context/decisions.md entries
// what-it-does: pins the parser (kind read, absent or blank kind is untyped), the eligibility rule
//               (only `final-pass` or an untyped legacy entry confers `final`), the claim-free rule (an
//               untyped entry needs the phrase, a `claim-free` entry does not, any other kind never
//               clears), and the doctor's check 15 on sample-book clones (an unknown kind, and a
//               compliance kind whose links name a chapter, are each reported; a typed log that follows
//               the rules, an untyped log, and a book that has not adopted `brief` get no finding)
// why:          before this field, any author entry linking a chapter conferred `final`, so a
//               permissions or sensitivity attestation that named a chapter would promote it (ADR-0027,
//               Decision 6)
// mutation proof: an eligibility rule that ignores kind turns the permissions-reviewed test red; a
//               claim-free rule that still demands the phrase, or that lets other kinds clear, turns the
//               claim-free tests red; a doctor that skips either check turns its test red
// runner:       node --test "tests/engines/*.test.mjs"

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync, cpSync, mkdtempSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import { parseDecisionsLog, isEligibleForFinal, DECISION_KINDS, COMPLIANCE_KINDS } from '../../hooks/lib/status-engine.mjs';
import { isAttestedClaimFree } from '../../hooks/lib/claims-engine.mjs';
import { runChecks } from '../../hooks/lib/doctor-engine.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO = join(__dirname, '..', '..');
const SAMPLE = join(REPO, 'examples', 'sample-book');
const SLUG = '01-listening-before-speaking';

const tmpRoots = [];
function clone() {
  const base = join(os.tmpdir(), 'ns-decision-kind-test');
  mkdirSync(base, { recursive: true });
  const dir = mkdtempSync(base + '/clone-');
  cpSync(SAMPLE, dir, { recursive: true });
  tmpRoots.push(dir);
  return dir;
}
test.after(() => { for (const d of tmpRoots) rmSync(d, { recursive: true, force: true }); });

/** One decision entry; `kind` undefined writes no kind line. */
function entry({ label = 'an attestation', kind, actor = 'author', decision = 'Chapter 01 approved after a full read.', links = 'chapters/' + SLUG + '.md' } = {}) {
  const lines = ['### 2026-12-12 - ' + label, '- actor: ' + actor, '- decision: ' + decision, '- rationale: I read it all.'];
  if (kind !== undefined) lines.push('- kind: ' + kind);
  if (links !== null) lines.push('- links: ' + links);
  return lines.join('\n');
}
function log(...entries) {
  return '# Decision Log\n\n' + entries.join('\n\n') + '\n';
}

// ---- parser and value sets ------------------------------------------------------------------------

test('ADR-0032 D4: the five kinds, and the three compliance kinds, are exactly the record\'s', () => {
  assert.deepEqual([...DECISION_KINDS], ['final-pass', 'claim-free', 'disclosure-stance', 'permissions-reviewed', 'sensitivity-reviewed']);
  assert.deepEqual([...COMPLIANCE_KINDS], ['disclosure-stance', 'permissions-reviewed', 'sensitivity-reviewed']);
});

test('ADR-0032 D4: the parser reads kind; an entry without it, or with a blank one, is untyped (null)', () => {
  const entries = parseDecisionsLog(log(entry({ kind: 'final-pass' }), entry({}), entry({ kind: '' }), entry({ kind: 'Final-Pass' })));
  assert.deepEqual(entries.map(e => e.kind), ['final-pass', null, null, 'Final-Pass']);
});

// ---- isEligibleForFinal -----------------------------------------------------------------------------

test('ADR-0032 D4: an untyped author entry linking the chapter still confers final (legacy books keep working)', () => {
  assert.equal(isEligibleForFinal(SLUG, parseDecisionsLog(log(entry({})))), true);
});

test('ADR-0032 D4: a final-pass entry confers final', () => {
  assert.equal(isEligibleForFinal(SLUG, parseDecisionsLog(log(entry({ kind: 'final-pass' })))), true);
});

test('ADR-0032 D4: a permissions-reviewed entry that links a chapter does NOT confer final', () => {
  const entries = parseDecisionsLog(log(entry({ kind: 'permissions-reviewed', links: 'research/permissions.md, chapters/' + SLUG + '.md' })));
  assert.equal(isEligibleForFinal(SLUG, entries), false);
});

test('ADR-0032 D4: no kind but final-pass confers final, including an unknown or miscased kind', () => {
  for (const kind of ['claim-free', 'disclosure-stance', 'sensitivity-reviewed', 'permissions-reviewed', 'final_pass', 'Final-Pass', 'approved']) {
    assert.equal(isEligibleForFinal(SLUG, parseDecisionsLog(log(entry({ kind })))), false, kind);
  }
});

test('ADR-0032 D4: a final-pass entry from a roster slug still confers nothing', () => {
  assert.equal(isEligibleForFinal(SLUG, parseDecisionsLog(log(entry({ kind: 'final-pass', actor: 'developmental-editor' })))), false);
});

// ---- isAttestedClaimFree ----------------------------------------------------------------------------

test('ADR-0032 D4: an untyped entry clears the unmarked warning only with the phrase (ADR-0020 unchanged)', () => {
  assert.equal(isAttestedClaimFree(SLUG, parseDecisionsLog(log(entry({ decision: 'Chapter 01 makes no factual claims.' })))), true);
  assert.equal(isAttestedClaimFree(SLUG, parseDecisionsLog(log(entry({})))), false);
});

test('ADR-0032 D4: a claim-free entry clears the unmarked warning without the phrase', () => {
  assert.equal(isAttestedClaimFree(SLUG, parseDecisionsLog(log(entry({ kind: 'claim-free', decision: 'Chapter 01 is a personal reflection.' })))), true);
});

test('ADR-0032 D4: a typed entry of any other kind never clears the unmarked warning, phrase or not', () => {
  for (const kind of ['final-pass', 'permissions-reviewed', 'disclosure-stance', 'sensitivity-reviewed', 'unknown-kind']) {
    const entries = parseDecisionsLog(log(entry({ kind, decision: 'Chapter 01 makes no factual claims.' })));
    assert.equal(isAttestedClaimFree(SLUG, entries), false, kind);
  }
});

// ---- doctor check 15 --------------------------------------------------------------------------------

function writeDecisions(root, text) {
  writeFileSync(join(root, 'context', 'decisions.md'), text, 'utf8');
}
function kindFindings(root) {
  return runChecks(root).findings.filter(f => f.type.startsWith('decision-kind'));
}

test('ADR-0032 D4: a typed log that follows the rules, and an untyped log, get no doctor finding', () => {
  const root = clone();
  writeDecisions(root, log(
    entry({ kind: 'final-pass' }),
    entry({ kind: 'claim-free' }),
    entry({ label: 'disclosure confirmed', kind: 'disclosure-stance', links: 'production/disclosure-report.md' }),
    entry({ label: 'permissions reviewed', kind: 'permissions-reviewed', links: 'research/permissions.md' }),
    entry({ label: 'sensitivity reviewed', kind: 'sensitivity-reviewed', links: null }),
    entry({ label: 'legacy' }),
  ));
  assert.deepEqual(kindFindings(root), []);
});

test('ADR-0032 D4: the doctor reports an unknown kind', () => {
  const root = clone();
  writeDecisions(root, log(entry({ label: 'chapter 01 done', kind: 'final_pass' })));
  const f = kindFindings(root);
  assert.equal(f.length, 1);
  assert.equal(f[0].type, 'decision-kind.unknown');
  assert.equal(f[0].path, 'context/decisions.md#2026-12-12 - chapter 01 done');
  assert.match(f[0].message, /kind "final_pass" is not one of: final-pass, claim-free, disclosure-stance, permissions-reviewed, sensitivity-reviewed/);
  assert.match(f[0].message, /confers nothing/);
});

test('ADR-0032 D4: the doctor reports a compliance kind whose links name a chapter', () => {
  const root = clone();
  writeDecisions(root, log(entry({ label: 'permissions reviewed', kind: 'permissions-reviewed', links: 'research/permissions.md, chapters/' + SLUG + '.md' })));
  const f = kindFindings(root);
  assert.equal(f.length, 1);
  assert.equal(f[0].type, 'decision-kind.compliance-names-chapter');
  assert.match(f[0].message, new RegExp('kind "permissions-reviewed" is book-level but links name chapter "' + SLUG + '"'));
});

test('ADR-0032 D4: a final-pass or claim-free entry naming a chapter is not a doctor finding', () => {
  const root = clone();
  writeDecisions(root, log(entry({ kind: 'final-pass' }), entry({ kind: 'claim-free' })));
  assert.deepEqual(kindFindings(root), []);
});

test('ADR-0032 D4: a book that has not adopted brief gets no decision-kind finding', () => {
  const root = clone();
  writeDecisions(root, log(entry({ kind: 'nonsense' })));
  assert.equal(kindFindings(root).length, 1);
  const metaPath = join(root, '_nonfiction-studio', 'meta.json');
  const meta = JSON.parse(readFileSync(metaPath, 'utf8'));
  meta.adoption = {
    date: '2026-12-12',
    elements: { chapters: 'adopted', style: 'adopted', brief: 'not-adopted', structure: 'not-adopted', claims: 'adopted' },
    shared_folders: []
  };
  writeFileSync(metaPath, JSON.stringify(meta, null, 2) + '\n', 'utf8');
  assert.deepEqual(kindFindings(root), []);
});

test('ADR-0032 D4: the sample book prints exactly what it printed before', () => {
  const root = clone();
  assert.deepEqual(kindFindings(root), []);
});
