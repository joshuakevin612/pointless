import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detect, detectInText, tokenize } from '../js/detect.js';

/** Return the flagged phrases for a line, as text. */
const flagged = (text) => detectInText(text).map((s) => text.slice(s.start, s.end));

// Each row: [sentence, expected flagged phrases]. These are the contract for the detector.
const CASES = [
  // R1 fixed phrases
  ['Move it over here.', ['over here']],
  ['Put it OVER THERE', ['OVER THERE']],
  ['Do it like this', ['like this']],
  ['and then like so', ['like so']],
  ['Now this one is easier', ['this one']],
  ['take this guy', ['this guy']],
  ['bring it to this side', ['this side']],
  ['it goes right here', ['right here']],
  // Adjacent matches merge into one flag
  ['take this one over here', ['this one over here']],
  ['this here is the key', ['this here']],
  // R2 bare here / there
  ['write it here', ['here']],
  ['and it goes there.', ['there']],
  ['from here we divide', ['here']],
  // R2 existential there is not flagged
  ['There is a rule for this kind of equation', []],
  ['there are two terms', []],
  ['there\'s a trick', []],
  ['There must be a mistake', []],
  // R3 determiner with vague noun / verb / punctuation / end of line
  ['and that cancels', ['that']],
  ['Take this, and move it', ['this']],
  ['subtract this from both sides', ['this']],
  ['divide that by three', ['that']],
  ['this term becomes negative', ['this term']],
  ['these numbers add up', ['these numbers']],
  ['those two', []],
  ['so this is fifteen', ['this']],
  ['and that\'s twenty', ['that\'s']],
  ['now you get that', ['that']],
  ['look at this', ['this']],
  ['those go together', ['those']],
  // R3 determiner followed by a named thing is not flagged
  ['this equation has one unknown', []],
  ['in this lesson we solve for x', []],
  ['this five moves', []],
  // R3 conjunction / relative "that" is not flagged
  ['so that we can isolate x', []],
  ['notice that the fives cancel', []],
  ['remember that x is unknown', []],
  ['the number that we want', []],
  ['we know that it works', []],
  // R3 explanation forms
  ['this is called the coefficient', []],
  ['that is why we divide', []],
  ['this is a linear equation', []],
  ['that\'s why it works', []],
  ['that\'s the answer', []],
  // Unrelated words containing the letters are ignored
  ['whether thistle grows thereafter', []],
  ['', []],
];

for (const [sentence, expected] of CASES) {
  test(`detect: "${sentence}" → ${JSON.stringify(expected)}`, () => {
    assert.deepEqual(flagged(sentence), expected);
  });
}

test('detect gives stable ids, phrase text and rules', () => {
  const cues = [
    { id: 'c1', start: 0, end: 2, text: 'Take this, move it over here' },
    { id: 'c2', start: 2, end: 4, text: 'There is nothing to point at' },
  ];
  const flags = detect(cues);
  assert.deepEqual(flags, [
    { id: 'c1:5', cueId: 'c1', charStart: 5, charEnd: 9, phrase: 'this', rules: ['R3'] },
    { id: 'c1:19', cueId: 'c1', charStart: 19, charEnd: 28, phrase: 'over here', rules: ['R1'] },
  ]);
  assert.deepEqual(detect(cues), flags, 'same input gives same output');
});

test('merged flags list every rule that fired', () => {
  const [span] = detectInText('this one here');
  assert.deepEqual(span.rules, ['R1', 'R2']);
});

test('tokenize handles curly apostrophes', () => {
  assert.deepEqual(tokenize('that’s it').map((t) => t.word), ['that\'s', 'it']);
});
