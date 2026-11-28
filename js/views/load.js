// Load view: the sample, your own video + subtitles (or captions made from the video),
// saved project import, re-selecting a video.
import { parseSubtitles, parsePastedSubtitles, toVTT } from '../subtitles.js';
import { newProject, validateProject, counts, clearSavedProject, addManualFlag } from '../project.js';
import { parseYouTubeId } from '../player.js';
import { canMakeCaptions, makeCaptions } from '../autocaption.js';
import { download, safeName } from './export.js';

const VIDEO_EXT = /\.(mp4|m4v|webm|ogv|ogg|mov|mkv|mp3|m4a|wav|oga|opus|flac)$/i;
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
  $('field-transcript').hidden = v !== 'youtube';
  $('auto-captions').hidden = v !== 'file';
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
  const pasted = v === 'youtube' ? $('transcript-input').value.trim() : '';
  if (!subsFile && !pasted) {
    if (v === 'youtube') {
      showError('Paste the transcript from YouTube, or choose a subtitle file (.srt or .vtt).');
      $('transcript-input').focus(); return;
    }
    showError(v === 'file'
      ? 'Choose a subtitle file (.srt or .vtt), or press "Make captions from the video".'
      : 'Choose a subtitle file (.srt or .vtt).');
    $('subs-input').focus(); return;
  }
  let cues;
  try {
    cues = subsFile ? parseSubtitles(await subsFile.text(), subsFile.name) : parsePastedSubtitles(pasted);
  } catch (err) {
    showError(err.message); (subsFile ? $('subs-input') : $('transcript-input')).focus(); return;
  }
  const subtitleName = subsFile ? subsFile.name : 'Transcript pasted from YouTube';
  const title = $('title-input').value.trim() || (videoFile?.name || subsFile?.name || 'YouTube lecture').replace(/\.[^.]+$/, '');
  const project = newProject({ title, source, subtitleName, cues });
  app.setProject(project, { file: v === 'file' ? videoFile : null });
  app.announce(`Added "${title}". ${cues.length} lines, ${project.flags.length} unclear moments found. Now explain each one.`);
  app.go('repair');
}

// ---------- making captions from the video ----------
let job = null;
let lastSay = { stage: '', step: 0, at: 0 };

const MB = (bytes) => Math.max(1, Math.round(bytes / 1e6));
const minutes = (sec) => (sec < 90 ? `${Math.round(sec)} seconds` : `${Math.round(sec / 60)} minutes`);

const STAGE_TEXT = {
  decode: 'Reading the sound from the file…',
  library: 'Getting the caption maker ready…',
  model: 'Getting the speech model. The download is only needed the first time.',
  transcribe: 'Making captions…',
};

function setBusy(busy) {
  $('make-captions').disabled = busy;
  $('cancel-captions').hidden = !busy;
  $('caption-progress').hidden = !busy;
  $('load-form').querySelector('button[type="submit"]').disabled = busy;
  if (!busy) lastSay = { stage: '', step: 0, at: 0 };
}

function onCaptionProgress(p) {
  const bar = $('caption-bar');
  let pct = null;
  let detail = '';
  if (p.stage === 'model' && p.total) {
    pct = Math.min(100, Math.round((p.loaded / p.total) * 100));
    detail = `${pct}% (${MB(p.loaded)} of ${MB(p.total)} MB). After this, your browser keeps the model.`;
  } else if (p.stage === 'transcribe' && p.total) {
    pct = Math.min(100, Math.round((p.done / p.total) * 100));
    detail = `${pct}% (${minutes(p.done)} of ${minutes(p.total)} done).`;
  }
  $('caption-stage').textContent = STAGE_TEXT[p.stage] || '';
  $('caption-detail').textContent = detail;
  if (pct === null) bar.removeAttribute('value'); else bar.value = pct;

  // Say each stage once, then every quarter, at most every 10 seconds. Not every tick.
  const now = Date.now();
  if (p.stage !== lastSay.stage) {
    lastSay = { stage: p.stage, step: 0, at: now };
    app.announce(STAGE_TEXT[p.stage] || '');
  } else if (pct !== null) {
    const step = Math.floor(pct / 25);
    if (step > lastSay.step && step < 4 && now - lastSay.at >= 10000) {
      lastSay = { stage: p.stage, step, at: now };
      app.announce(`${p.stage === 'model' ? 'Downloading the speech model' : 'Making captions'}: ${pct}%.`);
    }
  }
}

async function onMakeCaptions() {
  showError('');
  if (job) return;
  if (!canMakeCaptions()) { showError('This browser cannot make captions. Try a recent version of Chrome, Edge or Firefox.'); return; }
  const videoFile = $('video-input').files[0];
  if (!videoFile) {
    showError('Choose the video or audio file first, then press "Make captions from the video".');
    $('video-input').focus(); return;
  }
  setBusy(true);
  job = makeCaptions(videoFile, onCaptionProgress);
  let done = false;
  try {
    const { cues } = await job.promise;
    const title = $('title-input').value.trim() || videoFile.name.replace(/\.[^.]+$/, '');
    const source = { type: 'file', name: videoFile.name, size: videoFile.size };
    // Same path as a subtitle file: newProject runs the detector.
    const project = newProject({ title, source, subtitleName: 'Captions made automatically', cues });
    project.captions = 'auto';
    app.setProject(project, { file: videoFile });
    done = true;
    app.announce(`Captions made for "${title}": ${cues.length} lines, ${project.flags.length} unclear moments found. They were made automatically, so some words may be wrong. Next, explain the unclear moments.`);
  } catch (e) {
    if (e.name === 'AbortError') app.announce('Stopped making captions.');
    else showError(e.message);
  } finally {
    job = null;
    setBusy(false);
  }
  render();
  if (app.route === 'load') (done ? $('current-heading') : $('make-captions')).focus();
}

function onDownloadCaptions() {
  const p = app.project;
  if (p) download(`${safeName(p.title)}-captions.vtt`, toVTT(p.cues), 'text/vtt;charset=utf-8');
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
    if (f.type.startsWith('video/') || f.type.startsWith('audio/') || VIDEO_EXT.test(f.name)) {
      $('vsrc-file').checked = true; syncVideoFields();
      $('video-input').files = dt.files; added.push(`video "${f.name}"`);
    } else if (SUB_EXT.test(f.name)) {
      $('subs-input').files = dt.files; added.push(`subtitles "${f.name}"`);
    }
  }
  app.announce(added.length ? `Added ${added.join(' and ')}.` : 'Those files are not a video, an audio file or a subtitle file (.srt or .vtt).');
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
    $('auto-caption-note').hidden = p.captions !== 'auto';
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
  $('make-captions').addEventListener('click', onMakeCaptions);
  $('cancel-captions').addEventListener('click', () => job?.cancel());
  $('dl-captions').addEventListener('click', onDownloadCaptions);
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
