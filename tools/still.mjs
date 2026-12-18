#!/usr/bin/env node
// Still images from templates: a cover, a post card, a link preview, a carousel frame — any page in templates/
// whose <html> carries data-format (or data-width and data-height).
//
//   node tools/still.mjs list                              # the still templates and their sizes
//   node tools/still.mjs new <template> <folder>/<name>.html   # a copy to fill; style.css is read from ../style.css
//   node tools/still.mjs <page.html> [out.png] [--safe]    # render; --safe also writes out/<name>-safe.png
//
// The model fills every TODO place (text, the picture) in the copy. While one is left, nothing is rendered.
// A new kind of image the channel will need again becomes a new template here, not a one-off page.
import { existsSync, readdirSync } from 'node:fs';
import { copyFile, mkdir, readFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { render, sizeOf, todoLines } from './still-render.mjs';

const TEMPLATES = join(dirname(fileURLToPath(import.meta.url)), '..', 'templates');
const args = process.argv.slice(2);
const usage = () => { console.error('usage: node tools/still.mjs list | new <template> <dest.html> | <page.html> [out.png] [--safe]'); process.exit(2); };

async function stills() {
  const out = [];
  for (const f of readdirSync(TEMPLATES).filter(f => f.endsWith('.html')).sort()) {
    const html = await readFile(join(TEMPLATES, f), 'utf8');
    if (/<html[^>]*data-(?:format|width)=/.test(html)) out.push([f.replace(/\.html$/, ''), sizeOf(html)]);
  }
  return out;
}

if (args[0] === 'list') {
  for (const [name, s] of await stills()) console.log(`${name.padEnd(12)} ${s.width}×${s.height}  ${s.name}`);
} else if (args[0] === 'new') {
  const [, name, dest] = args;
  if (!name || !dest) usage();
  const src = join(TEMPLATES, name.replace(/\.html$/, '') + '.html');
  if (!existsSync(src)) { console.error(`no template ${name}: ${(await stills()).map(s => s[0]).join(', ')}`); process.exit(2); }
  const to = resolve(dest);
  if (existsSync(to)) { console.error(`${to} exists`); process.exit(1); }
  await mkdir(dirname(to), { recursive: true });
  await copyFile(src, to);
  const left = todoLines(await readFile(to, 'utf8'));
  console.log(`${to}: fill the TODO places (lines ${left.join(', ')}), then: node tools/still.mjs ${dest}`);
} else {
  const files = args.filter(a => !a.startsWith('--'));
  if (!files[0]) usage();
  const page = resolve(files[0]);
  if (!existsSync(page)) { console.error(`page not found: ${page}`); process.exit(2); }
  const left = todoLines(await readFile(page, 'utf8'));
  if (left.length) { console.error(`${page}: ${left.length} TODO place(s) left, lines ${left.join(', ')}; not rendered`); process.exit(1); }
  const out = resolve(files[1] || page.replace(/\.html?$/, '.png'));
  const shots = [{ file: out }];
  if (args.includes('--safe')) {
    await mkdir(join(dirname(page), 'out'), { recursive: true });
    shots.push({ file: join(dirname(page), 'out', basename(out).replace(/\.png$/, '') + '-safe.png'), safe: true });
  }
  await render(page, shots);
}
