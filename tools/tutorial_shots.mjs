#!/usr/bin/env node
// The README tutorials' screenshot tool (plan 78). Each tutorial under docs/tutorials/ has a spec,
// docs/tutorials/specs/<slug>.json; this tool plays the spec in a headless Chrome against this tree
// and writes one WebP per step into docs/tutorials/img/<slug>/. --check verifies the pages, specs
// and images agree and fit the size budget. Node built-ins only.
//
//   node tools/tutorial_shots.mjs <slug> [--only=<step id>]   shoot a tutorial (all steps, or one)
//   node tools/tutorial_shots.mjs --check <slug|all>           check pages, specs, images, budget
//
// Chrome comes from CHROME, else the usual install paths. The tool serves this tree itself on a free
// port (no port 8000, no tools/serve.py) and never runs beside a smoke or another headless Chrome:
// it exits 2 with "busy" instead (the smoke's lock or slots, or the process scan).
//
// A spec: { slug, title, date?, save?: { name, top }, steps: [{ id, screen, caption, size: "phone"|"wide",
// date?, query?, fresh?, actions?, setup?, wait? }] }
//   date    YYYY-MM-DD: the page's clock is pinned to that day, 12:00 UTC (the smoke's clock pin)
//   query   extra address query, e.g. "join=482913"; a step with its own date or query, or fresh:
//           true, gets a new page load; other steps carry on from the page the step before left
//   actions run in order before setup: { tap: [x, y] } (game coordinates), { key: " " },
//           { wait: ms }, { eval: "page JS" }
//   setup   page JS, the body of an async function; tut.* helpers from tools/tutorial_helpers.mjs
//   screen  which game screen the step shows (a UI change to that screen re-shoots the tutorial)
//
// Recipes (filled by the probe, 78.3): see RECIPES below.
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { clockStubSource, pinMs } from './headless_check.mjs';
import { HELPERS_SOURCE } from './tutorial_helpers.mjs';

