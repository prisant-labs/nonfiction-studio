// what-it-is:   text check on the shipped agents and their reference pages
// what-it-does: asserts that no shipped agent file or agent reference page sends citation work to
//               `citation-manager`, and that drafting-partner's agent file and reference pages send
//               an author who wants formatted citations to the nfs-build-apparatus skill instead
// why:          ADR-0027 (Wave 2 roster refresh) retired cite-pass and left citation-manager
//               unscheduled. The shipped drafting-partner still told authors to invoke
//               citation-manager, an agent that does not exist, for formatted citations.
//               nfs-build-apparatus is the shipped path: it builds endnotes and a bibliography
//               from the ledger.
// runner:       node --test tests/checks/citation-handoff.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function read(rel) {
  return readFileSync(join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
}

function markdownIn(relDir) {
  return readdirSync(join(ROOT, relDir))
    .filter((name) => name.endsWith('.md'))
    .map((name) => relDir + '/' + name);
}

test('no shipped agent file or agent reference page names citation-manager', () => {
  const files = [...markdownIn('agents'), ...markdownIn('docs/reference/agents')];
  assert.ok(files.length > 0, 'found agent files to scan');
  const offenders = files.filter((rel) => read(rel).includes('citation-manager'));
  assert.deepEqual(offenders, [], 'these files still send citation work to citation-manager: ' + offenders.join(', '));
});

test('drafting-partner sends formatted citations to nfs-build-apparatus', () => {
  for (const rel of [
    'agents/drafting-partner.md',
    'docs/reference/agents/drafting-partner.md',
    'docs/reference/agents/drafting-partner.example.md',
  ]) {
    assert.match(read(rel), /nfs-build-apparatus/, rel + ' names nfs-build-apparatus for formatted citations');
  }
});
