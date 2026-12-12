// tests/checks/disclosure-provenance-column.test.mjs
// what-it-is:   text-contract test for the provenance column in the nfs-disclosure-report skill
//               (ADR-0032, provenance and attestations, Decision 1 and Consequences)
// what-it-does: reads skills/nfs-disclosure-report/SKILL.md and checks the four promises the
//               column rests on: the skill reads the record only through the read-only
//               `ns-doctor --provenance` summary, shows the column only when the record exists,
//               never lets a measured share change a proposal or confirm a category, and carries
//               the summary's proxy caveat into the written report
// runner:       node --test "tests/checks/*.test.mjs"

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const REPO_ROOT = resolve(__dirname, '..', '..');
const SKILL = readFileSync(join(REPO_ROOT, 'skills', 'nfs-disclosure-report', 'SKILL.md'), 'utf8');

/** The text of one `## Step N` section, up to the next `---` rule. */
function step(n) {
  const start = SKILL.indexOf('## Step ' + n + ' ');
  assert.ok(start >= 0, 'Step ' + n + ' exists');
  const end = SKILL.indexOf('\n---', start);
  return SKILL.slice(start, end < 0 ? undefined : end);
}

test('the skill reads the record only through the read-only ns-doctor --provenance summary', () => {
  assert.match(step(2), /node "<plugin-root>\/bin\/ns-doctor" --provenance --project=\. --json/);
  assert.doesNotMatch(SKILL, /provenance\/[^\s`]*\.json/, 'never names a record file directly');
  assert.match(SKILL, /`bin\/ns-doctor --provenance --project=\. --json`/, 'listed among the inputs read');
});

test('the column appears only when the record exists', () => {
  assert.match(step(3), /`folder\.present`/);
  assert.match(step(5), /`folder\.present`/);
});

test('a measured share never changes a proposal and never confirms a category', () => {
  assert.match(SKILL, /never changes a proposal/);
  assert.match(SKILL, /never confirms a category/);
  // The proposal table is still the log's alone.
  assert.match(SKILL, /\| Any `generated` record \| `ai-generated` \|/);
});

test('the proxy caveat is stated to the author and written into the report', () => {
  assert.match(step(3), /`proxy_notice`/);
  assert.match(step(5), /\[proxy_notice\]/);
});

test('the report table carries the measured column beside the proposal', () => {
  assert.match(step(5), /\| Proposed by the log \| Measured provenance \(proxy\) \| Confirmed by the author \|/);
});
