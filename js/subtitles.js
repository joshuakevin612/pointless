// Parse SRT and WebVTT subtitle files into plain cue objects, and write WebVTT.
// Pure functions: no DOM, so they run in Node tests and in the browser.

/** @typedef {{id: string, start: number, end: number, text: string}} Cue */

const TIME_RE = /(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/;
const ARROW_RE = /^\s*((?:\d+:)?\d{1,2}:\d{2}[.,]\d{1,3})\s*-->\s*((?:\d+:)?\d{1,2}:\d{2}[.,]\d{1,3})/;

/** "01:02:03,450" or "02:03.450" → seconds */
export function parseTime(str) {
  const m = TIME_RE.exec(str);
  if (!m) throw new Error(`Not a timestamp: "${str}"`);
  const h = m[1] ? Number(m[1]) : 0;
  const ms = Number(m[4].padEnd(3, '0'));
  return h * 3600 + Number(m[2]) * 60 + Number(m[3]) + ms / 1000;
}

/** seconds → "00:01:02.450" (VTT) or "00:01:02,450" (SRT) */
export function formatTime(seconds, sep = '.') {
  const totalMs = Math.max(0, Math.round(seconds * 1000));
  const h = Math.floor(totalMs / 3600000);
  const m = Math.floor((totalMs % 3600000) / 60000);
  const s = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${p(h)}:${p(m)}:${p(s)}${sep}${p(ms, 3)}`;
}

/** Remove inline markup such as <i>, <c.red>, <v Speaker>, {\an8} and decode a few entities. */
export function cleanText(text) {
  return text
    .replace(/<[^>]*>/g, '')
    .replace(/\{\\[^}]*\}/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join(' ');
}

function normalise(raw) {
  return String(raw).replace(/^﻿/, '').replace(/\r\n?/g, '\n');
}

/** Shared block parser: every block that contains a "-->" line is a cue. */
function parseBlocks(text, { skipVttMeta }) {
  const blocks = normalise(text).split(/\n[ \t]*\n+/);
  /** @type {Cue[]} */
  const cues = [];
  for (const block of blocks) {
    const lines = block.split('\n').filter((l) => l.trim() !== '');
    if (!lines.length) continue;
    if (skipVttMeta && /^(WEBVTT|NOTE|STYLE|REGION)\b/.test(lines[0].trim())) continue;
    const arrowIdx = lines.findIndex((l) => l.includes('-->'));
    if (arrowIdx === -1) continue;
    const m = ARROW_RE.exec(lines[arrowIdx]);
    if (!m) continue;
    const start = parseTime(m[1]);
    const end = parseTime(m[2]);
    const body = cleanText(lines.slice(arrowIdx + 1).join('\n'));
    if (!body) continue;
    if (end <= start) continue;
    cues.push({ id: '', start, end, text: body });
  }
  cues.sort((a, b) => a.start - b.start || a.end - b.end);
  cues.forEach((c, i) => { c.id = `c${i + 1}`; });
  return cues;
}

export function parseSRT(text) {
  return parseBlocks(text, { skipVttMeta: false });
}

export function parseVTT(text) {
  const t = normalise(text);
  if (!/^WEBVTT/.test(t.trimStart())) throw new Error('This file does not start with "WEBVTT", so it is not a valid WebVTT file.');
  return parseBlocks(t, { skipVttMeta: true });
}

/** Pick the parser from the file name, falling back to content sniffing. */
export function parseSubtitles(text, fileName = '') {
  const isVtt = /\.vtt$/i.test(fileName) || /^﻿?WEBVTT/.test(String(text).trimStart());
  const cues = isVtt ? parseVTT(text) : parseSRT(text);
  if (!cues.length) throw new Error('No subtitle lines were found in this file. Check that it is an SRT or VTT file.');
  return cues;
}

/** @param {{start:number,end:number,text:string}[]} cues */
export function toVTT(cues) {
  const out = ['WEBVTT', ''];
  cues.forEach((c, i) => {
    out.push(String(i + 1));
    out.push(`${formatTime(c.start)} --> ${formatTime(c.end)}`);
    out.push(c.text.replace(/-->/g, '->').replace(/\n{2,}/g, '\n'));
    out.push('');
  });
  return out.join('\n');
}

// ---------- transcripts copied from YouTube ----------

const STAMP_RE = /^(?:(\d+):)?(\d{1,2}):(\d{2})$/;
// "0:04 so today we..." (timestamp and words on one line)
const STAMP_INLINE_RE = /^((?:\d+:)?\d{1,2}:\d{2})\s+(\S.*)$/;
// Screen-reader labels YouTube copies along with each timestamp: "4 seconds", "1 minute, 2 seconds".
const SPOKEN_TIME_RE = /^\d+\s+(?:hours?|minutes?|seconds?)(?:,?\s+\d+\s+(?:hours?|minutes?|seconds?))*$/i;
// Sound notes such as [Music] or [Applause] on their own.
const SOUND_ONLY_RE = /^[[(][^\])]*[\])]$/;

const MAX_GAP = 8; // a line never runs longer than this into a silence before the next one

function stampSeconds(m) {
  return (m[1] ? Number(m[1]) * 3600 : 0) + Number(m[2]) * 60 + Number(m[3]);
}

/** About how long the words take to say: 2.5 words a second, between 2 and MAX_GAP seconds. */
function speakingTime(text) {
  const words = text.split(/\s+/).filter(Boolean).length;
  return Math.min(MAX_GAP, Math.max(2, words / 2.5 + 0.5));
}

/**
 * Parse a transcript copied from YouTube's "Show transcript" panel: each timestamp
 * ("0:04", "1:02:03") starts a line, and the words follow on the same or next lines.
 * Only start times are given, so a line ends where the next one starts (or after
 * about the time its words take to say, if a long silence follows).
 * @returns {Cue[]}
 */
export function parseTranscript(raw) {
  const lines = normalise(raw).split('\n').map((l) => l.trim()).filter(Boolean);
  /** @type {{start:number, parts:string[]}[]} */
  const segs = [];
  for (const line of lines) {
    let m = STAMP_RE.exec(line);
    if (m) { segs.push({ start: stampSeconds(m), parts: [] }); continue; }
    m = STAMP_INLINE_RE.exec(line);
    if (m) { segs.push({ start: stampSeconds(STAMP_RE.exec(m[1])), parts: [m[2]] }); continue; }
    if (!segs.length) continue; // headings before the first timestamp
    if (SPOKEN_TIME_RE.test(line)) continue;
    segs[segs.length - 1].parts.push(line);
  }
  const texts = segs.map((s) => ({
    start: s.start,
    text: cleanText(s.parts.filter((p) => !SOUND_ONLY_RE.test(p)).join('\n')),
  })).filter((s) => s.text);
  texts.sort((a, b) => a.start - b.start);
  /** @type {Cue[]} */
  const cues = [];
  texts.forEach((s) => {
    const prev = cues[cues.length - 1];
    if (prev && prev.start === s.start) { prev.text += ` ${s.text}`; return; }
    cues.push({ id: '', start: s.start, end: 0, text: s.text });
  });
  cues.forEach((c, i) => {
    const next = cues[i + 1];
    const natural = c.start + speakingTime(c.text);
    c.end = next ? (next.start - c.start <= MAX_GAP ? next.start : natural) : natural;
    c.id = `c${i + 1}`;
  });
  return cues;
}

/**
 * Text pasted into the transcript box: a YouTube transcript, or the text of an
 * SRT/VTT file pasted instead of chosen.
 */
export function parsePastedSubtitles(text) {
  const cues = /-->/.test(text) ? parseSubtitles(text) : parseTranscript(text);
  if (!cues.length) throw new Error('No timed lines were found in the pasted text. Copy the whole transcript from YouTube, including the times such as 0:04.');
  return cues;
}
