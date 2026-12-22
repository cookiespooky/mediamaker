---
name: mediamaker
description: Make animated videos and images with the media maker — from an idea to an mp4 or a png, HTML first. Voiced videos as animated diagrams and infographics (a reel, Shorts, a YouTube or site video, in any format), cartoons with characters (designing a character, a scene script, a Canvas film), silent seamless loops, and still images from templates (covers, post cards, link previews, carousels). Use on "make a reel", "make a video", "video for Threads / Instagram / YouTube", "voice the video", "record the video", "fix the video", "make a cartoon", "cartoon about…", "make a character", "make a cover / post card / template", in any language («сделай рилс», «сделай ролик», «ролик для тредс / ютуба», «озвучь ролик», «запиши ролик», «поправь ролик», «сделай мультик», «мультфильм про…», «придумай персонажа», «сделай обложку», «картинка по шаблону»).
argument-hint: "<idea or idea file> [channel folder]"
---

# Media maker: idea → HTML → approval → mp4 or png

Every piece is a page first. Its frame is a function of time, so it can be played and scrubbed while editing, and
the tools record it frame by frame. The person approves the page; only then is anything recorded or rendered.

`SKILL` below is the folder of this file (the media maker itself); tools are `SKILL/tools/`. Answer in the person's
language. Setup of a new machine — `SKILL/AI-SETUP.md`. Inside the sales kit the same tools run as
`python3 kit/bin/kit.py reels <tool> <slug>`.

## Kinds

| the person wants | kind | page | read |
|---|---|---|---|
| an explainer, a reel, a voiced video in any format | voiced video | `reel.html`, `render(t)` on words of the voice | steps 0–6 below, `references/video.md`, `scenes.md`, `voice.md` |
| a story with characters | cartoon | `cartoon.html`, `draw(t)` on a Canvas | «Cartoons» below, `references/cartoons.md` |
| a moving scheme for a post, no sound | loop | `index.html` from `templates/loop.html` | `references/loops.md` |
| a cover, a post card, a preview, a carousel frame | still | `node SKILL/tools/still.mjs list \| new \| <page>` | `templates/`, step 5 for covers |

Format for every kind: vertical 1080×1920 by default; `landscape`, `square`, `portrait` on request
(`new.py … --format`, `--format` of `cartoon.py`, `data-format` of a still); sizes and each platform's covered
strips — `engine/formats.js`. A video wanted in two formats is one page built for both.

## Rules for every step

- **Never publish.** The work ends with a file; the person posts it.
- **Money is the person's word.** SpeechKit and ElevenLabs are billed per character: name the count before a full
  run, print it after (`voice.py` does). Silero is free. ElevenLabs' free plan forbids commercial use: samples only.
- **Ask before installing** anything (Silero needs PyTorch, ~700 MB; the word-marks model ~500 MB) and say where it goes.
- **One place for each thing.** Text — the script table; how words sound — «Произношение»; channel decisions —
  `brief.md`. A decision the person makes once is written into `brief.md` at once, so the next video does not ask.
- **Divergences as one list with a variant each.** When an idea or an edit goes against `brief.md` (a forbidden
  word, a promise, a different call to action), list them, one proposed variant per item, and let the person answer
  in one phrase. Never fix silently; never refuse the person's choice.
- **Facts only.** No invented numbers, clients, quotes or results on a frame or in speech; a claim in the first
  person needs a fact.
- **Counts come from tools**: duration from the page or `voice.py`, characters from `voice.py`, words from `sync.py`.
- **Look before you report.** After any change render checking frames and read the picture yourself.
- **Approval is per version.** Editing the page or its sound cancels the previous approval; a change request,
  silence or a yes to installing tools is not an approval of the work.
- Keys never go into this folder or a channel folder (`references/voice.md`, «Setup»).
- Run Python tools with `python3`; `voice.py` with `~/.cache/reels-tts/bin/python -I`; `marks.py` directly
  (a `uv` script). Long loops go into a script file: the macOS bash 3.2 refuses heredocs inside loops.
- An image of a kind the person will need again becomes a template in `templates/` (with `data-format` and TODO
  places), not a one-off page.

## Layout of a channel

