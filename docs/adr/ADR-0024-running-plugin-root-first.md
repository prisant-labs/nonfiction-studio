# ADR-0024: The Running Plugin Root Is the Resolver's First Candidate

**TL;DR:** Every CLI-backed skill resolves `<plugin-root>` with the shared resolver line of ADR-0014 (plugin-root resolution). That line never looked at the copy of the plugin that is actually running. So on a machine with an installed copy, `claude --plugin-dir <checkout>` loaded the checkout's skills but ran the installed copy's `bin/` CLIs. Claude Code replaces the plugin-root token inline in a skill's Markdown body when the skill loads, even though it never exports that variable to the Bash tool. The resolver line now ends with that token as a double-quoted command-line argument, and the resolver takes it first when it is an absolute path carrying `bin/ns-stylometry`. Every other case falls through to the ADR-0014 chain, unchanged. The value never enters the JS source.

- Status: Accepted
- Date: 2026-11-30
- Amends: [ADR-0005 (bin PATH on Windows)](ADR-0005-bin-path-windows.md), for skills only. Its decision text stands: the variable is not set in a live Bash shell, and hooks keep their own form. What changes is its consequence for skills, which read the token as hooks-only. A skill body is a second place the platform replaces the token.
- Amends: [ADR-0014 (plugin-root resolution)](ADR-0014-plugin-root-resolution.md). Its chain, starting with `installed_plugins.json`, is kept whole and in order, but it now runs second. Its restricted character set still governs the JS source, and the new argument tail sits outside the JS.
- Decision: THE RUNNING ROOT, SUBSTITUTED INTO A DOUBLE-QUOTED ARGUMENT AFTER `--`, IS TRIED FIRST AND VERIFIED LIKE EVERY OTHER CANDIDATE; THE ADR-0014 CHAIN IS THE UNCHANGED FALLBACK; THE CHECKER ALLOWS THAT ONE TAIL PER SKILL AND NOTHING ELSE.

---

## Context

The ADR-0014 resolver checks, in order, `installed_plugins.json`, a self-marketplace entry in `settings.json`, a scan of the plugins cache, and the working directory. Every one of those finds an installed or cached copy. None of them finds the copy the session is running. A maintainer who tests a checkout with `--plugin-dir` therefore runs the checkout's skill text against the installed copy's engines, and the result looks like the checkout's behavior when it is not.

The literal plugin-root token was banned from skills because ADR-0005 found it unset in a live Bash shell. That finding is still true. But ADR-0005 tested only the shell variable. It never tested the inline substitution that Claude Code's documentation describes for plugin skills, where the token in the Markdown body is replaced when the skill loads. The history of the ban, read with `git log -S`, holds no negative result for inline substitution. The ban came from an agent that used the unbraced shell-variable form in Bash.

## Evidence

All runs were on the maintainer's Windows machine on 2026-11-30, with `claude --version` reporting `2.1.329 (Claude Code)` and Node v22.23.5. The Bash tool ran Git Bash. Paths below are shortened: `<tmp>` is a scratch folder, `<u>` is the OS user name, and `<worktree>` is the fix branch's checkout.

1. **Substitution happens in a skill body.** A throwaway plugin whose skill body says ``Reply with exactly one line: ROOT=[<token>]`` was run as `claude -p "/rootprobe:show-root" --plugin-dir <tmp>/ns-root-probe/plug --model claude-haiku-5-5 --setting-sources project --no-session-persistence`. It returned `ROOT=[<tmp>/ns-root-probe/plug]`. Given the same directory in backslash form with a trailing backslash, it returned the same forward-slash value with no trailing separator.
2. **RED: the old resolver picks the installed copy.** A copy of the tree at the base commit, with a probe skill that runs the shipped resolver line verbatim, was loaded with `--plugin-dir` from an unrelated working directory. The probe returned `RESOLVED=[C:\Users\<u>\.claude\plugins\cache\prisant-labs\nonfiction-studio\0.2.3]`, the installed copy, not the checkout.
3. **GREEN: the new resolver picks the running copy.** The same probe, using the new line, loaded with `--plugin-dir <worktree>`, returned `RESOLVED=[<worktree>]`. The command the model ran ended `-- "<worktree>"`, which shows the substitution also happens inside a fenced code block.
4. **GREEN through the Skill tool.** Asking the model to invoke the probe with the Skill tool, the route `nfs-start` uses, rather than a slash command gave the same `RESOLVED=[<worktree>]`.
5. **GREEN with a space and an apostrophe.** A copy at `<tmp>/ns root O'probe/plug` returned `RESOLVED=[<tmp>/ns root O'probe/plug]`.
6. **Simulated backslash value, through the model and the Bash tool.** `--plugin-dir` always substitutes forward slashes, so this run is a simulation. A probe skill had its tail written by hand as `-- "E:\tmp\ns-bs\nonfiction-studio\0.2.4"`, pointing at a real folder with `bin/ns-stylometry`. It returned `RESOLVED=[E:\tmp\ns-bs\nonfiction-studio\0.2.4]`, so the `\n` and `\0` segments reached node unchanged.

