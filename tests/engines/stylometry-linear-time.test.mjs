// tests/engines/stylometry-linear-time.test.mjs
// what-it-is:   regression tests for two regular expressions in hooks/lib/stylometry-engine.mjs
// what-it-does: proves countWords and measureChapter finish quickly on one very long token, and
//               that the faster contraction and sentence-end patterns match exactly what the
//               earlier patterns matched
// why:          the contraction pattern /[a-zA-Z]+'[a-zA-Z]+/g and the sentence-end pattern
//               /[.!?]+(?:\s|$)/g backtracked from every position inside a long run of letters or
//               periods, so time grew with the square of the run. A 100,000-letter token took
//               about 3 seconds and a 100,000-period run about 7 seconds on the Stop and
//               PostToolBatch hook paths. A lookbehind that refuses to start a match in the middle
//               of a run makes the scan linear without changing any match.
// runner:       node --test "tests/engines/*.test.mjs"

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countWords, measureChapter } from '../../hooks/lib/stylometry-engine.mjs';

// The patterns as they stood before the fix. Kept here only as the reference the new ones must
// agree with; nothing outside this test uses them.
const OLD_CONTRACTION_RE = /[a-zA-Z]+'[a-zA-Z]+/g;
const OLD_SENTENCE_END_RE = /[.!?]+(?:\s|$)/g;

// Inputs chosen to hit every place a lookbehind could change a match: runs that end in a
// contraction, chained apostrophes, a match that ends mid-word, non-ASCII letters next to ASCII
// ones, period runs that do and do not end at whitespace, and the end of the string.
const CASES = [
  "don't stop",
  "rock'n'roll is here",
  "abc'defg'hi",
  "o'clock and y'all, it's the author's view",
  "caf\u00e9d'x and na\u00efve'ly",
  "'quoted' words and trailing'",
  'Wait... what?! Really. Yes!',
  'a..x. b',
  'one.two. three',
  'end of text.',
  'no punctuation at all',
  '... leading dots and ?! marks',
  'e.g. i.e. U.S. etc.',
];

function matchesOf(re, text) {
  re.lastIndex = 0;
  return text.match(re) || [];
}

// measureChapter exposes ratios, not counts, so the counts are checked through the two ratios that
// carry them: contraction_rate (contractions per sentence) and avg_sentence_length (words per
// sentence). The probe cases hold no headings, claim markers or typographic quotes, so the
// engine's preprocessing leaves them as they are apart from whitespace.
test('the contraction and sentence counts agree with the earlier patterns on every probe case', () => {
  for (const text of CASES) {
    const m = measureChapter(text);
    const normalized = text.replace(/\s+/g, ' ').trim();
    const oldContractions = matchesOf(OLD_CONTRACTION_RE, normalized).length;
    const oldEnds = matchesOf(OLD_SENTENCE_END_RE, normalized).length;
    const oldSentences = oldEnds > 0 ? oldEnds : (normalized.length > 0 ? 1 : 0);
    const words = countWords(text);
    assert.equal(m.contraction_rate, oldContractions / oldSentences, 'contractions for ' + JSON.stringify(text));
    assert.equal(m.avg_sentence_length, words / oldSentences, 'sentences for ' + JSON.stringify(text));
  }
});

// The new patterns, copied from hooks/lib/stylometry-engine.mjs. The probe cases above check them
// through the engine; this exhaustive test checks the patterns themselves on every string of up to
// six characters over an alphabet holding each character class that matters: two ASCII letters,
// a non-ASCII letter, an apostrophe, the three sentence marks and a space (8^6 = 262,144 strings
// at the longest length). If the copies here drift from the engine, the probe-case test catches it.
const NEW_CONTRACTION_RE = /(?<![a-zA-Z])[a-zA-Z]+'[a-zA-Z]+/g;
const NEW_SENTENCE_END_RE = /(?<![.!?])[.!?]+(?:\s|$)/g;

test('the new patterns match exactly what the old ones matched, on every short string', () => {
  const alphabet = ['a', 'B', '\u00e9', "'", '.', '!', '?', ' '];
  let checked = 0;
  const visit = (s, depth) => {
    const oldC = matchesOf(OLD_CONTRACTION_RE, s).join('|');
    const newC = matchesOf(NEW_CONTRACTION_RE, s).join('|');
    if (oldC !== newC) assert.fail('contraction mismatch on ' + JSON.stringify(s) + ': ' + oldC + ' vs ' + newC);
    const oldS = matchesOf(OLD_SENTENCE_END_RE, s).join('|');
    const newS = matchesOf(NEW_SENTENCE_END_RE, s).join('|');
    if (oldS !== newS) assert.fail('sentence-end mismatch on ' + JSON.stringify(s) + ': ' + oldS + ' vs ' + newS);
    checked++;
    if (depth === 6) return;
    for (const ch of alphabet) visit(s + ch, depth + 1);
  };
  visit('', 0);
  assert.ok(checked > 290000, 'checked ' + checked + ' strings');
});

test('the copied patterns in this file are the ones the engine uses', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../../hooks/lib/stylometry-engine.mjs', import.meta.url), 'utf8');
  assert.ok(src.includes('const CONTRACTION_RE = ' + NEW_CONTRACTION_RE.toString() + ';'));
  assert.ok(src.includes('const SENTENCE_END_RE = ' + NEW_SENTENCE_END_RE.toString() + ';'));
});

// The budget is generous: the fixed scan takes a few milliseconds, the old one seconds. A slow CI
// runner stays far inside it, so this cannot flake on load, and a quadratic scan cannot pass it.
const BUDGET_MS = 1000;

for (const [label, text] of [
  ['a 100,000-letter token', 'a'.repeat(100000)],
  ['a 100,000-period run inside a word', 'word' + '.'.repeat(100000) + 'x'],
  ['a 100,000-letter token ending in an apostrophe', 'b'.repeat(100000) + "'"],
]) {
  test('countWords and measureChapter finish within ' + BUDGET_MS + ' ms on ' + label, () => {
    const t0 = performance.now();
    countWords(text);
    measureChapter(text);
    const elapsed = performance.now() - t0;
    assert.ok(elapsed < BUDGET_MS, label + ' took ' + elapsed.toFixed(0) + ' ms');
  });
}
