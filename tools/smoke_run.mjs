#!/usr/bin/env node
/**
 * smoke_run.mjs: one guarded run of the headless smoke, with a short summary (plan 65, step 2.2).
 *
 * Usage:  npm run smoke:run -- [--url=http://localhost:8000] [--only=a,b | --changed[=main]]
 *                              [--date=YYYY-MM-DD] [--artifacts=dir] [--force] [--wait=600] [--stall=180]
 *
 * A local --url on any port: when nothing answers there, tools/serve.py is started on that port for this checkout.
 * What it adds around tools/headless_check.mjs: one run at a time on this machine (a lock directory),
 * a refusal when another smoke, sw_check, screenshot driver or headless Chrome is already running, the
 * dev server started and stopped when it is not up (and a check that it serves THIS checkout), a watchdog
 * for a run that goes silent, --changed (only the sections the branch's changed files need, see
 * tools/smoke_map.mjs), a 24 h record so a full pass on an unchanged clean tree is not run twice, and a
 * summary of at most 15 lines. It never kills a process it did not start. A failed section's screenshots
 * and report go to a folder the summary names on an `ARTIFACTS:` line (plan 69).
 *
 * Output: the first two stdout lines are `LOG: <path>` and `SUMMARY: <path>` (both under os.tmpdir()), then
 * the summary. Exit: 0 pass (or a recorded pass), 1 fail, 2 error, 3 busy, 4 nothing to run.
 * Created by Michael Sieler. Last updated: 2026-12-20.
 */
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DEFAULT_URL, SECTIONS } from './headless_check.mjs';
import { selectSections } from './smoke_map.mjs';

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '');
const HOUR = 3600 * 1000;

// A fixed path, not os.tmpdir(), so sessions with different TMPDIRs still share one lock.
export const LOCK_DIR = process.env.FLAPPY_SMOKE_LOCK || '/tmp/flappy-smoke.lock';
export const PASS_DIR = process.env.FLAPPY_SMOKE_PASS_DIR || '/tmp/flappy-smoke-pass';

// ---------------------------------------------------------------- arguments

export function parseRunArgs(argv) {
  const out = { url: DEFAULT_URL, only: null, changed: null, date: null, force: false, waitMs: 600000, stallMs: 180000 };
  const seconds = (arg, value) => {
    if (!/^\d+(\.\d+)?$/.test(value)) throw new Error(`${arg}: seconds, a plain number`);
    return Math.round(Number(value) * 1000);
  };
  for (const arg of argv) {
    if (arg === '--force') out.force = true;
    else if (arg === '--changed') out.changed = 'main';
    else if (arg.startsWith('--changed=')) {
      out.changed = arg.slice('--changed='.length);
      if (!out.changed) throw new Error('--changed=: name a base branch or commit');
    } else if (arg.startsWith('--artifacts=')) {
      out.artifacts = arg.slice('--artifacts='.length);
      if (!out.artifacts) throw new Error('--artifacts=: name a folder');
    } else if (arg.startsWith('--only=')) {
      out.only = arg.slice('--only='.length).split(',').map((s) => s.trim()).filter(Boolean);
      const names = SECTIONS.map((s) => s.name);
      const unknown = out.only.filter((n) => !names.includes(n));
      if (!out.only.length || unknown.length) {
        throw new Error(`--only: ${unknown.length ? `no section ${unknown.join(', ')}` : 'name at least one section'}; the sections are ${names.join(', ')}`);
      }
    } else if (arg.startsWith('--url=')) out.url = arg.slice('--url='.length);
    else if (arg.startsWith('--date=')) {
      out.date = arg.slice('--date='.length);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(out.date)) throw new Error('--date: a day as YYYY-MM-DD');
    } else if (arg.startsWith('--wait=')) out.waitMs = seconds('--wait', arg.slice('--wait='.length));
    else if (arg.startsWith('--stall=')) {
      out.stallMs = seconds('--stall', arg.slice('--stall='.length));
      if (!out.stallMs) throw new Error('--stall: more than 0 seconds');
    } else throw new Error(`unknown option ${arg} (use --url=, --only=a,b, --changed[=base], --date=YYYY-MM-DD, --artifacts=dir, --force, --wait=s, --stall=s)`);
  }
  if (out.only && out.changed) throw new Error('--only and --changed cannot be used together');
  out.url = out.url.replace(/\/+$/, '');
  return out;
}

