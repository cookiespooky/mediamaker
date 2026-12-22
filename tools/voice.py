#!/usr/bin/env python3
"""Voice a video, one beat at a time: Silero (free, local, the draft), Yandex SpeechKit or ElevenLabs (paid, the final).

    ~/.cache/reels-tts/bin/python -I voice.py [video-folder] [--speaker eugene] [--rate medium]
    ... --engine speechkit --speaker alexander [--rate 1.0] [--role neutral]
    ... --engine elevenlabs --speaker <voice name or id> [--model eleven_v3] [--rate 1.0]
    ... --sample "text"            # one phrase into voice/samples/<engine>-<speaker>-<rate>.wav

SpeechKit spends money (API v3: billed per request of up to 250 characters, one beat a request) - run it on the owner's word. Its keys, first found wins:
YC_API_KEY or YC_IAM_TOKEN, and YC_FOLDER_ID, from the environment; then ~/.config/mediamaker/config.json
({"speechkit": {"api_key": "…", "folder_id": "…"}}); then the `yc` CLI. It reads a whole beat at once and makes its own pauses;
stress is marked with «+» before the vowel in the pronunciation list (зам+ок), a pause with sil<[300]>.

ElevenLabs spends credits (about one a character on eleven_v3, half on the flash and turbo models) - the owner's word too.
Its key: ELEVENLABS_API_KEY from the environment, then ~/.config/mediamaker/config.json ({"elevenlabs": {"api_key": "…"}}).
--speaker is a voice id or the name of a voice in the account (My Voices, library voices added there included).

Reads the ```text block under «Для синтеза» in script.md (one line per beat, written
by sync.py) and writes into <reel>/voice/:
- voice.wav   — the beats in order, LEAD seconds of silence before, GAP between;
- beats.json  — where each beat starts and ends in voice.wav, and its text.
marks.py then finds each word inside the beats.

Needs torch 2.2.2 + numpy<2 (the last torch for Intel Macs) in ~/.cache/reels-tts and
the model ~/.cache/reels-tts/models/v4_ru.pt (models.silero.ai/models/tts/ru/v4_ru.pt).

Another engine is one class in ENGINES: default_rate, default_speaker, default_model, paid, chars and
beat(line, speaker, rate, role, model) returning float32 samples at RATE_HZ.
"""
import argparse
import json
import re
import sys
import wave
from pathlib import Path

import numpy as np

MODEL = Path.home() / '.cache/reels-tts/models/v4_ru.pt'
RATE_HZ = 48000
LEAD, GAP = 0.25, 0.45  # seconds; the page uses the same numbers for its estimate
SENTENCE = 0.3  # pause between sentences inside a beat: Silero's own after a period is over a second


def config(section):
    conf_file = Path.home() / '.config/mediamaker/config.json'
    return json.loads(conf_file.read_text(encoding='utf-8')).get(section, {}) if conf_file.exists() else {}


class Silero:
    default_rate, default_speaker, default_model, paid = 'medium', 'eugene', None, False

    def __init__(self):
        import torch
        self.model = torch.package.PackageImporter(str(MODEL)).load_pickle('tts_models', 'model')
        self.model.to('cpu')
        self.chars = 0

    def beat(self, line, speaker, rate, role=None, model=None):
        self.chars += len(line)
        return say_beat(self.model, line, speaker, rate)


