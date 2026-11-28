// Learn view: the learner plays the lecture. In repaired mode, playback pauses at the end
// of each clarified line, delivers the clarification (speech, screen reader or text),
// then resumes. Original mode plays straight through, for a before/after comparison.
import { pausePoints, tick, pendingAtEnd } from '../schedule.js';
import { speak, stopSpeaking, speechSupported, listVoices, onVoicesChanged } from '../speech.js';
import { formatTime } from '../subtitles.js';

let app;
let $;
let points = [];
let fired = new Set();
let prevT = 0;
let active = null; // the pause point being delivered
let last = null;   // the last delivered pause point, for Repeat
const heard = new Set();
let lastTimeText = '';

const clock = (t) => formatTime(t || 0).slice(3, 8).replace(/^0/, '');
const mode = () => document.querySelector('input[name="mode"]:checked').value;

function rebuild() {
  const p = app.project;
  points = p ? pausePoints(p.cues, p.flags, p.clar) : [];
  renderHeard();
}

function renderHeard() {
  $('heard').textContent = mode() === 'repaired'
    ? `Explanations heard: ${heard.size} of ${points.length}.`
    : 'Original playback: no explanations.';
}

/** "this" means the plus 5. "over there" means to the right side. */
function clarificationText(point) {
  return point.flagIds.map((id, i) => {
    const f = app.project.flags.find((x) => x.id === id);
    const text = point.texts[i];
    return f?.phrase ? `“${f.phrase}” means ${text}` : text;
  }).map((s) => (/[.!?]$/.test(s) ? s : `${s}.`)).join(' ');
}

function setPlayLabel() {
  const playing = app.player && !app.player.paused;
  $('play').textContent = active ? 'Resume' : playing ? 'Pause' : 'Play';
}

function deliver(point, { repeat = false } = {}) {
  active = point;
  last = point;
  heard.add(point.cueId);
  renderHeard();
  app.player.pause();
  const text = clarificationText(point);
  const panel = $('clar-panel');
  const panelText = $('clar-panel-text');
  panelText.textContent = text;
  panel.hidden = false;
  panel.scrollIntoView({ block: 'nearest' });
  setPlayLabel();
  let delivery = app.settings.delivery;
  if (delivery === 'speech' && !speechSupported()) delivery = 'text';

  if (delivery === 'speech') {
    $('clar-panel-state').textContent = 'Speaking. Press Resume to skip.';
    speak(text, { rate: app.settings.rate, voice: app.settings.voice }).then((finished) => {
      if (active !== point) return;
      if (finished && app.settings.autoResume) resume();
      else $('clar-panel-state').textContent = 'Press Resume, or K, to carry on.';
    });
  } else if (delivery === 'screenreader') {
    // Move focus to the text so the screen reader reads it, then wait. No browser speech.
    $('clar-panel-state').textContent = 'Paused. Press Resume, or K, to carry on.';
    if (repeat && document.activeElement === panelText) {
      app.announce(text, { assertive: true });
    } else {
      panelText.focus();
    }
  } else {
    $('clar-panel-state').textContent = 'Paused. Press Resume, or K, to carry on.';
    if (!repeat) app.announce('Paused for an explanation.');
  }
}

function resume() {
  if (!active) return;
  stopSpeaking();
  active = null;
  const hadFocus = $('clar-panel').contains(document.activeElement);
  $('clar-panel').hidden = true;
  if (hadFocus) $('play').focus();
  app.player.play();
  setPlayLabel();
}

function repeatLast() {
  if (!last) { app.announce('No explanation yet.'); return; }
  if (!app.player.paused) app.player.pause();
  deliver(last, { repeat: true });
}

function onTime(t) {
  if (app.route !== 'learn') return;
  const txt = `${clock(t)} of ${clock(app.player?.duration)}`;
  if (txt !== lastTimeText) { $('time').textContent = txt; lastTimeText = txt; }
  if (active || mode() !== 'repaired') { prevT = t; return; }
  const r = tick(points, fired, prevT, t);
  fired = r.fired;
  prevT = t;
  if (r.pause) deliver(r.pause);
}

function onEnded() {
  if (app.route !== 'learn') return;
  if (mode() === 'repaired' && !active) {
    const p = pendingAtEnd(points, fired, prevT);
    if (p) { fired.add(p.cueId); deliver(p); return; }
  }
  setPlayLabel();
  app.announce(app.project?.source.type === 'sample'
    ? 'End of the lecture. You can try the practice problems next.'
    : 'End of the lecture.');
}

function seekBy(dt) {
  if (!app.player) return;
  if (active) { stopSpeaking(); active = null; $('clar-panel').hidden = true; }
  const t = Math.max(0, Math.min(app.player.currentTime + dt, app.player.duration || Infinity));
  app.player.seek(t);
  app.renderCaption(t);
  app.announce(`${clock(t)}`);
  setPlayLabel();
}

