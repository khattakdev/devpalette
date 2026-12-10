#!/usr/bin/env node
/**
 * Renders a preview image of every theme into ./images.
 *
 * Each image is a mock editor window drawn from the palette's `ui` and
 * `syntax` colors and captured with headless Google Chrome. It's a preview
 * of the palette, not a capture of VS Code itself.
 *
 * Usage:
 *   node scripts/screenshots.mjs
 *
 * Set CHROME_PATH to use a Chrome or Chromium binary in a different location.
 */
import { execFile } from 'node:child_process';
import { access, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PALETTE_DIR = path.join(ROOT, 'palettes');
const IMAGE_DIR = path.join(ROOT, 'images');
const WIDTH = 1200;
const HEIGHT = 700;

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter(Boolean);

// Sample code. Each line is a list of [token type, text] pairs.
const CODE = [
  [['comment', '// Fetch a user and greet them.']],
  [['keyword', 'import'], ['punctuation', ' { '], ['variable', 'db'], ['punctuation', ' } '], ['keyword', 'from'], ['string', " './db'"], ['punctuation', ';']],
  [],
  [['keyword', 'interface'], ['type', ' User'], ['punctuation', ' {']],
  [['property', '  id'], ['punctuation', ': '], ['type', 'number'], ['punctuation', ';']],
  [['property', '  name'], ['punctuation', ': '], ['type', 'string'], ['punctuation', ';']],
  [['punctuation', '}']],
  [],
  [['keyword', 'export async function'], ['function', ' greet'], ['punctuation', '('], ['variable', 'id'], ['punctuation', ': '], ['type', 'number'], ['punctuation', '): '], ['type', 'Promise'], ['punctuation', '<'], ['type', 'string'], ['punctuation', '> {']],
  [['keyword', '  const'], ['variable', ' user'], ['punctuation', ' = '], ['keyword', 'await'], ['variable', ' db'], ['punctuation', '.'], ['function', 'find'], ['punctuation', '<'], ['type', 'User'], ['punctuation', '>('], ['variable', 'id'], ['punctuation', ');']],
  [['keyword', '  if'], ['punctuation', ' (!'], ['variable', 'user'], ['punctuation', ') '], ['keyword', 'return'], ['string', " 'Hello, stranger!'"], ['punctuation', ';']],
  [['keyword', '  return'], ['string', ' `Hello, ${'], ['variable', 'user'], ['punctuation', '.'], ['property', 'name'], ['string', '}! You have '], ['number', '3'], ['string', ' new messages.`'], ['punctuation', ';']],
  [['punctuation', '}']],
];
const ACTIVE_LINE = 10;
const FILES = ['greet.ts', 'db.ts', 'index.ts', 'package.json'];

function escapeHtml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/ /g, '&nbsp;');
}

