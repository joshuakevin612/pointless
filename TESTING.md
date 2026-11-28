# Testing

This file separates three things:

- what automated tests check
- what was checked by driving the app in a browser during development
- what still needs a person, especially screen reader users

Please don't merge these columns when writing the submission.

## 1. Automated unit tests: `npm test`

110 tests, all passing (Node 24, 2026-11-28).

| Area | What is checked |
|---|---|
| Subtitles | SRT and VTT parsing: BOM, CRLF, missing index numbers, markup, NOTE/STYLE blocks, cue settings, bad timings, sorting; VTT writer round-trip |
| Detector | 44-sentence table of expected flags (rules R1-R3, existential "there", conjunction "that", merges); stable ids; rule labels |
| Scheduler | One pause per explained line, text order, skipped/blank ignored, pauses once, seeking back re-arms, seeking forward skips, end-of-media case |
| Export | Insertion positions, punctuation kept, manual flags, valid VTT, transcript header and timestamps |
| Project | Manual flags, removal, counts, import validation and error messages |
| Practice | Answer parsing (`x = 5`, `10/2`, `−3`), substitution feedback, spoken equation text |
| YouTube links | watch, youtu.be, shorts, embed and mobile links; rejects other sites |
| Automatic captions | Whisper segments to subtitle lines: cue shape and ids, dropping [BLANK_AUDIO]/(music)/♪, fixing missing and overlapping times, sorting, repeats, splitting long lines at sentence ends with time shared by characters (max 84 characters), round trip through the detector and VTT writer; cutting audio at quiet points into windows of at most 30 s; silence check; plain error messages |
| YouTube transcripts | Pasted transcript: times on their own line or before the words, hours, headings before the first time, spoken-time labels, [Music] notes, same-time lines merged, no stretching over long silences, pasted SRT accepted, plain error for text with no times, lower-case auto captions still flagged |
| Live captions timeline | 0.25 s blocks tagged with the player's clock: windows of at most 30 s with correct start times; pause ends a window; ads/buffering (clock stands still) dropped; seeks start a new window; drift past 1 s starts a new window; leftovers under 0.3 s not sent |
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
| Automatic captions, WebGPU: a 16 s English WAV made with Windows text-to-speech ("Now take this, and move it over there…") was put in the file input by script and "Make captions from the video" pressed (the button before "Add lecture" did both). All 5 lines came out word for word with sensible times; 4 unclear moments found ("this", "over there", "like this", "right here") | Pass |
| Automatic captions, WASM (CPU) model: same audio, run directly. Same text ("3" instead of "three"), about 80 MB download, 3.8 s for 16 s of audio | Pass |
| After captions: project created, note "made automatically, some words may be wrong" shown, focus moves to "Current lecture", the .vtt download is valid, the Explain step works with the audio file in the player | Pass |
| Announcements while making captions: one per stage, then at most every quarter (checked by recording the live region) | Pass |
| Cancel stops the job, says "Stopped making captions" and returns focus to the button; a file that is not audio gives a plain error; no file chosen moves focus to the file field; YouTube choice hides the caption maker | Pass |
| YouTube link with a pasted transcript (set by script): the paste box shows only for YouTube; submitting with nothing gives a plain error and focuses the box; a pasted transcript with spoken-time labels makes 3 lines and 4 unclear moments and goes to Explain; no horizontal scroll at 320 px | Pass |
| Live captions, pipeline: the sharing box replaced by a stream carrying a 14 s Windows text-to-speech WAV, with a player clock 100 s ahead. WebGPU model; 4 lines word for word, first line starting at 100 s | Pass |
| Live captions, Load page: real YouTube player in the panel, shared sound faked as above. Video starts once sharing begins; progress says "Listening. 3 seconds of 22 minutes heard."; Finish makes a YouTube project with 4 lines and 4 unclear moments, the "made automatically" note, focus on "Current lecture" | Pass |
| Live captions, errors: no link (focus to link field), sharing cancelled, shared without sound, Cancel while listening (says "Stopped making captions", focus back to the button, player removed); no horizontal scroll at 320 px with the panel open | Pass |
| Load form, Whisper first: "Add lecture" with only a WAV file listens and makes the lecture (2 lines word for word, 3 unclear moments, focus to "Current lecture", form re-enabled); with a YouTube link listens while it plays (sharing faked) and makes a YouTube lecture; a subtitle file in the "Already have a subtitle file?" dropdown is used instead of listening; "No video" opens the dropdown and asks for a subtitle file; no file chosen focuses the file field; dropdown arrow shown; no horizontal scroll at 320 px with the dropdown and progress open | Pass |
| Caption maker at 320 px wide (no horizontal scroll) and in dark theme | Pass |
| Layout pass (spacing and type scale, reading width, web font): screenshots of all 5 steps and the About page at 1440, 1280 and 320 px, light and dark theme; Atkinson Hyperlegible Next loads in the app; no horizontal scroll at 320 px on all 5 steps; h1 focus ring hugs the title | Pass, after fixing About's main padding (a `.wrap` rule was overriding it) |
| **Bug found and fixed:** the pause loop used `requestAnimationFrame`, which stops in hidden tabs, so pauses were missed. Now uses a 40 ms timer. | Fixed |

Not yet checked in a browser: Firefox, Safari, a real local video file (only the
subtitles-only and YouTube players and a WAV audio file were driven), downloads opening correctly, and the
light theme's contrast measured with a tool. Automatic captions not yet checked: a real
lecture recording (long, noisy, with maths), an hour-long file (time and memory), the
first model download on a slow connection, being offline the first time, and choosing the
file with the real file picker (the test file was set by script). Pasted YouTube transcripts not yet checked: a real copy from youtube.com (the exact text YouTube copies changes over time), and pasting with a screen reader. Live captions not yet checked: the real Chrome/Edge sharing box (it was replaced by script), a long lecture (memory, the model keeping up on a CPU-only laptop), YouTube ads, switching to other tabs while it listens, the "no sound is coming through" warning, stopping sharing from the browser's own bar, and using it with a screen reader.

## 3. Needs a person: please fill in

Record who tested, with what, and what happened, including failures. If a
blind or low-vision learner tests it, ask their permission before quoting them.

| Date | Tester (role, not name unless agreed) | Setup | Task | What happened | Fix / follow-up |
|---|---|---|---|---|---|
| | | NVDA + Firefox/Chrome, Windows | Follow the sample in screen-reader mode, then do Practice with the sample | | |
| | | Narrator + Edge | Same | | |
| | | VoiceOver + Safari, macOS/iOS | Same | | |
| | | Keyboard only, no mouse | Add own files, explain 3 unclear moments, save and share | | |
| | | Browser zoom 200% at 1280 px | All views | | |
| | | Windows High Contrast / forced colours | All views | | |
| | | A sighted helper who hasn't seen the app | Explain the sample from blank | Time taken: | |
| | | NVDA or VoiceOver, a real lecture video, no subtitle file | Add lecture with only a video: are the progress announcements useful and not too chatty? How many caption mistakes needed fixing? | | |

Questions worth asking a learner:

1. After the sample in Original mode, could you say where the 5 went? And in With explanations mode?
2. Did the pauses come at useful moments, or too late?
3. Which delivery mode did you prefer, and did anything talk over your screen reader?
4. Could you solve the practice problems?
