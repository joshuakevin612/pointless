// One player interface over three backends:
//  - Html5Player: a local file or the bundled sample, in a <video> element
//  - YouTubePlayer: a YouTube link, through the IFrame Player API (no download, no key)
//  - TimerPlayer: no video at all ("captions only"), a clock that runs the lecture timeline
// Each emits 'play', 'pause', 'ended', 'time' (while playing), 'ready' and 'error'.

/** Extract an 11-character YouTube video id from the common URL forms. */
export function parseYouTubeId(input) {
  const s = String(input || '').trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  let url;
  try { url = new URL(s.startsWith('http') ? s : `https://${s}`); } catch { return null; }
  const host = url.hostname.replace(/^(www\.|m\.|music\.)/, '');
  let id = null;
  if (host === 'youtu.be') id = url.pathname.slice(1).split('/')[0];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (url.pathname === '/watch') id = url.searchParams.get('v');
    else {
      const m = url.pathname.match(/^\/(?:embed|shorts|live|v)\/([^/?#]+)/);
      if (m) id = m[1];
    }
  }
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}

class BasePlayer {
  constructor() {
    this.listeners = {};
    this.raf = 0;
    this.kind = 'base';
  }
  on(event, cb) { (this.listeners[event] ||= []).push(cb); return () => this.off(event, cb); }
  off(event, cb) { this.listeners[event] = (this.listeners[event] || []).filter((f) => f !== cb); }
  emit(event, arg) { for (const cb of this.listeners[event] || []) cb(arg); }
  // A timer, not requestAnimationFrame: rAF stops when the tab is hidden, but a learner
  // listening with the window in the background still needs the pauses.
  startLoop() {
    clearInterval(this.raf);
    this.raf = setInterval(() => {
      if (this.paused) { clearInterval(this.raf); return; }
      this.emit('time', this.currentTime);
    }, 40);
  }
  stopLoop() { clearInterval(this.raf); this.emit('time', this.currentTime); }
  destroy() { clearInterval(this.raf); this.listeners = {}; }
}

export class Html5Player extends BasePlayer {
  constructor(container, src, label) {
    super();
    this.kind = 'video';
    this.video = document.createElement('video');
    this.video.playsInline = true;
    this.video.preload = 'auto';
    this.video.src = src;
    this.video.setAttribute('aria-label', label || 'Lecture video');
    this.video.addEventListener('play', () => { this.emit('play'); this.startLoop(); });
    this.video.addEventListener('pause', () => { this.stopLoop(); this.emit('pause'); });
    this.video.addEventListener('ended', () => { this.stopLoop(); this.emit('ended'); });
    this.video.addEventListener('seeked', () => this.emit('time', this.currentTime));
    this.video.addEventListener('loadedmetadata', () => this.emit('ready'));
    this.video.addEventListener('error', () => this.emit('error', new Error('The video could not be played. Try an MP4 (H.264) or WebM file.')));
    container.replaceChildren(this.video);
  }
  get currentTime() { return this.video.currentTime; }
  get duration() { return this.video.duration || 0; }
  get paused() { return this.video.paused; }
  play() { return this.video.play().catch((e) => this.emit('error', e)); }
  pause() { this.video.pause(); }
  seek(t) { this.video.currentTime = Math.max(0, Math.min(t, this.duration || t)); }
  destroy() { super.destroy(); this.video.pause(); this.video.removeAttribute('src'); this.video.load(); this.video.remove(); }
}

export class TimerPlayer extends BasePlayer {
  constructor(container, duration, message) {
    super();
    this.kind = 'timer';
    this._duration = duration;
    this._t = 0;
    this._base = 0;
    this._paused = true;
    const panel = document.createElement('div');
    panel.className = 'no-video';
    panel.innerHTML = '<p><strong>Subtitles only, no video.</strong></p>';
    const p = document.createElement('p');
    p.textContent = message || 'There is no video for this lecture yet. A timer runs the lecture clock instead.';
    panel.append(p);
    container.replaceChildren(panel);
    this.endTimer = 0;
    queueMicrotask(() => this.emit('ready'));
  }
  get currentTime() { return this._paused ? this._t : Math.min(this._duration, this._t + (performance.now() - this._base) / 1000); }
  get duration() { return this._duration; }
  get paused() { return this._paused; }
  play() {
    if (!this._paused) return Promise.resolve();
    if (this._t >= this._duration) this._t = 0;
    this._base = performance.now();
    this._paused = false;
    this.emit('play');
    this.startLoop();
    clearInterval(this.endTimer);
    this.endTimer = setInterval(() => {
      if (this.currentTime >= this._duration) { this._t = this._duration; this._paused = true; clearInterval(this.endTimer); this.stopLoop(); this.emit('ended'); }
    }, 50);
    return Promise.resolve();
  }
  pause() {
    if (this._paused) return;
    this._t = this.currentTime;
    this._paused = true;
    clearInterval(this.endTimer);
    this.stopLoop();
    this.emit('pause');
  }
  seek(t) {
    const wasPlaying = !this._paused;
    this._t = Math.max(0, Math.min(t, this._duration));
    this._base = performance.now();
    if (!wasPlaying) this.emit('time', this._t);
  }
  destroy() { super.destroy(); clearInterval(this.endTimer); }
}

let ytApi = null;
function loadYouTubeApi() {
  if (ytApi) return ytApi;
  ytApi = new Promise((resolve, reject) => {
    if (window.YT?.Player) { resolve(window.YT); return; }
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { prev?.(); resolve(window.YT); };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { ytApi = null; reject(new Error('Could not reach YouTube. Check your internet connection.')); };
    document.head.append(s);
  });
  return ytApi;
}

export class YouTubePlayer extends BasePlayer {
  constructor(container, videoId) {
    super();
    this.kind = 'youtube';
    this._paused = true;
    this.yt = null;
    const host = document.createElement('div');
    container.replaceChildren(host);
    loadYouTubeApi().then((YT) => {
      this.yt = new YT.Player(host, {
        videoId,
        host: 'https://www.youtube-nocookie.com',
        playerVars: { controls: 0, disablekb: 1, rel: 0, playsinline: 1, cc_load_policy: 0, iv_load_policy: 3 },
        events: {
          onReady: () => {
            const iframe = this.yt.getIframe();
            iframe.title = 'YouTube lecture video. Use the Pointless controls to play and pause.';
            iframe.tabIndex = -1;
            this.emit('ready');
          },
          onStateChange: (e) => {
            if (e.data === YT.PlayerState.PLAYING) { this._paused = false; this.emit('play'); this.startLoop(); }
            else if (e.data === YT.PlayerState.PAUSED) { this._paused = true; this.stopLoop(); this.emit('pause'); }
            else if (e.data === YT.PlayerState.ENDED) { this._paused = true; this.stopLoop(); this.emit('ended'); }
          },
          onError: (e) => this.emit('error', new Error(e.data === 101 || e.data === 150
            ? 'The owner of this YouTube video does not allow it to be embedded.'
            : 'YouTube could not play this video. Check the link.')),
        },
      });
    }).catch((e) => this.emit('error', e));
  }
  get currentTime() { return this.yt?.getCurrentTime?.() || 0; }
  get duration() { return this.yt?.getDuration?.() || 0; }
  get paused() { return this._paused; }
  play() { this.yt?.playVideo?.(); return Promise.resolve(); }
  pause() { this.yt?.pauseVideo?.(); }
  seek(t) { this.yt?.seekTo?.(Math.max(0, t), true); setTimeout(() => this.emit('time', this.currentTime), 150); }
  destroy() { super.destroy(); try { this.yt?.destroy?.(); } catch { /* ignore */ } }
}