function playPause() {
  if (!app.player) return;
  if (active) { resume(); return; }
  if (app.player.paused) app.player.play(); else app.player.pause();
}

function restart() {
  if (!app.player) return;
  if (active) { stopSpeaking(); active = null; $('clar-panel').hidden = true; }
  fired = new Set();
  heard.clear();
  prevT = 0;
  app.player.seek(0);
  app.renderCaption(0);
  renderHeard();
  app.player.play();
}

function fillVoices() {
  const sel = $('voice');
  const voices = listVoices();
  sel.replaceChildren(new Option('Default voice', ''));
  for (const v of voices) sel.append(new Option(`${v.name} (${v.lang})`, v.voiceURI));
  sel.value = app.settings.voice;
}

function syncSettingsUI() {
  const s = app.settings;
  for (const r of document.querySelectorAll('input[name="delivery"]')) r.checked = r.value === s.delivery;
  $('auto-resume').checked = s.autoResume;
  $('rate').value = String(s.rate);
  $('caption-size').value = s.captionSize;
  $('theme').value = s.theme;
  if (!speechSupported()) {
    $('dl-speech').disabled = true;
    $('dl-speech').nextElementSibling.append(' (not available in this browser)');
  }
}

export function init(a) {
  app = a; $ = a.$;
  $('play').addEventListener('click', playPause);
  $('back5').addEventListener('click', () => seekBy(-5));
  $('fwd5').addEventListener('click', () => seekBy(5));
  $('restart').addEventListener('click', restart);
  $('repeat').addEventListener('click', repeatLast);
  $('repeat-panel').addEventListener('click', repeatLast);
  $('resume').addEventListener('click', resume);

  for (const r of document.querySelectorAll('input[name="mode"]')) {
    r.addEventListener('change', () => {
      app.captionMode = mode();
      app.renderCaption();
      if (mode() === 'original' && active) resume();
      // Re-arm everything after the current time so switching back works mid-lecture.
      const t = app.player?.currentTime || 0;
      fired = new Set([...fired].filter((id) => points.find((p) => p.cueId === id)?.time < t));
      prevT = t;
      renderHeard();
      app.announce(mode() === 'repaired' ? 'Playing with explanations. The lecture will pause to explain.' : 'Original playback, as recorded.');
    });
  }

  for (const r of document.querySelectorAll('input[name="delivery"]')) {
    r.addEventListener('change', () => { app.settings.delivery = r.value; app.settings.chosen = true; app.saveSettings(); });
  }
  $('auto-resume').addEventListener('change', (e) => { app.settings.autoResume = e.target.checked; app.saveSettings(); });
  $('rate').addEventListener('change', (e) => { app.settings.rate = Number(e.target.value); app.saveSettings(); });
  $('voice').addEventListener('change', (e) => { app.settings.voice = e.target.value; app.saveSettings(); });
  $('caption-size').addEventListener('change', (e) => { app.settings.captionSize = e.target.value; app.saveSettings(); });
  $('theme').addEventListener('change', (e) => { app.settings.theme = e.target.value; app.saveSettings(); });
  syncSettingsUI();
  fillVoices();
  onVoicesChanged(fillVoices);

  app.on('player:time', onTime);
  app.on('player:ended', onEnded);
  app.on('player:play', setPlayLabel);
  app.on('player:pause', setPlayLabel);
  app.on('change', (reason) => {
    rebuild();
    if (reason === 'project') { fired = new Set(); heard.clear(); prevT = 0; active = null; last = null; $('clar-panel').hidden = true; }
  });

  document.addEventListener('keydown', (e) => {
    if (app.route !== 'learn' || !app.project) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const el = e.target;
    if (el.closest?.('textarea, select, [contenteditable="true"]')) return;
    if (el.tagName === 'INPUT' && !['radio', 'checkbox', 'button'].includes(el.type)) return;
    const k = e.key.toLowerCase();
    if (k === 'k') { e.preventDefault(); playPause(); }
    else if (k === 'j') { e.preventDefault(); seekBy(-5); }
    else if (k === 'l') { e.preventDefault(); seekBy(5); }
    else if (k === 'r') { e.preventDefault(); repeatLast(); }
  });
}

export function enter() {
  app.captionMode = mode();
  rebuild();
  prevT = app.player?.currentTime || 0;
  lastTimeText = '';
  onTime(prevT);
  app.renderCaption();
  setPlayLabel();
}

export function leave() {
  stopSpeaking();
  if (active) { active = null; $('clar-panel').hidden = true; }
  app.player?.pause();
}
