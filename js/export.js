// Build the repaired transcript and repaired WebVTT. Clarifications are inserted in
// square brackets straight after the phrase they explain. Pure functions only.
import { formatTime, toVTT } from './subtitles.js';

/**
 * Split a cue into segments: original text and added clarifications, in reading order.
 * Used to show added words in a different style on screen.
 * @returns {{text:string, added:boolean}[]}
 */
export function repairSegments(cue, flags, clar) {
  const done = flags
    .filter((f) => f.cueId === cue.id && clar[f.id]?.status === 'clarified' && clar[f.id].text.trim())
    .sort((a, b) => a.charEnd - b.charEnd);
  const out = [];
  let pos = 0;
  for (const f of done) {
    const end = Math.min(f.charEnd, cue.text.length);
    if (end > pos) out.push({ text: cue.text.slice(pos, end), added: false });
    out.push({ text: ` [${clar[f.id].text.trim()}]`, added: true });
    pos = Math.max(pos, end);
  }
  if (pos < cue.text.length) out.push({ text: cue.text.slice(pos), added: false });
  return out;
}

/**
 * Return the cue text with clarifications inserted.
 * @param {{id:string,text:string}} cue
 * @param {{id:string,cueId:string,charStart:number,charEnd:number}[]} flags
 * @param {Record<string,{status:string,text:string}>} clar
 */
export function repairText(cue, flags, clar) {
  const done = flags
    .filter((f) => f.cueId === cue.id && clar[f.id]?.status === 'clarified' && clar[f.id].text.trim())
    .sort((a, b) => b.charEnd - a.charEnd); // insert from the end so earlier offsets stay valid
  let text = cue.text;
  for (const f of done) {
    const end = Math.min(f.charEnd, text.length);
    text = `${text.slice(0, end)} [${clar[f.id].text.trim()}]${text.slice(end)}`;
  }
  return text;
}

export function repairedCues(cues, flags, clar) {
  return cues.map((c) => ({ ...c, text: repairText(c, flags, clar) }));
}

export function buildRepairedVTT(cues, flags, clar) {
  return toVTT(repairedCues(cues, flags, clar));
}

/** Plain-text transcript with timestamps, readable line by line with a screen reader. */
export function buildTranscript({ title, cues, flags, clar }) {
  const n = flags.filter((f) => clar[f.id]?.status === 'clarified' && clar[f.id].text.trim()).length;
  const lines = [
    `${title || 'Lecture'} - transcript with explanations`,
    `Made with Pointless. Words in [square brackets] were added by a helper to explain what the speaker was pointing at (${n} explanation${n === 1 ? '' : 's'}).`,
    '',
  ];
  for (const c of cues) {
    lines.push(`[${formatTime(c.start).slice(0, 8)}] ${repairText(c, flags, clar)}`);
  }
  return lines.join('\n') + '\n';
}
