# Voice

Synthesis or the person's own voice. Three engines in one `tools/voice.py` (`ENGINES`: one class each — another engine is one more class);
all write `voice/voice.wav` and `voice/beats.json` the same way, so `marks.py` and the page do not care which one
spoke. The other way is the person's own recording, taken by `marks.py --own` («Your own voice» below).

| | Silero v4 (draft) | Yandex SpeechKit v3 (final) | ElevenLabs (final) |
|---|---|---|---|
| cost | free, local | per request of up to 250 characters: `voice.py` sends one beat a request and prints the count; `general` model 0.1626 ₽ with VAT (price page, 12.2026) — a 9-beat video ≈ 1.5 ₽ | credits of the plan: about 1 a character on `eleven_v3`, 0.5 on `eleven_flash_v2_5` (check the price page); a 50 s video ≈ 900 characters. Free plan: 10 000 credits a month, no commercial use |
| sound | synthetic, stress sometimes wrong | natural, own phrase pauses and stress | the most expressive; `eleven_v3` takes tags in the text (`[whispers]`, `[laughs]`, `[excited]`) |
| voices | `eugene`, `aidar` (ru, male) | `alexander`, `ermil`, `zahar`, `kirill`, `filipp` (ru, male) | any voice in the account: a voice id or its name (`--speaker`, no default); library voices once added to My Voices; a clone of the person's voice from a paid plan |
| model | — | — | `--model eleven_v3` (default), `eleven_multilingual_v2` (steadier), `eleven_flash_v2_5` (cheap drafts) |
| speed | `--rate x-slow…x-fast` (`medium`) | `--rate 0.1…3.0` (`1.0`); 1.2–1.3 still natural | `--rate 0.7…1.2` (`1.0`) |
| pace measured | `eugene medium` ≈ 3 words/s | `alexander 1.2` ≈ 2.5 words/s | not measured yet |
| stress / pause | — | `+` before the stressed vowel (`г+айде`), `sil<[300]>` | — |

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

**ElevenLabs**: an account at elevenlabs.io and an API key (Profile → API keys). `voice.py` takes
`ELEVENLABS_API_KEY` from the environment, then `{"elevenlabs": {"api_key": "…"}}` in the same
`~/.config/mediamaker/config.json`. It asks for 48 kHz PCM and falls back to 24 kHz (resampled) when the plan
refuses that format. Only numpy is needed in the venv.

**marks.py**: `uv` and the faster-whisper `small` model (downloaded on the first run into `~/.cache/huggingface`).

## Your own voice

Often the best voice: the person's own, read from the subtitles.

1. The scenes are agreed (step 3 of `AGENTS.md`): the speech column will not change any more.
2. The person reads the speech column of `script.md` in order, beat after beat, into a phone or a microphone, in one
   recording. Pauses between beats, a slip and a repeated word are fine; the words should be the ones written.
   Reading along with the page helps: open `reel.html`, play — the subtitles run on the estimate.
3. `tools/marks.py <folder> --own <recording>` (m4a, wav, mp3 — whatever ffmpeg reads). It makes `voice/voice.wav`
   (48 kHz mono, loudness normalised), hears every word, matches the whole recording to all beats at once, writes
   `voice/beats.json` (each beat from its first word to its last, ±0.12 s) and the marks into `reel.html`.
4. It prints «heard N/M» per beat. A beat marked «little heard» was skipped or read differently: listen to it, re-record
   the whole reading or fix the text in the script, run again.
5. Record as usual. An edit of the speech after this means reading it again and running `--own` again.

Measured on the voiced example, its voice taken as a «recording» (1.5 s of silence first, AAC): every word found,
word starts within 0.1 s of the usual marks (median), 0.45 s at most.

## What was learned

- Silero pauses over a second after a period inside a beat: `voice.py` voices Silero sentence by sentence,
  trims, joins with 0.3 s. SpeechKit gets the whole beat at once.
- A phrase sampled alone sounds different inside its beat: probe pronunciation in the whole beat.
- whisper with the script as `initial_prompt` stretched one word over 4.5 s: `marks.py` gives no prompt.
  Missed words (a digit for a spoken number, a brand name) get a time between neighbours by syllables.
- Hook samples: Silero `eugene medium` 4.1 s, SpeechKit voices at 1.0 — 5.9–6.7 s for the same 15 words.
- The cache key is engine, voice, speed, role, model and the line: a changed beat is re-voiced, the rest is free.

## Samples

```
~/.cache/reels-tts/bin/python -I tools/voice.py <reel> --engine speechkit --speaker alexander --rate 1.2 --sample "hook phrase"
```

writes `voice/samples/<engine>-<speaker>-<rate>[-<model>].wav` and prints its length. Several variants of one phrase: run
it from a script file and rename each output (bash 3.2 refuses heredoc loops).
