// what-it-is:   CLI regression tests for --chapter given a path instead of a slug
// what-it-does: runs each of the five --chapter CLIs against a disposable copy of the sample book
//               and asserts that a path-shaped value (slash, backslash, or .md suffix) exits 2 with a
//               hint naming the derived slug, instead of the old doubled-path "chapter not found"
// why:          every CLI built join(chapterDir, chapter + '.md'), so a pasted path printed
//               chapters/chapters/01-foo.md.md. Rejecting with a hint is the chosen behaviour.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import os from 'node:os';

const __dirname = dirname(fileURLToPath(import.meta.url));
const GOLDEN = join(__dirname, '..', '..', 'examples', 'sample-book');
const BIN = join(__dirname, '..', '..', 'bin');
const SLUG = '01-listening-before-speaking';

function cloneBook() {
  const base = join(os.tmpdir(), 'ns-chapter-path-test');
  mkdirSync(base, { recursive: true });
  const tmp = mkdtempSync(join(base, 'clone-'));
  cpSync(GOLDEN, tmp, { recursive: true });
  return tmp;
}

function run(tool, tmp, value) {
  return spawnSync(process.execPath, [join(BIN, tool), '--project=' + tmp, '--chapter=' + value], { cwd: tmp, encoding: 'utf8' });
}

const CASES = [
  ['ns-claims', 'chapters/' + SLUG + '.md'],
  ['ns-gate', 'chapters\\' + SLUG + '.md'],
  ['ns-overlap', 'chapters/' + SLUG],
  ['ns-scrub', SLUG + '.md'],
  ['ns-stylometry', 'chapters\\' + SLUG],
];

for (const [tool, value] of CASES) {
  test(tool + ': a path-shaped --chapter value is refused with a slug hint', () => {
    const tmp = cloneBook();
    try {
      const r = run(tool, tmp, value);
      assert.equal(r.status, 2, 'exit code; stderr=' + r.stderr);
      assert.ok(
        r.stderr.includes(tool + ': --chapter takes a chapter slug, not a path; try --chapter=' + SLUG),
        'stderr was: ' + r.stderr
      );
      assert.equal(r.stderr.includes('chapter not found'), false, 'no doubled-path not-found message');
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
}

test('ns-claims: a plain slug still works', () => {
  const tmp = cloneBook();
  try {
    const r = run('ns-claims', tmp, SLUG);
    assert.notEqual(r.status, 2, 'plain slug must not be an argument error; stderr=' + r.stderr);
    assert.equal(r.stderr.includes('--chapter takes a chapter slug'), false);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
