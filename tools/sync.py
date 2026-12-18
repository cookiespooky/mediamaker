#!/usr/bin/env python3
"""Carry a reel's texts from script.md into reel.html and build the text for the voice.

    python3 sync.py [reel-folder]        # default: the current folder

Section names may be Russian or English: Такты / Beats, Произношение / Pronunciation,
Для синтеза / Voice text.

script.md is the one place the texts are edited. Its beat table has five columns:
#, speech, card, highlight, picture. The # column names the beat: hook, stake, a step
number, loop, call (in Russian: хук, ставка, 1…N, петля, призыв).

What it writes:
- reel.html, between /* BEATS:start */ and /* BEATS:end */: STEPS and BEATS;
- script.md, the ```text block under «Для синтеза»: the speech with the pronunciation
  lists applied (the reel's own in script.md, then the channel's in ../brief.md) and « - » turned into a comma.
It reports scenes that the beats name but reel.html lacks; the page itself reports
words a scene waits for that the speech no longer has.
"""
import json
import re
import sys
from pathlib import Path

IDS = {'хук': 'hook', 'ставка': 'stake', 'петля': 'loop', 'призыв': 'cta',
       'hook': 'hook', 'stake': 'stake', 'loop': 'loop', 'cta': 'cta'}


ALIASES = {'Такты': 'Beats', 'Произношение': 'Pronunciation', 'Для синтеза': 'Voice text'}


def section(text, title, required=True):
    names = '|'.join(re.escape(x) for x in (title, ALIASES.get(title, title)))
    m = re.search(rf'^## (?:{names})\s*$(.*?)(?=^## |\Z)', text, re.M | re.S)
    if not m:
        if required:
            sys.exit(f'script.md: no section «{title}»')
        return ''
    return m.group(1)


def beats_from(text):
    rows = [l for l in section(text, 'Такты').splitlines() if l.startswith('|')]
    beats = []
    for row in rows[2:]:  # header and the |---| line
        cells = [c.strip() for c in row.strip().strip('|').split('|')]
        if len(cells) < 4:
            sys.exit(f'script.md: a beat row needs at least 4 columns: {row}')
        tag, say, card, keys = cells[:4]
        beat = {'id': IDS.get(tag.lower()), 'say': say, 'card': card,
                'key': [k.strip().lower() for k in keys.split(',') if k.strip()]}
        if tag.isdigit():
            beat['id'], beat['step'] = f's{tag}', int(tag)
        if not beat['id']:
            sys.exit(f'script.md: unknown beat «{tag}» (хук, ставка, номер шага, петля, призыв)')
        beats.append(beat)
    return beats


def pronunciation(text):
    pairs = []
    for line in section(text, 'Произношение', required=False).splitlines():
        m = re.match(r'\s*-\s*(.+?)\s*→\s*(.+?)\s*(?:\(.*\))?\s*$', line)
        if m:
            pairs.append((m.group(1), m.group(2)))
    return pairs


def pronunciation_for(folder):
    """The reel's own list first, then the channel's (brief.md one folder up)."""
    pairs = pronunciation((folder / 'script.md').read_text(encoding='utf-8'))
    brief = folder.parent / 'brief.md'
    if brief.exists():
        pairs += pronunciation(brief.read_text(encoding='utf-8'))
    return pairs


def voice_text(beats, pairs):
    lines = []
    for b in beats:
        s = b['say']
        for a, z in pairs:
            s = s.replace(a, z)
        lines.append(s.replace(' - ', ', '))
    return '\n'.join(lines)


def main():
    folder = Path(sys.argv[1] if len(sys.argv) > 1 else '.').resolve()
    script, html = folder / 'script.md', folder / 'reel.html'
    text = script.read_text(encoding='utf-8')
    beats = beats_from(text)
    steps = sum(1 for b in beats if 'step' in b)

    block = (f'/* BEATS:start (written by sync.py from script.md: edit there) */\n'
             f'const STEPS = {steps};\nconst BEATS = [\n'
             + ''.join(f'  {json.dumps(b, ensure_ascii=False)},\n' for b in beats)
             + '];\n/* BEATS:end */')
    page = html.read_text(encoding='utf-8')
    new, n = re.subn(r'/\* BEATS:start.*?/\* BEATS:end \*/', lambda _: block, page, flags=re.S)
    if n != 1:
        sys.exit('reel.html: no /* BEATS:start */ … /* BEATS:end */ block')
    html.write_text(new, encoding='utf-8')

    voice = voice_text(beats, pronunciation_for(folder))
    text, n = re.subn(r'(## (?:Для синтеза|Voice text).*?```text\n).*?(```)', lambda m: m.group(1) + voice + '\n' + m.group(2), text, flags=re.S)
    if n != 1:
        sys.exit('script.md: no ```text block under «Для синтеза»')
    script.write_text(text, encoding='utf-8')

    scenes = set(re.findall(r'^\s{2}(\w+): \{\s*$', new, re.M))
    missing = [b['id'] for b in beats if b['id'] not in scenes]
    words = sum(len([w for w in b['say'].split() if w != '-']) for b in beats)
    print(f'{len(beats)} beats, {steps} steps, {words} words -> reel.html, voice text -> script.md')
    if missing:
        print('no scene in reel.html for: ' + ', '.join(missing))


if __name__ == '__main__':
    main()
