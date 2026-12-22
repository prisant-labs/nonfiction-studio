// hooks/lib/publish-readiness.mjs
// what-it-is:   the publish-readiness summary behind `ns-doctor --publish-readiness` (ADR-0036, publish
//               readiness and risk-by)
// what-it-does: reads the files a book already keeps and reports four sections - the disclosure stance,
//               the permissions inventory, the sensitivity review and the human final pass - each with a
//               state of `clear` or `open` and the fixed reason codes that keep it open. It reads the
//               author's typed attestations from context/decisions.md (ADR-0032 Decision 4), the
//               disclosure report's `Prepared` date, research/permissions.md, the evidence log's
//               `quoted-material` entries and progress.json. Pure reader: it writes nothing and reads no
//               clock or file time, so its output is identical for an unchanged tree.
// why:          ADR-0036 Decision 1 puts every count in code, where a test can pin it, so the
//               nfs-publish-readiness skill only presents the facts and asks the author
// used-by:      bin/ns-doctor (--publish-readiness)

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readProgress } from './bible.mjs';
import { adoptionAt } from './adoption.mjs';
import { decisionEntriesAt, validateDecisionEntry, isEligibleForFinal } from './status-engine.mjs';
import { parseEvidenceLog, parsePermissionsLog, riskOf } from './ledger.mjs';
import { permissionsFindings } from './doctor-engine.mjs';

export const DISCLOSURE_REPORT = 'production/disclosure-report.md';
export const PERMISSIONS_LOG = 'research/permissions.md';
export const CHECKLIST = 'production/publish-checklist.md';

/** The two permissions statuses that clear an entry (ADR-0032 Decision 5). */
const CLEARING = new Set(['granted', 'not-required']);

/** Plain code-unit comparison, never localeCompare (determinism across Node builds). */
const byCodePoint = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The `Prepared` date of a disclosure report: the first line that starts with `Prepared` followed by
 * a YYYY-MM-DD date, as nfs-disclosure-report writes it. A `\r\n` ending reads as `\n`. Null when no
 * such line exists.
 *
 * @param {string} text
 * @returns {string|null}
 */
export function preparedDateOf(text) {
  if (typeof text !== 'string') return null;
  const m = /^Prepared (\d{4}-\d{2}-\d{2})(?![\d-])/m.exec(text.replace(/\r\n/g, '\n'));
  return m ? m[1] : null;
}

/**
 * The newest attestation of one kind: an entry whose `actor` is exactly `author`, whose required
 * fields are present, and whose `kind` is exactly `kind` (ADR-0036 Decision 11). Among several, the
 * latest heading date wins; on a tie, the later entry in the file. Null when none counts.
 *
 * @param {object[]} entries - parseDecisionsLog output
 * @param {string} kind
 * @returns {{date: string, label: string}|null}
 */
export function newestAttestation(entries, kind) {
  let best = null;
  for (const entry of entries) {
    if (!entry || entry.actor !== 'author' || entry.kind !== kind) continue;
    if (!validateDecisionEntry(entry).valid) continue;
    if (best === null || entry.date >= best.date) best = { date: entry.date, label: entry.label };
  }
  return best;
}

function readText(root, rel) {
  const path = join(root, rel);
  if (!existsSync(path)) return { present: false, text: null };
  try {
    return { present: true, text: readFileSync(path, 'utf8') };
  } catch {
    return { present: true, text: null };
  }
}

function section(reasons, extra) {
  const sorted = [...new Set(reasons)].sort(byCodePoint);
  return { state: sorted.length === 0 ? 'clear' : 'open', reasons: sorted, ...extra };
}

function disclosureSection(root, entries, briefAdopted) {
  const report = readText(root, DISCLOSURE_REPORT);
  const prepared = report.text === null ? null : preparedDateOf(report.text);
  const attestation = briefAdopted ? newestAttestation(entries, 'disclosure-stance') : null;
  // ADR-0036 Decision 4: stale means dated before the report's Prepared date. The same day is not.
  const stale = attestation !== null && prepared !== null && attestation.date < prepared;
  const reasons = [];
  if (!report.present) reasons.push('no-report');
  else if (prepared === null) reasons.push('report-undated');
  if (!briefAdopted) reasons.push('brief-not-adopted');
  else if (attestation === null) reasons.push('no-attestation');
  else if (stale) reasons.push('attestation-stale');
  return section(reasons, {
    report: { path: DISCLOSURE_REPORT, present: report.present, prepared },
    attestation,
    stale,
  });
}

