# Sample lecture: recording script

The sample lecture is a 79-second worked example, solving **3x + 5 = 20** at a whiteboard.
It is written to sound like a normal recorded lecture: full of "this", "here" and "that",
which make sense only if you can see the board.

## How to record it

1. Open `sample/teleprompter.html` in a browser next to your camera. Press **Start** and
   begin recording at the same time. Each line appears when you should say it, so your
   speech matches the timings in `sample/lecture.srt`.
2. Write on the board as you speak, and **point** at what you mean, as a real lecturer would.
3. Save the video as `sample/lecture.mp4` (H.264/AAC MP4, or WebM renamed `lecture.webm`
   and change `SAMPLE_VIDEO` in `js/views/load.js`). Keep it under ~25 MB so it can live
   in the repository.
4. If you drift, edit the times in `lecture.srt` to match, rather than re-recording.

Until the video exists, the app plays the sample in **captions-only mode**: a timer
runs the lecture clock and the lines are shown and can be read by a screen reader.

## What to write and point at

| Time | Say | Do on the board |
|---|---|---|
| 0:00 | Okay, let's solve this: three x plus five equals twenty. | Write `3x + 5 = 20` |
| 0:05 | We want x on its own, so everything else has to leave this side. | Sweep a hand over the left side |
| 0:10 | First, take this, and move it over there. | Point at `+ 5`, then at the space after `20` |
| 0:16 | When it crosses the equals sign, it flips. That becomes minus five. | Write `- 5` after the `20` |
| 0:21 | So now we've got three x here, and twenty minus five there. | Write `3x = 20 - 5`, pointing left then right |
| 0:27 | Twenty minus five is fifteen, so this is fifteen. | Circle `20 - 5`, write `3x = 15` |
| 0:32 | Now this guy is stuck to the x by multiplication. | Tap the `3` |
| 0:38 | To undo that, we divide both sides by it. | Gesture at the `3` |
| 0:43 | So this goes under here, and under there too. | Write `/3` under `3x` and under `15` |
| 0:49 | These cancel out, and fifteen divided by three is five. | Strike through both 3s on the left, write `x = 5` |
| 0:55 | So x equals five. There is one more thing to do. | Underline `x = 5` |
| 1:01 | Check it: put five in place of x, like this. | Write `3(5) + 5` |
| 1:07 | Three fives are fifteen, plus five is twenty. That's what we wanted. | Write `15 + 5 = 20` and a tick |
| 1:13 | Notice that the answer works, so x equals five is correct. | Box the answer |

## What the detector finds

15 flags. One is a false positive on purpose: "let's solve **this**:" is followed straight
away by the equation, so a helper should dismiss it. Lines 11, 13 and 14 include
"There is", "That's what" and "Notice that", which the rules correctly ignore. Line 8 ends
"divide both sides by **it**", which the rules miss ("it" is too common to flag), so the
sample adds a helper's manual flag there.
