#!/usr/bin/env node
// render-view-examples.mjs
// what-it-is:   the generator for the committed example views under docs/examples/views/
//               (ADR-0035, view renderer)
// what-it-does: copies examples/sample-book to a temp folder (never touching it in place), plays
//               a short scripted session through the real hooks so the copy has a provenance
//               record, then renders each shipped view into docs/examples/views/. The promise map
//               comes from a temp copy of examples/fixtures/promise-ledger, because the sample book
//               keeps no promise ledger. With --check it
//               renders to memory and exits 1 when a committed example differs, so an example can
//               never drift from what the renderer draws.
// usage:        node scripts/render-view-examples.mjs [--check]
// used-by:      tests/checks/view-examples.test.mjs runs it with --check

import { spawnSync } from 'node:child_process';
import { cpSync, rmSync, readFileSync, writeFileSync, mkdirSync, mkdtempSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const REPO = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const OUT_DIR = join(REPO, 'docs', 'examples', 'views');
const check = process.argv.includes('--check');

const work = mkdtempSync(join(tmpdir(), 'ns-view-examples-'));
const book = join(work, 'book');
cpSync(join(REPO, 'examples', 'sample-book'), book, { recursive: true });
const ledgerBook = join(work, 'ledger-book');
cpSync(join(REPO, 'examples', 'fixtures', 'promise-ledger'), ledgerBook, { recursive: true });

function hook(name, event) {
  const env = { ...process.env };
  delete env.NS_HOOK_TRACE;
  const r = spawnSync(process.execPath, [join(REPO, 'hooks', name)], { input: JSON.stringify(event), encoding: 'utf8', env });
  if (r.status !== 0) throw new Error(name + ' exited ' + r.status + ': ' + r.stderr);
}

let calls = 0;
function aiWrite(slug, content) {
  const id = 'toolu_example_' + (calls++);
  const file_path = join(book, 'chapters', slug + '.md');
  hook('pre-tool-use.mjs', { cwd: book, hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path, content }, tool_use_id: id });
  writeFileSync(file_path, content);
  hook('post-tool-batch.mjs', {
    cwd: book, hook_event_name: 'PostToolBatch',
    tool_calls: [{ tool_name: 'Write', tool_input: { file_path, content }, tool_use_id: id, tool_response: 'ok' }]
  });
}

function run(bin, args, root = book) {
  const r = spawnSync(process.execPath, [join(REPO, 'bin', bin), '--project=' + root, ...args], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(bin + ' ' + args.join(' ') + ' exited ' + r.status + ': ' + r.stderr);
  return r.stdout;
}

const views = {};
try {
  // The scripted session. The session start seeds a record for each chapter, every word unknown.
  // The author then rewrites chapter 1's closing paragraph by hand, the assistant appends a
  // paragraph to it, and the assistant drafts a new chapter 3.
  hook('session-start.mjs', { cwd: book, hook_event_name: 'SessionStart', source: 'startup' });
  const ch1 = join(book, 'chapters', '01-listening-before-speaking.md');
  const paras = readFileSync(ch1, 'utf8').replace(/\r\n?/g, '\n').trimEnd().split(/\n\n/);
  paras[paras.length - 1] = 'The author rewrote this closing paragraph by hand, in their own words, after reading the draft aloud twice.';
  writeFileSync(ch1, paras.join('\n\n') + '\n');
  aiWrite('01-listening-before-speaking', paras.join('\n\n') +
    '\n\nAn appended paragraph the assistant wrote in full, with enough words to count as a paragraph.\n');
  aiWrite('03-new-ground', '# New Ground\n\nA chapter the assistant drafted from the outline, start to finish, in one pass.\n\n' +
    'Its second paragraph adds a few more words of the same kind, also from the assistant.\n');

  views['book-board.html'] = run('ns-status', ['--html']);
  views['provenance.html'] = run('ns-doctor', ['--provenance', '--html']);
  views['promise-map.html'] = run('ns-claims', ['--promises', '--html'], ledgerBook);
} finally {
  rmSync(work, { recursive: true, force: true });
}

let stale = 0;
if (!check) mkdirSync(OUT_DIR, { recursive: true });
for (const [name, html] of Object.entries(views)) {
  const target = join(OUT_DIR, name);
  if (check) {
    const current = existsSync(target) ? readFileSync(target, 'utf8') : null;
    if (current !== html) {
      stale++;
      console.log('STALE  docs/examples/views/' + name);
    } else {
      console.log('ok     docs/examples/views/' + name);
    }
  } else {
    writeFileSync(target, html);
    console.log('wrote  docs/examples/views/' + name);
  }
}
if (stale) {
  console.log(stale + ' example view(s) differ from what the renderer draws; run: node scripts/render-view-examples.mjs');
  process.exit(1);
}
