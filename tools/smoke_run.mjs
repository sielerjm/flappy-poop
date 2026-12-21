#!/usr/bin/env node
/**
 * smoke_run.mjs: one guarded run of the headless smoke, with a short summary (plan 65, step 2.2; shards plan 75).
 *
 * Usage:  npm run smoke:run -- [--url=http://localhost:8000] [--only=a,b | --changed[=main]] [--shards=auto|1-4]
 *                              [--snapshot=<rev>] [--date=YYYY-MM-DD] [--artifacts=dir] [--force] [--wait=600] [--stall=180]
 *         node tools/smoke_run.mjs slot list | take --owner X [--n N] [--wait s] | release --owner X
 *
 * A local --url on any port: when nothing answers there, tools/serve.py is started on that port for this checkout.
 * What it adds around tools/headless_check.mjs: Chrome slots for the whole Mac (SLOT_COUNT in /tmp/flappy-smoke.slots;
 * one per shard, all or nothing below the minimum), the run split into shards by tools/smoke_shards.mjs and merged
 * into one summary, a refusal when sw_check, a screenshot driver or a headless Chrome not on a held slot is running,
 * --snapshot (a commit from a temp copy on a free port), the dev server started and stopped when it is not up (and a
 * check that it serves THIS checkout), a watchdog for a run that goes silent, --changed (only the sections the
 * branch's changed files need, see tools/smoke_map.mjs), a 24 h record so a full pass on an unchanged clean tree is
 * not run twice, and a summary of at most 15 lines. It never kills a process it did not start. A failed section's
 * screenshots and report go to a folder the summary names on an `ARTIFACTS:` line (plan 69).
 *
 * Output: the first two stdout lines are `LOG: <path>` and `SUMMARY: <path>` (both under os.tmpdir()), then
 * the summary. Exit: 0 pass (or a recorded pass), 1 fail, 2 error, 3 busy, 4 nothing to run.
 * Created by Michael Sieler. Last updated: 2026-12-21.
 */
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DEFAULT_URL, SECTIONS, expandOnly } from './headless_check.mjs';
import { selectSections } from './smoke_map.mjs';
import { planShards } from './smoke_shards.mjs';
import { ARTIFACT_PREFIX, pruneRuns } from './smoke_artifacts.mjs';

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '');
const HOUR = 3600 * 1000;

// A fixed path, not os.tmpdir(), so sessions with different TMPDIRs still share one lock.
export const LOCK_DIR = process.env.FLAPPY_SMOKE_LOCK || '/tmp/flappy-smoke.lock';
export const PASS_DIR = process.env.FLAPPY_SMOKE_PASS_DIR || '/tmp/flappy-smoke-pass';

// ---------------------------------------------------------------- arguments

export function parseRunArgs(argv) {
  const out = { url: DEFAULT_URL, only: null, changed: null, date: null, force: false, waitMs: 600000, stallMs: 180000, shards: 'auto', snapshot: null };
  const seconds = (arg, value) => {
    if (!/^\d+(\.\d+)?$/.test(value)) throw new Error(`${arg}: seconds, a plain number`);
    return Math.round(Number(value) * 1000);
  };
  for (const arg of argv) {
    if (arg === '--force') out.force = true;
    else if (arg.startsWith('--snapshot=')) {
      out.snapshot = arg.slice('--snapshot='.length);
      if (!out.snapshot) throw new Error('--snapshot=: name a commit, branch or tag');
    }
    else if (arg.startsWith('--shards=')) {
      const v = arg.slice('--shards='.length);
      if (v === 'auto') out.shards = 'auto';
      else if (/^[1-4]$/.test(v)) out.shards = Number(v);
      else throw new Error('--shards: auto, or a count from 1 to 4 (the Chrome slots)');
    }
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
    } else throw new Error(`unknown option ${arg} (use --url=, --only=a,b, --changed[=base], --date=YYYY-MM-DD, --artifacts=dir, --force, --wait=s, --stall=s, --shards=auto|n, --snapshot=rev)`);
  }
  if (out.only && out.changed) throw new Error('--only and --changed cannot be used together');
  if (out.snapshot && out.changed) throw new Error('--snapshot and --changed cannot be used together (a snapshot runs a commit, not a branch\'s changes)');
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