function permissionsSection(root, entries, briefAdopted, claimsAdopted) {
  const attestation = briefAdopted ? newestAttestation(entries, 'permissions-reviewed') : null;
  const log = { path: PERMISSIONS_LOG, present: false, read: claimsAdopted };
  let perm = [];
  let malformed = [];
  if (claimsAdopted) {
    const file = readText(root, PERMISSIONS_LOG);
    log.present = file.present;
    if (file.text !== null) perm = parsePermissionsLog(file.text);
    malformed = permissionsFindings(root)
      .map((f) => ({ id: f.path.slice(f.path.indexOf('#') + 1), message: f.message }))
      .sort((a, b) => byCodePoint(a.id, b.id) || byCodePoint(a.message, b.message));
  }
  const str = (v) => (typeof v === 'string' ? v : null);
  const listed = perm
    .map((e) => ({
      id: e.id,
      handle: e.handle,
      item: str(e.item),
      type: str(e.type),
      status: str(e.status),
      added_by: str(e['added-by']),
      reason: str(e.reason),
      open: !CLEARING.has(e.status),
    }))
    .sort((a, b) => byCodePoint(a.id, b.id));

  // ADR-0036 Decision 5: a quoted-material evidence entry no permissions entry links may need one.
  // A hint only: it never enters `reasons`.
  const linked = new Set();
  for (const e of perm) {
    if (typeof e.evidence !== 'string') continue;
    for (const id of e.evidence.split(',')) if (id.trim() !== '') linked.add(id.trim());
  }
  let mayNeedEntry = [];
  if (claimsAdopted) {
    const ev = readText(root, 'research/evidence-log.md');
    if (ev.text !== null) {
      mayNeedEntry = parseEvidenceLog(ev.text)
        .filter((e) => riskOf(e) === 'quoted-material' && !linked.has(e.id))
        .map((e) => ({ id: e.id, handle: e.handle, claim: str(e.claim) }))
        .sort((a, b) => byCodePoint(a.id, b.id));
    }
  }

  const reasons = [];
  if (!claimsAdopted) reasons.push('claims-not-adopted');
  else if (!log.present) reasons.push('no-log');
  if (listed.some((e) => e.open)) reasons.push('open-entries');
  if (malformed.length > 0) reasons.push('malformed-entries');
  if (!briefAdopted) reasons.push('brief-not-adopted');
  else if (attestation === null) reasons.push('no-attestation');
  return section(reasons, {
    log,
    attestation,
    entries: listed,
    open_entries: listed.filter((e) => e.open).map((e) => e.id),
    not_required: listed.filter((e) => e.status === 'not-required').map((e) => ({ id: e.id, item: e.item, reason: e.reason })),
    malformed,
    may_need_entry: mayNeedEntry,
  });
}

function sensitivitySection(entries, briefAdopted) {
  const attestation = briefAdopted ? newestAttestation(entries, 'sensitivity-reviewed') : null;
  const reasons = [];
  if (!briefAdopted) reasons.push('brief-not-adopted');
  else if (attestation === null) reasons.push('no-attestation');
  // ADR-0036 Decision 6 and ADR-0027 Decision 6: no sensitivity reader agent exists, and the
  // checklist says so.
  return section(reasons, { attestation, sensitivity_reader: 'not-run' });
}

function finalPassSection(root, entries) {
  let progress = null;
  try {
    progress = readProgress(root);
  } catch {
    progress = null;
  }
  const raw = progress && Array.isArray(progress.chapters) ? progress.chapters : [];
  const chapters = raw
    .filter((c) => c && typeof c.slug === 'string' && c.slug !== '')
    .map((c) => {
      const status = typeof c.status === 'string' ? c.status : null;
      // The promotion ceremony's own predicate, read the way hooks/post-tool-batch.mjs reads it.
      return { slug: c.slug, status, eligible: status === 'final' || isEligibleForFinal(c.slug, entries) };
    })
    .sort((a, b) => byCodePoint(a.slug, b.slug));
  const notFinal = chapters.filter((c) => c.status !== 'final').map((c) => c.slug);
  const reasons = [];
  if (progress === null) reasons.push('no-progress');
  else if (chapters.length === 0) reasons.push('no-chapters');
  if (notFinal.length > 0) reasons.push('chapters-not-final');
  return section(reasons, { chapters, not_final: notFinal });
}

