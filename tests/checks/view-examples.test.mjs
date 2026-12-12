// tests/checks/view-examples.test.mjs
// what-it-is:   the staleness guard for the committed example views (ADR-0035, view renderer)
// what-it-does: runs scripts/render-view-examples.mjs --check, which re-renders every example from
//               a temp copy of the sample book and fails when a committed page differs; a second
//               test proves the guard catches a changed page
// runner:       node --test "tests/checks/*.test.mjs"

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = resolve(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const SCRIPT = join(REPO, 'scripts', 'render-view-examples.mjs');
const BOARD = join(REPO, 'docs', 'examples', 'views', 'book-board.html');

function runCheck() {
  return spawnSync(process.execPath, [SCRIPT, '--check'], { encoding: 'utf8' });
}

test('every committed example view matches what the renderer draws', () => {
  const r = runCheck();
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /ok {5}docs\/examples\/views\/book-board\.html/);
  assert.match(r.stdout, /ok {5}docs\/examples\/views\/provenance\.html/);
});

test('mutation proof: a changed example is reported stale', () => {
  const original = readFileSync(BOARD, 'utf8');
  try {
    writeFileSync(BOARD, original.replace('Book board', 'Book bored'));
    const r = runCheck();
    assert.equal(r.status, 1);
    assert.match(r.stdout, /STALE  docs\/examples\/views\/book-board\.html/);
  } finally {
    writeFileSync(BOARD, original);
  }
});
