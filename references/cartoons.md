# Cartoons: characters on a Canvas page

A cartoon is a short story with characters: they move, turn, look, react and speak. Unlike a voiced video, the
frame is not a set of scenes on words but one drawing of the whole frame at a moment: `draw(t)`. The example is
`examples/cartoon/cartoon.html` (five seconds, silent): a cue table, anticipation before a jump, squash and stretch,
blinks at fixed seconds, a caption band.

## The page

- One direct child canvas of `body` with literal sizes of the format: `<canvas width="1080" height="1920">`
  (`engine/formats.js`; `landscape` is `1920` × `1080`).
- A classic top-level `function draw(t)` paints the **whole** frame at `t` seconds and keeps no state between calls.
  Then playing, scrubbing and recording show the same frame. Randomness is seeded or fixed in a table.
- Cues: a sorted table `[[seconds, action], …]` from zero; every pose change starts on a cue. Ease into a stop
  before a turn, let each transition finish.
- Controls (play, pause, replay) are separate HTML elements outside the canvas; playback starts only on a click.
  The recorder hides everything but the canvas and resets its styling.
- Images and fonts are embedded (`data:` addresses): the page works offline.
- Sound, if any: exactly one mixed `data:audio/mpeg;base64,…` or WAV track that starts at zero and lasts as long
  as the film, intentional silence included. A silent page has no track and is recorded with `--silent`.
- Leave a band for captions and keep it clear of the action; keep text out of the format's covered strips.

## Characters

A character is drawn once and reused in every film. Keep it in its own folder next to the films:

```
<cartoons>/
  characters/<name>/
    README.md        who it is: traits shown by actions, silhouette, colours, manner of speech; the list of actions
    character.js     paint(ctx, action, seconds, x, feetY, scale = 1, facing = 1): draws the character at its feet
    sheets/          optional: pose sheets (transparent PNG frames) if the character is drawn as images
  <film>/
    brief.md  script.md  cartoon.html  out/
```

- **Design it first, as the first step of the film.** Ask who it is and what makes it recognisable; offer two or
  three silhouettes as a still page (`node tools/still.mjs`), let the person pick, then draw its actions.
- **Draw articulated parts**, not one picture: body, head or neck, eyes, wings or arms, legs, separately, so poses
  and weight shifts come from moving parts. The eye and its gaze carry most of the expression.
- **Actions are named and timed**: idle (breathing), walk with a stride length, a turn, a reaction, talk (the mouth
  opens by an amount 0–1). Write the list with durations into its `README.md`; films use the names, never redraw.
- **One character, one look.** A film that needs a new pose extends `character.js` (or adds a sheet) and keeps the
  old ones; it never substitutes a different drawing of the same character.
- A character the person already has (a mascot, a drawing, an app's sprite) is copied in unchanged and wrapped in
  `paint`; ask before tracing or redrawing someone's art.

## Sound

Voice as in `references/voice.md`: the person's own recording, Silero (free), SpeechKit or ElevenLabs (paid, on the
person's word with the count named first). Mouth movement follows the voice's envelope: compute an amplitude per
frame from the WAV once, store it as a JSON array, and let `talk` read it. Music and effects are mixed into the one
track before it is embedded.

## Checks and recording

```bash
python3 tools/cartoon.py --check                                                     # node, Chrome, ffmpeg
python3 tools/cartoon.py <film>/cartoon.html --format vertical --seconds 12 --shot 0,3.2,8,11.9 --output <film>/checks/v1
python3 tools/cartoon.py <film>/cartoon.html --format vertical --seconds 12 --fps 30 --record --output <film>/out/v1
```

Stills first; look at transitions, extreme poses, caption wraps and the last frame. Record only after the person
approved this version of the page, into a fresh `--output` folder each time (earlier exports stay). The recorder
stages a copy of the page, drives `draw(t)` with the frame clock of `record.mjs` and muxes the page's own track with
ffmpeg. Check the mp4: its length, size, sound, a frame from the beginning, a key action and the end.
