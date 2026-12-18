// Render one HTML page into a PNG: the shared part of still.mjs and cover.mjs.
// The size: <html data-format="vertical|landscape|square|portrait"> (engine/formats.js), or data-width/data-height.
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { FORMATS, format, findChrome } from './formats.mjs';

/* the lines that still hold a TODO or a {{PLACE}}; comments (a template's hints) do not count */
export function todoLines(html) {
  const bare = html.replace(/<!--[\s\S]*?-->/g, c => c.replace(/[^\n]/g, ''));
  return bare.split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => /TODO|\{\{/.test(l)).map(([n]) => n);
}

export function sizeOf(html) {
  const tag = (html.match(/<html[^>]*>/i) || [''])[0];
  const name = (tag.match(/data-format="([a-z]+)"/) || [])[1];
  const w = +(tag.match(/data-width="(\d+)"/) || [])[1], h = +(tag.match(/data-height="(\d+)"/) || [])[1];
  if (w && h) return { width: w, height: h, safe: name ? format(name).safe : null, name: name || `${w}×${h}` };
  const f = format(name || 'vertical');
  return { width: f.width, height: f.height, safe: f.safe, name: name || 'vertical' };
}

/* shots: [{ file, safe: bool }] — safe shades what the platform's interface covers, from formats.js */
export async function render(page, shots) {
  const { width: W, height: H, safe } = sizeOf(await readFile(page, 'utf8'));
  const port = 9300 + Math.floor(Math.random() * 500);
  const profile = await mkdtemp(join(tmpdir(), 'still-chrome-'));
  const browser = spawn(findChrome(), ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
    '--hide-scrollbars', `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
  const closed = new Promise(r => browser.on('exit', r));
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  try {
    let ws;
    for (let i = 0; i < 50 && !ws; i++) {
      try { const t = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); ws = new WebSocket(t.find(x => x.type === 'page').webSocketDebuggerUrl); }
      catch { await sleep(200); }
    }
    if (!ws) throw new Error('Chrome did not start');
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
    await send('Page.navigate', { url: pathToFileURL(page).href });
    for (let i = 0; i < 100 && !(await evaluate('document.readyState === "complete" && document.fonts.status === "loaded"').catch(() => false)); i++) await sleep(100);
    await evaluate('Promise.all([...document.fonts].map(f => f.load().catch(() => null))).then(() => document.fonts.ready).then(() => true)');
    await sleep(300);
    for (const shot of shots) {
      if (shot.safe && safe) {
        const z = safe;
        await evaluate(`(() => { const box = document.createElement('div'); box.id = '__safe';
          box.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647';
          [[0,0,${W},${z.top}],[0,${H - z.bottom},${W},${z.bottom}],[${W - z.right},${z.top},${z.right},${H - z.top - z.bottom}],[0,${z.top},${z.left},${H - z.top - z.bottom}]]
            .filter(r => r[2] > 0 && r[3] > 0).forEach(([l,t,w,h]) => { const d = document.createElement('div');
              d.style.cssText = 'position:absolute;background:rgba(216,68,58,.22);left:'+l+'px;top:'+t+'px;width:'+w+'px;height:'+h+'px';
              box.appendChild(d); });
          document.body.appendChild(box); })()`);
      }
      const png = Buffer.from((await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: W, height: H, scale: 1 } })).data, 'base64');
      await writeFile(shot.file, png);
      console.log(shot.file);
      if (shot.safe && safe) await evaluate(`document.getElementById('__safe').remove()`);
    }
    ws.close();
  } finally {
    browser.kill(); await closed; await rm(profile, { recursive: true, force: true, maxRetries: 5 });
  }
}
export { FORMATS };
