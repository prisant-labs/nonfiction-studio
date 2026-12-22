// tests/engines/publish-readiness.test.mjs
// what-it-is:   tests for `ns-doctor --publish-readiness` and hooks/lib/publish-readiness.mjs (ADR-0036,
//               publish readiness and risk-by)
// what-it-does: runs the real bin/ns-doctor on sample-book clones with planted decisions entries, a
//               disclosure report, a permissions log and evidence entries, and pins each section's
//               state and reasons: the disclosure stance (Decision 4, date-only staleness), the
//               permissions inventory (Decision 2, review is not clearance; Decision 5, unlinked quoted
//               material is a hint; no log is not cleared), the sensitivity review (Decision 6) and the
//               final pass (Decision 3). Also pins which entries count as attestations, the adoption
//               gates, byte-identical JSON and text, code-point order, exit codes, and that the mode
//               writes nothing.
// why:          the nfs-publish-readiness skill presents these facts to the author and writes nothing
//               the mode did not compute
// mutation proof: an agent-authored entry counting as an attestation; an attestation clearing the
//               permissions section despite a `needed` entry; the unlinked-quotation list changing a
//               state; staleness read from a file time; a missing log cleared by an attestation; a
//               same-day stance read as stale; entries left in file order; a text form that drops a
//               not-required reason; attestations read in a book that has not adopted `brief` - each
//               turns at least one test below red (see the run's mutant log)
// runner:       node --test "tests/engines/*.test.mjs"

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync, cpSync, mkdtempSync, rmSync, utimesSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import os from 'node:os';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO = join(__dirname, '..', '..');
const SAMPLE = join(REPO, 'examples', 'sample-book');
const NS_DOCTOR = join(REPO, 'bin', 'ns-doctor');
const CH1 = '01-listening-before-speaking';
const CH2 = '02-finding-your-network';

const tmpRoots = [];
function clone() {
  const base = join(os.tmpdir(), 'ns-publish-readiness-test');
  mkdirSync(base, { recursive: true });
  const dir = mkdtempSync(base + '/clone-');
  cpSync(SAMPLE, dir, { recursive: true });
  tmpRoots.push(dir);
  return dir;
}
test.after(() => { for (const d of tmpRoots) rmSync(d, { recursive: true, force: true }); });

function run(root, args = []) {
  return spawnSync(process.execPath, [NS_DOCTOR, '--project=' + root, '--publish-readiness', ...args], { encoding: 'utf8' });
}
function summary(root) {
  const r = run(root, ['--json']);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  return JSON.parse(r.stdout);
}

/** Appends decision entries. Each is { date, label, actor, kind, links, rationale }. */
function decide(root, entries) {
  const path = join(root, 'context', 'decisions.md');
  const text = readFileSync(path, 'utf8').replace(/\s*$/, '\n');
  const blocks = entries.map((e) => {
    const lines = ['### ' + e.date + ' - ' + (e.label || 'an attestation'), '- actor: ' + (e.actor || 'author'),
      '- decision: The author attests this section.'];
    if (e.rationale !== false) lines.push('- rationale: ' + (e.rationale || 'The author reviewed it.'));
    lines.push('- links: ' + (e.links || ''));
    if (e.kind) lines.push('- kind: ' + e.kind);
    return lines.join('\n');
  });
  writeFileSync(path, text + '\n' + blocks.join('\n\n') + '\n', 'utf8');
}

function report(root, prepared, { crlf = false } = {}) {
  mkdirSync(join(root, 'production'), { recursive: true });
  let text = '# AI-use disclosure report\n\n' +
    (prepared === null ? 'Drafted by hand.\n' : 'Prepared ' + prepared + ' with /nonfiction-studio:nfs-disclosure-report. The author confirmed every category below in that run.\n') +
    '\n## Draft answers for the publishing platform\n';
  if (crlf) text = text.replace(/\n/g, '\r\n');
  writeFileSync(join(root, 'production', 'disclosure-report.md'), text, 'utf8');
}

function permBlock(id, handle, f) {
  const lines = ['### ' + id + ' (' + handle + ')'];
  for (const [k, v] of Object.entries(f)) lines.push(v === '' ? '- ' + k + ':' : '- ' + k + ': ' + v);
  return lines.join('\n');
}
function permissions(root, blocks) {
  writeFileSync(join(root, 'research', 'permissions.md'), '# Permissions log\n\n' + blocks.join('\n\n') + (blocks.length ? '\n' : ''), 'utf8');
}

