// Project state: cues, flags, clarifications and where the video came from.
// Saved to localStorage in this browser only. Can be exported and imported as JSON.
import { detect } from './detect.js';

export const PROJECT_VERSION = 1;
const PROJECT_KEY = 'pointless.project.v1';
const SETTINGS_KEY = 'pointless.settings.v1';

export const DEFAULT_SETTINGS = {
  delivery: 'speech', // 'speech' | 'screenreader' | 'text'
  autoResume: true,
  rate: 1,
  voice: '',
  captionSize: 'large',
  theme: 'light',
  chosen: false, // has the learner picked a delivery mode yet?
};

/**
 * @param {{title:string, source:object, subtitleName:string, cues:any[]}} init
 */
export function newProject({ title, source, subtitleName, cues }) {
  return {
    version: PROJECT_VERSION,
    title: title || 'Untitled lecture',
    source,
    subtitleName: subtitleName || '',
    cues,
    flags: detect(cues),
    clar: {},
    updated: new Date().toISOString(),
  };
}

/** Add a helper flag on a whole line (for pointing the rules missed). Inserted at line end. */
export function addManualFlag(project, cueId) {
  const cue = project.cues.find((c) => c.id === cueId);
  if (!cue) throw new Error('No such line');
  let n = 1;
  while (project.flags.some((f) => f.id === `${cueId}:m${n}`)) n++;
  const flag = {
    id: `${cueId}:m${n}`, cueId, charStart: cue.text.length, charEnd: cue.text.length,
    phrase: '', rules: ['manual'],
  };
  project.flags.push(flag);
  project.flags.sort((a, b) => {
    const ia = project.cues.findIndex((c) => c.id === a.cueId);
    const ib = project.cues.findIndex((c) => c.id === b.cueId);
    return ia - ib || a.charStart - b.charStart;
  });
  return flag;
}

export function removeFlag(project, flagId) {
  project.flags = project.flags.filter((f) => f.id !== flagId);
  delete project.clar[flagId];
}

export function flagStatus(project, flagId) {
  const c = project.clar[flagId];
  if (!c) return 'pending';
  if (c.status === 'clarified' && !c.text.trim()) return 'pending';
  return c.status;
}

export function counts(project) {
  const out = { total: project.flags.length, clarified: 0, dismissed: 0, pending: 0 };
  for (const f of project.flags) out[flagStatus(project, f.id)]++;
  return out;
}

/** Check an imported object looks like a project. Throws a readable error if not. */
export function validateProject(obj) {
  if (!obj || typeof obj !== 'object') throw new Error('This file is not a Pointless project.');
  if (obj.version !== PROJECT_VERSION) throw new Error(`Unsupported project version: ${obj.version}.`);
  if (!Array.isArray(obj.cues) || !obj.cues.length) throw new Error('The project has no subtitle lines.');
  for (const c of obj.cues) {
    if (typeof c.id !== 'string' || typeof c.start !== 'number' || typeof c.end !== 'number' || typeof c.text !== 'string') {
      throw new Error('The project has a broken subtitle line.');
    }
  }
  if (!Array.isArray(obj.flags)) throw new Error('The project has no list of unclear moments.');
  const ids = new Set(obj.cues.map((c) => c.id));
  for (const f of obj.flags) {
    if (!ids.has(f.cueId) || typeof f.charStart !== 'number') throw new Error('The project has an unclear moment on a missing line.');
  }
  if (!obj.clar || typeof obj.clar !== 'object') obj.clar = {};
  if (!obj.source || typeof obj.source !== 'object') obj.source = { type: 'none' };
  return obj;
}

function storage() {
  try { return globalThis.localStorage; } catch { return null; }
}

export function saveProject(project) {
  const s = storage();
  if (!s) return false;
  project.updated = new Date().toISOString();
  try { s.setItem(PROJECT_KEY, JSON.stringify(project)); return true; } catch { return false; }
}

export function loadSavedProject() {
  const s = storage();
  try {
    const raw = s?.getItem(PROJECT_KEY);
    return raw ? validateProject(JSON.parse(raw)) : null;
  } catch { return null; }
}

export function clearSavedProject() {
  try { storage()?.removeItem(PROJECT_KEY); } catch { /* ignore */ }
}

export function loadSettings() {
  try {
    const raw = storage()?.getItem(SETTINGS_KEY);
    return { ...DEFAULT_SETTINGS, ...(raw ? JSON.parse(raw) : {}) };
  } catch { return { ...DEFAULT_SETTINGS }; }
}

export function saveSettings(settings) {
  try { storage()?.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* ignore */ }
}
