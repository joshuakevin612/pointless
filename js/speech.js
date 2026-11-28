// Browser text-to-speech for clarifications. Used only in "Browser speech" mode;
// in screen-reader mode the text goes to the user's screen reader instead.

export const speechSupported = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

export function listVoices() {
  if (!speechSupported()) return [];
  return window.speechSynthesis.getVoices();
}

export function onVoicesChanged(cb) {
  if (speechSupported()) window.speechSynthesis.addEventListener('voiceschanged', cb);
}

/**
 * Speak text. Resolves true when finished, false if cancelled or failed.
 * @param {string} text
 * @param {{rate?:number, voice?:string}} opts
 */
export function speak(text, { rate = 1, voice = '' } = {}) {
  return new Promise((resolve) => {
    if (!speechSupported()) { resolve(false); return; }
    const synth = window.speechSynthesis;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = rate;
    u.lang = 'en';
    const v = synth.getVoices().find((x) => x.voiceURI === voice);
    if (v) { u.voice = v; u.lang = v.lang; }
    let done = false;
    let started = false;
    let idleChecks = 0;
    const finish = (ok) => { if (!done) { done = true; clearInterval(keepAlive); clearInterval(watchdog); resolve(ok); } };
    u.onstart = () => { started = true; };
    u.onend = () => finish(true);
    u.onerror = (e) => finish(e.error === 'interrupted' || e.error === 'canceled' ? false : true);
    // Chrome stops long utterances after ~15 s unless nudged.
    const keepAlive = setInterval(() => { if (synth.speaking) { synth.pause(); synth.resume(); } }, 10000);
    // Some engines never fire "end". If nothing has been speaking for 1.5 s, treat it as finished.
    const watchdog = setInterval(() => {
      if (synth.speaking || synth.pending) { idleChecks = 0; started = true; return; }
      idleChecks++;
      if (idleChecks >= (started ? 3 : 10)) finish(true);
    }, 500);
    synth.speak(u);
  });
}

export function stopSpeaking() {
  if (speechSupported()) window.speechSynthesis.cancel();
}
