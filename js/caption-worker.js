// Web Worker (module): runs the Whisper speech model on audio sent from the page.
// The audio arrives as 16 kHz mono samples and never leaves this device. Only the model
// files are downloaded, once, and the browser keeps them for next time.
//
// Messages in:  { type: 'start', audio: Float32Array }      a whole file
//               { type: 'load' }                             live mode: get the model ready
//               { type: 'window', id, audio, start }         live mode: one window, start in seconds
// Messages out: { type: 'stage', stage: 'library' | 'model' | 'transcribe', device? }
//               { type: 'download', loaded, total }        model download, in bytes
//               { type: 'progress', done, total }           seconds of audio handled
//               { type: 'done', chunks, device }            chunks: [{ timestamp: [s, e], text }]
//               { type: 'ready', device }                   live mode: model loaded
//               { type: 'window-done', id, chunks }         live mode: chunks in video seconds
//               { type: 'error', stage, name, message }
import { planWindows, isSilent, SAMPLE_RATE } from './captions.js';

const LIBRARY_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js';
const MODEL = 'onnx-community/whisper-base.en';

let stage = 'library';
const post = (msg) => self.postMessage(msg);

async function hasWebGPU() {
  try { return !!(self.navigator?.gpu && await self.navigator.gpu.requestAdapter()); } catch { return false; }
}

async function loadModel(lib) {
  const files = new Map();
  const progress_callback = (p) => {
    if (p.status !== 'progress' && p.status !== 'done') return;
    const f = files.get(p.file) || { loaded: 0, total: 0 };
    if (p.total) f.total = p.total;
    f.loaded = p.status === 'done' ? f.total : (p.loaded ?? f.loaded);
    files.set(p.file, f);
    let loaded = 0; let total = 0;
    for (const v of files.values()) { loaded += v.loaded; total += v.total; }
    post({ type: 'download', loaded, total });
  };
  if (await hasWebGPU()) {
    try {
      const asr = await lib.pipeline('automatic-speech-recognition', MODEL, {
        device: 'webgpu', dtype: { encoder_model: 'fp32', decoder_model_merged: 'q4' }, progress_callback,
      });
      return { asr, device: 'webgpu' };
    } catch (e) {
      // Some graphics chips fail here; the slower CPU version still works.
      if (/fetch|network/i.test(String(e?.message))) throw e;
      files.clear();
    }
  }
  const asr = await lib.pipeline('automatic-speech-recognition', MODEL, { device: 'wasm', dtype: 'q8', progress_callback });
  return { asr, device: 'wasm' };
}

async function prepare() {
  stage = 'library';
  post({ type: 'stage', stage });
  const lib = await import(LIBRARY_URL);
  lib.env.allowLocalModels = false; // models come from the Hugging Face hub, cached by the browser
  lib.env.useBrowserCache = true;

  stage = 'model';
  post({ type: 'stage', stage });
  return loadModel(lib);
}

/** Whisper on one window of at most 30 s; times come back shifted by `offset` and capped at `windowEnd`. */
async function transcribe(asr, audio, offset, windowEnd) {
  const out = await asr(audio, { return_timestamps: true });
  return (out.chunks || [{ timestamp: [0, null], text: out.text }]).map((c) => {
    const [s, e] = c.timestamp || [];
    return {
      timestamp: [
        Number.isFinite(s) ? Math.min(offset + s, windowEnd) : null,
        Number.isFinite(e) ? Math.min(offset + e, windowEnd) : windowEnd,
      ],
      text: c.text,
    };
  });
}

async function run(audio) {
  const { asr, device } = await prepare();

  stage = 'transcribe';
  post({ type: 'stage', stage, device });
  const total = audio.length / SAMPLE_RATE;
  const chunks = [];
  post({ type: 'progress', done: 0, total });
  for (const w of planWindows(audio)) {
    const offset = w.start / SAMPLE_RATE;
    const windowEnd = w.end / SAMPLE_RATE;
    if (!isSilent(audio, w.start, w.end)) chunks.push(...await transcribe(asr, audio.subarray(w.start, w.end), offset, windowEnd));
    post({ type: 'progress', done: windowEnd, total });
  }
  post({ type: 'done', chunks, device });
}

const fail = (err) => post({ type: 'error', stage, name: err?.name || 'Error', message: String(err?.message || err) });

// Live mode: windows arrive while the video plays and are handled one at a time, in order.
let live = null; // Promise of { asr, device }
let queue = Promise.resolve();

self.onmessage = (e) => {
  const m = e.data || {};
  if (m.type === 'start') run(m.audio).catch(fail);
  else if (m.type === 'load') {
    live = prepare();
    live.then(({ device }) => { stage = 'transcribe'; post({ type: 'ready', device }); }, fail);
  } else if (m.type === 'window' && live) {
    queue = queue.then(async () => {
      const { asr } = await live;
      const chunks = await transcribe(asr, m.audio, m.start, m.start + m.audio.length / SAMPLE_RATE);
      post({ type: 'window-done', id: m.id, chunks });
    }).catch(fail);
  }
};
