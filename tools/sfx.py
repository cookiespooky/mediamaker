#!/usr/bin/env python3
"""Generate the media maker's small, original sound-effect set.

The sounds are deterministic 48 kHz mono WAV files made from oscillators and
seeded noise. No recordings or third-party samples are used.

    python3 tools/sfx.py [engine/sfx]
"""
import math
import sys
import wave
from pathlib import Path

import numpy as np

SR = 48_000


def clock(seconds):
    return np.arange(round(seconds * SR), dtype=np.float64) / SR


def noise(size, seed):
    return np.random.default_rng(seed).standard_normal(size)


def band(samples, low, high):
    spectrum = np.fft.rfft(samples)
    frequencies = np.fft.rfftfreq(len(samples), 1 / SR) + 1e-9
    skirt = 1 / (1 + (low / frequencies) ** 8) / (1 + (frequencies / high) ** 8)
    return np.fft.irfft(spectrum * skirt, len(samples))


def phase(frequency):
    return 2 * np.pi * np.cumsum(frequency) / SR


def finish(samples, attack=.004, release=.015):
    samples = np.asarray(samples, dtype=np.float64).copy()
    a, r = max(1, round(attack * SR)), max(1, round(release * SR))
    samples[:a] *= np.sin(np.linspace(0, np.pi / 2, a)) ** 2
    samples[-r:] *= np.cos(np.linspace(0, np.pi / 2, r)) ** 2
    peak = np.max(np.abs(samples)) or 1
    return samples / peak * 10 ** (-3 / 20)


def whoosh():
    t = clock(.34)
    u = t / t[-1]
    body = band(noise(len(t), 101), 450, 8_000)
    sweep = np.sin(np.pi * np.clip(u / .62, 0, 1)) ** 2
    tail = np.where(u <= .62, 1, np.exp(-(u - .62) * 7))
    return finish(body * sweep * tail)


def pop():
    t = clock(.14)
    frequency = 720 * np.exp(-t / .035) + 230
    tone = np.sin(phase(frequency)) + .18 * np.sin(phase(frequency * 2.03))
    return finish(tone * np.exp(-t / .035), release=.025)


def tick():
    t = clock(.055)
    tap = band(noise(len(t), 202), 1_800, 11_000) * np.exp(-t / .004)
    body = .45 * np.sin(2 * np.pi * 520 * t) * np.exp(-t / .012)
    return finish(tap + body, release=.01)


def hit():
    t = clock(.42)
    frequency = 150 * np.exp(-t / .045) + 48
    low = np.sin(phase(frequency)) * np.exp(-t / .105)
    snap = band(noise(len(t), 303), 650, 7_500) * np.exp(-t / .025)
    return finish(low + .35 * snap, release=.05)


def riser():
    t = clock(1.6)
    u = t / t[-1]
    airy = band(noise(len(t), 404), 350, 10_000)
    carrier = np.sin(phase(180 * (1_100 / 180) ** u))
    pulse = .78 + .22 * np.sin(2 * np.pi * (2.2 * t + 1.5 * t * t))
    return finish((airy + .22 * carrier) * u ** 2.15 * pulse, attack=.025, release=.008)


EFFECTS = {"whoosh": whoosh, "pop": pop, "tick": tick, "hit": hit, "riser": riser}


def write(path, samples):
    data = np.clip(samples * 32767, -32768, 32767).astype("<i2")
    with wave.open(str(path), "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(SR)
        out.writeframes(data.tobytes())


def generate(folder):
    folder.mkdir(parents=True, exist_ok=True)
    for name, make in EFFECTS.items():
        write(folder / f"{name}.wav", make())
    return sorted(folder.glob("*.wav"))


if __name__ == "__main__":
    destination = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parents[1] / "engine/sfx"
    made = generate(destination)
    print("generated: " + ", ".join(str(path) for path in made))