// ---------------------------------------------------------------- Chrome slots (plan 75, D3 a)

// A fixed path, as the lock's: SLOT_COUNT Chrome slots for the whole Mac. A smoke takes one per shard; a holder is a
// live pid, or a named owner (`slot take --owner`) until its expiry. sw_check takes them all.
export const SLOT_DIR = process.env.FLAPPY_SMOKE_SLOTS || '/tmp/flappy-smoke.slots';
// 4, not D3's 8 (75.13): eight Chromes at once (two 4-shard runs) failed timing checks on this 16-core Mac;
// four passed. Pending Michael's yes. A second worktree's run waits, or takes 2 when 2 are free.
export const SLOT_COUNT = 4;
const SLOT_TTL_MS = 30 * 60000;

function readHolder(path) {
  try { return JSON.parse(readFileSync(join(path, 'holder.json'), 'utf8')); } catch { return null; }
}

function slotIsStale(path, { isAlive, now }) {
  const h = readHolder(path);
  if (!h) {
    // No readable holder: the taker may be between its mkdir and its write, so give it 10 s.
    try { return now() - statSync(path).mtimeMs > 10000; } catch { return false; }
  }
  if (h.owner) return now() > h.until;
  return !isAlive(h.pid);
}

/** Who holds which slot now (stale ones left out): [{ slot, pid, owner, until }]. */
export function slotHolders(dir = SLOT_DIR, { size = SLOT_COUNT, isAlive = defaultIsAlive, now = Date.now } = {}) {
  const out = [];
  for (let i = 0; i < size; i++) {
    const path = join(dir, `slot-${i}`);
    if (!existsSync(path) || slotIsStale(path, { isAlive, now })) continue;
    out.push({ slot: i, ...(readHolder(path) ?? {}) });
  }
  return out;
}

/** Slots free now (missing or stale). */
export function freeSlots(dir = SLOT_DIR, opts = {}) {
  return (opts.size ?? SLOT_COUNT) - slotHolders(dir, opts).length;
}

function tryTake(path, holder, { isAlive, now }) {
  try {
    mkdirSync(path);
  } catch (err) {
    if (err.code !== 'EEXIST') throw err;
    if (!slotIsStale(path, { isAlive, now })) return false;
    // Move it aside first (atomic: only one taker wins), then take the free path.
    const aside = `${path}.stale-${process.pid}-${now()}-${Math.random().toString(36).slice(2, 8)}`;
    try { renameSync(path, aside); } catch { return false; }
    // Another taker may have put a fresh holder there between our check and the rename: put it back.
    if (!slotIsStale(aside, { isAlive, now })) {
      try { renameSync(aside, path); } catch { /* the path was retaken: the moved holder is lost either way */ }
      return false;
    }
    rmSync(aside, { recursive: true, force: true });
    try { mkdirSync(path); } catch { return false; }
  }
  writeFileSync(join(path, 'holder.json'), JSON.stringify(holder));
  return true;
}

/**
 * Take between min and max slots, all or nothing below min (so two waiting runs never hold half each);
 * wait up to waitMs. A pid holder lasts while the pid lives; a named owner holds for ttlMs.
 */
export async function takeSlots(dir = SLOT_DIR, {
  min = 1, max = min, pid = process.pid, owner = null, ttlMs = SLOT_TTL_MS, size = SLOT_COUNT,
  isAlive = defaultIsAlive, now = Date.now, waitMs = 600000, pollMs = 2000, sleep = defaultSleep,
} = {}) {
  mkdirSync(dir, { recursive: true });
  const t0 = Date.now();
  for (;;) {
    const holder = owner ? { owner, until: now() + ttlMs, pid } : { pid };
    const got = [];
    for (let i = 0; i < size && got.length < max; i++) {
      if (tryTake(join(dir, `slot-${i}`), holder, { isAlive, now })) got.push(i);
    }
    if (got.length >= min) return { ok: true, slots: got };
    for (const i of got) rmSync(join(dir, `slot-${i}`), { recursive: true, force: true });
    const left = waitMs - (Date.now() - t0);
    if (left <= 0) return { ok: false, reason: 'busy', holders: slotHolders(dir, { size, isAlive, now }) };
    await sleep(Math.min(pollMs, left));
  }
}

