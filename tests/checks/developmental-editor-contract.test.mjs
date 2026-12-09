// tests/checks/developmental-editor-contract.test.mjs
// what-it-is:   a tree test that pins the developmental-editor agent and the nfs-read-through
//               skill to the promises ADR-0028 (whole-manuscript read-through) makes.
// what-it-does: reads the real tree (it does not clone) and checks that the agent holds only the
//               Read and Write tools, runs on opus, has no memory, and names its report folder;
//               that the skill is user-invocable, chains to the agent, calls no bin/ns-* CLI and
//               carries no plugin-root resolver; that the skill and the agent agree on the report
//               path; that library.json lists both components; and that the write-scope table
//               binds the agent to the state folder.
// why:          ADR-0028 gives the agent Write so that it can save its own report, and it relies
//               on three limits no other check covers: the tool list, the report path, and the
//               absence of a replacement-block format. The write guard covers where the agent
//               writes, and this file covers what tools it holds.
// runner:       node --test "tests/checks/*.test.mjs"

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

import { parseMiniYaml } from '../../hooks/lib/mini-yaml.mjs';
import { AGENT_WRITE_SCOPES, STATE_DIR_SCOPE } from '../../hooks/lib/agent-identity.mjs';
import { REPO_ROOT } from './clone-helper.mjs';

const AGENT_FILE = join(REPO_ROOT, 'agents', 'developmental-editor.md');
const SKILL_FILE = join(REPO_ROOT, 'skills', 'nfs-read-through', 'SKILL.md');
const REPORT_PATH = 'read-throughs/<run-id>/read-through.md';

// Claude Code 2.1.329 refuses a subagent's Write to some bare report-like file names, observed
// for report.md, summary.md and findings.md, with "Subagents should return findings as text, not
// write report files." A first live run lost its whole report to that refusal. The report is
// therefore named read-through.md, which the same version accepted, and both components carry a
// fallback so that a refused write never loses the read (ADR-0028, Decision 3).
const REFUSED_NAMES = ['report.md', 'summary.md', 'findings.md'];
const COMPONENT_DOCS = [
  AGENT_FILE,
  SKILL_FILE,
  join(REPO_ROOT, 'docs', 'reference', 'agents', 'developmental-editor.md'),
  join(REPO_ROOT, 'docs', 'reference', 'agents', 'developmental-editor.example.md'),
  join(REPO_ROOT, 'docs', 'reference', 'skills', 'nfs-read-through.md'),
  join(REPO_ROOT, 'docs', 'reference', 'skills', 'nfs-read-through.example.md'),
];

// The raw frontmatter text between the first two --- lines.
function frontmatterText(markdown) {
  const lines = markdown.split(/\r?\n/);
  if (lines[0] !== '---') throw new Error('no frontmatter');
  const end = lines.indexOf('---', 1);
  if (end < 0) throw new Error('unterminated frontmatter');
  return lines.slice(1, end).join('\n');
}

function frontmatter(path) {
  return parseMiniYaml(frontmatterText(readFileSync(path, 'utf8')));
}

test('the developmental-editor agent file exists and holds only Read and Write', () => {
  assert.ok(existsSync(AGENT_FILE), 'agents/developmental-editor.md must exist');
  const fm = frontmatter(AGENT_FILE);
  assert.deepEqual(fm.tools, ['Read', 'Write'], 'least privilege: no Bash, Glob, Grep, Edit or web tools (ADR-0028, Decision 2)');
});

test('the agent runs on opus, is orange, and declares no memory', () => {
  const fm = frontmatter(AGENT_FILE);
  assert.equal(fm.model, 'opus');
  assert.equal(fm.color, 'orange');
  assert.equal(Object.prototype.hasOwnProperty.call(fm, 'memory'), false, 'no memory key (S-04; check-frontmatter allows it for fact-checker only)');
});

test('the agent body names its report folder and carries no replacement-block format', () => {
  const body = readFileSync(AGENT_FILE, 'utf8');
  assert.ok(body.includes('<state-dir>/read-throughs/'), 'the body must name <state-dir>/read-throughs/');
  assert.equal(body.includes('PROPOSED REPLACEMENT'), false, 'no line-editor style replacement block (ADR-0028, Decision 2)');
});

