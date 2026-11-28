// Repair view: the helper steps through each flag, looks at the paused frame,
// and writes what was meant, or dismisses the flag as a false positive.
import { describeRules } from '../detect.js';
import { addManualFlag, removeFlag, flagStatus, counts } from '../project.js';
import { formatTime } from '../subtitles.js';

let app;
let $;
let index = 0;
let stopLineWatch = null;

const STATUS_TEXT = { pending: 'To do', clarified: 'Explained', dismissed: 'Skipped' };
const clock = (t) => formatTime(t).slice(3, 8).replace(/^0/, ''); // "0:10"

function flags() { return app.project?.flags || []; }
function current() { return flags()[index]; }
function cueOf(flag) { return app.project.cues.find((c) => c.id === flag.cueId); }
function lineNo(cue) { return app.project.cues.indexOf(cue) + 1; }

/** Estimated moment the phrase is said: per-line timing, interpolated by character position. */
function estimateTime(flag) {
  const cue = cueOf(flag);
  const frac = cue.text.length ? flag.charStart / cue.text.length : 0;
  return cue.start + (cue.end - cue.start) * Math.min(0.95, frac);
}

function quote(flag) { return flag.phrase ? `“${flag.phrase}”` : 'this line'; }

function showFrame(t) {
  const p = app.player;
  if (!p) return;
  stopWatching();
  p.pause();
  p.seek(t);
  app.renderCaption(t);
}

function stopWatching() { if (stopLineWatch) { stopLineWatch(); stopLineWatch = null; } }

function playLine() {
  const flag = current();
  if (!flag || !app.player) return;
  const cue = cueOf(flag);
  stopWatching();
  app.player.seek(cue.start);
  stopLineWatch = app.player.on('time', (t) => {
    if (t >= cue.end) { stopWatching(); app.player.pause(); }
  });
  app.player.play();
}

function renderContext(flag) {
  const box = $('flag-context');
  box.replaceChildren();
  const cue = cueOf(flag);
  const i = app.project.cues.indexOf(cue);
  const line = (label, c, cls) => {
    const p = document.createElement('p');
    p.className = cls;
    const l = document.createElement('span');
    l.className = 'ctx-label';
    l.textContent = label;
    p.append(l);
    if (c === cue && flag.phrase) {
      p.append(c.text.slice(0, flag.charStart));
      const m = document.createElement('mark');
      m.textContent = c.text.slice(flag.charStart, flag.charEnd);
      p.append(m, c.text.slice(flag.charEnd));
    } else {
      p.append(c.text);
    }
    box.append(p);
  };
  if (i > 0) line('Line before', app.project.cues[i - 1], 'ctx');
  line(`This line (line ${i + 1}, at ${clock(cue.start)})${flag.phrase ? `, words to explain: ${flag.phrase}` : ''}`, cue, 'current');
  if (i < app.project.cues.length - 1) line('Line after', app.project.cues[i + 1], 'ctx');
}

function renderList() {
  const list = $('flag-list');
  const focusedIdx = [...list.querySelectorAll('button')].indexOf(document.activeElement);
  list.replaceChildren();
  flags().forEach((f, i) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    const st = flagStatus(app.project, f.id);
    const tag = document.createElement('span');
    tag.className = `status-tag status-${st}`;
    tag.textContent = STATUS_TEXT[st];
    const sep = document.createElement('span');
    sep.className = 'visually-hidden';
    sep.textContent = ': ';
    tag.append(sep);
    const cue = cueOf(f);
    const label = document.createElement('span');
    label.textContent = `${i + 1}. Line ${lineNo(cue)}, ${clock(cue.start)}: ${f.phrase ? quote(f) : 'added by the helper'}`;
    b.append(tag, label);
    if (i === index) b.setAttribute('aria-current', 'true');
    b.addEventListener('click', () => { select(i); $('flag-heading').focus(); });
    li.append(b);
    list.append(li);
  });
  if (focusedIdx >= 0) list.querySelectorAll('button')[focusedIdx]?.focus();
}

function renderManualSelect() {
  const sel = $('manual-line');
  const prev = sel.value;
  sel.replaceChildren();
  app.project.cues.forEach((c, i) => {
    const o = document.createElement('option');
    o.value = c.id;
    o.textContent = `Line ${i + 1} (${clock(c.start)}): ${c.text}`;
    sel.append(o);
  });
  if (prev) sel.value = prev;
}

