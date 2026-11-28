// Make captions from a local video or audio file, all on this device.
// The page decodes the sound to 16 kHz mono; js/caption-worker.js runs Whisper on it.
import { SAMPLE_RATE, chunksToCues, friendlyError, isSilent } from './captions.js';

export function canMakeCaptions() {
  return typeof Worker !== 'undefined' && typeof OfflineAudioContext !== 'undefined';
}

/** File → mono Float32Array at 16 kHz. The browser resamples while decoding. */
export async function decodeToMono16k(file) {
  const bytes = await file.arrayBuffer();
  const ctx = new OfflineAudioContext(1, 1, SAMPLE_RATE);
  const buf = await ctx.decodeAudioData(bytes);
  const n = buf.length;
  if (buf.numberOfChannels === 1) return buf.getChannelData(0).slice();
  const out = new Float32Array(n);
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < n; i++) out[i] += d[i];
  }
  for (let i = 0; i < n; i++) out[i] /= buf.numberOfChannels;
  return out;
}

/**
 * Start making captions. Returns { promise, cancel }.
 * The promise resolves to { cues, device } or rejects with an Error whose message is plain.
 * A cancelled job rejects with an error named 'AbortError'.
 * @param {File} file
 * @param {(e: {stage:string, loaded?:number, total?:number, done?:number}) => void} onProgress
 */
export function makeCaptions(file, onProgress = () => {}) {
  let worker = null;
  let cancelled = false;
  let rejectFn;
  const abort = () => Object.assign(new Error('Stopped.'), { name: 'AbortError' });

  const promise = new Promise((resolve, reject) => {
    rejectFn = reject;
    (async () => {
      onProgress({ stage: 'decode' });
      let audio;
      try {
        audio = await decodeToMono16k(file);
      } catch (e) {
        throw new Error(friendlyError(e, 'decode'));
      }
      if (cancelled) throw abort();
      if (!audio.length || isSilent(audio)) throw new Error('No speech was found in this file. Check that it has sound.');
      const duration = audio.length / SAMPLE_RATE;

      worker = new Worker(new URL('./caption-worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data: m }) => {
        if (m.type === 'stage') onProgress({ stage: m.stage, device: m.device });
        else if (m.type === 'download') onProgress({ stage: 'model', loaded: m.loaded, total: m.total });
        else if (m.type === 'progress') onProgress({ stage: 'transcribe', done: m.done, total: m.total });
        else if (m.type === 'error') {
          worker.terminate();
          reject(new Error(friendlyError({ name: m.name, message: m.message }, m.stage)));
        } else if (m.type === 'done') {
          worker.terminate();
          const cues = chunksToCues(m.chunks, { duration });
          if (!cues.length) reject(new Error('No speech was found in this file, so no captions were made.'));
          else resolve({ cues, device: m.device, duration });
        }
      };
      worker.onerror = (e) => {
        e.preventDefault?.();
        worker.terminate();
        reject(new Error(friendlyError({ message: e.message || 'Failed to load the caption worker' }, 'library')));
      };
      worker.postMessage({ type: 'start', audio }, [audio.buffer]);
    })().catch(reject);
  });

  return {
    promise,
    cancel() {
      cancelled = true;
      worker?.terminate();
      rejectFn(abort());
    },
  };
}
