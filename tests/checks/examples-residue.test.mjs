// tests/checks/examples-residue.test.mjs
// what-it-is:   unit tests for scripts/lib/examples-residue.mjs
// what-it-does: proves the content-hash snapshot catches a file created, modified or deleted
//               between two snapshots, and reports nothing when the tree did not move
// why:          both test runners (scripts/test-engines.mjs and scripts/test-fixtures.mjs) use this
//               module to fail a run that wrote into the committed examples/ folder. Before it
//               existed, only the fixture runner checked; four SessionStart tests once wrote a
//               provenance folder into examples/sample-book unnoticed.
// runner:       node --test "tests/checks/*.test.mjs" (picked up by scripts/test-engines.mjs)

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { snapshotTree, residueBetween } from '../../scripts/lib/examples-residue.mjs';

function makeTree() {
  const root = mkdtempSync(join(tmpdir(), 'ns-residue-'));
  mkdirSync(join(root, 'examples', 'book', 'chapters'), { recursive: true });
  writeFileSync(join(root, 'examples', 'book', 'chapters', '01.md'), 'one\n');
  writeFileSync(join(root, 'examples', 'book', 'notes.md'), 'notes\n');
  return root;
}

test('an unchanged tree has no residue', () => {
  const root = makeTree();
  try {
    const before = snapshotTree(root, 'examples');
    const after = snapshotTree(root, 'examples');
    assert.deepEqual(residueBetween(before, after), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a created, a modified and a deleted file are each reported, sorted, with forward slashes', () => {
  const root = makeTree();
  try {
    const before = snapshotTree(root, 'examples');
    mkdirSync(join(root, 'examples', 'book', 'provenance'));
    writeFileSync(join(root, 'examples', 'book', 'provenance', '01.json'), '{}\n');
    writeFileSync(join(root, 'examples', 'book', 'chapters', '01.md'), 'one changed\n');
    unlinkSync(join(root, 'examples', 'book', 'notes.md'));
    const after = snapshotTree(root, 'examples');
    assert.deepEqual(residueBetween(before, after), [
      'created: examples/book/provenance/01.json',
      'deleted: examples/book/notes.md',
      'modified: examples/book/chapters/01.md',
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('an empty directory left behind is not residue, but any file inside one is', () => {
  const root = makeTree();
  try {
    const before = snapshotTree(root, 'examples');
    mkdirSync(join(root, 'examples', 'book', 'empty'));
    assert.deepEqual(residueBetween(before, snapshotTree(root, 'examples')), []);
    writeFileSync(join(root, 'examples', 'book', 'empty', 'x'), '');
    assert.deepEqual(residueBetween(before, snapshotTree(root, 'examples')), ['created: examples/book/empty/x']);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a missing folder snapshots as empty instead of throwing', () => {
  const root = mkdtempSync(join(tmpdir(), 'ns-residue-'));
  try {
    assert.equal(snapshotTree(root, 'examples').size, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
