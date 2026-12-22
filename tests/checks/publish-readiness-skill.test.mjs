// tests/checks/publish-readiness-skill.test.mjs
// what-it-is:   text-contract test for the nfs-publish-readiness skill (ADR-0036, publish
//               readiness and risk-by)
// what-it-does: reads skills/nfs-publish-readiness/SKILL.md and pins the promises the skill rests
//               on: it reads every fact through the read-only `ns-doctor --publish-readiness` mode,
//               explains every reason code the engine can emit, writes one attestation only after
//               a yes to that entry and never on a blanket answer, and its three entry templates
//               parse as author attestations of exactly the section's kind that can never make a
//               chapter final. It also pins the legal disclaimer, the sensitivity-reader statement,
//               the absence of any agent or chain edge, and the skill's registration
// runner:       node --test "tests/checks/*.test.mjs"

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseDecisionsLog, isEligibleForFinal } from '../../hooks/lib/status-engine.mjs';
import { newestAttestation } from '../../hooks/lib/publish-readiness.mjs';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const REPO_ROOT = resolve(__dirname, '..', '..');
const SKILL_PATH = join(REPO_ROOT, 'skills', 'nfs-publish-readiness', 'SKILL.md');
const ENGINE_PATH = join(REPO_ROOT, 'hooks', 'lib', 'publish-readiness.mjs');

assert.ok(existsSync(SKILL_PATH), 'skills/nfs-publish-readiness/SKILL.md exists');
const SKILL = readFileSync(SKILL_PATH, 'utf8').replace(/\r\n/g, '\n');

/** The text of one `## Step N` section, up to the next `---` rule. */
function step(n) {
  const start = SKILL.indexOf('## Step ' + n + ' ');
  assert.ok(start >= 0, 'Step ' + n + ' exists');
  const end = SKILL.indexOf('\n---', start);
  return SKILL.slice(start, end < 0 ? undefined : end);
}

/** The fenced code block that follows a bold `**<title>:**` line standing alone in Step 4 (the
 *  offer bullets earlier in the step start with the same words, so the match needs whole lines). */
function template(title) {
  const s = step(4);
  const at = s.indexOf('\n**' + title + ':**\n');
  assert.ok(at >= 0, 'Step 4 has the ' + title + ' template');
  const m = /```\n([\s\S]*?)```/.exec(s.slice(at));
  assert.ok(m, title + ' template is a fenced block');
  return m[1];
}

/** Fill every `[...]` placeholder so the template parses as a real entry. */
function fill(text) {
  return text
    .replace('[today]', '2026-12-22')
    .replace(/\[[^\]]*\]/g, '3');
}

const DISCLAIMER = 'This checklist identifies potential concerns for your review. It is not legal advice. For material issues, consult a publishing attorney, a literary agent familiar with AI clauses, or the Authors Guild member services.';

const TEMPLATES = [
  ['Disclosure stance', 'disclosure-stance'],
  ['Permissions inventory', 'permissions-reviewed'],
  ['Sensitivity review', 'sensitivity-reviewed'],
];

test('the skill reads every fact through the read-only ns-doctor --publish-readiness mode', () => {
  assert.match(step(2), /node "<plugin-root>\/bin\/ns-doctor" --publish-readiness --project=\. --json/);
  assert.match(SKILL, /`bin\/ns-doctor --publish-readiness --project=\. --json`, which reads [^\n]*and writes nothing/);
  assert.match(SKILL, /The skill never computes a state, compares a date or judges anything itself/);
  assert.match(step(3), /Where a fact is `null`, write the wording the list below gives for it, or "none given" where it gives none/);
  assert.match(step(3), /or "no Prepared date"/);
});

test('every reason code the engine can emit is explained in the Step 3 table', () => {
  const engine = readFileSync(ENGINE_PATH, 'utf8');
  const codes = [...new Set([...engine.matchAll(/reasons\.push\('([a-z-]+)'\)/g)].map((m) => m[1]))];
  assert.ok(codes.length >= 12, 'found the engine reason codes (' + codes.length + ')');
  for (const code of codes) {
    assert.match(step(3), new RegExp('^\\| `' + code + '` \\| \\S', 'm'), 'Step 3 explains ' + code);
  }
});

