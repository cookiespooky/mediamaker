#!/usr/bin/env python3
"""Normalise a reel's voice, mix its planned effects, mux it, and report levels.

Called by record-voiced.mjs. The video passed here has no audio.
"""
import argparse
import json
import math
import re
import subprocess
import tempfile
import wave
from pathlib import Path

import numpy as np

SR = 48_000
VOICE_LUFS = -14.0
TRUE_PEAK = -1.5
ENCODE_MARGIN = .9


def run(*args, **kwargs):
    return subprocess.run(args, check=True, capture_output=True, text=True, **kwargs)


def loudness(path):
    result = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-map", "0:a:0",
                             "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True)
    summary = result.stderr[result.stderr.rfind("Summary:"):]
    loud = re.search(r"I:\s*(-?[\d.]+) LUFS", summary)
    peak = re.search(r"Peak:\s*(-?inf|-?[\d.]+) dBFS", summary)
    if not loud or not peak:
        raise RuntimeError(f"could not measure loudness: {path}")
    return float(loud.group(1)), -120.0 if peak.group(1) == "-inf" else float(peak.group(1))


def video_duration(path):
    probe = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(path), "-f", "null", "-"],
                           capture_output=True, text=True)
    match = re.search(r"Duration: (\d+):(\d+):([\d.]+)", probe.stderr)
    if not match:
        raise RuntimeError(f"could not read duration: {path}")
    hours, minutes, seconds = match.groups()
    return int(hours) * 3600 + int(minutes) * 60 + float(seconds)


def normalise_voice(source, destination):
    target_peak = TRUE_PEAK - ENCODE_MARGIN
    first = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(source), "-af",
                            f"loudnorm=I={VOICE_LUFS}:TP={target_peak}:LRA=11:print_format=json",
                            "-f", "null", "-"], capture_output=True, text=True, check=True)
    blocks = re.findall(r"\{[\s\S]*?\}", first.stderr)
    if not blocks:
        raise RuntimeError("ffmpeg loudnorm did not return its first-pass measurements")
    measured = json.loads(blocks[-1])
    filt = (f"loudnorm=I={VOICE_LUFS}:TP={target_peak}:LRA=11:"
            f"measured_I={measured['input_i']}:measured_TP={measured['input_tp']}:"
            f"measured_LRA={measured['input_lra']}:measured_thresh={measured['input_thresh']}:"
            f"offset={measured['target_offset']}:linear=false:print_format=summary")
    current = destination.with_name(destination.stem + "-loudnorm.wav")
    run("ffmpeg", "-y", "-v", "error", "-i", str(source), "-af", filt,
        "-ar", str(SR), "-ac", "1", "-c:a", "pcm_s16le", str(current))
    # Very short speech with isolated high peaks can finish below loudnorm's
    # integrated target because the true-peak ceiling wins. Correct that small
    # remainder behind a ceiling; the EBU pass above still determines the shape.
    ceiling = 10 ** (target_peak / 20)
    for index in range(4):
        integrated, _ = loudness(current)
        correction = VOICE_LUFS - integrated
        if abs(correction) <= .15:
            break
        corrected = destination.with_name(destination.stem + f"-corrected-{index}.wav")
        run("ffmpeg", "-y", "-v", "error", "-i", str(current), "-af",
            f"volume={correction}dB,alimiter=limit={ceiling}:attack=5:release=50:level=false",
            "-ar", str(SR), "-ac", "1", "-c:a", "pcm_s16le", str(corrected))
        current.unlink()
        current = corrected
    current.replace(destination)


def read_wav(path):
    with wave.open(str(path), "rb") as source:
        if source.getsampwidth() != 2:
            raise RuntimeError(f"expected 16-bit WAV: {path}")
        channels = source.getnchannels()
        values = np.frombuffer(source.readframes(source.getnframes()), dtype="<i2").astype(np.float64) / 32768
        return values.reshape(-1, channels).mean(axis=1)