/** Free the slots held by this pid (or this owner name); returns how many. */
export function releaseSlots(dir = SLOT_DIR, { pid = null, owner = null, size = SLOT_COUNT } = {}) {
  let n = 0;
  for (let i = 0; i < size; i++) {
    const path = join(dir, `slot-${i}`);
    const h = readHolder(path);
    if (!h) continue;
    if ((owner && h.owner === owner) || (!owner && pid !== null && !h.owner && Number(h.pid) === Number(pid))) {
      rmSync(path, { recursive: true, force: true });
      n++;
    }
  }
  return n;
}

export const AUTO_SHARDS_MAX = 4;

/**
 * The slots another run holds (End review): this run's own slots are left out, so a Chrome left on one of
 * them by a killed run (whose stale slot this run just took) still reads busy.
 */
export function otherHeldSlots(holders, ownPid) {
  return holders.filter((h) => h.owner || Number(h.pid) !== Number(ownPid)).map((h) => h.slot);
}

/** Auto runs on 4, 2 or 1 shards, never 3 (Stage 3 review: 3 is the one count that failed idle); applied to the slots taken and to the planned groups. */
export function autoTrim(n) {
  return n === 3 ? 2 : n;
}

/** D2 (a): how many shards to ask for. auto: min(4, free) and at least 2 for a full run; 1 for --only of at most 3. */
export function autoShardCount({ shards = 'auto', full, onlyCount }) {
  if (shards !== 'auto') return { min: shards, max: shards };
  if (!full && onlyCount !== null && onlyCount <= 3) return { min: 1, max: 1 };
  // At most 4 (75.13: six Chromes at once read a load factor near the cap on this 16-core Mac and failed
  // timing checks; four passed). Pending Michael's yes on changing D2's 6.
  return { min: full ? 2 : 1, max: AUTO_SHARDS_MAX };
}

// ---------------------------------------------------------------- busy check

const SHELL_OR_TOOL = /^(?:\S*\/)?-?(?:ba|z|k|da|fi|c|tc|a)?sh(?:\s|$)|^(?:\S*\/)?(?:grep|egrep|pgrep|rg|ps|sudo|env|watch|tail|less|cat|ssh)(?:\s|$)/;

