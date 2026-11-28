# Pointless

**Repairs lectures that only make sense if you can see them.**

A lecturer says *"take this, move it over there, and that cancels."* A blind or
low-vision student hears every word but can't tell what "this", "there" or "that"
mean. Captions don't help, because they repeat the same vague words.

Pointless finds those moments in a lecture's subtitles (a subtitle file, or captions it
makes itself from a video file). A sighted helper (a
teacher or classmate) writes a few words for each one, such as "the plus 5" or "to
the right side". When the student plays the lecture, it pauses at the end of each
of those lines, reads out the explanation, and carries on.

## The learning task

Follow one worked algebra example (solving **3x + 5 = 20**) by audio alone, then
solve similar equations on the Practice page. Wrong answers get feedback that
explains why by substituting the answer back in: "If x were 6, the left side would
be 21, not 17."

## How to run it

It is a static site with no build step and no dependencies.

```
python -m http.server 8000
```

Then open http://localhost:8000. `index.html` is the landing page and `app.html` is
the app itself. Any static host works, including GitHub Pages.
Opening `index.html` straight from disk does **not** work, because browsers block
ES modules on `file://`.

Tests (Node 18 or later, no installs needed):

```
npm test
```

## How to use it

Two people use Pointless: a **helper** who can see the video (a teacher or
classmate) and a **student** who listens. The helper does steps 1, 2 and 5; the
student does steps 3 and 4.

1. **Add a lecture** (helper): open the sample, or choose a video or audio file on
   your device, or paste a YouTube link, then press "Add lecture". Pointless
   listens to it with the Whisper speech model and writes down what is said, in
   your browser. Nothing is uploaded. The first time, the browser downloads the
   model (about 80 MB, or about 210 MB on computers that can use the graphics chip)
   and keeps it for next time. A progress bar shows how far it has got, and you can
   cancel. The words are made automatically, so some may be wrong: check them while
   you explain. You can download them as a .vtt file. After adding, the app takes
   you to step 2.
   - **A file** takes a few minutes for a long lecture.
   - **A YouTube video** plays on the page while Pointless listens, so it takes as
     long as the video (Chrome or Edge on a computer). The browser asks what to
     share: choose this tab and turn on "Also share tab audio". You can press
     "Finish now" at any time; parts that were not played get no words.

   **Already have a subtitle file?** Open that dropdown on the form and choose it
   (.srt or .vtt; Zoom, Panopto and YouTube Studio can download one). Pointless then
   uses it and doesn't listen. For a YouTube video you can instead paste YouTube's
   own transcript: on youtube.com, open the description, press "Show transcript",
   copy the whole list of times and words, and paste it. With no video at all,
   choose "No video, only a subtitle file". You can also drop files onto the form.
2. **Explain (for the helper)**: step through each unclear moment. The video pauses
   at the estimated moment the phrase is said, and the line is shown with the words
   to explain marked. Type what was meant and press Ctrl+Enter, or choose "Not
   pointing at anything: skip". You can also add an unclear moment the app missed.
3. **Listen (for the student)**: press Play. In **With explanations** mode the
   lecture pauses after each explained line. Switch to **Original** to hear it as
   recorded (this is the before/after comparison). Choose how you get the
   explanations:
   - **Browser speech**: a voice reads it, then playback resumes.
   - **Screen reader**: focus moves to the explanation text so your screen
     reader reads it. No browser voice talks over it. Press Resume (or K) when
     you're ready.
   - **Text only**: the explanation is shown until you press Resume.
4. **Practice**: with the sample lecture (or no lecture), three equations of the
   same form as the sample. With your own lecture, one question per explained
   unclear moment, checked against the helper's answer.
5. **Save and share**: the transcript with explanations (.txt), subtitles with
   explanations (.vtt) and the project file (.json). Open a project file again on
   the Add a lecture page.

Keyboard shortcuts on the Listen page: K play/pause/resume, J and L skip 5 s, R repeats
the last explanation.

## How detection works (no AI)

The rules live in [`js/detect.js`](js/detect.js). They're plain word lists, and the
same input always finds the same unclear moments. Each one shows the helper which rule
found it ("Why this was picked").

| Rule | Finds | Does not find |
|---|---|---|
| R1 phrases | "over here", "right there", "like this", "this one", "this side"… | |
| R2 here/there | "write it **here**", "it goes **there**." | "**There is** a rule", "there's", "there must be" |
| R3 this/that/these/those | before punctuation or end of line ("take **this**,"), a vague noun ("**this term**"), or an action word ("**that** cancels") | a named thing ("this equation"), conjunctions ("so that we", "notice that the"), explanations ("this is called", "that's why") |

Neighbouring matches merge, so "this one over here" becomes one unclear moment. The 97 unit
tests in [`tests/`](tests) include a table of 44 sentences that pins down exactly
what is and is not found.

## Privacy

