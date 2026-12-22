#!/usr/bin/env python3
"""The media maker's own check: run it after setup and before every commit.

    python3 check.py            # everything
    python3 check.py --quick    # without rendering (no Chrome needed)

1. Tools on the machine: node 22+, ffmpeg, Chrome (reported, never installed).
2. Syntax: every Python file compiles, every .js/.mjs passes `node --check`.
3. Formats: engine/formats.js is the one source (Node reads it; no size of a format is written elsewhere).
   Own voice: marks.py's matching of a person's recording to the beats, on the voiced example's heard words
   with one beat left unread (no whisper needed).
4. Sound, pace and rendering: generated effects; the voiced example mixed at the house levels; pace measurements;
   a frame and two-frame-per-beat sheet; the loop example and its seam; still templates.
5. Private data, stop words 0: no home paths; no word of the owner's list ~/.config/mediamaker/private-words
   (regular expressions, one a line; MEDIAMAKER_PRIVATE_WORDS overrides) and no name of a person from the vaults
   listed in ~/.config/mediamaker/name-vaults (their personalities/ and contacts/). The lists live outside the
   repository, so they never ship.
Nothing here calls a paid service.
"""
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
FAILS = []


def ok(cond, what):
    print(("  ok   " if cond else "  FAIL ") + what)
    if not cond:
        FAILS.append(what)


def run(*cmd, **kw):
    done = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, **kw)
    if done.returncode and "--verbose" in sys.argv:
        print("    $ " + " ".join(map(str, cmd)) + "\n    " + (done.stderr or done.stdout)[-600:].replace("\n", "\n    "))
    return done


def shipped():
    """The files a commit would carry: tracked plus untracked that .gitignore lets through."""
    out = run("git", "ls-files", "--cached", "--others", "--exclude-standard").stdout.split("\n")
    return [ROOT / f for f in out if f and (ROOT / f).is_file()]


def check_machine():
    print("machine")
    node = shutil.which("node")
    ver = run("node", "--version").stdout.strip() if node else ""
    ok(node and int(ver.lstrip("v").split(".")[0]) >= 22, f"node 22+ ({ver or 'missing'})")
    ok(shutil.which("ffmpeg"), "ffmpeg")
    chrome = run("node", "-e", "import('./tools/formats.mjs').then(m => console.log(m.findChrome()))")
    ok(chrome.returncode == 0, "Chrome or Chromium (CHROME=<path> to point at one)")


def check_syntax():
    print("syntax")
    bad = [p for p in ROOT.rglob("*.py") if ".git" not in p.parts and run(sys.executable, "-m", "py_compile", str(p)).returncode]
    ok(not bad, "Python compiles" + (f": {', '.join(map(str, bad))}" if bad else ""))
    bad = [p for p in list((ROOT / "tools").glob("*.mjs")) + list((ROOT / "engine").glob("*.js"))
           if run("node", "--check", str(p)).returncode]
    ok(not bad, "JavaScript parses" + (f": {', '.join(map(str, bad))}" if bad else ""))


def check_formats():
    print("formats")
    got = run("node", "-e", "import('./tools/formats.mjs').then(m => console.log(Object.entries(m.FORMATS)"
                            ".map(([k, f]) => k + ' ' + f.width + 'x' + f.height).join(',')))")
    ok(got.stdout.strip() == "vertical 1080x1920,landscape 1920x1080,square 1080x1080,portrait 1080x1350",
       "engine/formats.js: four formats " + got.stdout.strip())
    # a format's covered strips are numbers of formats.js only: the engine and the templates carry none
    stray = [str(p.relative_to(ROOT)) for p in list((ROOT / "engine").glob("reel.*")) + list((ROOT / "templates").glob("*"))
             if re.search(r"\b(?:230|480)px\b", p.read_text(encoding="utf-8"))]
    ok(not stray, "no platform zone is hard-coded" + (f": {', '.join(stray)}" if stray else ""))


