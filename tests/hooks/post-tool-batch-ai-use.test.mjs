// tests/hooks/post-tool-batch-ai-use.test.mjs
// what-it-is:   behaviour tests for which chapter calls hooks/post-tool-batch.mjs logs to the AI-use
//               log, and with what scope
// what-it-does: spawns the real hook on temp clones of the sample book with batches whose calls
//               did or did not land, and with an Edit that only inserts a promise anchor
// why:          two defects found in the 2026-12-12 provenance probes and the promise-ledger build.
//               (1) The hook logged every chapter Write or Edit as AI use without asking whether it
//               landed, so a write another hook denied, the permission mode refused, or input
//               validation rejected was counted as AI use, and the disclosure report proposed a
//               category from it. (2) An Edit that only inserts a [promise:] or [pays:] anchor was
//               logged as an `assisted` edit, although an anchor changes no word of the chapter.
//               A call counts as failed only when its tool_response is a known failure message AND
//               the file does not show the call's text (the provenance record's landed rule,
//               docs/formats/provenance.md). A chapter is skipped only when every call to it
//               failed; anything less certain is logged (docs/formats/ai-use-log.md).
// runner:       node --test "tests/hooks/*.test.mjs"
//
// Never mutates committed fixtures: every test works on a temp clone and removes it.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const REPO_ROOT = resolve(__dirname, '..', '..');
const SCRIPT = join(REPO_ROOT, 'hooks', 'post-tool-batch.mjs');
const SAMPLE_BOOK = join(REPO_ROOT, 'examples', 'sample-book');

const CH1 = join('chapters', '01-listening-before-speaking.md');
const CH2 = join('chapters', '02-finding-your-network.md');
const SENTENCE = 'Before you say anything, listen.';

function withBook(fn) {
  const book = join(mkdtempSync(join(tmpdir(), 'ns-aiuse-')), 'book');
  cpSync(SAMPLE_BOOK, book, { recursive: true });
  try {
    return fn(book);
  } finally {
    rmSync(resolve(book, '..'), { recursive: true, force: true });
  }
}

function logLines(book) {
  const p = join(book, '_nonfiction-studio', 'ai-use-log.jsonl');
  if (!existsSync(p)) return [];
  return readFileSync(p, 'utf8').split('\n').filter(l => l.trim()).map(l => JSON.parse(l));
}

function runBatch(book, calls) {
  const env = { ...process.env };
  delete env.NS_HOOK_TRACE;
  const event = {
    session_id: 'test-aiuse',
    transcript_path: '/tmp/t.jsonl',
    cwd: book,
    prompt_id: 'p-aiuse',
    permission_mode: 'default',
    hook_event_name: 'PostToolBatch',
    tool_calls: calls.map((c, i) => ({ tool_use_id: 'toolu_aiuse_' + i, tool_response: 'ok', ...c }))
  };
  const r = spawnSync('node', [SCRIPT], { input: JSON.stringify(event), encoding: 'utf8', env });
  assert.equal(r.status, 0, 'hook exits 0; stderr: ' + r.stderr);
  return r;
}

/** Applies an Edit to the file on disk, as Claude Code would before PostToolBatch fires. */
function applyEdit(path, oldString, newString) {
  const text = readFileSync(path, 'utf8');
  assert.ok(text.includes(oldString), 'test setup: old_string must be in the file');
  writeFileSync(path, text.replace(oldString, newString), 'utf8');
}

test('a Write that never landed (denied by a hook) adds no AI-use record', () => {
  withBook((book) => {
    const before = logLines(book).length;
    runBatch(book, [{
      tool_name: 'Write',
      tool_input: { file_path: join(book, CH1), content: 'Text that was never written.\n' },
      tool_response: 'PreToolUse:Write hook error: denied'
    }]);
    assert.equal(logLines(book).length, before, 'no record for a write that did not land');
  });
});

test('an Edit that failed validation (new_string absent from the file) adds no AI-use record', () => {
  withBook((book) => {
    const before = logLines(book).length;
    runBatch(book, [{
      tool_name: 'Edit',
      tool_input: { file_path: join(book, CH1), old_string: 'not in the file', new_string: 'replacement words' },
      tool_response: '<tool_use_error>String to replace not found in file.</tool_use_error>'
    }]);
    assert.equal(logLines(book).length, before, 'no record for an edit that did not land');
  });
});

test('an Edit that landed still adds one assisted record', () => {
  withBook((book) => {
    const path = join(book, CH1);
    applyEdit(path, SENTENCE, 'Before you say anything at all, listen.');
    const before = logLines(book).length;
    runBatch(book, [{
      tool_name: 'Edit',
      tool_input: { file_path: path, old_string: SENTENCE, new_string: 'Before you say anything at all, listen.' }
    }]);
    const added = logLines(book).slice(before);
    assert.equal(added.length, 1);
    assert.equal(added[0].scope, 'assisted');
    assert.deepEqual(added[0].targets, ['chapters/01-listening-before-speaking.md']);
  });
});