class SpeechKit:
    URL = 'https://tts.api.cloud.yandex.net/tts/v3/utteranceSynthesis'
    default_rate, default_speaker, default_model, paid = '1.0', 'alexander', None, True

    def __init__(self):
        import os
        import subprocess
        conf = config('speechkit')
        env = {**os.environ, 'YC_CLI_INITIALIZATION_SILENCE': 'true'}
        yc = lambda *a: subprocess.run(['yc', *a], check=True, capture_output=True, text=True, env=env).stdout.strip()
        # the environment wins over the file: a tool that wraps this one passes its own keys there
        key, token = os.environ.get('YC_API_KEY'), os.environ.get('YC_IAM_TOKEN')
        if not key and not token:
            key, token = conf.get('api_key'), conf.get('iam_token')
        if not key and not token:
            token = yc('iam', 'create-token')
        self.auth = f'Api-Key {key}' if key else f'Bearer {token}'
        self.folder = os.environ.get('YC_FOLDER_ID') or conf.get('folder_id') or ('' if key else yc('config', 'get', 'folder-id'))
        self.chars = self.sent = 0

    def beat(self, line, speaker, rate, role=None, model=None):
        return trim(self.say(line, speaker, rate, role))

    def say(self, text, speaker, rate, role=None):
        import base64
        import urllib.request
        hints = [{'voice': speaker}, {'speed': str(rate)}] + ([{'role': role}] if role else [])
        body = {'text': text, 'hints': hints, 'loudnessNormalizationType': 'LUFS',
                'outputAudioSpec': {'rawAudio': {'audioEncoding': 'LINEAR16_PCM', 'sampleRateHertz': RATE_HZ}}}
        req = urllib.request.Request(self.URL, data=json.dumps(body).encode(), headers={
            'Authorization': self.auth, 'Content-Type': 'application/json', **({'x-folder-id': self.folder} if self.folder else {})})
        pcm = b''
        with urllib.request.urlopen(req, timeout=60) as r:
            for line in r:
                if line.strip():
                    msg = json.loads(line)
                    if 'error' in msg:
                        sys.exit(f"SpeechKit: {msg['error']}")
                    pcm += base64.b64decode(msg['result']['audioChunk']['data'])
        self.chars += len(text)
        self.sent += 1
        return np.frombuffer(pcm, np.int16).astype(np.float32) / 32768.0


class ElevenLabs:
    API = 'https://api.elevenlabs.io/v1'
    default_rate, default_speaker, default_model, paid = '1.0', None, 'eleven_v3', True

    def __init__(self):
        import os
        self.key = os.environ.get('ELEVENLABS_API_KEY') or config('elevenlabs').get('api_key')
        if not self.key:
            sys.exit('ElevenLabs: no key - set ELEVENLABS_API_KEY or "elevenlabs": {"api_key": …} in ~/.config/mediamaker/config.json')
        self.voices = {}
        self.hz = RATE_HZ  # pcm_48000 may need a paid plan: on a refusal fall back to pcm_24000 and resample
        self.chars = self.sent = 0

    def request(self, path, body=None):
        import urllib.error
        import urllib.request
        req = urllib.request.Request(self.API + path, data=json.dumps(body).encode() if body else None, headers={
            'xi-api-key': self.key, 'Content-Type': 'application/json', 'Accept': '*/*'})
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            raise RuntimeError(f'{e.code} {e.read().decode(errors="replace")[:400]}') from None

    def voice_id(self, speaker):
        if re.fullmatch(r'[A-Za-z0-9]{20}', speaker):
            return speaker
        if not self.voices:
            for v in json.loads(self.request('/voices'))['voices']:
                self.voices[v['name'].strip().lower()] = v['voice_id']
        found = self.voices.get(speaker.strip().lower()) or next(
            (i for n, i in self.voices.items() if n.split(' - ')[0].strip() == speaker.strip().lower()), None)
        if not found:
            sys.exit(f'ElevenLabs: no voice «{speaker}» in the account; voices: {", ".join(sorted(self.voices))}')
        return found

    def beat(self, line, speaker, rate, role=None, model=None):
        if not speaker:
            sys.exit('ElevenLabs: name a voice with --speaker (a voice id or a name from the account)')
        body = {'text': line, 'model_id': model or self.default_model,
                'voice_settings': {'speed': float(rate), 'stability': 0.5, 'similarity_boost': 0.75}}
        path = f'/text-to-speech/{self.voice_id(speaker)}?output_format=pcm_{self.hz}'
        try:
            pcm = self.request(path, body)
        except RuntimeError as e:
            if self.hz == RATE_HZ and 'output_format' in str(e):
                self.hz = 24000
                return self.beat(line, speaker, rate, role, model)
            sys.exit(f'ElevenLabs: {e}')
        self.chars += len(line)
        self.sent += 1
        audio = np.frombuffer(pcm, np.int16).astype(np.float32) / 32768.0
        if self.hz != RATE_HZ:
            n = int(len(audio) * RATE_HZ / self.hz)
            audio = np.interp(np.arange(n) * self.hz / RATE_HZ, np.arange(len(audio)), audio).astype(np.float32)
        return trim(audio)


def say(model, text, speaker, rate):
    ssml = f'<speak><prosody rate="{rate}">{text}</prosody></speak>'
    audio = model.apply_tts(ssml_text=ssml, speaker=speaker, sample_rate=RATE_HZ, put_accent=True, put_yo=True)
    return audio.numpy()


def trim(audio, floor=0.01, keep=0.03):
    loud = np.flatnonzero(np.abs(audio) > floor)
    if not len(loud):
        return audio
    k = int(keep * RATE_HZ)
    return audio[max(0, loud[0] - k):loud[-1] + k]


