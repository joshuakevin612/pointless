// Rule-based detection of "pointing" language: words that only make sense if you
// can see what the speaker is pointing at. No AI model: the same input always gives
// the same flags, and every flag records which rule fired so a helper can see why.

/** R1: phrases that are always flagged. */
export const POINTING_PHRASES = [
  'over here', 'over there', 'right here', 'right there', 'up here', 'up there',
  'down here', 'down there', 'in here', 'out here', 'like this', 'like that', 'like so',
  'this one', 'that one', 'these ones', 'those ones', 'this guy', 'that guy',
  'these guys', 'those guys', 'this thing', 'that thing', 'this bit', 'that bit',
  'this part', 'that part', 'this side', 'that side', 'this way', 'that way',
];

/** R2 exception: "there" followed by one of these is existential ("there is a rule"), not pointing. */
export const EXISTENTIAL_NEXT = [
  'is', 'are', 'was', 'were', 'will', 'be', 'isn\'t', 'aren\'t', 'wasn\'t', 'weren\'t',
  'must', 'might', 'may', 'could', 'should', 'would', 'has', 'have', 'had', 'seems',
  'seem', 'exists', 'exist', 'you', 'we',
];

/** R2 exception: these contracted forms are existential. */
export const EXISTENTIAL_FORMS = ['there\'s', 'there\'re', 'there\'ll', 'there\'d'];

/** R3: this/that/these/those followed by one of these words is flagged. */
export const VAGUE_NOUNS = [
  'one', 'ones', 'guy', 'guys', 'thing', 'things', 'term', 'terms', 'number', 'numbers',
  'value', 'values', 'side', 'sides', 'bit', 'bits', 'piece', 'pieces', 'part', 'parts',
  'stuff', 'line', 'bracket', 'brackets', 'sign', 'symbol', 'box', 'arrow', 'spot',
];

export const ACTION_VERBS = [
  'goes', 'go', 'becomes', 'become', 'cancels', 'cancel', 'moves', 'move', 'comes',
  'come', 'gets', 'get', 'turns', 'turn', 'stays', 'stay', 'leaves', 'disappears',
  'equals', 'gives', 'give', 'works', 'is', 'are', 'was', 'were', 'will', 'can', 'here',
  'there', 'over', 'up', 'down', 'and', 'with', 'from', 'to', 'into', 'onto', 'by',
];

/** R3 exception: "that" followed by these starts a clause ("so that we", "notice that the"). */
export const CLAUSE_STARTERS = [
  'we', 'you', 'i', 'it', 'they', 'he', 'she', 'the', 'a', 'an', 'our', 'your', 'if',
  'when', 'x', 'y', 'all', 'every', 'each', 'there', 'this', 'these', 'those',
];

/** R3 exception: "that" after these words is a conjunction ("notice that ..."). */
export const CONJUNCTION_BEFORE = [
  'so', 'such', 'now', 'than', 'notice', 'say', 'says', 'know', 'see', 'remember',
  'means', 'mean', 'think', 'given', 'show', 'shows', 'check', 'sure', 'note', 'is',
  'means', 'prove', 'hope', 'find', 'found', 'realise', 'realize',
];

/** R3 exception: "this is called", "that is why", "this is a ..." are explanations, not pointing. */
export const IS_EXPLAIN_NEXT = ['called', 'known', 'why', 'how', 'what', 'because', 'a', 'an', 'the', 'just', 'it'];

/** R3 for contractions "that's": flagged unless followed by one of these. */
export const THATS_SAFE_NEXT = [
  'why', 'how', 'because', 'what', 'it', 'all', 'right', 'true', 'correct', 'fine',
  'okay', 'ok', 'called', 'the', 'a', 'an', 'just', 'when', 'where', 'great', 'good',
];

const DETERMINERS = ['this', 'that', 'these', 'those'];
const CONTRACTIONS = ['that\'s', 'this\'s'];

