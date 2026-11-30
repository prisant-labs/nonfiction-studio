// tests/checks/check-plugin-root.test.mjs
// what-it-is:   planted-violation tests for scripts/checks/check-plugin-root.mjs
// what-it-does: runs the real checker script (a standalone process, not a check(ctx) module -
//               see scripts/lib/registry.mjs's CHECKS array, which does not include it) against
//               temp clones of the tracked tree, with a violation planted into the clone only.
//               Covers both finding types (relative bin invocation, literal plugin-root
//               environment-variable string) in both the pre-existing scan scope
//               (skills/**/SKILL.md, agents/*.md) and the widened scan scope (README.md,
//               docs/formats/**, examples/**), plus a false-positive regression: the real
//               hooks.json-shaped probe files under examples/spikes/ carry the braced
//               plugin-root form as their correct, required syntax and must not be flagged.
// why:          F6 (checker negative tests) - "a checker that cannot fail is not a checker";
//               F7 (scan-set blind spots) - the widened areas need a test proving they are
//               genuinely covered, not just declared covered.
// runner:       node --test "tests/checks/*.test.mjs"

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, appendFileSync, mkdirSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';

import { cloneRepoToTemp, runClonedChecker, cleanupGoldenClone, snapshotPaths, diffPathSnapshots } from './clone-helper.mjs';

const SCRIPT = 'scripts/checks/check-plugin-root.mjs';

after(() => {
  cleanupGoldenClone();
});

// ---------------------------------------------------------------------------
// Working-tree-untouched proof (test-fixtures.mjs's temp-clone discipline,
// applied to this file's clones): content-hash every live-repo path this
// file's tests plant into (the only paths this file's code could possibly
// leak a write into) before any test runs, and again once every test has
// run; the two snapshots must match. Scoped to exactly that path list, not
// the whole tree (a concurrent task's unrelated commit elsewhere must not
// fail this file), and compared against a same-session snapshot, not `git
// status` against HEAD (a watched path can already legitimately carry an
// uncommitted edit from earlier, unrelated work -- skills/nfs-draft/
// SKILL.md carries this task's own F4 (verb vocabulary) edit). Registered as
// `after()` so it runs regardless of which tests passed or failed, and
// regardless of node:test's concurrency scheduling above.
// ---------------------------------------------------------------------------

const WATCHED_LIVE_PATHS = [
  'skills/nfs-draft/SKILL.md',
  'skills/nfs-tour/SKILL.md',
  'agents/voice-capture.md',
  'README.md',
  'docs/formats/decisions.md',
  'examples/_f6-planted-violation.md', // must never come into existence live
  'examples/_f7-planted/hooks.f7-planted.json',
];

const beforeWatchedSnapshot = snapshotPaths(WATCHED_LIVE_PATHS);

after(() => {
  const diff = diffPathSnapshots(beforeWatchedSnapshot, snapshotPaths(WATCHED_LIVE_PATHS));
  assert.deepEqual(
    diff, [],
    'the live repo paths this file plants into must be unchanged after every clone/plant/run; diff: ' + diff.join(', ')
  );
});

// ---------------------------------------------------------------------------
// Pre-existing scan scope: skills/**/SKILL.md and agents/*.md were already in
// scope before F7 (scan-set blind spots); these two tests are the "checker
// can fail" baseline, independent of the widening below.
// ---------------------------------------------------------------------------

test('pre-existing scope: a relative "node bin/ns-*" invocation planted in a SKILL.md is caught', () => {
  const { root, cleanup } = cloneRepoToTemp('plugin-root-skill');
  try {
    const target = join(root, 'skills', 'nfs-draft', 'SKILL.md');
    appendFileSync(target, '\nPlanted for F6: run `node bin/ns-claims --project=.` directly.\n');

    const result = runClonedChecker(root, SCRIPT);

    assert.equal(result.status, 1, 'must exit 1; got: ' + result.combined);
    assert.match(result.combined, /skills\/nfs-draft\/SKILL\.md/, 'message must name the planted file');
    assert.match(result.combined, /relative bin invocation/, 'message must name the violation type');
  } finally {
    cleanup();
  }
});

