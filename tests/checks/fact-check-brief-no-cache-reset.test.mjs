// what-it-is:   text check on skills/nfs-fact-check/SKILL.md Step 4 (the dispatch brief)
// what-it-does: asserts Step 4 tells the main loop not to put cache invalidation, reset, or
//               re-verification instructions in the fact-checker brief, and that the named-EV
//               carve-out (EV IDs the author names ARE re-checked) is still present
// why:          a live check found the main loop composing a brief that told the fact-checker to
//               re-verify cached entries, which defeats the cache-skip in ADR-0022 (source
//               correction lifecycle). The agent's own session-start protocol decides which
//               entries a corrected source reopens.
// runner:       node --test tests/checks/fact-check-brief-no-cache-reset.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SKILL = readFileSync(join(__dirname, '..', '..', 'skills', 'nfs-fact-check', 'SKILL.md'), 'utf8').replace(/\r\n/g, '\n');

function step4() {
  const start = SKILL.indexOf('## Step 4 - Web gate check and delegate to fact-checker');
  assert.ok(start >= 0, 'Step 4 heading present');
  const next = SKILL.indexOf('\n## ', start + 5);
  return SKILL.slice(start, next < 0 ? undefined : next).replace(/\s+/g, ' ');
}

test('Step 4 forbids invalidate, reset, or re-verify instructions and restating the cache protocol in the brief', () => {
  const s = step4();
  assert.match(s, /brief carries no instruction to invalidate, reset, or re-verify cached entries/);
  assert.match(s, /does not restate the agent's cache protocol/);
  assert.match(s, /session-start protocol decides which entries a corrected source reopens/);
});

test('Step 4 keeps the named-EV carve-out and says the prohibition does not cover it', () => {
  const s = step4();
  assert.match(s, /Any EV IDs the author asks to re-check/);
  assert.match(s, /except the EV IDs the author names/);
});