function evidence(root, blocks) {
  const path = join(root, 'research', 'evidence-log.md');
  const text = readFileSync(path, 'utf8').replace(/\s*$/, '\n');
  writeFileSync(path, text + '\n' + blocks.join('\n\n') + '\n', 'utf8');
}
function evQuoted(id, handle) {
  return ['### ' + id + ' (' + handle + ')', '- claim: A quotation about ' + handle + '.', '- source: none', '- locator:',
    '- confidence: low', '- risk: quoted-material', '- status: pending', '- added-by: research-librarian', '- date: 2026-12-22'].join('\n');
}

function setProgress(root, statuses) {
  const path = join(root, '_nonfiction-studio', 'progress.json');
  const progress = JSON.parse(readFileSync(path, 'utf8'));
  for (const c of progress.chapters) if (statuses[c.slug]) c.status = statuses[c.slug];
  writeFileSync(path, JSON.stringify(progress, null, 2) + '\n', 'utf8');
}

function adopt(root, elements) {
  const path = join(root, '_nonfiction-studio', 'meta.json');
  const meta = JSON.parse(readFileSync(path, 'utf8'));
  meta.adoption = { date: '2026-12-22', elements, shared_folders: [] };
  writeFileSync(path, JSON.stringify(meta, null, 2) + '\n', 'utf8');
}

const GRANTED = { item: 'Epigraph from a poem', type: 'epigraph', holder: 'The estate', chapters: CH1, evidence: '', status: 'granted', grant: 'email, 2026-12-01', 'added-by': 'author', date: '2026-12-01' };
const NOT_REQUIRED = { item: 'Twelve words from a review', type: 'quotation', chapters: CH2, status: 'not-required', reason: 'Fair use: 12 words | quoted for criticism; see "notes".', 'added-by': 'research-librarian', date: '2026-12-02' };
const NEEDED = { item: 'Song lyric', type: 'lyrics', chapters: CH2, status: 'needed', 'added-by': 'research-librarian', date: '2026-12-03' };

// ---- the bare sample book -------------------------------------------------------------------------

test('AC-1, AC-6: with no attestation and no files, every section is open, and no log is not cleared', () => {
  const s = summary(clone());
  assert.equal(s.check, 'publish-readiness');
  assert.equal(s.ready, false);
  assert.deepEqual(s.open_sections, ['disclosure', 'final_pass', 'permissions', 'sensitivity']);
  assert.deepEqual(s.sections.disclosure.reasons, ['no-attestation', 'no-report']);
  assert.deepEqual(s.sections.permissions.reasons, ['no-attestation', 'no-log']);
  assert.equal(s.sections.permissions.log.present, false);
  assert.deepEqual(s.sections.sensitivity.reasons, ['no-attestation']);
  assert.equal(s.sections.sensitivity.sensitivity_reader, 'not-run');
  assert.deepEqual(s.sections.final_pass.reasons, ['chapters-not-final']);
  assert.deepEqual(s.sections.final_pass.not_final, [CH1, CH2]);
});

// ---- disclosure stance ---------------------------------------------------------------------------

test('Decision 4: a stance dated after the report clears the section, and one dated the same day does too', () => {
  for (const date of ['2026-12-21', '2026-12-20']) {
    const root = clone();
    report(root, '2026-12-20');
    decide(root, [{ date, kind: 'disclosure-stance', links: 'production/disclosure-report.md' }]);
    const d = summary(root).sections.disclosure;
    assert.equal(d.state, 'clear', date + ' ' + JSON.stringify(d));
    assert.equal(d.stale, false);
    assert.deepEqual(d.attestation, { date, label: 'an attestation' });
    assert.equal(d.report.prepared, '2026-12-20');
  }
});

test('Decision 4: a stance dated before the report is stale, and file times never change that', () => {
  const root = clone();
  report(root, '2026-12-20');
  decide(root, [{ date: '2026-12-19', kind: 'disclosure-stance', links: 'production/disclosure-report.md' }]);
  let d = summary(root).sections.disclosure;
  assert.deepEqual(d.reasons, ['attestation-stale']);
  assert.equal(d.stale, true);
  // A checkout stamps files with any time. Neither direction may move the verdict.
  const reportPath = join(root, 'production', 'disclosure-report.md');
  const decisionsPath = join(root, 'context', 'decisions.md');
  utimesSync(reportPath, new Date('2001-01-01T00:00:00Z'), new Date('2001-01-01T00:00:00Z'));
  utimesSync(decisionsPath, new Date('2040-01-01T00:00:00Z'), new Date('2040-01-01T00:00:00Z'));
  d = summary(root).sections.disclosure;
  assert.deepEqual(d.reasons, ['attestation-stale']);

  const fresh = clone();
  report(fresh, '2026-12-20');
  decide(fresh, [{ date: '2026-12-21', kind: 'disclosure-stance', links: 'production/disclosure-report.md' }]);
  utimesSync(join(fresh, 'production', 'disclosure-report.md'), new Date('2040-01-01T00:00:00Z'), new Date('2040-01-01T00:00:00Z'));
  utimesSync(join(fresh, 'context', 'decisions.md'), new Date('2001-01-01T00:00:00Z'), new Date('2001-01-01T00:00:00Z'));
  assert.equal(summary(fresh).sections.disclosure.state, 'clear');
});

