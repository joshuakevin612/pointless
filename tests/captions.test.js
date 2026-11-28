import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chunksToCues, cleanSegmentText, splitText, planWindows, isSilent, friendlyError, MAX_CUE_CHARS } from '../js/captions.js';
import { detect } from '../js/detect.js';
import { toVTT, parseVTT } from '../js/subtitles.js';

test('cleanSegmentText trims and drops non-speech markers', () => {
  assert.equal(cleanSegmentText('  Now take this.  '), 'Now take this.');
  assert.equal(cleanSegmentText(' [BLANK_AUDIO]'), '');
  assert.equal(cleanSegmentText('(music)'), '');
  assert.equal(cleanSegmentText('♪ ♪'), '');
  assert.equal(cleanSegmentText(' ... '), '');
  assert.equal(cleanSegmentText('So [inaudible] move it , there.'), 'So move it, there.');
  assert.equal(cleanSegmentText(null), '');
});

test('chunksToCues gives the parser cue shape, in order, with ids', () => {
  const cues = chunksToCues([
    { timestamp: [0, 2.5], text: ' Now take this' },
    { timestamp: [2.5, 5], text: ' and move it over there.' },
  ]);
  assert.deepEqual(cues, [
    { id: 'c1', start: 0, end: 2.5, text: 'Now take this' },
    { id: 'c2', start: 2.5, end: 5, text: 'and move it over there.' },
  ]);
});

test('chunksToCues drops garbage segments and renumbers', () => {
  const cues = chunksToCues([
    { timestamp: [0, 1], text: '[BLANK_AUDIO]' },
    { timestamp: [1, 3], text: 'Hello.' },
    { timestamp: [3, 4], text: '(music)' },
    { timestamp: [4, 6], text: 'Goodbye.' },
  ]);
  assert.deepEqual(cues.map((c) => [c.id, c.text]), [['c1', 'Hello.'], ['c2', 'Goodbye.']]);
});

test('chunksToCues fixes null and overlapping times', () => {
  const cues = chunksToCues([
    { timestamp: [0, 3], text: 'First.' },
    { timestamp: [2, 4], text: 'Second overlaps.' },
    { timestamp: [5, null], text: 'Last has no end.' },
  ], { duration: 6 });
  assert.equal(cues[0].end, 2);
  assert.equal(cues[1].start, 2);
  assert.equal(cues[2].start, 5);
  assert.equal(cues[2].end, 6, 'null end is guessed but capped at the media length');
  for (const c of cues) assert.ok(c.end > c.start);
  for (let i = 1; i < cues.length; i++) assert.ok(cues[i].start >= cues[i - 1].end);
});

test('chunksToCues fills a missing start and sorts out-of-order segments', () => {
  const cues = chunksToCues([
    { timestamp: [10, 12], text: 'Later.' },
    { timestamp: [1, 2], text: 'Earlier.' },
    { timestamp: [12, 13], text: 'Then.' },
    { timestamp: [null, 15], text: 'No start.' },
  ]);
  assert.deepEqual(cues.map((c) => c.text), ['Earlier.', 'Later.', 'Then.', 'No start.']);
  assert.equal(cues[3].start, 13);
});

test('chunksToCues drops back-to-back repeats', () => {
  const cues = chunksToCues([
    { timestamp: [0, 2], text: 'Thank you.' },
    { timestamp: [2, 4], text: 'Thank you.' },
  ]);
  assert.equal(cues.length, 1);
});

test('long segments split at sentence ends with time shared by characters', () => {
  const a = 'Now take this number and move it over to the other side of the equals sign.';
  const b = 'Then divide both sides by three.';
  const cues = chunksToCues([{ timestamp: [0, 10], text: `${a} ${b}` }]);
  assert.deepEqual(cues.map((c) => c.text), [a, b]);
  assert.equal(cues[0].start, 0);
  assert.equal(cues[1].end, 10);
  const expected = Math.round((10 * a.length / (a.length + b.length)) * 1000) / 1000;
  assert.equal(cues[0].end, expected);
  assert.equal(cues[1].start, cues[0].end);
});

test('splitText keeps every piece within the limit and loses no words', () => {
  const long = 'so we have this, and this, and also this one here, which goes over there, and then we put the other one up here next to it, and it all adds up';
  const parts = splitText(long);
  assert.ok(parts.length > 1);
  for (const p of parts) assert.ok(p.length <= MAX_CUE_CHARS, p);
  assert.equal(parts.join(' '), long);
  assert.deepEqual(splitText('short'), ['short']);
  const word = 'x'.repeat(200);
  assert.ok(splitText(word).every((p) => p.length <= MAX_CUE_CHARS));
});

test('generated cues go through the detector and the VTT writer like a subtitle file', () => {
  const cues = chunksToCues([
    { timestamp: [0, 3], text: ' Now take this' },
    { timestamp: [3, 6], text: ' and move it over there.' },
  ]);
  const phrases = detect(cues).map((f) => f.phrase.toLowerCase());
  assert.ok(phrases.includes('this'), phrases.join('|'));
  assert.ok(phrases.some((p) => p.includes('there')), phrases.join('|'));
  assert.deepEqual(parseVTT(toVTT(cues)), cues);
});

test('planWindows cuts at the quietest point and covers all the audio', () => {
  const sr = 100; // small rate keeps the test fast
  const samples = new Float32Array(sr * 70).fill(0.5);
  // Quiet gap at 27 s and at 52 s.
  samples.fill(0, sr * 27, sr * 27 + 20);
  samples.fill(0, sr * 52, sr * 52 + 20);
  const w = planWindows(samples, { sampleRate: sr, maxSec: 30, searchSec: 6, frameSec: 0.1 });
  assert.equal(w[0].start, 0);
  assert.equal(w[w.length - 1].end, samples.length);
  for (let i = 1; i < w.length; i++) assert.equal(w[i].start, w[i - 1].end);
  for (const x of w) assert.ok(x.end - x.start <= sr * 30);
  assert.ok(Math.abs(w[0].end - sr * 27.1) <= 10, `first cut at ${w[0].end / sr}s`);
  assert.ok(Math.abs(w[1].end - sr * 52.1) <= 10, `second cut at ${w[1].end / sr}s`);
});

test('planWindows leaves short audio whole', () => {
  const w = planWindows(new Float32Array(16000 * 5));
  assert.deepEqual(w, [{ start: 0, end: 80000 }]);
  assert.deepEqual(planWindows(new Float32Array(0)), []);
});

test('isSilent tells quiet from speech-level audio', () => {
  assert.equal(isSilent(new Float32Array(1000)), true);
  assert.equal(isSilent(new Float32Array(1000).fill(0.1)), false);
});

test('friendlyError gives plain messages', () => {
  assert.match(friendlyError({ name: 'EncodingError', message: 'Unable to decode audio data' }, 'decode'), /could not read the sound/);
  assert.match(friendlyError(new TypeError('Failed to fetch'), 'model'), /internet connection/);
  assert.match(friendlyError(new Error('x'), 'library'), /internet connection/);
  assert.match(friendlyError(new RangeError('Array buffer allocation failed'), 'decode'), /not enough memory/);
  assert.match(friendlyError(new Error('boom'), 'transcribe'), /^Captions could not be made\. boom$/);
});