test('an Edit with an empty new_string (a deletion) cannot be disproved, so it is logged', () => {
  withBook((book) => {
    const path = join(book, CH1);
    applyEdit(path, SENTENCE, '');
    const before = logLines(book).length;
    runBatch(book, [{ tool_name: 'Edit', tool_input: { file_path: path, old_string: SENTENCE, new_string: '' } }]);
    const added = logLines(book).slice(before);
    assert.equal(added.length, 1);
    assert.equal(added[0].scope, 'assisted');
  });
});

test('an Edit that only inserts a promise anchor is logged as mechanical, not assisted', () => {
  withBook((book) => {
    const path = join(book, CH1);
    const anchored = SENTENCE + ' [promise: PROM-0001]';
    applyEdit(path, SENTENCE, anchored);
    const before = logLines(book).length;
    runBatch(book, [{ tool_name: 'Edit', tool_input: { file_path: path, old_string: SENTENCE, new_string: anchored } }]);
    const added = logLines(book).slice(before);
    assert.equal(added.length, 1);
    assert.equal(added[0].scope, 'mechanical');
    assert.match(added[0].summary, /anchor/i, 'the summary says the edit placed an anchor');
  });
});

test('an Edit that inserts an anchor and changes a word stays assisted', () => {
  withBook((book) => {
    const path = join(book, CH1);
    const changed = 'Before you say anything, listen closely. [promise: PROM-0001]';
    applyEdit(path, SENTENCE, changed);
    const before = logLines(book).length;
    runBatch(book, [{ tool_name: 'Edit', tool_input: { file_path: path, old_string: SENTENCE, new_string: changed } }]);
    const added = logLines(book).slice(before);
    assert.equal(added.length, 1);
    assert.equal(added[0].scope, 'assisted');
  });
});

test('in a mixed batch, only the chapter whose write landed is logged', () => {
  withBook((book) => {
    const path2 = join(book, CH2);
    const ch2Text = readFileSync(path2, 'utf8');
    const firstLine = ch2Text.split('\n').find(l => l.trim() && !l.startsWith('#'));
    applyEdit(path2, firstLine, firstLine + ' Added.');
    const before = logLines(book).length;
    runBatch(book, [
      {
        tool_name: 'Write',
        tool_input: { file_path: join(book, CH1), content: 'Never written.\n' },
        tool_response: 'Permission to use Write has been denied because Claude Code is running in don\'t ask mode.'
      },
      { tool_name: 'Edit', tool_input: { file_path: path2, old_string: firstLine, new_string: firstLine + ' Added.' } }
    ]);
    const added = logLines(book).slice(before);
    assert.deepEqual(added.map(r => r.targets[0]), ['chapters/02-finding-your-network.md']);
  });
});

test('a Write then an Edit to one chapter are both logged when the chapter shows the Edit landed', () => {
  withBook((book) => {
    const path = join(book, CH1);
    const written = 'A first draft sentence.\nA second draft sentence.\n';
    const final = 'A first draft sentence.\nA second, revised sentence.\n';
    writeFileSync(path, final, 'utf8');
    const before = logLines(book).length;
    runBatch(book, [
      { tool_name: 'Write', tool_input: { file_path: path, content: written } },
      { tool_name: 'Edit', tool_input: { file_path: path, old_string: 'A second draft sentence.', new_string: 'A second, revised sentence.' } }
    ]);
    const added = logLines(book).slice(before);
    assert.deepEqual(added.map(r => r.scope), ['generated', 'assisted'],
      'the rule is per chapter: one landed call means every call to that chapter is logged');
  });
});

// Both signals are required before a call is treated as failed: a recognized failure message AND
// a file that does not show the call's text. These two tests pin each half.
test('a landed Write that another hook reformatted before this hook ran is still logged', () => {
  withBook((book) => {
    const path = join(book, CH1);
    // The model wrote `written`; a formatter from another plugin then changed the file.
    const written = 'A sentence the AI wrote.   It has two spaces.\n';
    writeFileSync(path, 'A sentence the AI wrote. It has two spaces.\n', 'utf8');
    const before = logLines(book).length;
    runBatch(book, [{
      tool_name: 'Write',
      tool_input: { file_path: path, content: written },
      tool_response: 'File created successfully at: ' + path
    }]);
    const added = logLines(book).slice(before);
    assert.equal(added.length, 1, 'a success response keeps the record even though the file differs');
    assert.equal(added[0].scope, 'generated');
  });
});

test('a failure message alone is not enough when the file shows the call landed', () => {
  withBook((book) => {
    const path = join(book, CH1);
    const content = 'Text that is on disk exactly as the call asked.\n';
    writeFileSync(path, content, 'utf8');
    const before = logLines(book).length;
    runBatch(book, [{
      tool_name: 'Write',
      tool_input: { file_path: path, content },
      tool_response: 'PreToolUse:Write hook error: something odd'
    }]);
    assert.equal(logLines(book).length, before + 1, 'the file shows the write, so it is logged');
  });
});

test('an unrecognized response with an unchanged file is logged, because only known failures are skipped', () => {
  withBook((book) => {
    const before = logLines(book).length;
    runBatch(book, [{
      tool_name: 'Write',
      tool_input: { file_path: join(book, CH1), content: 'Not on disk.\n' },
      tool_response: 'Some future message nobody has seen yet'
    }]);
    assert.equal(logLines(book).length, before + 1);
  });
});