/** The lines of `ps -axo pid=,args=` that are another smoke, sw_check, a screenshot driver or a headless Chrome. */
export function findBusy(psText, ownPids = [], { heldSlots = [] } = {}) {
  const held = new Set(heldSlots.map(String));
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
    // A smoke's Chrome on a slot with a live holder (a flappy-smoke-s<slot>- profile) is counted by the slots,
    // not refused, and so are headless_check drivers while any slot is held; an unslotted run's Chrome
    // (flappy-smoke-u-), sw_check, screenshot drivers and other headless Chromes still are (D3).
    const slotOf = /--user-data-dir=\S*\/flappy-smoke-s(\d+)-/.exec(args);
    if (headlessChrome && slotOf && held.has(slotOf[1])) continue;
    if (held.size && isNode && /(?:^|[\s/])headless_check\.m?js\b/.test(args)) continue;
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

/**
 * One result from the shard logs (plan 75): checks and failures summed, each failure named by shard and
 * section (from the `== section` lines), the sections in SECTIONS order, and `text`: the shard logs one
 * after another, then one totals line as a serial log ends.
 */
export function mergeShardLogs(logs, order) {
  let checks = 0;
  let failedCount = 0;
  let passed = true;
  const failed = [];
  const counts = new Map();
  const parts = [];
  for (const { shard, text } of logs) {
    const p = parseSmokeLog(text);
    checks += p.checks;
    failedCount += p.failedCount;
    passed = passed && p.passed;
    for (const s of p.bySection) counts.set(s.name, (counts.get(s.name) ?? 0) + s.checks);
    let section = 'boot';
    for (const line of String(text).split('\n')) {
      const m = /^== section (\S+)/.exec(line);
      if (m) section = m[1];
      else if (line.startsWith('FAIL ')) failed.push(`[shard ${shard}, ${section}] ${line.slice(5)}`);
    }
    parts.push(`==== shard ${shard} ====\n${String(text).replace(/^\d+ checks; by section: .*$/m, (l) => `(shard) ${l}`)}`);
  }
  const bySection = order.filter((n) => counts.has(n)).map((name) => ({ name, checks: counts.get(name) }));
  const totals = `${checks} checks; by section: ${bySection.map((s) => `${s.name} ${s.checks}`).join(' · ')}`;
  const text = `${parts.join('\n')}\n${totals}\n${passed && failedCount === 0 ? 'all checks passed' : `${failedCount} check(s) failed`}\n`;
  return { checks, failedCount, failed, bySection, passed: passed && failedCount === 0, text };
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

const activeChildren = new Set();

function killGroup(child, signal) {
  try { process.kill(-child.pid, signal); } catch { try { child.kill(signal); } catch { /* already gone */ } }
}

/** Kill every child runWatched started (a signal arrived); each whole process group, so Chrome goes too. */
export function killActive() {
  for (const child of activeChildren) killGroup(child, 'SIGKILL');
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
    activeChildren.add(child);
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
      activeChildren.delete(child);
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

/** The key of a tree and a run's options: the whole `git ls-files -s` text (every blob hash) plus only and date. */
export function treeKey(lsFilesText, { only = null, date = null } = {}) {
  // No URL or port (plan 75): the same tree passes the same wherever it was served.
  return createHash('sha256').update(JSON.stringify({ tree: lsFilesText, only, date })).digest('hex');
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

// ---------------------------------------------------------------- snapshot (plan 75, 75.11)

/**
 * A commit's tracked files in a fresh folder under tmp (git archive into a tar file, then tar -x): no
 * `git worktree add`, so nothing writes into the Dropbox git dir. Returns { dir, sha }; throws on a bad rev.
 */
export function extractSnapshot(repo, rev, tmp = tmpdir()) {
  let sha;
  try {
    sha = git(repo, ['rev-parse', '--verify', '--quiet', `${rev}^{commit}`]).trim();
  } catch {
    throw new Error(`--snapshot: no commit ${rev}`);
  }
  const dir = mkdtempSync(join(tmp, `flappy-smoke-snap-${sha.slice(0, 8)}-`));
  const tar = join(dir, '.snapshot.tar');
  try {
    git(repo, ['archive', '--format=tar', `--output=${tar}`, sha]);
    execFileSync('tar', ['-xf', tar, '-C', dir], { stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (err) {
    rmSync(dir, { recursive: true, force: true });
    throw new Error(`--snapshot: could not extract ${rev} (${err.message})`);
  }
  rmSync(tar, { force: true });
  return { dir, sha };
}

/** The pass-record key of a snapshot run: the commit, only and date. */
export function snapshotKey(sha, { only = null, date = null } = {}) {
  return createHash('sha256').update(JSON.stringify({ commit: sha, only, date })).digest('hex');
}

/** A port free on localhost now (the OS picks it). */
export function freePort() {
  return new Promise((res, rej) => {
    const srv = createServer();
    srv.once('error', rej);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => res(port));
    });
  });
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

/** `slot take --owner <name> [--n 1]`, `slot release --owner <name>`, `slot list`: slots for callers whose process ends between commands. */
async function slotCli(argv) {
  const [verb, ...rest] = argv;
  const opt = (name) => {
    const i = rest.indexOf(`--${name}`);
    if (i >= 0) return rest[i + 1];
    const eq = rest.find((a) => a.startsWith(`--${name}=`));
    return eq ? eq.slice(name.length + 3) : null;
  };
  if (verb === 'list') {
    const held = slotHolders(SLOT_DIR);
    console.log(`${SLOT_COUNT - held.length} of ${SLOT_COUNT} slots free${held.length ? `; held: ${held.map((h) => `slot ${h.slot} ${h.owner ? `${h.owner} until ${new Date(h.until).toISOString()}` : `pid ${h.pid}`}`).join(', ')}` : ''}`);
    return 0;
  }
  const owner = opt('owner');
  if (!owner || !['take', 'release'].includes(verb)) {
    console.error('usage: smoke_run.mjs slot take --owner <name> [--n 1] [--wait 600] | slot release --owner <name> | slot list');
    return 2;
  }
  if (verb === 'release') {
    console.log(`released ${releaseSlots(SLOT_DIR, { owner })} slot(s) of ${owner}`);
    return 0;
  }
  const n = Number(opt('n') ?? 1);
  if (!Number.isInteger(n) || n < 1 || n > SLOT_COUNT) {
    console.error(`--n: a count from 1 to ${SLOT_COUNT}`);
    return 2;
  }
  const got = await takeSlots(SLOT_DIR, { min: n, max: n, owner, waitMs: Number(opt('wait') ?? 600) * 1000 });
  console.log(got.ok ? `took slot(s) ${got.slots.join(', ')} for ${owner} (30 minutes; release with: slot release --owner ${owner})` : `busy: no ${n} free slot(s)`);
  return got.ok ? 0 : 3;
}

async function cli() {
  const argv = process.argv.slice(2);
  if (argv[0] === 'slot') return slotCli(argv.slice(1));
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
  let haveSlots = false;
  let snap = null; // --snapshot: { dir, sha }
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
    if (haveSlots) {
      releaseSlots(SLOT_DIR, { pid: process.pid });
      haveSlots = false;
    }
    if (snap) {
      rmSync(snap.dir, { recursive: true, force: true, maxRetries: 3 });
      snap = null;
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
    let selection = null;
    let files = [];
    if (args.changed) {
      files = changedFiles(REPO_ROOT, args.changed);
      selection = selectSections(files);
    }
    const plan = planRun({ only: args.only, changed: args.changed, selection });
    const planNote = args.changed ? `--changed vs ${args.changed}: ${files.length} files; ${selection.mode === 'subset' ? `${plan.only.length} sections` : selection.mode} (${selection.why})` : '';
    command = `node ${buildSmokeArgs({ url: args.url, only: plan.only, date: args.date, artifacts: args.artifacts }).join(' ')}`;
    if (plan.mode === 'none') {
      counts = '0 sections';
      return report('none', { note: `nothing to run: ${selection.why}` });
    }
    if (plan.mode === 'deferred') {
      counts = '0 sections';
      return report('none', { note: `full selection (${selection.why}): deferred to the tip's full run (npm run smoke:run)` });
    }

    // --snapshot (plan 75, 75.11): a commit's files in a temp folder, served on a free port, driven by that
    // commit's own headless_check.mjs; the folder goes in cleanup (also on a signal).
    let root = REPO_ROOT;
    let sections = SECTIONS;
    let expand = expandOnly;
    if (args.snapshot) {
      snap = extractSnapshot(REPO_ROOT, args.snapshot);
      root = snap.dir;
      args.url = `http://localhost:${await freePort()}`;
      const mod = await import(pathToFileURL(join(root, 'tools', 'headless_check.mjs')).href);
      sections = mod.SECTIONS;
      expand = mod.expandOnly ?? expandOnly;
      command = `node ${buildSmokeArgs({ url: args.url, only: plan.only, date: args.date, artifacts: args.artifacts }).join(' ')} (snapshot ${snap.sha.slice(0, 12)})`;
    }

    let key = null;
    let clean = false;
    if (snap) {
      key = snapshotKey(snap.sha, { only: plan.only, date: args.date });
      clean = true; // a commit is clean by definition
      let record = null;
      try { record = JSON.parse(readFileSync(join(PASS_DIR, `${key}.json`), 'utf8')); } catch { /* none */ }
      const hit = plan.mode === 'full' && matchPassRecord(record, { key, clean, force: args.force });
      if (hit) {
        counts = `${hit.checks} checks (recorded)`;
        return report('pass', { note: `recorded pass of ${snap.sha.slice(0, 12)} from ${new Date(hit.at).toISOString()}; --force runs it again` });
      }
    } else if (plan.mode === 'full') {
      key = treeKey(git(REPO_ROOT, ['ls-files', '-s']), { only: null, date: args.date });
      clean = isCleanTree(git(REPO_ROOT, ['status', '--porcelain']));
      let record = null;
      try { record = JSON.parse(readFileSync(join(PASS_DIR, `${key}.json`), 'utf8')); } catch { /* none, or unreadable */ }
      const hit = matchPassRecord(record, { key, clean, force: args.force });
      if (hit) {
        counts = `${hit.checks} checks (recorded)`;
        return report('pass', { note: `recorded pass from ${new Date(hit.at).toISOString()}; --force runs it again` });
      }
    }

    // The sections this run covers, and the Chrome slots it takes: one per shard (plan 75, D2 and D3).
    const names = plan.only ? new Set(expand(plan.only, sections)) : null;
    const subset = sections.filter((x) => !names || names.has(x.name));
    const want = autoShardCount({ shards: args.shards, full: plan.mode === 'full', onlyCount: plan.only ? plan.only.length : null });
    // A run from a checkout before plan 75 holds the old one-run lock: wait it out as busy.
    const t0 = Date.now();
    for (let holder = readLockPid(LOCK_DIR); holder && defaultIsAlive(holder); holder = readLockPid(LOCK_DIR)) {
      if (Date.now() - t0 > args.waitMs) return report('busy', { note: `an older smoke run holds ${LOCK_DIR} (pid ${holder})` });
      await defaultSleep(2000);
    }
    const cap = Math.min(want.max, subset.length);
    const slots = await takeSlots(SLOT_DIR, { min: Math.min(want.min, cap), max: cap, waitMs: Math.max(0, args.waitMs - (Date.now() - t0)) });
    if (!slots.ok) {
      const who = slots.holders.map((h) => h.owner ?? `pid ${h.pid}`);
      return report('busy', { note: `no ${Math.min(want.min, cap)} free Chrome slot(s) of ${SLOT_COUNT} in ${Math.round(args.waitMs / 1000)} s; held by ${[...new Set(who)].join(', ') || 'nobody'}` });
    }
    haveSlots = true;
    if (args.shards === 'auto' && autoTrim(slots.slots.length) < slots.slots.length) {
      for (const i of slots.slots.splice(autoTrim(slots.slots.length))) rmSync(join(SLOT_DIR, `slot-${i}`), { recursive: true, force: true });
    }

    const busy = findBusy(execFileSync('ps', ['-axo', 'pid=,args='], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }), [process.pid], { heldSlots: otherHeldSlots(slotHolders(SLOT_DIR), process.pid) });
    if (busy.length) {
      return report('busy', { note: `already running: ${busy.slice(0, 3).join(' | ')}${busy.length > 3 ? ` (and ${busy.length - 3} more)` : ''}` });
    }

    // The server: use one that answers; else start serve.py on the URL's port for this checkout; either way it must serve this checkout.
    if (!(await answers(args.url))) {
      const serveArgs = localServeArgs(args.url, root);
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
    if (!snap) try { sinceMain = changedFiles(REPO_ROOT, 'main'); } catch { /* no main here: logic.js alone */ }
    for (const p of servedPaths(sinceMain)) {
      const local = join(root, p);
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

    let times = {};
    try { times = JSON.parse(readFileSync(join(root, 'tools', 'smoke_times.json'), 'utf8')).sections ?? {}; } catch { /* the median for all */ }
    let shards = slots.slots.length === 1 ? [subset.map((x) => x.name)] : planShards(subset, times, slots.slots.length);
    // Auto never runs 3 shards, also when a subset plans into 3 groups (End review).
    if (args.shards === 'auto' && autoTrim(shards.length) < shards.length) shards = planShards(subset, times, autoTrim(shards.length));
    if (shards.length < slots.slots.length) {
      // Fewer groups than slots: give the spare slots back at once.
      for (const i of slots.slots.slice(shards.length)) rmSync(join(SLOT_DIR, `slot-${i}`), { recursive: true, force: true });
    }
    let parsed;
    let logText;
    let runs;
    let artifactsRoot = null;
    if (shards.length === 1) {
      const smokeArgs = buildSmokeArgs({ url: args.url, only: plan.only, date: args.date, artifacts: args.artifacts });
      const run = await runWatched(process.execPath, smokeArgs, {
        logPath, stallMs: args.stallMs, cwd: root, env: { ...process.env, FLAPPY_SMOKE_RUN_ID: id, FLAPPY_SMOKE_SHARD: String(slots.slots[0]) },
      });
      runs = [run];
      logText = existsSync(logPath) ? readFileSync(logPath, 'utf8') : '';
      parsed = parseSmokeLog(logText);
    } else {
      // Shards: one child and one Chrome each, the shared server; a log and an artifact folder per shard.
      const shardDir = join(tmpdir(), `flappy-smoke-${id}.shards`);
      mkdirSync(shardDir, { recursive: true });
      artifactsRoot = args.artifacts || join(tmpdir(), `${ARTIFACT_PREFIX}${id}`);
      const logs = shards.map((_, k) => join(shardDir, `shard-${k + 1}.log`));
      for (const l of logs) writeFileSync(l, '');
      command = `node tools/headless_check.mjs --url=${args.url}${plan.only ? ` --only=${plan.only.join(',')}` : ''} in ${shards.length} shards${snap ? ` (snapshot ${snap.sha.slice(0, 12)})` : ''}`;
      runs = await Promise.all(shards.map((shard, k) => runWatched(process.execPath, buildSmokeArgs({
        url: args.url, only: shard, date: args.date, artifacts: join(artifactsRoot, `shard-${k + 1}`),
      }), {
        logPath: logs[k], stallMs: args.stallMs, cwd: root,
        env: { ...process.env, FLAPPY_SMOKE_RUN_ID: `${id}-s${k + 1}`, FLAPPY_SMOKE_SHARD: String(slots.slots[k]) },
      })));
      const merged = mergeShardLogs(logs.map((l, k) => ({ shard: k + 1, text: existsSync(l) ? readFileSync(l, 'utf8') : '' })), sections.map((x) => x.name));
      writeFileSync(logPath, merged.text);
      logText = merged.text;
      parsed = { ...merged, artifacts: existsSync(artifactsRoot) ? artifactsRoot : null };
      if (!args.artifacts) pruneRuns(tmpdir(), 5);
    }
    const stalled = runs.filter((r) => r.stalled).length;
    if (stalled) {
      return report('error', { note: `${stalled} of ${runs.length} shard(s) gave no output for ${Math.round(args.stallMs / 1000)} s; stopped` });
    }
    counts = `${parsed.checks} checks, ${parsed.failedCount} failed, ${parsed.bySection.length} sections${shards.length > 1 ? `, ${shards.length} shards` : ''}`;
    const shardNote = shards.length > 1 ? `shard logs: ${join(tmpdir(), `flappy-smoke-${id}.shards`)}` : '';
    const note = [planNote, shardNote].filter(Boolean).join('; ');
    const detail = { failed: parsed.failed, firstFailure: firstFailureText(logText), artifacts: parsed.artifacts };
    const code = runs.every((r) => r.code === 0) ? 0 : runs.some((r) => r.code !== 0 && r.code !== 1) ? (runs.find((r) => r.code !== 0 && r.code !== 1).code ?? null) : 1;
    if (code === 0 && parsed.passed) {
      if (plan.mode === 'full' && snap) {
        mkdirSync(PASS_DIR, { recursive: true });
        writeFileSync(join(PASS_DIR, `${key}.json`), JSON.stringify({ key, at: Date.now(), checks: parsed.checks, commit: snap.sha, shards: shards.length }));
      } else if (plan.mode === 'full') {
        // The tree may have changed during the run: record only if key and clean still hold.
        const keyAfter = treeKey(git(REPO_ROOT, ['ls-files', '-s']), { only: null, date: args.date });
        const cleanAfter = isCleanTree(git(REPO_ROOT, ['status', '--porcelain']));
        const rec = keyAfter === key && cleanAfter && makePassRecord({ full: true, passed: true, clean, key, checks: parsed.checks });
        if (rec) {
          mkdirSync(PASS_DIR, { recursive: true });
          writeFileSync(join(PASS_DIR, `${key}.json`), JSON.stringify({ ...rec, shards: shards.length }));
        }
      }
      return report('pass', { note });
    }
    if (code === 1) return report('fail', { ...detail, note });
    const why = code === 0 ? 'exit 0 but no "all checks passed" line' : `exit ${code ?? 'by signal'}`;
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
