# Setup — for the person's model

This needs a terminal on the person's own computer (Codex, Claude Code). If you run in a chat sandbox without a
browser or internet, say so plainly: you can draft the script and the HTML page there, but recording waits for such
an agent.

Look at the machine first and install only what is missing; say what goes where before installing it.

## To render (required)

- **Node.js 22+**, **ffmpeg**, **Google Chrome** or Chromium (`CHROME=<path>` if it is not in the usual place).
- **Python 3.9+** for `new.py`, `sync.py` and `cartoon.py` (cartoons need nothing else: `python3 tools/cartoon.py --check`).

Then run `python3 check.py`. It reports what is missing (it installs nothing), renders checking frames of the
examples and two still images, and ends with `all checks passed`. Nothing in it calls a paid service.

## To voice (only for voiced videos)

- **uv** — `marks.py` runs through it and fetches faster-whisper itself on the first run (the model is about 500 MB).
- **The person's own voice** needs only `uv` and the word-marks model above: no PyTorch, no key.
- **Silero, the free local draft voice** — ask first: PyTorch is about 700 MB. The environment lives in
  `~/.cache/reels-tts/` (`references/voice.md`, «Setup»: three commands). Russian voices.
- **Yandex SpeechKit, the paid final voice** — optional. A Yandex Cloud billing account and a key, given as
  `YC_API_KEY` and `YC_FOLDER_ID` in the environment or in `~/.config/mediamaker/config.json`:

  ```json
  {"speechkit": {"api_key": "…", "folder_id": "…"}}
  ```

- **ElevenLabs, another paid final voice** — optional. An API key from elevenlabs.io, given as
  `ELEVENLABS_API_KEY` or in the same file: `{"elevenlabs": {"api_key": "…"}}`. The free plan (10 000 credits a
  month) is for trying voices only: it allows no commercial use.

  Never call SpeechKit or ElevenLabs during setup or a check. Before a full voicing, name the number of characters and wait for
  the person's word.

## Private data check (for those who publish changes to this tool)

`check.py` also refuses home paths and, when the files exist, every regular expression in
`~/.config/mediamaker/private-words` and every person's name from the vaults listed in
`~/.config/mediamaker/name-vaults`. Both lists stay outside the repository.
