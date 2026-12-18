// Record a silent loop page into an mp4, or take frames to check it. Called by record.mjs.
//
//   node record-loop.mjs <page.html> [--format landscape|vertical|square|portrait] [--shot 3,9,14] [--fps 30]
//
// The page builds its frame on engine/loop.js and calls L.go(loopMs, run). Time is the page's own: before each
// frame the recorder calls HOW_TICK(1000/FPS), so timers and CSS transitions land on exact frames. The loop
// lasts window.HOW_LOOP ms and its last frame equals the first: the mp4 repeats without a seam.
// Output: <page folder>/out/<folder name><tag>.mp4, frames out/shot<tag>-<s>.png (tag: -v, -square, -portrait).
// Needs Chrome and ffmpeg. The page is served over a local address from the nearest folder that holds the page
// and every file it links, so ../style.css and ../../style.css both resolve.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile, rm, mkdtemp } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname, dirname, resolve, basename, relative, sep } from 'node:path';
import { format, findChrome } from './formats.mjs';

const argv = process.argv.slice(2);
const arg = (name, def) => { const i = argv.indexOf('--' + name); return i < 0 ? def : argv[i + 1]; };
const PAGE_FILE = resolve(argv[0] || '');
const FPS = +arg('fps', 30), SHOT = arg('shot');
const BY_PAGE = { 'vertical.html': 'vertical', 'square.html': 'square', 'portrait.html': 'portrait' };
const FORMAT = arg('format', argv.includes('--v') ? 'vertical' : BY_PAGE[basename(PAGE_FILE)] || 'landscape');
// the loop's frame in CSS px (loop.css: .f, .f.v, .f.sq, .f.pt) and the scale that gives the output size
const FRAME = { landscape: [1000, 562.5], vertical: [562.5, 1000], square: [1000, 1000], portrait: [800, 1000] };
const TAG = { landscape: '', vertical: '-v', square: '-square', portrait: '-portrait' }[FORMAT];
const OUTF = format(FORMAT), [W, H] = FRAME[FORMAT], SCALE = OUTF.width / W;
const DIR = dirname(PAGE_FILE), NAME = basename(DIR), OUT = join(DIR, 'out');

// serve from the common ancestor of the page and every relative file it links
const links = [...readFileSync(PAGE_FILE, 'utf8').matchAll(/(?:href|src)="([^"#?]+)"/g)].map(m => m[1])
  .filter(u => !/^[a-z]+:|^\/\//i.test(u)).map(u => resolve(DIR, u));
let ROOT = DIR;
for (const p of links) while (relative(ROOT, p).startsWith('..')) ROOT = dirname(ROOT);
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
const server = createServer(async (req, res) => {
  const path = join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (path !== ROOT && !path.startsWith(ROOT + sep)) { res.writeHead(403).end(); return; }
  let body;
  try { body = await readFile(path); } catch { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' }).end(body);
}).listen(+arg('port', 0), '127.0.0.1');   // 0: any free port
await new Promise(r => server.once('listening', r));
const PORT = server.address().port;

const port = 9300 + Math.floor(Math.random() * 500);
await mkdir(OUT, { recursive: true });
const profile = await mkdtemp(join(tmpdir(), 'loop-chrome-'));
const browser = spawn(findChrome(), ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
  '--hide-scrollbars', `--window-size=${Math.ceil(W)},${Math.ceil(H)}`, 'about:blank'], { stdio: 'ignore' });
// a Chrome left running holds the profile: never leave one behind
const closed = new Promise(r => browser.on('exit', r));
const finish = async code => { browser.kill(); server.close(); await closed; await rm(profile, { recursive: true, force: true, maxRetries: 5 }); process.exit(code); };
process.on('uncaughtException', e => { console.error(e); finish(1); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ws;
for (let i = 0; i < 50 && !ws; i++) {
  try { const t = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); ws = new WebSocket(t.find(x => x.type === 'page').webSocketDebuggerUrl); }
  catch { await sleep(200); }
}
if (!ws) { console.error('Chrome did not start'); await finish(1); }
await new Promise(r => ws.onopen = r);
let id = 0; const wait = {};
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && wait[m.id]) { wait[m.id](m); delete wait[m.id]; } };
const send = async (method, params = {}) => {
  const m = await new Promise(r => { wait[++id] = r; ws.send(JSON.stringify({ id, method, params })); });
  if (m.error) throw new Error(method + ': ' + m.error.message); return m.result;
};
const evaluate = async expression => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;

await send('Emulation.setDeviceMetricsOverride', { width: Math.ceil(W), height: Math.ceil(H), deviceScaleFactor: SCALE, mobile: false });
const url = relative(ROOT, PAGE_FILE).split(sep).map(encodeURIComponent).join('/');
await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/${url}?hold` });
for (let i = 0; i < 100 && !(await evaluate('!!window.HOW_START && document.fonts.status === "loaded"').catch(() => false)); i++) await sleep(100);
if (!(await evaluate('!!window.HOW_START'))) { console.error('the page did not call L.go(loopMs, run)'); await finish(1); }
// every face the page declares, loaded before the first frame: text that appears later must not catch a font mid-way
await evaluate('Promise.all([...document.fonts].map(f => f.load().catch(() => null))).then(() => document.fonts.ready).then(() => true)');
await sleep(400);
const LOOP = await evaluate('window.HOW_LOOP');
await evaluate('HOW_START()');
const snap = async () => Buffer.from((await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: W, height: H, scale: 1 } })).data, 'base64');
const frames = Math.round(LOOP / 1000 * FPS);

if (SHOT != null) {
  const want = SHOT.split(',').map(Number).sort((a, b) => a - b);
  let f = 0;
  for (const s of want) {
    for (; f < Math.round(s * FPS); f++) { await evaluate('HOW_TICK(0)'); await evaluate(`HOW_TICK(${1000 / FPS})`); }
    await evaluate('HOW_TICK(0)');
    const file = join(OUT, `shot${TAG}-${s}.png`); await writeFile(file, await snap()); console.log(file);
  }
} else {
  const file = join(OUT, NAME + TAG + '.mp4');
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-',
    '-vf', `scale=${OUTF.width}:${OUTF.height}:flags=lanczos`, '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart', '-an', file], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise((ok, fail) => ff.on('close', c => c === 0 ? ok() : fail(new Error('ffmpeg exit ' + c))));
  for (let f = 0; f < frames; f++) {
    await evaluate('HOW_TICK(0)');
    const png = await snap();
    if (!ff.stdin.write(png)) await new Promise(r => ff.stdin.once('drain', r));
    await evaluate(`HOW_TICK(${1000 / FPS})`);
    if (f % FPS === 0) process.stdout.write(`\r${f / FPS} s`);
  }
  ff.stdin.end(); await done;
  console.log(`\r${(frames / FPS).toFixed(1)} s → ${file}`);
}
ws.close();
await finish(0);