test('the nfs-read-through skill exists, is user-invocable, and chains to developmental-editor only', () => {
  assert.ok(existsSync(SKILL_FILE), 'skills/nfs-read-through/SKILL.md must exist');
  const fm = frontmatter(SKILL_FILE);
  assert.equal(fm['user-invocable'], true);
  assert.deepEqual(fm.chain, ['developmental-editor']);
});

test('the skill calls no bin/ns-* CLI and carries no plugin-root resolver', () => {
  const text = readFileSync(SKILL_FILE, 'utf8');
  assert.equal(text.includes('bin/ns-'), false, 'no bin/ns- substring (ADR-0028, Decision 7)');
  assert.equal(text.includes('NS_PLUGIN_ROOT'), false, 'no plugin-root resolver: the skill runs no CLI');
});

test('the skill needs the chapters element, on one line', () => {
  const text = readFileSync(SKILL_FILE, 'utf8');
  assert.match(text, /^Elements this skill needs: chapters$/m);
});

test('the skill and the agent agree on the report path', () => {
  assert.ok(readFileSync(SKILL_FILE, 'utf8').includes(REPORT_PATH), 'the skill names ' + REPORT_PATH);
  assert.ok(readFileSync(AGENT_FILE, 'utf8').includes(REPORT_PATH), 'the agent names ' + REPORT_PATH);
});

test('no component file names a report file that Claude Code refuses from a subagent', () => {
  for (const file of COMPONENT_DOCS) {
    const text = readFileSync(file, 'utf8');
    for (const name of REFUSED_NAMES) {
      const bare = new RegExp('(^|[^A-Za-z0-9_-])' + name.replace('.', '[.]'), 'm');
      assert.equal(bare.test(text), false, file + ' must not name ' + name + ' as a file to write');
    }
  }
});

test('a refused report write falls back to the returned text, never losing the read', () => {
  const agent = readFileSync(AGENT_FILE, 'utf8');
  assert.match(agent, /If the Write tool refuses a file/, 'the agent says what to do when a Write is refused');
  assert.match(agent, /return the complete file content as your final reply/, 'the agent returns the whole file when refused');
  const skill = readFileSync(SKILL_FILE, 'utf8');
  assert.match(skill, /save that text unchanged at the expected path/, 'Step 6 saves a returned report instead of dropping it');
  assert.equal(skill.includes('The skill writes nothing itself'), false, 'the skill now writes a refused file from the reply');
});

// Two live runs on the sample book titled every report "Untitled", because the brief never carried
// the title, and the merged report kept a "Carry-forward state" section meant for section files.
test('the brief carries the book title, and the merged report drops the carried state', () => {
  const skill = readFileSync(SKILL_FILE, 'utf8');
  assert.match(skill, /the book's title, from `book_title` in `<state-dir>\/meta\.json`/, 'the dispatch brief names the title source');
  const agent = readFileSync(AGENT_FILE, 'utf8');
  assert.match(agent, /The merged `read-through\.md` has no "Carry-forward state" section/, 'the merge pass omits the carried state');
});

// A live nfs-check-chapter run on 2026-12-08 showed an Agent dispatch with `run_in_background` unset
// starting in the background (ADR-0029). Step 6 reads the report file as soon as the dispatch returns,
// and each section pass reads the previous section file, so every dispatch here must name the setting.
test('every dispatch names the foreground setting, because Step 6 reads the file it writes', () => {
  const skill = readFileSync(SKILL_FILE, 'utf8');
  const start = skill.indexOf('## Step 5 - Dispatch developmental-editor');
  const end = skill.indexOf('## Step 6', start);
  assert.ok(start >= 0 && end > start, 'Step 5 and Step 6 headings exist');
  const step5 = skill.slice(start, end);
  assert.match(step5, /set `run_in_background` to `false` on every dispatch/, 'Step 5 names the foreground setting');
  assert.match(step5, /single, section and merge/, 'the setting covers all three dispatch modes');
});

test('library.json lists the agent and the skill', () => {
  const lib = JSON.parse(readFileSync(join(REPO_ROOT, 'library.json'), 'utf8'));
  assert.ok(lib.components.agents.includes('developmental-editor'));
  assert.ok(lib.components.skills.includes('nfs-read-through'));
});

test('the write-scope table binds developmental-editor to the state folder', () => {
  assert.deepEqual(AGENT_WRITE_SCOPES['developmental-editor'], [STATE_DIR_SCOPE]);
});
