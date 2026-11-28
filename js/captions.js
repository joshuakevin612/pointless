// Automatic captions: the pure parts. No DOM, so they run in Node tests, the page and the worker.
//  - planWindows: cut long audio into pieces of at most 30 s (Whisper's window), at quiet moments.
//  - isSilent: skip pieces with no sound, where Whisper tends to invent text.
//  - chunksToCues: turn Whisper's timed segments into the app's cue objects (see subtitles.js).
//  - friendlyError: a plain message for whatever went wrong.

export const SAMPLE_RATE = 16000;
export const MAX_CUE_CHARS = 84; // two lines of about 42 characters

/** Root-mean-square loudness of samples[from, to). */
export function rms(samples, from = 0, to = samples.length) {
  let sum = 0;
  const n = Math.max(0, to - from);
  if (!n) return 0;
  for (let i = from; i < to; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / n);
}

/** True when a stretch of audio is too quiet to hold speech. */
export function isSilent(samples, from = 0, to = samples.length, threshold = 0.003) {
  return rms(samples, from, to) < threshold;
}

/**
 * Split audio into windows no longer than `maxSec`. Each cut is placed at the quietest
 * short frame in the last `searchSec` seconds of the window, so words are not cut in half.
 * @returns {{start:number, end:number}[]} sample indices, end exclusive, covering everything.
 */
export function planWindows(samples, { sampleRate = SAMPLE_RATE, maxSec = 30, searchSec = 6, frameSec = 0.1 } = {}) {
  const total = samples.length;
  const maxLen = Math.floor(maxSec * sampleRate);
  const frame = Math.max(1, Math.floor(frameSec * sampleRate));
  const search = Math.min(Math.floor(searchSec * sampleRate), maxLen - frame);
  const windows = [];
  let start = 0;
  while (start < total) {
    if (total - start <= maxLen) { windows.push({ start, end: total }); break; }
    let best = start + maxLen;
    let bestLevel = Infinity;
    for (let f = start + maxLen - frame; f >= start + maxLen - search; f -= frame) {
      const level = rms(samples, f, f + frame);
      if (level < bestLevel) { bestLevel = level; best = f + Math.floor(frame / 2); }
    }
    windows.push({ start, end: best });
    start = best;
  }
  return windows;
}

// Whisper's markers for non-speech, and its habit of captioning silence or music.
const TAG_RE = /\[[^\]]*\]|\([^)]*\)|\*[^*]*\*|[♪♫]+/g;

/** Tidy one segment of Whisper text. Returns '' for segments that hold no real words. */
export function cleanSegmentText(text) {
  const t = String(text ?? '')
    .replace(TAG_RE, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.!?;:])/g, '$1')
    .trim();
  return /[A-Za-z0-9]/.test(t) ? t : '';
}

/** Split text into pieces of at most `max` characters, preferring sentence ends, then clause marks, then spaces. */
export function splitText(text, max = MAX_CUE_CHARS) {
  if (text.length <= max) return [text];
  for (const re of [/(?<=[.!?])\s+/, /(?<=[,;:])\s+/, /\s+/]) {
    const parts = text.split(re);
    if (parts.length < 2) continue;
    const out = [];
    let cur = '';
    for (const p of parts) {
      if (!cur) cur = p;
      else if (cur.length + 1 + p.length <= max) cur += ` ${p}`;
      else { out.push(cur); cur = p; }
    }
    if (cur) out.push(cur);
    // Pieces that are still too long (one long sentence) are split again at a finer level.
    if (out.length > 1 || re.source === '\\s+') return out.flatMap((p) => (p.length > max ? splitText(p, max) : [p]));
  }
  // A single word longer than max: hard split.
  const out = [];
  for (let i = 0; i < text.length; i += max) out.push(text.slice(i, i + max));
  return out;
}

const round3 = (n) => Math.round(n * 1000) / 1000;

/**
 * Whisper chunks → cues in the same shape the subtitle parser produces: {id:'c1', start, end, text}.
 * @param {{timestamp:[number|null, number|null], text:string}[]} chunks times in seconds
 * @param {{duration?:number, maxChars?:number}} [opts] duration of the media, to cap the last end time
 */
