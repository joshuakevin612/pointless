// App controller: holds the project, the player and the router, and wires the views.
import { announce } from './announce.js';
import { Html5Player, TimerPlayer, YouTubePlayer } from './player.js';
import { loadSettings, saveSettings, saveProject, loadSavedProject, counts } from './project.js';
import { repairSegments } from './export.js';
import { stopSpeaking } from './speech.js';
import * as loadView from './views/load.js';
import * as repairView from './views/repair.js';
import * as learnView from './views/learn.js';
import * as practiceView from './views/practice.js';
import * as exportView from './views/export.js';

export const $ = (id) => document.getElementById(id);

// intro: shown first on every page, under the title. `who` is the bold label; `text` is a
// list of plain strings and { link, href } parts. Fixed strings only, built with DOM.
const ROUTES = {
  load: {
    title: 'Add a lecture', stage: false, view: loadView,
    intro: { who: 'For whoever sets up the lecture, usually the helper', text: [
      'Lecturers often point and say things like “take this, move it over there”, which a blind or low-vision student can’t follow. Here a sighted helper (a teacher or classmate) adds a lecture and types what each “this” or “there” means. Then the student listens, and the lecture pauses to read each explanation out.',
    ] },
  },
  repair: {
    title: 'Explain the unclear moments', stage: true, view: repairView,
    intro: { who: 'For the helper, someone who can see the video', text: [
      'For each unclear moment, look at the paused video and type what the speaker was pointing at. When you’re done, the student can ',
      { link: 'listen to the lecture', href: '#learn' }, '.',
    ] },
  },
  learn: {
    title: 'Listen to the lecture', stage: true, view: learnView,
    intro: { who: 'For the student', text: [
      'Press Play, and the lecture pauses at each unclear moment to tell you what the speaker was pointing at.',
    ] },
  },
  practice: {
    title: 'Practice with the sample lecture', stage: false, view: practiceView,
    intro: { who: 'For the student, after listening to the sample lecture', text: [
      'These problems go with the sample only, not with your own lectures. The sample solved 3x + 5 = 20: move the 5 to the other side, then divide by 3. Solve these the same way and type the value of x.',
    ] },
  },
  export: {
    title: 'Save and share', stage: false, view: exportView,
    intro: { who: 'For the helper', text: [
      'Download the lecture’s text with your explanations, to keep a copy or to send to the student.',
    ] },
  },
};

export const SAMPLE_VIDEO = 'sample/lecture.mp4';

const app = {
  project: null,
  settings: loadSettings(),
  player: null,
  route: 'load',
  captionMode: 'original',
  sampleVideoAvailable: false,
  listeners: {},
  announce,
  $,

  on(event, cb) { (this.listeners[event] ||= []).push(cb); },
  emit(event, arg) { for (const cb of this.listeners[event] || []) cb(arg); },

  /** Replace the project and the media. */
  setProject(project, media = {}) {
    stopSpeaking();
    this.project = project;
    this.setMedia(project ? project.source : null, media);
    this.changed('project');
  },

  /** Call after any change to the project: saves and refreshes the views. */
  changed(reason = 'edit') {
    if (this.project) saveProject(this.project);
    this.updateStatus();
    this.emit('change', reason);
  },

  saveSettings() { saveSettings(this.settings); applySettings(); },

  setMedia(source, { file = null } = {}) {
    if (this.player) { this.player.destroy(); this.player = null; }
    const box = $('media');
    box.replaceChildren();
    if (!source || !this.project) return;
    const lastEnd = this.project.cues[this.project.cues.length - 1].end;
    const timer = (msg) => new TimerPlayer(box, lastEnd + 1, msg);
    let p;
    if (source.type === 'sample') {
      p = this.sampleVideoAvailable ? new Html5Player(box, SAMPLE_VIDEO, 'Sample lecture video') : timer('The sample video has not been recorded yet. The lecture plays with subtitles only.');
    } else if (source.type === 'file') {
      p = file ? new Html5Player(box, URL.createObjectURL(file), `Lecture video: ${file.name}`) : timer(`Choose "${source.name}" again on the Add a lecture page to see the video. Until then, subtitles only.`);
    } else if (source.type === 'youtube') {
      p = new YouTubePlayer(box, source.youtubeId);
    } else {
      p = timer('This lecture has no video. Subtitles only.');
    }
    this.player = p;
    for (const ev of ['play', 'pause', 'ended', 'time', 'ready']) p.on(ev, (arg) => this.emit(`player:${ev}`, arg));
    p.on('error', (e) => { announce(e.message, { assertive: true }); this.emit('player:error', e); });
    p.on('time', (t) => renderCaption(t));
    renderCaption(0);
  },

  updateStatus() {
    const el = $('project-status');
    if (!this.project) { el.textContent = 'No lecture loaded.'; return; }
    const n = counts(this.project);
    el.textContent = `Lecture: ${this.project.title}. ${n.clarified + n.dismissed} of ${n.total} unclear moments done. Saved in this browser.`;
  },

  go(route) { location.hash = `#${route}`; },
};

