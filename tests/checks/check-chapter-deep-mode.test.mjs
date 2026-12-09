// tests/checks/check-chapter-deep-mode.test.mjs
// what-it-is:   a tree test that pins nfs-check-chapter deep mode and its two reviewers,
//               voice-guardian and continuity-checker, to the promises of ADR-0029
//               (nfs-check-chapter deep mode) and ADR-0027 (Wave 2 roster refresh), Decision 5.
// what-it-does: reads the real tree (it does not clone) and checks that both agents hold only the
//               Read tool, run on sonnet, keep project memory and write no report file; that the
//               skill chains to both, no longer declines `deep`, runs the two engine CLIs only in
//               deep mode, skips every reviewer on a gate error, and keeps the findings in a
//               separate section that never changes the verdict; that library.json and the eval
//               files cover both edges; and that the write-scope table binds both agents to the
//               memory folder.
// why:          `memory: project` adds Read, Write and Edit to a subagent, and those tools work
//               outside the memory folder (Claude Code subagent documentation). The write guard
//               is therefore the only machine limit on where these agents write, and this file
//               pins both the guard entries and the prose limits that sit beside them.
// runner:       node --test "tests/checks/*.test.mjs"

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

import { parseMiniYaml } from '../../hooks/lib/mini-yaml.mjs';
import { AGENT_WRITE_SCOPES, checkAgentWriteConstraint } from '../../hooks/lib/agent-identity.mjs';
import { REPO_ROOT } from './clone-helper.mjs';

const AGENTS = ['voice-guardian', 'continuity-checker'];
const agentFile = (name) => join(REPO_ROOT, 'agents', name + '.md');
const SKILL_FILE = join(REPO_ROOT, 'skills', 'nfs-check-chapter', 'SKILL.md');
const SAMPLE_BOOK = join(REPO_ROOT, 'examples', 'sample-book');
const MEMORY_SCOPE = '.claude/agent-memory/';

// Claude Code 2.1.329 refused a subagent's Write to these names (ADR-0028). These agents write no
// report at all (ADR-0029, Decision 4), so none of their documents may name one as a file to write.
const REFUSED_NAMES = ['report.md', 'summary.md', 'findings.md'];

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

for (const name of AGENTS) {
  test(name + ': exists, holds only Read, runs on sonnet, is orange, and keeps project memory', () => {
    assert.ok(existsSync(agentFile(name)), 'agents/' + name + '.md must exist');
    const fm = frontmatter(agentFile(name));
    assert.equal(fm.name, name);
    assert.deepEqual(fm.tools, ['Read'], 'least privilege: memory adds Write and Edit for the memory folder (ADR-0029, Decision 5)');
    assert.equal(fm.model, 'sonnet', 'ADR-0029, Decision 2');
    assert.equal(fm.color, 'orange');
    assert.equal(fm.memory, 'project', 'ADR-0027, Decision 5');
  });

  test(name + ': returns its findings as text and writes only its memory', () => {
    const body = readFileSync(agentFile(name), 'utf8');
    assert.match(body, /Return your findings as your final reply/, 'the findings go back as text (ADR-0029, Decision 4)');
    assert.match(body, /Write no file outside `\.claude\/agent-memory\/`/, 'the prose names the memory folder as the only write target');
    assert.match(body, /work without memory/i, 'the agent has a stated path when memory is unavailable');
    assert.equal(body.includes('PROPOSED REPLACEMENT'), false, 'no replacement block: the agent never rewrites prose');
  });

  test(name + ': the write-scope table binds it to the memory folder', () => {
    assert.deepEqual(AGENT_WRITE_SCOPES[name], [MEMORY_SCOPE]);
    const chapter = join(SAMPLE_BOOK, 'chapters', '01-listening-before-speaking.md');
    assert.notEqual(checkAgentWriteConstraint(name, chapter, SAMPLE_BOOK), null, 'a chapter write must be denied');
    const state = join(SAMPLE_BOOK, '_nonfiction-studio', 'config.json');
    assert.notEqual(checkAgentWriteConstraint(name, state, SAMPLE_BOOK), null, 'a state-folder write must be denied');
    // ADR-0004 observed a plugin-prefixed folder name; the documentation shows the bare agent name.
    // Both must pass, which is why the entry is the whole memory folder (ADR-0029, Decision 5).
    for (const folder of ['nonfiction-studio-' + name, name]) {
      const memory = join(SAMPLE_BOOK, '.claude', 'agent-memory', folder, 'MEMORY.md');
      assert.equal(checkAgentWriteConstraint(name, memory, SAMPLE_BOOK), null, 'its memory file under ' + folder + ' is allowed');
    }
  });
}

test('voice-guardian interprets flagged markers and never scores', () => {
  const body = readFileSync(agentFile('voice-guardian'), 'utf8');
  assert.match(body, /flagged: true/, 'it explains only markers the engine flagged');
  assert.match(body, /never produce a score/i, 'D-08 (hybrid voice scoring): no vibes-only score');
  assert.match(body, /never change the gate verdict/i, 'ADR-0012: the voice verdict stays the engine\'s');
});

test('continuity-checker skips what the engine already found and reports only findings that involve the target chapter', () => {
  const body = readFileSync(agentFile('continuity-checker'), 'utf8');
  assert.match(body, /Do not repeat a finding the engine already made/);
  assert.match(body, /involve the target chapter/);
  assert.match(body, /only when the brief says the `claims` element is adopted/, 'adoption: the evidence log is read only when claims is adopted');
});

