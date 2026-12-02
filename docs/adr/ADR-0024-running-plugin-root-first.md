# ADR-0024: The Running Plugin Root Is the Resolver's First Candidate

**TL;DR:** Every CLI-backed skill resolves `<plugin-root>` with the shared resolver of ADR-0014 (plugin-root resolution). That resolver never looked at the copy of the plugin that is actually running. So on a machine with an installed copy, `claude --plugin-dir <checkout>` loaded the checkout's skills but ran the installed copy's `bin/` CLIs. Claude Code replaces the plugin-root token inline in a skill's Markdown body when the skill loads, even though it never exports that variable to the Bash tool. The resolver stanza is now three lines: the `node -e` line opens a quoted heredoc, the token sits alone on the second line, and a delimiter closes it. Bash expands nothing inside a quoted heredoc, so the substituted root reaches node on stdin byte for byte. The resolver takes it first when it is a fully qualified path, `bin/ns-stylometry` under it is a regular file, and its `.claude-plugin/plugin.json` names `nonfiction-studio`. Every other case falls through to the ADR-0014 chain, unchanged.

- Status: Accepted
- Date: 2026-11-30
- Amends: [ADR-0005 (bin PATH on Windows)](ADR-0005-bin-path-windows.md), for skills only. Its decision text stands: the variable is not set in a live Bash shell, and hooks keep their own form. What changes is its consequence for skills, which read the token as hooks-only. A skill body is a second place the platform replaces the token.
- Amends: [ADR-0014 (plugin-root resolution)](ADR-0014-plugin-root-resolution.md). Its chain, starting with `installed_plugins.json`, is kept whole and in order, but it now runs second. Its restricted character set still governs the JS source. The heredoc lines sit outside the JS.
- Decision: THE RUNNING ROOT, SUBSTITUTED ONTO THE VALUE LINE OF A QUOTED HEREDOC, IS TRIED FIRST AND VERIFIED STRICTLY; THE ADR-0014 CHAIN IS THE UNCHANGED FALLBACK; ONE CANONICAL STANZA FILE IS THE ONLY FORM THE CHECKER ALLOWS; THE VOICE-CAPTURE AGENT IS HANDED THE ROOT BY ITS SKILL.

---

## Context

The ADR-0014 resolver checks, in order, `installed_plugins.json`, a self-marketplace entry in `settings.json`, a scan of the plugins cache, and the working directory. Every one of those finds an installed or cached copy. None of them finds the copy the session is running. A maintainer who tests a checkout with `--plugin-dir` therefore runs the checkout's skill text against the installed copy's engines, and the result looks like the checkout's behavior when it is not.

The literal plugin-root token was banned from skills because ADR-0005 found it unset in a live Bash shell. That finding is still true. But ADR-0005 tested only the shell variable. It never tested the inline substitution that Claude Code's documentation describes for plugin skills, where the token in the Markdown body is replaced when the skill loads. The history of the ban, read with `git log -S`, holds no negative result for inline substitution. The ban came from an agent that used the unbraced shell-variable form in Bash.

## Evidence

All runs were on the maintainer's Windows machine on 2026-11-30, with `claude --version` reporting `2.1.329 (Claude Code)` and Node v22.23.5. The Bash tool ran Git Bash. Paths below are shortened: `<tmp>` is a scratch folder, `<u>` is the OS user name, and `<worktree>` is the fix branch's checkout. Each probe was a throwaway skill that runs the shipped stanza verbatim and reports its stdout, run with `claude -p "/nonfiction-studio:zz-rootprobe" --plugin-dir <dir> --model claude-haiku-5-5 --setting-sources project --no-session-persistence --allowedTools Bash` from an unrelated working directory.

1. **Substitution happens in a skill body.** A throwaway plugin whose skill body says ``Reply with exactly one line: ROOT=[<token>]`` returned `ROOT=[<tmp>/ns-root-probe/plug]`. Given the same directory in backslash form with a trailing backslash, it returned the same forward-slash value with no trailing separator.
2. **RED: the old resolver picks the installed copy.** With the base commit's resolver, the probe returned `RESOLVED=[C:\Users\<u>\.claude\plugins\cache\prisant-labs\nonfiction-studio\0.2.3]`, the installed copy, not the checkout.
3. **GREEN, slash command.** With the heredoc stanza and `--plugin-dir <worktree>`, the probe returned `RESOLVED=[<worktree>]`.
4. **GREEN, Skill tool route.** Invoked through the Skill tool, the route `nfs-start` uses, it returned the same `RESOLVED=[<worktree>]`. The transcript shows the model ran a three-line command whose middle line was `<worktree>`, so the substitution also happens inside a fenced code block.
5. **GREEN, a path full of shell metacharacters.** A copy at ``<tmp>/nsm $HOME $(touch PWNED1) `touch PWNED2` !draft O'q/plug`` returned exactly that path, and no `PWNED` file appeared anywhere. The value went through the model and the Bash tool unchanged.

