// Practice view: the follow-up learning task. Solve equations like the worked example.
import { PROBLEMS, equationText, equationSpoken, checkAnswer, workedSteps } from '../practice.js';

let app;
const solved = new Set();

function render() {
  const list = app.$('practice-list');
  list.replaceChildren();
  const score = document.createElement('p');
  score.className = 'progress';
  score.id = 'practice-score';
  list.append(score);

  PROBLEMS.forEach((p, i) => {
    const n = i + 1;
    const card = document.createElement('section');
    card.className = 'card problem';
    card.setAttribute('aria-labelledby', `prob-h-${n}`);
    card.innerHTML = `
      <h2 id="prob-h-${n}">Problem ${n}</h2>
      <p class="equation"></p>
      <p class="hint">Said aloud: <span class="spoken"></span>.</p>
      <form class="answer-row" novalidate>
        <div class="field"><label for="ans-${n}">x =</label><input id="ans-${n}" type="text" inputmode="decimal" autocomplete="off" aria-describedby="fb-${n}"></div>
        <button type="submit" class="button-primary">Check answer</button>
      </form>
      <p id="fb-${n}" class="feedback" role="status"></p>
      <details><summary>Show the worked steps</summary><ol class="steps-list"></ol></details>`;
    card.querySelector('.equation').textContent = equationText(p);
    card.querySelector('.spoken').textContent = equationSpoken(p);
    const ol = card.querySelector('.steps-list');
    for (const s of workedSteps(p)) { const li = document.createElement('li'); li.textContent = s; ol.append(li); }
    card.querySelector('form').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = card.querySelector('input');
      const r = checkAnswer(p, input.value);
      const fb = card.querySelector('.feedback');
      fb.textContent = r.message;
      fb.className = `feedback ${r.correct ? 'right' : 'wrong'}`;
      if (r.correct) solved.add(i); else solved.delete(i);
      updateScore();
    });
    list.append(card);
  });
  updateScore();
}

function updateScore() {
  app.$('practice-score').textContent = `Solved: ${solved.size} of ${PROBLEMS.length}.`;
}

export function init(a) { app = a; render(); }
export function enter() {}
