# Медиамейкер — media maker

Animated videos and reusable image templates, made together with an AI model that works with files. Describe the
result in words or show an example; the model draws an HTML page first, you approve it, and only then the tool
records the video or renders the image.

- **Voiced videos**: a script table → HTML scenes → a voice → word marks → MP4. The voice is a free synthetic one
  (Silero), a better one from Yandex SpeechKit (about one or two roubles a video) or ElevenLabs (credits of your plan,
  the most expressive), or your own: read the subtitles
  into your phone, and every animation lands on your words. Subtitles follow the voice word by word.
- **Cartoons with characters**: a character designed once and reused, a scene script, a Canvas film you can play
  and scrub, then the same film recorded with its soundtrack.
- **Silent seamless loops**: a moving scheme whose last frame equals its first, recorded frame by frame on the page's
  own clock, so every frame is exact.
- **Images from templates**: a cover, a post card, a link preview, a carousel frame — and new templates in your
  channel's style, so the next image of that kind is filled, not drawn again.
- **Any format**: 1080×1920 (Reels, Shorts, TikTok, Stories), 1920×1080 (YouTube, a site), 1080×1080 and
  1080×1350 (feeds), with each platform's covered interface strips as data in `engine/formats.js`.
- **One style file**: colours and font in `style.css`, read by every video, loop and image of a channel.
- **Recommendations** for the model: how a watched video is built, how to draw scenes and loops, how to voice.

**Where it runs**: an agent with a terminal on your own computer — Codex (CLI or app) or Claude Code. A chat in the
browser (ChatGPT, Claude.ai) cannot record a video: its sandbox has no Chrome and no internet.

## Start

Show your model this repository and say what you want:

> Make a 15-second seamless landscape loop that shows how rain becomes a river. Take the colours from my site.
> Show me the HTML before recording.

> Here is a post card I like (picture attached). Make a template in this style for my posts, then fill it for the
> post about our new course.

The model follows [SKILL.md](SKILL.md) and sets the machine up by [AI-SETUP.md](AI-SETUP.md). For Claude Code or
Codex the folder is also a skill: clone it into `~/.claude/skills/mediamaker` (or `~/.codex/skills/mediamaker`), and
«make a reel», «make a cartoon» or «make a cover» starts it in any project.

## Commands

```bash
python3 check.py                                          # the machine, the tool and the examples
python3 tools/new.py my-channel demo --title "How seeds grow"   # a voiced video (vertical; --format landscape…)
python3 tools/sync.py my-channel/demo                     # the script table into the page
node tools/record.mjs my-channel/demo --sheet             # checking frames
node tools/record.mjs my-channel/demo                     # → my-channel/demo/out/demo.mp4
node tools/record.mjs my-channel/demo --no-sfx            # normalised voice, without sound effects
python3 tools/pace.py reference.mp4 [words.json]           # picture pace; speech pace when marks exist
node tools/record.mjs examples/loop                       # a loop → examples/loop/out/loop.mp4
python3 tools/cartoon.py examples/cartoon/cartoon.html --seconds 5 --silent --shot 1,2   # cartoon stills
python3 tools/cartoon.py examples/cartoon/cartoon.html --seconds 5 --silent --record     # → examples/cartoon/out/cartoon/cartoon.mp4
node tools/still.mjs list                                 # still templates and their sizes
node tools/still.mjs new post-card my-channel/card/card.html
node tools/still.mjs my-channel/card/card.html --safe     # → card.png and out/card-safe.png
```

Voiced recording normalises the voice to the house level, puts a short whoosh before beat changes, mixes any
`sounds` declared by scenes, and writes `out/sound-report.json`. The default `--sheet` shows the middle and end of
every beat in pairs; an explicit `--sheet 1,3.5,8` still uses exactly those seconds.

Silero is the local draft voice. SpeechKit is billed per request (one beat, up to 250 characters): the model names
the count and waits for your word; so does ElevenLabs (`--engine elevenlabs --speaker <voice>`, credits per
character). Your own voice: `tools/marks.py my-channel/demo --own reading.m4a`. See [references/voice.md](references/voice.md).

The paid kit «Продажи в Threads и Reels» uses this media maker together with a product page, payments, scheduled posts and analytics: https://vibecodeings.github.io/sales/

Russian: [README.ru.md](README.ru.md). MIT licence.