test('a report with no Prepared line keeps the section open; a CRLF report reads its date', () => {
  const root = clone();
  report(root, null);
  decide(root, [{ date: '2026-12-21', kind: 'disclosure-stance', links: 'production/disclosure-report.md' }]);
  assert.deepEqual(summary(root).sections.disclosure.reasons, ['report-undated']);

  const crlf = clone();
  report(crlf, '2026-12-20', { crlf: true });
  decide(crlf, [{ date: '2026-12-21', kind: 'disclosure-stance', links: 'production/disclosure-report.md' }]);
  assert.equal(summary(crlf).sections.disclosure.report.prepared, '2026-12-20');
  assert.equal(summary(crlf).sections.disclosure.state, 'clear');
});

// ---- which entries attest ----------------------------------------------------------------------------

test('only an author entry with its required fields and the exact kind attests', () => {
  const root = clone();
  report(root, '2026-12-20');
  decide(root, [
    { date: '2026-12-21', actor: 'fact-checker', kind: 'disclosure-stance', links: 'production/disclosure-report.md' },
    { date: '2026-12-21', kind: 'Disclosure-Stance', links: 'production/disclosure-report.md' },
    { date: '2026-12-21', kind: 'disclosure-stance', rationale: false, links: 'production/disclosure-report.md' },
    { date: '2026-12-21', actor: 'research-librarian', kind: 'sensitivity-reviewed' },
    { date: '2026-12-21', kind: 'final-pass', links: 'chapters/' + CH1 + '.md' },
  ]);
  const s = summary(root);
  assert.equal(s.sections.disclosure.attestation, null);
  assert.deepEqual(s.sections.disclosure.reasons, ['no-attestation']);
  assert.equal(s.sections.sensitivity.attestation, null);
});

test('each section reads only its own kind', () => {
  const root = clone();
  report(root, '2026-12-20');
  permissions(root, []);
  decide(root, [{ date: '2026-12-21', kind: 'sensitivity-reviewed' }]);
  const s = summary(root);
  assert.equal(s.sections.sensitivity.state, 'clear');
  assert.equal(s.sections.disclosure.attestation, null);
  assert.equal(s.sections.permissions.attestation, null);
  assert.deepEqual(s.sections.permissions.reasons, ['no-attestation']);
});

test('the newest of several attestations is the one reported', () => {
  const root = clone();
  decide(root, [
    { date: '2026-12-10', label: 'older review', kind: 'sensitivity-reviewed' },
    { date: '2026-12-15', label: 'newer review', kind: 'sensitivity-reviewed' },
    { date: '2026-12-12', label: 'middle review', kind: 'sensitivity-reviewed' },
  ]);
  const t = summary(root).sections.sensitivity;
  assert.equal(t.state, 'clear');
  assert.deepEqual(t.attestation, { date: '2026-12-15', label: 'newer review' });
});

// ---- permissions ------------------------------------------------------------------------------------

test('Decision 2, AC-3: a needed entry keeps the section open after the author\'s review', () => {
  const root = clone();
  permissions(root, [permBlock('PERM-0001', 'epigraph', GRANTED), permBlock('PERM-0002', 'lyric', NEEDED)]);
  decide(root, [{ date: '2026-12-21', kind: 'permissions-reviewed', links: 'research/permissions.md' }]);
  const m = summary(root).sections.permissions;
  assert.equal(m.state, 'open');
  assert.deepEqual(m.reasons, ['open-entries']);
  assert.deepEqual(m.open_entries, ['PERM-0002']);
  assert.equal(m.attestation.date, '2026-12-21');
});

test('Decision 2: cleared entries plus the review clear the section; without the review it stays open', () => {
  const root = clone();
  permissions(root, [permBlock('PERM-0001', 'epigraph', GRANTED), permBlock('PERM-0002', 'review', NOT_REQUIRED)]);
  assert.deepEqual(summary(root).sections.permissions.reasons, ['no-attestation']);
  decide(root, [{ date: '2026-12-21', kind: 'permissions-reviewed', links: 'research/permissions.md' }]);
  assert.equal(summary(root).sections.permissions.state, 'clear');
});