def check_own_voice():
    print("own voice")
    import json
    sys.path.insert(0, str(ROOT / "tools"))
    import marks
    import sync
    ex = ROOT / "examples/voiced"
    beats = sync.beats_from((ex / "script.md").read_text(encoding="utf-8"))
    pairs = sync.pronunciation_for(ex)
    words = json.loads((ex / "voice/words.json").read_text(encoding="utf-8"))["beats"]
    # the recording as whisper would hear it: two seconds of silence first, the middle beat never read
    heard = [(marks.norm(w["w"]), w["t0"] + 2, w["t1"] + 2) for i, b in enumerate(words) if i != 1
             for w in b["words"] if marks.norm(w["w"])]
    vb, per = marks.own_beats(beats, pairs, heard)
    ok(len(vb) == len(beats) and all(a["t1"] <= b["t0"] for a, b in zip(vb, vb[1:])),
       "beats follow each other without overlap")
    ok(abs(vb[0]["t0"] - (words[0]["words"][0]["t0"] + 2 - marks.PAD)) < 0.01, "the first beat starts on its first word")
    ok(per[1][1] == 0 and vb[0]["t1"] <= vb[1]["t0"] < vb[1]["t1"] <= vb[2]["t0"],
       "an unread beat gets its time between its neighbours")


def same_png(a, b):
    return Path(a).read_bytes() == Path(b).read_bytes()


