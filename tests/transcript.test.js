import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTranscript, parsePastedSubtitles } from '../js/subtitles.js';
import { detect } from '../js/detect.js';

test('parseTranscript reads timestamps on their own lines', () => {
  const cues = parseTranscript('0:00\nso today we are going to\nsolve this\n0:04\ntake this and move it over here\n0:07\nlike that');
  assert.deepEqual(cues.map((c) => [c.id, c.start, c.end, c.text]), [
    ['c1', 0, 4, 'so today we are going to solve this'],
    ['c2', 4, 7, 'take this and move it over here'],
    ['c3', 7, 9, 'like that'],
  ]);
});

test('parseTranscript reads timestamps and words on one line, and hours', () => {
  const cues = parseTranscript('0:58 nearly there\r\n1:02:03 and this one goes here');
  assert.equal(cues.length, 2);
  assert.equal(cues[0].text, 'nearly there');
  assert.equal(cues[1].start, 3723);
});

test('parseTranscript skips headings, spoken times and sound notes', () => {
  const text = 'Transcript\nSearch in video\n0:00\n0 seconds\n[Music]\n0:03\n3 seconds\nmove this here\n1:05\n1 minute, 5 seconds\nthen this';
  const cues = parseTranscript(text);
  assert.deepEqual(cues.map((c) => c.text), ['move this here', 'then this']);
});

test('parseTranscript does not stretch a line across a long silence', () => {
  const cues = parseTranscript('0:10\nput it there\n1:00\nnext part');
  assert.equal(cues[0].end, 12); // 3 words → 2 s minimum
  assert.ok(cues[1].end > 60);
});

test('parseTranscript merges lines that share a timestamp and sorts', () => {
  const cues = parseTranscript('0:05\nsecond\n0:01\nfirst\n0:05\npart');
  assert.deepEqual(cues.map((c) => c.text), ['first', 'second part']);
});

test('parsePastedSubtitles accepts pasted SRT too, and explains an empty paste', () => {
  const cues = parsePastedSubtitles('1\n00:00:01,000 --> 00:00:02,000\nhello\n');
  assert.equal(cues[0].text, 'hello');
  assert.throws(() => parsePastedSubtitles('just some words, no times'), /No timed lines/);
});

test('lower-case YouTube auto captions still raise unclear moments', () => {
  const cues = parseTranscript('0:00\nok so take this\n0:02\nand move it over here');
  assert.ok(detect(cues).length > 0);
});
