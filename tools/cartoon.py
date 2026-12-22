"""Check the tools, or take stills or the video of a cartoon: a Canvas page whose frame is draw(seconds).

The page is staged in a temporary copy with its controls hidden, draw(t) is driven by record.mjs's frame clock,
and the page's own mixed soundtrack is muxed in with FFmpeg. See references/cartoons.md."""
import argparse
import base64
import math
import os
from pathlib import Path
import re
import shutil
import subprocess as sp
import sys
import tempfile

ROOT = Path(__file__).resolve().parent.parent   # this media maker
SIZES = {"vertical": (1080, 1920), "landscape": (1920, 1080),
         "square": (1080, 1080), "portrait": (1080, 1350)}


def inspect_tools():
    node, ff = shutil.which("node"), shutil.which("ffmpeg")
    chrome = next((p for p in [
        os.getenv("CHROME"), "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "/Applications/Chromium.app/Contents/MacOS/Chromium",
        *[str(Path(os.getenv(k, "")) / "Google/Chrome/Application/chrome.exe")
          for k in ("PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA")],
        *[shutil.which(x) for x in ("google-chrome", "google-chrome-stable", "chromium", "chromium-browser")]
    ] if p and Path(p).is_file() and os.access(p, os.X_OK)), None)
    if node and int(sp.check_output([node, "-p", "process.versions.node.split('.')[0]"])) < 22:
        node = None
    if ff:
        encoders = sp.check_output([ff, "-hide_banner", "-encoders"], text=True)
        if "libx264" not in encoders or " aac " not in encoders:
            ff = None
    missing = []
    for label, path, estimate in [
        ("Node.js 22+", node, "roughly 25-60 MB"),
        ("Chrome or Chromium", chrome, "roughly 100-250 MB"),
        ("FFmpeg with libx264 and AAC", ff, "roughly 20-150 MB")]:
        if not path:
            missing.append(label)
        print(label, path or "missing, " + estimate, sep=": ")
    if missing:
        sys.exit("Missing tools. Check package sizes and tell the user before downloading.")
    return chrome


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("page", nargs="?", type=Path)
    parser.add_argument("--format", choices=SIZES, default="vertical")
    parser.add_argument("--seconds", type=float)
    parser.add_argument("--fps", type=int, default=30)
    parser.add_argument("--silent", action="store_true")
    parser.add_argument("--output", type=Path)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check", action="store_true")
    mode.add_argument("--shot", help="Comma-separated seconds")
    mode.add_argument("--record", action="store_true")
    args = parser.parse_args()
    chrome = inspect_tools()
    if args.check:
        return
    if not args.page or not args.seconds or not math.isfinite(args.seconds) or args.seconds <= 0 or args.fps < 1:
        parser.error("Provide a page, positive --seconds and positive FPS")
    if args.shot is not None and not all(0 <= float(t) < args.seconds for t in args.shot.split(",")):
        parser.error("Choose frames inside the film")
    page = args.page.resolve()
    html = page.read_text(encoding="utf-8")
    if not re.search(r"function\s+draw\s*\(", html):
        parser.error("Expected a classic script with function draw(seconds)")
    tracks = re.findall(r"data:audio/[\w.+-]+;base64,([A-Za-z0-9+/=]+)", html)
    if len(tracks) != (0 if args.silent else 1):
        parser.error("Embed one mixed audio track, or use --silent for a page without audio")
    out = args.output or page.parent / "out" / (page.stem + ("-shots" if args.shot else ""))
    if out.exists() and (args.record or not out.is_dir()):
        parser.error("Output exists. Choose a new --output directory.")
    w, h = SIZES[args.format]
    if not re.search(fr'<canvas\b[^>]*width=["\']{w}["\'][^>]*height=["\']{h}["\']', html):
        parser.error("Canvas dimensions must match --format (width before height)")
    bridge = """
<style>
html,body{margin:0!important;overflow:hidden!important}
body>*:not(canvas){display:none!important}
body>canvas{display:block!important;position:fixed!important;inset:0!important;
width:WIDTHpx!important;height:HEIGHTpx!important;max-width:none!important;max-height:none!important;
margin:0!important;border:0!important;border-radius:0!important;box-shadow:none!important;transform:none!important;filter:none!important}
</style>
<script>
window.HOW_LOOP=DURATION;
let cartoonClockMs=0;
window.HOW_START=()=>{cartoonClockMs=0;draw(0)};
window.HOW_TICK=ms=>{cartoonClockMs+=ms;draw(cartoonClockMs/1000)};
</script>"""
    bridge = bridge.replace("WIDTH", str(w * 1000 / max(w, h))).replace("HEIGHT", str(h * 1000 / max(w, h)))
    bridge = bridge.replace("DURATION", str(args.seconds * 1000))
    with tempfile.TemporaryDirectory(prefix="cartoon-") as tmp:
        folder = Path(tmp) / "film"
        folder.mkdir()
        source = folder / "index.html"
        end = re.search(r"</(?:body|html)\s*>", html, re.I)
        pos = end.start() if end else len(html)
        source.write_text(html[:pos] + bridge + html[pos:], encoding="utf-8")
        command = ["node", str(ROOT / "tools/record.mjs"), str(source), "--format", args.format, "--fps", str(args.fps)]
        if args.shot:
            command.extend(["--shot", args.shot])
        sp.run(command, env=dict(os.environ, CHROME=chrome), check=True)
        out.mkdir(parents=True, exist_ok=True)
        if args.shot:
            for src in (folder / "out").glob("*.png"):
                dest = out / src.name
                if dest.exists():
                    sys.exit(f"Choose a fresh shot directory. Already exists: {dest}")
                shutil.copyfile(src, dest)
                print(dest)
            return
        video, = (folder / "out").glob("*.mp4")
        dest = out / (page.stem + ".mp4")
        if tracks:
            audio = folder / "mix.audio"
            audio.write_bytes(base64.b64decode(tracks[0], validate=True))
            sp.run(["ffmpeg", "-v", "error", "-n", "-i", str(video), "-i", str(audio),
                    "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac",
                    "-b:a", "160k", "-af", "apad", "-t", str(args.seconds),
                    "-movflags", "+faststart", str(dest)], check=True)
        else:
            shutil.copyfile(video, dest)
        sp.run(["ffmpeg", "-v", "error", "-xerror", "-i", str(dest), "-f", "null", "-"], check=True)
        print(dest)


if __name__ == "__main__":
    main()