def check_render():
    print("rendering")
    ex = ROOT / "examples"
    with tempfile.TemporaryDirectory(dir=ROOT) as tmp:
        effects = Path(tmp) / "sfx"
        r = run(sys.executable, "tools/sfx.py", str(effects))
        made = sorted(path.stem for path in effects.glob("*.wav"))
        ok(r.returncode == 0 and made == ["hit", "pop", "riser", "tick", "whoosh"],
           "five original effects generate")
    r = run("node", "tools/record.mjs", "examples/voiced", "--shot", "5", timeout=180)
    ok(r.returncode == 0 and (ex / "voiced/out/shot-5.png").exists(), "voiced example: a frame at 5 s")
    r = run("node", "tools/record.mjs", "examples/voiced", "--sheet", timeout=180)
    ok(r.returncode == 0 and "page warnings" not in r.stderr and "6 frames (middle + end" in r.stdout,
       "voiced example: two sheet frames per beat, no page warnings")
    r = run("node", "tools/record.mjs", "examples/voiced", timeout=240)
    report_file = ex / "voiced/out/sound-report.json"
    try:
        import json
        report = json.loads(report_file.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        report = {}
    ok(r.returncode == 0 and abs(report.get("voiceLufs", 99) + 14) <= .5
       and report.get("voiceTruePeak", 99) <= -1.5 and report.get("truePeak", 99) <= -1.5
       and report.get("mixLufs", 99) <= report.get("voiceLufs", -99) + .5,
       "voiced example: voice near -14 LUFS, mix and true peak inside the house limits")
    r = run(sys.executable, "tools/pace.py", "examples/voiced/out/voiced.mp4",
            "examples/voiced/voice/words.json", timeout=120)
    ok(r.returncode == 0 and "visual hits" in r.stdout and "first word" in r.stdout,
       "pace.py measures the voiced example")
    loop = ex / "loop/out"
    r = run("node", "tools/record.mjs", "examples/loop", "--shot", "0,6,11.966", timeout=180)
    ok(r.returncode == 0, "loop example: frames at 0, 6 and the last")
    ok(r.returncode == 0 and same_png(loop / "shot-0.png", loop / "shot-11.966.png")
       and not same_png(loop / "shot-0.png", loop / "shot-6.png"), "loop example: the last frame equals the first (the seam)")
    with tempfile.TemporaryDirectory() as tmp:
        shots, film = Path(tmp) / "shots", Path(tmp) / "film"
        page = "examples/cartoon/cartoon.html"
        r = run(sys.executable, "tools/cartoon.py", page, "--seconds", "5", "--silent", "--shot", "0.5,1.95",
                "--output", str(shots), timeout=180)
        a, b = shots / "shot-v-0.5.png", shots / "shot-v-1.95.png"
        ok(r.returncode == 0 and a.exists() and b.exists() and not same_png(a, b),
           "cartoon example: draw(t) frames at 0.5 and 1.95 s differ")
        r = run(sys.executable, "tools/cartoon.py", page, "--seconds", "5", "--silent", "--fps", "15", "--record",
                "--output", str(film), timeout=240)
        info = run("ffmpeg", "-hide_banner", "-i", str(film / "cartoon.mp4")).stderr if r.returncode == 0 else ""
        length = re.search(r"Duration: (\d+):(\d+):([\d.]+)", info)
        seconds = int(length[1]) * 3600 + int(length[2]) * 60 + float(length[3]) if length else 0
        ok(abs(seconds - 5) < .2, "cartoon example: recorded, 5 s long")
    for name in ("post-card", "preview"):
        r = run("node", "tools/still.mjs", f"examples/stills/{name}.html", timeout=120)
        ok(r.returncode == 0 and (ex / f"stills/{name}.png").exists(), f"still template drawn: {name}")
    with tempfile.TemporaryDirectory() as tmp:
        page = Path(tmp) / "card" / "card.html"
        r = run("node", "tools/still.mjs", "new", "carousel", str(page))
        ok(r.returncode == 0 and page.exists(), "still.mjs new copies a template")
        r = run("node", "tools/still.mjs", str(page))
        ok(r.returncode == 1 and "TODO" in r.stderr and not page.with_suffix(".png").exists(), "a template with TODO places is refused")
        r = run(sys.executable, "tools/new.py", str(Path(tmp) / "ch"), "demo", "--title", "Demo", "--format", "landscape")
        made = Path(tmp) / "ch" / "demo" / "reel.html"
        ok(r.returncode == 0 and made.exists() and 'data-format="landscape"' in made.read_text(encoding="utf-8")
           and (Path(tmp) / "ch" / "engine" / "formats.js").exists(), "new.py starts a landscape video with its engine")


def check_private():
    print("private data")
    generic = re.compile(r"/Users/[A-Za-z]|/home/[a-z]|C:\\Users\\[A-Za-z]")
    conf = Path.home() / ".config" / "mediamaker"
    words_file = Path(os.environ.get("MEDIAMAKER_PRIVATE_WORDS", conf / "private-words"))
    fixed = []
    if words_file.is_file():
        fixed = [re.compile(w.strip(), re.I) for w in words_file.read_text(encoding="utf-8").splitlines()
                 if w.strip() and not w.startswith("#")]
    else:
        print(f"  note: no private word list at {words_file}; only home paths are checked")
    names = []
    vaults = conf / "name-vaults"
    for vault in (vaults.read_text(encoding="utf-8").split() if vaults.is_file() else []):
        for folder in ("personalities", "contacts"):
            for note in Path(vault, folder).glob("*.md"):
                for word in note.stem.split():
                    if len(word) >= 4 and word[0].isupper() and word.isalpha():
                        names.append(re.compile(rf"(?<!\w){re.escape(word)}(?!\w)", re.I))
    found = []
    for f in shipped():
        if f.resolve() == Path(__file__).resolve():
            continue
        try:
            text = f.read_text(encoding="utf-8")
        except (UnicodeDecodeError, OSError):
            continue
        for n, line in enumerate(text.splitlines(), 1):
            if generic.search(line) or any(p.search(line) for p in fixed + names):
                found.append(f"{f.relative_to(ROOT)}:{n}")
    for place in found:
        print(f"    {place}")
    ok(not found, f"stop words: {len(found)} ({len(fixed)} private words, {len(names)} names checked)")


def main():
    check_machine()
    check_syntax()
    check_formats()
    check_own_voice()
    if "--quick" not in sys.argv:
        check_render()
    check_private()
    print("all checks passed" if not FAILS else f"{len(FAILS)} failed")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