test('the skill chains to both reviewers, in order, and no longer declines deep', () => {
  const fm = frontmatter(SKILL_FILE);
  assert.deepEqual(fm.chain, ['voice-guardian', 'continuity-checker']);
  const text = readFileSync(SKILL_FILE, 'utf8');
  assert.equal(text.includes('not available in v1'), false, 'the Phase 2 decline is gone');
  assert.equal(fm.description.includes('declined'), false, 'the description no longer says deep mode is declined');
  assert.equal(fm.when_to_use.includes('not yet available'), false, 'when_to_use no longer says deep mode is unavailable');
});

test('the skill runs the two engine CLIs only in deep mode, after the gate', () => {
  const text = readFileSync(SKILL_FILE, 'utf8');
  assert.ok(text.includes('bin/ns-stylometry" --project=. --chapter=<slug> --json --explain'), 'voice-guardian gets the full ns-stylometry explain output');
  assert.ok(text.includes('bin/ns-scrub" --project=. --mode=continuity --chapter=<slug> --json'), 'continuity-checker gets the full ns-scrub continuity output');
  assert.match(text, /Without `deep`, ns-gate is the one Bash call this skill makes/, 'the plain mode keeps its one-call promise');
});

test('deep mode runs no reviewer on a gate error and keeps the findings out of the verdict', () => {
  const text = readFileSync(SKILL_FILE, 'utf8');
  assert.match(text, /On exit 2, run no reviewer/);
  assert.ok(text.includes('Judgment review (does not change the verdict)'), 'the findings sit in their own labeled section');
  assert.match(text, /\/nonfiction-studio:nfs-fact-check <slug>/, 'a claim warn or block names nfs-fact-check instead of running fact-checker');
  assert.equal(/fact-checker`? (agent )?is dispatched/.test(text), false, 'deep mode never dispatches fact-checker (ADR-0027, Decision 5)');
});

/** The text of one `### 6x` subsection of the skill, up to the next heading. */
function step6(text, letter) {
  const start = text.indexOf('### 6' + letter + ' ');
  assert.ok(start !== -1, 'Step 6' + letter + ' exists');
  const next = text.indexOf('\n### ', start + 1);
  return text.slice(start, next === -1 ? undefined : next);
}

test('Step 6a states every skip condition for each reviewer (ADR-0029, Decision 3)', () => {
  const a = step6(readFileSync(SKILL_FILE, 'utf8'), 'a');
  assert.match(a, /`voice-guardian` runs only when all three hold/);
  assert.match(a, /the `style` element is adopted/, 'voice review needs style adopted');
  assert.match(a, /`stylometry` check is not `skip`/, 'voice review needs the voice check to have run');
  assert.match(a, /`flagged: true`/, 'voice review needs at least one flagged marker');
  assert.match(a, /`continuity-checker` runs only when the book has at least two chapter files/);
  assert.match(a, /ls -1 <chapters-dir>\/\*\.md/, 'the chapter count comes from the resolved chapters folder');
});

test('Step 6b skips only the reviewer whose engine failed, and 6c and 6d keep voice-guardian first', () => {
  const text = readFileSync(SKILL_FILE, 'utf8');
  assert.match(step6(text, 'b'), /On exit 2, skip the reviewer that needed that output/);
  const c = step6(text, 'c');
  assert.ok(c.indexOf('Dispatch `voice-guardian` first') !== -1, 'voice-guardian is dispatched first');
  assert.ok(c.indexOf('Then dispatch `continuity-checker`') > c.indexOf('Dispatch `voice-guardian` first'), 'continuity-checker follows');
  assert.match(c, /Run both in the foreground/);
  // A live run on 2026-12-08 showed a dispatch with this setting unset starting in the background.
  assert.match(c, /set `run_in_background` to `false` on each dispatch/, 'each dispatch names the foreground setting');
  assert.match(step6(text, 'd'), /Do not summarize, shorten or paraphrase a reply/, 'replies are pasted whole, quotes included');
  assert.match(step6(text, 'd'), /`voice-guardian` first/, 'the replies are shown in dispatch order');
  assert.match(c, /Only when it is adopted may the agent read `research\/evidence-log\.md`/, 'the evidence log is read only when claims is adopted');
});

test('no deep-mode component document names a report file to write', () => {
  const files = [
    SKILL_FILE,
    ...AGENTS.map(agentFile),
    ...AGENTS.flatMap((n) => [
      join(REPO_ROOT, 'docs', 'reference', 'agents', n + '.md'),
      join(REPO_ROOT, 'docs', 'reference', 'agents', n + '.example.md'),
    ]),
  ];
  for (const file of files) {
    assert.ok(existsSync(file), file + ' must exist');
    const text = readFileSync(file, 'utf8');
    for (const name of REFUSED_NAMES) {
      const bare = new RegExp('(^|[^A-Za-z0-9_-])' + name.replace('.', '[.]'), 'm');
      assert.equal(bare.test(text), false, file + ' must not name ' + name);
    }
  }
});

test('library.json lists both agents, and an eval file covers each chain edge', () => {
  const lib = JSON.parse(readFileSync(join(REPO_ROOT, 'library.json'), 'utf8'));
  for (const name of AGENTS) {
    assert.ok(lib.components.agents.includes(name), 'library.json lists ' + name);
    const evalFile = join(REPO_ROOT, 'evals', 'nfs-check-chapter-to-' + name + '.eval.json');
    assert.ok(existsSync(evalFile), evalFile + ' must exist');
    const spec = JSON.parse(readFileSync(evalFile, 'utf8'));
    assert.deepEqual(spec.covers.chain, ['nfs-check-chapter', name]);
  }
});
