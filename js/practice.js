// Practice problems of the form a·x + b = c, checked by substitution. Pure functions.

export const PROBLEMS = [
  { a: 4, b: -3, c: 17 },
  { a: 2, b: 7, c: 15 },
  { a: 5, b: -10, c: 20 },
];

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
const say = (n) => (n >= 0 && n <= 20 ? WORDS[n] : String(n));

export const solve = ({ a, b, c }) => (c - b) / a;

/** "4x − 3 = 17", using a real minus sign. */
export function equationText({ a, b, c }) {
  return `${a}x ${b < 0 ? '−' : '+'} ${Math.abs(b)} = ${c}`;
}

/** Words for screen readers that might read "4x" oddly: "four x minus three equals seventeen". */
export function equationSpoken({ a, b, c }) {
  return `${say(a)} x ${b < 0 ? 'minus' : 'plus'} ${say(Math.abs(b))} equals ${say(c)}`;
}

/** Accept "5", "x=5", "x = 5", "5.0", "10/2", "-3", "−3". Returns a number or null. */
export function parseAnswer(input) {
  let s = String(input || '').trim().toLowerCase().replace(/−/g, '-').replace(/\s+/g, '');
  s = s.replace(/^x=/, '');
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  const m = s.match(/^(-?\d+)\/(-?\d+)$/);
  if (m && Number(m[2]) !== 0) return Number(m[1]) / Number(m[2]);
  return null;
}

export function workedSteps(p) {
  const { a, b, c } = p;
  const rhs = c - b;
  return [
    b < 0
      ? `Move the minus ${Math.abs(b)} to the right side. It flips to plus ${Math.abs(b)}: ${a}x = ${c} + ${Math.abs(b)}.`
      : `Move the plus ${b} to the right side. It flips to minus ${b}: ${a}x = ${c} − ${b}.`,
    `Work out the right side: ${a}x = ${rhs}.`,
    `Divide both sides by ${a}: x = ${rhs} ÷ ${a} = ${solve(p)}.`,
    `Check: ${a} times ${solve(p)} is ${a * solve(p)}, ${b < 0 ? 'minus' : 'plus'} ${Math.abs(b)} is ${c}.`,
  ];
}

/**
 * @returns {{correct:boolean, message:string}}
 */
export function checkAnswer(p, input) {
  const x = parseAnswer(input);
  if (x === null) return { correct: false, message: 'Type a number, for example 3 or x = 3.' };
  const expected = solve(p);
  if (Math.abs(x - expected) < 1e-9) {
    return { correct: true, message: `Correct: x = ${expected}. Check: ${p.a} times ${expected}, ${p.b < 0 ? 'minus' : 'plus'} ${Math.abs(p.b)}, is ${p.c}.` };
  }
  const got = p.a * x + p.b;
  const tidy = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(2));
  return {
    correct: false,
    message: `Not yet. If x were ${tidy(x)}, the left side would be ${tidy(got)}, not ${p.c}. Hint: first move the ${tidy(Math.abs(p.b))} to the other side.`,
  };
}

// ---------- which practice to show ----------

/** The sample lecture (or no lecture) gets the algebra problems. Any other lecture gets recall questions. */
export function isSampleProject(project) {
  return !project || project.source?.type === 'sample';
}

export function practiceMode(project) {
  return isSampleProject(project) ? 'sample' : 'lecture';
}

/** Identifies a lecture, so the view can reset the solved set when a different one is loaded. */
export function lectureKey(project) {
  if (!project) return 'none';
  const first = project.cues?.[0];
  return [project.source?.type, project.title, project.subtitleName, project.cues?.length, first?.text].join('|');
}

// ---------- recall questions from the helper's explanations ----------

/** seconds → "2:13" or "1:02:05". */
export function clockText(seconds) {
  const t = Math.max(0, Math.floor(seconds));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = String(t % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/**
 * One question per unclear moment that has an explanation, in timeline order.
 * Skipped moments and moments with no explanation yet are left out.
 * @returns {{id:string, flagId:string, time:number, timeText:string, quote:string, phrase:string, prompt:string, answer:string}[]}
 */
export function recallQuestions(project) {
  if (!project) return [];
  const cues = project.cues || [];
  const clar = project.clar || {};
  const order = new Map(cues.map((c, i) => [c.id, i]));
  const byId = new Map(cues.map((c) => [c.id, c]));
  return (project.flags || [])
    .filter((f) => byId.has(f.cueId) && clar[f.id]?.status === 'clarified' && String(clar[f.id].text || '').trim())
    .sort((a, b) => order.get(a.cueId) - order.get(b.cueId) || a.charStart - b.charStart)
    .map((f) => {
      const cue = byId.get(f.cueId);
      const phrase = String(f.phrase || '').trim();
      return {
        id: `q-${f.id}`,
        flagId: f.id,
        time: cue.start,
        timeText: clockText(cue.start),
        quote: cue.text,
        phrase,
        prompt: phrase ? `What did “${phrase}” mean here?` : 'What was the speaker pointing at here?',
        answer: clar[f.id].text.trim(),
      };
    });
}

const STOP = new Set(('the a an and or of to in on at by for with from into onto is are was were be been it its this that these those there here '
  + 'what which who then than so as up out over under now we you they he she i my your our their them his her just also very can will').split(' '));

/** Words that carry meaning: numbers of any length, other words of 3+ letters that are not filler. */
export function keywords(text) {
  const words = String(text || '').toLowerCase().replace(/−/g, '-').match(/[a-z0-9]+/g) || [];
  const out = [];
  for (const w of words) {
    if (STOP.has(w)) continue;
    if (!/^\d+$/.test(w) && w.length < 3) continue;
    if (!out.includes(w)) out.push(w);
  }
  return out;
}

const stem = (w) => w.replace(/(ing|ed|es|s)$/, '');

/**
 * Lenient self-check. Free text can't be marked for sure, so this only says "looks right"
 * when at least half of the helper's key words (and at least one) appear in the answer.
 * @returns {{status:'empty'|'match'|'compare', message:string}}
 */
export function checkRecall(question, input) {
  if (!String(input || '').trim()) return { status: 'empty', message: 'Type what you think the speaker meant, then check.' };
  const mine = keywords(input);
  const key = keywords(question.answer);
  const have = new Set(mine.map(stem));
  const hits = key.filter((w) => have.has(stem(w))).length;
  if (key.length && hits >= Math.max(1, Math.ceil(key.length / 2))) {
    return { status: 'match', message: `Looks right. The helper wrote: ${question.answer}` };
  }
  return { status: 'compare', message: `Compare with the helper’s answer: ${question.answer}` };
}