/** Split text into lowercase word tokens with character offsets. */
export function tokenize(text) {
  const tokens = [];
  const re = /[A-Za-z]+(?:['’][A-Za-z]+)?/g;
  let m;
  while ((m = re.exec(text))) {
    tokens.push({ word: m[0].toLowerCase().replace('’', '\''), start: m.index, end: m.index + m[0].length });
  }
  return tokens;
}

/** True when only spaces sit between offset a and b, i.e. the next token is directly after. */
function onlySpaceBetween(text, a, b) {
  return /^\s*$/.test(text.slice(a, b));
}

function findPhraseSpans(text, tokens) {
  const spans = [];
  for (const phrase of POINTING_PHRASES) {
    const parts = phrase.split(' ');
    for (let i = 0; i + parts.length <= tokens.length; i++) {
      let ok = true;
      for (let j = 0; j < parts.length; j++) {
        if (tokens[i + j].word !== parts[j]) { ok = false; break; }
        if (j > 0 && !onlySpaceBetween(text, tokens[i + j - 1].end, tokens[i + j].start)) { ok = false; break; }
      }
      if (ok) spans.push({ start: tokens[i].start, end: tokens[i + parts.length - 1].end, rule: 'R1' });
    }
  }
  return spans;
}

const inside = (spans, tok) => spans.some((s) => tok.start >= s.start && tok.end <= s.end);

/**
 * Find pointing phrases in one line of text.
 * @returns {{start:number,end:number,rules:string[]}[]}
 */
export function detectInText(text) {
  const tokens = tokenize(text);
  const spans = findPhraseSpans(text, tokens);

  tokens.forEach((tok, i) => {
    if (inside(spans, tok)) return;
    const next = tokens[i + 1];
    // Is the next word directly after this one, with no punctuation in between?
    const nextAdjacent = next && onlySpaceBetween(text, tok.end, next.start);
    const prev = tokens[i - 1];
    const prevAdjacent = prev && onlySpaceBetween(text, prev.end, tok.start);

    // R2: bare here / there
    if (tok.word === 'here' || tok.word === 'there') {
      if (tok.word === 'there' && nextAdjacent && EXISTENTIAL_NEXT.includes(next.word)) return;
      spans.push({ start: tok.start, end: tok.end, rule: 'R2' });
      return;
    }
    if (EXISTENTIAL_FORMS.includes(tok.word)) return;

    // R3: that's / this's
    if (CONTRACTIONS.includes(tok.word)) {
      if (nextAdjacent && THATS_SAFE_NEXT.includes(next.word)) return;
      spans.push({ start: tok.start, end: tok.end, rule: 'R3' });
      return;
    }

    // R3: this / that / these / those
    if (DETERMINERS.includes(tok.word)) {
      if (tok.word === 'that') {
        if (prevAdjacent && CONJUNCTION_BEFORE.includes(prev.word)) return;
        if (nextAdjacent && CLAUSE_STARTERS.includes(next.word)) return;
      }
      if (!nextAdjacent) { // end of line, or followed by punctuation: "and that cancels." / "take this,"
        spans.push({ start: tok.start, end: tok.end, rule: 'R3' });
        return;
      }
      if (next.word === 'is' || next.word === 'was') {
        const after = tokens[i + 2];
        if (after && onlySpaceBetween(text, next.end, after.start) && IS_EXPLAIN_NEXT.includes(after.word)) return;
      }
      if (VAGUE_NOUNS.includes(next.word)) {
        spans.push({ start: tok.start, end: next.end, rule: 'R3' });
        return;
      }
      if (ACTION_VERBS.includes(next.word)) {
        spans.push({ start: tok.start, end: tok.end, rule: 'R3' });
      }
    }
  });

  return mergeSpans(text, spans);
}

/** Merge spans that overlap or touch with only spaces between ("this one over here"). */
export function mergeSpans(text, spans) {
  const sorted = [...spans].sort((a, b) => a.start - b.start || b.end - a.end);
  const out = [];
  for (const s of sorted) {
    const last = out[out.length - 1];
    if (last && (s.start <= last.end || onlySpaceBetween(text, last.end, s.start))) {
      last.end = Math.max(last.end, s.end);
      if (!last.rules.includes(s.rule)) last.rules.push(s.rule);
    } else {
      out.push({ start: s.start, end: s.end, rules: [s.rule] });
    }
  }
  return out;
}

/**
 * Flag every cue.
 * @param {{id:string,text:string}[]} cues
 * @returns {{id:string,cueId:string,charStart:number,charEnd:number,phrase:string,rules:string[]}[]}
 */
export function detect(cues) {
  const flags = [];
  for (const cue of cues) {
    for (const span of detectInText(cue.text)) {
      flags.push({
        id: `${cue.id}:${span.start}`,
        cueId: cue.id,
        charStart: span.start,
        charEnd: span.end,
        phrase: cue.text.slice(span.start, span.end),
        rules: span.rules,
      });
    }
  }
  return flags;
}

export const RULE_LABELS = {
  R1: 'pointing phrase',
  R2: '"here" or "there" with no place named',
  R3: '"this", "that", "these" or "those" with no thing named',
  manual: 'added by the helper',
};

export function describeRules(rules) {
  return rules.map((r) => RULE_LABELS[r] || r).join('; ');
}
