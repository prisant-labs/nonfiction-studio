// tests/checks/plugin-root-resolver.test.mjs
// what-it-is:   parity + behavior tests for the shared plugin-root resolver line embedded in
//               the nine CLI-backed skills (nfs-adopt, nfs-build-apparatus, nfs-check-chapter,
//               nfs-doctor, nfs-fact-check, nfs-new-book, nfs-quick-scan, nfs-status-dashboard,
//               nfs-tour)
// what-it-does: (1) extracts the resolver's `node -e "..."` line from each of the nine
//               SKILL.md files under the heading "## Step <n> - (Find|Resolve) the plugin
//               root" and asserts every skill carries it and all nine are byte-identical (the
//               parity guard: a skill that regresses to its own bespoke lookup, or a fix
//               applied to only some skills, is caught here) - (2) executes the extracted JS
//               with node itself (never a real `bash`, so this suite has no shell dependency
//               and runs the same way on both Tier A OS legs) against fixture layouts built in
//               an isolated temp directory, with HOME, USERPROFILE, HOMEDRIVE, HOMEPATH, and
//               CLAUDE_CONFIG_DIR all explicitly controlled per case (os.homedir() reads
//               USERPROFILE on win32 and HOME on POSIX; a case that only sets HOME silently
//               falls back to the real machine home directory on Windows and pollutes the
//               result - see the homedirEnv() helper).
// why:          the post-release clean-install test (2026-09-24) found that a MARKETPLACE
//               install (living at <config>/plugins/cache/<marketplace>/nonfiction-studio/
//               <version>/) broke every CLI-backed skill, because the old resolver's cache
//               fallback (`find ... -maxdepth 3 -name "nonfiction-studio*" | head -1`) matches
//               the marketplace-name-then-nonfiction-studio directory one level up from the
//               actual install root, before the version folder - a directory that never
//               contains bin/ns-stylometry. The new resolver reads
//               <config>/plugins/installed_plugins.json (the authoritative source; its shape is
//               not documented in the resolver line itself, only here and in ADR-0014) first,
//               verifies every candidate by checking for bin/ns-stylometry, ignores a
//               project/local-scope entry whose own projectPath is not the cwd or one of its
//               ancestors (so another project's install can never shadow this one), and only
//               then falls through to the local self-marketplace (settings.json) and cache-scan
//               tiers. A not-found result also prints the config directory it checked, on
//               stderr, so a halting skill can report it without a second resolver call.
//               ADR-0024 (running plugin root first) adds one tier AHEAD of all of that: the
//               command line passes the running plugin's own root - the value Claude Code
//               substitutes into the skill body when the skill loads - as a double-quoted
//               argument after "--", and the resolver takes it when it is absolute and carries
//               bin/ns-stylometry. Without that tier, `claude --plugin-dir <checkout>` on a
//               machine with an installed copy ran the installed copy's CLIs. The value never
//               enters the JS source, so a backslash path cannot become a JS escape; the
//               shell-level tests at the end of this file run the full command line through a
//               real Git Bash (never WSL's bash) with the value substituted as text.
// runner:       node --test "tests/checks/*.test.mjs" (picked up by scripts/test-engines.mjs's
//               tests/checks/*.test.mjs glob - no registration needed elsewhere)

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, realpathSync, rmSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const REPO_ROOT = join(__dirname, '..', '..');

// The CLI-backed skills: the eight this hotfix touched, in the order the bug report names them,
// then nfs-adopt (ADR-0016, adopting an existing book), which runs ns-doctor --adopt-plan.
const SKILLS = [
  'nfs-build-apparatus',
  'nfs-check-chapter',
  'nfs-doctor',
  'nfs-fact-check',
  'nfs-new-book',
  'nfs-quick-scan',
  'nfs-status-dashboard',
  'nfs-tour',
  'nfs-adopt',
];

// Matches "## Step 4 - Resolve the plugin root" and nfs-new-book's "## Step 4 - Find the
// plugin root" alike; step numbers legitimately differ between skills (not part of the parity
// guard), only the resolver line itself must match.
const HEADING_RE = /^## Step \S+ - (?:Resolve|Find) the plugin root\s*$/m;
// Group 1 is the JS source (it never contains a double quote - see the shell-safety tests);
// group 2 is everything after the JS's closing quote: the argument tail that hands the running
// plugin's substituted root to the resolver (ADR-0024, running plugin root first).
const FENCE_LINE_RE = /^node -e "([^"]*)"([^\r\n]*?)\s*$/m;

/**
 * Reads skills/<name>/SKILL.md, finds the plugin-root-resolution heading, and returns the
 * first `node -e "..."` fenced line after it as { js, tail, full } - js is the JS source only,
 * unescaped from its surrounding node -e "..." shell wrapper; tail is the text after the
 * wrapper's closing quote; full is the whole command line - or null if the heading or the
 * line is absent.
 */
