// Record a voiced page (reel.html) into an mp4 with its voice. Called by record.mjs.
//
//   node record.mjs [reel-folder]            # <reel>/out/<folder name>.mp4, the page's format, 30 fps
//   node record.mjs [reel-folder] --shot 12  # one frame at second 12: <reel>/out/shot-12.png
//   node record.mjs [reel-folder] --fps 60
//   node record.mjs [reel-folder] --sheet    # middle + end of every beat, in pairs: <reel>/out/sheet.png
//   node record.mjs [reel-folder] --sheet 1.5,3,8   # or these seconds
//   node record.mjs [reel-folder] --no-sfx   # normalised voice, without effects
//
// The page draws any moment by itself: window.REEL.render(t). The recorder opens reel.html?record
// in headless Chrome, waits for REEL_READY (fonts loaded), and for each frame sets t and takes a
// screenshot; ffmpeg joins the frames with voice/voice.wav (if the page runs on the voice).
// Needs Google Chrome (or CHROME=<path>), ffmpeg and Node 22+ (global WebSocket).
import { spawn, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, basename } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { existsSync, readFileSync } from 'node:fs';
import { format, findChrome, freePort } from './formats.mjs';
// Windows has no python3 command: its installer names it python.
const PYTHON = process.platform === 'win32' ? 'python' : 'python3';

const here = dirname(fileURLToPath(import.meta.url));

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); return i < 0 ? def : args[i + 1]; };
const folder = resolve(args.find((a, i) => !a.startsWith('--') && !(i > 0 && ['--fps', '--shot', '--sheet', '--format'].includes(args[i - 1]))) || '.');
const FPS = +opt('fps', 30), SHOT = opt('shot'), SHEET = args.includes('--sheet') ? (opt('sheet') || '') : null;
const NO_SFX = args.includes('--no-sfx');
const page = readFileSync(join(folder, 'reel.html'), 'utf8');
const { width: W, height: H } = format((page.match(/<html[^>]*data-format="([a-z]+)"/) || [, 'vertical'])[1]);
const OUT = join(folder, 'out');
await mkdir(OUT, { recursive: true });

