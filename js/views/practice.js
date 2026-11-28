// Practice view: the follow-up learning task.
// Sample lecture (or no lecture): solve equations like the worked example.
// Any other lecture: recall questions built from the helper's explanations.
import {
  PROBLEMS, equationText, equationSpoken, checkAnswer, workedSteps,
  practiceMode, lectureKey, recallQuestions, checkRecall,
} from '../practice.js';

let app;
const solved = new Set();
let shownKey = null; // lecture the solved set belongs to
let shownSig = null; // what is on screen now, so edits elsewhere don't wipe typed answers
let total = 0;

const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

function signature() {
  const p = app.project;
  const mode = practiceMode(p);
  if (mode === 'sample') return `sample|${lectureKey(p)}`;
  const qs = recallQuestions(p).map((q) => `${q.flagId}=${q.answer}`);
  return `lecture|${lectureKey(p)}|${p.flags.length}|${qs.join('\n')}`;
}

function render() {
  const p = app.project;
  const key = lectureKey(p);
  if (key !== shownKey) { solved.clear(); shownKey = key; }
  shownSig = signature();

  const list = app.$('practice-list');
  list.replaceChildren();
  if (practiceMode(p) === 'sample') renderSample(list);
  else renderLecture(list, p);
}

// ---------- sample: equations ----------
function renderSample(list) {
  const lead = el('p', 'practice-lead');
  lead.textContent = app.project
    ? 'These problems go with the sample lecture. '
    : 'No lecture is loaded, so these problems go with the sample lecture. ';
  lead.append('The sample solved 3x + 5 = 20: move the 5 to the other side, then divide by 3. Solve these the same way and type the value of x.');
  list.append(lead, scoreLine());
  total = PROBLEMS.length;

  PROBLEMS.forEach((prob, i) => {
    const n = i + 1;
    const id = `p${i}`;
    const card = el('section', 'card problem');
    card.setAttribute('aria-labelledby', `prob-h-${n}`);
    const h = el('h2', '', `Problem ${n}`);
    h.id = `prob-h-${n}`;
    const eq = el('p', 'equation', equationText(prob));
    const hint = el('p', 'hint', 'Said aloud: ');
    hint.append(el('span', 'spoken', equationSpoken(prob)), '.');

    const form = el('form', 'answer-row');
    form.noValidate = true;
    const field = el('div', 'field');
    const label = el('label', '', 'x =');
    label.htmlFor = `ans-${n}`;
    const input = el('input');
    Object.assign(input, { id: `ans-${n}`, type: 'text', inputMode: 'decimal', autocomplete: 'off' });
    input.setAttribute('aria-describedby', `fb-${n}`);
    field.append(label, input);
    const btn = el('button', 'button-primary', 'Check answer');
    btn.type = 'submit';
    form.append(field, btn);

    const fb = el('p', 'feedback');
    fb.id = `fb-${n}`;
    fb.setAttribute('role', 'status');

    const details = el('details');
    const ol = el('ol', 'steps-list');
    for (const s of workedSteps(prob)) ol.append(el('li', '', s));
    details.append(el('summary', '', 'Show the worked steps'), ol);

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const r = checkAnswer(prob, input.value);
      fb.textContent = r.message;
      fb.className = `feedback ${r.correct ? 'right' : 'wrong'}`;
      if (r.correct) solved.add(id); else solved.delete(id);
      updateScore();
    });
    card.append(h, eq, hint, form, fb, details);
    list.append(card);
  });
  updateScore();
}

// ---------- any other lecture: recall questions ----------
function renderLecture(list, p) {
  const qs = recallQuestions(p);
  total = qs.length;
  for (const id of [...solved]) if (!qs.some((q) => q.id === id)) solved.delete(id);

  if (!qs.length) {
    const card = el('div', 'card');
    const msg = el('p');
    if (!p.flags.length) {
      msg.append(`No unclear moments were found in “${p.title}”, so there are no questions yet. If the speaker points at something the app missed, the helper can add it on the `);
    } else {
      msg.append(`There are no questions for “${p.title}” yet. The helper needs to explain the unclear moments first, on the `);
    }
    const a = el('a', '', 'Explain the unclear moments');
    a.href = '#repair';
    msg.append(a, ' page.');
    card.append(msg);
    list.append(card);
    return;
  }

  const lead = el('p', 'practice-lead', `These questions come from “${p.title}”. Each one is a moment where the speaker pointed at something. Type what you think they meant, then check it against the helper’s explanation.`);
  list.append(lead, scoreLine());

  qs.forEach((q, i) => {
    const n = i + 1;
    const card = el('section', 'card problem recall');
    card.setAttribute('aria-labelledby', `rq-h-${n}`);
    const h = el('h2', '', `Question ${n}`);
    h.id = `rq-h-${n}`;
    const said = el('p', '', `At ${q.timeText} the speaker said:`);
    const quote = el('blockquote', 'said-quote', q.quote);
    const ask = el('p', 'recall-prompt');
    ask.append(el('strong', '', q.prompt));

    const form = el('form');
    form.noValidate = true;
    const field = el('div', 'field');
    const label = el('label', '', 'Your answer');
    label.htmlFor = `rq-ans-${n}`;
    const input = el('input');
    Object.assign(input, { id: `rq-ans-${n}`, type: 'text', autocomplete: 'off' });
    input.setAttribute('aria-describedby', `rq-fb-${n}`);
    field.append(label, input);
    const row = el('p');
    const btn = el('button', 'button-primary', 'Check answer');
    btn.type = 'submit';
    row.append(btn);
    form.append(field, row);

    const fb = el('p', 'feedback');
    fb.id = `rq-fb-${n}`;
    fb.setAttribute('role', 'status');

    const same = el('button', '', 'My answer means the same');
    same.type = 'button';
    const sameRow = el('p');
    sameRow.append(same);
    sameRow.hidden = true;

    const details = el('details');
    details.append(el('summary', '', 'Show the helper’s answer'), el('p', '', q.answer));

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const r = checkRecall(q, input.value);
      fb.textContent = r.message;
      fb.className = `feedback ${r.status === 'match' ? 'right' : r.status === 'empty' ? 'wrong' : ''}`.trim();
      sameRow.hidden = r.status !== 'compare';
      if (r.status === 'match') solved.add(q.id); else solved.delete(q.id);
      updateScore();
    });
    same.addEventListener('click', () => {
      solved.add(q.id);
      sameRow.hidden = true;
      fb.textContent = `Marked as right. The helper wrote: ${q.answer}`;
      fb.className = 'feedback right';
      updateScore();
      input.focus();
    });

    card.append(h, said, quote, ask, form, fb, sameRow, details);
    list.append(card);
  });
  updateScore();
}

function scoreLine() {
  const score = el('p', 'progress');
  score.id = 'practice-score';
  return score;
}

function updateScore() {
  const s = app.$('practice-score');
  if (s) s.textContent = `Solved: ${solved.size} of ${total}.`;
}

export function init(a) {
  app = a;
  render();
  // Re-render when the lecture or its explanations change, but only while Practice is showing
  // (otherwise on the next visit), and only if the questions really changed.
  app.on('change', () => { if (app.route === 'practice' && signature() !== shownSig) render(); });
}

export function enter() { if (signature() !== shownSig) render(); }