test('AC-6: no log stays open with the review; a log with no entries clears with it', () => {
  const root = clone();
  decide(root, [{ date: '2026-12-21', kind: 'permissions-reviewed', links: 'research/permissions.md' }]);
  assert.deepEqual(summary(root).sections.permissions.reasons, ['no-log']);
  permissions(root, []);
  const m = summary(root).sections.permissions;
  assert.equal(m.state, 'clear', JSON.stringify(m));
  assert.equal(m.log.present, true);
});

test('a malformed entry keeps the section open, even when its status clears', () => {
  const root = clone();
  const noReason = { ...NOT_REQUIRED };
  delete noReason.reason;
  permissions(root, [permBlock('PERM-0001', 'review', noReason)]);
  decide(root, [{ date: '2026-12-21', kind: 'permissions-reviewed', links: 'research/permissions.md' }]);
  const m = summary(root).sections.permissions;
  assert.deepEqual(m.reasons, ['malformed-entries']);
  assert.deepEqual(m.malformed.map((f) => f.id), ['PERM-0001']);
});

test('Decision 9, AC-4: every entry is listed with added-by, and each not-required reason verbatim', () => {
  const root = clone();
  permissions(root, [permBlock('PERM-0003', 'lyric', NEEDED), permBlock('PERM-0001', 'epigraph', GRANTED), permBlock('PERM-0002', 'review', NOT_REQUIRED)]);
  const m = summary(root).sections.permissions;
  assert.deepEqual(m.entries.map((e) => [e.id, e.status, e.added_by]), [
    ['PERM-0001', 'granted', 'author'],
    ['PERM-0002', 'not-required', 'research-librarian'],
    ['PERM-0003', 'needed', 'research-librarian'],
  ]);
  assert.deepEqual(m.not_required, [{ id: 'PERM-0002', item: NOT_REQUIRED.item, reason: NOT_REQUIRED.reason }]);
  const text = run(root).stdout;
  assert.ok(text.includes('PERM-0002 not-required reason: ' + NOT_REQUIRED.reason + '\n'), text);
  assert.ok(text.includes('PERM-0002 (review) not-required; added-by research-librarian'), text);
});

test('Decision 5: an unlinked quoted-material entry may need an entry, and never changes a state', () => {
  const root = clone();
  permissions(root, [permBlock('PERM-0001', 'epigraph', { ...GRANTED, evidence: 'EV-0051' })]);
  decide(root, [{ date: '2026-12-21', kind: 'permissions-reviewed', links: 'research/permissions.md' }]);
  const before = summary(root).sections.permissions;
  evidence(root, [evQuoted('EV-0052', 'unlinked'), evQuoted('EV-0051', 'linked')]);
  const after = summary(root).sections.permissions;
  assert.deepEqual(after.may_need_entry.map((e) => e.id), ['EV-0052']);
  assert.equal(after.state, before.state);
  assert.deepEqual(after.reasons, before.reasons);
  assert.equal(after.state, 'clear');
  assert.match(run(root).stdout, /EV-0052 \(unlinked\) is quoted-material and no permissions entry links it; it may need an entry/);
});

// ---- sensitivity and final pass ---------------------------------------------------------------------

test('Decision 6: the author\'s review clears sensitivity, and the text says no reader has run', () => {
  const root = clone();
  decide(root, [{ date: '2026-12-21', kind: 'sensitivity-reviewed' }]);
  const t = summary(root).sections.sensitivity;
  assert.equal(t.state, 'clear');
  assert.equal(t.sensitivity_reader, 'not-run');
  assert.match(run(root).stdout, /sensitivity: attested 2026-12-21 \(an attestation\); no sensitivity reader has run/);
});

test('Decision 3: final pass lists chapters not final, says which are eligible, and clears when all are final', () => {
  const root = clone();
  decide(root, [{ date: '2026-12-21', kind: 'final-pass', links: 'chapters/' + CH1 + '.md' }]);
  let f = summary(root).sections.final_pass;
  assert.deepEqual(f.chapters, [
    { slug: CH1, status: 'drafted', eligible: true },
    { slug: CH2, status: 'drafted', eligible: false },
  ]);
  setProgress(root, { [CH1]: 'final', [CH2]: 'final' });
  f = summary(root).sections.final_pass;
  assert.equal(f.state, 'clear');
  assert.deepEqual(f.not_final, []);
});