const chrome = findChrome();
const port = await freePort();
const profile = await mkdtemp(join(tmpdir(), 'reel-chrome-'));
const browser = spawn(chrome, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
  '--hide-scrollbars', '--mute-audio', `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const closed = new Promise(r => browser.on('exit', r));
const done = async code => { browser.kill(); await closed; await rm(profile, { recursive: true, force: true, maxRetries: 5 }); process.exit(code); };
process.on('uncaughtException', error => { console.error(error); void done(1); });

let ws;
for (let i = 0; i < 50 && !ws; i++) {
  try { const t = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); ws = new WebSocket(t.find(x => x.type === 'page').webSocketDebuggerUrl); }
  catch { await sleep(200); }
}
if (!ws) { console.error('Chrome did not start'); await done(1); }
await new Promise(r => ws.onopen = r);
let id = 0; const wait = {};
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && wait[m.id]) { wait[m.id](m); delete wait[m.id]; } };
const send = async (method, params = {}) => {
  const m = await new Promise(r => { wait[++id] = r; ws.send(JSON.stringify({ id, method, params })); });
  if (m.error) throw new Error(method + ': ' + m.error.message);
  return m.result;
};
const evaluate = async expression => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;

await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: pathToFileURL(join(folder, 'reel.html')).href + '?record' });
for (let i = 0; i < 100 && !(await evaluate('!!window.REEL_READY').catch(() => false)); i++) await sleep(100);
if (!(await evaluate('!!window.REEL_READY'))) { console.error('the page did not get ready'); await done(1); }
await evaluate('Promise.all([...document.fonts].map(f => f.load().catch(() => null))).then(() => document.fonts.ready).then(() => true)');   // every declared face: a later beat must not catch a font mid-way
const info = await evaluate(`({ d: REEL.duration, voice: REEL.voice, sounds: REEL.sounds, warn: [...REEL.warnings],
  pairs: REEL.beats.flatMap(b => [(b.t0 + b.end) / 2, Math.max(b.t0, b.end - 0.1)]) })`);
if (info.warn.length) console.warn('page warnings: ' + info.warn.join(' · '));
// a channel's engine/ older than the sound plan has no REEL.sounds: record without effects and say how to refresh it
if (!Array.isArray(info.sounds)) { info.sounds = []; if (info.voice) console.warn('engine/ has no sound plan: no effects; refresh it with tools/new.py <channel> --engine'); }

const frame = async t => {
  await evaluate(`REEL.render(${t})`);
  return Buffer.from((await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: W, height: H, scale: 1 } })).data, 'base64');
};

if (SHOT != null) {
  const file = join(OUT, `shot-${SHOT}.png`);
  await writeFile(file, await frame(+SHOT));
  console.log(file);
  await done(0);
}

if (SHEET != null) {
  const chosen = SHEET.trim() && !SHEET.startsWith('--');
  const times = chosen ? SHEET.split(',').map(Number) : info.pairs;
  const cols = chosen ? Math.min(5, times.length) : 2, rows = Math.ceil(times.length / cols);
  const file = join(OUT, 'sheet.png');
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-i', '-',
    '-vf', `scale=${Math.round(270 * W / Math.max(W, H) * 16 / 9)}:-2,tile=${cols}x${rows}:nb_frames=${times.length}:padding=6:color=white`, '-frames:v', '1', file], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (const t of times) ff.stdin.write(await frame(t));
  ff.stdin.end();
  await new Promise(r => ff.on('close', r));
  console.log(`${file}: ${times.length} frames${chosen ? '' : ' (middle + end of each beat)'}: ${times.map(t => t.toFixed(1)).join(', ')} s`);
  await done(0);
}

const file = join(OUT, basename(folder) + '.mp4');
const picture = info.voice ? join(OUT, '.' + basename(folder) + '-picture.mp4') : file;
const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-',
  '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-r', String(FPS),
  '-an', '-movflags', '+faststart', picture], { stdio: ['pipe', 'inherit', 'inherit'] });
const n = Math.round(info.d * FPS);
const started = Date.now();
for (let f = 0; f < n; f++) {
  const png = await frame(f / FPS);
  if (!ff.stdin.write(png)) await new Promise(r => ff.stdin.once('drain', r));
  if (f % FPS === 0) process.stdout.write(`\r${(f / FPS).toFixed(0)} / ${info.d.toFixed(0)} s`);
}
ff.stdin.end();
const code = await new Promise(r => ff.on('close', r));
if (code) await done(code);

if (info.voice) {
  const work = await mkdtemp(join(OUT, '.sound-'));
  const soundsFile = join(work, 'sounds.json');
  const sounds = NO_SFX ? [] : info.sounds;
  await writeFile(soundsFile, JSON.stringify(sounds));
  const sfxDir = resolve(here, '../engine/sfx');
  if (sounds.length) {
    const made = spawnSync(PYTHON, [join(here, 'sfx.py'), sfxDir], { stdio: 'inherit' });
    if (made.status) { await rm(work, { recursive: true, force: true }); await done(made.status ?? 1); }
  }
  const words = join(folder, 'voice/words.json');
  const mixArgs = [join(here, 'sound.py'), picture, join(folder, info.voice), file, join(OUT, 'sound-report.json'),
    '--sounds', soundsFile, '--sfx-dir', sfxDir];
  if (existsSync(words)) mixArgs.push('--words', words);
  const mixed = spawnSync(PYTHON, mixArgs, { stdio: 'inherit' });
  await rm(work, { recursive: true, force: true });
  await rm(picture, { force: true });
  if (mixed.status) await done(mixed.status ?? 1);
}

console.log(`\r${file}: ${n} frames, ${info.d.toFixed(2)} s, ${info.voice ? (NO_SFX ? 'normalised voice, no effects' : `${info.sounds.length} planned effects`) : 'no voice'}, ${((Date.now() - started) / 1000).toFixed(0)} s to record`);
const paceArgs = [join(here, 'pace.py'), file];
const words = join(folder, 'voice/words.json');
if (existsSync(words)) paceArgs.push(words);
const paced = spawnSync(PYTHON, paceArgs, { stdio: 'inherit' });
await done(paced.status ?? 0);
