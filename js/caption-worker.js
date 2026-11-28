// Web Worker (module): runs the Whisper speech model on audio sent from the page.
// The audio arrives as 16 kHz mono samples and never leaves this device. Only the model
// files are downloaded, once, and the browser keeps them for next time.
//
// Messages in:  { type: 'start', audio: Float32Array }
// Messages out: { type: 'stage', stage: 'library' | 'model' | 'transcribe', device? }
//               { type: 'download', loaded, total }        model download, in bytes
//               { type: 'progress', done, total }           seconds of audio handled
//               { type: 'done', chunks, device }            chunks: [{ timestamp: [s, e], text }]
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

async function run(audio) {
  stage = 'library';
  post({ type: 'stage', stage });
  const lib = await import(LIBRARY_URL);
  lib.env.allowLocalModels = false; // models come from the Hugging Face hub, cached by the browser
  lib.env.useBrowserCache = true;

  stage = 'model';
  post({ type: 'stage', stage });
  const { asr, device } = await loadModel(lib);

  stage = 'transcribe';
  post({ type: 'stage', stage, device });
  const total = audio.length / SAMPLE_RATE;
  const chunks = [];
  post({ type: 'progress', done: 0, total });
  for (const w of planWindows(audio)) {
    const offset = w.start / SAMPLE_RATE;
    const windowEnd = w.end / SAMPLE_RATE;
    if (!isSilent(audio, w.start, w.end)) {
      const out = await asr(audio.subarray(w.start, w.end), { return_timestamps: true });
      for (const c of out.chunks || [{ timestamp: [0, null], text: out.text }]) {
        const [s, e] = c.timestamp || [];
        chunks.push({
          timestamp: [
            Number.isFinite(s) ? Math.min(offset + s, windowEnd) : null,
            Number.isFinite(e) ? Math.min(offset + e, windowEnd) : windowEnd,
          ],
          text: c.text,
        });
      }
    }
    post({ type: 'progress', done: windowEnd, total });
  }
  post({ type: 'done', chunks, device });
}

self.onmessage = (e) => {
  if (e.data?.type !== 'start') return;
  run(e.data.audio).catch((err) => post({ type: 'error', stage, name: err?.name || 'Error', message: String(err?.message || err) }));
};
