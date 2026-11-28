// Load view: the sample, your own lecture (Whisper listens to a file or a YouTube video,
// or a subtitle file / pasted YouTube transcript is used), saved project import,
// re-selecting a video.
import { parseSubtitles, parsePastedSubtitles, toVTT } from '../subtitles.js';
import { newProject, validateProject, counts, clearSavedProject, addManualFlag } from '../project.js';
import { parseYouTubeId, YouTubePlayer } from '../player.js';
import { canMakeCaptions, makeCaptions } from '../autocaption.js';
import { canCaptionTab, startLiveCaptions } from '../livecaption.js';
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
  $('whisper-note').hidden = v === 'none';
  // With no video there is nothing to listen to, so the subtitle file is the only way in.
  if (v === 'none') $('subs-details').open = true;
}

const MB = (bytes) => Math.max(1, Math.round(bytes / 1e6));
const mins = (sec) => (sec < 90 ? `${Math.round(sec)} seconds` : `${Math.round(sec / 60)} minutes`);
const pieces = (n) => `${n} ${n === 1 ? 'piece' : 'pieces'}`;

/** Add the lecture: from a subtitle file or pasted transcript if there is one, otherwise by listening with Whisper. */
function onSubmit(e) {
  e.preventDefault();
  showError('');
  if (job) return;
  const v = videoSource();
  const subsFile = $('subs-input').files[0];
  const pasted = v === 'youtube' ? $('transcript-input').value.trim() : '';
  const videoFile = $('video-input').files[0];
  let source;
  if (v === 'file') {
    if (!videoFile) { showError('Choose a video or audio file.'); $('video-input').focus(); return; }
    source = { type: 'file', name: videoFile.name, size: videoFile.size };
  } else if (v === 'youtube') {
    const id = parseYouTubeId($('yt-input').value);
    if (!id) { showError('That does not look like a YouTube link. Paste the address of a YouTube video page.'); $('yt-input').focus(); return; }
    source = { type: 'youtube', youtubeId: id };
  } else {
    source = { type: 'none' };
  }

  if (subsFile || pasted) { addFromText(v, source, subsFile, pasted, videoFile); return; }
  if (v === 'none') { showError('Choose a subtitle file (.srt or .vtt).'); $('subs-details').open = true; $('subs-input').focus(); return; }
  // No await before this point: listening to YouTube needs the click to open the browser's sharing box.
  if (v === 'youtube') listenToYouTube(source);
  else listenToFile(videoFile, source);
}

