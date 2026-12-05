// tests/checks/check-plugin-validate.test.mjs
// what-it-is:   tests for scripts/checks/check-plugin-validate.mjs (ADR-0026, known bin warning in CI)
// what-it-does: proves the judge passes a clean report and the one accepted bin/ warning, and fails
//               every other warning, every error, an unsuccessful report and a non-object report.
//               Mutation proof: emptying ACCEPTED_WARNINGS fails the accepted-warning case; a judge
//               that ignores warnings fails the unknown-warning cases; one that ignores errors fails
//               the error case.
// runner:       node --test "tests/checks/*.test.mjs"

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { judgeReport, ACCEPTED_WARNINGS } from '../../scripts/checks/check-plugin-validate.mjs';

const BIN_WARNING =
  'bin: claude.ai refuses a plugin with files in its bin/ folder, though Claude Code loads it. ' +
  'To publish there, move the files to another folder and run them by path.';

function report(contents, extra = {}) {
  return Object.assign({
    success: true,
    manifest: { file: '.claude-plugin/marketplace.json', errors: [], warnings: [], notes: [] },
    contents,
  }, extra);
}

const clean = { file: 'settings.json', errors: [], warnings: [], notes: ['subagentStatusLine is deprecated'] };

test('a clean report passes, and notes never fail it', () => {
  assert.deepStrictEqual(judgeReport(report([clean])), { ok: true, problems: [], accepted: [] });
});

test('the known bin/ warning is accepted, as a string or as an object', () => {
  for (const w of [BIN_WARNING, { message: BIN_WARNING, code: 'X' }]) {
    const r = judgeReport(report([clean, { file: 'bin', errors: [], warnings: [w] }]));
    assert.strictEqual(r.ok, true, JSON.stringify(r));
    assert.deepStrictEqual(r.accepted, ['bin-folder-refused-by-claude-ai (bin)']);
  }
});

test('any other warning fails, in contents or in the manifest', () => {
  const r1 = judgeReport(report([{ file: 'skills', errors: [], warnings: ['Unrecognized field: foo'] }]));
  assert.strictEqual(r1.ok, false);
  assert.match(r1.problems[0], /Unrecognized field: foo/);
  const r2 = judgeReport(report([clean], {
    manifest: { file: 'm', errors: [], warnings: [{ message: 'missing metadata' }] },
  }));
  assert.strictEqual(r2.ok, false);
  assert.match(r2.problems[0], /missing metadata/);
});

test('a warning beside the accepted one still fails', () => {
  const r = judgeReport(report([{ file: 'bin', errors: [], warnings: [BIN_WARNING, 'something new'] }]));
  assert.strictEqual(r.ok, false);
  assert.deepStrictEqual(r.problems, ['warning in bin: something new']);
});

test('an error fails, and so does an unsuccessful or malformed report', () => {
  assert.strictEqual(judgeReport(report([{ file: 'x', errors: ['bad manifest'], warnings: [] }], { success: false })).ok, false);
  assert.strictEqual(judgeReport(report([{ file: 'x', errors: ['bad manifest'], warnings: [] }])).ok, false);
  assert.strictEqual(judgeReport(report([clean], { success: false })).ok, false);
  assert.strictEqual(judgeReport(null).ok, false);
});

test('every accepted warning names the condition that removes it', () => {
  assert.ok(ACCEPTED_WARNINGS.length >= 1);
  for (const rule of ACCEPTED_WARNINGS) assert.ok(rule.id && rule.pattern && rule.liftsWhen, JSON.stringify(rule));
});