```
<channel>/                  the person's folder, e.g. <project>/reels/ — never inside SKILL
  brief.md                  the person's wishes for every piece (from templates/brief.md)
  style.css                 palette and font: the engine reads only its variables
  engine/                   a copy of the engine, made by new.py: never edit it there
  characters/<name>/        reusable characters for cartoons (references/cartoons.md)
  <slug>/
    script.md               the beat table: the only place the text is edited
    reel.html               BEATS (sync.py) + VOICE (marks.py) + SCENES (written by the model)
    cartoon.html            or a cartoon's Canvas page
    cover.html, cover.png   the cover (cover.mjs)
    voice/                  voice.wav, beats.json, words.json, cache/, samples/
    out/                    <slug>.mp4, sheet.png, shot-N.png
```

## 0. The channel's wishes — once per channel

`python3 SKILL/tools/new.py <channel> --engine` makes `engine/`, and `brief.md` and `style.css` if missing.

Fill `brief.md` from what the channel already has before asking anything: profile and positioning notes, text
rules, the site's CSS variables (`--bg`, `--ink`…) for `style.css`. Ask only for what no file holds, one
section at a time. The voice's gender follows the manner of speech (past tense «сделал» → male). Show the draft;
it is the person's to approve.

## 1. Script

`python3 SKILL/tools/new.py <channel> <slug> --title "…" [--format landscape]` makes `<slug>/script.md` and `reel.html`.

- Check the idea against `brief.md` («Никогда», «Слова», «Призыв») **before** writing; divergences — as above.
- Beat table: `# | речь | карточка | выделить | картинка`. `#`: хук, ставка, step numbers 1…N, петля, призыв
  (hook, stake, loop, cta); omitted beats are simply not written. Card — up to six words. Picture — literal to the
  phrase, may go piece by piece: «настроить продвижение - уведомления об оплате; за вечер - луна».
- Shape and hooks: `SKILL/references/video.md` — structure, hook types, faceless delivery, what each call collects;
  offer two or three hooks of different types before the rest. Then `brief.md` for the channel's own shape.
  45–60 s ≈ 110–150 words at the measured pace of the chosen voice.
- Run the person's text rules on the speech (a `deslop` skill's `check.py` if present: long dashes, stock phrases).
- `python3 SKILL/tools/sync.py <reel>` — carries the table into `reel.html` and writes «Для синтеза».

## 2. Scenes — before any voice

Write `SCENES` in `reel.html`: one entry per beat id, `svg` in a 790×640 viewBox and `update(q, lt, b)`.
Read `SKILL/references/scenes.md` first: helpers, patterns, sizes. The essentials:

- Every change starts on a word: `wt(b, 'результат')`, never a bare second.
- Labels inside a scene ≥ 34 units (the scene is shown at ~0.78); bold text class `t`, muted `tm`.
- One image per idea of the phrase; the picture column of the script is the brief.
- The page shows warnings under the frame (a word a scene waits for is gone, a beat has no scene): fix them.
- Give every element about 1.2 seconds to arrive. Check: `node SKILL/tools/record.mjs <reel> --sheet` (middle and
  end of every beat, in pairs) or `--sheet 1,3.5,8`; read the picture. Then hand over: the person opens `reel.html`
  (space — play, ← → — a second, shift — a beat, g — safe zone).

## 3. Voice

Read `SKILL/references/voice.md` for setup and engines.

- Samples first: the hook phrase × 2–6 voices × 1–2 speeds (`voice.py --sample "…"`), a table of files with
  hook lengths; the person picks in one phrase; write voice, speed and pace into `brief.md`.
- `voice.py <reel> [--engine speechkit|elevenlabs --speaker … --rate …]` voices beat by beat into
  `voice/voice.wav`; a beat already voiced the same way comes from `voice/cache/` (an edit pays for its beat only).
- `marks.py <reel>` finds every word in the sound (faster-whisper, no prompt) and writes VOICE into `reel.html`;
  it prints «heard N/M» per beat — a low share means wrong timings there: listen.