test('a compliance attestation that names a chapter never makes it eligible', () => {
  const root = clone();
  decide(root, [
    { date: '2026-12-21', kind: 'permissions-reviewed', links: 'research/permissions.md, chapters/' + CH2 + '.md' },
    { date: '2026-12-21', kind: 'sensitivity-reviewed', links: CH2 },
    { date: '2026-12-21', kind: 'disclosure-stance', links: 'production/disclosure-report.md, ' + CH2 },
  ]);
  const f = summary(root).sections.final_pass;
  assert.equal(f.chapters.find((c) => c.slug === CH2).eligible, false);
});

// ---- the whole book ----------------------------------------------------------------------------------

test('every section clear makes the book ready', () => {
  const root = clone();
  report(root, '2026-12-20');
  permissions(root, [permBlock('PERM-0001', 'epigraph', GRANTED)]);
  setProgress(root, { [CH1]: 'final', [CH2]: 'final' });
  decide(root, [
    { date: '2026-12-21', kind: 'disclosure-stance', links: 'production/disclosure-report.md' },
    { date: '2026-12-21', kind: 'permissions-reviewed', links: 'research/permissions.md' },
    { date: '2026-12-21', kind: 'sensitivity-reviewed' },
  ]);
  const s = summary(root);
  assert.deepEqual(s.open_sections, []);
  assert.equal(s.ready, true);
  assert.match(run(root).stdout, /^\[publish-readiness\] ready: yes\n/);
});

test('adoption: without brief no attestation counts; without claims the permissions log is not read', () => {
  const root = clone();
  report(root, '2026-12-20');
  permissions(root, [permBlock('PERM-0001', 'epigraph', GRANTED)]);
  decide(root, [
    { date: '2026-12-21', kind: 'disclosure-stance', links: 'production/disclosure-report.md' },
    { date: '2026-12-21', kind: 'permissions-reviewed', links: 'research/permissions.md' },
    { date: '2026-12-21', kind: 'sensitivity-reviewed' },
  ]);
  adopt(root, { chapters: 'adopted', style: 'adopted', brief: 'not-adopted', structure: 'not-adopted', claims: 'not-adopted' });
  const s = summary(root);
  assert.deepEqual(s.adoption, { brief: false, claims: false });
  assert.deepEqual(s.sections.disclosure.reasons, ['brief-not-adopted']);
  assert.deepEqual(s.sections.sensitivity.reasons, ['brief-not-adopted']);
  assert.deepEqual(s.sections.permissions.reasons, ['brief-not-adopted', 'claims-not-adopted']);
  assert.equal(s.sections.permissions.log.read, false);
  assert.deepEqual(s.sections.permissions.entries, []);
});

test('AC-5: JSON and text are byte-identical across runs, and lists are in code-point order', () => {
  const root = clone();
  permissions(root, [permBlock('PERM-0010', 'b', NEEDED), permBlock('PERM-0002', 'a', GRANTED)]);
  evidence(root, [evQuoted('EV-0061', 'later'), evQuoted('EV-0060', 'earlier')]);
  const a = run(root, ['--json']).stdout;
  const b = run(root, ['--json']).stdout;
  assert.equal(a, b);
  assert.equal(run(root).stdout, run(root).stdout);
  const s = JSON.parse(a);
  assert.deepEqual(s.sections.permissions.entries.map((e) => e.id), ['PERM-0002', 'PERM-0010']);
  assert.deepEqual(s.sections.permissions.may_need_entry.map((e) => e.id), ['EV-0060', 'EV-0061']);
  assert.ok(!/\d{4}-\d{2}-\d{2}T\d{2}:/.test(a), 'no clock value in the output');
});

function treeHash(dir) {
  const h = createHash('sha256');
  const walk = (d) => {
    for (const name of readdirSync(d).sort()) {
      const p = join(d, name);
      if (statSync(p).isDirectory()) walk(p);
      else h.update(relative(dir, p) + '\0' + readFileSync(p).toString('base64') + '\0');
    }
  };
  walk(dir);
  return h.digest('hex');
}

test('the mode writes nothing, exits 0 when sections are open, and exits 2 without a book', () => {
  const root = clone();
  report(root, '2026-12-20');
  permissions(root, [permBlock('PERM-0001', 'lyric', NEEDED)]);
  const before = treeHash(root);
  assert.equal(run(root).status, 0);
  assert.equal(run(root, ['--json']).status, 0);
  assert.equal(treeHash(root), before);
  const empty = mkdtempSync(join(os.tmpdir(), 'ns-publish-readiness-nobook-'));
  tmpRoots.push(empty);
  assert.equal(run(empty, ['--json']).status, 2);
  assert.equal(run(root, ['--html']).status, 2);
});