def write_wav(path, samples):
    values = np.clip(samples, -1, 1) * 32767
    with wave.open(str(path), "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(SR)
        out.writeframes(values.astype("<i2").tobytes())


def words_from(path):
    if not path or not Path(path).is_file():
        return []
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    if isinstance(data, dict) and "beats" in data:
        return [word for beat in data["beats"] for word in beat.get("words", [])]
    return data.get("words", data) if isinstance(data, dict) else data


def max_window_rms(samples, seconds=.1):
    size = max(1, round(seconds * SR))
    if len(samples) <= size:
        return math.sqrt(float(np.mean(samples * samples)))
    cumulative = np.concatenate(([0.0], np.cumsum(samples * samples)))
    energy = (cumulative[size:] - cumulative[:-size]) / size
    return math.sqrt(float(np.max(energy)))


def speech_gain(length, words):
    gain = np.ones(length)
    duck = 10 ** (-4 / 20)
    ramp = round(.012 * SR)
    for word in words:
        start = max(0, round(float(word["t0"]) * SR))
        end = min(length, round(float(word["t1"]) * SR))
        if end <= start:
            continue
        gain[start:end] = np.minimum(gain[start:end], duck)
        left = max(0, start - ramp)
        right = min(length, end + ramp)
        if start > left:
            gain[left:start] = np.minimum(gain[left:start], np.linspace(1, duck, start - left, endpoint=False))
        if right > end:
            gain[end:right] = np.minimum(gain[end:right], np.linspace(duck, 1, right - end, endpoint=False))
    return gain


def make_bus(length, voice, sounds, sfx_dir, words):
    bus = np.zeros(length)
    voice_level = max_window_rms(voice)
    target = voice_level * 10 ** (-8 / 20)
    played = []
    for cue in sounds:
        source = sfx_dir / f"{cue['name']}.wav"
        if not source.is_file():
            raise RuntimeError(f"unknown sound effect: {cue['name']}")
        effect = read_wav(source)
        effect_level = max_window_rms(effect) or 1
        gain = min(target / effect_level, voice_level * 10 ** (-4 / 20) / effect_level)
        effect = effect * gain
        start = max(0, round(float(cue["at"]) * SR))
        stop = min(length, start + len(effect))
        if stop > start:
            bus[start:stop] += effect[:stop - start]
            played.append({"name": cue["name"], "at": round(float(cue["at"]), 3)})
    duck = speech_gain(length, words)
    return bus * duck, played, float(np.count_nonzero(duck < .999) / SR)


def mux(video, audio, output):
    run("ffmpeg", "-y", "-v", "error", "-i", str(video), "-i", str(audio),
        "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
        "-af", "apad", "-shortest", "-movflags", "+faststart", str(output))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("video")
    parser.add_argument("voice")
    parser.add_argument("output")
    parser.add_argument("report")
    parser.add_argument("--words")
    parser.add_argument("--sounds")
    parser.add_argument("--sfx-dir", required=True)
    args = parser.parse_args()

    video, voice, output = Path(args.video), Path(args.voice), Path(args.output)
    sounds = json.loads(Path(args.sounds).read_text(encoding="utf-8")) if args.sounds else []
    words = words_from(args.words)
    duration = video_duration(video)

    with tempfile.TemporaryDirectory(dir=output.parent) as temporary:
        temporary = Path(temporary)
        normal = temporary / "voice.wav"
        mix_file = temporary / "mix.wav"
        normalise_voice(voice, normal)
        voice_lufs, voice_peak = loudness(normal)
        voice_samples = read_wav(normal)
        length = max(round(duration * SR), len(voice_samples))
        voice_samples = np.pad(voice_samples, (0, max(0, length - len(voice_samples))))[:length]
        bus, played, ducked = make_bus(length, voice_samples, sounds, Path(args.sfx_dir), words)

        bus_trim = 0.0
        note = "effects bus passed without extra trim"
        while True:
            gain = 10 ** (bus_trim / 20)
            mixed = voice_samples + bus * gain
            sample_peak = 20 * math.log10(max(float(np.max(np.abs(mixed))), 1e-9))
            sample_ceiling = TRUE_PEAK - .1
            if sample_peak > sample_ceiling and bus_trim > -30:
                bus_trim -= max(1.0, sample_peak - sample_ceiling)
                note = "effects bus turned down to protect the voice and true peak"
                continue
            write_wav(mix_file, mixed)
            mux(video, mix_file, output)
            mix_lufs, peak = loudness(output)
            if not played:
                if peak > TRUE_PEAK + .01 or abs(mix_lufs - voice_lufs) > .5:
                    raise RuntimeError("normalised voice is outside the house mix limits")
                break
            if (peak <= TRUE_PEAK + .01) and (mix_lufs <= voice_lufs + .5):
                break
            bus_trim -= max(1.0, peak - TRUE_PEAK, mix_lufs - voice_lufs - .5)
            note = "effects bus turned down after measuring the encoded mix"
            if bus_trim < -30:
                raise RuntimeError("could not keep the effects bus inside the house mix limits")

    report = {
        "voiceLufs": round(voice_lufs, 2),
        "voiceTruePeak": round(voice_peak, 2),
        "mixLufs": round(mix_lufs, 2),
        "truePeak": round(peak, 2),
        "busTrim": round(bus_trim, 2),
        "sounds": played,
        "duckedSeconds": round(ducked, 2),
        "note": note if played else "voice normalised; no effects were mixed",
    }
    Path(args.report).write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"sound: voice {voice_lufs:.1f} LUFS, mix {mix_lufs:.1f} LUFS, true peak {peak:.1f} dBTP, {len(played)} effects")


if __name__ == "__main__":
    main()
