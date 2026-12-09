// what-it-is:   shared agent-identity resolution and write-scope table (ADR-0007)
// what-it-does: single home for (a) resolving which plugin agent, if any, fired a
//               hook event, (b) the per-agent write-scope table backing the
//               PreToolUse write-containment constraint (F-AG-01), and (c) the
//               web-gate agent membership (F-AG-02). Both hooks/pre-tool-use.mjs
//               and hooks/post-tool-batch.mjs import from here so the parsing
//               logic and the agent lists are not duplicated - the audit found
//               four independent hardcoded CLI lists elsewhere in the repo, and
//               this module is what prevents that class of drift here.
//
// evidence:     a 2026-08-09 live platform probe, captured locally and not
//               published. PF-2 established that plugin agents report a namespaced
//               agent_type ("nonfiction-studio:<slug>"); PF-1/PF-3 established
//               that generic subagents report an unnamespaced type
//               ("general-purpose") and the parent session carries neither
//               field. See docs/adr/ADR-0007-agent-identity-resolution.md.

import { sep, resolve } from 'node:path';
import { stateDirNameOf, chaptersDirNameOf } from './bible.mjs';
import { adoptionAt, PLUGIN_FILES } from './adoption.mjs';

// ---------------------------------------------------------------------------
// foldForCompare: case-fold a path for comparison only on case-insensitive
// filesystems (F-HK-13). Folding unconditionally WIDENS matching on a
// case-sensitive filesystem (POSIX), which is the wrong direction for a
// security guard: a path that differs only in case from an allowed prefix is
// a DIFFERENT path on Linux/macOS and must not be treated as contained.
// platformOverride is injectable so tests can drive both branches
// deterministically regardless of the host OS; production call sites omit it
// and get the real process.platform.
//
// This is the single home for this helper (previously duplicated: this
// module's own checkAgentWriteConstraint re-implemented the same
// win32-only-lowercase logic inline rather than importing it, which is
// exactly the class of drift this module exists to prevent per the header
// comment above). hooks/pre-tool-use.mjs imports it from here and re-exports
// it under the same name so existing callers of
// `import('../../hooks/pre-tool-use.mjs')` are unaffected.
// ---------------------------------------------------------------------------
export function foldForCompare(p, platformOverride = process.platform) {
  return platformOverride === 'win32' ? p.toLowerCase() : p;
}

// ---------------------------------------------------------------------------
// PLUGIN_NAMESPACE: the plugin slug prefix the platform prepends to agent_type
// for THIS plugin's own agents (probe PF-2, see the evidence note above).
// Equals the "name" field in .claude-plugin/plugin.json. Matching on this
// exact prefix is what lets resolveActiveAgent tell "this plugin's own agent"
// apart from a user's unrelated agent that happens to share a slug.
// ---------------------------------------------------------------------------
export const PLUGIN_NAMESPACE = 'nonfiction-studio';

const NAMESPACE_PREFIX = PLUGIN_NAMESPACE + ':';

// ---------------------------------------------------------------------------
// stripPluginNamespace(value): the single home for the namespace-prefix
// check both resolveActiveAgent (below, keyed off event.agent_type) and the
// Task 8 dispatch-routing guard (hooks/pre-tool-use.mjs, keyed off
// tool_input.subagent_type) rely on. Returns the plugin agent slug (the part
// after "nonfiction-studio:") when value is a string beginning with the
// namespace prefix; returns null in every other case: not a string, empty,
// an unnamespaced type such as "general-purpose", a foreign plugin's
// namespaced value, or a namespaced value with an empty slug. Factored out
// so the two call sites cannot drift on this check the way the module
// header comment warns against.
// ---------------------------------------------------------------------------
export function stripPluginNamespace(value) {
  const s = typeof value === 'string' ? value : '';
  if (!s || !s.startsWith(NAMESPACE_PREFIX)) return null;
  const slug = s.slice(NAMESPACE_PREFIX.length);
  return slug || null;
}

// ---------------------------------------------------------------------------
// resolveActiveAgent(event): ENFORCEMENT-facing resolution.
// Returns the plugin agent slug (the part after "nonfiction-studio:") when
// event.agent_type is a string beginning with the namespace prefix; returns
// null in every other case: field absent, empty, not a string, or an
// unnamespaced type such as "general-purpose". Rationale: only this plugin's
// own agents are subject to this plugin's constraints (roadmap row 1.1, no
// false denies under ambiguity) - a user's unrelated agent that happens to
// share a name must not be constrained.
// ---------------------------------------------------------------------------
export function resolveActiveAgent(event) {
  const agentType = event && typeof event.agent_type === 'string' ? event.agent_type : '';
  return stripPluginNamespace(agentType);
}

