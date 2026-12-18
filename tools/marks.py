#!/usr/bin/env -S env -u NO_PROXY -u no_proxy uv run -q --script
# /// script
# requires-python = ">=3.10"
# dependencies = ["faster-whisper"]
# ///
"""Find when every word of a reel is spoken, and put the marks into reel.html.

    tools/marks.py [reel-folder] [--model small]

Takes voice/voice.wav and voice/beats.json (from voice.py) and the beats of script.md.
faster-whisper hears the words with their times; each beat's heard words are matched to
the words the voice was given («Для синтеза»), and those back to the words of the speech
(«GitHub Pages» was said as «гитхаб пейджес»). A word whisper missed gets a time between
its neighbours, by syllables. Writes voice/words.json and the VOICE block of reel.html
(/* VOICE:start */ … /* VOICE:end */): the page then runs on the voice, not its estimate.
Works for any voice, SpeechKit included: it needs only the sound and the text.
"""
import argparse
import difflib
import json
import os
import re
import subprocess
import sys
from pathlib import Path

for var in ('NO_PROXY', 'no_proxy'):
    os.environ.pop(var, None)
sys.path.insert(0, str(Path(__file__).parent))
import sync  # noqa: E402  the same reading of script.md

VOWELS = re.compile(r'[аеёиоуыэюяaeiouy]', re.I)


def norm(w):
    return re.sub(r'[^0-9a-zа-я]', '', w.lower().replace('ё', 'е'))


def syl(w):
    return max(1, len(VOWELS.findall(w)))


def load_audio(path):
    import numpy as np
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-f', 's16le', '-ac', '1', '-ar', '16000', '-'],
                         check=True, capture_output=True).stdout
    return np.frombuffer(raw, np.int16).astype(np.float32) / 32768.0


def voiced_tokens(say, pairs):
    """The words the voice says for one beat, each with the index of the speech word it stands for."""
    speech = [w for w in say.split() if w != '-']
    keys = [([norm(x) for x in a.split()], [norm(x) for x in z.split()]) for a, z in pairs]
    out, i = [], 0
    while i < len(speech):
        for key, said in keys:
            if [norm(w) for w in speech[i:i + len(key)]] == key:
                for j, s in enumerate(said):  # spread the said words over the written ones
                    out.append((s, i + min(len(key) - 1, j * len(key) // len(said))))
                i += len(key)
                break
        else:
            out.append((norm(speech[i]), i))
            i += 1
    return speech, out


def fill(times, weights, t0, t1):
    """Give every None a time between its timed neighbours, by weight."""
    n, i = len(times), 0
    while i < n:
        if times[i] is not None:
            i += 1
            continue
        j = i
        while j < n and times[j] is None:
            j += 1
        a = times[i - 1][1] if i > 0 else t0
        b = times[j][0] if j < n else t1
        b = max(b, a + 0.05 * (j - i))
        total = sum(weights[i:j])
        t = a
        for k in range(i, j):
            d = (b - a) * weights[k] / total
            times[k] = (t, t + d)
            t += d
        i = j
    return times


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('folder', nargs='?', default='.')
    ap.add_argument('--model', default='small')
    a = ap.parse_args()
    folder = Path(a.folder).resolve()
    text = (folder / 'script.md').read_text(encoding='utf-8')
    beats, pairs = sync.beats_from(text), sync.pronunciation_for(folder)
    vb = json.loads((folder / 'voice/beats.json').read_text(encoding='utf-8'))['beats']
    if len(vb) != len(beats):
        sys.exit(f'voice has {len(vb)} beats, script.md {len(beats)}: run sync.py and voice.py again')

    from faster_whisper import WhisperModel
    model = WhisperModel(a.model, device='cpu', compute_type='int8')
    # no initial_prompt: with the script as a prompt whisper stretched one word over four seconds
    segs, _ = model.transcribe(load_audio(folder / 'voice/voice.wav'), language='ru', word_timestamps=True,
                               vad_filter=False, beam_size=5)
    heard = [(norm(w.word), w.start, w.end) for s in segs for w in (s.words or []) if norm(w.word)]

    result = []
    for b, v in zip(beats, vb):
        speech, tokens = voiced_tokens(b['say'], pairs)
        mine = [h for h in heard if v['t0'] - 0.15 <= (h[1] + h[2]) / 2 <= v['t1'] + 0.15]
        times = [None] * len(tokens)
        sm = difflib.SequenceMatcher(a=[t for t, _ in tokens], b=[h[0] for h in mine], autojunk=False)
        matched = 0
        for blk in sm.get_matching_blocks():
            for k in range(blk.size):
                h = mine[blk.b + k]
                times[blk.a + k] = (max(h[1], v['t0']), min(h[2], v['t1']))
                matched += 1
        times = fill(times, [syl(t) for t, _ in tokens], v['t0'], v['t1'])
        words = []
        for i, w in enumerate(speech):
            own = [times[k] for k, (_, o) in enumerate(tokens) if o == i]
            words.append({'w': w, 't0': round(min(x[0] for x in own), 3), 't1': round(max(x[1] for x in own), 3)})
        result.append({'id': b['id'], 't0': v['t0'], 't1': v['t1'], 'words': words})
        print(f"{b['id']:6} {v['t1'] - v['t0']:5.2f} s  heard {matched}/{len(tokens)} words")

    voice = {'src': 'voice/voice.wav', 'beats': result}
    (folder / 'voice/words.json').write_text(json.dumps(voice, ensure_ascii=False, indent=1), encoding='utf-8')
    html = folder / 'reel.html'
    page = html.read_text(encoding='utf-8')
    block = ('/* VOICE:start (written by marks.py from voice/: run voice.py and marks.py again) */\n'
             f'const VOICE = {json.dumps(voice, ensure_ascii=False)};\n/* VOICE:end */')
    page, n = re.subn(r'/\* VOICE:start.*?/\* VOICE:end \*/', lambda _: block, page, flags=re.S)
    if n != 1:
        sys.exit('reel.html: no /* VOICE:start */ … /* VOICE:end */ block')
    html.write_text(page, encoding='utf-8')
    print('voice/words.json, reel.html: marks written')


if __name__ == '__main__':
    main()