function extractResolverParts(skillName) {
  const path = join(REPO_ROOT, 'skills', skillName, 'SKILL.md');
  const text = readFileSync(path, 'utf8');
  const headingMatch = HEADING_RE.exec(text);
  if (!headingMatch) return null;
  const after = text.slice(headingMatch.index);
  // Stop at the next "## " heading so a later, unrelated node -e line in the same file is
  // never mistaken for the resolver.
  const nextHeadingIdx = after.slice(1).search(/^## /m);
  const scoped = nextHeadingIdx === -1 ? after : after.slice(0, nextHeadingIdx + 1);
  const fenceMatch = FENCE_LINE_RE.exec(scoped);
  if (!fenceMatch) return null;
  return { js: fenceMatch[1], tail: fenceMatch[2], full: fenceMatch[0].replace(/\s+$/, '') };
}

/** The resolver's JS source only (see extractResolverParts), or null. */
function extractResolverLine(skillName) {
  const parts = extractResolverParts(skillName);
  return parts === null ? null : parts.js;
}

// ---------------------------------------------------------------------------
// Parity guard
// ---------------------------------------------------------------------------

test('parity: every one of the 8 CLI-backed skills carries the resolver line', () => {
  const missing = [];
  for (const name of SKILLS) {
    if (extractResolverLine(name) === null) missing.push(name);
  }
  assert.deepEqual(missing, [], 'skill(s) missing the "node -e" resolver line under a "Resolve/Find the plugin root" step: ' + missing.join(', '));
});

test('parity: the resolver line is byte-identical across all 8 CLI-backed skills', () => {
  // The whole command line, JS source and argument tail together, so a skill that drops or
  // alters the running-root argument (ADR-0024) is caught as well as one that edits the JS.
  const lines = SKILLS.map((name) => {
    const parts = extractResolverParts(name);
    return { name, line: parts === null ? null : parts.full };
  });
  const present = lines.filter((l) => l.line !== null);
  assert.ok(present.length > 0, 'no skill carried a resolver line at all; run the parity presence test first');
  const reference = present[0].line;
  const mismatched = present.filter((l) => l.line !== reference).map((l) => l.name);
  assert.deepEqual(mismatched, [], 'resolver line differs from ' + present[0].name + ' in: ' + mismatched.join(', '));
});

// The resolver line lives inside a `node -e "..."` bash double-quoted string in every SKILL.md,
// so it must never itself contain a double quote, a backtick, or a backslash (a backslash would
// either escape the closing quote or need doubling, and this repo's ASCII/no-em-dash rule plus
// cross-shell portability both push toward avoiding it entirely). Static proof, not just "it
// happened to work in the fixture runs below" - the actual guarantee this suite gives for
// Windows Git Bash / PowerShell-launched bash / macOS / Linux parity.
test('shell-safety: the resolver line contains no double quote, backtick, or backslash', () => {
  const line = extractResolverLine('nfs-tour');
  assert.ok(line, 'nfs-tour must carry the resolver line for this test to mean anything');
  assert.doesNotMatch(line, /["`\\]/, 'a double quote, backtick, or backslash in the resolver line breaks the surrounding node -e "..." wrapper on at least one shell');
});

// A bare "!" is also a portability hazard, but narrower than the three characters above: an
// INTERACTIVE bash or zsh with history expansion on (the default in a login shell) treats
// "!" followed directly by a word character as a history-event reference and aborts with
// "event not found" before node ever runs - confirmed with `history -p` under `set -H` for
// forms like "!p" and "!best", never for "!==" or "!='user'" (bash's own history-expansion
// rule excludes "!" immediately followed by "="). Neither non-interactive bash (what the Bash
// tool actually runs) nor PowerShell is affected either way; this test exists for an author who
// copies the documented command into their own interactive shell. "$" is also forbidden: this
// resolver never needs shell interpolation, and a stray "$" inside the double-quoted node -e
// wrapper is a latent variable-expansion hazard even where it happens not to fire today.
test('shell-safety: the resolver line contains no "$", and no "!" immediately followed by a word character or "("', () => {
  const line = extractResolverLine('nfs-tour');
  assert.ok(line, 'nfs-tour must carry the resolver line for this test to mean anything');
  assert.doesNotMatch(line, /\$/, 'a "$" in the resolver line is a shell-interpolation hazard inside the double-quoted node -e wrapper');
  assert.doesNotMatch(line, /![\w(]/, 'a "!" directly followed by a word character or "(" triggers bash/zsh history expansion ("event not found") when pasted into an interactive shell; "!==" and "!=" are unaffected and remain allowed');
});

// ---------------------------------------------------------------------------
// Execution harness
// ---------------------------------------------------------------------------

const cleanupDirs = [];

function mktemp(label) {
  const dir = mkdtempSync(join(tmpdir(), 'nfs-resolver-' + label + '-'));
  cleanupDirs.push(dir);
  return dir;
}

function touchStylometry(root) {
  mkdirSync(join(root, 'bin'), { recursive: true });
  writeFileSync(join(root, 'bin', 'ns-stylometry'), '#!/usr/bin/env node\n');
}

/**
 * Runs the extracted resolver JS with node itself (process.execPath -e <js>), never a shell -
 * so this suite has no dependency on bash being present on the runner, and the same code path
 * exercises identically on both Tier A OS legs. HOME, USERPROFILE, HOMEDRIVE, and HOMEPATH are
 * all pointed at `home` (os.homedir() reads USERPROFILE on win32 and HOME on POSIX; setting
 * only one silently leaks the real machine's home directory into the test on the other
 * platform). CLAUDE_CONFIG_DIR is deleted unless the case passes one explicitly.
 */
function runResolver(js, { cwd, home, configDir, args } = {}) {
  const env = { ...process.env };
  if (home !== undefined) {
    env.HOME = home;
    env.USERPROFILE = home;
    env.HOMEDRIVE = '';
    env.HOMEPATH = '';
  }
  if (configDir === undefined) {
    delete env.CLAUDE_CONFIG_DIR;
  } else {
    env.CLAUDE_CONFIG_DIR = configDir;
  }
  // args, when given, follow the JS exactly as the shipped command line passes them (after a
  // "--" separator), so process.argv[1] inside the resolver is the first of them.
  const argv = args === undefined ? ['-e', js] : ['-e', js, '--', ...args];
  const result = spawnSync(process.execPath, argv, {
    cwd: cwd ?? home,
    env,
    encoding: 'utf8',
  });
  return {
    stdout: (result.stdout ?? '').trim(),
    status: result.status,
    stderr: result.stderr ?? '',
  };
}

/** Native realpath, so a Windows temp dir's 8.3 short-name / case quirks never cause a false mismatch. */
function real(p) {
  return realpathSync.native(p);
}

test.after(() => {
  for (const d of cleanupDirs) {
    try { rmSync(d, { recursive: true, force: true }); } catch { /* best-effort */ }
  }
});

// One resolver line, read once, reused by every execution test below.
const RESOLVER_JS = extractResolverLine('nfs-tour');

test('fixture: marketplace install via installed_plugins.json (version subfolder) resolves to the install path', () => {
  assert.ok(RESOLVER_JS, 'resolver line must be present before running fixture tests (see the parity tests above)');
  const home = mktemp('marketplace');
  const cfg = join(home, '.claude');
  const installRoot = join(cfg, 'plugins', 'cache', 'prisant-labs', 'nonfiction-studio', '0.1.0');
  touchStylometry(installRoot);
  mkdirSync(join(cfg, 'plugins'), { recursive: true });
  writeFileSync(join(cfg, 'plugins', 'installed_plugins.json'), JSON.stringify({
    version: 2,
    plugins: { 'nonfiction-studio@prisant-labs': [{ scope: 'user', installPath: installRoot, version: '0.1.0' }] },
  }));

  const { stdout, status } = runResolver(RESOLVER_JS, { home });
  assert.equal(status, 0);
  assert.equal(real(stdout), real(installRoot));
});

test('fixture: installPath written with Windows-style backslashes (as installed_plugins.json stores it on win32) still resolves', () => {
  const home = mktemp('winpath');
  const cfg = join(home, '.claude');
  const installRoot = join(cfg, 'plugins', 'cache', 'prisant-labs', 'nonfiction-studio', '0.1.0');
  touchStylometry(installRoot);
  mkdirSync(join(cfg, 'plugins'), { recursive: true });
  // Simulate the literal on-disk JSON shape: a win32 installPath is backslash-separated; a
  // POSIX one is forward-slash-separated. Only the platform-native form is expected to
  // resolve via fs.existsSync/path.join, so this test writes whichever form this process's
  // own platform actually produces (this fixture proves the resolver does not mis-handle the
  // separator its own OS writes, not that it cross-parses a foreign OS's separator).
  const installPathForJson = process.platform === 'win32' ? installRoot.split('/').join('\\') : installRoot;
  writeFileSync(join(cfg, 'plugins', 'installed_plugins.json'), JSON.stringify({
    version: 2,
    plugins: { 'nonfiction-studio@prisant-labs': [{ scope: 'user', installPath: installPathForJson, version: '0.1.0' }] },
  }));

  const { stdout, status } = runResolver(RESOLVER_JS, { home });
  assert.equal(status, 0);
  assert.equal(real(stdout), real(installRoot));
});

test('fixture: two installed versions -> the newer version wins', () => {
  const home = mktemp('two-versions');
  const cfg = join(home, '.claude');
  const older = join(cfg, 'plugins', 'cache', 'prisant-labs', 'nonfiction-studio', '0.1.0');
  const newer = join(cfg, 'plugins', 'cache', 'prisant-labs', 'nonfiction-studio', '0.1.1');
  touchStylometry(older);
  touchStylometry(newer);
  mkdirSync(join(cfg, 'plugins'), { recursive: true });
  writeFileSync(join(cfg, 'plugins', 'installed_plugins.json'), JSON.stringify({
    version: 2,
    plugins: {
      'nonfiction-studio@prisant-labs': [
        { scope: 'user', installPath: older, version: '0.1.0' },
        { scope: 'user', installPath: newer, version: '0.1.1' },
      ],
    },
  }));

  const { stdout, status } = runResolver(RESOLVER_JS, { home });
  assert.equal(status, 0);
  assert.equal(real(stdout), real(newer));
});

test('fixture: project-scope and user-scope entries at the same version -> user scope wins the tie', () => {
  const home = mktemp('scope-tie');
  const cfg = join(home, '.claude');
  const projectRoot = join(cfg, 'plugins', 'cache', 'proj-marketplace', 'nonfiction-studio', '0.1.0');
  const userRoot = join(cfg, 'plugins', 'cache', 'prisant-labs', 'nonfiction-studio', '0.1.0');
  touchStylometry(projectRoot);
  touchStylometry(userRoot);
  mkdirSync(join(cfg, 'plugins'), { recursive: true });
  writeFileSync(join(cfg, 'plugins', 'installed_plugins.json'), JSON.stringify({
    version: 2,
    plugins: {
      'nonfiction-studio@prisant-labs': [
        { scope: 'project', installPath: projectRoot, version: '0.1.0' },
        { scope: 'user', installPath: userRoot, version: '0.1.0' },
      ],
    },
  }));

  const { stdout, status } = runResolver(RESOLVER_JS, { home });
  assert.equal(status, 0);
  assert.equal(real(stdout), real(userRoot));
});

test('fixture: installed_plugins.json missing -> falls through to the modern cache-scan layout and finds the version folder', () => {
  const home = mktemp('no-installed-json');
  const cfg = join(home, '.claude');
  const root = join(cfg, 'plugins', 'cache', 'prisant-labs', 'nonfiction-studio', '0.1.0');
  touchStylometry(root);

  const { stdout, status } = runResolver(RESOLVER_JS, { home });
  assert.equal(status, 0);
  assert.equal(real(stdout), real(root));
});

test('fixture: legacy flat cache layout (<config>/plugins/cache/nonfiction-studio*/, no marketplace or version subfolder) still resolves', () => {
  const home = mktemp('legacy-flat');
  const cfg = join(home, '.claude');
  const root = join(cfg, 'plugins', 'cache', 'nonfiction-studio-legacy');
  touchStylometry(root);

  const { stdout, status } = runResolver(RESOLVER_JS, { home });
  assert.equal(status, 0);
  assert.equal(real(stdout), real(root));
});

test('fixture: the modern versioned cache scan wins even when a legacy-shaped nested self-marketplace directory also exists', () => {
  // The self-marketplace is itself named "nonfiction-studio", so a local self-marketplace
  // install can legitimately land at cache/nonfiction-studio/nonfiction-studio/<ver>/ - a path
  // that also matches the legacy flat-layout glob (cache/nonfiction-studio*/) one level too
  // early. The modern versioned scan must win regardless of directory iteration order.
  const home = mktemp('legacy-vs-modern');
  const cfg = join(home, '.claude');
  const versioned = join(cfg, 'plugins', 'cache', 'prisant-labs', 'nonfiction-studio', '0.1.0');
  const nestedLegacyShaped = join(cfg, 'plugins', 'cache', 'nonfiction-studio', 'nonfiction-studio', '0.0.9');
  touchStylometry(versioned);
  touchStylometry(nestedLegacyShaped);

  const { stdout, status } = runResolver(RESOLVER_JS, { home });
  assert.equal(status, 0);
  assert.equal(real(stdout), real(versioned));
});

test('fixture: local self-marketplace via settings.json extraKnownMarketplaces resolves when bin/ns-stylometry is present there', () => {
  const home = mktemp('self-marketplace');
  const cfg = join(home, '.claude');
  const devRoot = join(home, 'dev-checkout');
  touchStylometry(devRoot);
  mkdirSync(cfg, { recursive: true });
  writeFileSync(join(cfg, 'settings.json'), JSON.stringify({
    extraKnownMarketplaces: { 'nonfiction-studio': { source: { path: devRoot } } },
  }));

  const { stdout, status } = runResolver(RESOLVER_JS, { home });
  assert.equal(status, 0);
  assert.equal(real(stdout), real(devRoot));
});

test('fixture: settings.json self-marketplace path without bin/ns-stylometry is rejected, not trusted blindly', () => {
  const home = mktemp('self-marketplace-unverified');
  const cfg = join(home, '.claude');
  const devRoot = join(home, 'dev-checkout-empty');
  mkdirSync(devRoot, { recursive: true }); // exists, but no bin/ns-stylometry
  mkdirSync(cfg, { recursive: true });
  writeFileSync(join(cfg, 'settings.json'), JSON.stringify({
    extraKnownMarketplaces: { 'nonfiction-studio': { source: { path: devRoot } } },
  }));

  const { stdout, status } = runResolver(RESOLVER_JS, { home });
  assert.equal(status, 0);
  assert.equal(stdout, 'not-found');
});

test('fixture: dev mode (cwd itself carries bin/ns-stylometry, nothing else present) resolves to cwd', () => {
  const home = mktemp('dev-mode-home');
  const cwd = mktemp('dev-mode-cwd');
  touchStylometry(cwd);

  const { stdout, status } = runResolver(RESOLVER_JS, { home, cwd });
  assert.equal(status, 0);
  assert.equal(real(stdout), real(cwd));
});

test('fixture: nothing resolves anywhere -> prints not-found, exit 0 (never throws)', () => {
  const home = mktemp('nothing-home');
  const cwd = mktemp('nothing-cwd');

  const { stdout, status } = runResolver(RESOLVER_JS, { home, cwd });
  assert.equal(status, 0);
  assert.equal(stdout, 'not-found');
});

test('fixture: malformed installed_plugins.json and settings.json -> no throw, falls through to cache scan', () => {
  const home = mktemp('malformed-json');
  const cfg = join(home, '.claude');
  mkdirSync(join(cfg, 'plugins'), { recursive: true });
  writeFileSync(join(cfg, 'plugins', 'installed_plugins.json'), '{not valid json,,,');
  writeFileSync(join(cfg, 'settings.json'), '{also not valid json');
  const root = join(cfg, 'plugins', 'cache', 'prisant-labs', 'nonfiction-studio', '0.1.0');
  touchStylometry(root);

  const { stdout, status, stderr } = runResolver(RESOLVER_JS, { home });
  assert.equal(status, 0, 'malformed JSON must never crash the resolver; stderr: ' + stderr);
  assert.equal(real(stdout), real(root));
});

test('fixture: CLAUDE_CONFIG_DIR is honored over HOME/USERPROFILE when both point at a real install', () => {
  const home = mktemp('config-dir-home');
  const homeRoot = join(home, '.claude', 'plugins', 'cache', 'prisant-labs', 'nonfiction-studio', '0.1.0');
  touchStylometry(homeRoot);

  const altConfig = mktemp('config-dir-alt');
  const altRoot = join(altConfig, 'plugins', 'cache', 'prisant-labs', 'nonfiction-studio', '0.1.0');
  touchStylometry(altRoot);

  const { stdout, status } = runResolver(RESOLVER_JS, { home, cwd: home, configDir: altConfig });
  assert.equal(status, 0);
  assert.equal(real(stdout), real(altRoot));
  assert.notEqual(real(stdout), real(homeRoot));
});

test('fixture: a stale installed_plugins.json entry (its version folder missing) never shadows a real, older entry', () => {
  // A wiped cache, or a newer version merely listed but not yet unpacked, must not win the
  // version comparison just because it sorts higher - has() is the gate, not the version string
  // alone. Mutating the resolver to drop the has(p) check on this tier (leaving only "if(p==null)
  // continue;") leaves every other fixture in this file green; only this one goes red.
  const home = mktemp('stale-entry');
  const cfg = join(home, '.claude');
  const staleNewer = join(cfg, 'plugins', 'cache', 'prisant-labs', 'nonfiction-studio', '0.1.2'); // never created
  const realOlder = join(cfg, 'plugins', 'cache', 'prisant-labs', 'nonfiction-studio', '0.1.1');
  touchStylometry(realOlder);
  mkdirSync(join(cfg, 'plugins'), { recursive: true });
  writeFileSync(join(cfg, 'plugins', 'installed_plugins.json'), JSON.stringify({
    version: 2,
    plugins: {
      'nonfiction-studio@prisant-labs': [
        { scope: 'user', installPath: staleNewer, version: '0.1.2' },
        { scope: 'user', installPath: realOlder, version: '0.1.1' },
      ],
    },
  }));

  const { stdout, status } = runResolver(RESOLVER_JS, { home });
  assert.equal(status, 0);
  assert.equal(real(stdout), real(realOlder));
});

// ---------------------------------------------------------------------------
// F5: project/local-scope entries are ignored unless the current working directory is the
// entry's own projectPath or a descendant of it. Without this, a "local"-scope install for one
// project could out-version and shadow a "user"-scope (or another project's) install everywhere
// the resolver runs, which is exactly the shape this machine's own real installed_plugins.json
// carries for several other plugins (several "local"-scope entries at different versions for
// different projects).
// ---------------------------------------------------------------------------

test('fixture: a local-scope entry for a DIFFERENT project is ignored even though its version is newer', () => {
  const home = mktemp('f5-diff-project');
  const cwdA = mktemp('f5-project-a');
  const projectBPath = mktemp('f5-project-b');
  const cfg = join(home, '.claude');
  const userRoot = join(cfg, 'plugins', 'cache', 'prisant-labs', 'nonfiction-studio', '0.1.1');
  const localRootForB = join(cfg, 'plugins', 'cache', 'prisant-labs', 'nonfiction-studio', '0.1.2');
  touchStylometry(userRoot);
  touchStylometry(localRootForB);
  mkdirSync(join(cfg, 'plugins'), { recursive: true });
  writeFileSync(join(cfg, 'plugins', 'installed_plugins.json'), JSON.stringify({
    version: 2,
    plugins: {
      'nonfiction-studio@prisant-labs': [
        { scope: 'user', installPath: userRoot, version: '0.1.1' },
        { scope: 'local', installPath: localRootForB, version: '0.1.2', projectPath: projectBPath },
      ],
    },
  }));

  const { stdout, status } = runResolver(RESOLVER_JS, { home, cwd: cwdA });
  assert.equal(status, 0);
  assert.equal(real(stdout), real(userRoot), 'must resolve to the user-scope 0.1.1, not another project\'s local-scope 0.1.2');
});

test('fixture: a local-scope entry for the CURRENT project (cwd matches projectPath) is honored and wins on version', () => {
  const home = mktemp('f5-same-project');
  const projectPath = mktemp('f5-project-self');
  const cfg = join(home, '.claude');
  const userRoot = join(cfg, 'plugins', 'cache', 'prisant-labs', 'nonfiction-studio', '0.1.1');
  const localRoot = join(cfg, 'plugins', 'cache', 'prisant-labs', 'nonfiction-studio', '0.1.2');
  touchStylometry(userRoot);
  touchStylometry(localRoot);
  mkdirSync(join(cfg, 'plugins'), { recursive: true });
  writeFileSync(join(cfg, 'plugins', 'installed_plugins.json'), JSON.stringify({
    version: 2,
    plugins: {
      'nonfiction-studio@prisant-labs': [
        { scope: 'user', installPath: userRoot, version: '0.1.1' },
        { scope: 'local', installPath: localRoot, version: '0.1.2', projectPath: projectPath },
      ],
    },
  }));

  const { stdout, status } = runResolver(RESOLVER_JS, { home, cwd: projectPath });
  assert.equal(status, 0);
  assert.equal(real(stdout), real(localRoot), 'the newer local-scope install must win when cwd is that project');
});

test('fixture: cwd is a SUBDIRECTORY of the project path -> the local-scope entry still matches (ancestor check)', () => {
  const home = mktemp('f5-subdir');
  const projectPath = mktemp('f5-project-parent');
  const subdir = join(projectPath, 'chapters', 'ch01');
  mkdirSync(subdir, { recursive: true });
  const cfg = join(home, '.claude');
  const localRoot = join(cfg, 'plugins', 'cache', 'prisant-labs', 'nonfiction-studio', '0.1.2');
  touchStylometry(localRoot);
  mkdirSync(join(cfg, 'plugins'), { recursive: true });
  writeFileSync(join(cfg, 'plugins', 'installed_plugins.json'), JSON.stringify({
    version: 2,
    plugins: {
      'nonfiction-studio@prisant-labs': [
        { scope: 'local', installPath: localRoot, version: '0.1.2', projectPath: projectPath },
      ],
    },
  }));

  const { stdout, status } = runResolver(RESOLVER_JS, { home, cwd: subdir });
  assert.equal(status, 0);
  assert.equal(real(stdout), real(localRoot));
});

test('fixture: a sibling project whose path merely shares a prefix (proj vs proj-2) does NOT match a local-scope entry', () => {
  const home = mktemp('f5-sibling');
  const projectPath = mktemp('f5-proj');
  const siblingCwd = projectPath + '-2';
  mkdirSync(siblingCwd, { recursive: true });
  const cfg = join(home, '.claude');
  const userRoot = join(cfg, 'plugins', 'cache', 'prisant-labs', 'nonfiction-studio', '0.1.1');
  const localRoot = join(cfg, 'plugins', 'cache', 'prisant-labs', 'nonfiction-studio', '0.1.2');
  touchStylometry(userRoot);
  touchStylometry(localRoot);
  mkdirSync(join(cfg, 'plugins'), { recursive: true });
  writeFileSync(join(cfg, 'plugins', 'installed_plugins.json'), JSON.stringify({
    version: 2,
    plugins: {
      'nonfiction-studio@prisant-labs': [
        { scope: 'user', installPath: userRoot, version: '0.1.1' },
        { scope: 'local', installPath: localRoot, version: '0.1.2', projectPath: projectPath },
      ],
    },
  }));

  const { stdout, status } = runResolver(RESOLVER_JS, { home, cwd: siblingCwd });
  assert.equal(status, 0);
  assert.equal(real(stdout), real(userRoot), 'a cwd that only shares a string prefix with projectPath is a different project; the user-scope install must win');
});

test('fixture: on Windows, a projectPath recorded with a different drive-letter case still matches the current project', { skip: process.platform !== 'win32' }, () => {
  const home = mktemp('f5-case');
  const projectPath = mktemp('f5-proj-case');
  const first = projectPath.charAt(0);
  const swapped = (first === first.toUpperCase() ? first.toLowerCase() : first.toUpperCase()) + projectPath.slice(1);
  const cfg = join(home, '.claude');
  const userRoot = join(cfg, 'plugins', 'cache', 'prisant-labs', 'nonfiction-studio', '0.1.1');
  const localRoot = join(cfg, 'plugins', 'cache', 'prisant-labs', 'nonfiction-studio', '0.1.2');
  touchStylometry(userRoot);
  touchStylometry(localRoot);
  mkdirSync(join(cfg, 'plugins'), { recursive: true });
  writeFileSync(join(cfg, 'plugins', 'installed_plugins.json'), JSON.stringify({
    version: 2,
    plugins: {
      'nonfiction-studio@prisant-labs': [
        { scope: 'user', installPath: userRoot, version: '0.1.1' },
        { scope: 'local', installPath: localRoot, version: '0.1.2', projectPath: swapped },
      ],
    },
  }));

  const { stdout, status } = runResolver(RESOLVER_JS, { home, cwd: projectPath });
  assert.equal(status, 0);
  assert.equal(real(stdout), real(localRoot), 'Windows paths are case-insensitive; the in-project local-scope install must still be recognized');
});

test('fixture: a foreign-project local-scope entry with no backing directory anywhere else -> the entries tier skips it, not-found', () => {
  // installPath verifies (has() would pass), and nothing separately matches the cache-scan
  // fallback tier's own naming convention, so a resolve here could only come from the
  // entries-tier match this test proves is skipped.
  const home = mktemp('f5-foreign-no-fallback');
  const cwdA = mktemp('f5-cwd-a2');
  const projectBPath = mktemp('f5-project-b2');
  const cfg = join(home, '.claude');
  const outsideCacheLayout = join(home, 'elsewhere', 'not-in-cache-layout');
  touchStylometry(outsideCacheLayout);
  mkdirSync(join(cfg, 'plugins'), { recursive: true });
  writeFileSync(join(cfg, 'plugins', 'installed_plugins.json'), JSON.stringify({
    version: 2,
    plugins: {
      'nonfiction-studio@prisant-labs': [
        { scope: 'local', installPath: outsideCacheLayout, version: '0.1.2', projectPath: projectBPath },
      ],
    },
  }));

  const { stdout, status } = runResolver(RESOLVER_JS, { home, cwd: cwdA });
  assert.equal(status, 0);
  assert.equal(stdout, 'not-found');
});

// ---------------------------------------------------------------------------
// F9: a not-found result also prints the config directory the resolver actually checked, on
// stderr, so a halting skill can report it without deriving CLAUDE_CONFIG_DIR-vs-HOME itself
// (which it cannot do reliably: the resolver's own stdout carries only the sentinel).
// ---------------------------------------------------------------------------

test('fixture: not-found also prints the config dir checked, on stderr', () => {
  const home = mktemp('f9-home');
  const cwd = mktemp('f9-cwd');
  const { stdout, status, stderr } = runResolver(RESOLVER_JS, { home, cwd });
  assert.equal(status, 0);
  assert.equal(stdout, 'not-found');
  assert.equal(stderr.trim(), join(home, '.claude'));
});

test('fixture: not-found stderr honors CLAUDE_CONFIG_DIR over HOME', () => {
  const home = mktemp('f9-home2');
  const cwd = mktemp('f9-cwd2');
  const altConfig = mktemp('f9-altcfg');
  const { stdout, status, stderr } = runResolver(RESOLVER_JS, { home, cwd, configDir: altConfig });
  assert.equal(status, 0);
  assert.equal(stdout, 'not-found');
  assert.equal(stderr.trim(), altConfig);
});

// ---------------------------------------------------------------------------
// Regression proof: the OLD design (documented in scripts/checks/check-plugin-root.mjs's own
// header before this fix, and in this fix's commit history) fails against exactly the layout
// this bug report is about. Reimplemented here in pure Node rather than shelling out to a real
// `find` binary, so this test carries no dependency on a POSIX `find` being on PATH (not
// guaranteed on a Windows Tier A runner outside a bash invocation) and stays fully
// deterministic. Mirrors `find "$config/plugins/cache" -maxdepth 3 -type d -name
// "nonfiction-studio*" | head -1` closely enough to prove the point: it matches the
// marketplace-name-then-nonfiction-studio directory one level above the real install root,
// which never contains bin/ns-stylometry.
// ---------------------------------------------------------------------------

function oldFindMaxdepth3(cacheRoot) {
  const matches = [];
  function walk(dir, depth) {
    if (depth > 3) return;
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      const full = join(dir, e.name);
      if (e.name.indexOf('nonfiction-studio') === 0) matches.push(full);
      walk(full, depth + 1);
    }
  }
  if (existsSync(cacheRoot)) walk(cacheRoot, 1);
  return matches[0]; // "head -1"
}

test('regression proof: the OLD cache-fallback shape (maxdepth 3, first match) resolves to a directory with no bin/ns-stylometry on a marketplace install', () => {
  const home = mktemp('old-design-regression');
  const cfg = join(home, '.claude');
  const installRoot = join(cfg, 'plugins', 'cache', 'prisant-labs', 'nonfiction-studio', '0.1.0');
  touchStylometry(installRoot);

  const oldResolved = oldFindMaxdepth3(join(cfg, 'plugins', 'cache'));
  assert.ok(oldResolved, 'the old maxdepth-3 scan must find something in this fixture');
  assert.equal(real(oldResolved), real(join(cfg, 'plugins', 'cache', 'prisant-labs', 'nonfiction-studio')));

  assert.equal(
    existsSync(join(oldResolved, 'bin', 'ns-stylometry')),
    false,
    'RED: the OLD resolution lands one directory above the real install root and bin/ns-stylometry does not exist there - this is the marketplace-install bug this hotfix fixes'
  );

  // The NEW resolver, run against the identical fixture, must succeed.
  const { stdout, status } = runResolver(RESOLVER_JS, { home });
  assert.equal(status, 0);
  assert.equal(real(stdout), real(installRoot), 'GREEN: the new resolver finds the real install root the old one missed');
});

// ---------------------------------------------------------------------------
// ADR-0024 (running plugin root first): the running plugin's own root, substituted by Claude
// Code into the skill body when the skill loads, is the resolver's FIRST candidate, verified
// exactly like every other tier (absolute, and bin/ns-stylometry exists under it). It reaches
// the resolver as a command-line argument read from process.argv, never as JS source. Every
// case that is not a verified plugin root - an empty value, the unsubstituted token text on a
// surface that does not substitute, a real directory that is not a plugin root - falls through
// to the unchanged installed_plugins.json-first chain above.
// ---------------------------------------------------------------------------

// The token Claude Code substitutes inline in a plugin skill's Markdown body.
const ROOT_TOKEN = '${CLAUDE_PLUGIN_ROOT}';
// The exact argument tail every skill's resolver line must end with: a "--" separator (a value
// starting with "-" would otherwise be parsed as a node option) and the token inside double
// quotes. Double, not single, quotes: a single-quoted value dies with a shell syntax error on
// any path holding an apostrophe (a profile folder such as O'Brien), which would kill the
// resolver outright; inside double quotes a backslash before an ordinary character stays
// literal, so a Windows path such as ...\nonfiction-studio\0.2.4 reaches node byte-for-byte.
// The remaining double-quote hazards ("$", a backtick, a trailing backslash) are recorded in
// ADR-0024; the realistic ones degrade to a fall-through rather than a crash.
const EXPECTED_TAIL = ' -- "' + ROOT_TOKEN + '"';

/**
 * A fixture home whose installed_plugins.json carries one verified user-scope install, so
 * "fell through to the existing chain" is observable as "resolved to this install".
 */
function homeWithInstalledCopy(label) {
  const home = mktemp(label);
  const cfg = join(home, '.claude');
  const installRoot = join(cfg, 'plugins', 'cache', 'prisant-labs', 'nonfiction-studio', '0.2.4');
  touchStylometry(installRoot);
  mkdirSync(join(cfg, 'plugins'), { recursive: true });
  writeFileSync(join(cfg, 'plugins', 'installed_plugins.json'), JSON.stringify({
    version: 2,
    plugins: { 'nonfiction-studio@prisant-labs': [{ scope: 'user', installPath: installRoot, version: '0.2.4' }] },
  }));
  return { home, installRoot };
}

/**
 * A running plugin root whose path carries the JS-escape hazards the design must survive: a
 * segment starting with "n" (backslash-n on Windows), one starting with "0" (backslash-zero),
 * and a space. Built with the platform's own separator, so on win32 the returned string is a
 * genuine backslash path.
 */
function runningRoot(label) {
  const base = mktemp(label);
  const root = join(base, 'my plugins', 'nonfiction-studio', '0.2.5');
  touchStylometry(root);
  return root;
}

test('running root: the tail is exactly -- "<token>" in every skill, and the token never enters the JS source', () => {
  const bad = [];
  for (const name of SKILLS) {
    const parts = extractResolverParts(name);
    if (parts === null) { bad.push(name + ' (no resolver line)'); continue; }
    if (parts.tail !== EXPECTED_TAIL) bad.push(name + ' (tail ' + JSON.stringify(parts.tail) + ')');
    if (parts.js.indexOf('CLAUDE_PLUGIN_ROOT') !== -1) bad.push(name + ' (token inside the JS source)');
  }
  assert.deepEqual(bad, [], 'every resolver line must end with ' + JSON.stringify(EXPECTED_TAIL) + ' and keep the token out of the JS');
});

test('running root: a valid substituted root is preferred over an installed copy', () => {
  const { home, installRoot } = homeWithInstalledCopy('rr-preferred');
  const root = runningRoot('rr-preferred-run');
  const { stdout, status } = runResolver(RESOLVER_JS, { home, args: [root] });
  assert.equal(status, 0);
  assert.equal(real(stdout), real(root));
  assert.notEqual(real(stdout), real(installRoot));
});

test('running root: a backslash path with \\n and \\0 segments resolves byte-for-byte (win32 native form)', { skip: process.platform !== 'win32' && 'backslash is not a separator on this platform; the POSIX case below covers literal backslashes' }, () => {
  const { home } = homeWithInstalledCopy('rr-backslash');
  const root = runningRoot('rr-backslash-run');
  const backslashed = root.split('/').join('\\');
  assert.match(backslashed, /\\nonfiction-studio\\0\.2\.5$/, 'fixture must carry the \\n and \\0 segments it claims to');
  const { stdout, status } = runResolver(RESOLVER_JS, { home, args: [backslashed] });
  assert.equal(status, 0);
  assert.equal(stdout, backslashed, 'the resolver must print the value it was given, unaltered');
});

test('running root: on POSIX, a directory name containing literal backslashes still resolves', { skip: process.platform === 'win32' && 'backslash is the separator on win32; the case above covers it' }, () => {
  const { home } = homeWithInstalledCopy('rr-posix-backslash');
  const base = mktemp('rr-posix-backslash-run');
  const root = join(base, 'odd\\nonfiction-studio\\0.2.5');
  touchStylometry(root);
  const { stdout, status } = runResolver(RESOLVER_JS, { home, args: [root] });
  assert.equal(status, 0);
  assert.equal(stdout, root);
});

test('running root: a path with a space resolves', () => {
  const { home } = homeWithInstalledCopy('rr-space');
  const root = runningRoot('rr space run');
  assert.match(root, / /);
  const { stdout, status } = runResolver(RESOLVER_JS, { home, args: [root] });
  assert.equal(status, 0);
  assert.equal(real(stdout), real(root));
});

test('running root: an empty value falls through to the existing chain', () => {
  const { home, installRoot } = homeWithInstalledCopy('rr-empty');
  const { stdout, status } = runResolver(RESOLVER_JS, { home, args: [''] });
  assert.equal(status, 0);
  assert.equal(real(stdout), real(installRoot));
});

test('running root: an empty value is not mistaken for the cwd when the cwd is itself a plugin root', () => {
  // has('') checks bin/ns-stylometry relative to the cwd, so a resolver that accepted an empty
  // value on has() alone would print an empty line from inside a dev checkout. The absolute-
  // path gate is what stops that; the existing chain (installed copy first) must still win.
  const { home, installRoot } = homeWithInstalledCopy('rr-empty-devcwd');
  const cwd = mktemp('rr-empty-devcwd-cwd');
  touchStylometry(cwd);
  const { stdout, status } = runResolver(RESOLVER_JS, { home, cwd, args: [''] });
  assert.equal(status, 0);
  assert.notEqual(stdout, '', 'an empty value must never be printed as the plugin root');
  assert.equal(real(stdout), real(installRoot));
});

test('running root: the unsubstituted token text falls through to the existing chain', () => {
  const { home, installRoot } = homeWithInstalledCopy('rr-literal');
  const { stdout, status } = runResolver(RESOLVER_JS, { home, args: [ROOT_TOKEN] });
  assert.equal(status, 0);
  assert.equal(real(stdout), real(installRoot));
});

test('running root: a real directory that is not a plugin root falls through to the existing chain', () => {
  const { home, installRoot } = homeWithInstalledCopy('rr-nonplugin');
  const notPlugin = mktemp('rr-nonplugin-dir');
  const { stdout, status } = runResolver(RESOLVER_JS, { home, args: [notPlugin] });
  assert.equal(status, 0);
  assert.equal(real(stdout), real(installRoot));
});

test('running root: a non-plugin value with nothing else installed still ends in not-found, never a throw', () => {
  const home = mktemp('rr-nothing');
  const cwd = mktemp('rr-nothing-cwd');
  const { stdout, status } = runResolver(RESOLVER_JS, { home, cwd, args: [join(home, 'does-not-exist')] });
  assert.equal(status, 0);
  assert.equal(stdout, 'not-found');
});

// ---------------------------------------------------------------------------
// Shell level: the hazard ADR-0024 designs around is the shell, not node, so these cases take
// the skill's full command line, replace the token with a value as plain text (what Claude
// Code's substitution does to the Markdown body), and run the result through a real bash. On
// win32 that must be Git Bash - the shell Claude Code's Bash tool runs - never WSL's bash.exe,
// which plain "bash" on PATH can resolve to; resolveGitBash() below is the same lookup
// tests/checks/new-book-existence-check.test.mjs uses. Skipped, with the reason, only when no
// Git Bash can be found.
// ---------------------------------------------------------------------------

function resolveGitBash() {
  if (process.platform !== 'win32') return { bash: 'bash', usrBin: null };
  const override = process.env.NFS_TEST_GIT_BASH;
  if (override) return { bash: existsSync(override) ? override : null, usrBin: null };
  let execPath;
  try {
    execPath = execFileSync('git', ['--exec-path'], { encoding: 'utf8' }).trim();
  } catch {
    return { bash: null, usrBin: null };
  }
  if (!execPath) return { bash: null, usrBin: null };
  let root = execPath;
  for (let i = 0; i < 3; i++) root = dirname(root);
  const usrBin = join(root, 'usr', 'bin');
  for (const rel of [['bin', 'bash.exe'], ['usr', 'bin', 'bash.exe']]) {
    const candidate = join(root, ...rel);
    if (existsSync(candidate)) return { bash: candidate, usrBin };
  }
  return { bash: null, usrBin: null };
}

const { bash: BASH, usrBin: USR_BIN } = resolveGitBash();
const NEEDS_BASH = {
  skip: BASH === null && 'no Git Bash found (checked NFS_TEST_GIT_BASH and the git --exec-path walk); refusing to fall back to WSL bash',
};

/** The full shipped command line, with node replaced by this process's own node binary. */
const RESOLVER_FULL = (extractResolverParts('nfs-tour') || { full: '' }).full;

function runResolverViaBash(value, { home, cwd } = {}) {
  assert.ok(RESOLVER_FULL.startsWith('node -e "'), 'the resolver line must start with node -e "');
  const nodeForBash = process.execPath.split('\\').join('/');
  const substituted = RESOLVER_FULL.split(ROOT_TOKEN).join(value);
  const command = '"' + nodeForBash + '"' + substituted.slice('node'.length);
  const env = { ...process.env, HOME: home, USERPROFILE: home, HOMEDRIVE: '', HOMEPATH: '' };
  delete env.CLAUDE_CONFIG_DIR;
  delete env.CLAUDE_PLUGIN_ROOT;
  if (USR_BIN) {
    const pathKey = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') || 'PATH';
    env[pathKey] = USR_BIN + ';' + (env[pathKey] || '');
  }
  const result = spawnSync(BASH, ['-c', command], { cwd: cwd ?? home, env, encoding: 'utf8' });
  return { stdout: (result.stdout ?? '').trim(), status: result.status, stderr: result.stderr ?? '' };
}

test('shell: a substituted backslash/space path survives the real shell and wins', NEEDS_BASH, () => {
  const { home, installRoot } = homeWithInstalledCopy('sh-path');
  const root = runningRoot('sh-path-run');
  const value = process.platform === 'win32' ? root.split('/').join('\\') : root;
  const { stdout, status, stderr } = runResolverViaBash(value, { home });
  assert.equal(status, 0, 'the shell must not reject the command; stderr: ' + stderr);
  assert.equal(stdout, value);
  assert.notEqual(real(stdout), real(installRoot));
});

test('shell: a path holding an apostrophe does not become a shell syntax error', NEEDS_BASH, () => {
  const { home } = homeWithInstalledCopy('sh-apostrophe');
  const base = mktemp('sh-apostrophe-run');
  const root = join(base, "O'Brien", 'nonfiction-studio', '0.2.5');
  touchStylometry(root);
  const value = process.platform === 'win32' ? root.split('/').join('\\') : root;
  const { stdout, status, stderr } = runResolverViaBash(value, { home });
  assert.equal(status, 0, 'an apostrophe in the path must not kill the resolver; stderr: ' + stderr);
  assert.equal(stdout, value);
});

test('shell: the unsubstituted token text falls through to the existing chain', NEEDS_BASH, () => {
  const { home, installRoot } = homeWithInstalledCopy('sh-literal');
  const { stdout, status, stderr } = runResolverViaBash(ROOT_TOKEN, { home });
  assert.equal(status, 0, 'stderr: ' + stderr);
  assert.equal(real(stdout), real(installRoot));
});

test('shell: an empty substituted value falls through to the existing chain', NEEDS_BASH, () => {
  const { home, installRoot } = homeWithInstalledCopy('sh-empty');
  const { stdout, status, stderr } = runResolverViaBash('', { home });
  assert.equal(status, 0, 'stderr: ' + stderr);
  assert.equal(real(stdout), real(installRoot));
});