export function chunksToCues(chunks, { duration = Infinity, maxChars = MAX_CUE_CHARS } = {}) {
  // 1. Clean text, drop empty segments, keep the original order for ties.
  let segs = (chunks || [])
    .map((c, i) => ({
      start: Number.isFinite(c?.timestamp?.[0]) ? c.timestamp[0] : null,
      end: Number.isFinite(c?.timestamp?.[1]) ? c.timestamp[1] : null,
      text: cleanSegmentText(c?.text),
      i,
    }))
    .filter((s) => s.text);

  // 2. Fill missing start times from the previous segment, then sort.
  let prevEnd = 0;
  for (const s of segs) {
    if (s.start === null) s.start = prevEnd;
    prevEnd = s.end ?? s.start;
  }
  segs.sort((a, b) => a.start - b.start || a.i - b.i);

  // 3. Fix missing or backwards end times, and overlaps.
  for (let k = 0; k < segs.length; k++) {
    const s = segs[k];
    const next = segs[k + 1];
    s.start = Math.max(0, Math.min(s.start, duration));
    const guess = s.start + Math.max(1, s.text.length / 15); // about 15 characters a second
    if (s.end === null || s.end <= s.start) s.end = next && next.start > s.start ? Math.min(guess, next.start) : guess;
    if (next && next.start < s.end && next.start > s.start) s.end = next.start;
    s.end = Math.min(s.end, duration);
    if (s.end <= s.start) s.end = s.start + 0.5;
  }
  // Drop exact repeats back to back (Whisper sometimes loops on one line).
  segs = segs.filter((s, k) => !(k > 0 && segs[k - 1].text === s.text && s.start - segs[k - 1].end < 1));

  // 4. Split long segments, sharing time out in proportion to characters.
  const cues = [];
  for (const s of segs) {
    const pieces = splitText(s.text, maxChars);
    const totalChars = pieces.reduce((n, p) => n + p.length, 0);
    let t = s.start;
    pieces.forEach((p, j) => {
      const end = j === pieces.length - 1 ? s.end : t + ((s.end - s.start) * p.length) / totalChars;
      cues.push({ id: '', start: round3(t), end: round3(end), text: p });
      t = end;
    });
  }
  // Never start before the previous cue ends.
  for (let k = 1; k < cues.length; k++) {
    if (cues[k].start < cues[k - 1].end) cues[k].start = cues[k - 1].end;
    if (cues[k].end <= cues[k].start) cues[k].end = round3(cues[k].start + 0.5);
  }
  cues.forEach((c, k) => { c.id = `c${k + 1}`; });
  return cues;
}

/**
 * A plain message for a failure while making captions.
 * @param {{name?:string, message?:string}} err
 * @param {'decode'|'library'|'model'|'transcribe'} stage
 */
export function friendlyError(err, stage) {
  const name = err?.name || '';
  const msg = String(err?.message || err || '');
  if (/memory|allocation|RangeError|array buffer/i.test(`${name} ${msg}`)) {
    return 'There is not enough memory to make captions for this file. Close other tabs, or try a shorter file.';
  }
  if (stage === 'decode') {
    return 'This browser could not read the sound in this file. Try an MP4 or WebM video, or an MP3 or WAV audio file.';
  }
  if (stage === 'library' || /fetch|network|load failed|Failed to import|dynamically imported|Could not locate file|status 40|status 50/i.test(msg)) {
    return 'The speech model could not be downloaded. The first time, this needs an internet connection. After that it works offline.';
  }
  return `Captions could not be made. ${msg || 'Something went wrong.'}`.trim();
}

/**
 * Live captions for a video that plays somewhere we can't read (a YouTube embed): the page
 * records the tab's sound in small blocks and tags each block with the player's clock.
 * This turns that stream into windows of at most `maxSec` seconds, each with the video
 * time it starts at, ready for Whisper.
 *
 * A block is kept only while the video is really moving forward at normal speed, so
 * paused video, buffering, ads (the clock stands still) and seeks (the clock jumps) are
 * left out. Each unbroken stretch of playing is a "run"; a run is cut into windows at
 * quiet moments, like planWindows, as soon as it is long enough.
 *
 * @param {{onWindow:(w:{start:number, audio:Float32Array})=>void, sampleRate?:number,
 *          maxSec?:number, tolerance?:number, latency?:number}} opts
 *   start is in video seconds. latency: how far the recorded sound lags the clock.
 */
export function createLiveTimeline({ onWindow, sampleRate = SAMPLE_RATE, maxSec = 30, tolerance = 1, latency = 0.1 }) {
  const maxLen = Math.floor(maxSec * sampleRate);
  let run = null; // { videoStart, buf: Float32Array, len }
  let prevTime = null;
  let recorded = 0; // seconds kept

  function emit(audio, start) {
    if (audio.length >= sampleRate * 0.3) onWindow({ start, audio });
  }

  function append(block) {
    if (run.len + block.length > run.buf.length) {
      const bigger = new Float32Array(Math.max(run.buf.length * 2, run.len + block.length));
      bigger.set(run.buf.subarray(0, run.len));
      run.buf = bigger;
    }
    run.buf.set(block, run.len);
    run.len += block.length;
    // Cut off a window once there is more than one window's worth.
    while (run.len > maxLen) {
      const [first] = planWindows(run.buf.subarray(0, run.len), { sampleRate, maxSec });
      emit(run.buf.slice(first.start, first.end), run.videoStart);
      run.buf.copyWithin(0, first.end, run.len);
      run.len -= first.end;
      run.videoStart += first.end / sampleRate;
    }
  }

  function close() {
    if (run) emit(run.buf.slice(0, run.len), run.videoStart);
    run = null;
  }

  return {
    /** @param {Float32Array} block @param {number} videoTime player clock when the block arrived */
    push(block, videoTime, playing) {
      const dur = block.length / sampleRate;
      if (!playing || !Number.isFinite(videoTime)) { close(); prevTime = null; return false; }
      const step = prevTime === null ? null : videoTime - prevTime;
      prevTime = videoTime;
      // First block after a break, clock standing still (ad, buffering), or a jump (seek).
      if (step === null || step < dur * 0.4 || step > dur + tolerance) { close(); return false; }
      if (run) {
        const expected = run.videoStart + (run.len + block.length) / sampleRate + latency;
        if (Math.abs(videoTime - expected) > tolerance) close();
      }
      if (!run) run = { videoStart: Math.max(0, videoTime - dur - latency), buf: new Float32Array(maxLen + block.length * 4), len: 0 };
      append(block);
      recorded += dur;
      return true;
    },
    /** Send what is left of the current run. */
    flush: close,
    get recorded() { return recorded; },
  };
}
