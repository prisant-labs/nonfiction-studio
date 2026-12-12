// tests/checks/promise-pass-skill.test.mjs
// what-it-is:   text-contract test for the nfs-promise-pass skill (ADR-0033, promise ledger,
//               Decision 8)
// what-it-does: reads skills/nfs-promise-pass/SKILL.md and pins the promises the skill rests on:
//               it reads the ledger only through the read-only `ns-claims --promises` CLI, proposes
//               entries from two sources only, writes nothing before the author's one answer,
//               numbers new IDs after the highest existing one, appends and never rewrites,
//               inserts an anchor only after a separate confirmation of that insertion, and
//               re-runs the CLI at the end. It also pins the skill's routing from nfs-start and
//               its registration in library.json
// runner:       node --test "tests/checks/*.test.mjs"

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const REPO_ROOT = resolve(__dirname, '..', '..');
const SKILL_PATH = join(REPO_ROOT, 'skills', 'nfs-promise-pass', 'SKILL.md');

assert.ok(existsSync(SKILL_PATH), 'skills/nfs-promise-pass/SKILL.md exists');
const SKILL = readFileSync(SKILL_PATH, 'utf8');

/** The text of one `## Step N` section, up to the next `---` rule. */
function step(n) {
  const start = SKILL.indexOf('## Step ' + n + ' ');
  assert.ok(start >= 0, 'Step ' + n + ' exists');
  const end = SKILL.indexOf('\n---', start);
  return SKILL.slice(start, end < 0 ? undefined : end);
}

test('the skill needs the structure element and names the adoption command when it is missing', () => {
  assert.match(SKILL, /^Elements this skill needs: structure$/m);
  assert.match(SKILL, /\/nonfiction-studio:nfs-adopt structure/);
});

test('the skill reads the ledger only through the read-only ns-claims --promises CLI', () => {
  assert.match(step(2), /node "<plugin-root>\/bin\/ns-claims" --promises --project=\. --json/);
  assert.match(SKILL, /`bin\/ns-claims --promises --project=\. --json`/, 'listed among the inputs read');
  assert.match(SKILL, /no entries yet/, 'a book with no ledger reads as no entries yet');
});

test('entries are proposed from two sources only', () => {
  assert.match(step(3), /`## Promise to the reader`/);
  assert.match(step(3), /`structure\/thesis\.md`/);
  assert.match(step(3), /`\*\*Promise:\*\*`/);
  assert.match(step(3), /`\*\*Payoff:\*\*`/);
  assert.match(step(3), /`structure\/outline\.md`/);
  assert.match(step(3), /from those two sources only/);
});

test('a promise already in the ledger is never proposed again', () => {
  assert.match(step(3), /Never propose a promise that is already in the ledger/);
});

test('new IDs are numbered after the highest existing ID, withdrawn ones included, and never reused', () => {
  assert.match(step(3), /after the highest existing `PROM-nnnn`/);
  assert.match(step(3), /never reused, including withdrawn ones/);
  assert.match(step(3), /prefix `PROM` is fixed/);
});

test('the due slug is matched against the real chapter files', () => {
  assert.match(step(3), /`due` chapter slug/);
  assert.match(step(3), /<chapters-dir>/);
});

test('the skill writes nothing before the author answers', () => {
  assert.match(step(4), /Write nothing before that answer/);
  assert.match(step(4), /one answer line/);
  assert.match(SKILL, /Silence, a question, or an answer about something else confirms nothing/);
});

test('the ledger is append-only: an existing entry is never rewritten or deleted', () => {
  assert.match(step(5), /append-only/);
  assert.match(step(5), /never rewrite or delete an existing entry/);
  assert.match(step(5), /### PROM-nnnn \(handle\)/);
  assert.match(step(5), /`added-by: author`/);
  assert.match(step(5), /# Promise Ledger/);
});

test('each anchor insertion is confirmed separately and an unconfirmed anchor is never inserted', () => {
  assert.match(step(6), /\[promise: PROM-nnnn\]/);
  assert.match(step(6), /\[pays: PROM-nnnn\]/);
  assert.match(step(6), /confirm each insertion separately/);
  assert.match(step(6), /Never insert an anchor the author did not confirm/);
  // No blanket answer: unlike the entry table in Step 4, `ok` never approves every insertion.
  assert.match(step(6), /There is no blanket answer: an insertion you do not name is not made/);
  assert.doesNotMatch(step(6), /`ok`/);
  assert.match(step(6), /Edit tool/);
  assert.match(step(6), /changing nothing else/);
});

test('the skill runs the CLI again and reports in plain words', () => {
  assert.match(step(7), /node "<plugin-root>\/bin\/ns-claims" --promises --project=\. --json/);
  assert.match(step(7), /paid, pending, unpaid/);
});

test('the skill states what anchors never change and how the gate check behaves', () => {
  assert.match(SKILL, /never change word counts, voice measurements or the provenance record/);
  assert.match(SKILL, /`promise_coverage` check warns by default/);
});

test('the skill invokes no agent', () => {
  assert.doesNotMatch(SKILL.split('\n---')[0], /^chain:/m, 'no chain edges in the frontmatter');
  assert.match(SKILL, /No agents invoked/);
});

test('nfs-start offers the skill and its history records the bump', () => {
  const start = readFileSync(join(REPO_ROOT, 'skills', 'nfs-start', 'SKILL.md'), 'utf8');
  assert.match(start, /nfs-promise-pass/);
  const hist = readFileSync(join(REPO_ROOT, 'skills', 'nfs-start', 'HISTORY.md'), 'utf8');
  // The Release column reads `unreleased` until a release stamps it with the tag (ADR-0017).
  assert.match(hist, /\| 0\.3\.0 \| \d{4}-\d{2}-\d{2} \| (?:unreleased|v\d+\.\d+\.\d+) \| changed \|/);
});

test('the skill is registered in library.json and has a first history row', () => {
  const lib = JSON.parse(readFileSync(join(REPO_ROOT, 'library.json'), 'utf8'));
  assert.ok(lib.components.skills.includes('nfs-promise-pass'));
  const hist = readFileSync(join(REPO_ROOT, 'skills', 'nfs-promise-pass', 'HISTORY.md'), 'utf8');
  assert.match(hist, /\| 0\.1\.0 \| \d{4}-\d{2}-\d{2} \| (?:unreleased|v\d+\.\d+\.\d+) \| added \|/);
  // The current version moves with every change (ADR-0017); check-skill-versions.mjs keeps it
  // equal to the newest history row, so this test pins only the first row above.
  assert.match(SKILL, /version: "\d+\.\d+\.\d+"/);
});
