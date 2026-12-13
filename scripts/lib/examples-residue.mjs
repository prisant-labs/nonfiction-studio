// scripts/lib/examples-residue.mjs
// what-it-is:   a content-hash snapshot of a folder, and the residue between two snapshots
// what-it-does: snapshotTree(root, dir) maps every file under root/dir to the SHA-256 of its bytes,
//               keyed by its root-relative path with forward slashes; residueBetween(before, after)
//               lists each path created, deleted or modified between two snapshots, sorted
// why:          the committed examples/ folder is a fixture that tests must never write into. Both
//               test runners take a snapshot before their suites run and compare it with one taken
//               after. Hashing content, not `git status` lines, catches a further change to a file
//               that was already modified, and works without git. Uncommitted work that predates
//               the run does not move, so it is never mistaken for residue.
// consumers:    scripts/test-engines.mjs, scripts/test-fixtures.mjs

import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * @param {string} root - the folder paths are reported relative to (the repository root)
 * @param {string} dir - the folder to snapshot, relative to root
 * @returns {Map<string, string>} relative path (forward slashes) -> SHA-256 hex digest. A folder
 *   that does not exist snapshots as an empty map. Empty folders hold no files and so do not
 *   appear.
 */
export function snapshotTree(root, dir) {
  const map = new Map();
  const start = join(root, dir);
  if (!existsSync(start)) return map;
  const walk = (abs) => {
    for (const entry of readdirSync(abs, { withFileTypes: true })) {
      const child = join(abs, entry.name);
      if (entry.isDirectory()) {
        walk(child);
        continue;
      }
      const rel = relative(root, child).split('\\').join('/');
      map.set(rel, createHash('sha256').update(readFileSync(child)).digest('hex'));
    }
  };
  walk(start);
  return map;
}

/**
 * @param {Map<string, string>} before
 * @param {Map<string, string>} after
 * @returns {string[]} one line per changed path, `created: `, `deleted: ` or `modified: ` followed
 *   by the path, sorted by code point so the report is the same on every platform
 */
export function residueBetween(before, after) {
  const residue = [];
  for (const [path, hash] of after) {
    const was = before.get(path);
    if (was === undefined) residue.push('created: ' + path);
    else if (was !== hash) residue.push('modified: ' + path);
  }
  for (const path of before.keys()) {
    if (!after.has(path)) residue.push('deleted: ' + path);
  }
  return residue.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}