def say_beat(model, line, speaker, rate):
    """Each sentence on its own, trimmed, joined with SENTENCE seconds of silence."""
    parts = []
    for sentence in re.findall(r'[^.?!]+[.?!]*', line):
        if sentence.strip():
            parts += [trim(say(model, sentence.strip(), speaker, rate)), np.zeros(int(SENTENCE * RATE_HZ))]
    return np.concatenate(parts[:-1])


ENGINES = {'silero': Silero, 'speechkit': SpeechKit, 'elevenlabs': ElevenLabs}


def write(path, samples):
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE_HZ)
        w.writeframes((np.clip(samples, -1, 1) * 32767).astype(np.int16).tobytes())


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('folder', nargs='?', default='.')
    ap.add_argument('--speaker', help='Silero: eugene; SpeechKit: alexander; ElevenLabs: a voice name or id, no default')
    ap.add_argument('--rate', default=None, help='Silero: x-slow…x-fast (medium); SpeechKit: 0.1-3.0 (1.0); ElevenLabs: 0.7-1.2 (1.0)')
    ap.add_argument('--model', help='ElevenLabs: eleven_v3 (default), eleven_multilingual_v2, eleven_flash_v2_5')
    ap.add_argument('--engine', default='silero', choices=sorted(ENGINES))
    ap.add_argument('--role')
    ap.add_argument('--sample')
    a = ap.parse_args()
    folder = Path(a.folder).resolve()
    Engine = ENGINES[a.engine]
    a.rate = a.rate or Engine.default_rate
    a.speaker = a.speaker or Engine.default_speaker
    a.model = a.model or Engine.default_model
    engine = {}  # made on the first beat that is not in the cache: a cached video needs no model and no key

    def beat(line):
        if 'e' not in engine:
            engine['e'] = Engine()
        return engine['e'].beat(line, a.speaker, a.rate, a.role, a.model)

    if a.sample:
        out = folder / 'voice/samples' / f'{a.engine}-{a.speaker}-{a.rate}{"-" + a.role if a.role else ""}{"-" + a.model if a.model else ""}.wav'
        audio = beat(a.sample)
        write(out, audio)
        print(f'{out.name}: {len(audio) / RATE_HZ:.2f} s')
        return

    text = (folder / 'script.md').read_text(encoding='utf-8')
    m = re.search(r'## (?:Для синтеза|Voice text).*?```text\n(.*?)```', text, re.S)
    if not m or not m.group(1).strip():
        sys.exit('script.md: the «Для синтеза» block is empty — run sync.py first')
    lines = [l.strip() for l in m.group(1).splitlines() if l.strip()]

    # a beat already voiced with the same engine, voice, speed and text is taken from voice/cache/:
    # an edit of one beat pays SpeechKit for that beat only
    import hashlib
    cache = folder / 'voice/cache'
    parts, beats, t = [np.zeros(int(LEAD * RATE_HZ))], [], LEAD
    for i, line in enumerate(lines):
        key = hashlib.sha1((f'{a.engine}|{a.speaker}|{a.rate}|{a.role}|{SENTENCE}|{line}' + (f'|{a.model}' if a.model else '')).encode()).hexdigest()[:16]
        hit = cache / f'{key}.wav'
        if hit.exists():
            with wave.open(str(hit)) as w:
                audio = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768.0
        else:
            audio = beat(line)
            write(hit, audio)
        dur = len(audio) / RATE_HZ
        beats.append({'n': i, 't0': round(t, 3), 't1': round(t + dur, 3), 'text': line})
        parts += [audio, np.zeros(int(GAP * RATE_HZ))]
        t += dur + GAP
        print(f'beat {i}: {dur:5.2f} s  {line[:60]}')
    write(folder / 'voice/voice.wav', np.concatenate(parts))
    (folder / 'voice/beats.json').write_text(json.dumps(
        {'speaker': a.speaker, 'rate': a.rate, 'role': a.role, 'engine': a.engine,
         **({'model': a.model} if a.model else {}), 'beats': beats},
        ensure_ascii=False, indent=1), encoding='utf-8')
    paid = engine['e'].chars if 'e' in engine else 0
    sent = getattr(engine.get('e'), 'sent', 0)
    print(f'voice/voice.wav: {t:.2f} s, {len(beats)} beats' + (f', {a.engine}: {sent} paid requests, {paid} characters' if Engine.paid else ''))


if __name__ == '__main__':
    main()
