# Voice

Two engines in one `tools/voice.py` (`ENGINES`: one class each — another engine is one more class); both write `voice/voice.wav` and `voice/beats.json` the same way, so
`marks.py` and the page do not care which one spoke.

| | Silero v4 (draft) | Yandex SpeechKit v3 (final) |
|---|---|---|
| cost | free, local | per character; `voice.py` prints the count |
| sound | synthetic, stress sometimes wrong | natural, own phrase pauses and stress |
| voices (ru, male) | `eugene`, `aidar` | `alexander`, `ermil`, `zahar`, `kirill`, `filipp` |
| speed | `--rate x-slow…x-fast` (`medium`) | `--rate 0.1…3.0` (`1.0`); 1.2–1.3 still natural |
| pace measured | `eugene medium` ≈ 3 words/s | `alexander 1.2` ≈ 2.5 words/s |
| stress / pause | — | `+` before the stressed vowel (`г+айде`), `sil<[300]>` |

## Setup

**Silero** (ask first: ~700 MB):

```
uv venv --python 3.11 ~/.cache/reels-tts
VIRTUAL_ENV=~/.cache/reels-tts uv pip install "torch==2.2.2" "numpy<2"     # Intel Mac: 2.2.2 is the last torch
mkdir -p ~/.cache/reels-tts/models && curl -L -o ~/.cache/reels-tts/models/v4_ru.pt https://models.silero.ai/models/tts/ru/v4_ru.pt
```

On Apple Silicon or Linux a current torch works; numpy < 2 only for torch 2.2. The model loads through
`torch.package`, no `torch.hub`. SpeechKit alone needs only numpy in that venv.

**SpeechKit**: a Yandex Cloud billing account and a key. `voice.py` takes the first it finds: `YC_API_KEY` (or
`YC_IAM_TOKEN`) and `YC_FOLDER_ID` from the environment; `~/.config/mediamaker/config.json` —
`{"speechkit": {"api_key": "…", "folder_id": "…"}}`, outside any repository; the `yc` CLI logged in
(`yc iam create-token`, `yc config get folder-id`). A tool that wraps this one may pass its own keys through the
same variables. No key is ever written into a video folder.

**marks.py**: `uv` and the faster-whisper `small` model (downloaded on the first run into `~/.cache/huggingface`).

## What was learned

- Silero pauses over a second after a period inside a beat: `voice.py` voices Silero sentence by sentence,
  trims, joins with 0.3 s. SpeechKit gets the whole beat at once.
- A phrase sampled alone sounds different inside its beat: probe pronunciation in the whole beat.
- whisper with the script as `initial_prompt` stretched one word over 4.5 s: `marks.py` gives no prompt.
  Missed words (a digit for a spoken number, a brand name) get a time between neighbours by syllables.
- Hook samples: Silero `eugene medium` 4.1 s, SpeechKit voices at 1.0 — 5.9–6.7 s for the same 15 words.
- The cache key is engine, voice, speed, role and the line: a changed beat is re-voiced, the rest is free.

## Samples

```
~/.cache/reels-tts/bin/python -I tools/voice.py <reel> --engine speechkit --speaker alexander --rate 1.2 --sample "hook phrase"
```

writes `voice/samples/<engine>-<speaker>-<rate>.wav` and prints its length. Several variants of one phrase: run
it from a script file and rename each output (bash 3.2 refuses heredoc loops).