async function addFromText(v, source, subsFile, pasted, videoFile) {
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

// ---------- listening with Whisper ----------
// job: { cancel, finish?, player? } for whichever kind is running.
let job = null;
let said = { stage: '', step: 0, at: 0, minute: 0, silent: false };

function setBusy(busy, kind = '') {
  $('caption-progress').hidden = !busy;
  $('cancel-captions').hidden = !busy;
  $('load-submit').disabled = busy;
  $('live-player').hidden = kind !== 'youtube';
  $('live-controls').hidden = kind !== 'youtube';
  $('live-warning').hidden = true;
  for (const el of $('load-form').querySelectorAll('input, textarea')) el.disabled = busy;
  if (!busy) {
    said = { stage: '', step: 0, at: 0, minute: 0, silent: false };
    $('caption-stage').textContent = '';
    $('caption-detail').textContent = '';
  }
}

/** Show a stage, and say it once when it changes (not every tick). */
function showProgress(stage, detail, pct, key) {
  $('caption-stage').textContent = stage;
  $('caption-detail').textContent = detail;
  const bar = $('caption-bar');
  if (pct === null) bar.removeAttribute('value'); else bar.value = pct;
  if (stage && said.stage !== key) { said.stage = key; app.announce(stage); }
}

function modelProgress(p) {
  if (!p.total) return { detail: '', pct: null };
  const pct = Math.min(100, Math.round((p.loaded / p.total) * 100));
  return { detail: `Downloading: ${pct}% (${MB(p.loaded)} of ${MB(p.total)} MB). After this, your browser keeps the model.`, pct };
}

function onFileProgress(p) {
  let stage = '';
  let detail = '';
  let pct = null;
  const key = p.stage === 'library' ? 'model' : p.stage;
  if (p.stage === 'decode') stage = 'Reading the sound from the file…';
  else if (key === 'model') {
    stage = 'Getting the speech model ready…';
    ({ detail, pct } = modelProgress(p));
  } else if (p.stage === 'transcribe') {
    stage = 'Listening and writing down the words…';
    if (p.total) {
      pct = Math.min(100, Math.round((p.done / p.total) * 100));
      detail = `${pct}% (${mins(p.done)} of ${mins(p.total)} done).`;
    }
  }
  if (said.stage !== key) { said.step = 0; said.at = Date.now(); }
  showProgress(stage, detail, pct, key);
  // Then every quarter, at most every 10 seconds.
  if (pct !== null) {
    const step = Math.floor(pct / 25);
    const now = Date.now();
    if (step > said.step && step < 4 && now - said.at >= 10000) {
      said.step = step; said.at = now;
      app.announce(`${key === 'transcribe' ? 'Writing down the words' : 'Downloading the speech model'}: ${pct}%.`);
    }
  }
}

function onLiveProgress(p) {
  const player = job?.player;
  let stage = '';
  let detail = '';
  let pct = null;
  const key = p.stage === 'library' ? 'model' : p.stage;
  if (p.stage === 'share') {
    stage = 'Choose this tab in the box the browser shows, and turn on “Also share tab audio”.';
  } else if (key === 'model') {
    stage = 'Getting the speech model ready. The video plays meanwhile.';
    ({ detail, pct } = modelProgress(p));
  } else if (p.stage === 'listening') {
    const total = player?.duration || 0;
    if (total) pct = Math.min(100, Math.round((p.recorded / total) * 100));
    stage = `Listening. ${mins(p.recorded)}${total ? ` of ${mins(total)}` : ''} heard.`;
    detail = !p.ready ? 'The speech model is still loading. What has been heard so far is kept.'
      : p.left ? `${pieces(p.left)} still to write down.` : 'Up to date.';
    detail += ' Parts you skip or that are not played get no words.';
  } else if (p.stage === 'finishing') {
    stage = p.left ? `Finishing: writing down the last ${pieces(p.left)}…` : 'Finishing…';
  }
  showProgress(stage, detail, pct, key);
  const warn = $('live-warning');
  warn.hidden = !p.silent;
  warn.textContent = p.silent ? 'No sound is coming through. Check that the video is not muted, and that you shared this tab with “Also share tab audio” turned on.' : '';
  if (p.stage === 'listening') {
    const minute = Math.floor(p.recorded / 300); // and every 5 minutes heard
    if (minute > said.minute) { said.minute = minute; app.announce(stage); }
    if (p.silent && !said.silent) app.announce(warn.textContent, { assertive: true });
    said.silent = !!p.silent;
  }
}

function finished(project, message, file = null) {
  project.captions = 'auto';
  app.setProject(project, { file });
  app.announce(`${message} ${project.cues.length} lines, ${project.flags.length} unclear moments found. The words were made automatically, so some may be wrong. Next, explain the unclear moments.`);
}

function afterListening(done) {
  render();
  if (app.route === 'load') (done ? $('current-heading') : $('load-submit')).focus();
}

async function listenToFile(videoFile, source) {
  if (!canMakeCaptions()) { showError('This browser cannot listen to the file. Try a recent Chrome, Edge or Firefox, or use a subtitle file.'); return; }
  setBusy(true, 'file');
  const run = makeCaptions(videoFile, onFileProgress);
  job = { cancel: run.cancel };
  let done = false;
  try {
    const { cues } = await run.promise;
    const title = $('title-input').value.trim() || videoFile.name.replace(/\.[^.]+$/, '');
    finished(newProject({ title, source, subtitleName: 'Captions made automatically', cues }), `Added "${title}".`, videoFile);
    done = true;
  } catch (e) {
    if (e.name === 'AbortError') app.announce('Stopped listening.');
    else showError(e.message);
  } finally {
    job = null;
    setBusy(false);
  }
  afterListening(done);
}

async function listenToYouTube(source) {
  if (!canCaptionTab()) {
    showError('This browser can’t listen to a YouTube video. Use Chrome or Edge on a computer, or paste the transcript under “Already have a subtitle file?”.');
    $('subs-details').open = true; $('transcript-input').focus(); return;
  }
  setBusy(true, 'youtube');
  const player = new YouTubePlayer($('live-player'), source.youtubeId);
  const run = startLiveCaptions(player, onLiveProgress); // straight from the click
  job = { cancel: run.cancel, finish: run.finish, player };
  const syncPlay = () => { $('live-play').textContent = player.paused ? 'Play the video' : 'Pause the video'; };
  player.on('play', syncPlay);
  player.on('pause', syncPlay);
  player.on('ended', () => { syncPlay(); run.finish(); });
  player.on('error', (e) => showError(e.message));
  syncPlay();
  // Start the video once the sharing box is closed and the player is ready.
  const starter = setInterval(() => {
    if (job?.player !== player) { clearInterval(starter); return; }
    if (said.stage && said.stage !== 'share' && player.yt?.playVideo) { clearInterval(starter); player.play(); }
  }, 250);

  let done = false;
  try {
    const { cues, recorded } = await run.promise;
    const total = player.duration;
    const title = $('title-input').value.trim() || 'YouTube lecture';
    const project = newProject({ title, source, subtitleName: 'Captions made while the video played', cues });
    player.destroy(); $('live-player').replaceChildren();
    finished(project, `Added "${title}" from ${mins(recorded)}${total ? ` of ${mins(total)}` : ''} of the video.`);
    done = true;
  } catch (e) {
    if (e.name === 'AbortError') app.announce('Stopped listening.');
    else showError(e.message);
  } finally {
    clearInterval(starter);
    if (!done) { player.destroy(); $('live-player').replaceChildren(); }
    job = null;
    setBusy(false);
  }
  afterListening(done);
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
  if (job) return;
  const added = [];
  for (const f of e.dataTransfer.files) {
    const dt = new DataTransfer();
    dt.items.add(f);
    if (f.type.startsWith('video/') || f.type.startsWith('audio/') || VIDEO_EXT.test(f.name)) {
      $('vsrc-file').checked = true; syncVideoFields();
      $('video-input').files = dt.files; added.push(`video "${f.name}"`);
    } else if (SUB_EXT.test(f.name)) {
      $('subs-input').files = dt.files; $('subs-details').open = true; added.push(`subtitles "${f.name}"`);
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
  $('cancel-captions').addEventListener('click', () => job?.cancel());
  $('dl-captions').addEventListener('click', onDownloadCaptions);
  $('live-play').addEventListener('click', () => { const pl = job?.player; if (!pl) return; if (pl.paused) pl.play(); else pl.pause(); });
  $('live-finish').addEventListener('click', () => job?.finish?.());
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
