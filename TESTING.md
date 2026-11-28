# Testing

This file separates three things:

- what automated tests check
- what was checked by driving the app in a browser during development
- what still needs a person, especially screen reader users

Please don't merge these columns when writing the submission.

## 1. Automated unit tests: `npm test`

75 tests, all passing (Node 24, 2026-11-28).

| Area | What is checked |
|---|---|
| Subtitles | SRT and VTT parsing: BOM, CRLF, missing index numbers, markup, NOTE/STYLE blocks, cue settings, bad timings, sorting; VTT writer round-trip |
| Detector | 44-sentence table of expected flags (rules R1-R3, existential "there", conjunction "that", merges); stable ids; rule labels |
| Scheduler | One pause per explained line, text order, skipped/blank ignored, pauses once, seeking back re-arms, seeking forward skips, end-of-media case |
| Export | Insertion positions, punctuation kept, manual flags, valid VTT, transcript header and timestamps |
| Project | Manual flags, removal, counts, import validation and error messages |
| Practice | Answer parsing (`x = 5`, `10/2`, `−3`), substitution feedback, spoken equation text |
| YouTube links | watch, youtu.be, shorts, embed and mobile links; rejects other sites |
| Sample | The detector's flags on the sample match the shipped example clarifications (15 flags + 1 manual, 10 pause points) |

## 2. Checked in a browser during development (Chromium, built-in app browser)

| Check | Result |
|---|---|
| Sample loads (subtitles only, as no video recorded yet) | Pass |
| "With explanations" mode pauses at the end of line 2 with the right text | Pass |
| Line with two explanations speaks both, in order | Pass |
| Seeking forward over a line skips its pause; seeking back re-arms it | Pass |
| Original mode plays through with no pauses | Pass |
| Screen-reader mode moves focus to the explanation, Resume returns focus to Play | Pass |
| Browser speech mode speaks, then auto-resumes | Pass |
| Explain step: Ctrl+Enter saves and moves to the next unclear moment still to do; empty save is refused with an announcement; skip works | Pass |
| Status changes go to the live region (checked by reading the region's text) | Pass |
| Own subtitle file, no video: adds the lecture and finds unclear moments | Pass |
| Bad subtitle file and bad YouTube link show clear inline errors, focus moves to the field | Pass |
| YouTube link: embeds from youtube-nocookie, iframe titled, play/pause and time tracking work | Pass |
| Practice: wrong answer gets substitution feedback, right answer counted | Pass |
| No horizontal scroll at 320 px wide on all 5 steps (equivalent to 400% zoom at 1280 px) | Pass, after fixing a fieldset overflow |
| Visible focus ring on buttons in dark theme | Pass |
| **Bug found and fixed:** the pause loop used `requestAnimationFrame`, which stops in hidden tabs, so pauses were missed. Now uses a 40 ms timer. | Fixed |

Not yet checked in a browser: Firefox, Safari, a real local video file (only the
subtitles-only and YouTube players were driven), downloads opening correctly, and the
light theme's contrast measured with a tool.

## 3. Needs a person: please fill in

Record who tested, with what, and what happened, including failures. If a
blind or low-vision learner tests it, ask their permission before quoting them.

| Date | Tester (role, not name unless agreed) | Setup | Task | What happened | Fix / follow-up |
|---|---|---|---|---|---|
| | | NVDA + Firefox/Chrome, Windows | Follow the sample in screen-reader mode, then do Practice (sample lecture) | | |
| | | Narrator + Edge | Same | | |
| | | VoiceOver + Safari, macOS/iOS | Same | | |
| | | Keyboard only, no mouse | Add own files, explain 3 unclear moments, save and share | | |
| | | Browser zoom 200% at 1280 px | All views | | |
| | | Windows High Contrast / forced colours | All views | | |
| | | A sighted helper who hasn't seen the app | Explain the sample from blank | Time taken: | |

Questions worth asking a learner:

1. After the sample in Original mode, could you say where the 5 went? And in With explanations mode?
2. Did the pauses come at useful moments, or too late?
3. Which delivery mode did you prefer, and did anything talk over your screen reader?
4. Could you solve the practice problems?
