// Decide when repaired playback should pause. Subtitle timing is per line, not per word,
// so the pause happens just before the end of the flagged line. Pure functions only.

/** Pause this many seconds before the line's end, so the next line has not started yet. */
export const PAUSE_LEAD = 0.05;
/** A jump in time bigger than this between two polls counts as a seek, not playback. */
export const SEEK_JUMP = 1.5;

/**
 * Build the list of pause points: one per cue that has at least one written clarification.
 * @param {{id:string,start:number,end:number,text:string}[]} cues
 * @param {{id:string,cueId:string,charStart:number}[]} flags
 * @param {Record<string,{status:string,text:string}>} clar
 * @returns {{cueId:string,time:number,texts:string[],flagIds:string[]}[]}
 */
export function pausePoints(cues, flags, clar) {
  const points = [];
  for (const cue of cues) {
    const done = flags
      .filter((f) => f.cueId === cue.id && clar[f.id]?.status === 'clarified' && clar[f.id].text.trim())
      .sort((a, b) => a.charStart - b.charStart);
    if (!done.length) continue;
    points.push({
      cueId: cue.id,
      time: Math.max(cue.start, cue.end - PAUSE_LEAD),
      texts: done.map((f) => clar[f.id].text.trim()),
      flagIds: done.map((f) => f.id),
    });
  }
  return points.sort((a, b) => a.time - b.time);
}

/**
 * Advance the scheduler from prevT to t.
 * - Normal playback crossing a pause point returns that point (once).
 * - Seeking backward re-arms any points after the new position.
 * - Seeking forward past a point skips it without pausing.
 * @param {ReturnType<typeof pausePoints>} points
 * @param {Set<string>} fired cue ids that already paused in this pass
 * @param {number} prevT
 * @param {number} t
 * @returns {{pause: ReturnType<typeof pausePoints>[number] | null, fired: Set<string>}}
 */
export function tick(points, fired, prevT, t) {
  const next = new Set(fired);
  if (t < prevT) {
    for (const p of points) if (p.time >= t) next.delete(p.cueId);
    return { pause: null, fired: next };
  }
  if (t - prevT > SEEK_JUMP) return { pause: null, fired: next };
  const p = points.find((pt) => pt.time > prevT && pt.time <= t && !next.has(pt.cueId));
  if (!p) return { pause: null, fired: next };
  next.add(p.cueId);
  return { pause: p, fired: next };
}

/** When the video ends before a pause point (cue ends after the media does), return it. */
export function pendingAtEnd(points, fired, prevT) {
  return points.find((p) => p.time > prevT && !fired.has(p.cueId)) || null;
}