test('pre-existing scope: a literal ${CLAUDE_PLUGIN_ROOT} string planted in a top-level agent file is caught', () => {
  const { root, cleanup } = cloneRepoToTemp('plugin-root-agent');
  try {
    const target = join(root, 'agents', 'voice-capture.md');
    appendFileSync(target, '\nPlanted for F6: never write the literal string ' + '${CLAUDE_PLUGIN_ROOT}' + ' in prose.\n');

    const result = runClonedChecker(root, SCRIPT);

    assert.equal(result.status, 1, 'must exit 1; got: ' + result.combined);
    assert.match(result.combined, /agents\/voice-capture\.md/, 'message must name the planted file');
    assert.match(result.combined, /literal plugin-root environment-variable string/, 'message must name the violation type');
  } finally {
    cleanup();
  }
});

// ---------------------------------------------------------------------------
// Widened scan scope (F7 (scan-set blind spots)): README.md, docs/formats/**,
// and examples/** were NOT scanned before F7. Each test here plants a
// violation strictly inside one of the three newly-covered areas, so a green
// result here is proof the widening genuinely covers that area, not just
// that the checker still works somewhere it always worked.
// ---------------------------------------------------------------------------

test('widened scope: a relative "node bin/ns-*" invocation planted in README.md is caught', () => {
  const { root, cleanup } = cloneRepoToTemp('plugin-root-readme');
  try {
    const target = join(root, 'README.md');
    appendFileSync(target, '\nPlanted for F6/F7: run `node bin/ns-doctor --check` directly.\n');

    const result = runClonedChecker(root, SCRIPT);

    assert.equal(result.status, 1, 'must exit 1; got: ' + result.combined);
    assert.match(result.combined, /README\.md/, 'message must name the planted file');
    assert.match(result.combined, /relative bin invocation/, 'message must name the violation type');
  } finally {
    cleanup();
  }
});

test('widened scope: a literal ${CLAUDE_PLUGIN_ROOT} string planted in docs/formats/ is caught', () => {
  const { root, cleanup } = cloneRepoToTemp('plugin-root-docs-formats');
  try {
    const target = join(root, 'docs', 'formats', 'decisions.md');
    appendFileSync(target, '\nPlanted for F6/F7: never write the literal string ' + '${CLAUDE_PLUGIN_ROOT}' + ' in prose.\n');

    const result = runClonedChecker(root, SCRIPT);

    assert.equal(result.status, 1, 'must exit 1; got: ' + result.combined);
    assert.match(result.combined, /docs\/formats\/decisions\.md/, 'message must name the planted file');
    assert.match(result.combined, /literal plugin-root environment-variable string/, 'message must name the violation type');
  } finally {
    cleanup();
  }
});

test('widened scope: a literal ${CLAUDE_PLUGIN_ROOT} string planted under examples/ is caught', () => {
  const { root, cleanup } = cloneRepoToTemp('plugin-root-examples');
  try {
    const target = join(root, 'examples', '_f6-planted-violation.md');
    writeFileSync(target, 'Planted for F6/F7: never write the literal string ' + '${CLAUDE_PLUGIN_ROOT}' + ' in prose.\n');

    const result = runClonedChecker(root, SCRIPT);

    assert.equal(result.status, 1, 'must exit 1; got: ' + result.combined);
    assert.match(result.combined, /examples\/_f6-planted-violation\.md/, 'message must name the planted file');
    assert.match(result.combined, /literal plugin-root environment-variable string/, 'message must name the violation type');
  } finally {
    cleanup();
  }
});

// ---------------------------------------------------------------------------
// False-positive regression: examples/spikes/ carries real hooks.json-shaped
// probe files (hooks.json, hooks.form-a-wrapper.json, hooks.form-b-flat.json)
// whose "command" strings legitimately use the braced plugin-root form -- the
// exact same syntax hooks/hooks.json itself requires. A fully unmodified
// clone must still exit 0 even though examples/ is now in scope and contains
// them.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Item 7 (fix wave): the hooks.json-shaped filename exemption (isHooksJsonShaped)
// is scoped to finding (b) only per the header comment at lines 136-138, but
// nothing automated pinned that the OTHER finding type is not accidentally
// exempted too. Plants both violations in the SAME hooks.json-shaped file so one
// test proves finding (a) fires there while finding (b) does not.
// ---------------------------------------------------------------------------