export const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));
export const LIMITS = Object.freeze({ imageBytes: 150 * 1024, totalBytes: 6 * 1024 * 1024, quality: 80 });
export const SIZES = Object.freeze({ phone: { width: 360, height: 640, dpr: 2 }, wide: { width: 1600, height: 900, dpr: 1 } });
const SLUG = /^[a-z0-9][a-z0-9-]*$/;
const ID = /^[a-z0-9][a-z0-9-]*$/;
/** Never in a spec: the live board, or the online test switch. */
const REFUSED = [/board\s*=\s*live/i, /onlinetest/i, /__flappyBoard\s*=\s*['"]live/i];

export const RECIPES = `Recipes (plan 78's probe, 20 Dec; each a tut.* helper in tools/tutorial_helpers.mjs, made-up names):
  home screen        no setup; the spec's save: { name } shows on the name button; pin a date for the season's art
  🌐 room code        setup "return tut.roomLobby({ knock: true })": code 482 913, the guest's knock, Let in / Decline
                     ({ letIn: true } goes on to the ready screen); a stand-in net, no network
  🌐 race             fresh step, setup "return tut.onlineRace()", wait 1500: a scripted guest in the page,
                     the poop held mid-air, 3 coins and a bean; the guest crosses level 1 about 6 s after GO
  🏅 tournament       size wide, fresh, setup "return tut.tournament()": four guests on the seeding view;
                     { view: 'upnext' } or { view: 'peek' } (the bracket)
  🌞 Advent in a run  date 2026-12-05, setup "return tut.dailyToPiece()": a Daily flown to the day's piece, held
                     before the catch (adjust the poop's y in setup after the call if it overlaps a pipe)
  💪 Trials           date 2027-01-02, setup "return tut.trials()": level 1 cleared (trials 1 to 3 open),
                     a made-up top 10
  offline            TUTORIAL_OFFLINE=1 blocks the CDN too; Phaser then loads from assets/vendor (about 6 s)`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const isDay = (d) => {
  try {
    pinMs(d);
    return true;
  } catch {
    return false;
  }
};

/** Every problem with a spec, as short lines; [] when it is good. */
export function validateSpec(spec) {
  const out = [];
  if (!spec || typeof spec !== 'object') return ['the spec is not an object'];
  if (!SLUG.test(spec.slug ?? '')) out.push(`slug ${JSON.stringify(spec.slug)}: lowercase letters, digits and -`);
  if (!spec.title) out.push('no title');
  if (spec.date !== undefined && !isDay(spec.date)) out.push(`spec date ${JSON.stringify(spec.date)} is not a YYYY-MM-DD day`);
  if (!Array.isArray(spec.steps) || !spec.steps.length) return [...out, 'no steps'];
  const seen = new Set();
  spec.steps.forEach((s, i) => {
    const at = `step ${i + 1} (${s?.id ?? '?'})`;
    if (!ID.test(s?.id ?? '')) out.push(`${at}: id must be lowercase letters, digits and -`);
    else if (seen.has(s.id)) out.push(`${at}: duplicate id ${s.id}`);
    seen.add(s?.id);
    if (!s?.screen) out.push(`${at}: no screen`);
    if (!s?.caption) out.push(`${at}: no caption`);
    if (!Object.hasOwn(SIZES, s?.size ?? '')) out.push(`${at}: size must be phone or wide`);
    if (s?.date !== undefined && !isDay(s.date)) out.push(`${at}: date ${JSON.stringify(s.date)} is not a YYYY-MM-DD day`);
    if (s?.wait !== undefined && !(Number.isFinite(s.wait) && s.wait >= 0)) out.push(`${at}: wait must be a number of ms, 0 or more`);
    if (s?.actions !== undefined && !(Array.isArray(s.actions) && s.actions.every((a) => a && (Array.isArray(a.tap) || typeof a.key === 'string' || Number.isFinite(a.wait) || typeof a.eval === 'string')))) out.push(`${at}: actions must be { tap: [x, y] }, { key }, { wait } or { eval }`);
    const text = [s?.query ?? '', s?.setup ?? '', ...(Array.isArray(s?.actions) ? s.actions.map((a) => a?.eval ?? '') : [])].join('\n');
    for (const re of REFUSED) if (re.test(text)) out.push(`${at}: refused, ${re.source.includes('onlinetest') ? 'onlinetest' : 'board=live (the live board)'}`);
  });
  return out;
}

export const imageName = (i, id) => `${String(i + 1).padStart(2, '0')}-${id}.webp`;
export const imagePath = (root, slug, i, id) => join(root, 'docs', 'tutorials', 'img', slug, imageName(i, id));
/** The day a step's clock is pinned to: its own date, else the spec's, else none (today). */
export const pinFor = (spec, s) => s.date ?? spec.date ?? null;

/**
 * --check over <root>/docs/tutorials: index.json lists the tutorials; each needs a page and a valid
 * spec; each spec step its image; each image a link from its page; each link a file; the size budget;
 * no Liquid markers (GitHub Pages serves these pages too). Returns { errors, images, bytes }.
 */
export function checkTutorials(root, only = null) {
  const dir = join(root, 'docs', 'tutorials');
  const errors = [];
  let images = 0;
  let bytes = 0;
  let listed = [];
  try {
    listed = JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8')).tutorials;
    if (!Array.isArray(listed)) throw new Error('no tutorials list');
  } catch (err) {
    return { errors: [`docs/tutorials/index.json: ${err.message}`], images, bytes };
  }
  const pages = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3)) : [];
  for (const p of pages) if (!listed.includes(p) && p.toLowerCase() !== 'readme') errors.push(`${p}.md is not in index.json`);
  const slugs = only && only !== 'all' ? [only] : listed;
  for (const slug of slugs) {
    if (!listed.includes(slug)) errors.push(`${slug} is not in index.json`);
    const page = join(dir, `${slug}.md`);
    const specFile = join(dir, 'specs', `${slug}.json`);
    const imgDir = join(dir, 'img', slug);
    if (!existsSync(page)) {
      errors.push(`${slug}: no page docs/tutorials/${slug}.md`);
      continue;
    }
    const md = readFileSync(page, 'utf8');
    if (/\{\{|\{%/.test(md)) errors.push(`${slug}.md: Liquid markers ({{ or {%) would be eaten by GitHub Pages`);
    let spec = null;
    if (!existsSync(specFile)) errors.push(`${slug}: no spec docs/tutorials/specs/${slug}.json`);
    else {
      try {
        spec = JSON.parse(readFileSync(specFile, 'utf8'));
      } catch (err) {
        errors.push(`${slug}: spec does not parse: ${err.message}`);
      }
      if (spec) for (const e of validateSpec(spec)) errors.push(`${slug} spec: ${e}`);
    }
    const links = new Set([...md.matchAll(/(?:src="|\]\()(img\/[^")\s]+)/g)].map((m) => m[1]));
    const files = existsSync(imgDir) ? readdirSync(imgDir).filter((f) => !f.startsWith('.')) : [];
    for (const f of files) {
      const size = statSync(join(imgDir, f)).size;
      images += 1;
      bytes += size;
      if (size > LIMITS.imageBytes) errors.push(`${slug}/${f}: ${Math.round(size / 1024)} KB, over ${LIMITS.imageBytes / 1024} KB`);
      if (!links.has(`img/${slug}/${f}`)) errors.push(`${slug}/${f}: not linked from ${slug}.md`);
    }
    for (const l of links) if (!existsSync(join(dir, l))) errors.push(`${slug}.md links ${l}, which does not exist`);
    if (spec?.steps) spec.steps.forEach((s, i) => {
      if (!files.includes(imageName(i, s.id))) errors.push(`${slug}: step ${s.id} has no image ${imageName(i, s.id)}`);
    });
  }
  if (bytes > LIMITS.totalBytes) errors.push(`total ${(bytes / 1048576).toFixed(1)} MB, over ${LIMITS.totalBytes / 1048576} MB`);
  return { errors, images, bytes };
}

const SHELL_OR_TOOL = /^(?:\S*\/)?(?:-?(?:ba|z|da|k|c|tc)?sh|grep|egrep|rg|pgrep|ps|awk|sed|tail|head|less|cat)(?:\s|$)/;
/** Lines of `ps -axo pid=,args=` that mean another smoke, shot driver or headless Chrome runs. */
export function findBusy(psText, ownPids = []) {
  const own = new Set(ownPids.map(String));
  const found = [];
  for (const raw of String(psText).split('\n')) {
    const m = /^\s*(\d+)\s+(.+?)\s*$/.exec(raw);
    if (!m || own.has(m[1])) continue;
    const args = m[2];
    if (SHELL_OR_TOOL.test(args)) continue;
    const isNode = /^(?:\S*\/)?node(?:\s|$)/.test(args);
    const script = /(?:^|[\s/])(?:headless_check|sw_check)\.m?js\b/.test(args) || /(?:^|[\s/])[^\s/]*shot[^\s/]*\.m?js\b/.test(args);
    const exe = args.split(/\s--/)[0].split('/').pop();
    const headlessChrome = /chrom/i.test(exe) && /\s--headless\b/.test(args);
    if ((isNode && script) || headlessChrome) found.push(`${m[1]} ${args}`);
  }
  return found;
}

/**
 * Smoke locks or slots held in dir (/tmp): flappy-smoke.lock (today), any flappy-smoke-*.lock, and a non-empty
 * flappy-smoke.slots/ (plan 75's slot pool, D3 a). When plan 75.10 lands, re-check these names against its
 * tools/smoke_run.mjs (plan 78's roadmap row notes it); findBusy below copies smoke_run's findBusy on purpose,
 * so this tool keeps working while 75 rewrites that file.
 */
export function lockHeld(dir = '/tmp') {
  try {
    const held = readdirSync(dir).filter((f) => /^flappy-smoke(?:-[\w-]+)?\.lock$/.test(f)).map((f) => join(dir, f));
    const slots = join(dir, 'flappy-smoke.slots');
    if (existsSync(slots) && readdirSync(slots).length) held.push(slots);
    return held;
  } catch {
    return [];
  }
}

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.woff2': 'font/woff2', '.txt': 'text/plain', '.md': 'text/markdown' };

/** This tree over http on 127.0.0.1, a free port, no-store. Resolves { port, close }. */
function serve(root) {
  const server = createServer((req, res) => {
    let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
    let file = join(root, path);
    if (!file.startsWith(normalize(root + sep)) && file !== normalize(root)) {
      res.writeHead(403).end();
      return;
    }
    try {
      if (statSync(file).isDirectory()) file = join(file, 'index.html');
      const body = readFileSync(file);
      res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(body);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain' }).end('not found');
    }
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ port: server.address().port, close: () => server.close() })));
}

