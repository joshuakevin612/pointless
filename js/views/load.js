// Load view: the sample, your own video + subtitles, saved project import, re-selecting a video.
import { parseSubtitles } from '../subtitles.js';
import { newProject, validateProject, counts, clearSavedProject, addManualFlag } from '../project.js';
import { parseYouTubeId } from '../player.js';

const VIDEO_EXT = /\.(mp4|m4v|webm|ogv|ogg|mov|mkv)$/i;
const SUB_EXT = /\.(srt|vtt)$/i;

let app;
let $;

async function fetchText(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load ${url} (${res.status}).`);
  return res.text();
}

async function openSample(filled) {
  try {
    const cues = parseSubtitles(await fetchText('sample/lecture.srt'), 'lecture.srt');
    const project = newProject({
      title: 'Sample: solving 3x + 5 = 20',
      source: { type: 'sample' },
      subtitleName: 'lecture.srt',
      cues,
    });
    const example = JSON.parse(await fetchText('sample/clarifications.json'));
    for (const m of example.manualFlags) addManualFlag(project, m.cueId);
    if (filled) project.clar = structuredClone(example.clar);
    app.setProject(project);
    const n = counts(project);
    app.announce(`Sample lecture loaded. ${project.cues.length} lines, ${n.total} unclear moments${filled ? `, ${n.clarified} already explained. Press Play to listen.` : '. Now explain each one.'}`);
    app.go(filled ? 'learn' : 'repair');
  } catch (e) {
    showError(e.message);
  }
}

function showError(msg) {
  const el = $('load-error');
  el.textContent = msg;
  el.hidden = !msg;
  if (msg) app.announce(`Error: ${msg}`, { assertive: true });
}

function videoSource() {
  return document.querySelector('input[name="vsrc"]:checked').value;
}

function syncVideoFields() {
  const v = videoSource();
  $('field-video').hidden = v !== 'file';
  $('field-yt').hidden = v !== 'youtube';
}

async function onSubmit(e) {
  e.preventDefault();
  showError('');
  const subsFile = $('subs-input').files[0];
  const v = videoSource();
  const videoFile = $('video-input').files[0];
  let source;
  if (v === 'file') {
    if (!videoFile) { showError('Choose a video file, or pick "No video — just use the subtitle file".'); $('video-input').focus(); return; }
    source = { type: 'file', name: videoFile.name, size: videoFile.size };
  } else if (v === 'youtube') {
    const id = parseYouTubeId($('yt-input').value);
    if (!id) { showError('That does not look like a YouTube link. Paste the address of a YouTube video page.'); $('yt-input').focus(); return; }
    source = { type: 'youtube', youtubeId: id };
  } else {
    source = { type: 'none' };
  }
  if (!subsFile) { showError('Choose a subtitle file (.srt or .vtt).'); $('subs-input').focus(); return; }
  let cues;
  try {
    cues = parseSubtitles(await subsFile.text(), subsFile.name);
  } catch (err) {
    showError(err.message); $('subs-input').focus(); return;
  }
  const title = $('title-input').value.trim() || (videoFile?.name || subsFile.name).replace(/\.[^.]+$/, '');
  const project = newProject({ title, source, subtitleName: subsFile.name, cues });
  app.setProject(project, { file: v === 'file' ? videoFile : null });
  app.announce(`Added "${title}". ${cues.length} lines, ${project.flags.length} unclear moments found. Now explain each one.`);
  app.go('repair');
}

async function onImport(e) {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const project = validateProject(JSON.parse(await file.text()));
    app.setProject(project);
    const n = counts(project);
    app.announce(`Opened project "${project.title}". ${n.clarified} explained, ${n.dismissed} skipped, ${n.pending} to do.`);
    render();
    if (project.source.type === 'file') $('reselect-input').focus();
    else app.go('learn');
  } catch (err) {
    app.announce(`Could not open that project: ${err.message}`, { assertive: true });
    $('current-summary').textContent = '';
    showError(`Could not open that project: ${err.message}`);
  } finally {
    e.target.value = '';
  }
}

function onReselect(e) {
  const file = e.target.files[0];
  if (!file || !app.project) return;
  const src = app.project.source;
  const mismatch = src.name && (file.name !== src.name || file.size !== src.size);
  app.project.source = { type: 'file', name: file.name, size: file.size };
  app.setMedia(app.project.source, { file });
  app.changed('media');
  app.announce(mismatch
    ? `Video attached. Note: this is not the same file as before ("${src.name}"), so the timings may not match.`
    : 'Video attached.');
  render();
}

function onDrop(e) {
  e.preventDefault();
  $('load-form').classList.remove('dragging');
  const added = [];
  for (const f of e.dataTransfer.files) {
    const dt = new DataTransfer();
    dt.items.add(f);
    if (f.type.startsWith('video/') || VIDEO_EXT.test(f.name)) {
      $('vsrc-file').checked = true; syncVideoFields();
      $('video-input').files = dt.files; added.push(`video "${f.name}"`);
    } else if (SUB_EXT.test(f.name)) {
      $('subs-input').files = dt.files; added.push(`subtitles "${f.name}"`);
    }
  }
  app.announce(added.length ? `Added ${added.join(' and ')}.` : 'Those files are not a video or a subtitle file (.srt or .vtt).');
}

function render() {
  const p = app.project;
  $('current-project').hidden = !p;
  if (p) {
    const n = counts(p);
    const src = { sample: app.sampleVideoAvailable ? 'sample video' : 'subtitles only (sample video not recorded yet)', file: `video file "${p.source.name}"`, youtube: 'YouTube video', none: 'no video' }[p.source.type] || 'no video';
    $('current-summary').textContent = `"${p.title}": ${p.cues.length} lines, ${src}. ${n.clarified} explained, ${n.dismissed} skipped, ${n.pending} to do.`;
    const needVideo = p.source.type === 'file' && app.player?.kind === 'timer';
    $('reselect-video').hidden = !needVideo;
    if (needVideo) $('reselect-msg').textContent = `The browser cannot keep video files between visits. Choose "${p.source.name}" again to see it.`;
  }
  $('sample-video-note').textContent = app.sampleVideoAvailable
    ? ''
    : 'The sample video has not been recorded yet, so the sample plays with subtitles only. Everything else works the same.';
}

export function init(a) {
  app = a; $ = a.$;
  $('open-sample-filled').addEventListener('click', () => openSample(true));
  $('open-sample-blank').addEventListener('click', () => openSample(false));
  for (const r of document.querySelectorAll('input[name="vsrc"]')) r.addEventListener('change', syncVideoFields);
  $('load-form').addEventListener('submit', onSubmit);
  $('import-input').addEventListener('change', onImport);
  $('reselect-input').addEventListener('change', onReselect);
  const form = $('load-form');
  form.addEventListener('dragover', (e) => { e.preventDefault(); form.classList.add('dragging'); });
  form.addEventListener('dragleave', () => form.classList.remove('dragging'));
  form.addEventListener('drop', onDrop);
  $('start-over').addEventListener('click', () => {
    if (!confirm('Close this lecture? Your explanations will be removed from this browser. Download the project file from Save and share first if you want to keep them.')) return;
    clearSavedProject();
    app.setProject(null);
    app.updateStatus();
    render();
    app.announce('Lecture closed.');
    $('view-title').focus();
  });
  app.on('change', () => { if (app.route === 'load') render(); });
  syncVideoFields();
}

export function enter() { render(); }

/** Links from the landing page: app.html?sample=filled (or blank) opens the sample straight away. */
export function openFromLink() {
  const which = new URLSearchParams(location.search).get('sample');
  if (which !== 'filled' && which !== 'blank') return false;
  history.replaceState(null, '', location.pathname + location.hash);
  openSample(which === 'filled');
  return true;
}