test('finding (a) is not exempted inside a hooks.json-shaped filename: a relative bin invocation still fires there even though finding (b) is exempt in the same file', () => {
  const { root, cleanup } = cloneRepoToTemp('plugin-root-hooksjson-relbin');
  try {
    const target = join(root, 'examples', '_f7-planted', 'hooks.f7-planted.json');
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(
      target,
      '{"command": "node bin/ns-claims --project=.", "root": "' + '${CLAUDE_PLUGIN_ROOT}' + '/bin/ns-gate"}\n'
    );

    const result = runClonedChecker(root, SCRIPT);

    assert.equal(result.status, 1, 'must exit 1; got: ' + result.combined);
    assert.match(result.combined, /examples\/_f7-planted\/hooks\.f7-planted\.json/, 'message must name the planted hooks.json-shaped file');
    assert.match(result.combined, /relative bin invocation/, 'finding (a) has no filename-shape exemption; it must still fire here');
    assert.doesNotMatch(result.combined, /literal plugin-root environment-variable string/, 'finding (b) IS exempt inside a hooks.json-shaped file; only finding (a) should be reported here');
  } finally {
    cleanup();
  }
});

test('clean clone: an unmodified temp clone (widened scope included) still exits 0', () => {
  const { root, cleanup } = cloneRepoToTemp('plugin-root-clean');
  try {
    // Sanity: the known hooks.json-shaped probe files are actually present in
    // the clone, so a pass here is not a pass-by-absence.
    const probe = readFileSync(join(root, 'examples', 'spikes', 'spk-01', 'hooks.form-a-wrapper.json'), 'utf8');
    assert.match(probe, /CLAUDE_PLUGIN_ROOT/, 'fixture assumption: the probe file must actually contain the braced form');

    const result = runClonedChecker(root, SCRIPT);

    assert.equal(result.status, 0, 'must exit 0 on a clean clone; got: ' + result.combined);
  } finally {
    cleanup();
  }
});

// ---------------------------------------------------------------------------
// ADR-0024 (running plugin root first): each skills/**/SKILL.md may carry the
// canonical three-line resolver stanza from scripts/checks/plugin-root-stanza.txt,
// whose middle line is the braced token on its own, so Claude Code can substitute
// the running plugin's root there. These tests are the mutation proof that the
// exemption is that narrow: the clean-clone test above proves the sanctioned
// stanzas pass, and each test below plants one near-miss that must still fail.
// ---------------------------------------------------------------------------

const TOKEN = '$' + '{CLAUDE_PLUGIN_ROOT}';

/** The canonical stanza inside a clone (three lines, LF-joined, no trailing newline). */
function canonicalOf(root) {
  return readFileSync(join(root, 'scripts', 'checks', 'plugin-root-stanza.txt'), 'utf8').replace(/\r\n/g, '\n').replace(/\n+$/, '');
}

function plantAndRun(label, mutate) {
  const { root, cleanup } = cloneRepoToTemp(label);
  try {
    const stanza = canonicalOf(root);
    const tour = readFileSync(join(root, 'skills', 'nfs-tour', 'SKILL.md'), 'utf8');
    assert.ok(tour.includes(stanza), 'fixture assumption: skills/nfs-tour/SKILL.md carries the canonical stanza');
    mutate(root, stanza);
    return runClonedChecker(root, SCRIPT);
  } finally {
    cleanup();
  }
}

test('ADR-0024: the braced token in SKILL.md prose (not the stanza value line) is still caught', () => {
  const result = plantAndRun('pr-skill-prose', (root) => {
    appendFileSync(join(root, 'skills', 'nfs-tour', 'SKILL.md'), '\nPlanted: run node "' + TOKEN + '/bin/ns-status" directly.\n');
  });
  assert.equal(result.status, 1, 'must exit 1; got: ' + result.combined);
  assert.match(result.combined, /skills\/nfs-tour\/SKILL\.md/);
  assert.match(result.combined, /literal plugin-root environment-variable string/);
});

test('ADR-0024: the unbraced $CLAUDE_PLUGIN_ROOT form in a SKILL.md is still caught', () => {
  const result = plantAndRun('pr-skill-unbraced', (root) => {
    appendFileSync(join(root, 'skills', 'nfs-tour', 'SKILL.md'), '\nPlanted: node "$' + 'CLAUDE_PLUGIN_ROOT/bin/ns-status"\n');
  });
  assert.equal(result.status, 1, 'must exit 1; got: ' + result.combined);
  assert.match(result.combined, /literal plugin-root environment-variable string "\$CLAUDE_PLUGIN_ROOT"/);
});

