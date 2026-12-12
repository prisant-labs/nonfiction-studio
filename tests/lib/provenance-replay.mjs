// tests/lib/provenance-replay.mjs
// what-it-is:   shared replay helpers for the provenance suites (ADR-0034, provenance record
//               amendments)
// what-it-does: replays a fixture under tests/engines/fixtures/provenance/ through the pure
//               engine, the way the two hooks drive it, so the hook and doctor suites can compare
//               their bytes with the engine's
// used-by:      tests/engines/provenance.test.mjs, tests/hooks/provenance-hooks.test.mjs,
//               tests/engines/provenance-doctor.test.mjs

import { readFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { toLf, reconcile } from '../../hooks/lib/provenance.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const PROVENANCE_FIXTURES = resolve(__dirname, '..', 'engines', 'fixtures', 'provenance');

export const readFixture = (dir, name) => readFileSync(join(dir, name), 'utf8');
export const stepsOf = (dir) => JSON.parse(readFixture(dir, 'steps.json'));

/**
 * An AI step is a PreToolUse reconcile with the actor `author`, the write, then a PostToolBatch
 * reconcile with the actor `ai`. An author or preexisting step only changes the file. The final
 * reading is the doctor's in-memory reconcile with the actor `author`.
 */
export function replayEngine(dir, transform = (t) => t) {
  let pair = { state: 'absent', record: null, baseline: null };
  let file = null;
  const cellsPerUpdate = [];
  for (const s of stepsOf(dir)) {
    const next = transform(readFixture(dir, s.state));
    if (s.actor === 'preexisting' || s.actor === 'author') { file = next; continue; }
    let r = reconcile(pair, toLf(file ?? ''), 'author');
    cellsPerUpdate.push(r.cells);
    pair = { state: 'present', record: { ...r.record, pending: { calls: [{ id: 't1', agent: '', kind: 'write' }] } }, baseline: r.baseline };
    file = next;
    r = reconcile(pair, toLf(file), 'ai');
    cellsPerUpdate.push(r.cells);
    pair = { state: 'present', record: { ...r.record, pending: null }, baseline: r.baseline };
  }
  const final = reconcile(pair, toLf(file), 'author');
  cellsPerUpdate.push(final.cells);
  return { pair, final, cellsPerUpdate };
}
