import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pausePoints, tick, pendingAtEnd, PAUSE_LEAD } from '../js/schedule.js';
import { repairText, buildRepairedVTT, buildTranscript } from '../js/export.js';
import { parseVTT } from '../js/subtitles.js';

const cues = [
  { id: 'c1', start: 0, end: 3, text: 'Take this, move it over here' },
  { id: 'c2', start: 3, end: 6, text: 'and that cancels' },
  { id: 'c3', start: 6, end: 9, text: 'so x equals five' },
];
const flags = [
  { id: 'c1:5', cueId: 'c1', charStart: 5, charEnd: 9 },
  { id: 'c1:19', cueId: 'c1', charStart: 19, charEnd: 28 },
  { id: 'c2:4', cueId: 'c2', charStart: 4, charEnd: 8 },
];
const clar = {
  'c1:19': { status: 'clarified', text: 'to the right side' },
  'c1:5': { status: 'clarified', text: 'the plus 5' },
  'c2:4': { status: 'dismissed', text: '' },
};

test('pausePoints: one per clarified cue, texts in reading order, dismissed ignored', () => {
  const pts = pausePoints(cues, flags, clar);
  assert.equal(pts.length, 1);
  assert.equal(pts[0].cueId, 'c1');
  assert.equal(pts[0].time, 3 - PAUSE_LEAD);
  assert.deepEqual(pts[0].texts, ['the plus 5', 'to the right side']);
});

test('pausePoints ignores blank and pending clarifications', () => {
  const pts = pausePoints(cues, flags, { 'c1:5': { status: 'clarified', text: '   ' }, 'c2:4': { status: 'pending', text: 'x' } });
  assert.equal(pts.length, 0);
});

test('tick pauses once when playback crosses a point', () => {
  const pts = pausePoints(cues, flags, clar);
  let r = tick(pts, new Set(), 2.8, 2.9);
  assert.equal(r.pause, null);
  r = tick(pts, r.fired, 2.9, 2.96);
  assert.equal(r.pause?.cueId, 'c1');
  const again = tick(pts, r.fired, 2.96, 3.0);
  assert.equal(again.pause, null, 'does not pause twice');
});

test('tick: seeking backward re-arms, seeking forward skips', () => {
  const pts = pausePoints(cues, flags, clar);
  const fired = new Set(['c1']);
  const back = tick(pts, fired, 5, 1);
  assert.equal(back.fired.has('c1'), false);
  const forward = tick(pts, new Set(), 0.5, 7);
  assert.equal(forward.pause, null, 'a jump is a seek, not playback');
  assert.equal(tick(pts, back.fired, 2.9, 3).pause?.cueId, 'c1');
});

test('pendingAtEnd returns a point the media ended before reaching', () => {
  const pts = pausePoints(cues, flags, clar);
  assert.equal(pendingAtEnd(pts, new Set(), 2.5)?.cueId, 'c1');
  assert.equal(pendingAtEnd(pts, new Set(['c1']), 2.5), null);
});

test('repairText inserts after each phrase, keeping punctuation', () => {
  assert.equal(repairText(cues[0], flags, clar), 'Take this [the plus 5], move it over here [to the right side]');
  assert.equal(repairText(cues[1], flags, clar), 'and that cancels', 'dismissed flags change nothing');
});

test('manual flag at end of line appends the clarification', () => {
  const f = [{ id: 'c3:m', cueId: 'c3', charStart: 16, charEnd: 16 }];
  assert.equal(repairText(cues[2], f, { 'c3:m': { status: 'clarified', text: 'writes x = 5' } }), 'so x equals five [writes x = 5]');
});

test('buildRepairedVTT is valid VTT with original timings', () => {
  const vtt = buildRepairedVTT(cues, flags, clar);
  const back = parseVTT(vtt);
  assert.equal(back.length, 3);
  assert.equal(back[0].end, 3);
  assert.match(back[0].text, /\[to the right side\]/);
});

test('buildTranscript has header, count and timestamps', () => {
  const t = buildTranscript({ title: 'Demo', cues, flags, clar });
  assert.match(t, /^Demo - transcript with explanations/);
  assert.match(t, /\(2 explanations\)/);
  assert.match(t, /\[00:00:03\] and that cancels/);
});