const CHROMES = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/opt/pw-browsers/chromium', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].filter(Boolean);

/** Headless Chrome and a DevTools connection to its page. */
async function openChrome() {
  const chrome = CHROMES.find((p) => existsSync(p));
  if (!chrome) throw new Error('no Chrome found; set CHROME=/path/to/chrome');
  const dport = 9300 + Math.floor(Math.random() * 500);
  const profile = mkdtempSync(join(tmpdir(), 'flappy-tutorial-'));
  const proc = spawn(chrome, ['--headless=new', `--remote-debugging-port=${dport}`, `--user-data-dir=${profile}`, '--no-first-run', '--disable-gpu', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--hide-scrollbars', '--mute-audio', '--window-size=1600,1000', 'about:blank'], { stdio: 'ignore' });
  let targets = null;
  for (let i = 0; i < 60 && !targets; i += 1) {
    try {
      targets = await (await fetch(`http://127.0.0.1:${dport}/json`)).json();
    } catch {
      await sleep(250);
    }
  }
  const page = targets?.find((t) => t.type === 'page');
  if (!page) throw new Error('Chrome exposed no page target');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let nextId = 0;
  const pending = new Map();
  const exceptions = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) {
      pending.get(m.id)(m.error ? { error: m.error } : m.result);
      pending.delete(m.id);
    } else if (m.method === 'Runtime.exceptionThrown') {
      exceptions.push((m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text ?? '').split('\n')[0]);
    }
  };
  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = rej;
  });
  const send = (method, params = {}) => new Promise((resolve) => {
    const id = ++nextId;
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`page: ${r.exceptionDetails.exception?.description?.split('\n')[0] ?? r.exceptionDetails.text}`);
    if (r.error) throw new Error(`devtools: ${r.error.message}`);
    return r.result?.value;
  };
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Network.enable');
  await send('Network.setBlockedURLs', { urls: ['*supabase.co*', ...(process.env.TUTORIAL_OFFLINE ? ['*jsdelivr*'] : [])] }); // never the live project; TUTORIAL_OFFLINE=1 also blocks the CDN (Phaser then loads from assets/vendor)
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(navigator, 'getGamepads', { value: () => [], configurable: true });` });
  const close = async () => {
    try {
      ws.close();
    } catch {}
    const gone = new Promise((r) => (proc.exitCode !== null ? r() : proc.once('exit', r)));
    proc.kill();
    await Promise.race([gone, sleep(3000)]);
    for (let i = 0; i < 5; i += 1) {
      try {
        rmSync(profile, { recursive: true, force: true });
        break;
      } catch {
        await sleep(300); // Chrome's helpers may still be writing the profile
      }
    }
  };
  return { send, evaluate, exceptions, close, pid: proc.pid };
}

/** A new page load at `base` with the clock pinned to `day` (or not), through the splash to Play's ready screen. */
async function load(cdp, base, { day, query, size, save }) {
  const { send, evaluate } = cdp;
  if (cdp.pinId) await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: cdp.pinId });
  cdp.pinId = null;
  if (day) ({ identifier: cdp.pinId } = await send('Page.addScriptToEvaluateOnNewDocument', { source: clockStubSource(pinMs(day) - Date.now()) }));
  const m = SIZES[size];
  await send('Emulation.setDeviceMetricsOverride', { width: m.width, height: m.height, deviceScaleFactor: m.dpr, mobile: false });
  await send('Page.navigate', { url: `${base}/?r=${Date.now()}${query ? `&${query}` : ''}` });
  let s = null;
  for (let i = 0; i < 120; i += 1) {
    await sleep(500);
    s = await evaluate(`JSON.stringify({ present: Boolean(document.getElementById('splash')), enabled: Boolean(document.getElementById('splash-continue') && !document.getElementById('splash-continue').disabled) })`).then(JSON.parse).catch(() => null);
    if (s?.enabled || (i > 4 && s && !s.present)) break;
  }
  const key = (type) => evaluate(`(document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('${type}', { key: ' ', bubbles: true, cancelable: true })), true`);
  if (s?.present) {
    await key('keydown');
    await key('keyup');
  }
  let state = null;
  for (let i = 0; i < 120 && state !== 'ready'; i += 1) {
    await sleep(250);
    state = await evaluate(`typeof __flappy !== 'undefined' && __flappy.scene.isActive('Play') ? __flappy.scene.getScene('Play').state : null`).catch(() => null);
  }
  if (state !== 'ready') throw new Error(`the game did not reach the ready screen (state ${state}; ${cdp.exceptions.slice(-2).join(' | ') || 'no page exception'})`);
  // Hermetic, as the smoke's: no career, profile or 📚 call leaves the page.
  await evaluate(`(() => { const p = __flappy.scene.getScene('Play');
    p.postCounters = () => Promise.resolve({ status: 'keep' }); p.claimBadges = () => Promise.resolve(null); p.fetchProfile = () => Promise.resolve(null);
    p.postEduShare = () => Promise.resolve({ status: 'offline' }); p.postEduRename = () => Promise.resolve(null); p.postEduUnshare = () => Promise.resolve(null); p.postEduGrades = () => Promise.resolve({ status: 'keep' });
    p.fetchEduBoard = () => Promise.resolve(null); p.postResearchEnrol = () => Promise.resolve({ status: 'offline' }); p.postResearch = () => Promise.resolve({ status: 'keep' }); p.postResearchDelete = () => Promise.resolve(null);
    return true; })()`);
  await evaluate(HELPERS_SOURCE);
  if (save) await evaluate(`tut.seedSave(${JSON.stringify(save)})`);
}

/** A game-coordinate tap through DevTools input (a real pointer event for Phaser). */
async function tap(cdp, x, y) {
  const pt = await cdp.evaluate(`(() => { const r = __flappy.canvas.getBoundingClientRect(); const s = __flappy.scale; return JSON.stringify({ x: r.left + ${x} * r.width / s.width, y: r.top + ${y} * r.height / s.height }); })()`).then(JSON.parse);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
  await sleep(250);
}

async function pressKey(cdp, k) {
  const code = k === ' ' ? 'Space' : k;
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, text: k.length === 1 ? k : undefined });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code });
  await sleep(150);
}

/** Shoot one tutorial's steps (all, or `only`) into docs/tutorials/img/<slug>/. Returns [{ file, bytes }]. */
export async function shoot(slug, { only = null, root = REPO_ROOT, log = console.log } = {}) {
  const spec = JSON.parse(readFileSync(join(root, 'docs', 'tutorials', 'specs', `${slug}.json`), 'utf8'));
  const bad = validateSpec(spec);
  if (bad.length) throw new Error(`spec ${slug}: ${bad.join('; ')}`);
  if (only && !spec.steps.some((s) => s.id === only)) throw new Error(`spec ${slug} has no step ${only}`);
  const server = await serve(root);
  const base = `http://localhost:${server.port}`;
  let cdp = null;
  const out = [];
  try {
    cdp = await openChrome();
    mkdirSync(join(root, 'docs', 'tutorials', 'img', slug), { recursive: true });
    let page = null; // what the current page was loaded with
    for (const [i, s] of spec.steps.entries()) {
      const want = { day: pinFor(spec, s), query: s.query ?? '', size: s.size };
      const reload = !page || s.fresh || s.query || want.day !== page.day;
      if (reload) {
        await load(cdp, base, { ...want, save: spec.save });
        page = want;
      } else if (want.size !== page.size) {
        const m = SIZES[want.size];
        await cdp.send('Emulation.setDeviceMetricsOverride', { width: m.width, height: m.height, deviceScaleFactor: m.dpr, mobile: false });
        page.size = want.size;
        await sleep(400);
      }
      for (const a of s.actions ?? []) {
        if (a.tap) await tap(cdp, a.tap[0], a.tap[1]);
        else if (typeof a.key === 'string') await pressKey(cdp, a.key);
        else if (Number.isFinite(a.wait)) await sleep(a.wait);
        else if (a.eval) await cdp.evaluate(`(async () => { ${a.eval} })()`);
      }
      const said = s.setup ? await cdp.evaluate(`(async () => { ${s.setup} })()`) : null;
      await sleep(s.wait ?? 600);
      if (only && s.id !== only) continue; // a step before `only` still plays, so the page reaches only's state
      const shot = await cdp.send('Page.captureScreenshot', { format: 'webp', quality: LIMITS.quality });
      if (!shot?.data) throw new Error(`step ${s.id}: no screenshot (${JSON.stringify(shot?.error ?? shot)})`);
      const file = imagePath(root, slug, i, s.id);
      const buf = Buffer.from(shot.data, 'base64');
      writeFileSync(file, buf);
      out.push({ file, bytes: buf.length });
      log(`${imageName(i, s.id)}  ${Math.round(buf.length / 1024)} KB${buf.length > LIMITS.imageBytes ? '  OVER BUDGET' : ''}${said != null ? `  (${String(said).slice(0, 80)})` : ''}`);
    }
    if (cdp.exceptions.length) log(`page exceptions: ${cdp.exceptions.slice(0, 3).join(' | ')}`);
  } finally {
    await cdp?.close();
    server.close();
  }
  return out;
}

