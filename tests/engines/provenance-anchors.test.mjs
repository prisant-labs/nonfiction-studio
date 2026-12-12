// tests/engines/provenance-anchors.test.mjs
// what-it-is:   tests that the provenance record ignores the promise anchors (ADR-0033, promise
//               ledger, decision 7; ADR-0032 and ADR-0034, the provenance record)
// what-it-does: proves that adding, moving or removing a `[promise:]` or `[pays:]` anchor never
//               changes a paragraph's tokens, hash or word weight, so marking a payoff can never
//               turn an author's paragraph into an AI edit and inflate the measured AI share; a
//               reserved kind such as `[see:]` is left alone, as ADR-0033 decision 3 requires
// runner:       node --test "tests/engines/*.test.mjs"

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { tokensOf, paragraphsOf } from '../../hooks/lib/provenance.mjs';

const REPO = resolve(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const PLAIN = 'The reader can now plan a listening tour from start to finish.';

test('an anchor anywhere in a paragraph leaves its tokens unchanged', () => {
  const want = tokensOf(PLAIN);
  for (const anchored of [
    '[promise: PROM-0001] The reader can now plan a listening tour from start to finish.',
    'The reader can now plan a listening tour [pays: PROM-0001] from start to finish.',
    'The reader can now plan a listening tour from start to finish. [pays: PROM-0001] [pays: PROM-0002]',
  ]) {
    assert.deepEqual(tokensOf(anchored), want, anchored);
  }
});

test('an anchor between two words never fuses them', () => {
  assert.deepEqual(tokensOf('listening[pays: PROM-0001]tour'), ['listening', 'tour']);
});

test('hash and word weight are unchanged by an anchor', () => {
  const [a] = paragraphsOf(PLAIN);
  const [b] = paragraphsOf(PLAIN + ' [pays: PROM-0001]');
  assert.equal(b.hash, a.hash);
  assert.equal(b.words, a.words);
});

test('a reserved anchor kind is not stripped', () => {
  assert.notDeepEqual(tokensOf(PLAIN + ' [see: 02-finding-your-network]'), tokensOf(PLAIN));
});

test('an AI edit that only adds a payoff anchor keeps an author paragraph author', () => {
  const root = join(tmpdir(), 'ns-prov-anchor-' + process.pid);
  rmSync(root, { recursive: true, force: true });
  cpSync(join(REPO, 'examples', 'sample-book'), root, { recursive: true });
  try {
    const hook = (name, ev) => {
      const r = spawnSync(process.execPath, [join(REPO, 'hooks', name)], { input: JSON.stringify(ev), encoding: 'utf8' });
      assert.equal(r.status, 0, r.stderr);
    };
    const slug = '01-listening-before-speaking';
    const file_path = join(root, 'chapters', slug + '.md');
    hook('session-start.mjs', { cwd: root, hook_event_name: 'SessionStart', source: 'startup' });
    // The author rewrites the closing paragraph by hand.
    const paras = readFileSync(file_path, 'utf8').replace(/\r\n?/g, '\n').trimEnd().split('\n\n');
    paras[paras.length - 1] = 'The author wrote this closing paragraph by hand, entirely in their own words, after a long walk.';
    writeFileSync(file_path, paras.join('\n\n') + '\n');
    // The assistant's only change: a payoff anchor at the end of that paragraph.
    const content = paras.join('\n\n') + ' [pays: PROM-0001]\n';
    const id = 'toolu_anchor_1';
    hook('pre-tool-use.mjs', { cwd: root, hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path, content }, tool_use_id: id });
    writeFileSync(file_path, content);
    hook('post-tool-batch.mjs', { cwd: root, hook_event_name: 'PostToolBatch', tool_calls: [{ tool_name: 'Write', tool_input: { file_path, content }, tool_use_id: id, tool_response: 'ok' }] });
    const r = spawnSync(process.execPath, [join(REPO, 'bin', 'ns-doctor'), '--provenance', '--json', '--project=' + root], { encoding: 'utf8' });
    const ch = JSON.parse(r.stdout).chapters.find((c) => c.path.endsWith(slug + '.md'));
    assert.equal(ch.by_class['author-edited-by-ai'], 0, 'the anchor did not make an AI edit');
    assert.equal(ch.by_class.ai, 0);
    assert.ok(ch.by_class.author > 0, 'the rewritten paragraph reads author');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
