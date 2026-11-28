import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  PROBLEMS, practiceMode, isSampleProject, lectureKey, recallQuestions, checkRecall, keywords, clockText,
} from '../js/practice.js';
import { newProject, addManualFlag } from '../js/project.js';
import { parseSRT } from '../js/subtitles.js';

const SRT = `1
00:00:01,000 --> 00:00:04,000
Welcome to the lecture on cells.

2
00:02:13,000 --> 00:02:17,000
Now take this and move it over there.

3
00:02:20,000 --> 00:02:24,000
Look at this part here.
`;

function ownLecture() {
  return newProject({ title: 'Cells', source: { type: 'file', name: 'cells.mp4', size: 1 }, subtitleName: 'cells.srt', cues: parseSRT(SRT) });
}

test('no lecture or the sample lecture gets the algebra problems', () => {
  assert.equal(practiceMode(null), 'sample');
  assert.equal(isSampleProject(undefined), true);
  const sample = newProject({ title: 'Sample', source: { type: 'sample' }, cues: parseSRT(fs.readFileSync('sample/lecture.srt', 'utf8')) });
  assert.equal(practiceMode(sample), 'sample');
  assert.equal(PROBLEMS.length, 3);
});

test('any other lecture gets recall questions', () => {
  assert.equal(practiceMode(ownLecture()), 'lecture');
  assert.equal(practiceMode({ ...ownLecture(), source: { type: 'youtube', youtubeId: 'x' } }), 'lecture');
  assert.equal(practiceMode({ ...ownLecture(), source: { type: 'none' } }), 'lecture');
});

test('recall questions follow the timeline and quote the line', () => {
  const p = ownLecture();
  assert.ok(p.flags.length >= 3, 'detector should flag the pointing words');
  // Explain in reverse order, to prove the output is sorted by time.
  const ids = p.flags.map((f) => f.id);
  for (const id of [...ids].reverse()) p.clar[id] = { status: 'clarified', text: `meaning of ${id}` };
  const qs = recallQuestions(p);
  assert.deepEqual(qs.map((q) => q.flagId), ids);
  const first = qs.find((q) => q.quote.startsWith('Now take this'));
  assert.equal(first.timeText, '2:13');
  assert.match(first.prompt, /^What did “.+” mean here\?$/);
  assert.equal(first.answer, `meaning of ${first.flagId}`);
  for (let i = 1; i < qs.length; i++) assert.ok(qs[i].time >= qs[i - 1].time);
});

test('skipped and unexplained moments are left out', () => {
  const p = ownLecture();
  const [a, b, c] = p.flags;
  p.clar[a.id] = { status: 'dismissed', text: '' };
  p.clar[b.id] = { status: 'clarified', text: '   ' };
  p.clar[c.id] = { status: 'clarified', text: 'the red cell wall' };
  const qs = recallQuestions(p);
  assert.deepEqual(qs.map((q) => q.flagId), [c.id]);
});

test('a lecture with no explanations has no questions', () => {
  assert.deepEqual(recallQuestions(ownLecture()), []);
  assert.deepEqual(recallQuestions(null), []);
  const none = newProject({ title: 'Plain', source: { type: 'none' }, cues: parseSRT('1\n00:00:01,000 --> 00:00:02,000\nHello everyone.\n') });
  assert.equal(none.flags.length, 0);
  assert.deepEqual(recallQuestions(none), []);
});

test('manual moments get a general prompt', () => {
  const p = ownLecture();
  const f = addManualFlag(p, p.cues[0].id);
  p.clar[f.id] = { status: 'clarified', text: 'the diagram of a cell' };
  const q = recallQuestions(p).find((x) => x.flagId === f.id);
  assert.equal(q.prompt, 'What was the speaker pointing at here?');
  assert.equal(q.timeText, '0:01');
});

test('checkRecall is lenient but never claims a wrong answer is right', () => {
  const q = { answer: 'the plus 5, now written as minus 5 after the 20' };
  assert.deepEqual(keywords(q.answer), ['plus', '5', 'written', 'minus', 'after', '20']);
  assert.equal(checkRecall(q, '').status, 'empty');
  assert.equal(checkRecall(q, 'the plus 5 written as minus 5 after 20').status, 'match');
  assert.equal(checkRecall(q, 'the x').status, 'compare');
  assert.match(checkRecall(q, 'the x').message, /minus 5 after the 20$/);
  assert.match(checkRecall(q, 'plus 5 minus 20 after').message, /^Looks right\./);
});

test('lectureKey changes between lectures but not with edits', () => {
  const p = ownLecture();
  const k = lectureKey(p);
  p.clar[p.flags[0].id] = { status: 'clarified', text: 'x' };
  assert.equal(lectureKey(p), k);
  assert.notEqual(lectureKey({ ...p, title: 'Other' }), k);
  assert.equal(lectureKey(null), 'none');
});

test('clockText', () => {
  assert.equal(clockText(133.4), '2:13');
  assert.equal(clockText(3725), '1:02:05');
  assert.equal(clockText(0), '0:00');
});
