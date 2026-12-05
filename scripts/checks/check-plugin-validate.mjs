#!/usr/bin/env node
// scripts/checks/check-plugin-validate.mjs
// what-it-is:   the Tier A platform validation step: `claude plugin validate --json .`, judged strictly
// what-it-does: fails on any validator error and on any warning, exactly as `--strict` does, except
//               the one known warning that claude.ai refuses a plugin with files in `bin/`. That
//               warning restates the platform limit README.md already discloses, and it lifts only
//               when the Cowork ruling moves the CLIs out of `bin/` or declares the plugin Claude
//               Code-only (ADR-0026, known bin warning in CI). Every other warning still fails.
// why:          Claude Code 2.1.337 added that warning, and `--strict` turns every warning into a
//               failure, so the step failed on every branch for a limit that was already known.
// usage:        node scripts/checks/check-plugin-validate.mjs [<plugin dir>]   (default: .)

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

// Each entry accepts one known warning by its message text. Keep this list short, and give
// every entry the condition that removes it.
export const ACCEPTED_WARNINGS = [
  {
    id: 'bin-folder-refused-by-claude-ai',
    pattern: /refuses a plugin with files in its bin\/ folder/,
    liftsWhen: 'the Cowork ruling moves the CLIs out of bin/ or declares the plugin Claude Code-only',
  },
];

function textOf(item) {
  if (typeof item === 'string') return item;
  if (item && typeof item.message === 'string') return item.message;
  return JSON.stringify(item);
}

/**
 * Judges a `claude plugin validate --json` report the way `--strict` would, minus the
 * accepted warnings.
 *
 * @param {object} report - the parsed JSON report
 * @returns {{ ok: boolean, problems: string[], accepted: string[] }}
 */
export function judgeReport(report) {
  const problems = [];
  const accepted = [];
  if (!report || typeof report !== 'object') {
    return { ok: false, problems: ['the validator report is not a JSON object'], accepted };
  }
  if (report.success !== true) problems.push('the validator reports success: ' + JSON.stringify(report.success));

  const sections = [];
  if (report.manifest) sections.push(report.manifest);
  if (Array.isArray(report.contents)) sections.push(...report.contents);

  for (const section of sections) {
    const where = section.file || '(unnamed)';
    for (const e of Array.isArray(section.errors) ? section.errors : []) {
      problems.push('error in ' + where + ': ' + textOf(e));
    }
    for (const w of Array.isArray(section.warnings) ? section.warnings : []) {
      const text = textOf(w);
      const rule = ACCEPTED_WARNINGS.find(r => r.pattern.test(text));
      if (rule) accepted.push(rule.id + ' (' + where + ')');
      else problems.push('warning in ' + where + ': ' + text);
    }
  }
  return { ok: problems.length === 0, problems, accepted };
}

function main() {
  const dir = process.argv[2] || '.';
  // On Windows the npm-installed `claude` is a .cmd shim, which needs a shell to run.
  const r = spawnSync('claude', ['plugin', 'validate', '--json', dir], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
    maxBuffer: 16 * 1024 * 1024,
  });
  if (r.error) {
    process.stderr.write('check-plugin-validate: cannot run claude: ' + r.error.message + '\n');
    process.exit(1);
  }
  let report;
  try {
    report = JSON.parse(r.stdout);
  } catch {
    process.stderr.write('check-plugin-validate: the validator did not print JSON (exit ' + r.status + ')\n');
    process.stderr.write(r.stdout + r.stderr);
    process.exit(1);
  }
  const { ok, problems, accepted } = judgeReport(report);
  for (const a of accepted) process.stdout.write('[check-plugin-validate] accepted known warning: ' + a + '\n');
  if (!ok) {
    for (const p of problems) process.stderr.write('[check-plugin-validate] FAIL: ' + p + '\n');
    process.exit(1);
  }
  process.stdout.write('[check-plugin-validate] pass: no errors, and no warnings beyond the accepted list\n');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