/**
 * The publish-readiness summary for the book at `root` (ADR-0036). Never throws on book content:
 * a missing or unreadable file is a reason, not an error.
 *
 * @param {string} root - absolute book root
 * @returns {object} the object `ns-doctor --publish-readiness --json` prints
 */
export function summarizePublishReadiness(root) {
  const { elements } = adoptionAt(root);
  const briefAdopted = elements.brief === true;
  const claimsAdopted = elements.claims === true;
  // Attestations count only when the brief element is the plugin's (ADR-0016); the promotion
  // ceremony reads the file regardless, so eligibility uses every entry.
  const all = decisionEntriesAt(root);
  const sections = {
    disclosure: disclosureSection(root, all, briefAdopted),
    permissions: permissionsSection(root, all, briefAdopted, claimsAdopted),
    sensitivity: sensitivitySection(all, briefAdopted),
    final_pass: finalPassSection(root, all),
  };
  const open = Object.keys(sections).filter((k) => sections[k].state === 'open').sort(byCodePoint);
  return {
    check: 'publish-readiness',
    ready: open.length === 0,
    open_sections: open,
    adoption: { brief: briefAdopted, claims: claimsAdopted },
    checklist: { path: CHECKLIST, present: existsSync(join(root, CHECKLIST)) },
    sections,
  };
}

/**
 * The text form of the summary: one `[publish-readiness]` line per fact, in a fixed order. Every
 * `not-required` reason is repeated verbatim. Deterministic, like the JSON.
 *
 * @param {object} s - summarizePublishReadiness output
 * @returns {string} lines joined with \n, ending in \n
 */
export function renderPublishReadinessText(s) {
  const p = '[publish-readiness]';
  const out = [];
  const head = (name, sec) => p + ' ' + name + ': ' + sec.state + (sec.reasons.length ? ' (' + sec.reasons.join(', ') + ')' : '');
  const att = (a) => (a ? 'attested ' + a.date + ' (' + a.label + ')' : 'no attestation');
  out.push(p + ' ready: ' + (s.ready ? 'yes' : 'no') + (s.open_sections.length ? '; open: ' + s.open_sections.join(', ') : ''));

  const d = s.sections.disclosure;
  out.push(head('disclosure', d));
  out.push(p + ' disclosure: report ' + d.report.path + ': ' +
    (!d.report.present ? 'not found' : d.report.prepared ? 'prepared ' + d.report.prepared : 'no Prepared date') +
    '; ' + att(d.attestation) + (d.stale ? ', before the report was prepared' : ''));

  const m = s.sections.permissions;
  out.push(head('permissions', m));
  out.push(p + ' permissions: log ' + m.log.path + ': ' +
    (!m.log.read ? 'not read (claims not adopted)' : m.log.present ? m.entries.length + ' entr' + (m.entries.length === 1 ? 'y' : 'ies') : 'no log kept') +
    '; ' + att(m.attestation));
  for (const e of m.entries) {
    out.push(p + ' permissions: ' + e.id + ' (' + e.handle + ') ' + (e.status === null ? 'no status' : e.status) +
      (e.open ? ' [open]' : '') + '; added-by ' + (e.added_by === null ? '-' : e.added_by) + '; item: ' + (e.item === null ? '-' : e.item));
  }
  for (const e of m.not_required) {
    out.push(p + ' permissions: ' + e.id + ' not-required reason: ' + (e.reason === null ? '(none given)' : e.reason));
  }
  for (const f of m.malformed) out.push(p + ' permissions: NOTICE malformed: ' + f.message);
  for (const e of m.may_need_entry) {
    out.push(p + ' permissions: ' + e.id + ' (' + e.handle + ') is quoted-material and no permissions entry links it; it may need an entry');
  }

  const t = s.sections.sensitivity;
  out.push(head('sensitivity', t));
  out.push(p + ' sensitivity: ' + att(t.attestation) + '; no sensitivity reader has run');

  const f = s.sections.final_pass;
  out.push(head('final-pass', f));
  for (const c of f.chapters) {
    out.push(p + ' final-pass: ' + c.slug + ': ' + (c.status === null ? 'no status' : c.status) +
      (c.status === 'final' ? '' : c.eligible ? ' (eligible: has a final-pass attestation)' : ' (not yet eligible)'));
  }
  return out.join('\n') + '\n';
}