function busyNow() {
  const locks = lockHeld();
  let ps = '';
  try {
    ps = execFileSync('ps', ['-axo', 'pid=,args='], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  } catch {}
  return [...locks.map((l) => `lock ${l}`), ...findBusy(ps, [process.pid])];
}

async function main(argv) {
  const args = argv.filter((a) => !a.startsWith('--'));
  const flags = Object.fromEntries(argv.filter((a) => a.startsWith('--')).map((a) => { const [k, ...v] = a.slice(2).split('='); return [k, v.length ? v.join('=') : true]; }));
  if (flags.help !== undefined || (!args.length && flags.check === undefined)) {
    console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 25).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
    console.log(RECIPES);
    return 0;
  }
  if (flags.check !== undefined) {
    const which = typeof flags.check === 'string' && flags.check ? flags.check : args[0] ?? 'all';
    const r = checkTutorials(REPO_ROOT, which);
    for (const e of r.errors) console.log(`FAIL ${e}`);
    console.log(`${r.errors.length ? 'FAIL' : 'ok'}  ${which}: ${r.images} images, ${(r.bytes / 1024).toFixed(0)} KB of ${LIMITS.totalBytes / 1024} KB, ${r.errors.length} problems`);
    return r.errors.length ? 1 : 0;
  }
  const busy = busyNow();
  if (busy.length) {
    console.log(`busy: ${busy.slice(0, 3).join(' | ')}`);
    return 2;
  }
  await shoot(args[0], { only: flags.only ?? null });
  return 0;
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  main(process.argv.slice(2)).then((code) => process.exit(code), (err) => {
    console.error(`tutorial_shots: ${err.message}`);
    process.exit(1);
  });
}