// ---------- captions ----------
let lastCaptionKey = '';
function renderCaption(t) {
  const el = $('caption');
  const p = app.project;
  if (!p) { el.textContent = ''; return; }
  const cue = p.cues.find((c) => t >= c.start && t < c.end);
  const key = `${cue?.id}|${app.captionMode}|${p.updated}`;
  if (key === lastCaptionKey) return;
  lastCaptionKey = key;
  el.replaceChildren();
  if (!cue) { el.textContent = ' '; return; }
  const segs = app.captionMode === 'repaired' ? repairSegments(cue, p.flags, p.clar) : [{ text: cue.text, added: false }];
  for (const s of segs) {
    if (s.added) {
      const span = document.createElement('span');
      span.className = 'added';
      span.textContent = s.text;
      el.append(span);
    } else el.append(s.text);
  }
}
app.renderCaption = (t = app.player?.currentTime || 0) => { lastCaptionKey = ''; renderCaption(t); };

// ---------- settings ----------
function applySettings() {
  const s = app.settings;
  document.documentElement.dataset.theme = s.theme || 'light';
  const box = $('caption-box');
  box.classList.remove('caption-large', 'caption-huge');
  if (s.captionSize !== 'normal') box.classList.add(`caption-${s.captionSize}`);
}

// ---------- router ----------
function routeFromHash() {
  const r = location.hash.replace('#', '');
  return ROUTES[r] ? r : 'load';
}

function renderIntro(intro) {
  const box = $('page-intro');
  box.replaceChildren();
  if (!intro) { box.hidden = true; return; }
  box.hidden = false;
  const who = document.createElement('p');
  who.className = 'page-intro-who';
  who.textContent = intro.who;
  const body = document.createElement('p');
  body.className = 'page-intro-text';
  for (const part of intro.text) {
    if (typeof part === 'string') { body.append(part); continue; }
    const a = document.createElement('a');
    a.href = part.href;
    a.textContent = part.link;
    body.append(a);
  }
  box.append(who, body);
}

function showRoute(initial = false) {
  const prev = app.route;
  const route = routeFromHash();
  if (prev !== route) ROUTES[prev]?.view.leave?.(app);
  app.route = route;
  const conf = ROUTES[route];
  for (const sec of document.querySelectorAll('.view')) sec.hidden = sec.dataset.view !== route;
  for (const a of document.querySelectorAll('[data-route]')) {
    if (a.dataset.route === route) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  const hasProject = !!app.project;
  for (const el of document.querySelectorAll('.needs-project')) el.hidden = hasProject;
  for (const el of document.querySelectorAll('.has-project')) el.hidden = !hasProject;
  $('stage').hidden = !(conf.stage && hasProject);
  $('main').classList.toggle('with-stage', conf.stage && hasProject);
  $('view-title').textContent = conf.title;
  $('view-title').hidden = !!conf.heading;
  renderIntro(conf.intro);
  document.title = `${conf.title} · Pointless`;
  conf.view.enter?.(app);
  if (!initial) $(conf.heading || 'view-title').focus();
}

app.refreshRoute = () => {
  const hasProject = !!app.project;
  for (const el of document.querySelectorAll('.needs-project')) el.hidden = hasProject;
  for (const el of document.querySelectorAll('.has-project')) el.hidden = !hasProject;
  const conf = ROUTES[app.route];
  $('stage').hidden = !(conf.stage && hasProject);
  $('main').classList.toggle('with-stage', conf.stage && hasProject);
};

// ---------- start ----------
async function start() {
  applySettings();
  try {
    const res = await fetch(SAMPLE_VIDEO, { method: 'HEAD' });
    app.sampleVideoAvailable = res.ok && !(res.headers.get('content-type') || '').includes('text/html');
  } catch { app.sampleVideoAvailable = false; }

  for (const r of Object.values(ROUTES)) r.view.init(app);
  app.on('change', () => app.refreshRoute());

  const saved = loadSavedProject();
  if (saved) {
    app.setProject(saved);
    if (saved.source.type === 'file') announce(`Restored "${saved.title}". Choose its video file again on the Add a lecture page to see the video.`);
  } else {
    app.updateStatus();
  }

  window.addEventListener('hashchange', () => showRoute(false));
  showRoute(true);
  loadView.openFromLink();
}

start();
