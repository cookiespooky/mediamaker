// Node side of engine/formats.js: the same data, read without a browser.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { createServer } from 'node:net';

const file = join(dirname(fileURLToPath(import.meta.url)), '..', 'engine', 'formats.js');
const box = {};
vm.runInNewContext(readFileSync(file, 'utf8'), { globalThis: box });
export const FORMATS = box.MEDIA_FORMATS;
export function format(name) {
  const f = FORMATS[name];
  if (!f) { console.error(`unknown format: ${name} (${Object.keys(FORMATS).join(', ')})`); process.exit(2); }
  return f;
}

// Chrome or Chromium: CHROME=<path> first, then the usual places on macOS, Windows and Linux.
import { existsSync } from 'node:fs';
export function findChrome() {
  const env = process.env;
  const found = [env.CHROME,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    `${env.PROGRAMFILES}\\Google\\Chrome\\Application\\chrome.exe`,
    `${env['PROGRAMFILES(X86)']}\\Google\\Chrome\\Application\\chrome.exe`,
    `${env.LOCALAPPDATA}\\Google\\Chrome\\Application\\chrome.exe`,
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  ].find(p => p && existsSync(p));
  if (!found) { console.error('Google Chrome not found: install it or set CHROME to its path'); process.exit(1); }
  return found;
}

// Ask the OS for a free debugger port instead of guessing in a range shared by
// concurrent recordings. Chrome takes it immediately after this short probe.
export async function freePort() {
  const server = createServer();
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}