function render() {
  if (!app.project) return;
  const n = counts(app.project);
  $('repair-progress').textContent = n.total
    ? `${n.clarified + n.dismissed} of ${n.total} unclear moments done: ${n.clarified} explained, ${n.dismissed} skipped, ${n.pending} to do.`
    : 'No unclear moments were found in these subtitles. You can still add one by hand below.';
  $('flag-card').hidden = !n.total;
  if (index >= flags().length) index = Math.max(0, flags().length - 1);
  const flag = current();
  if (flag) {
    const st = flagStatus(app.project, flag.id);
    $('flag-heading').textContent = `Unclear moment ${index + 1} of ${flags().length}: ${quote(flag)}`;
    renderContext(flag);
    $('flag-why').textContent = `Why this was picked: ${describeRules(flag.rules)}.`;
    $('flag-status').textContent = `Status: ${STATUS_TEXT[st]}.`;
    $('clar-label').textContent = flag.phrase
      ? `What does ${quote(flag)} mean here?`
      : 'What should the listener know at the end of this line?';
    const c = app.project.clar[flag.id];
    if (document.activeElement !== $('clar-text')) $('clar-text').value = c?.status === 'clarified' ? c.text : '';
    $('flag-remove').hidden = !flag.rules.includes('manual');
    $('flag-prev').disabled = index === 0;
    $('flag-next').disabled = index >= flags().length - 1;
    $('flag-next-pending').disabled = n.pending === 0;
  }
  renderList();
  renderManualSelect();
}

function select(i, { moveFrame = true } = {}) {
  index = Math.max(0, Math.min(i, flags().length - 1));
  $('clar-text').value = '';
  const c = app.project.clar[current()?.id];
  render();
  $('clar-text').value = c?.status === 'clarified' ? c.text : '';
  if (moveFrame && current()) showFrame(estimateTime(current()));
}

function nextPendingIndex(from) {
  const fs = flags();
  for (let k = 1; k <= fs.length; k++) {
    const i = (from + k) % fs.length;
    if (flagStatus(app.project, fs[i].id) === 'pending') return i;
  }
  return -1;
}

function advanceAfterSave(verb) {
  const nxt = nextPendingIndex(index);
  const n = counts(app.project);
  if (nxt === -1) {
    render();
    app.announce(`${verb}. All ${n.total} unclear moments are done. Next, the student can listen to the lecture with explanations in step 3, Listen.`);
    return;
  }
  select(nxt);
  const f = current();
  app.announce(`${verb}. Unclear moment ${index + 1} of ${flags().length}: ${quote(f)}, in: ${cueOf(f).text}`);
  $('clar-text').focus();
}

function save() {
  const flag = current();
  if (!flag) return;
  const text = $('clar-text').value.trim();
  if (!text) {
    app.announce('Type what was meant first, or choose "Not pointing at anything: skip".', { assertive: true });
    $('clar-text').focus();
    return;
  }
  app.project.clar[flag.id] = { status: 'clarified', text };
  app.changed('clarify');
  advanceAfterSave('Saved');
}

function dismiss() {
  const flag = current();
  if (!flag) return;
  app.project.clar[flag.id] = { status: 'dismissed', text: '' };
  app.changed('dismiss');
  advanceAfterSave('Skipped');
}

export function init(a) {
  app = a; $ = a.$;
  $('clar-save').addEventListener('click', save);
  $('clar-dismiss').addEventListener('click', dismiss);
  $('clar-text').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); }
  });
  $('flag-prev').addEventListener('click', () => { select(index - 1); app.announce(`Unclear moment ${index + 1} of ${flags().length}`); });
  $('flag-next').addEventListener('click', () => { select(index + 1); app.announce(`Unclear moment ${index + 1} of ${flags().length}`); });
  $('flag-next-pending').addEventListener('click', () => {
    const i = nextPendingIndex(index);
    if (i >= 0) { select(i); app.announce(`Unclear moment ${index + 1} of ${flags().length}: ${quote(current())}`); $('clar-text').focus(); }
  });
  $('frame-show').addEventListener('click', () => current() && showFrame(estimateTime(current())));
  $('frame-back').addEventListener('click', () => app.player && showFrame(Math.max(0, app.player.currentTime - 1)));
  $('frame-fwd').addEventListener('click', () => app.player && showFrame(app.player.currentTime + 1));
  $('frame-play-line').addEventListener('click', playLine);
  $('manual-add').addEventListener('click', () => {
    const flag = addManualFlag(app.project, $('manual-line').value);
    app.changed('manual');
    select(flags().indexOf(flag));
    app.announce(`Unclear moment added to line ${lineNo(cueOf(flag))}. Type what the listener should know.`);
    $('clar-text').focus();
  });
  $('flag-remove').addEventListener('click', () => {
    const flag = current();
    if (!flag) return;
    removeFlag(app.project, flag.id);
    app.changed('remove');
    select(index);
    app.announce('Unclear moment removed.');
    $('flag-heading').focus();
  });
  $('clear-all').addEventListener('click', () => {
    if (!confirm('Clear every explanation and every skipped moment in this lecture? This cannot be undone.')) return;
    app.project.clar = {};
    app.changed('clear');
    select(0);
    app.announce('All explanations cleared.');
  });
  app.on('change', (reason) => { if (reason === 'project') index = 0; });
}

export function enter() {
  app.captionMode = 'original';
  app.renderCaption();
  if (!app.project) return;
  select(index, { moveFrame: false });
  // Show the flagged frame once the player can seek.
  if (current() && app.player) {
    const t = estimateTime(current());
    if (!app.player.duration) {
      const off = app.player.on('ready', () => { off(); if (app.route === 'repair') showFrame(t); });
    } else showFrame(t);
  }
}

export function leave() { stopWatching(); app.player?.pause(); }