/** The argument list for the smoke driver: url, then only, date and artifacts when they are set. */
export function buildSmokeArgs({ url, only = null, date = null, artifacts = null }) {
  return [
    'tools/headless_check.mjs',
    `--url=${url}`,
    ...(only ? [`--only=${only.join(',')}`] : []),
    ...(date ? [`--date=${date}`] : []),
    ...(artifacts ? [`--artifacts=${artifacts}`] : []),
  ];
}

// ---------------------------------------------------------------- lock

const defaultSleep = (ms) => new Promise((res) => setTimeout(res, ms));

function defaultIsAlive(pid) {
  try {
    process.kill(Number(pid), 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM'; // alive, owned by someone else
  }
}

function readLockPid(dir) {
  try {
    const n = Number(readFileSync(join(dir, 'pid'), 'utf8').trim());
    return Number.isInteger(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

/** One run at a time: mkdir is the atomic take; a lock whose holder is gone is taken over. */
export async function acquireLock(dir, { pid = process.pid, isAlive = defaultIsAlive, waitMs = 600000, pollMs = 2000, sleep = defaultSleep } = {}) {
  const t0 = Date.now();
  for (;;) {
    try {
      mkdirSync(dir);
      writeFileSync(join(dir, 'pid'), String(pid));
      return { ok: true };
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
    }
    const holder = readLockPid(dir);
    let stale;
    try {
      // No readable pid: the taker may be between its mkdir and its write, so give it 10 s.
      stale = holder === null ? Date.now() - statSync(dir).mtimeMs > 10000 : !isAlive(holder);
    } catch {
      continue; // the lock vanished while we looked; try the mkdir again
    }
    if (stale) {
      // Move it aside first (atomic: only one taker wins), then check it was the lock we judged stale.
      const aside = `${dir}.stale-${pid}-${Date.now()}`;
      try {
        renameSync(dir, aside);
      } catch {
        continue; // someone else took it over
      }
      if (readLockPid(aside) === holder) rmSync(aside, { recursive: true, force: true });
      else {
        // A fresh lock slipped in between our read and the rename: put it back if the path is free.
        try { renameSync(aside, dir); } catch { rmSync(aside, { recursive: true, force: true }); }
      }
      continue;
    }
    const left = waitMs - (Date.now() - t0);
    if (left <= 0) return { ok: false, reason: 'busy', holder };
    await sleep(Math.min(pollMs, left));
  }
}

/** Remove the lock only when it is ours. */
export function releaseLock(dir, pid = process.pid) {
  try {
    if (readLockPid(dir) !== Number(pid)) return false;
    rmSync(dir, { recursive: true, force: true });
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- busy check

const SHELL_OR_TOOL = /^(?:\S*\/)?-?(?:ba|z|k|da|fi|c|tc|a)?sh(?:\s|$)|^(?:\S*\/)?(?:grep|egrep|pgrep|rg|ps|sudo|env|watch|tail|less|cat|ssh)(?:\s|$)/;

/** The lines of `ps -axo pid=,args=` that are another smoke, sw_check, a screenshot driver or a headless Chrome. */
export function findBusy(psText, ownPids = []) {
  const own = new Set(ownPids.map(String));
  const found = [];
  for (const raw of String(psText).split('\n')) {
    const m = /^\s*(\d+)\s+(.+?)\s*$/.exec(raw);
    if (!m || own.has(m[1])) continue;
    const args = m[2];
    if (SHELL_OR_TOOL.test(args)) continue; // a shell or grep that merely names the words
    const isNode = /^(?:\S*\/)?node(?:\s|$)/.test(args);
    const script = /(?:^|[\s/])(?:headless_check|sw_check)\.m?js\b/.test(args) || /(?:^|[\s/])[^\s/]*shot[^\s/]*\.m?js\b/.test(args);
    const exe = args.split(/\s--/)[0].split('/').pop();
    const headlessChrome = /chrom/i.test(exe) && /\s--headless\b/.test(args);
    if ((isNode && script) || headlessChrome) found.push(`${m[1]} ${args}`);
  }
  return found;
}

/** serve.py's arguments for a local http URL with a port (any port, plan 75), serving root; null for anything else. */
export function localServeArgs(url, root) {
  let u;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(u.hostname) || !u.port) return null;
  return ['tools/serve.py', '--port', u.port, '--root', root];
}

// ---------------------------------------------------------------- log and summary

/** What the smoke printed: one `ok   <label>` / `FAIL <label>` line per check, then the totals. */
export function parseSmokeLog(text) {
  const lines = String(text).split('\n');
  let okCount = 0;
  const failed = [];
  for (const line of lines) {
    if (line.startsWith('ok   ')) okCount++;
    else if (line.startsWith('FAIL ')) failed.push(line.slice(5));
  }
  const totals = /^(\d+) checks; by section: (.*)$/m.exec(text);
  const bySection = [];
  if (totals) {
    for (const part of totals[2].split(' · ')) {
      const s = /^(.+) (\d+)$/.exec(part.trim());
      if (s) bySection.push({ name: s[1], checks: Number(s[2]) });
    }
  }
  const count = /^(\d+) check\(s\) failed$/m.exec(text);
  const artifactsLine = /^artifacts: (.+)$/m.exec(text);
  return {
    checks: totals ? Number(totals[1]) : okCount + failed.length,
    failedCount: count ? Number(count[1]) : failed.length,
    failed,
    bySection,
    passed: /^all checks passed$/m.test(text),
    artifacts: artifactsLine ? artifactsLine[1] : null,
  };
}

const MAX_LINE = 300;
const MAX_LINES = 15;
const cut = (s) => (s.length > MAX_LINE ? `${s.slice(0, MAX_LINE - 1)}…` : s);

/** The summary: at most 15 lines (a long first failure is trimmed to fit), no line over 300 characters. */
export function formatSummary({ result, command, counts, failed = [], firstFailure = '', log, note = '', artifacts = '' }) {
  const head = [`RESULT: ${result}`];
  if (command) head.push(`COMMAND: ${command}`);
  if (counts) head.push(`COUNTS: ${counts}`);
  const tail = [];
  if (artifacts) tail.push(`ARTIFACTS: ${artifacts}`);
  if (log) tail.push(`LOG: ${log}`);
  if (note) tail.push(`NOTE: ${note}`);

  const failLines = [];
  if (failed.length) {
    const shown = failed.slice(0, 5);
    failLines.push(`FAILED: ${shown[0]}`, ...shown.slice(1).map((l) => `  ${l}`));
    if (failed.length > shown.length) failLines.push(`  … and ${failed.length - shown.length} more`);
  }
  let ff = String(firstFailure).split('\n').map((l) => l.replace(/\s+$/, '')).filter((l) => l !== '').slice(0, 5);
  const room = MAX_LINES - head.length - tail.length - failLines.length;
  ff = ff.slice(0, Math.max(room, 1));
  const ffLines = ff.length ? [`FIRST FAILURE: ${ff[0]}`, ...ff.slice(1).map((l) => `  ${l}`)] : [];

  const lines = [...head, ...failLines, ...ffLines, ...tail].slice(0, MAX_LINES).map(cut);
  return `${lines.join('\n')}\n`;
}

// ---------------------------------------------------------------- watchdog

let activeChild = null;

function killGroup(child, signal) {
  try { process.kill(-child.pid, signal); } catch { try { child.kill(signal); } catch { /* already gone */ } }
}

/** Kill the child runWatched started (a signal arrived); its whole process group, so Chrome goes too. */
export function killActive() {
  if (activeChild) killGroup(activeChild, 'SIGKILL');
}

/** Run cmd with stdout and stderr appended to logPath; kill it when the log has not grown for stallMs. */
export function runWatched(cmd, args, { logPath, stallMs = 180000, pollMs = 1000, cwd, env } = {}) {
  return new Promise((resolvePromise, reject) => {
    const fd = openSync(logPath, 'a');
    let child;
    try {
      child = spawn(cmd, args, { cwd, env, stdio: ['ignore', fd, fd], detached: true });
    } catch (err) {
      closeSync(fd);
      reject(err);
      return;
    }
    closeSync(fd);
    activeChild = child;
    let stalled = false;
    let done = false;
    let lastSize = statSync(logPath).size;
    let lastGrow = Date.now();
    let killTimer = null;
    const finish = (code) => {
      if (done) return;
      done = true;
      clearInterval(timer);
      clearTimeout(killTimer);
      if (activeChild === child) activeChild = null;
      resolvePromise({ code: stalled ? null : code, stalled });
    };
    const timer = setInterval(() => {
      if (stalled) return;
      let size = lastSize;
      try { size = statSync(logPath).size; } catch { /* keep the last size */ }
      if (size !== lastSize) {
        lastSize = size;
        lastGrow = Date.now();
      } else if (Date.now() - lastGrow >= stallMs) {
        stalled = true;
        killGroup(child, 'SIGTERM');
        killTimer = setTimeout(() => { killGroup(child, 'SIGKILL'); finish(null); }, 3000);
      }
    }, pollMs);
    child.once('error', (err) => { if (!done) { done = true; clearInterval(timer); reject(err); } });
    child.once('exit', (code) => finish(code));
  });
}

// ---------------------------------------------------------------- changed files, pass record

function git(cwd, args) {
  const env = { ...process.env };
  for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) delete env[k];
  return execFileSync('git', args, { cwd, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
}

/** Committed since the merge-base with `base`, plus uncommitted and untracked (not ignored) paths; deleted files count. */
export function changedFiles(cwd, base = 'main') {
  const mergeBase = git(cwd, ['merge-base', base, 'HEAD']).trim();
  const tracked = git(cwd, ['diff', '--name-only', '--no-renames', '-z', mergeBase]);
  const untracked = git(cwd, ['ls-files', '--others', '--exclude-standard', '-z']);
  const paths = `${tracked}\0${untracked}`.split('\0').filter(Boolean);
  return [...new Set(paths)].sort();
}

/** The key of a tree and a run's options: the whole `git ls-files -s` text (every blob hash) plus url, only and date. */
export function treeKey(lsFilesText, { url, only = null, date = null } = {}) {
  return createHash('sha256').update(JSON.stringify({ tree: lsFilesText, url, only, date })).digest('hex');
}

export function isCleanTree(statusPorcelainText) {
  return String(statusPorcelainText) === '';
}

export function makePassRecord({ full, passed, clean, key, checks, now = Date.now() }) {
  return full && passed && clean ? { key, at: now, checks } : null;
}

export function matchPassRecord(record, { key, clean, force, now = Date.now() }) {
  return record && record.key === key && clean && !force && now - record.at < 24 * HOUR ? record : null;
}

export function servedMatches(servedText, localText) {
  return servedText === localText;
}

/**
 * The paths the served-tree check compares: src/logic.js (stamped at every push) plus every changed path a
 * browser could fetch (not tests/, not .md, not a dot folder), at most `max`, so a server from main or a
 * sibling worktree is caught even when only scene or ui files differ.
 */
export function servedPaths(changed = [], max = 40) {
  const out = ['src/logic.js'];
  for (const p of changed) {
    if (out.length >= max) break;
    if (p.startsWith('tests/') || p.endsWith('.md') || p.startsWith('.') || out.includes(p)) continue;
    out.push(p);
  }
  return out;
}

// ---------------------------------------------------------------- run plan

export function planRun({ only, changed, selection }) {
  if (only) return { mode: 'only', only };
  if (changed && selection) {
    if (selection.mode === 'subset') return { mode: 'only', only: selection.sections };
    if (selection.mode === 'none') return { mode: 'none', only: null };
    // A step's --changed run that would need every section runs nothing: the full run on the branch tip covers it (plan 65, A9).
    if (selection.mode === 'full') return { mode: 'deferred', only: null };
  }
  return { mode: 'full', only: null };
}

// ---------------------------------------------------------------- the CLI

const EXIT = { pass: 0, fail: 1, error: 2, busy: 3, none: 4 };

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

async function get(url, ms = 3000) {
  const res = await fetch(url, { signal: AbortSignal.timeout(ms) });
  return { status: res.status, text: await res.text() };
}

async function answers(url) {
  try { return (await get(`${url}/`)).status === 200; } catch { return false; }
}

/** The first non-empty log line that is not a check, for a smoke that ended with exit 2 or no totals. */
function logHint(text) {
  const line = text.split('\n').find((l) => l.trim() && !l.startsWith('ok   ') && !l.startsWith('FAIL '));
  return line ? line.trim() : '';
}

/** The first FAIL line and up to four lines after it, stopping at an ok line, a blank line or the totals. */
function firstFailureText(text) {
  const lines = text.split('\n');
  const at = lines.findIndex((l) => l.startsWith('FAIL '));
  if (at < 0) return '';
  const out = [lines[at]];
  for (let i = at + 1; i < lines.length && out.length < 5; i++) {
    const l = lines[i];
    if (l.startsWith('ok   ') || l.trim() === '' || /^\d+ checks; by section:/.test(l)) break;
    out.push(l);
  }
  return out.join('\n');
}

async function cli() {
  const argv = process.argv.slice(2);
  let args;
  try {
    args = parseRunArgs(argv);
  } catch (err) {
    console.error(`smoke_run: ${err.message}`);
    console.log(formatSummary({ result: 'error', command: `smoke_run ${argv.join(' ')}`, note: err.message }).replace(/\n+$/, ''));
    return 2;
  }

  const id = `${stamp()}-${process.pid}`;
  const logPath = join(tmpdir(), `flappy-smoke-${id}.log`);
  const summaryPath = join(tmpdir(), `flappy-smoke-${id}.summary.txt`);
  console.log(`LOG: ${logPath}`);
  console.log(`SUMMARY: ${summaryPath}`);

  let command = `smoke_run ${argv.join(' ')}`.trim();
  let counts = '';
  let haveLock = false;
  let serverChild = null;
  const report = (result, fields = {}) => {
    const text = formatSummary({ result, command, counts, log: logPath, ...fields });
    try { writeFileSync(summaryPath, text); } catch { /* the stdout copy still prints */ }
    console.log(text.replace(/\n+$/, ''));
    return EXIT[result];
  };
  const cleanup = () => {
    killActive();
    if (serverChild) {
      try { process.kill(-serverChild.pid, 'SIGTERM'); } catch { try { serverChild.kill('SIGTERM'); } catch { /* gone */ } }
      serverChild = null;
    }
    if (haveLock) {
      releaseLock(LOCK_DIR);
      haveLock = false;
    }
  };
  for (const [sig, num] of [['SIGINT', 2], ['SIGTERM', 15], ['SIGHUP', 1]]) {
    process.on(sig, () => {
      cleanup();
      try { writeFileSync(summaryPath, formatSummary({ result: 'error', command, counts, log: logPath, note: `stopped by ${sig}` })); } catch { /* best effort */ }
      process.exit(128 + num);
    });
  }

  try {
    const lock = await acquireLock(LOCK_DIR, { waitMs: args.waitMs });
    if (!lock.ok) {
      return report('busy', { note: `another smoke run holds the lock (pid ${lock.holder ?? 'unknown'}); waited ${Math.round(args.waitMs / 1000)} s` });
    }
    haveLock = true;

    const busy = findBusy(execFileSync('ps', ['-axo', 'pid=,args='], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }), [process.pid]);
    if (busy.length) {
      return report('busy', { note: `already running: ${busy.slice(0, 3).join(' | ')}${busy.length > 3 ? ` (and ${busy.length - 3} more)` : ''}` });
    }

    let selection = null;
    let files = [];
    if (args.changed) {
      files = changedFiles(REPO_ROOT, args.changed);
      selection = selectSections(files);
    }
    const plan = planRun({ only: args.only, changed: args.changed, selection });
    const smokeArgs = buildSmokeArgs({ url: args.url, only: plan.only, date: args.date, artifacts: args.artifacts });
    command = `node ${smokeArgs.join(' ')}`;
    const planNote = args.changed ? `--changed vs ${args.changed}: ${files.length} files; ${selection.mode === 'subset' ? `${plan.only.length} sections` : selection.mode} (${selection.why})` : '';
    if (plan.mode === 'none') {
      counts = '0 sections';
      return report('none', { note: `nothing to run: ${selection.why}` });
    }
    if (plan.mode === 'deferred') {
      counts = '0 sections';
      return report('none', { note: `full selection (${selection.why}): deferred to the tip's full run (npm run smoke:run)` });
    }

    let key = null;
    let clean = false;
    if (plan.mode === 'full') {
      key = treeKey(git(REPO_ROOT, ['ls-files', '-s']), { url: args.url, only: null, date: args.date });
      clean = isCleanTree(git(REPO_ROOT, ['status', '--porcelain']));
      let record = null;
      try { record = JSON.parse(readFileSync(join(PASS_DIR, `${key}.json`), 'utf8')); } catch { /* none, or unreadable */ }
      const hit = matchPassRecord(record, { key, clean, force: args.force });
      if (hit) {
        counts = `${hit.checks} checks (recorded)`;
        return report('pass', { note: `recorded pass from ${new Date(hit.at).toISOString()}; --force runs it again` });
      }
    }

    // The server: use one that answers; else start serve.py on the URL's port for this checkout; either way it must serve this checkout.
    if (!(await answers(args.url))) {
      const serveArgs = localServeArgs(args.url, REPO_ROOT);
      if (!serveArgs) {
        return report('error', { note: `nothing answers at ${args.url} and tools/serve.py serves only http://localhost:<port>` });
      }
      const serverLog = openSync(join(tmpdir(), `flappy-smoke-${id}.server.log`), 'a');
      serverChild = spawn('python3', serveArgs, { cwd: REPO_ROOT, stdio: ['ignore', serverLog, serverLog], detached: true });
      closeSync(serverLog);
      serverChild.once('error', () => { serverChild = null; });
      let up = false;
      for (let i = 0; i < 30 && serverChild && !up; i++) {
        await new Promise((res) => setTimeout(res, 500));
        up = await answers(args.url);
      }
      if (!up) return report('error', { note: `tools/serve.py did not answer at ${args.url} within 15 s` });
    }
    let sinceMain = [];
    try { sinceMain = changedFiles(REPO_ROOT, 'main'); } catch { /* no main here: logic.js alone */ }
    for (const p of servedPaths(sinceMain)) {
      const local = join(REPO_ROOT, p);
      if (!existsSync(local)) continue; // deleted on this branch
      let served = null;
      try {
        const res = await fetch(`${args.url}/${p}`, { signal: AbortSignal.timeout(3000) });
        served = Buffer.from(await res.arrayBuffer()).toString('latin1');
      } catch { /* reported below */ }
      if (served === null || !servedMatches(served, readFileSync(local).toString('latin1'))) {
        return report('error', { note: `the server at ${args.url} serves another checkout (${p} differs)` });
      }
    }

    const run = await runWatched(process.execPath, smokeArgs, {
      logPath, stallMs: args.stallMs, cwd: REPO_ROOT, env: { ...process.env, FLAPPY_SMOKE_RUN_ID: id },
    });
    const logText = existsSync(logPath) ? readFileSync(logPath, 'utf8') : '';
    if (run.stalled) {
      return report('error', { note: `no output for ${Math.round(args.stallMs / 1000)} s; stopped` });
    }
    const parsed = parseSmokeLog(logText);
    counts = `${parsed.checks} checks, ${parsed.failedCount} failed, ${parsed.bySection.length} sections`;
    const detail = { failed: parsed.failed, firstFailure: firstFailureText(logText), artifacts: parsed.artifacts };
    if (run.code === 0 && parsed.passed) {
      if (plan.mode === 'full') {
        // The tree may have changed during a 16-minute run: record only if key and clean still hold.
        const keyAfter = treeKey(git(REPO_ROOT, ['ls-files', '-s']), { url: args.url, only: null, date: args.date });
        const cleanAfter = isCleanTree(git(REPO_ROOT, ['status', '--porcelain']));
        const rec = keyAfter === key && cleanAfter && makePassRecord({ full: true, passed: true, clean, key, checks: parsed.checks });
        if (rec) {
          mkdirSync(PASS_DIR, { recursive: true });
          writeFileSync(join(PASS_DIR, `${key}.json`), JSON.stringify(rec));
        }
      }
      return report('pass', { note: planNote });
    }
    if (run.code === 1) return report('fail', { ...detail, note: planNote });
    const why = run.code === 0 ? 'exit 0 but no "all checks passed" line' : `exit ${run.code ?? 'by signal'}`;
    return report('error', { ...detail, note: `${why}; ${logHint(logText)}`.replace(/; $/, '') });
  } catch (err) {
    return report('error', { note: `${err && err.message ? err.message : err}` });
  } finally {
    cleanup();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exit(await cli());
}
