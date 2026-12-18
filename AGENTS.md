# Media maker — instructions for the person's model

The person describes a video or an image in words, or shows examples. You write the pages and run the tools; the
person approves the HTML before anything is recorded or rendered. Read this file whole, then the reference the
task needs.

## What is where

| path | what |
|---|---|
| `engine/formats.js` | the formats (vertical 1080×1920, landscape 1920×1080, square 1080×1080, portrait 1080×1350) and the strips each platform's interface covers — the one source of sizes |
| `engine/reel.js`, `reel.css` | voiced video: a page whose frame is `render(t)`, animation anchored to words of the voice |
| `engine/loop.js`, `loop.css` | silent loop: the page clock (`HOW_TICK`), helpers `L.*` |
| `templates/` | `brief.md` (the channel's wishes), `style.css` (its look), `script.md` and `reel.html` (a voiced video), `loop.html`, still templates `cover`, `post-card`, `preview`, `carousel` |
| `tools/` | `new.py`, `sync.py`, `voice.py`, `marks.py` (voiced video); `record.mjs` (records both kinds); `still.mjs`, `cover.mjs` (images) |
| `references/` | `video.md` (a video people watch to the end), `scenes.md` (drawing scenes), `loops.md`, `voice.md` |
| `examples/` | a voiced video, a loop and two stills (their pages read the tool's own `engine/`; a channel folder has its copy) |

The person's work lives in their own channel folder, not here: `brief.md`, `style.css`, `engine/` (a copy, made
and refreshed by `new.py`), and one folder per video, loop or image.

## Order — HTML first

1. **Agree on the idea and the format** (`engine/formats.js`). Fill `brief.md` once per channel from what the person
   already has (their site's colours go to `style.css`), show it, and write their later decisions into it with a date.
2. **Draft the page.** Voiced: `python3 tools/new.py <channel> <slug> --title "…" [--format landscape]`, the beat
   table in `script.md`, `python3 tools/sync.py <channel>/<slug>`, scenes in `reel.html` (`references/scenes.md`).
   Loop: copy `templates/loop.html` into `<channel>/<name>/index.html` (`references/loops.md`).
   Image: `node tools/still.mjs new <template> <channel>/<name>/<name>.html`.
3. **Show it.** Open the page in Chrome, or render checking frames: `node tools/record.mjs <folder> --sheet` (voiced),
   `--shot 0,3,7` (either). Look at the frames yourself first. Change the page until the person agrees.
4. **Voice** (voiced only), after the scenes are agreed: Silero first; SpeechKit only on the person's word, with the
   character count named first (`references/voice.md`). Then `marks.py` — the scenes move onto the real voice.
5. **Record or render**: `node tools/record.mjs <folder>` → `<folder>/out/<name>.mp4`;
   `node tools/still.mjs <page.html> [--safe]` → PNG. Take one frame out of the mp4 and look at it before you
   report it done.

## Rules

- Never publish, post or upload anything. The person does.
- No invented results, clients, quotes or numbers on a frame or in a script. A number is the person's own or absent.
- Text beside a video adds context; it does not retell the frames. A loop's frame carries no post text.
- Text and key objects stay out of the covered strips of the format (key g on a voiced page, `--safe` for stills).
- An image of a kind the person will need again becomes a template in `templates/` (with `data-format` and TODO
  places), not a one-off page. `still.mjs` refuses to render while a TODO is left.
- Ask before installing anything large: PyTorch for Silero is about 700 MB, the word-marks model about 500 MB.
- Keys never go into this folder or a channel folder (`references/voice.md`, «Setup»).
- After changing the tool itself: `python3 check.py`.