- Video and subtitle files are opened in the browser and never leave your device.
- **Automatic captions** run entirely in your browser. The page downloads the
  transformers.js library from jsDelivr and the Whisper model from Hugging Face
  (both see your IP address, and only the first time, as the browser keeps them).
  The sound of your video is turned into text on your device and is never sent
  anywhere.
- Work saves automatically to this browser's localStorage. Video files can't be
  stored there, so after a reload you choose the video again. The app checks that
  the name and size match.
- The **landing page** (`index.html`) loads GSAP from cdnjs and the Atkinson Hyperlegible
  Next font from Google Fonts, so those services see your IP address. The app
  (`app.html`) loads neither.
- **YouTube mode** loads YouTube's player from `youtube-nocookie.com`, so YouTube
  sees the video id and your IP address, as with any embedded video.

## Limits (honest list)

- **Timing is per subtitle line, not per word.** Pauses happen at the end of the
  line with the unclear moment, which can be a few seconds after the gesture. The helper's frame is
  an estimate: the line's start time plus a share of its length, based on where the
  word sits in the text.
- **The rules miss things.** "it" and "them" are too common to pick up, and "these
  two" counts as named. Helpers can add unclear moments by hand. The rules also produce false
  positives, such as "let's solve **this**:" followed by the equation, which
  helpers skip.
- **YouTube's sound and subtitles can't be read directly** (that needs an API key
  or a server). For a YouTube link you choose a subtitle file, paste the
  transcript by hand, or make captions while it plays (below). A pasted
  transcript only has start times, so each line's end is an estimate, and YouTube's
  automatic words have no punctuation and some mistakes.
- **Captions made while a YouTube video plays** take as long as the video, need
  Chrome or Edge on a computer (Firefox and Safari can't share a tab's sound), and
  only cover the parts that were played. Line times follow the player's clock, so
  they can be off by a fraction of a second.
- **Automatic captions make mistakes**, especially with maths symbols, names and
  noisy rooms. Timing is per line. They need a recent Chrome, Edge or Firefox, an
  internet connection the first time, and enough memory to hold the whole sound
  track (about 230 MB for an hour). Without a graphics chip the browser uses the
  slower CPU version: roughly 4 times faster than real time on a laptop, so about
  15 minutes for an hour-long lecture.
- **Explanations are only as good as the helper.** Nothing is written
  automatically.
- **Some YouTube owners block embedding.** The app then shows YouTube's error.
- **Browser speech varies.** Voices differ by browser and OS, and some engines don't
  report when they finish. A watchdog treats 1.5 s of silence as finished.
- **Hidden tabs**: browsers slow timers in background tabs that aren't playing
  audio. In subtitles-only mode (no video) with a hidden tab, a pause can fire up to about 1 s
  late.
- **The sample video still needs recording.** See
  [`sample/script.md`](sample/script.md). Until then the sample runs with
  subtitles only.
- English only. Accounts, translation and AI-written explanations are out of scope.

## Files

```
index.html               landing page with the scroll story (js/landing.js, css/landing.css)
app.html                 the app (5 steps: Add a lecture, Explain, Listen, Practice, Save and share)
css/styles.css           high-contrast light/dark themes, focus, reflow
js/subtitles.js          SRT/VTT parser and VTT writer
js/captions.js           automatic captions: cutting audio, Whisper output to subtitle lines
js/autocaption.js        decodes a local file's sound and runs the caption worker
js/caption-worker.js     Web Worker running Whisper through transformers.js
js/detect.js             pointing-phrase rules
js/schedule.js           when to pause
js/export.js             transcript and VTT with explanations
js/project.js            state, autosave, import/export
js/player.js             <video>, YouTube and subtitles-only (no video) players
js/speech.js             browser speech
js/views/*.js            one file per view
sample/                  sample subtitles, example explanations, script, teleprompter
tests/                   node --test unit tests
```

## Credits

- Built for AccessED Hacks by [your name or team], with help from Claude (Anthropic) as a
  coding assistant.
- The app uses web platform APIs (Web Speech API, HTML media, Web Audio, Web
  Workers) and, in YouTube mode, the YouTube IFrame Player API.
- Automatic captions use OpenAI's [Whisper](https://github.com/openai/whisper)
  speech model (MIT licence), in the ONNX version
  [`onnx-community/whisper-base.en`](https://huggingface.co/onnx-community/whisper-base.en),
  run in the browser by Hugging Face's
  [transformers.js](https://github.com/huggingface/transformers.js) (Apache 2.0).
- The landing page's scroll animation uses GSAP and ScrollTrigger (GreenSock, free
  standard licence). Type is Atkinson Hyperlegible Next by the Braille Institute (SIL
  Open Font License). With reduced motion turned on, on small screens or at 200% zoom
  and above, the landing page shows a plain, static version.
- The sample lecture script and subtitles were written for this project.
