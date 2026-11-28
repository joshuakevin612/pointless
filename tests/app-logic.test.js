import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PROBLEMS, solve, parseAnswer, checkAnswer, equationText, equationSpoken, workedSteps } from '../js/practice.js';
import { parseYouTubeId } from '../js/player.js';
import { newProject, validateProject, addManualFlag, removeFlag, counts, flagStatus } from '../js/project.js';
import { parseSRT } from '../js/subtitles.js';
import { detect } from '../js/detect.js';
import { pausePoints } from '../js/schedule.js';

test('practice problems have whole-number answers', () => {
  for (const p of PROBLEMS) assert.ok(Number.isInteger(solve(p)), equationText(p));
  assert.deepEqual(PROBLEMS.map(solve), [5, 4, 6]);
});

test('parseAnswer accepts common forms', () => {
  assert.equal(parseAnswer('5'), 5);
  assert.equal(parseAnswer(' x = 5 '), 5);
  assert.equal(parseAnswer('X=5.0'), 5);
  assert.equal(parseAnswer('10/2'), 5);
  assert.equal(parseAnswer('−3'), -3);
  assert.equal(parseAnswer('five'), null);
  assert.equal(parseAnswer('1/0'), null);
});

test('checkAnswer explains a wrong answer by substitution', () => {
  const p = PROBLEMS[0]; // 4x - 3 = 17
  assert.equal(checkAnswer(p, '5').correct, true);
  const wrong = checkAnswer(p, '6');
  assert.equal(wrong.correct, false);
  assert.match(wrong.message, /left side would be 21, not 17/);
  assert.match(checkAnswer(p, 'abc').message, /Type a number/);
});

test('equation text and spoken form', () => {
  assert.equal(equationText(PROBLEMS[0]), '4x − 3 = 17');
  assert.equal(equationSpoken(PROBLEMS[0]), 'four x minus three equals seventeen');
  assert.equal(equationSpoken(PROBLEMS[1]), 'two x plus seven equals fifteen');
  assert.equal(workedSteps(PROBLEMS[1]).length, 4);
});

test('parseYouTubeId handles common links and rejects others', () => {
  const id = 'dQw4w9WgXcQ';
  for (const u of [
    `https://www.youtube.com/watch?v=${id}`, `https://youtube.com/watch?v=${id}&t=42s`,
    `https://youtu.be/${id}?si=abc`, `https://www.youtube.com/shorts/${id}`,
    `https://www.youtube.com/embed/${id}`, `https://m.youtube.com/watch?v=${id}`,
    `youtube.com/watch?v=${id}`, id,
  ]) assert.equal(parseYouTubeId(u), id, u);
  for (const u of ['', 'hello', 'https://vimeo.com/123', 'https://youtube.com/watch?v=short', 'https://evil.com/watch?v=dQw4w9WgXcQ']) {
    assert.equal(parseYouTubeId(u), null, u);
  }
});

const cues = [
  { id: 'c1', start: 0, end: 2, text: 'take this over here' },
  { id: 'c2', start: 2, end: 4, text: 'divide by it' },
];

test('newProject detects flags; manual flags sort into place and can be removed', () => {
  const p = newProject({ title: 'T', source: { type: 'none' }, cues });
  assert.equal(p.flags.length, 1); // "this over here" merges
  const m = addManualFlag(p, 'c2');
  assert.equal(m.id, 'c2:m1');
  assert.equal(addManualFlag(p, 'c2').id, 'c2:m2');
  p.clar[m.id] = { status: 'clarified', text: 'by 3' };
  assert.deepEqual(counts(p), { total: 3, clarified: 1, dismissed: 0, pending: 2 });
  removeFlag(p, m.id);
  assert.equal(p.clar[m.id], undefined);
  assert.equal(p.flags.length, 2);
});

test('flagStatus treats a blank clarification as pending', () => {
  const p = newProject({ title: 'T', source: { type: 'none' }, cues });
  p.clar[p.flags[0].id] = { status: 'clarified', text: '  ' };
  assert.equal(flagStatus(p, p.flags[0].id), 'pending');
});

test('validateProject round-trips JSON and rejects broken files', () => {
  const p = newProject({ title: 'T', source: { type: 'none' }, cues });
  assert.deepEqual(validateProject(JSON.parse(JSON.stringify(p))), p);
  assert.throws(() => validateProject(null), /not a Pointless project/);
  assert.throws(() => validateProject({ ...p, version: 99 }), /version/);
  assert.throws(() => validateProject({ ...p, cues: [] }), /no subtitle lines/);
  assert.throws(() => validateProject({ ...p, flags: [{ cueId: 'zz', charStart: 0 }] }), /missing line/);
});

test('sample lecture: detector output matches the shipped example clarifications', () => {
  const sampleCues = parseSRT(fs.readFileSync(new URL('../sample/lecture.srt', import.meta.url), 'utf8'));
  const example = JSON.parse(fs.readFileSync(new URL('../sample/clarifications.json', import.meta.url), 'utf8'));
  const flags = detect(sampleCues);
  assert.equal(sampleCues.length, 14);
  assert.equal(flags.length, 15);
  const ids = new Set([...flags.map((f) => f.id), ...example.manualFlags.map((m) => m.id)]);
  for (const key of Object.keys(example.clar)) assert.ok(ids.has(key), `clarification ${key} has no flag`);
  assert.equal(ids.size, Object.keys(example.clar).length, 'every flag has an example');
  const allFlags = [...flags, ...example.manualFlags.map((m) => ({ ...m, charStart: 999, charEnd: 999 }))];
  assert.equal(pausePoints(sampleCues, allFlags, example.clar).length, 10);
});