An earlier design, recorded below as rejected, passed the root as a double-quoted argument. Its own probes, a space-and-apostrophe path and a hand-written backslash path, passed too, but they did not exercise the metacharacters that break it.

## Decision

### The value travels on stdin through a quoted heredoc

The stanza, held once in `scripts/checks/plugin-root-stanza.txt`, is:

```
node -e "<resolver JS>" <<'NS_PLUGIN_ROOT'
<token>
NS_PLUGIN_ROOT
```

`<token>` is the braced plugin-root variable, which Claude Code replaces. Because the delimiter is quoted, bash performs no parameter expansion, command substitution, or backslash processing on the value line. The JS reads stdin with `fs.readFileSync(0,'utf8')` and trims exactly one trailing LF, plus one CR before it if present. It trims nothing else. Before reading, it checks `require('tty').isatty(0)`. When stdin is a terminal, as when a model drops the heredoc in an interactive shell, it reads nothing and treats the value as empty. So the chain answers instead of the read blocking until end-of-file. A read error such as `EAGAIN` is still caught and treated the same way. A Windows install path such as `C:\Users\<u>\.claude\plugins\cache\prisant-labs\nonfiction-studio\0.2.4` holds `\n`, `\0`, `\u` and `\x` sequences. In the JS source those would become escapes or syntax errors. On stdin they are inert data. The JS itself still obeys ADR-0014's character rules, so it builds the backslash, LF and CR characters with `String.fromCharCode`.

The stanza was run from script files through Git Bash, `bash -u`, Git's `sh`, and Linux bash and `bash -u` under WSL. Under WSL, `cat` read the heredoc, because node is not installed there. Each shell got thirteen values: an install path, `$HOME`, `$(touch PWNED1)`, a backtick pair, a lone backtick, a double quote, an apostrophe, `!draft`, a space, a trailing backslash, a UNC `\\server\share` prefix, an empty value, and the unreplaced token. All 65 arrived byte-exact, and nothing ran. The unreplaced token arrives as literal text, so it fails the path check and falls through, and `set -u` has nothing to abort on.

One caveat is outside bash. When a Windows program passes a command to Git Bash as a `bash -c` argument, the MSYS runtime's own argument parsing collapses a leading `\\` before bash sees it. A script file or stdin keeps it. If the Bash tool hits that path, a UNC root loses a slash, fails the path check, and falls through. It does not break.

### Verified strictly

The running root is taken only when all three conditions hold:

- **It is a fully qualified path.** On win32 that means a drive path such as `C:\x` or `C:/x`, or a UNC path `\\server\share\x`. A drive-relative `\x` or `C:x` is rejected, because it would resolve against whatever the current drive or cwd happens to be. On POSIX, the path must start with `/`.
- **`bin/ns-stylometry` under it is a regular file.** A directory of that name does not count.
- **Its manifest names this plugin.** `.claude-plugin/plugin.json` under it must parse, and its `name` must be `nonfiction-studio`.

Anything else falls through to the ADR-0014 chain, which runs exactly as before: an empty value, the unreplaced token, a non-plugin directory, another plugin's root, or a malformed manifest. The fully-qualified check also stops an empty value from being read as the cwd.

### One canonical stanza, and the checker allows exactly it

`scripts/checks/check-plugin-root.mjs` still fails every literal plugin-root variable in its scan set, with one exception. In a `skills/**/SKILL.md`, the token line of the first exact, whole-line match of all three canonical lines is skipped. A look-alike that shares the stanza's prefix and heredoc, such as a no-op IIFE, does not match and is caught. So is a second copy in the same file, the stanza in README.md or any other non-skill file, and the old double-quoted form. A missing or malformed canonical file is an operational error (exit 2), not a pass. `tests/checks/plugin-root-resolver.test.mjs` reads the same file and requires every resolver-carrying skill's block to equal it.

