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
//               ADR-0024 (running plugin root first) adds one tier AHEAD of all of that. The
//               stanza is three lines - the node -e line, then the running plugin's own root
//               (the value Claude Code substitutes into the skill body when the skill loads),
//               then a closing delimiter - so the root reaches node on stdin through a QUOTED
//               heredoc, which bash never expands. The resolver trims exactly one trailing LF
//               (and a CR before it) and takes the value only when it is a fully qualified
//               path, bin/ns-stylometry under it is a regular file, and
//               .claude-plugin/plugin.json names nonfiction-studio. Without that tier,
//               `claude --plugin-dir <checkout>` on a machine with an installed copy ran the
//               installed copy's CLIs. The canonical stanza lives in one file,
//               scripts/checks/plugin-root-stanza.txt, which this suite and
//               scripts/checks/check-plugin-root.mjs both read. The shell-level tests at the
//               end of this file run the full stanza through a real bash (Git Bash on win32,
//               never WSL's bash.exe) from a script file, with the value substituted as text.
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
  // ADR-0024 (running plugin root first): nfs-capture-voice resolves the root itself and hands
  // it to the voice-capture agent, which gets no substitution of its own.
  'nfs-capture-voice',
  // ADR-0030 (disclosure report): nfs-disclosure-report runs ns-doctor --ai-use.
  'nfs-disclosure-report',
  // ADR-0036 (publish readiness and risk-by): nfs-publish-readiness runs ns-doctor --publish-readiness.
  'nfs-publish-readiness',
];
const SKILL_COUNT_LABEL = SKILLS.length + ' resolver-carrying skills';

// The one canonical stanza (three lines, LF-joined, no trailing newline), shared with
// scripts/checks/check-plugin-root.mjs. Null when the file is missing, so a missing file fails
// the tests that need it rather than the whole module at load time.
const STANZA_FILE = join(REPO_ROOT, 'scripts', 'checks', 'plugin-root-stanza.txt');
function readCanonicalStanza() {
  if (existsSync(STANZA_FILE) === false) return null;
  return readFileSync(STANZA_FILE, 'utf8').replace(/\r\n/g, '\n').replace(/\n+$/, '');
}
const CANONICAL = readCanonicalStanza();
// The token Claude Code substitutes inline in a plugin skill's Markdown body.
const ROOT_TOKEN = '${CLAUDE_PLUGIN_ROOT}';

// Matches "## Step 4 - Resolve the plugin root" and nfs-new-book's "## Step 4 - Find the
// plugin root" alike; step numbers legitimately differ between skills (not part of the parity
// guard), only the resolver line itself must match.
const HEADING_RE = /^## Step \S+ - (?:Resolve|Find) the plugin root\s*$/m;
// Group 1 is the JS source (it never contains a double quote - see the shell-safety tests);
// group 2 is everything after the JS's closing quote on the same line.
const FENCE_LINE_RE = /^node -e "([^"]*)"([^\r\n]*?)[ \t]*$/m;

/**
 * Reads skills/<name>/SKILL.md, finds the plugin-root-resolution heading, and returns the
 * first `node -e "..."` fenced line after it as { js, tail, block } - js is the JS source only,
 * unescaped from its surrounding node -e "..." shell wrapper; tail is the text after the
 * wrapper's closing quote; block is that line plus the two lines after it (the heredoc value
 * line and delimiter of ADR-0024), LF-joined - or null if the heading or the line is absent.
 */
function extractResolverParts(skillName) {
  const path = join(REPO_ROOT, 'skills', skillName, 'SKILL.md');
  return extractResolverPartsFromText(readFileSync(path, 'utf8'));
}

