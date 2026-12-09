// tests/hooks/deep-mode-guard.test.mjs
// what-it-is:   an end-to-end test of the write guard for the two nfs-check-chapter deep-mode
//               reviewers, voice-guardian and continuity-checker, per ADR-0029 (nfs-check-chapter
//               deep mode), Decision 5
// what-it-does: spawns the real PreToolUse hook with a subagent's agent_type, against a temp copy
//               of the sample book and against an adopted fixture, and asserts that a write to the
//               agent's memory folder is allowed while a chapter, the state folder, the project's
//               own .claude settings and a look-alike folder are denied
// why:          `memory: project` gives both agents Write and Edit tools that work outside the
//               memory folder. The guard entry is the only machine limit on where they write, so
//               the test goes through the hook itself rather than the table alone.
// runner:       node --test "tests/hooks/*.test.mjs"

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';

import { REPO_ROOT, adoptFixture, FIXTURE_CHAPTERS_DIR } from '../lib/adopted-books.mjs';

const HOOK = join(REPO_ROOT, 'hooks', 'pre-tool-use.mjs');
const AGENTS = ['voice-guardian', 'continuity-checker'];

const made = [];
after(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

function sampleBookCopy() {
  const dir = mkdtempSync(join(tmpdir(), 'ns-deep-guard-'));
  made.push(dir);
  const root = join(dir, 'book');
  cpSync(join(REPO_ROOT, 'examples', 'sample-book'), root, { recursive: true });
  return root;
}

function adoptedCopy(label) {
  const root = adoptFixture(label);
  made.push(dirname(root));
  return root;
}

function preWrite(root, relPath, agent) {
  const event = {
    session_id: 'deep-guard-test',
    transcript_path: '/tmp/t.jsonl',
    cwd: root,
    hook_event_name: 'PreToolUse',
    tool_name: 'Write',
    tool_input: { file_path: join(root, relPath), content: 'x' },
    tool_use_id: 'toolu_deep',
    agent_id: 'adeep0000guard',
    agent_type: 'nonfiction-studio:' + agent,
  };
  const env = { ...process.env };
  delete env.NS_HOOK_TRACE;
  const r = spawnSync('node', [HOOK], { input: JSON.stringify(event), encoding: 'utf8', env });
  assert.equal(r.status, 0, 'pre-tool-use exits 0; stderr: ' + r.stderr);
  return r.stdout.trim() ? JSON.parse(r.stdout.trim()) : null;
}

const denied = (out) => Boolean(out && out.hookSpecificOutput && out.hookSpecificOutput.permissionDecision === 'deny');

for (const agent of AGENTS) {
  test(agent + ': a memory write is allowed under either folder name, in the sample book', () => {
    const root = sampleBookCopy();
    for (const folder of ['nonfiction-studio-' + agent, agent]) {
      const out = preWrite(root, '.claude/agent-memory/' + folder + '/MEMORY.md', agent);
      assert.ok(!denied(out), folder + ' should be allowed: ' + JSON.stringify(out));
    }
  });

  test(agent + ': a chapter, the state folder, project settings and a look-alike folder are denied', () => {
    const root = sampleBookCopy();
    for (const rel of [
      'chapters/02-finding-your-network.md',
      '_nonfiction-studio/config.json',
      '.claude/settings.json',
      '.claude/agent-memory-other/notes.md',
    ]) {
      assert.ok(denied(preWrite(root, rel, agent)), rel + ' should be denied');
    }
  });

  test(agent + ': in an adopted book, memory is allowed and the book\'s own chapters are denied', () => {
    const root = adoptedCopy('deep-' + agent);
    assert.ok(!denied(preWrite(root, '.claude/agent-memory/nonfiction-studio-' + agent + '/MEMORY.md', agent)));
    assert.ok(denied(preWrite(root, FIXTURE_CHAPTERS_DIR + '/introduction.md', agent)));
  });
}