// ---------------------------------------------------------------------------
// resolveAgentLabel(event): ATTRIBUTION-facing resolution (D-10 compliance
// layer), NOT enforcement. Returns the RAW event.agent_type string when
// present and non-empty, else null. Deliberately keeps the namespace prefix
// and deliberately keeps unnamespaced types like "general-purpose" - the
// ai-use-log should record what actually fired, not a filtered view of it.
// ---------------------------------------------------------------------------
export function resolveAgentLabel(event) {
  const agentType = event && typeof event.agent_type === 'string' ? event.agent_type : '';
  return agentType ? agentType : null;
}

// ---------------------------------------------------------------------------
// AGENT_WRITE_SCOPES (F-AG-01): per-agent allowed write-prefix table, D-13
// (security posture). Values are book-root-relative directory prefixes each
// agent's OWN shipped prose already claims - these are the claims this table
// makes true. Verified against each agent file's own prose (source of truth
// column) before trusting this table; see docs/adr/ADR-0007-agent-identity-resolution.md
// for the full verification note.
//
//   slug                 allowed prefixes            source of truth
//   research-librarian   research/, <state-dir>/     agents/research-librarian.md:73-74
//   drafting-partner     <chapters-dir>/              agents/drafting-partner.md:69-71
//   line-editor          <chapters-dir>/              agents/line-editor.md:62-64
//   structure-architect  structure/, research/        agents/structure-architect.md:67-69
//   thesis-architect     context/, structure/         agents/thesis-architect.md:64-66
//   developmental-editor <state-dir>/                 agents/developmental-editor.md, Reads and writes
//   voice-guardian       .claude/agent-memory/        agents/voice-guardian.md, Reads and writes
//   continuity-checker   .claude/agent-memory/        agents/continuity-checker.md, Reads and writes
//
// developmental-editor's entry is the whole state folder, because this table's granularity is a
// folder. Its prose limits it further, to <state-dir>/read-throughs/, and narrowing the guard to
// that subfolder is deferred by ADR-0028 (whole-manuscript read-through).
//
// voice-guardian and continuity-checker declare memory: project, and Claude Code then adds Write
// and Edit, which work outside the memory folder too. Their prose claims only their memory, so
// each entry is the whole memory folder, per ADR-0029 (nfs-check-chapter deep mode). It is not each
// agent's own subfolder, because that subfolder's name is observed (ADR-0004, plugin agent memory,
// found a plugin-prefixed name) rather than documented, and a wrong name would deny every memory
// write. fact-checker also has memory but stays absent, for the reason given below.
//
// Deliberately ABSENT (absence means UNCONSTRAINED, not denied - roadmap row
// 1.1, no false denies under ambiguity):
//   fact-checker       - prose declares writes spanning research/, chapters/,
//                        <state-dir>/fact-check-reports/, and .claude/agent-memory/
//                        with no path-guard citation; constraining it would be
//                        a behavior change the prose does not authorize. It IS
//                        web-gated (see WEB_GATED_AGENTS / isWebGatedAgent below).
//   interviewer        - claims no path guard.
//   voice-capture       - claims no path guard.
//   citation-manager    - a Phase 2 agent that does not exist on disk yet.
//
// STATE_DIR_SCOPE stands for the book's state folder, whose name is resolved
// per book at check time (ADR-0015, state folder name), and CHAPTERS_DIR_SCOPE
// for the book's chapters folder, resolved the same way (ADR-0016, adopting an
// existing book), so no table entry ever names a literal folder that a book
// might not use. A fixed chapters/ entry would deny the drafting agents'
// legitimate writes to an adopted book's own chapters folder, and would leave a
// stray chapters/ folder writable.
//
// Shared folders (ADR-0016): in an adopted book, a bible folder that also holds
// the author's own files is listed in meta.json's adoption record. There, a
// table entry naming the whole folder narrows to the plugin's own files in it
// (PLUGIN_FILES in hooks/lib/adoption.mjs), so an agent can no longer reach the
// author's files, such as an interview protocol in research/.
// ---------------------------------------------------------------------------
export const STATE_DIR_SCOPE = '<state-dir>/';
export const CHAPTERS_DIR_SCOPE = '<chapters-dir>/';

export const AGENT_WRITE_SCOPES = {
  'research-librarian': ['research/', STATE_DIR_SCOPE],
  'drafting-partner': [CHAPTERS_DIR_SCOPE],
  'line-editor': [CHAPTERS_DIR_SCOPE],
  'structure-architect': ['structure/', 'research/'],
  'thesis-architect': ['context/', 'structure/'],
  'developmental-editor': [STATE_DIR_SCOPE],
  'voice-guardian': ['.claude/agent-memory/'],
  'continuity-checker': ['.claude/agent-memory/']
};

