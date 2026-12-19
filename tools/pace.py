#!/usr/bin/env python3
"""Measure the pace of any MP4, optionally using an existing words.json.

    python3 tools/pace.py video.mp4 [words.json]

Without word marks only picture measurements are printed. This tool never
transcribes audio and adds no model dependency.
"""
import json
import re
import subprocess
import sys
from pathlib import Path

import numpy as np

FPS = 30
WIDTH, HEIGHT = 54, 96


def command(*args):
    return subprocess.run(args, check=True, capture_output=True)


def video_duration(path):
    probe = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(path), "-f", "null", "-"],
                           capture_output=True, text=True)
    match = re.search(r"Duration: (\d+):(\d+):([\d.]+)", probe.stderr)
    if not match:
        raise RuntimeError(f"could not read duration: {path}")
    hours, minutes, seconds = match.groups()
    return int(hours) * 3600 + int(minutes) * 60 + float(seconds)


def flatten_words(path):
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    if isinstance(data, dict) and "beats" in data:
        return [word for beat in data["beats"] for word in beat.get("words", [])]
    if isinstance(data, dict):
        return data.get("words", [])
    return data


def measure(video, words_path=None):
    duration = video_duration(video)
    raw = command("ffmpeg", "-v", "error", "-i", str(video), "-vf",
                  f"fps={FPS},scale={WIDTH}:{HEIGHT},format=gray", "-f", "rawvideo", "-").stdout
    frames = np.frombuffer(raw, np.uint8).reshape(-1, HEIGHT, WIDTH).astype(np.float32)
    changes = np.abs(np.diff(frames, axis=0)).mean(axis=(1, 2)) if len(frames) > 1 else np.array([])
    threshold = max(2.0, float(np.percentile(changes, 80))) if len(changes) else 2.0
    hits = []
    for index in range(1, len(changes) - 1):
        if (changes[index] >= threshold and changes[index] >= changes[index - 1]
                and changes[index] >= changes[index + 1]
                and (not hits or index - hits[-1] >= round(.15 * FPS))):
            hits.append(index)
    stills, run = [], 0
    for change in [*changes, 999]:
        if change < .3:
            run += 1
        else:
            if run:
                stills.append(run / FPS)
            run = 0
    median_gap = float(np.median(np.diff(hits)) / FPS) if len(hits) > 1 else 0
    motion = float((changes > .6).mean() * 100) if len(changes) else 0
    longest = max(stills, default=0)

    lines = [f"pace: {duration:.2f}s"]
    if words_path:
        words = flatten_words(words_path)
        if words:
            lines[0] += f", {len(words)} words, {len(words) / duration:.2f} words/s, first word {float(words[0]['t0']):.2f}s"
        else:
            lines[0] += ", 0 words"
    lines.append(f"picture: {len(hits)} visual hits, {len(hits) / duration:.2f}/s, median {median_gap:.2f}s; motion {motion:.0f}%; longest still {longest:.2f}s")
    lines.append("targets: one visual hit every 1-1.5s; longest still about 1s or less; voice from the first frame")
    return "\n".join(lines)


if __name__ == "__main__":
    if len(sys.argv) not in (2, 3):
        raise SystemExit(__doc__)
    print(measure(*sys.argv[1:]))
