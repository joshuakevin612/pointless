// Export view: download the repaired transcript, repaired VTT and the project file.
import { buildTranscript, buildRepairedVTT, repairSegments } from '../export.js';
import { counts } from '../project.js';
import { formatTime } from '../subtitles.js';

let app;
let $;

export function safeName(s) {
  return (s || 'lecture').replace(/[^A-Za-z0-9 _-]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'lecture';
}

export function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  app.announce(`Downloaded ${name}.`);
}

function render() {
  const p = app.project;
  if (!p) return;
  const n = counts(p);
  const s = (k, word) => `${k} ${word}${k === 1 ? '' : 's'}`;
  $('export-summary').textContent = `"${p.title}": ${s(n.clarified, 'explanation')} written, ${n.dismissed} skipped, ${n.pending} not done yet.`;
  const ol = $('transcript-preview');
  ol.replaceChildren();
  for (const c of p.cues) {
    const li = document.createElement('li');
    const ts = document.createElement('span');
    ts.className = 'ts';
    ts.textContent = `${formatTime(c.start).slice(0, 8)} `;
    li.append(ts);
    for (const s of repairSegments(c, p.flags, p.clar)) {
      if (s.added) {
        const m = document.createElement('span');
        m.className = 'added';
        m.textContent = s.text;
        li.append(m);
      } else li.append(s.text);
    }
    ol.append(li);
  }
}

export function init(a) {
  app = a; $ = a.$;
  const base = () => safeName(app.project?.title);
  $('dl-transcript').addEventListener('click', () => download(`${base()}-explained.txt`, buildTranscript(app.project), 'text/plain;charset=utf-8'));
  $('dl-vtt').addEventListener('click', () => download(`${base()}-explained.vtt`, buildRepairedVTT(app.project.cues, app.project.flags, app.project.clar), 'text/vtt;charset=utf-8'));
  $('dl-project').addEventListener('click', () => download(`${base()}.pointless.json`, JSON.stringify(app.project, null, 2), 'application/json'));
  app.on('change', () => { if (app.route === 'export') render(); });
}

export function enter() { render(); }
