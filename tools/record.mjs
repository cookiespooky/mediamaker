#!/usr/bin/env node
// The one recorder: voiced pages (reel.html, REEL.render(t)) and silent loops (index.html on engine/loop.js,
// the page clock HOW_TICK). It looks at the page and hands it to record-voiced.mjs or record-loop.mjs.
//
//   node tools/record.mjs <folder|page.html> [--format vertical|landscape|square|portrait] [--shot s[,s…]] [--fps 30] [--no-sfx]
//
// A folder means its reel.html, or for a loop the page of the format: index.html (landscape), vertical.html,
// square.html, portrait.html. The mp4 and the frames go to <folder>/out/.
// A copy of this file reached through a link (e.g. infographics/record.mjs) also takes a bare page folder name
// next to the link: `node infographics/record.mjs skill-loop --v`.
import { existsSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const VALUED = new Set(['--format', '--shot', '--fps', '--port', '--sheet']);
const first = args.find((a, i) => !a.startsWith('--') && !(i > 0 && VALUED.has(args[i - 1])));
if (!first) {
  console.error('usage: node tools/record.mjs <folder|page.html> [--format vertical|landscape|square|portrait] [--shot s] [--fps 30] [--no-sfx]');
  process.exit(2);
}
const rest = args.filter(a => a !== first);
const opt = name => { const i = args.indexOf('--' + name); return i < 0 ? null : args[i + 1]; };
const format = opt('format') || (args.includes('--v') ? 'vertical' : null);
const PAGE = { landscape: 'index.html', vertical: 'vertical.html', square: 'square.html', portrait: 'portrait.html' };

let target = resolve(first);
if (!existsSync(target)) target = join(dirname(resolve(process.argv[1])), first);   // name next to a link
if (existsSync(target) && statSync(target).isDirectory()) {
  const loop = join(target, PAGE[format || 'landscape'] || 'index.html');
  target = existsSync(loop) ? loop : join(target, 'reel.html');   // a voiced page carries its format itself
}
if (!existsSync(target)) { console.error(`page not found: ${target}`); process.exit(2); }

const html = await readFile(target, 'utf8');
const isLoop = /loop\.js|HOW_(?:START|TICK)|\bL\.go\s*\(/.test(html);
const tool = join(here, isLoop ? 'record-loop.mjs' : 'record-voiced.mjs');
const child = spawn(process.execPath, [tool, isLoop ? target : dirname(target), ...rest], { stdio: 'inherit' });
child.on('exit', code => process.exit(code ?? 1));
