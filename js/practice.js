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