test('ADR-0024: a second canonical stanza in the same SKILL.md is caught (once per file)', () => {
  const result = plantAndRun('pr-skill-second', (root, stanza) => {
    appendFileSync(join(root, 'skills', 'nfs-tour', 'SKILL.md'), '\n```\n' + stanza + '\n```\n');
  });
  assert.equal(result.status, 1, 'must exit 1; got: ' + result.combined);
  assert.match(result.combined, /skills\/nfs-tour\/SKILL\.md/);
  assert.match(result.combined, /literal plugin-root environment-variable string/);
});

test('ADR-0024: a same-prefix impostor (a no-op IIFE with the same heredoc) is caught', () => {
  // Shares the canonical first line's prefix and its heredoc opener, but the JS is a no-op, so
  // only an exact match against the canonical stanza can reject it. Planted in nfs-draft, which
  // carries no stanza of its own, so the once-per-file allowance is unspent there.
  const result = plantAndRun('pr-skill-impostor', (root, stanza) => {
    const first = stanza.split('\n')[0];
    const prefix = first.slice(0, first.indexOf('os=require(\'os\');') + 'os=require(\'os\');'.length);
    const impostor = prefix + " })();\" <<'NS_PLUGIN_ROOT'\n" + TOKEN + '\nNS_PLUGIN_ROOT';
    appendFileSync(join(root, 'skills', 'nfs-draft', 'SKILL.md'), '\n```\n' + impostor + '\n```\n');
  });
  assert.equal(result.status, 1, 'must exit 1; got: ' + result.combined);
  assert.match(result.combined, /skills\/nfs-draft\/SKILL\.md/);
});

test('ADR-0024: the canonical stanza with its JS altered is caught even where the stanza belongs', () => {
  const result = plantAndRun('pr-skill-altered', (root, stanza) => {
    const file = join(root, 'skills', 'nfs-tour', 'SKILL.md');
    const altered = stanza.replace(' var cfg=', ' var unused=0; var cfg=');
    writeFileSync(file, readFileSync(file, 'utf8').replace(stanza, altered));
  });
  assert.equal(result.status, 1, 'must exit 1; got: ' + result.combined);
  assert.match(result.combined, /skills\/nfs-tour\/SKILL\.md/);
});

test('ADR-0024: the old double-quoted argument form is no longer sanctioned', () => {
  const result = plantAndRun('pr-skill-oldform', (root, stanza) => {
    const file = join(root, 'skills', 'nfs-tour', 'SKILL.md');
    const first = stanza.split('\n')[0];
    const oldForm = first.slice(0, first.lastIndexOf(" <<'NS_PLUGIN_ROOT'")) + ' -- "' + TOKEN + '"';
    writeFileSync(file, readFileSync(file, 'utf8').replace(stanza, oldForm));
  });
  assert.equal(result.status, 1, 'must exit 1; got: ' + result.combined);
  assert.match(result.combined, /skills\/nfs-tour\/SKILL\.md/);
});

test('ADR-0024: the full canonical stanza copied into README.md is caught (skills only)', () => {
  const result = plantAndRun('pr-readme-stanza', (root, stanza) => {
    appendFileSync(join(root, 'README.md'), '\n```\n' + stanza + '\n```\n');
  });
  assert.equal(result.status, 1, 'must exit 1; got: ' + result.combined);
  assert.match(result.combined, /README\.md/);
  assert.match(result.combined, /literal plugin-root environment-variable string/);
});

test('ADR-0024: a relative "node bin/ns-*" call is still caught in a SKILL.md that carries the stanza', () => {
  const result = plantAndRun('pr-skill-relbin', (root) => {
    appendFileSync(join(root, 'skills', 'nfs-tour', 'SKILL.md'), '\nPlanted: run `node bin/ns-status --project=.` directly.\n');
  });
  assert.equal(result.status, 1, 'must exit 1; got: ' + result.combined);
  assert.match(result.combined, /relative bin invocation/);
});

test('ADR-0024: a missing canonical stanza file is an operational error, not a silent pass', () => {
  const { root, cleanup } = cloneRepoToTemp('pr-no-stanza');
  try {
    rmSync(join(root, 'scripts', 'checks', 'plugin-root-stanza.txt'));
    const result = runClonedChecker(root, SCRIPT);
    assert.equal(result.status, 2, 'must exit 2; got: ' + result.combined);
  } finally {
    cleanup();
  }
});
