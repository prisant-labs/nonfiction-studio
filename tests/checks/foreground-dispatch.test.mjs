// tests/checks/foreground-dispatch.test.mjs
// what-it-is:   a tree test that pins every agent dispatch in every skill to the foreground.
// what-it-does: reads each skill that declares a `chain:` in its frontmatter, finds every "## Step"
//               section that spawns, invokes or dispatches one of its chain agents, and checks that
//               the section names `run_in_background` set to `false`.
// why:          a live nfs-check-chapter run on 2026-12-08 showed Claude Code starting an Agent
//               dispatch in the background when `run_in_background` was left unset, even though
//               the skill's prose said "in the foreground" (ADR-0029, nfs-check-chapter deep mode).
//               Every skill here reads the agent's reply or the files it wrote in its next step,
//               so a background start would make that step run before the agent has finished.
// runner:       node --test "tests/checks/*.test.mjs"

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

import { parseMiniYaml } from '../../hooks/lib/mini-yaml.mjs';
import { REPO_ROOT } from './clone-helper.mjs';

const SKILLS_DIR = join(REPO_ROOT, 'skills');
const FOREGROUND = /`run_in_background` to `false`/;

function splitFrontmatter(markdown) {
  const lines = markdown.split(/\r?\n/);
  if (lines[0] !== '---') throw new Error('no frontmatter');
  const end = lines.indexOf('---', 1);
  if (end < 0) throw new Error('unterminated frontmatter');
  return { fm: parseMiniYaml(lines.slice(1, end).join('\n')), body: lines.slice(end + 1).join('\n') };
}

// The body's "## Step ..." sections, each running to the next level-two heading.
function stepSections(body) {
  const parts = body.split(/^(?=## )/m);
  return parts.filter((p) => p.startsWith('## Step'));
}

function dispatchPattern(agent) {
  return new RegExp('(Spawn|spawn|invoke|Dispatch|dispatch)[^.\\n]{0,40}`' + agent + '`');
}

const chained = readdirSync(SKILLS_DIR)
  .map((name) => ({ name, file: join(SKILLS_DIR, name, 'SKILL.md') }))
  .filter(({ file }) => existsSync(file))
  .map((s) => ({ ...s, ...splitFrontmatter(readFileSync(s.file, 'utf8')) }))
  .filter(({ fm }) => Array.isArray(fm.chain) && fm.chain.length > 0);

test('at least the eight agent-dispatching skills are found', () => {
  assert.ok(chained.length >= 8, 'found ' + chained.length + ' skills with a chain');
});

for (const skill of chained) {
  test(skill.name + ': every step that dispatches a chain agent names the foreground setting', () => {
    const sections = stepSections(skill.body);
    for (const agent of skill.fm.chain) {
      const pattern = dispatchPattern(agent);
      const hits = sections.filter((s) => pattern.test(s));
      // Guards against a vacuous pass: each chain agent must be dispatched in some step.
      assert.ok(hits.length > 0, skill.name + ': no step dispatches `' + agent + '`');
      for (const section of hits) {
        const heading = section.split(/\r?\n/)[0];
        assert.match(section, FOREGROUND, skill.name + ' "' + heading + '" dispatches `' + agent + '` without setting `run_in_background` to `false`');
      }
    }
  });
}
