import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLiveTimeline } from '../js/captions.js';

const SR = 100; // small sample rate keeps the tests fast; times are in seconds
const BLOCK = 25; // 0.25 s

function block(n = BLOCK) {
  const b = new Float32Array(n);
  for (let i = 0; i < n; i++) b[i] = Math.sin(i) * 0.5;
  return b;
}

function setup(opts = {}) {
  const windows = [];
  const tl = createLiveTimeline({ onWindow: (w) => windows.push(w), sampleRate: SR, latency: 0, ...opts });
  /** play from video time `from` for `secs`, clock reported at each block's end */
  const play = (from, secs) => {
    for (let t = from + 0.25; t <= from + secs + 1e-9; t += 0.25) tl.push(block(), t, true);
  };
  return { tl, windows, play };
}

const round = (n) => Math.round(n * 100) / 100;

test('steady playing is cut into windows of at most 30 s with the right start times', () => {
  const { tl, windows, play } = setup();
  play(0, 70);
  tl.flush();
  assert.ok(windows.length >= 3);
  assert.equal(round(windows[0].start), 0.25); // the first block after a start is dropped
  for (let i = 1; i < windows.length; i++) {
    assert.equal(round(windows[i].start), round(windows[i - 1].start + windows[i - 1].audio.length / SR));
  }
  assert.ok(windows.every((w) => w.audio.length <= 30 * SR));
  const total = windows.reduce((n, w) => n + w.audio.length, 0);
  assert.equal(total, 70 * SR - BLOCK);
  assert.equal(tl.recorded, 70 - 0.25);
});

test('pausing ends a window; playing again starts a new one at the new time', () => {
  const { tl, windows, play } = setup();
  play(0, 5);
  tl.push(block(), 5, false); // paused
  assert.equal(windows.length, 1);
  play(5, 5);
  tl.flush();
  assert.equal(windows.length, 2);
  assert.equal(round(windows[1].start), 5.25);
});

test('blocks are dropped while the clock stands still (an ad, or buffering)', () => {
  const { tl, windows, play } = setup();
  play(0, 5);
  for (let i = 0; i < 20; i++) tl.push(block(), 5, true); // 5 s of ad sound, clock stuck
  play(5, 5);
  tl.flush();
  const total = windows.reduce((n, w) => n + w.audio.length, 0);
  assert.equal(total, (5 + 5) * SR - BLOCK); // none of the ad, all of the lecture after the first block
  assert.equal(round(windows[windows.length - 1].start), 5);
});

test('a seek starts a new window at the new place', () => {
  const { tl, windows, play } = setup();
  play(0, 5);
  play(100, 5);
  tl.flush();
  assert.equal(windows.length, 2);
  assert.equal(round(windows[1].start), 100.25);
});

test('slow drift past the tolerance starts a new window instead of stretching time', () => {
  const { tl, windows } = setup();
  // The clock runs 20% faster than the sound: after about 5 s the gap passes 1 s.
  let t = 0;
  for (let i = 0; i < 40; i++) { t += 0.3; tl.push(block(), t, true); }
  tl.flush();
  assert.ok(windows.length >= 2);
  const last = windows[windows.length - 1];
  assert.ok(Math.abs(last.start + last.audio.length / SR - t) <= 1.01);
});

test('very short leftovers are not sent', () => {
  const { tl, windows } = setup();
  tl.push(block(), 0.25, true);
  tl.push(block(), 0.5, true);
  tl.flush();
  assert.equal(windows.length, 0); // 0.25 s kept is under the 0.3 s minimum
});
