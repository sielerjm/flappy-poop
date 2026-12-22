// Plan 65, steps 2.1 (tests) and 2.2 (modules): tools/smoke_run.mjs (the lock, busy check, summary,
// watchdog, pass record and --changed planning around the smoke) and tools/smoke_map.mjs (which smoke
// sections a changed path needs). Node built-ins only; every temp file lives under os.tmpdir() and is
// removed. The real LOCK_DIR and PASS_DIR are never touched.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  parseRunArgs, acquireLock, releaseLock, findBusy, parseSmokeLog, formatSummary, runWatched,
  changedFiles, treeKey, isCleanTree, makePassRecord, matchPassRecord, planRun, servedPaths,
} from '../tools/smoke_run.mjs';
import * as smokeRun from '../tools/smoke_run.mjs'; // plan 69: buildSmokeArgs, read off the namespace so the file loads before it exists
import { MAP, ALWAYS, selectSections } from '../tools/smoke_map.mjs';
import { SECTIONS } from '../tools/headless_check.mjs';

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));
const HOUR = 3600 * 1000;

function tempDir(prefix = 'flappy-smoke-test-') {
  return mkdtempSync(join(tmpdir(), prefix));
}

// ---------------------------------------------------------------- lock

test('lock: taken, held by its pid, released by the same pid', async () => {
  const base = tempDir();
  try {
    const dir = join(base, 'lock');
    const got = await acquireLock(dir, { pid: 4001, isAlive: () => true, waitMs: 50, pollMs: 10 });
    assert.equal(got.ok, true);
    assert.equal(readFileSync(join(dir, 'pid'), 'utf8').trim(), '4001');
    assert.equal(releaseLock(dir, 4001), true);
    assert.equal(existsSync(dir), false);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test('lock: a lock whose pid is dead is taken over', async () => {
  const base = tempDir();
  try {
    const dir = join(base, 'lock');
    assert.equal((await acquireLock(dir, { pid: 4001, isAlive: () => true })).ok, true);
    const got = await acquireLock(dir, { pid: 4002, isAlive: () => false, waitMs: 50, pollMs: 10 });
    assert.equal(got.ok, true);
    assert.equal(readFileSync(join(dir, 'pid'), 'utf8').trim(), '4002');
    assert.equal(releaseLock(dir, 4002), true);
    assert.equal(existsSync(dir), false);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test('lock: a live lock makes the caller wait waitMs, then report busy with the holder', async () => {
  const base = tempDir();
  try {
    const dir = join(base, 'lock');
    assert.equal((await acquireLock(dir, { pid: 4001, isAlive: () => true })).ok, true);
    const t0 = Date.now();
    const got = await acquireLock(dir, { pid: 4002, isAlive: () => true, waitMs: 80, pollMs: 10 });
    const waited = Date.now() - t0;
    assert.equal(got.ok, false);
    assert.equal(got.reason, 'busy');
    assert.equal(Number(got.holder), 4001);
    assert.ok(waited >= 70, `waited only ${waited} ms`);
    assert.ok(waited < 3000, `waited ${waited} ms for an 80 ms limit`);
    assert.equal(readFileSync(join(dir, 'pid'), 'utf8').trim(), '4001', 'the holder keeps the lock');
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test('lock: a holder that dies while the caller waits hands the lock over', async () => {
  const base = tempDir();
  try {
    const dir = join(base, 'lock');
    assert.equal((await acquireLock(dir, { pid: 4001, isAlive: () => true })).ok, true);
    let calls = 0;
    const isAlive = () => ++calls <= 2;
    const got = await acquireLock(dir, { pid: 4002, isAlive, waitMs: 5000, pollMs: 10 });
    assert.equal(got.ok, true);
    assert.equal(readFileSync(join(dir, 'pid'), 'utf8').trim(), '4002');
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test('lock: releaseLock by another pid returns false and leaves the lock', async () => {
  const base = tempDir();
  try {
    const dir = join(base, 'lock');
    assert.equal((await acquireLock(dir, { pid: 4001, isAlive: () => true })).ok, true);
    assert.equal(releaseLock(dir, 4999), false);
    assert.equal(existsSync(dir), true);
    assert.equal(readFileSync(join(dir, 'pid'), 'utf8').trim(), '4001');
    assert.equal(releaseLock(dir, 4001), true);
    assert.equal(releaseLock(dir, 4001), false, 'releasing a lock that is gone is false');
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- busy check

const PS = [
  '  101 node tools/headless_check.mjs --only=home',
  '  102 /usr/local/bin/node /Users/x/repo/tools/sw_check.mjs http://localhost:8000',
  '  103 node tools/shots.mjs --out=/tmp/shots',
  '  104 /Applications/Google Chrome.app/Contents/MacOS/Google Chrome --headless=new --remote-debugging-port=9222 --user-data-dir=/tmp/x',
  '  200 /Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '  201 /Applications/Google Chrome.app/Contents/Frameworks/Google Chrome Helper.app/Contents/MacOS/Google Chrome Helper --type=renderer',
  '  202 bash -c while pgrep -f headless_check; do sleep 1; done; echo done',
  '  203 grep headless_check',
  '  204 /bin/zsh -c node tools/headless_check.mjs && node tools/sw_check.mjs',
  '  205 node tools/serve.py',
  '  206 -zsh',
].join('\n') + '\n';

test('findBusy: names headless_check, sw_check, a screenshot driver and a headless Chrome', () => {
  const busy = findBusy(PS, []);
  assert.equal(busy.length, 4, `got: ${JSON.stringify(busy)}`);
  assert.ok(busy.some((l) => /headless_check/.test(l) && /^101\b/.test(l)));
  assert.ok(busy.some((l) => /sw_check/.test(l) && /^102\b/.test(l)));
  assert.ok(busy.some((l) => /shots\.mjs/.test(l) && /^103\b/.test(l)));
  assert.ok(busy.some((l) => /--headless/.test(l) && /^104\b/.test(l)));
  for (const l of busy) assert.equal(l, l.trim(), 'lines come back trimmed');
});

test('findBusy: ignores a normal Chrome, shells that name the words, grep, and the server', () => {
  const busy = findBusy(PS, []).join('\n');
  for (const pid of ['200', '201', '202', '203', '204', '205', '206']) {
    assert.ok(!new RegExp(`^${pid}\\b`, 'm').test(busy), `pid ${pid} should not be flagged`);
  }
});

test('findBusy: ignores pids in ownPids, and an empty ps is not busy', () => {
  assert.equal(findBusy(PS, [101, 102, 103, 104]).length, 0);
  assert.equal(findBusy(PS, ['101', '102', '103']).length, 1, 'string pids work too');
  const own = findBusy(PS, [101]);
  assert.equal(own.length, 3);
  assert.ok(!own.some((l) => /^101\b/.test(l)));
  assert.deepEqual(findBusy('', []), []);
  assert.deepEqual(findBusy('\n\n', []), []);
});

// ---------------------------------------------------------------- summary

test('formatSummary: at most 15 lines with 50 failures and a 30-line first failure, in order', () => {
  const failed = Array.from({ length: 50 }, (_, i) => `section-${i} check number ${i}`);
  const firstFailure = Array.from({ length: 30 }, (_, i) => `stack line ${i}`).join('\n');
  for (const note of ['', 'server was started by another checkout']) {
    const text = formatSummary({
      result: 'fail', command: 'node tools/headless_check.mjs --only=home', counts: '120 checks, 50 failed',
      failed, firstFailure, log: '/tmp/flappy-smoke.log', note,
    });
    const lines = text.replace(/\n+$/, '').split('\n');
    assert.ok(lines.length <= 15, `${lines.length} lines (note: ${JSON.stringify(note)}):\n${text}`);
    const at = (prefix) => lines.findIndex((l) => l.startsWith(prefix));
    const order = ['RESULT', 'COMMAND', 'COUNTS', 'FAILED', 'FIRST FAILURE', 'LOG'].map(at);
    assert.ok(order.every((i) => i >= 0), `a heading is missing: ${JSON.stringify(order)}\n${text}`);
    assert.deepEqual(order, [...order].sort((a, b) => a - b), 'headings out of order');
    assert.equal(lines[0], 'RESULT: fail');
    assert.match(text, /and 45 more/);
    assert.ok(!text.includes('section-5 '), 'only the first five failed labels are listed');
    assert.ok(text.includes('stack line 0') && !text.includes('stack line 5'), 'first failure is cut to five lines');
    assert.ok(text.includes('/tmp/flappy-smoke.log'));
    if (note) assert.ok(at('NOTE') >= 0, 'NOTE line present');
    else assert.equal(at('NOTE'), -1, 'no NOTE line when the note is empty');
  }
});

test('formatSummary: a passing result is short, cuts long lines, and keeps RESULT first', () => {
  const text = formatSummary({
    result: 'pass', command: 'x'.repeat(1000), counts: '12 checks', log: '/tmp/l.log',
  });
  const lines = text.replace(/\n+$/, '').split('\n');
  assert.ok(lines.length <= 15);
  assert.equal(lines[0], 'RESULT: pass');
  assert.ok(lines.every((l) => l.length <= 320), 'long lines are cut');
  assert.ok(lines.some((l) => l.startsWith('LOG: ')));
});

const PASSING_LOG = [
  'sections: a, b',
  'ok   a first thing',
  'ok   a second thing',
  'ok   b only thing',
  '',
  '3 checks; by section: a 2 · b 1',
  'all checks passed',
  '',
].join('\n');

const FAILING_LOG = [
  'ok   a first thing',
  'FAIL a second thing: expected 2, got 3',
  'ok   b only thing',
  '',
  '3 checks; by section: a 2 · b 1',
  '1 check(s) failed',
  '',
].join('\n');

test('parseSmokeLog: a passing log', () => {
  const r = parseSmokeLog(PASSING_LOG);
  assert.equal(r.checks, 3);
  assert.equal(r.failedCount, 0);
  assert.deepEqual(r.failed, []);
  assert.deepEqual(r.bySection, [{ name: 'a', checks: 2 }, { name: 'b', checks: 1 }]);
  assert.equal(r.passed, true);
});

test('parseSmokeLog: a failing log', () => {
  const r = parseSmokeLog(FAILING_LOG);
  assert.equal(r.checks, 3);
  assert.equal(r.failedCount, 1);
  assert.deepEqual(r.failed, ['a second thing: expected 2, got 3']);
  assert.deepEqual(r.bySection, [{ name: 'a', checks: 2 }, { name: 'b', checks: 1 }]);
  assert.equal(r.passed, false);
});

test('parseSmokeLog: a log cut off before the totals counts the ok/FAIL lines and does not pass', () => {
  const r = parseSmokeLog('ok   one\nok   two\nFAIL driver error: boom\n');
  assert.equal(r.checks, 3);
  assert.deepEqual(r.failed, ['driver error: boom']);
  assert.equal(r.passed, false);
});

// ---------------------------------------------------------------- watchdog

test('runWatched: a silent child is killed once the log stops growing', async () => {
  const base = tempDir();
  try {
    const logPath = join(base, 'run.log');
    const pidFile = join(base, 'child.pid');
    const script = `require('fs').writeFileSync(process.argv[1], String(process.pid)); setTimeout(() => {}, 20000)`;
    const t0 = Date.now();
    const r = await runWatched(process.execPath, ['-e', script, pidFile], { logPath, stallMs: 400, pollMs: 50 });
    const took = Date.now() - t0;
    assert.equal(r.stalled, true);
    assert.equal(r.code, null);
    assert.ok(took < 10000, `took ${took} ms for a 400 ms stall limit`);
    assert.ok(existsSync(pidFile), 'the child started before it was killed');
    const pid = Number(readFileSync(pidFile, 'utf8'));
    let gone = false;
    for (let i = 0; i < 40 && !gone; i++) {
      try { process.kill(pid, 0); await new Promise((res) => setTimeout(res, 50)); } catch { gone = true; }
    }
    assert.ok(gone, `child ${pid} is still running`);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test('runWatched: a child that prints and exits 0 gives code 0, not stalled, output in the log', async () => {
  const base = tempDir();
  try {
    const logPath = join(base, 'run.log');
    const r = await runWatched(
      process.execPath,
      ['-e', `console.log('hello out'); console.error('hello err')`],
      { logPath, stallMs: 5000, pollMs: 50 },
    );
    assert.equal(r.code, 0);
    assert.equal(r.stalled, false);
    const log = readFileSync(logPath, 'utf8');
    assert.match(log, /hello out/);
    assert.match(log, /hello err/);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test('runWatched: a failing child keeps its exit code', async () => {
  const base = tempDir();
  try {
    const r = await runWatched(process.execPath, ['-e', 'console.log("x"); process.exit(3)'], {
      logPath: join(base, 'run.log'), stallMs: 5000, pollMs: 50,
    });
    assert.equal(r.code, 3);
    assert.equal(r.stalled, false);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- pass record

const LS_FILES = [
  '100644 1111111111111111111111111111111111111111 0\tREADME.md',
  '100644 2222222222222222222222222222222222222222 0\tsrc/logic.js',
  '100644 3333333333333333333333333333333333333333 0\tsrc/main.js',
  '',
].join('\n');
const URL_ = 'http://localhost:8000';

test('treeKey: a sha256 hex that changes with one blob hash, the date and only, not the url', () => {
  const base = treeKey(LS_FILES, { url: URL_ });
  assert.match(base, /^[0-9a-f]{64}$/);
  assert.equal(treeKey(LS_FILES, { url: URL_ }), base, 'same input, same key');
  assert.equal(treeKey(LS_FILES, { url: URL_, only: null, date: null }), base, 'defaults are null');

  const edited = LS_FILES.replace('2222222222222222222222222222222222222222', '2222222222222222222222222222222222222223');
  assert.notEqual(treeKey(edited, { url: URL_ }), base, 'a changed src/logic.js blob');
  assert.notEqual(treeKey(LS_FILES, { url: URL_, date: '2026-12-25' }), base, 'date');
  assert.notEqual(treeKey(LS_FILES, { url: URL_, date: '2026-12-25' }), treeKey(LS_FILES, { url: URL_, date: '2026-12-26' }));
  assert.notEqual(treeKey(LS_FILES, { url: URL_, only: ['home'] }), base, 'only');
  assert.notEqual(treeKey(LS_FILES, { url: URL_, only: ['home'] }), treeKey(LS_FILES, { url: URL_, only: ['home', 'levels'] }));
  assert.equal(treeKey(LS_FILES, { url: 'http://localhost:8001' }), base, 'no url in the key since plan 75 (any port passes the same tree)');
});

test('isCleanTree: only empty porcelain output is clean; modified and untracked lines are dirty', () => {
  assert.equal(isCleanTree(''), true);
  assert.equal(isCleanTree(' M src/logic.js\n'), false);
  assert.equal(isCleanTree('?? x\n'), false);
  assert.equal(isCleanTree('A  new.js\n?? x\n'), false);
});

test('makePassRecord: only for a full run that passed on a clean tree', () => {
  const ok = { full: true, passed: true, clean: true, key: 'k1', checks: 321, now: 5000 };
  assert.deepEqual(makePassRecord(ok), { key: 'k1', at: 5000, checks: 321 });
  assert.equal(makePassRecord({ ...ok, full: false }), null);
  assert.equal(makePassRecord({ ...ok, passed: false }), null);
  assert.equal(makePassRecord({ ...ok, clean: false }), null);
  const live = makePassRecord({ full: true, passed: true, clean: true, key: 'k', checks: 1 });
  assert.ok(Math.abs(live.at - Date.now()) < 5000, 'now defaults to the current time');
});

test('matchPassRecord: the same key within 24 h on a clean tree, nothing else', () => {
  const rec = { key: 'k1', at: 1_000_000, checks: 321 };
  const q = { key: 'k1', clean: true, force: false, now: 1_000_000 + 2 * HOUR };
  assert.deepEqual(matchPassRecord(rec, q), rec);
  assert.deepEqual(matchPassRecord(rec, { ...q, now: 1_000_000 + 23 * HOUR }), rec);
  assert.equal(matchPassRecord(rec, { ...q, key: 'other' }), null, 'a different key');
  assert.equal(matchPassRecord(rec, { ...q, now: 1_000_000 + 24 * HOUR + 1 }), null, 'after 24 h');
  assert.equal(matchPassRecord(rec, { ...q, force: true }), null, 'under --force');
  assert.equal(matchPassRecord(rec, { ...q, clean: false }), null, 'a dirty tree');
  assert.equal(matchPassRecord(null, q), null, 'no record');
});

// ---------------------------------------------------------------- --changed

function git(cwd, ...args) {
  const env = { ...process.env };
  for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) delete env[k];
  return execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

function makeRepo(base) {
  const repo = join(base, 'repo');
  mkdirSync(join(repo, 'src'), { recursive: true });
  git(repo, 'init', '-b', 'main');
  git(repo, 'config', 'user.name', 'Smoke Test');
  git(repo, 'config', 'user.email', 'smoke@example.invalid');
  git(repo, 'config', 'commit.gpgsign', 'false');
  writeFileSync(join(repo, '.gitignore'), 'ignored.log\n');
  writeFileSync(join(repo, 'a.txt'), 'a\n');
  writeFileSync(join(repo, 'src', 'c.txt'), 'c\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-m', 'first');
  git(repo, 'checkout', '-b', 'feature');
  writeFileSync(join(repo, 'b.txt'), 'b\n');
  git(repo, 'add', 'b.txt');
  git(repo, 'commit', '-m', 'second');
  return repo;
}

test('changedFiles: committed since the merge-base, uncommitted and untracked paths, sorted', () => {
  const base = tempDir();
  try {
    const repo = makeRepo(base);
    writeFileSync(join(repo, 'src', 'c.txt'), 'c changed\n'); // tracked, not committed
    writeFileSync(join(repo, 'd.txt'), 'd\n'); // untracked
    writeFileSync(join(repo, 'ignored.log'), 'noise\n'); // untracked but ignored
    const files = changedFiles(repo, 'main');
    assert.deepEqual(files, ['b.txt', 'd.txt', 'src/c.txt']);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test('changedFiles: staged changes and deleted files count, and a clean branch is empty', () => {
  const base = tempDir();
  try {
    const repo = makeRepo(base);
    assert.deepEqual(changedFiles(repo, 'main'), ['b.txt']);
    git(repo, 'rm', '-q', 'a.txt'); // staged deletion
    writeFileSync(join(repo, 'src', 'c.txt'), 'staged\n');
    git(repo, 'add', 'src/c.txt');
    assert.deepEqual(changedFiles(repo, 'main'), ['a.txt', 'b.txt', 'src/c.txt']);
    git(repo, 'checkout', 'main');
    git(repo, 'reset', '-q', '--hard');
    assert.deepEqual(changedFiles(repo, 'main'), []);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test('planRun: none, subset, deferred, full and --only', () => {
  const none = planRun({ only: null, changed: 'main', selection: { mode: 'none', sections: [], why: '' } });
  assert.equal(none.mode, 'none');

  const subset = planRun({ only: null, changed: 'main', selection: { mode: 'subset', sections: ['home', 'overlays'], why: 'x' } });
  assert.equal(subset.mode, 'only');
  assert.deepEqual(subset.only, ['home', 'overlays']);

  // A --changed run whose files select the full set runs nothing: the tip's full run covers it (plan 65, A9).
  const deferred = planRun({ only: null, changed: 'main', selection: { mode: 'full', sections: [], why: 'src/logic.js' } });
  assert.equal(deferred.mode, 'deferred');
  assert.ok(deferred.only === null || deferred.only === undefined);

  const only = planRun({ only: ['levels'], changed: null, selection: null });
  assert.equal(only.mode, 'only');
  assert.deepEqual(only.only, ['levels']);

  const neither = planRun({ only: null, changed: null, selection: null });
  assert.equal(neither.mode, 'full');
  assert.ok(neither.only === null || neither.only === undefined);
});

test('planRun: an empty --changed selection never passes (mode none)', () => {
  const selection = selectSections([]);
  assert.equal(selection.mode, 'none');
  assert.equal(planRun({ only: null, changed: 'main', selection }).mode, 'none');
  const docsOnly = selectSections(['README.md', 'tests/x.test.js']);
  assert.equal(planRun({ only: null, changed: 'main', selection: docsOnly }).mode, 'none');
});

// ---------------------------------------------------------------- parseRunArgs

test('parseRunArgs: defaults', () => {
  assert.deepEqual(parseRunArgs([]), {
    url: 'http://localhost:8000', only: null, changed: null, date: null, force: false, waitMs: 600000, stallMs: 180000, shards: 'auto', snapshot: null,
  });
});

test('parseRunArgs: each option', () => {
  assert.equal(parseRunArgs(['--url=http://localhost:8123///']).url, 'http://localhost:8123');
  assert.deepEqual(parseRunArgs(['--only=home,levels']).only, ['home', 'levels']);
  assert.equal(parseRunArgs(['--date=2026-12-25']).date, '2026-12-25');
  assert.equal(parseRunArgs(['--force']).force, true);
  assert.equal(parseRunArgs(['--wait=5']).waitMs, 5000);
  assert.equal(parseRunArgs(['--stall=7']).stallMs, 7000);
});

test('parseRunArgs: --changed alone is main, --changed=abc is abc', () => {
  assert.equal(parseRunArgs(['--changed']).changed, 'main');
  assert.equal(parseRunArgs(['--changed=abc']).changed, 'abc');
  assert.equal(parseRunArgs(['--changed', '--force']).changed, 'main');
});

test('parseRunArgs: --only with --changed, or an unknown option, throws', () => {
  assert.throws(() => parseRunArgs(['--only=home', '--changed']));
  assert.throws(() => parseRunArgs(['--changed=abc', '--only=home']));
  assert.throws(() => parseRunArgs(['--bogus']));
  assert.throws(() => parseRunArgs(['--only=home', '--nope=1']));
});

// ---------------------------------------------------------------- smoke_map

test('smoke_map: every section is placed in MAP or ALWAYS, and every placed name is a real section', () => {
  const real = new Set(SECTIONS.map((s) => s.name));
  const placed = new Set(ALWAYS);
  for (const v of Object.values(MAP)) if (Array.isArray(v)) for (const n of v) placed.add(n);
  for (const name of real) assert.ok(placed.has(name), `section ${name} is in neither a MAP array nor ALWAYS`);
  for (const name of placed) assert.ok(real.has(name), `${name} is in MAP or ALWAYS but is not a SECTIONS name`);
  for (const [path, v] of Object.entries(MAP)) {
    assert.ok(v === 'full' || Array.isArray(v), `${path} must map to 'full' or an array`);
  }
});

test('smoke_map: every file under src/scenes and src/ui has a MAP key; Play is full', () => {
  const files = git(REPO_ROOT, 'ls-files', 'src/scenes', 'src/ui').split('\n').filter(Boolean);
  assert.ok(files.length > 20, `expected the scene and ui files, got ${files.length}`);
  for (const f of files) assert.ok(f in MAP, `${f} has no MAP entry`);
  assert.equal(MAP['src/scenes/Play.js'], 'full');
});

test('selectSections: ignored paths give none, with no sections', () => {
  for (const p of [['tests/x.test.js'], ['README.md'], ['src/whatever.md'], ['tests/x.test.js', 'README.md', 'src/whatever.md'], []]) {
    const r = selectSections(p);
    assert.equal(r.mode, 'none', JSON.stringify(p));
    assert.deepEqual(r.sections, []);
    assert.equal(typeof r.why, 'string');
  }
});

test('selectSections: logic, main, Play, index.html, serve.py and unmapped scenes give full', () => {
  for (const p of ['src/logic.js', 'src/main.js', 'src/scenes/Play.js', 'index.html', 'tools/serve.py', 'src/scenes/Nope.js', 'src/ui/Nope.js']) {
    const r = selectSections([p]);
    assert.equal(r.mode, 'full', p);
    assert.deepEqual(r.sections, [], p);
    assert.equal(typeof r.why, 'string');
  }
});

test('selectSections: one full-forcing path in a mixed list gives full, and why names it', () => {
  const r = selectSections(['tests/x.test.js', 'README.md', 'src/logic.js']);
  assert.equal(r.mode, 'full');
  assert.match(r.why, /src\/logic\.js/);
  const arrayPath = Object.keys(MAP).find((k) => Array.isArray(MAP[k]));
  if (arrayPath) assert.equal(selectSections([arrayPath, 'src/scenes/Play.js']).mode, 'full');
  assert.equal(selectSections(['src/scenes/Nope.js', 'README.md']).mode, 'full');
});

test('selectSections: every MAP array entry gives a subset with its sections and ALWAYS, in run order', () => {
  const order = SECTIONS.map((s) => s.name);
  const arrays = Object.entries(MAP).filter(([, v]) => Array.isArray(v));
  assert.ok(arrays.length > 0, 'expected at least one MAP entry with a subset');
  for (const [path, names] of arrays) {
    const r = selectSections([path]);
    assert.equal(r.mode, 'subset', path);
    for (const n of [...names, ...ALWAYS]) assert.ok(r.sections.includes(n), `${path}: missing ${n}`);
    const idx = r.sections.map((n) => order.indexOf(n));
    assert.ok(idx.every((i) => i >= 0), `${path}: unknown section in ${r.sections}`);
    assert.deepEqual(idx, [...idx].sort((a, b) => a - b), `${path}: not in SECTIONS order`);
    assert.equal(new Set(r.sections).size, r.sections.length, `${path}: duplicates`);
  }
});

test('selectSections: the map and always options are honored; a mapped full stays full', () => {
  const map = { 'src/ui/x.js': ['levels'], 'src/ui/y.js': 'full' };
  const r = selectSections(['src/ui/x.js'], { map, always: ['home'] });
  assert.equal(r.mode, 'subset');
  assert.ok(r.sections.includes('levels') && r.sections.includes('home'));
  assert.ok(r.sections.indexOf('home') < r.sections.indexOf('levels'), 'run order');
  assert.equal(selectSections(['src/ui/y.js'], { map, always: ['home'] }).mode, 'full');
  assert.equal(selectSections(['src/ui/z.js'], { map, always: ['home'] }).mode, 'full', 'unmapped ui path');
});

test('servedPaths: logic.js plus every changed path a browser could fetch, capped (stage 2 review)', () => {
  assert.deepEqual(servedPaths([]), ['src/logic.js']);
  assert.deepEqual(
    servedPaths(['src/ui/snowfall.js', 'tests/a.test.js', 'README.md', '.cursor/x.json', 'src/logic.js', 'index.html']),
    ['src/logic.js', 'src/ui/snowfall.js', 'index.html'],
  );
  const many = Array.from({ length: 100 }, (_, i) => `src/ui/f${i}.js`);
  assert.equal(servedPaths(many, 10).length, 10);
});

// ---------------------------------------------------------------- plan 69: failure artifacts (69.1, tests first)

test('parseRunArgs: --artifacts=<dir> is passed on; empty is an error; absent adds no key (plan 69)', () => {
  assert.equal(parseRunArgs(['--artifacts=/tmp/x']).artifacts, '/tmp/x');
  assert.equal(parseRunArgs(['--only=level1', '--artifacts=/a b']).artifacts, '/a b');
  assert.throws(() => parseRunArgs(['--artifacts=']), /--artifacts/);
  assert.equal('artifacts' in parseRunArgs([]), false);
});

test('buildSmokeArgs: url, only, date and artifacts reach headless_check.mjs in that order (plan 69)', () => {
  assert.deepEqual(smokeRun.buildSmokeArgs({ url: 'http://localhost:8069' }), ['tools/headless_check.mjs', '--url=http://localhost:8069']);
  assert.deepEqual(
    smokeRun.buildSmokeArgs({ url: 'http://u', only: ['level1', 'howto-seen'], date: '2026-12-25', artifacts: '/tmp/a' }),
    ['tools/headless_check.mjs', '--url=http://u', '--only=level1,howto-seen', '--date=2026-12-25', '--artifacts=/tmp/a'],
  );
});

test('runWatched: the env it is given reaches the child (FLAPPY_SMOKE_RUN_ID, plan 69)', async () => {
  const base = tempDir();
  try {
    const logPath = join(base, 'run.log');
    const env = { ...process.env, FLAPPY_SMOKE_RUN_ID: 'run-69' };
    const r = await runWatched(process.execPath, ['-e', 'console.log("id=" + process.env.FLAPPY_SMOKE_RUN_ID)'], { logPath, env, stallMs: 10000 });
    assert.equal(r.code, 0);
    assert.match(readFileSync(logPath, 'utf8'), /id=run-69/);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test('parseSmokeLog: reads the driver line "artifacts: <dir>", null when there is none (plan 69)', () => {
  const failing = FAILING_LOG.replace('1 check(s) failed', 'artifacts: /var/t/flappy-smoke-artifacts-r1\n1 check(s) failed');
  assert.equal(parseSmokeLog(failing).artifacts, '/var/t/flappy-smoke-artifacts-r1');
  assert.equal(parseSmokeLog(PASSING_LOG).artifacts, null);
  assert.equal(parseSmokeLog(FAILING_LOG).artifacts, null);
});

test('formatSummary: an ARTIFACTS line within 15 lines, even with 50 failures and a long first failure (plan 69)', () => {
  const failed = Array.from({ length: 50 }, (_, i) => `section-${i} check ${i}`);
  const firstFailure = Array.from({ length: 30 }, (_, i) => `stack line ${i}`).join('\n');
  for (const note of ['', 'a note']) {
    const text = formatSummary({
      result: 'fail', command: 'node tools/headless_check.mjs', counts: '120 checks, 50 failed',
      failed, firstFailure, log: '/tmp/flappy-smoke.log', note, artifacts: '/var/t/flappy-smoke-artifacts-r1',
    });
    const lines = text.replace(/\n+$/, '').split('\n');
    assert.ok(lines.length <= 15, `${lines.length} lines:\n${text}`);
    assert.ok(lines.includes('ARTIFACTS: /var/t/flappy-smoke-artifacts-r1'), text);
    assert.ok(lines.some((l) => l.startsWith('LOG: ')), 'LOG kept');
    assert.ok(lines.some((l) => l.startsWith('FIRST FAILURE: ')), 'a first failure line kept');
  }
  const pass = formatSummary({ result: 'pass', counts: '3 checks', log: '/tmp/l.log' });
  assert.ok(!pass.includes('ARTIFACTS'), 'no ARTIFACTS line without a folder');
});

test('localServeArgs: serve.py on the URL\'s own port and this checkout for any local http URL, null otherwise (plan 75, 75.4)', async () => {
  const { localServeArgs } = await import('../tools/smoke_run.mjs');
  assert.deepEqual(localServeArgs('http://localhost:8000', '/r'), ['tools/serve.py', '--port', '8000', '--root', '/r']);
  assert.deepEqual(localServeArgs('http://localhost:8085', '/w/plan75'), ['tools/serve.py', '--port', '8085', '--root', '/w/plan75']);
  assert.deepEqual(localServeArgs('http://127.0.0.1:8086/', '/r'), ['tools/serve.py', '--port', '8086', '--root', '/r']);
  assert.equal(localServeArgs('https://localhost:8085', '/r'), null); // serve.py speaks http only
  assert.equal(localServeArgs('http://example.com:8085', '/r'), null);
  assert.equal(localServeArgs('http://localhost', '/r'), null); // no port: 80 is not ours to take
});
