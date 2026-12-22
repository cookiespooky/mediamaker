#!/usr/bin/env python3
"""Set up a channel's folder and start a voiced video in it.

    python3 new.py <channel-folder> <slug> [--title "…"] [--lang ru] [--format vertical]   # a new video
    python3 new.py <channel-folder> --engine                                                # only refresh engine/

<channel-folder> holds brief.md, style.css, engine/ and one folder per video (and per loop or still).
--format: vertical (default), landscape, square, portrait — engine/formats.js.
What is missing is made from the tool's templates; brief.md, style.css and an existing video are
never overwritten. engine/ is the tool's copy and is replaced every time: never edit it there.
"""
import argparse
import datetime
import shutil
import subprocess
import sys
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent  # the media maker's root


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('root')
    ap.add_argument('slug', nargs='?')
    ap.add_argument('--title', default='')
    ap.add_argument('--lang', default='ru')
    ap.add_argument('--format', default='vertical', choices=['vertical', 'landscape', 'square', 'portrait'])
    ap.add_argument('--engine', action='store_true')
    a = ap.parse_args()
    root = Path(a.root).resolve()
    root.mkdir(parents=True, exist_ok=True)

    sfx = SKILL / 'engine' / 'sfx'
    if not sfx.is_dir():  # generated, not kept in git: the editing page plays these, the recorder reads the tool's own
        subprocess.run([sys.executable, str(SKILL / 'tools' / 'sfx.py'), str(sfx)], check=True)
    shutil.copytree(SKILL / 'engine', root / 'engine', dirs_exist_ok=True)
    print(f'engine/ <- {SKILL / "engine"}')
    for name in ('brief.md', 'style.css'):
        if not (root / name).exists():
            shutil.copy(SKILL / 'templates' / name, root / name)
            print(f'{name}: new, fill it before the first reel')
    if a.engine or not a.slug:
        return

    reel = root / a.slug
    if reel.exists():
        sys.exit(f'{reel} exists')
    reel.mkdir()
    fill = {'{slug}': a.slug, '{title}': a.title or a.slug, '{date}': datetime.date.today().isoformat(), '{lang}': a.lang, '{format}': a.format}
    for name in ('script.md', 'reel.html'):
        text = (SKILL / 'templates' / name).read_text(encoding='utf-8')
        for k, v in fill.items():
            text = text.replace(k, v)
        (reel / name).write_text(text, encoding='utf-8')
    subprocess.run([sys.executable, str(SKILL / 'tools/sync.py'), str(reel)], check=True)
    print(f'{reel}: script.md, reel.html')


if __name__ == '__main__':
    main()