function renderHtml(p) {
  const { ui, syntax } = p;
  const mono = p.monochrome === true;
  const tokenStyle = (type) => {
    let style = `color:${syntax[type]};`;
    if (mono && type === 'keyword') style += 'font-weight:700;';
    if (mono && type === 'type') style += 'font-style:italic;';
    return style;
  };
  const lines = CODE.map((tokens, i) => {
    const active = i === ACTIVE_LINE;
    const body = tokens.map(([type, text]) => `<span style="${tokenStyle(type)}">${escapeHtml(text)}</span>`).join('');
    const sel = i === 3 ? `<span class="sel"></span>` : '';
    return `<div class="line${active ? ' active' : ''}"><span class="num" style="color:${active ? ui.activeLineNumber : ui.lineNumber}">${i + 1}</span><span class="code">${body || '&nbsp;'}</span>${sel}</div>`;
  }).join('');
  const files = FILES.map((f, i) => `<div class="file${i === 0 ? ' on' : ''}">${f}</div>`).join('');

  return `<!doctype html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0;padding:0}
body{width:${WIDTH}px;height:${HEIGHT}px;overflow:hidden;background:${ui.background};color:${ui.foreground};font:13px -apple-system,'Segoe UI',Helvetica,sans-serif}
.win{display:flex;flex-direction:column;height:100%}
.title{height:34px;background:${ui.titleBar};border-bottom:1px solid ${ui.border};display:flex;align-items:center;padding:0 14px;color:${ui.mutedForeground};font-size:12px}
.dots{display:flex;gap:8px;margin-right:16px}.dots i{width:12px;height:12px;border-radius:50%;background:${ui.border}}
.title b{flex:1;text-align:center;font-weight:400;margin-right:60px}
.main{display:flex;flex:1;min-height:0}
.activity{width:52px;background:${ui.activityBar};border-right:1px solid ${ui.border};padding-top:14px;display:flex;flex-direction:column;align-items:center;gap:22px}
.activity i{width:22px;height:22px;border-radius:5px;border:2px solid ${ui.activityIcon}}
.activity i:first-child{border-color:${ui.activityIconActive}}
.side{width:230px;background:${ui.sidebar};border-right:1px solid ${ui.border};padding:14px 0}
.side h4{font-size:11px;letter-spacing:.08em;font-weight:600;color:${ui.mutedForeground};padding:0 16px 10px}
.file{padding:5px 16px 5px 28px;color:${ui.foreground}}
.file.on{background:${ui.listSelection};color:${ui.listSelectionForeground}}
.editor{flex:1;display:flex;flex-direction:column;min-width:0}
.tabs{display:flex;height:36px;background:${ui.inactiveTab}}
.tab{padding:0 18px;display:flex;align-items:center;color:${ui.mutedForeground};border-right:1px solid ${ui.border}}
.tab.on{background:${ui.background};color:${ui.foreground};border-top:2px solid ${ui.accent}}
.body{flex:1;padding-top:14px;font:15px/26px Menlo,'SF Mono',Consolas,monospace}
.line{display:flex;position:relative;height:26px}
.line.active{background:${ui.currentLine}}
.num{width:56px;text-align:right;padding-right:22px}
.sel{position:absolute;left:78px;top:0;width:210px;height:26px;background:${ui.selection}}
.code{white-space:pre;position:relative}
.status{height:26px;background:${ui.statusBar};color:${ui.statusBarForeground};display:flex;align-items:center;font-size:12px}
.remote{height:100%;padding:0 14px;background:${ui.remote};color:${ui.remoteForeground};display:flex;align-items:center;font-weight:600}
.status span{padding:0 14px}.status .grow{flex:1}
</style></head><body><div class="win">
<div class="title"><div class="dots"><i></i><i></i><i></i></div><b>greet.ts — devpalette — ${escapeHtml(p.name)}</b></div>
<div class="main">
<div class="activity"><i></i><i></i><i></i><i></i></div>
<div class="side"><h4>EXPLORER</h4>${files}</div>
<div class="editor"><div class="tabs"><div class="tab on">greet.ts</div><div class="tab">db.ts</div></div><div class="body">${lines}</div></div>
</div>
<div class="status"><div class="remote">&gt;&lt;</div><span>main</span><span class="grow"></span><span>Ln 11, Col 3</span><span>TypeScript</span><span>${escapeHtml(p.name)}</span></div>
</div></body></html>`;
}

async function findChrome() {
  for (const candidate of CHROME_CANDIDATES) {
    try {
      await access(candidate);
      return candidate;
    } catch {
      // Try the next location.
    }
  }
  throw new Error('Google Chrome not found. Set CHROME_PATH to a Chrome or Chromium binary.');
}

function slugify(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

// Chrome sometimes hangs while shutting down after it has saved the image, so
// a timeout or non-zero exit counts as success if Chrome reported the write.
async function capture(chrome, work, html, out) {
  const args = [
    '--headless=new', '--disable-gpu', '--hide-scrollbars',
    `--user-data-dir=${path.join(work, 'profile')}`,
    `--window-size=${WIDTH},${HEIGHT}`,
    `--screenshot=${out}`,
    pathToFileURL(html).href,
  ];
  try {
    await run(chrome, args, { timeout: 20000, killSignal: 'SIGKILL' });
  } catch (err) {
    if (!`${err.stderr}${err.stdout}`.includes('written to file')) throw err;
  }
}

async function main() {
  const chrome = await findChrome();
  const files = (await readdir(PALETTE_DIR)).filter((f) => f.endsWith('.json')).sort();
  const work = await mkdtemp(path.join(tmpdir(), 'devpalette-'));
  await mkdir(IMAGE_DIR, { recursive: true });
  try {
    for (const file of files) {
      const palette = JSON.parse(await readFile(path.join(PALETTE_DIR, file), 'utf8'));
      const slug = slugify(palette.name);
      const html = path.join(work, `${slug}.html`);
      await writeFile(html, renderHtml(palette));
      await capture(chrome, work, html, path.join(IMAGE_DIR, `${slug}.png`));
      console.log(`images/${slug}.png`);
    }
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
