// Make captions for a YouTube lecture by listening while it plays, all on this device.
// The browser can't read a YouTube embed's sound directly, so the helper shares this tab
// with its audio (getDisplayMedia). An AudioWorklet records the sound at 16 kHz, each
// block is tagged with the YouTube player's clock (createLiveTimeline), and windows of up
// to 30 s go to js/caption-worker.js, which runs Whisper while the video keeps playing.
import { SAMPLE_RATE, chunksToCues, createLiveTimeline, friendlyError, isSilent } from './captions.js';

/** Sharing a tab's sound works in desktop Chrome and Edge. Firefox and Safari can't share tab audio. */
export function canCaptionTab() {
  return !!navigator.mediaDevices?.getDisplayMedia
    && typeof AudioWorkletNode !== 'undefined'
    && typeof Worker !== 'undefined'
    && !/Firefox\//.test(navigator.userAgent)
    && !(/Safari\//.test(navigator.userAgent) && !/Chrom(e|ium)\//.test(navigator.userAgent));
}

function shareError(e) {
  if (e?.name === 'NotAllowedError' || e?.name === 'AbortError') return 'Sharing was cancelled, so nothing was recorded.';
  return `This browser could not share the tab's sound. ${e?.message || ''}`.trim();
}

const SILENCE_WARN = 15; // seconds of playing with no sound before warning

/**
 * Start listening. Call it straight from a click: the browser only shows its sharing
 * picker in response to one. Returns { promise, finish, cancel }.
 * The promise resolves to { cues, device, recorded } once finish() is called (or the
 * video ends, or sharing stops) and every window is done. A cancelled job rejects with
 * an error named 'AbortError'.
 * @param {{currentTime:number, paused:boolean, duration:number}} player the YouTube player
 * @param {(p:object) => void} onProgress
 */
export function startLiveCaptions(player, onProgress = () => {}) {
  // getDisplayMedia first, before any await, so it still counts as part of the click.
  const sharing = navigator.mediaDevices.getDisplayMedia({
    video: true, // Chrome won't share tab audio without video; the picture is never used
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    preferCurrentTab: true,
    selfBrowserSurface: 'include',
    surfaceSwitching: 'exclude',
    systemAudio: 'exclude',
  });

  let stream = null;
  let ctx = null;
  let worker = null;
  let timer = 0;
  let stopped = false; // no more recording
  let settled = false;
  let resolveFn;
  let rejectFn;
  let device = '';
  let ready = false;
  const waiting = []; // windows recorded before the model was ready
  const chunks = [];
  let sent = 0;
  let done = 0;
  let id = 0;
  let quietFor = 0;

  const timeline = createLiveTimeline({
    onWindow(w) {
      if (isSilent(w.audio)) return;
      if (ready) send(w); else waiting.push(w);
    },
  });

  function send(w) {
    sent++;
    worker.postMessage({ type: 'window', id: ++id, audio: w.audio, start: w.start }, [w.audio.buffer]);
  }

  function stopRecording() {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    timeline.flush();
    for (const t of stream?.getTracks() || []) t.stop();
    ctx?.close().catch(() => {});
  }

  function cleanUp() {
    stopRecording();
    worker?.terminate();
  }

  function fail(err) {
    if (settled) return;
    settled = true;
    cleanUp();
    rejectFn(err);
  }

  function maybeFinish() {
    if (!stopped || settled || !ready || done < sent || waiting.length) return;
    settled = true;
    cleanUp();
    const cues = chunksToCues(chunks, { duration: player.duration || Infinity });
    if (!cues.length) rejectFn(new Error('No speech was recorded, so no captions were made. Check that the video was playing with its sound on, and that you shared this tab with its audio.'));
    else resolveFn({ cues, device, recorded: timeline.recorded });
  }

  function report() {
    if (settled) return;
    if (!stopped) onProgress({ stage: 'listening', recorded: timeline.recorded, left: sent - done + waiting.length, ready, silent: quietFor >= SILENCE_WARN });
    else onProgress({ stage: 'finishing', left: sent - done + waiting.length, ready });
  }

  const promise = new Promise((resolve, reject) => {
    resolveFn = resolve;
    rejectFn = reject;
    (async () => {
      onProgress({ stage: 'share' });
      try {
        stream = await sharing;
      } catch (e) {
        throw new Error(shareError(e));
      }
      if (settled) { for (const t of stream.getTracks()) t.stop(); return; }
      const [audioTrack] = stream.getAudioTracks();
      const [videoTrack] = stream.getVideoTracks();
      const surface = videoTrack?.getSettings?.().displaySurface;
      if (surface && surface !== 'browser') throw new Error('Share this tab, not a window or the whole screen. Try again and choose the Pointless tab.');
      if (!audioTrack) throw new Error('The tab was shared without its sound. Try again and turn on "Also share tab audio" in the sharing box.');
      // Stop sharing (the browser's own button) finishes with what was recorded so far.
      audioTrack.addEventListener('ended', () => { stopRecording(); report(); maybeFinish(); });

      // The speech model loads while the video already plays; windows wait for it.
      worker = new Worker(new URL('./caption-worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data: m }) => {
        if (m.type === 'stage') onProgress({ stage: m.stage });
        else if (m.type === 'download') onProgress({ stage: 'model', loaded: m.loaded, total: m.total });
        else if (m.type === 'ready') {
          ready = true; device = m.device;
          while (waiting.length) send(waiting.shift());
          report(); maybeFinish();
        } else if (m.type === 'window-done') {
          done++; chunks.push(...m.chunks);
          report(); maybeFinish();
        } else if (m.type === 'error') {
          fail(new Error(friendlyError({ name: m.name, message: m.message }, m.stage)));
        }
      };
      worker.onerror = (e) => {
        e.preventDefault?.();
        fail(new Error(friendlyError({ message: e.message || 'Failed to load the caption worker' }, 'library')));
      };
      worker.postMessage({ type: 'load' });

      ctx = new AudioContext({ sampleRate: SAMPLE_RATE });
      await ctx.audioWorklet.addModule(new URL('./capture-worklet.js', import.meta.url));
      if (settled) return;
      const source = ctx.createMediaStreamSource(new MediaStream([audioTrack]));
      const node = new AudioWorkletNode(ctx, 'capture-processor', { channelCount: 1, channelCountMode: 'explicit' });
      const mute = ctx.createGain();
      mute.gain.value = 0; // keep the node running without playing the sound twice
      source.connect(node).connect(mute).connect(ctx.destination);
      node.port.onmessage = ({ data: block }) => {
        if (stopped) return;
        const playing = !player.paused;
        const kept = timeline.push(block, player.currentTime, playing);
        if (kept) quietFor = isSilent(block) ? quietFor + block.length / SAMPLE_RATE : 0;
      };
      await ctx.resume();
      timer = setInterval(report, 1000);
      report();
    })().catch(fail);
  });

  return {
    promise,
    /** Stop recording and finish the captions with what has been heard so far. */
    finish() { stopRecording(); report(); maybeFinish(); },
    cancel() { fail(Object.assign(new Error('Stopped.'), { name: 'AbortError' })); },
  };
}
