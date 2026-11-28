import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSRT, parseVTT, parseSubtitles, parseTime, formatTime, toVTT, cleanText } from '../js/subtitles.js';

test('parseTime handles SRT, VTT and short forms', () => {
  assert.equal(parseTime('00:00:01,500'), 1.5);
  assert.equal(parseTime('01:02:03.004'), 3723.004);
  assert.equal(parseTime('02:03.450'), 123.45);
  assert.equal(parseTime('00:00:01.5'), 1.5);
  assert.throws(() => parseTime('nonsense'));
});

test('formatTime pads and rounds', () => {
  assert.equal(formatTime(3723.004), '01:02:03.004');
  assert.equal(formatTime(1.5, ','), '00:00:01,500');
  assert.equal(formatTime(-2), '00:00:00.000');
});

test('parseSRT reads basic file with CRLF, BOM and multi-line cues', () => {
  const srt = '﻿1\r\n00:00:01,000 --> 00:00:03,500\r\nTake this\r\nand move it\r\n\r\n2\r\n00:00:04,000 --> 00:00:06,000\r\nover here.\r\n';
  const cues = parseSRT(srt);
  assert.equal(cues.length, 2);
  assert.deepEqual(cues[0], { id: 'c1', start: 1, end: 3.5, text: 'Take this and move it' });
  assert.equal(cues[1].text, 'over here.');
});

test('parseSRT tolerates missing index numbers, extra blank lines and markup', () => {
  const srt = '\n\n00:00:01,000 --> 00:00:02,000\n<i>Hello</i> {\\an8}there\n\n\n\n00:00:02,000 --> 00:00:03,000\nA &amp; B\n';
  const cues = parseSRT(srt);
  assert.equal(cues.length, 2);
  assert.equal(cues[0].text, 'Hello there');
  assert.equal(cues[1].text, 'A & B');
});

test('parseSRT skips cues with end before start and sorts by time', () => {
  const srt = '1\n00:00:05,000 --> 00:00:06,000\nsecond\n\n2\n00:00:01,000 --> 00:00:02,000\nfirst\n\n3\n00:00:09,000 --> 00:00:08,000\nbroken\n';
  const cues = parseSRT(srt);
  assert.deepEqual(cues.map((c) => c.text), ['first', 'second']);
  assert.deepEqual(cues.map((c) => c.id), ['c1', 'c2']);
});

test('parseVTT skips header, NOTE and STYLE blocks and reads cue settings', () => {
  const vtt = 'WEBVTT - lecture\nKind: captions\n\nNOTE this is a comment\nover two lines\n\nSTYLE\n::cue { color: red }\n\nintro\n00:01.000 --> 00:02.500 align:start position:10%\n<v Ms Lee>Look at this</v>\n\n00:00:03.000 --> 00:00:04.000\nthat cancels\n';
  const cues = parseVTT(vtt);
  assert.equal(cues.length, 2);
  assert.deepEqual(cues[0], { id: 'c1', start: 1, end: 2.5, text: 'Look at this' });
});

test('parseVTT rejects files without the WEBVTT header', () => {
  assert.throws(() => parseVTT('00:01.000 --> 00:02.000\nhi\n'), /WEBVTT/);
});

test('parseSubtitles picks the parser by name or content and errors on empty', () => {
  assert.equal(parseSubtitles('WEBVTT\n\n00:01.000 --> 00:02.000\nhi\n', 'x.txt').length, 1);
  assert.equal(parseSubtitles('1\n00:00:01,000 --> 00:00:02,000\nhi\n', 'x.srt').length, 1);
  assert.throws(() => parseSubtitles('just some text', 'x.srt'), /No subtitle lines/);
});

test('toVTT round-trips through parseVTT', () => {
  const cues = [
    { id: 'c1', start: 1, end: 2.25, text: 'take this [the 5]' },
    { id: 'c2', start: 3725.5, end: 3726, text: 'arrow --> inside' },
  ];
  const vtt = toVTT(cues);
  assert.match(vtt, /^WEBVTT\n/);
  const back = parseVTT(vtt);
  assert.equal(back.length, 2);
  assert.equal(back[0].text, 'take this [the 5]');
  assert.equal(back[1].start, 3725.5);
  assert.equal(back[1].text, 'arrow -> inside');
});

test('cleanText collapses whitespace', () => {
  assert.equal(cleanText('  a   b \n  c '), 'a b c');
});