test('each entry template parses as a valid author attestation of exactly its own kind', () => {
  for (const [title, kind] of TEMPLATES) {
    const entries = parseDecisionsLog('# Decision Log\n\n' + fill(template(title)));
    assert.equal(entries.length, 1, title + ' parses as one entry');
    assert.equal(entries[0].actor, 'author', title + ' is written as the author');
    assert.equal(entries[0].kind, kind, title + ' carries kind ' + kind);
    assert.ok(newestAttestation(entries, kind), title + ' attests its own section');
    for (const [, other] of TEMPLATES) {
      if (other !== kind) assert.equal(newestAttestation(entries, other), null, title + ' does not attest ' + other);
    }
  }
});

test('no entry template can make a chapter final or names a chapter', () => {
  for (const [title] of TEMPLATES) {
    const text = template(title);
    const entries = parseDecisionsLog('# Decision Log\n\n' + fill(text));
    for (const slug of ['01-the-signal', '02-the-noise', 'ch01', '3']) {
      assert.equal(isEligibleForFinal(slug, entries), false, title + ' cannot make ' + slug + ' final');
    }
    assert.doesNotMatch(text, /chapters\//, title + ' links no chapter path');
    assert.doesNotMatch(text, /final-pass/, title + ' is not a final-pass entry');
  }
  assert.match(step(4), /Never add a chapter name, a chapter path or a slug to any of these entries/);
  assert.match(step(4), /If their wording names a chapter, a chapter path or a slug, leave that part out/);
  assert.doesNotMatch(SKILL, /^- kind: final-pass$/m, 'the skill writes no final-pass entry');
});

test('one yes writes one entry, and a blanket answer writes nothing', () => {
  const s = step(4);
  assert.match(s, /show its exact entry in a code block and ask one question, alone in its message/);
  assert.match(s, /Wait for the answer before offering the next/);
  assert.match(s, /Only a `yes` given to that question, after that entry was shown, writes that entry/);
  assert.match(s, /a blanket answer such as "yes to all" or "sign everything"/);
  assert.match(s, /A blanket answer never writes an attestation/);
  assert.match(step(7), /Only a `yes` to that question writes it/);
});

test('the log is appended to and read back, never rewritten', () => {
  const s = step(5);
  assert.match(s, /Change no existing line: the log is append-only/);
  assert.match(s, /If the Read output is cut short or paged, do not write/);
  assert.match(s, /confirm that every earlier line is still there, unchanged and in order, and that the entry is its last entry, unchanged/);
});

test('the legal disclaimer appears verbatim in the presentation and the checklist', () => {
  assert.ok(step(3).includes('> ' + DISCLAIMER), 'Step 3 states the disclaimer');
  assert.ok(step(7).includes('> ' + DISCLAIMER), 'the checklist carries the disclaimer');
});

test('the sensitivity section always says no sensitivity reader has run', () => {
  assert.match(step(3), /"No sensitivity reader has run: the plugin has no sensitivity reader agent/);
  assert.match(step(7), /^No sensitivity reader has run: the plugin has no sensitivity reader agent/m);
  assert.match(template('Sensitivity review'), /no sensitivity reader agent has run/);
});

test('not-required reasons are shown verbatim and never judged', () => {
  assert.match(step(3), /its `reason` exactly as written, never shortened or reworded/);
  assert.match(step(3), /Whether a use needs permission is a legal question, and the plugin does not answer it/);
  assert.match(step(3), /the list never keeps the section open/);
});

test('the skill invokes no agent and has no chain edge', () => {
  assert.match(SKILL, /^\*\*No agents invoked\.\*\* No chain edges exist for this skill\.$/m);
  assert.doesNotMatch(SKILL, /subagent_type|Task tool|Agent tool/);
  const chain = readFileSync(join(REPO_ROOT, 'agents', '_chain-permitted.yaml'), 'utf8');
  assert.doesNotMatch(chain, /nfs-publish-readiness/);
});

test('the skill is registered in library.json', () => {
  const lib = JSON.parse(readFileSync(join(REPO_ROOT, 'library.json'), 'utf8'));
  const text = JSON.stringify(lib);
  assert.ok(text.includes('"nfs-publish-readiness"'), 'library.json lists nfs-publish-readiness');
});