/**
 * Resolves an agent's table entries to book-root-relative prefixes for one book: the
 * placeholders become the book's folder names, and an entry naming a shared folder becomes that
 * folder's plugin-owned files. A prefix ending in "/" is a folder; any other is one file.
 */
function resolvedPrefixes(agentSlug, bibleRoot, platformOverride) {
  const shared = new Set(adoptionAt(bibleRoot).sharedFolders.map((s) => foldForCompare(s.folder, platformOverride)));
  const prefixes = [];
  for (const prefix of AGENT_WRITE_SCOPES[agentSlug]) {
    if (prefix === STATE_DIR_SCOPE) {
      prefixes.push(stateDirNameOf(bibleRoot) + '/');
    } else if (prefix === CHAPTERS_DIR_SCOPE) {
      prefixes.push(chaptersDirNameOf(bibleRoot) + '/');
    } else {
      const folder = prefix.slice(0, -1);
      if (shared.has(foldForCompare(folder, platformOverride)) && PLUGIN_FILES[folder]) {
        for (const file of PLUGIN_FILES[folder]) prefixes.push(folder + '/' + file);
      } else {
        prefixes.push(prefix);
      }
    }
  }
  return prefixes;
}

// ---------------------------------------------------------------------------
// WEB_GATED_AGENTS (F-AG-02, web gate unenforced): agents that ship
// WebSearch/WebFetch tools and are therefore subject to the web gate. A
// DIFFERENT question from AGENT_WRITE_SCOPES membership (fact-checker and
// citation-manager are web-gated but NOT write-scoped; the reverse also
// holds for the other five table agents). Moved here unchanged from the
// former RESEARCH_AGENTS set in hooks/pre-tool-use.mjs so both hooks share
// one definition instead of drifting independently.
// ---------------------------------------------------------------------------
const WEB_GATED_AGENTS = new Set(['research-librarian', 'fact-checker', 'citation-manager']);

// ---------------------------------------------------------------------------
// isWebGatedAgent(agentSlug): true when the slug ships web tools and is
// therefore subject to the F-AG-02 web gate.
// ---------------------------------------------------------------------------
export function isWebGatedAgent(agentSlug) {
  return Boolean(agentSlug) && WEB_GATED_AGENTS.has(agentSlug);
}

// ---------------------------------------------------------------------------
// checkAgentWriteConstraint(agentSlug, realTargetAbsPath, bibleRoot, platformOverride)
// Returns null to ALLOW, or a deny-reason string naming the slug and its
// allowed prefixes. Allows unconditionally when agentSlug is falsy or absent
// from AGENT_WRITE_SCOPES (absence means unconstrained; this preserves
// today's behavior for agents with no declared scope).
//
// realTargetAbsPath MUST be the REAL (symlink-resolved) target, not the
// lexical one - callers pass the F-HK-04 realpath value so a symlink cannot
// carry a constrained agent's write outside its scope while passing only a
// lexical check. Both realTargetAbsPath and bibleRoot are also run through
// resolve() before the prefix check (matching the resolve() normalization
// the replaced checkResearchAgentConstraint performed), so a lexically
// unnormalized path containing ".." cannot pass the containment check via a
// naive string-prefix match while really resolving outside the agent's
// scope - resolve() is defense in depth here: production callers already
// pass a realpathed target, but this function is an exported member of a
// shared lib and must not trust every future caller to have done that first.
//
// platformOverride defaults to process.platform and is folded via
// foldForCompare (F-HK-13): case-fold only on win32, never on a
// case-sensitive filesystem, since unconditional folding would widen
// containment the wrong way on POSIX.
// ---------------------------------------------------------------------------
export function checkAgentWriteConstraint(agentSlug, realTargetAbsPath, bibleRoot, platformOverride = process.platform) {
  if (!agentSlug || !Object.prototype.hasOwnProperty.call(AGENT_WRITE_SCOPES, agentSlug)) {
    return null;
  }

  const rootNorm = foldForCompare(resolve(bibleRoot), platformOverride);
  const targetNorm = foldForCompare(resolve(realTargetAbsPath), platformOverride);
  const prefixes = resolvedPrefixes(agentSlug, bibleRoot, platformOverride);

  // A prefix may span two segments (a plugin file in a shared folder), so its "/" separators
  // become the platform's before the comparison against the resolved target.
  const inScope = prefixes.some((prefix) => {
    const bare = prefix.endsWith('/') ? prefix.slice(0, -1) : prefix;
    const full = rootNorm + sep + foldForCompare(bare.split('/').join(sep), platformOverride);
    return targetNorm === full || targetNorm.startsWith(full + sep);
  });

  if (inScope) return null;

  return (
    'Agent ' + agentSlug + ' may only write under ' + prefixes.join(', ') +
    '; attempted write to ' + realTargetAbsPath + ' denied per D-13 (security posture)'
  );
}