## Decision

### The value travels as an argument, never as JS source

The resolver line now ends with ` -- "<token>"`, where `<token>` is the braced plugin-root variable. The JS reads `process.argv[1]`. A Windows install path such as `C:\Users\<u>\.claude\plugins\cache\prisant-labs\nonfiction-studio\0.2.4` holds `\n`, `\0`, `\u` and `\x` sequences. Inside the JS source of `node -e "..."`, those would become escapes or syntax errors and kill the resolver for every author. As an argument they are inert data. The `--` stops node from reading a value that starts with `-` as one of its own options; without it, node exits with `bad option`.

### Double quotes, chosen by one criterion

The criterion is that no realistic path may produce a shell syntax error. A fall-through only restores today's behavior, but a syntax error kills the resolver for that author. Both quoting forms were run through real Git Bash, with the token replaced as text:

| Value | Single quotes | Double quotes |
|---|---|---|
| Backslash path with `\n`, `\0`, `\u`, `\x` segments | exact | exact |
| Path with a space | exact | exact |
| Apostrophe (an `O'Brien` profile folder) | **syntax error** | exact |
| `$name` inside the path | exact | altered, falls through |
| `$(command)` inside the path | exact | **the shell runs the command**, then the altered path falls through |
| Backtick inside the path | exact | **syntax error** |
| Trailing backslash | exact | **syntax error** |
| UNC `\\server` prefix | altered, falls through | altered, falls through |
| Empty value | exact | exact |
| The unreplaced token text | passed as text, falls through | expands to the shell variable, which is unset, so empty, falls through |

Single quotes fail on an apostrophe, and Windows profile folders can carry one. Double quotes fail on a backtick, which is rare in a folder name, and on a trailing backslash. Claude Code normalizes the plugin directory it substitutes, so it supplies no trailing backslash (evidence item 1). Double quotes therefore win. The `$(command)` row is accepted rather than designed away. The probe ran `C:\Users\a$(echo HIJACK)\x` and node received `C:\Users\aHIJACK\x`, so the shell did run the text. But only the person who names the plugin directory can put a command into that path, and that person already controls the plugin's hooks and code, which run with the same rights. The row grants no new capability. On a surface that does not substitute, the unreplaced token expands to an empty string, or, if a future surface ever exports the variable, to the real root. Either result is safe.

### Verified like every other candidate

The running root is taken only when it is a string, an absolute path, and `bin/ns-stylometry` exists under it. The absolute-path test matters. `has('')` checks `bin/ns-stylometry` relative to the working directory, so without it an empty value inside a dev checkout would print an empty line as the plugin root. An empty value, the unreplaced token text, and a real directory that is not a plugin root all fall through to the ADR-0014 chain, which runs exactly as before.

### The checker allows one tail per skill, and nothing else

`scripts/checks/check-plugin-root.mjs` still fails every literal plugin-root variable in its scan set, with one exception. A `skills/**/SKILL.md` line that starts with the resolver's own prefix and ends with exactly ` -- "<token>"` has that tail removed before the scan, once per file. The rest of the line is still scanned, so the token cannot sit inside the JS. README.md, `docs/reference`, `docs/formats` and `examples` get no exception. Mutation tests in `tests/checks/check-plugin-root.test.mjs` show that dropping any one of the conditions (once per file, resolver prefix, skills only, tail-only removal) turns exactly the test written for it red, and lifting the ban turns ten tests red.

## Alternatives considered

- **Put the value in the JS source.** Rejected. It is the hazard this record designs around.
- **Single-quoted argument.** Rejected by the table above, because of the apostrophe case.
- **A quoted heredoc read from standard input.** This would carry any character, but it turns the one-line resolver into several lines, and a shell without heredocs would stop it outright. It was not needed to fix this bug, so it stays unbuilt.
- **Remove or reorder the ADR-0014 chain.** Rejected. Surfaces that do not substitute the token, and agents, which read skill text without it, still need the chain unchanged.

## Consequences

- All nine CLI-backed skills carry the new line, byte-identical. `tests/checks/plugin-root-resolver.test.mjs` now compares the whole command line, tail included, and asserts the exact tail. It also runs the full command through a real Git Bash, never WSL's `bash.exe`, with the value replaced as text. Each skill moves one PATCH version under ADR-0017 (per-skill versioning).
- `nfs-doctor install-statusline` writes whatever root the resolver returns. In a `--plugin-dir` session that is now the checkout, not the installed copy. That is the copy the session runs, so the status line matches it. An installed session is unaffected.
- `agents/voice-capture.md` describes the resolver in prose and is unchanged. An agent reads skill text without substitution, so for it the chain is still what runs.
- Not verified: whether an installed (marketplace) copy is substituted with backslashes or forward slashes. The double-quoted form carries either, and the tests cover the backslash form at the shell level.
