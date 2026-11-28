# Pointless

**Repairs lectures that only make sense if you can see them.**

A lecturer says *"take this, move it over there, and that cancels."* A blind or
low-vision student hears every word but can't tell what "this", "there" or "that"
mean. Captions don't help, because they repeat the same vague words.

Pointless finds those moments in a lecture's subtitle file. A sighted helper (a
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

1. **Add a lecture** (helper): open the sample, or choose your own video file (or
   paste a YouTube link) plus its subtitle file. The subtitle file is the file of
   words spoken in the video, usually ending in .srt or .vtt; YouTube Studio, Zoom
   and Panopto can download one. You can also drop the files onto the form, or
   choose "No video — just use the subtitle file". After adding, the app takes you
   to step 2.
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
4. **Practice (sample lecture)**: three equations of the same form as the sample.
   These only go with the sample lecture.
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

Neighbouring matches merge, so "this one over here" becomes one unclear moment. The 75 unit
tests in [`tests/`](tests) include a table of 44 sentences that pins down exactly
what is and is not found.

## Privacy

- Video and subtitle files are read in the browser. Nothing is uploaded.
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
- **You must bring a subtitle file.** Pointless can't make subtitles yet and can't
  read YouTube's own subtitles (that needs an API key or a server).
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
- The app uses only web platform APIs (Web Speech API, HTML media) and, in YouTube
  mode, the YouTube IFrame Player API.
- The landing page's scroll animation uses GSAP and ScrollTrigger (GreenSock, free
  standard licence). Type is Atkinson Hyperlegible Next by the Braille Institute (SIL
  Open Font License). With reduced motion turned on, on small screens or at 200% zoom
  and above, the landing page shows a plain, static version.
- The sample lecture script and subtitles were written for this project.