- Pronunciation complaints: probe variants **in the whole beat** (intonation depends on the sentence), e.g. letters
  apart, Latin as is, one word with «+», another word order; the pick goes into «Произношение» of `brief.md`
  (or the video's own). An abbreviation that sounds bad in every variant: a common word in speech, the
  abbreviation stays on screen (card, scene).
- After a text edit the order is `sync.py` → `voice.py` → `marks.py`; until then the page warns and runs on the estimate.
- **The person's own voice** instead of synthesis: they read the speech column in order into a phone, one recording;
  `SKILL/tools/marks.py <reel> --own <recording>` makes `voice.wav` and `beats.json` from it and writes the marks
  (`references/voice.md`, «Your own voice»). No `voice.py`, no money.

## 4. Record

`node SKILL/tools/record.mjs <reel>` → `<reel>/out/<slug>.mp4` in the page's format, 30 fps, H.264 + AAC. It
normalises the voice to −14 LUFS, adds automatic whooshes at beat changes and the scene's `sounds`, writes
`out/sound-report.json`, and prints the pace line; `--no-sfx` keeps the normalised voice without effects.
For a reference run `python3 SKILL/tools/pace.py reference.mp4 [words.json]`, then measure ours; aim within about 20%.
About 4 s of work per second of video on an Intel Mac; `--fps 15` for a quick draft. Check one frame of the mp4
(`ffmpeg -ss 30 -i … -frames:v 1`) and read the sound report before reporting. The person listens to motion timing
and audio.

## 5. Cover

Every reel gets a cover in the channel's one layout (`templates/cover.html`): the label above the title, the hook
as an uppercase title with its key words on the mark, one line of what is inside, a white card with the reel's key
picture and a tilted notification card, three short words with the middle one on the mark, the motif's icon.

- `node SKILL/tools/cover.mjs <reel>`: the first run makes `cover.html` — the title from the hook's card, the label
  from the channel's other covers — and lists the TODO places.
- Fill them from the script: the picture repeats the scenes' motif (the same objects, not new ones), the notification
  speaks the call or the result, the three words are the steps or what the viewer gets. No numbers or promises the
  speech does not have.
- Run it again: it renders `cover.png` and refuses while a TODO is left. `--safe` adds `out/cover-safe.png` with the
  platform's covered zones shaded (`engine/formats.js`); read it — text stays out of them.

## 6. Hand over

Say: the file, its length and size, the cover, the voice and its character count, what is still open (e.g. who answers the
code word). Nothing is posted. If the person keeps a log of released videos, add the line on their yes.

## Cartoons

Lead one stage at a time; the person supplies the idea, directs revisions and approves; you write the files, set up
the tools and check the result. Read `SKILL/references/cartoons.md` before drawing; the example is
`SKILL/examples/cartoon/cartoon.html`. A cartoon for Reels follows this order too.

1. **Idea and characters.** Start from what the person already has: notes, drawings, a mascot, voices, decisions.
   With only a character, offer a concrete premise; from nothing, ask what happens and who is in it. Suggest length,
   format and tone if unspecified. A new character is designed first (`references/cartoons.md`, «Characters»): its
   traits shown by actions and silhouette, approved as a still page, then kept in `characters/<name>/`. An existing
   character is reused unchanged. The brief and character notes go into the film's folder, never into `SKILL`.
2. **Script, then wait.** A short numbered scene table in `script.md`: timing, what the viewer sees, exact dialogue
   or captions, sound, the pause or transition; each character with a clear intention, each action readable at its
   pace. Show the table and ask which scenes to change or whether to build the page. Apply edits by scene number and
   wait again. «Build the preview from this script» counts as approval.
3. **The page, then wait.** `cartoon.html` in the film folder: one offline file with play, pause and replay, a
   deterministic `draw(t)`. Check stills yourself (`python3 SKILL/tools/cartoon.py … --shot`): transitions, extreme
   poses, caption wraps, the last frame. Give the person a direct link. After the picture is agreed, add the approved
   voice, effects and music and show the timed page with its final track. «Only the HTML for now» holds until the
   person asks for the recording; no provisional mp4. If the story changes, the script is approved again first.
4. **Record** the approved page (`cartoon.py … --record`, a fresh `--output`), check the mp4, give local links to
   the mp4, the page and the script.

**Resume.** Keep the current stage, file names, the latest approved version and pending edits in the film's
`brief.md`. On resume, read the files, accept approvals already given for the same version, and if the stage is
unclear ask one focused question.