function extractResolverPartsFromText(rawText) {
  const text = rawText.replace(/\r\n/g, '\n');
  const headingMatch = HEADING_RE.exec(text);
  if (!headingMatch) return null;
  const after = text.slice(headingMatch.index);
  // Stop at the next "## " heading so a later, unrelated node -e line in the same file is
  // never mistaken for the resolver.
  const nextHeadingIdx = after.slice(1).search(/^## /m);
  const scoped = nextHeadingIdx === -1 ? after : after.slice(0, nextHeadingIdx + 1);
  const fenceMatch = FENCE_LINE_RE.exec(scoped);
  if (!fenceMatch) return null;
  const rest = scoped.slice(fenceMatch.index).split('\n');
  return { js: fenceMatch[1], tail: fenceMatch[2], block: rest.slice(0, 3).join('\n') };
}

/** The resolver's JS source only (see extractResolverParts), or null. */
function extractResolverLine(skillName) {
  const parts = extractResolverParts(skillName);
  return parts === null ? null : parts.js;
}

// ---------------------------------------------------------------------------
// Parity guard
// ---------------------------------------------------------------------------

test('parity: every one of the ' + SKILL_COUNT_LABEL + ' carries the resolver line', () => {
  const missing = [];
  for (const name of SKILLS) {
    if (extractResolverLine(name) === null) missing.push(name);
  }
  assert.deepEqual(missing, [], 'skill(s) missing the "node -e" resolver line under a "Resolve/Find the plugin root" step: ' + missing.join(', '));
});

test('parity: the canonical stanza file exists and is the three-line heredoc form', () => {
  assert.ok(CANONICAL, 'scripts/checks/plugin-root-stanza.txt must exist');
  const lines = CANONICAL.split('\n');
  assert.equal(lines.length, 3, 'the stanza is exactly three lines');
  assert.match(lines[0], /^node -e "[^"]*" <<'NS_PLUGIN_ROOT'$/, 'line 1 ends by opening a QUOTED heredoc');
  assert.equal(lines[1], ROOT_TOKEN, 'line 2 is the substitution token alone');
  assert.equal(lines[2], 'NS_PLUGIN_ROOT', 'line 3 closes the heredoc');
});

test('parity: the stanza in each of the ' + SKILL_COUNT_LABEL + ' is byte-identical to the canonical file', () => {
  // The whole three-line block, so a skill that edits the JS, drops the heredoc, or alters the
  // value line (ADR-0024) is caught.
  assert.ok(CANONICAL, 'scripts/checks/plugin-root-stanza.txt must exist');
  const mismatched = SKILLS.filter((name) => {
    const parts = extractResolverParts(name);
    return parts === null || parts.block !== CANONICAL;
  });
  assert.deepEqual(mismatched, [], 'resolver stanza differs from scripts/checks/plugin-root-stanza.txt in: ' + mismatched.join(', '));
});

// ADR-0024: an agent gets no substitution, so the voice-capture agent cannot learn the running
// root on its own. nfs-capture-voice resolves it with the stanza above and passes it in the
// dispatch brief; the agent runs the same JS with that root written on the heredoc's value line
// (or that line left empty), so a given root is verified exactly like a substituted one and the
// chain runs only when it fails.
test('voice-capture agent: carries the canonical resolver JS in the heredoc form, with a placeholder value line', () => {
  assert.ok(CANONICAL, 'scripts/checks/plugin-root-stanza.txt must exist');
  const text = readFileSync(join(REPO_ROOT, 'agents', 'voice-capture.md'), 'utf8').replace(/\r\n/g, '\n');
  const lines = text.split('\n');
  const i = lines.findIndex((l) => l.trim().startsWith('node -e "(function(){'));
  assert.notEqual(i, -1, 'agents/voice-capture.md must carry the resolver command');
  assert.equal(lines[i].trim(), CANONICAL.split('\n')[0], 'the agent runs the canonical JS, heredoc included');
  assert.equal(lines[i + 2].trim(), 'NS_PLUGIN_ROOT', 'the heredoc closes two lines later');
  assert.equal(lines[i + 1].indexOf('CLAUDE_PLUGIN_ROOT'), -1, 'an agent file never carries the token');
  assert.match(text, /plugin-root:/, 'the agent reads the plugin-root: line of its dispatch brief');
});

test('nfs-capture-voice: the dispatch brief passes the resolved plugin root to the agent', () => {
  const text = readFileSync(join(REPO_ROOT, 'skills', 'nfs-capture-voice', 'SKILL.md'), 'utf8');
  const step = text.slice(text.indexOf('## Step 3 - '));
  assert.match(step.slice(0, step.indexOf('\n## ', 5)), /`plugin-root: <plugin-root>`/, 'Step 3 must hand the agent its plugin-root: line');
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
function runResolver(js, { cwd, home, configDir, stdin, preload } = {}) {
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
  // stdin, when given, is exactly what the heredoc of ADR-0024 feeds the resolver: the value
  // line plus its newline. Without it, stdin is an empty, closed pipe.
  // preload, when given, is a module path run before the JS (node -r), the seam the TTY test
  // uses to make stdin look like a terminal.
  const nodeArgs = preload === undefined ? ['-e', js] : ['-r', preload, '-e', js];
  const result = spawnSync(process.execPath, nodeArgs, {
    cwd: cwd ?? home,
    env,
    encoding: 'utf8',
    input: stdin ?? '',
    timeout: 30000,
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

// One resolver JS source, read once from the canonical stanza (falling back to nfs-tour's copy
// while the canonical file is absent), reused by every execution test below.
const RESOLVER_JS = CANONICAL === null ? extractResolverLine('nfs-tour') : extractResolverPartsFromText('## Step 1 - Resolve the plugin root\n' + CANONICAL).js;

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
// Code into the skill body when the skill loads, is the resolver's FIRST candidate. It reaches
// node on stdin through a quoted heredoc, never as shell or JS source. The resolver trims exactly
// one trailing LF (and one CR before it) and takes the value only when (1) it is a fully
// qualified path - on win32 a drive path such as C:\x or C:/x, or a UNC path \\server\share\x,
// never a drive-relative \x or C:x; on POSIX it starts with "/" - (2) bin/ns-stylometry under it
// is a regular file, and (3) .claude-plugin/plugin.json under it parses and names
// nonfiction-studio. Anything else falls through to the unchanged chain above.
// ---------------------------------------------------------------------------

/** Makes `root` a complete candidate: bin/ns-stylometry as a file, plus a matching manifest. */
function touchPluginRoot(root, name = 'nonfiction-studio') {
  touchStylometry(root);
  mkdirSync(join(root, '.claude-plugin'), { recursive: true });
  writeFileSync(join(root, '.claude-plugin', 'plugin.json'), JSON.stringify({ name, version: '0.2.5' }));
}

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
 * A running plugin root whose path carries the JS-escape hazards: a segment starting with "n"
 * (backslash-n on Windows), one starting with "0" (backslash-zero), and a space.
 */
function runningRoot(label) {
  const base = mktemp(label);
  const root = join(base, 'my plugins', 'nonfiction-studio', '0.2.5');
  touchPluginRoot(root);
  return root;
}

/** Runs the resolver with `value` fed on stdin exactly as the heredoc feeds it (value + LF). */
function runWithValue(value, opts) {
  return runResolver(RESOLVER_JS, { ...opts, stdin: value + '\n' });
}

test('running root: the token never enters the JS source, and the JS reads stdin', () => {
  assert.ok(CANONICAL, 'scripts/checks/plugin-root-stanza.txt must exist');
  assert.equal(RESOLVER_JS.indexOf('CLAUDE_PLUGIN_ROOT'), -1, 'the token must not appear inside the JS');
  assert.match(RESOLVER_JS, /readFileSync\(0,/, 'the running root is read from stdin');
});

test('running root: a valid root on stdin is preferred over an installed copy', () => {
  const { home, installRoot } = homeWithInstalledCopy('rr-preferred');
  const root = runningRoot('rr-preferred-run');
  const { stdout, status } = runWithValue(root, { home });
  assert.equal(status, 0);
  assert.equal(stdout, root);
  assert.notEqual(real(stdout), real(installRoot));
});

test('running root: a native backslash path with \\n and \\0 segments is printed byte-for-byte', { skip: process.platform !== 'win32' && 'backslash is not a separator on this platform; the POSIX case below covers literal backslashes' }, () => {
  const { home } = homeWithInstalledCopy('rr-backslash');
  const root = runningRoot('rr-backslash-run');
  assert.match(root, /\\nonfiction-studio\\0\.2\.5$/, 'fixture must carry the \\n and \\0 segments it claims to');
  const { stdout, status } = runWithValue(root, { home });
  assert.equal(status, 0);
  assert.equal(stdout, root);
});

test('running root: a forward-slash drive path (as --plugin-dir substitutes it on win32) is accepted', { skip: process.platform !== 'win32' && 'drive paths exist only on win32' }, () => {
  const { home } = homeWithInstalledCopy('rr-fwd');
  const root = runningRoot('rr-fwd-run').split('\\').join('/');
  const { stdout, status } = runWithValue(root, { home });
  assert.equal(status, 0);
  assert.equal(stdout, root);
});

test('running root: on POSIX, a directory name containing literal backslashes resolves', { skip: process.platform === 'win32' && 'backslash is the separator on win32; the case above covers it' }, () => {
  const { home } = homeWithInstalledCopy('rr-posix-backslash');
  const root = join(mktemp('rr-posix-backslash-run'), 'odd\\nonfiction-studio\\0.2.5');
  touchPluginRoot(root);
  const { stdout, status } = runWithValue(root, { home });
  assert.equal(status, 0);
  assert.equal(stdout, root);
});

test('running root: a path with a space resolves', () => {
  const { home } = homeWithInstalledCopy('rr-space');
  const root = runningRoot('rr space run');
  const { stdout, status } = runWithValue(root, { home });
  assert.equal(status, 0);
  assert.equal(stdout, root);
});

test('running root: a CRLF line ending (one CR before the LF) is trimmed', () => {
  const { home } = homeWithInstalledCopy('rr-crlf');
  const root = runningRoot('rr-crlf-run');
  const { stdout, status } = runResolver(RESOLVER_JS, { home, stdin: root + '\r\n' });
  assert.equal(status, 0);
  assert.equal(stdout, root);
});

test('running root: only one trailing newline is trimmed - a second one is part of the value, so it falls through', () => {
  const { home, installRoot } = homeWithInstalledCopy('rr-two-lf');
  const root = runningRoot('rr-two-lf-run');
  const { stdout, status } = runResolver(RESOLVER_JS, { home, stdin: root + '\n\n' });
  assert.equal(status, 0);
  assert.equal(real(stdout), real(installRoot));
});

test('running root: an empty value falls through to the existing chain', () => {
  const { home, installRoot } = homeWithInstalledCopy('rr-empty');
  const { stdout, status } = runWithValue('', { home });
  assert.equal(status, 0);
  assert.equal(real(stdout), real(installRoot));
});

test('running root: a terminal on stdin (the heredoc dropped in an interactive shell) is never read, so the chain answers', () => {
  // A real TTY cannot be attached to a spawned child portably, so this uses a seam: a preload
  // makes tty.isatty(0) report a terminal, and a VALID root is still piped in. A resolver that
  // honors the guard never reads it (an interactive read would block until end-of-file) and
  // falls through to the installed copy; one that reads stdin anyway takes the piped root.
  const { home, installRoot } = homeWithInstalledCopy('rr-tty');
  const root = runningRoot('rr-tty-run');
  const preload = join(mktemp('rr-tty-preload'), 'fake-tty.cjs');
  writeFileSync(preload, "require('tty').isatty = function () { return true; };\n");
  const { stdout, status } = runResolver(RESOLVER_JS, { home, stdin: root + '\n', preload });
  assert.equal(status, 0);
  assert.equal(real(stdout), real(installRoot), 'stdin reported as a terminal must not be read');
  // Control: the same piped root without the seam is taken, so the seam is what changed.
  const control = runResolver(RESOLVER_JS, { home, stdin: root + '\n' });
  assert.equal(control.stdout, root);
});

test('running root: the JS checks for a terminal before it reads stdin', () => {
  const ttyAt = RESOLVER_JS.indexOf("require('tty').isatty(0)");
  assert.notEqual(ttyAt, -1, 'the resolver must test stdin with tty.isatty(0)');
  assert.ok(ttyAt < RESOLVER_JS.indexOf('readFileSync(0,'), 'the terminal check must come before the stdin read');
});

test('running root: no stdin at all (an empty, closed pipe) falls through to the existing chain', () => {
  const { home, installRoot } = homeWithInstalledCopy('rr-nostdin');
  const { stdout, status } = runResolver(RESOLVER_JS, { home });
  assert.equal(status, 0);
  assert.equal(real(stdout), real(installRoot));
});

test('running root: an empty value is never taken for the cwd when the cwd is itself a plugin root', () => {
  const { home, installRoot } = homeWithInstalledCopy('rr-empty-devcwd');
  const cwd = mktemp('rr-empty-devcwd-cwd');
  touchPluginRoot(cwd);
  const { stdout, status } = runWithValue('', { home, cwd });
  assert.equal(status, 0);
  assert.equal(real(stdout), real(installRoot));
});

test('running root: the unsubstituted token text falls through to the existing chain', () => {
  const { home, installRoot } = homeWithInstalledCopy('rr-literal');
  const { stdout, status } = runWithValue(ROOT_TOKEN, { home });
  assert.equal(status, 0);
  assert.equal(real(stdout), real(installRoot));
});

test('running root: a real directory that is not a plugin root falls through to the existing chain', () => {
  const { home, installRoot } = homeWithInstalledCopy('rr-nonplugin');
  const { stdout, status } = runWithValue(mktemp('rr-nonplugin-dir'), { home });
  assert.equal(status, 0);
  assert.equal(real(stdout), real(installRoot));
});

test('running root: bin/ns-stylometry present as a DIRECTORY is rejected', () => {
  const { home, installRoot } = homeWithInstalledCopy('rr-bin-dir');
  const root = join(mktemp('rr-bin-dir-run'), 'plug');
  mkdirSync(join(root, 'bin', 'ns-stylometry'), { recursive: true });
  mkdirSync(join(root, '.claude-plugin'), { recursive: true });
  writeFileSync(join(root, '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'nonfiction-studio' }));
  const { stdout, status } = runWithValue(root, { home });
  assert.equal(status, 0);
  assert.equal(real(stdout), real(installRoot));
});

test('running root: a missing .claude-plugin/plugin.json is rejected', () => {
  const { home, installRoot } = homeWithInstalledCopy('rr-no-manifest');
  const root = join(mktemp('rr-no-manifest-run'), 'plug');
  touchStylometry(root);
  const { stdout, status } = runWithValue(root, { home });
  assert.equal(status, 0);
  assert.equal(real(stdout), real(installRoot));
});

test('running root: a plugin.json naming another plugin is rejected', () => {
  const { home, installRoot } = homeWithInstalledCopy('rr-other-name');
  const root = join(mktemp('rr-other-name-run'), 'plug');
  touchPluginRoot(root, 'some-other-plugin');
  const { stdout, status } = runWithValue(root, { home });
  assert.equal(status, 0);
  assert.equal(real(stdout), real(installRoot));
});

test('running root: a malformed plugin.json is rejected, never a throw', () => {
  const { home, installRoot } = homeWithInstalledCopy('rr-bad-manifest');
  const root = join(mktemp('rr-bad-manifest-run'), 'plug');
  touchStylometry(root);
  mkdirSync(join(root, '.claude-plugin'), { recursive: true });
  writeFileSync(join(root, '.claude-plugin', 'plugin.json'), '{not json');
  const { stdout, status } = runWithValue(root, { home });
  assert.equal(status, 0);
  assert.equal(real(stdout), real(installRoot));
});

test('running root: a relative path is rejected even when it names a real plugin root under the cwd', () => {
  const { home, installRoot } = homeWithInstalledCopy('rr-relative');
  const cwd = mktemp('rr-relative-cwd');
  touchPluginRoot(join(cwd, 'plug'));
  const { stdout, status } = runWithValue('plug', { home, cwd });
  assert.equal(status, 0);
  assert.equal(real(stdout), real(installRoot));
});

test('running root: win32 drive-relative forms (\\x and C:x) are rejected even when they name a real plugin root', { skip: process.platform !== 'win32' && 'drive-relative paths exist only on win32' }, () => {
  const { home, installRoot } = homeWithInstalledCopy('rr-driverel');
  const cwd = mktemp('rr-driverel-cwd');
  const root = join(cwd, 'plug');
  touchPluginRoot(root);
  const rooted = root.slice(2); // "\Users\...\plug": rooted on the current drive, no drive letter
  const driveRelative = root.slice(0, 2) + 'plug'; // "C:plug": relative to the cwd of drive C
  // Fixture proof, run from the same cwd the resolver gets (this test process may sit on a
  // different drive): both forms really do reach the plugin root there, so only the
  // fully-qualified check can be what rejects them.
  for (const value of [rooted, driveRelative]) {
    const probe = spawnSync(process.execPath, ['-e', 'process.stdout.write(String(require("fs").existsSync(require("path").join(process.argv[1],"bin","ns-stylometry"))))', value], { cwd, encoding: 'utf8' });
    assert.equal(probe.stdout, 'true', 'fixture: ' + JSON.stringify(value) + ' must reach the real root from the cwd');
  }
  for (const value of [rooted, driveRelative]) {
    const { stdout, status } = runWithValue(value, { home, cwd });
    assert.equal(status, 0);
    assert.equal(real(stdout), real(installRoot), JSON.stringify(value) + ' must be rejected');
  }
});

test('running root: a UNC path is accepted when the share is reachable', { skip: process.platform !== 'win32' && 'UNC paths exist only on win32' }, (t) => {
  const { home } = homeWithInstalledCopy('rr-unc');
  const root = runningRoot('rr-unc-run');
  const unc = '\\\\localhost\\' + root.charAt(0) + '$' + root.slice(2);
  if (existsSync(join(unc, 'bin', 'ns-stylometry')) === false) {
    t.skip('the administrative share for ' + root.charAt(0) + ': is not reachable here');
    return;
  }
  const { stdout, status } = runWithValue(unc, { home });
  assert.equal(status, 0);
  assert.equal(stdout, unc);
});

test('running root: a value naming nothing, with nothing else installed, still ends in not-found', () => {
  const home = mktemp('rr-nothing');
  const cwd = mktemp('rr-nothing-cwd');
  const { stdout, status } = runWithValue(join(home, 'does-not-exist'), { home, cwd });
  assert.equal(status, 0);
  assert.equal(stdout, 'not-found');
});

test('nfs-new-book Step 4b describes the cwd check by equality, not as an exhausted fallback chain', () => {
  // With --plugin-dir . the running root can equal the cwd while an installed copy exists, so
  // "root equals cwd" no longer means no installed_plugins.json entry, settings.json entry, or
  // cache match was found.
  const text = readFileSync(join(REPO_ROOT, 'skills', 'nfs-new-book', 'SKILL.md'), 'utf8');
  assert.doesNotMatch(text, /meaning no `installed_plugins\.json` entry, `settings\.json` self-marketplace entry, or cache\s+match was found/);
  assert.match(text, /--plugin-dir \./, 'Step 4b names the --plugin-dir . case');
});

// ---------------------------------------------------------------------------
// Shell level. The hazard ADR-0024 designs around is the shell, so these cases take the
// canonical three-line stanza, replace the token with a value as plain text (what Claude Code's
// substitution does to the Markdown body), write the result to a script file, and run that file
// with a real bash. A script file, not `bash -c`, because on win32 the MSYS runtime's own parsing
// of a -c argument collapses a leading "\\" before bash ever sees it. On win32 the bash is Git
// Bash - the shell Claude Code's Bash tool runs - never WSL's bash.exe, which plain "bash" on
// PATH can resolve to; resolveGitBash() is the same lookup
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

/**
 * Runs the canonical stanza through bash with `value` substituted for the token as text.
 * flags go before the script path (for example ['-u'] for nounset). Returns stdout, status,
 * stderr, and the cwd it ran in, so a caller can check that no command substitution created a
 * file there.
 */
function runStanzaViaBash(value, { home, cwd, flags = [] } = {}) {
  assert.ok(CANONICAL, 'scripts/checks/plugin-root-stanza.txt must exist');
  const nodeForBash = process.execPath.split('\\').join('/');
  const substituted = CANONICAL.split(ROOT_TOKEN).join(value);
  const script = "'" + nodeForBash.split("'").join("'\\''") + "'" + substituted.slice('node'.length) + '\n';
  const scriptDir = mktemp('sh-script');
  const scriptFile = join(scriptDir, 'stanza.sh');
  writeFileSync(scriptFile, script);
  const env = { ...process.env, HOME: home, USERPROFILE: home, HOMEDRIVE: '', HOMEPATH: '' };
  delete env.CLAUDE_CONFIG_DIR;
  delete env.CLAUDE_PLUGIN_ROOT;
  if (USR_BIN) {
    const pathKey = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') || 'PATH';
    env[pathKey] = USR_BIN + ';' + (env[pathKey] || '');
  }
  const runCwd = cwd ?? mktemp('sh-cwd');
  const result = spawnSync(BASH, [...flags, scriptFile], { cwd: runCwd, env, encoding: 'utf8', timeout: 30000 });
  return { stdout: (result.stdout ?? '').replace(/\r?\n$/, ''), status: result.status, stderr: result.stderr ?? '', cwd: runCwd };
}

// A directory name built from shell metacharacters that are all legal in a Windows file name:
// a variable reference, a command substitution, a backtick pair, an apostrophe, and a history
// reference. A double quote is legal only on POSIX, so it is added there.
const META_NAME = 'm $HOME $(touch PWNED1) `touch PWNED2` O\'Brien !draft' + (process.platform === 'win32' ? '' : ' dq"uote');

test('shell: a root whose path is full of shell metacharacters arrives byte-exact and runs nothing', NEEDS_BASH, () => {
  const { home, installRoot } = homeWithInstalledCopy('sh-meta');
  const root = join(mktemp('sh-meta-run'), META_NAME, 'nonfiction-studio', '0.2.5');
  touchPluginRoot(root);
  const r = runStanzaViaBash(root, { home });
  assert.equal(r.status, 0, 'stderr: ' + r.stderr);
  assert.equal(r.stdout, root, 'the value must reach node unchanged');
  assert.notEqual(real(r.stdout), real(installRoot));
  assert.equal(existsSync(join(r.cwd, 'PWNED1')), false, '$(...) must not run');
  assert.equal(existsSync(join(r.cwd, 'PWNED2')), false, 'a backtick pair must not run');
});

test('shell: the same metacharacter root under bash -u (nounset) is unaffected', NEEDS_BASH, () => {
  const { home } = homeWithInstalledCopy('sh-meta-u');
  const root = join(mktemp('sh-meta-u-run'), META_NAME, 'nonfiction-studio', '0.2.5');
  touchPluginRoot(root);
  const r = runStanzaViaBash(root, { home, flags: ['-u'] });
  assert.equal(r.status, 0, 'stderr: ' + r.stderr);
  assert.equal(r.stdout, root);
});

test('shell: a trailing separator on the root arrives byte-exact', NEEDS_BASH, () => {
  const { home } = homeWithInstalledCopy('sh-trailing');
  const root = runningRoot('sh-trailing-run') + (process.platform === 'win32' ? '\\' : '/');
  const r = runStanzaViaBash(root, { home });
  assert.equal(r.status, 0, 'stderr: ' + r.stderr);
  assert.equal(r.stdout, root);
});

test('shell: values that cannot be a real folder here (a lone backtick, a double quote, a lone "$(") do not break the shell and fall through', NEEDS_BASH, () => {
  const { home, installRoot } = homeWithInstalledCopy('sh-unbalanced');
  for (const value of ['C:\\x\\lone`tick', 'C:\\x\\dq"uote', '/x/open $(paren', 'C:\\trailing\\']) {
    const r = runStanzaViaBash(value, { home });
    assert.equal(r.status, 0, JSON.stringify(value) + ' stderr: ' + r.stderr);
    assert.equal(real(r.stdout), real(installRoot), JSON.stringify(value));
  }
});

test('shell: an absolute path that literally contains the token text is resolved literally, not expanded (also under -u)', NEEDS_BASH, () => {
  // If bash expanded the token, the value would lose that segment and name a folder that does
  // not exist; under -u it would abort before node runs.
  const { home } = homeWithInstalledCopy('sh-token-literal');
  const root = join(mktemp('sh-token-literal-run'), ROOT_TOKEN, 'plug');
  touchPluginRoot(root);
  for (const flags of [[], ['-u']]) {
    const r = runStanzaViaBash(root, { home, flags });
    assert.equal(r.status, 0, flags.join(' ') + ' stderr: ' + r.stderr);
    assert.equal(r.stdout, root);
  }
});

test('shell: the unsubstituted token falls through to the existing chain, also under bash -u', NEEDS_BASH, () => {
  const { home, installRoot } = homeWithInstalledCopy('sh-literal');
  for (const flags of [[], ['-u']]) {
    const r = runStanzaViaBash(ROOT_TOKEN, { home, flags });
    assert.equal(r.status, 0, flags.join(' ') + ' stderr: ' + r.stderr);
    assert.equal(real(r.stdout), real(installRoot));
  }
});

test('shell: an empty substituted value falls through to the existing chain', NEEDS_BASH, () => {
  const { home, installRoot } = homeWithInstalledCopy('sh-empty');
  const r = runStanzaViaBash('', { home });
  assert.equal(r.status, 0, 'stderr: ' + r.stderr);
  assert.equal(real(r.stdout), real(installRoot));
});

test('shell: a UNC value keeps both leading backslashes through bash (accepted when reachable, otherwise falls through)', { ...NEEDS_BASH, skip: NEEDS_BASH.skip || (process.platform !== 'win32' && 'UNC paths exist only on win32') }, () => {
  const { home, installRoot } = homeWithInstalledCopy('sh-unc');
  const root = runningRoot('sh-unc-run');
  const unc = '\\\\localhost\\' + root.charAt(0) + '$' + root.slice(2);
  const r = runStanzaViaBash(unc, { home });
  assert.equal(r.status, 0, 'stderr: ' + r.stderr);
  if (existsSync(join(unc, 'bin', 'ns-stylometry'))) {
    assert.equal(r.stdout, unc, 'a reachable UNC root must arrive with both leading backslashes');
  } else {
    assert.equal(real(r.stdout), real(installRoot));
  }
});
