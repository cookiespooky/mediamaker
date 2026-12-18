// The reel's cover: <reel>/cover.html → <reel>/cover.png, in the size of the cover's data-format (vertical).
//
//   node cover.mjs <reel-folder>            # first run: makes cover.html from templates/cover.html; later: renders cover.png
//   node cover.mjs <reel-folder> --safe     # also out/cover-safe.png with the interface's zones (formats.js) shaded
//   node cover.mjs <reel-folder> --eyebrow "ПРОДАЖИ В THREADS И REELS"   # the label above the title (first run)
//
// The template has TODO places that the model fills from the reel's script: the hook as the title, the reel's key
// picture, one notification card, three short words. While a TODO is left, the cover is not rendered.
// The eyebrow on the first run: --eyebrow, else the eyebrow of another cover in the channel, else a TODO.
// Rendering is still-render.mjs, shared with still.mjs. Needs Google Chrome (or CHROME=<path>) and Node 22+.
import { existsSync, readdirSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { render, todoLines } from './still-render.mjs';

const args = process.argv.slice(2);
const opt = name => { const i = args.indexOf('--' + name); return i < 0 ? null : args[i + 1]; };
const folder = resolve(args.find((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1] === '--eyebrow')) || '.');
const page = join(folder, 'cover.html');
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

if (!existsSync(page)) {
  const template = join(dirname(fileURLToPath(import.meta.url)), '..', 'templates', 'cover.html');
  const script = existsSync(join(folder, 'script.md')) ? await readFile(join(folder, 'script.md'), 'utf8') : '';
  // the title: the hook's card from the beat table, else the script's heading
  const hook = script.match(/^\|\s*(?:хук|hook)\s*\|[^|]*\|\s*([^|]+?)\s*\|/m);
  const title = (hook ? hook[1].replace(/\u00a0/g, ' ').toLowerCase().replace(/^./, c => c.toUpperCase())
                      : (script.match(/^# (?:Сценарий: )?(.+)$/m) || [, 'TODO: the hook'])[1]).trim();
  let eyebrow = opt('eyebrow');
  if (!eyebrow) {                       // the channel's other covers carry it
    for (const d of readdirSync(dirname(folder), { withFileTypes: true })) {
      const other = join(dirname(folder), d.name, 'cover.html');
      if (!d.isDirectory() || !existsSync(other)) continue;
      const m = (await readFile(other, 'utf8')).match(/<div class="eyebrow">([^<]+)<\/div>/);
      if (m && !m[1].includes('TODO') && !m[1].includes('{{')) { eyebrow = m[1]; break; }
    }
  }
  const html = (await readFile(template, 'utf8')).replaceAll('{{TITLE}}', esc(title)).replaceAll('{{EYEBROW}}', esc(eyebrow || 'TODO: eyebrow'));
  await writeFile(page, html);
  console.log(`${page}: made from the template; fill the TODO places, then run again to render cover.png`);
  process.exit(0);
}
const todo = todoLines(await readFile(page, 'utf8'));
if (todo.length) {
  console.error(`${page}: ${todo.length} TODO place(s) left, lines ${todo.join(', ')}; the cover is not rendered`);
  process.exit(1);
}
const shots = [{ file: join(folder, 'cover.png') }];
if (args.includes('--safe')) { await mkdir(join(folder, 'out'), { recursive: true }); shots.push({ file: join(folder, 'out', 'cover-safe.png'), safe: true }); }
await render(page, shots);
