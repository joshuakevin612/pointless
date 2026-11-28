# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Pointless is an accessibility tool. Lecturers say things like "take this, move it over there", which blind and low-vision students can't follow. The app finds those "unclear moments" in a lecture's subtitle file. A sighted helper types what each one means, and the student then plays the lecture, which pauses to deliver each explanation by browser speech, screen reader or text. It is English only, with no accounts and no AI-written explanations.

## Commands

It is a static site with no build step and no dependencies.

- Serve: `npm start` (`python -m http.server 8000`), then open `/app.html` (the app) or `/index.html` (landing page). Opening files from `file://` breaks the ES modules. `.claude/launch.json` defines the `pointless` preview server.
- All tests: `npm test` (`node --test`, Node 18+, files in `tests/`).
- One file: `node --test tests/detect.test.js`
- One test by name: `node --test --test-name-pattern="pause" tests/schedule-export.test.js`
- Syntax-check a browser module: `node --check js/main.js`

Tests import the pure modules directly. DOM views, players and speech have no automated tests; TESTING.md records what was checked by hand in a browser and what still needs a person (especially screen reader users). Keep its three columns separate when updating it.

## Architecture

**Pure logic** (tested, no DOM):
- `js/subtitles.js`: SRT/VTT parser and VTT writer.
- `js/detect.js`: rule-based detector (no model, deterministic, so the same input always gives the same flags). Each flag records the rules that fired, so the helper can see why.
- `js/schedule.js`: turns explanations into pause points (`pausePoints`) and decides when playback crosses one (`tick`). Subtitle timing is per line, so pauses happen just before the end of the flagged line. Seeking back re-arms a pause; seeking forward skips it.
- `js/export.js`: inserts explanations in `[brackets]` after the phrase, for the transcript, the VTT and the on-screen subtitles in "With explanations" mode.
- `js/practice.js`: practice equations of the form a·x + b = c, checked by substitution.

**State**: `js/project.js`. A project is `{ cues, flags, clar, source, title, ... }`, where `clar` maps a flag id to `{ status, text }`. It autosaves to localStorage (`pointless.project.v1`; settings live in `pointless.settings.v1`) and imports/exports as JSON. The video itself is never stored, so a local file has to be chosen again after a reload.

**Controller**: `js/main.js` owns a single `app` object holding `project`, `player`, `settings` and `route`, plus a small event bus (`app.on` / `app.emit`). Any edit to the project must go through `app.changed()`, which saves, updates the status line and emits `change`. Player events are re-emitted as `player:play`, `player:time` and so on.

**Routing**: hash routes `#load #repair #learn #practice #export`, set up in the `ROUTES` table in `main.js`, which holds each page's title, its intro banner (`who` and `text`) and whether it shows the video stage. Each `js/views/*.js` exports `init(app)` and `enter()`, and optionally `leave()`. The views are sections of `app.html`, shown and hidden by the router. Elements marked `.needs-project` / `.has-project` are toggled automatically.

**Players**: `js/player.js` gives one interface over three backends: `Html5Player` (a local file or the sample), `YouTubePlayer` (IFrame API on youtube-nocookie) and `TimerPlayer` (no video, a clock that runs the subtitle timeline). The `#stage` element is shared and never re-created between views, so a YouTube iframe doesn't reload.

## Conventions

- **User-facing wording is deliberately plain.** The code uses older internal names: `repair` = the Explain step, `learn` = Listen, `flag` = unclear moment, `clar`/clarification = explanation, `dismissed` = skipped, `repaired` = with explanations. Keep code identifiers, ids, hashes and CSS classes as they are, but never show the old terms to users. `brand.html` documents the visual and voice guidelines.
- **Every page opens with an intro banner** (`#page-intro`, filled from `ROUTES[*].intro`) saying who the page is for and what to do there. Add one for any new page.
- **Accessibility comes first:**
  - Status changes go through `announce()` (`js/announce.js`, polite or assertive live regions).
  - Focus moves to the h1 on each route change.
  - The keyboard shortcuts are K (play/resume), J/L (back/forward 5 s) and R (repeat).
  - Layouts must not scroll horizontally at 320 px.
  - Light, dark and `forced-colors` themes are all styled in `css/styles.css`.
- **Build dynamic text with DOM and `textContent`**, not `innerHTML`.
- **The pause loop uses a 40 ms timer, not `requestAnimationFrame`.** rAF stops in hidden tabs, which made pauses get missed.
- **The sample lecture** is `sample/lecture.srt` plus `sample/clarifications.json`. A test checks that the detector's output on the sample matches the shipped explanations, so changing the detector rules may mean updating the sample. `sample/lecture.mp4` hasn't been recorded yet, so the sample runs on `TimerPlayer`.
- **The Load form is Whisper first.** One "Add lecture" button: a subtitle file or pasted YouTube transcript (both in the "Already have a subtitle file?" `<details>`) is used if given; otherwise Whisper listens to the file (`listenToFile`) or the YouTube video (`listenToYouTube`), with one shared progress area. "No video" needs a subtitle file. `onSubmit` must not `await` before starting YouTube listening, or the browser won't open its sharing box.
- **Automatic captions** (local video/audio files): `js/autocaption.js` decodes the file's sound to 16 kHz mono in the page, and `js/caption-worker.js` (a module Web Worker) runs Whisper (`onnx-community/whisper-base.en`) through transformers.js 3.8.1, loaded by dynamic `import()` from jsDelivr only when the user asks. It uses WebGPU (fp32 encoder + q4 decoder, about 210 MB) when there is a GPU adapter, otherwise WASM (q8, about 80 MB); the browser caches the model. Audio is cut into windows of at most 30 s at quiet points and silent windows are skipped. The pure parts (`planWindows`, `chunksToCues`, `friendlyError`) live in `js/captions.js` and are tested. Generated cues go through `newProject` like a parsed file; the project gets `captions: 'auto'`. The audio never leaves the device.
- **YouTube lectures** need words from somewhere, because the app can't read YouTube's captions or audio directly. The helper chooses a subtitle file, pastes the transcript from YouTube's "Show transcript" panel, or makes captions while the video plays (below). `parseTranscript` in `js/subtitles.js` reads it: start times only, so each line ends at the next start, or after its estimated speaking time if the gap is longer than 8 s. `parsePastedSubtitles` also accepts pasted SRT/VTT text.
- **Live captions for YouTube** (`js/livecaption.js`, desktop Chrome/Edge only): the helper shares this tab with its audio (`getDisplayMedia`, called straight from the click so the picker opens). `js/capture-worklet.js` records 0.25 s blocks at 16 kHz, each tagged with the YouTube player's clock. `createLiveTimeline` in `js/captions.js` (pure, tested) keeps a block only while the clock moves forward at normal speed, so pauses, buffering, ads and seeks are left out, and cuts each stretch into ≤30 s windows with their video start time. The worker's live mode (`load`, then `window` messages) transcribes them while the video plays. It takes as long as the video; unplayed parts get no captions. The project gets `captions: 'auto'`.
