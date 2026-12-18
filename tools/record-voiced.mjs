// Record a voiced page (reel.html) into an mp4 with its voice. Called by record.mjs.
//
//   node record.mjs [reel-folder]            # <reel>/out/<folder name>.mp4, the page's format, 30 fps
//   node record.mjs [reel-folder] --shot 12  # one frame at second 12: <reel>/out/shot-12.png
//   node record.mjs [reel-folder] --fps 60
//   node record.mjs [reel-folder] --sheet    # the middle of every beat on one picture: <reel>/out/sheet.png
//   node record.mjs [reel-folder] --sheet 1.5,3,8   # or these seconds
//
// The page draws any moment by itself: window.REEL.render(t). The recorder opens reel.html?record
// in headless Chrome, waits for REEL_READY (fonts loaded), and for each frame sets t and takes a
// screenshot; ffmpeg joins the frames with voice/voice.wav (if the page runs on the voice).
// Needs Google Chrome (or CHROME=<path>), ffmpeg and Node 22+ (global WebSocket).
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
import { format, findChrome } from './formats.mjs';

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); return i < 0 ? def : args[i + 1]; };
const folder = resolve(args.find((a, i) => !a.startsWith('--') && !(i > 0 && ['--fps', '--shot', '--sheet', '--format'].includes(args[i - 1]))) || '.');
const FPS = +opt('fps', 30), SHOT = opt('shot'), SHEET = args.includes('--sheet') ? (opt('sheet') || '') : null;
const page = readFileSync(join(folder, 'reel.html'), 'utf8');
const { width: W, height: H } = format((page.match(/<html[^>]*data-format="([a-z]+)"/) || [, 'vertical'])[1]);
const OUT = join(folder, 'out');
await mkdir(OUT, { recursive: true });

const chrome = findChrome();
const port = 9300 + Math.floor(Math.random() * 500);
const profile = await mkdtemp(join(tmpdir(), 'reel-chrome-'));
const browser = spawn(chrome, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
  '--hide-scrollbars', '--mute-audio', `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const closed = new Promise(r => browser.on('exit', r));
const done = async code => { browser.kill(); await closed; await rm(profile, { recursive: true, force: true, maxRetries: 5 }); process.exit(code); };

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
const info = await evaluate('({ d: REEL.duration, voice: REEL.voice, warn: [...REEL.warnings], mids: REEL.beats.map(b => (b.t0 + b.end) / 2) })');
if (info.warn.length) console.warn('page warnings: ' + info.warn.join(' · '));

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
  const times = SHEET.trim() && !SHEET.startsWith('--') ? SHEET.split(',').map(Number) : info.mids;
  const cols = Math.min(5, times.length), rows = Math.ceil(times.length / cols);
  const file = join(OUT, 'sheet.png');
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-i', '-',
    '-vf', `scale=${Math.round(270 * W / Math.max(W, H) * 16 / 9)}:-2,tile=${cols}x${rows}:nb_frames=${times.length}:padding=6:color=white`, '-frames:v', '1', file], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (const t of times) ff.stdin.write(await frame(t));
  ff.stdin.end();
  await new Promise(r => ff.on('close', r));
  console.log(`${file}: ${times.map(t => t.toFixed(1)).join(', ')} s`);
  await done(0);
}

const file = join(OUT, basename(folder) + '.mp4');
const audio = info.voice ? ['-i', join(folder, info.voice)] : [];
const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-', ...audio,
  '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-r', String(FPS),
  ...(info.voice ? ['-c:a', 'aac', '-b:a', '192k', '-af', 'apad', '-shortest'] : ['-an']),
  '-movflags', '+faststart', file], { stdio: ['pipe', 'inherit', 'inherit'] });
const n = Math.round(info.d * FPS);
const started = Date.now();
for (let f = 0; f < n; f++) {
  const png = await frame(f / FPS);
  if (!ff.stdin.write(png)) await new Promise(r => ff.stdin.once('drain', r));
  if (f % FPS === 0) process.stdout.write(`\r${(f / FPS).toFixed(0)} / ${info.d.toFixed(0)} s`);
}
ff.stdin.end();
const code = await new Promise(r => ff.on('close', r));
console.log(`\r${file}: ${n} frames, ${info.d.toFixed(2)} s, ${info.voice ? 'with voice' : 'no voice'}, ${((Date.now() - started) / 1000).toFixed(0)} s to record`);
await done(code);