Mutation proofs pin each condition. Seven mutations of the resolver, each applied identically to every copy, are each caught by at least one behavior test:

- dropping the fully-qualified check;
- accepting a directory for `bin/ns-stylometry`;
- dropping the manifest check;
- trimming all whitespace;
- dropping the CR trim;
- unquoting the heredoc delimiter;
- accepting drive-relative forms.

Six mutations of the checker are each caught:

- exempting every token line;
- prefix-only matching;
- dropping the skills-only rule;
- exempting the whole file;
- lifting the ban;
- passing silently without the canonical file.

### The voice-capture agent is handed the root

`nfs-capture-voice` dispatches the `voice-capture` agent, which runs `bin/ns-stylometry`. An agent gets no substitution, so on its own it could only run the chain and would calibrate with the installed engine. The skill now resolves the root with the canonical stanza in a new Step 2b and passes it in the dispatch brief as a `plugin-root:` line. The agent runs the same resolver JS with that path written on the heredoc's value line, or with the line left empty when the brief has none. So a given root is verified exactly like a substituted one, and the chain runs only when it fails. A `not-found` in Step 2b does not halt the skill. The agent's own lookup and halt behavior still apply. No other agent invokes a CLI.

## Residual risks

- **A newline in the substituted path.** A path holding a newline, followed by a line exactly equal to `NS_PLUGIN_ROOT`, would end the heredoc early. Win32 forbids newlines in file names. On Linux the path would have to contain that exact line. This is accepted.
- **The resolved root in later commands.** After resolution, skills paste `<plugin-root>` into double-quoted `node "<plugin-root>/bin/..."` commands, as every skill did before this change. So a `$` or backtick in the install path is still expanded there. This is a pre-existing exposure that this record does not widen. It is a candidate follow-up: for example, `cd` into the root through the same heredoc, or have the resolver run the CLI itself.
- **The voice-capture hand-off trusts its brief.** The agent honors any `plugin-root:` line that passes the same file and manifest checks, so a brief naming another valid copy of this plugin would be used. This is acceptable because the brief is written by the plugin's own skill.

## Alternatives considered

- **Put the value in the JS source.** Rejected. A backslash path becomes JS escapes.
- **A double-quoted argument, `-- "<token>"` (the first version of this record).** Rejected after an adversarial review. Inside double quotes, bash still treats the value as shell source.
  - It expands `$name` and runs `$(...)` and backticks before node starts.
  - A lone backtick, a double quote, or a trailing backslash is a syntax error.
  - It aborts under `set -u` when the token is not substituted.
  - That record accepted the `$(...)` case on the grounds that only plugin-code owners control the path. That reasoning was wrong. The path includes the user's home or profile folder and every parent directory, and those are named independently of the plugin.
- **A single-quoted argument.** Rejected. An apostrophe, as in an `O'Brien` profile folder, is a syntax error.
- **Remove or reorder the ADR-0014 chain.** Rejected. Surfaces that do not substitute the token, and agents, still need the chain unchanged.

## Consequences

- Every resolver-carrying skill carries the canonical stanza, byte-identical. Each moves one PATCH version under ADR-0017 (per-skill versioning). `nfs-capture-voice` joins that set, and the `voice-capture` agent carries the same JS.
- The stanza needs a shell with heredocs. The skills already say to use the Bash tool, which runs Git Bash on Windows and bash elsewhere. Pasted into PowerShell, it fails outright rather than resolving wrongly.
- Interactive bash still applies history expansion to the lines it reads. An author who pastes the stanza by hand into an interactive shell, with a `!word` in the path, could see `event not found`. The Bash tool is non-interactive, so this case was not designed around.
- `nfs-new-book` Step 4b now compares the plugin root with the working directory. It no longer infers which tier answered, because a `--plugin-dir .` session makes them equal even while an installed copy exists.
- `nfs-doctor install-statusline` writes whatever root the resolver returns. In a `--plugin-dir` session that is now the checkout, the copy the session runs.
- Not verified: whether an installed (marketplace) copy is substituted with backslashes or forward slashes. The heredoc carries either, and the tests cover the backslash form at the shell level. The `nfs-capture-voice` hand-off to the agent was not run live, because that needs a book project and a 2,200-word sample. Its parts are covered by tests.
