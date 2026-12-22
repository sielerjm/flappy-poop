// Plan 75, step 75.10 (tests first): the smoke's Chrome slot pool (D3 a), the shard count (D2 a), the busy
// scan beside slotted runs, the merged summary, and the pass record keyed without the URL. Every temp file
// lives under os.tmpdir() and is removed; the real slot folder and pass folder are never touched.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  takeSlots, releaseSlots, freeSlots, slotHolders, autoShardCount, findBusy, treeKey, mergeShardLogs, parseRunArgs,
} from '../tools/smoke_run.mjs';

const tempDir = () => mkdtempSync(join(tmpdir(), 'flappy-slots-test-'));

test('slots: a run takes what it asks for, up to the pool, and frees them by pid', async () => {
  const dir = tempDir();
  try {
    const a = await takeSlots(dir, { min: 2, max: 6, pid: 5001, isAlive: () => true, size: 8, waitMs: 0 });
    assert.equal(a.ok, true);
    assert.equal(a.slots.length, 6);
    assert.equal(freeSlots(dir, { size: 8, isAlive: () => true }), 2);
    const b = await takeSlots(dir, { min: 2, max: 6, pid: 5002, isAlive: () => true, size: 8, waitMs: 0 });
    assert.equal(b.ok, true);
    assert.equal(b.slots.length, 2, 'the second run gets the two left');
    const c = await takeSlots(dir, { min: 1, max: 1, pid: 5003, isAlive: () => true, size: 8, waitMs: 30, pollMs: 10 });
    assert.equal(c.ok, false, 'none left: busy after the wait');
    assert.equal(releaseSlots(dir, { pid: 5001, size: 8 }), 6);
    assert.equal(freeSlots(dir, { size: 8, isAlive: () => true }), 6);
    assert.equal(releaseSlots(dir, { pid: 5001, size: 8 }), 0, 'nothing of 5001 is left');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('slots: all or nothing below the minimum, so two waiting runs never hold half each', async () => {
  const dir = tempDir();
  try {
    await takeSlots(dir, { min: 7, max: 7, pid: 5001, isAlive: () => true, size: 8, waitMs: 0 });
    const got = await takeSlots(dir, { min: 2, max: 4, pid: 5002, isAlive: () => true, size: 8, waitMs: 30, pollMs: 10 });
    assert.equal(got.ok, false);
    assert.equal(freeSlots(dir, { size: 8, isAlive: () => true }), 1, 'the one it could have had is given back');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('slots: a slot whose pid is gone is taken over; a named owner holds until its expiry', async () => {
  const dir = tempDir();
  try {
    await takeSlots(dir, { min: 8, max: 8, pid: 5001, isAlive: () => true, size: 8, waitMs: 0 });
    const over = await takeSlots(dir, { min: 3, max: 3, pid: 5002, isAlive: (p) => Number(p) !== 5001, size: 8, waitMs: 0 });
    assert.equal(over.ok, true, 'the dead pid\'s slots are free');
    releaseSlots(dir, { pid: 5002, size: 8 });
    for (const s of readdirSync(dir)) rmSync(join(dir, s), { recursive: true, force: true });

    let now = 1_000_000;
    const named = await takeSlots(dir, { min: 1, max: 1, owner: 'previewer', ttlMs: 30 * 60000, size: 8, waitMs: 0, now: () => now });
    assert.equal(named.ok, true);
    assert.deepEqual(slotHolders(dir, { size: 8, now: () => now }).map((h) => h.owner), ['previewer']);
    assert.equal(freeSlots(dir, { size: 8, isAlive: () => false, now: () => now }), 7, 'a named slot is not judged by pid');
    now += 31 * 60000;
    assert.equal(freeSlots(dir, { size: 8, isAlive: () => false, now: () => now }), 8, 'expired after 30 minutes');
    assert.equal(releaseSlots(dir, { owner: 'previewer', size: 8 }), 1, 'release by owner name');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('shards (D2 a, capped at 4 in 75.13): auto is min(4, free), at least 2 for a full run, 1 when --only names at most 3 sections', () => {
  assert.deepEqual(autoShardCount({ shards: 'auto', free: 8, full: true, onlyCount: null }), { min: 2, max: 4 });
  assert.deepEqual(autoShardCount({ shards: 'auto', free: 8, full: false, onlyCount: 3 }), { min: 1, max: 1 });
  assert.deepEqual(autoShardCount({ shards: 'auto', free: 8, full: false, onlyCount: 9 }), { min: 1, max: 4 });
  assert.deepEqual(autoShardCount({ shards: 4, free: 8, full: true, onlyCount: null }), { min: 4, max: 4 });
  assert.deepEqual(autoShardCount({ shards: 1, free: 8, full: true, onlyCount: null }), { min: 1, max: 1 });
});

test('--shards: auto by default, a count 1 to 4, else an error', () => {
  assert.equal(parseRunArgs([]).shards, 'auto');
  assert.equal(parseRunArgs(['--shards=4']).shards, 4);
  assert.equal(parseRunArgs(['--shards=auto']).shards, 'auto');
  assert.throws(() => parseRunArgs(['--shards=0']), /--shards/);
  assert.throws(() => parseRunArgs(['--shards=5']), /--shards/); // above the 4 slots (Stage 3 review)
  assert.throws(() => parseRunArgs(['--shards=two']), /--shards/);
});

test('findBusy beside slots (Stage 3 review): only a Chrome on a live held slot is exempt; an unslotted smoke Chrome is busy', () => {
  const ps = [
    '  301 /usr/local/bin/node tools/headless_check.mjs --url=http://localhost:8085 --only=home',
    '  302 /Applications/Google Chrome.app/Contents/MacOS/Google Chrome --headless=new --mute-audio --remote-debugging-port=0 --user-data-dir=/var/folders/x/T/flappy-smoke-s2-AbC123 --no-first-run',
    '  303 /Applications/Google Chrome.app/Contents/MacOS/Google Chrome --headless=new --remote-debugging-port=9556 --user-data-dir=/var/folders/x/T/flappy-tutorial-LEJ51V',
    '  304 node tools/sw_check.mjs http://localhost:8000',
    '  305 /Applications/Google Chrome.app/Contents/MacOS/Google Chrome --headless=new --user-data-dir=/var/folders/x/T/flappy-smoke-u-ZZ --no-first-run',
    '  306 /Applications/Google Chrome.app/Contents/MacOS/Google Chrome --headless=new --user-data-dir=/var/folders/x/T/flappy-smoke-s3-QQ --no-first-run',
  ].join('\n');
  assert.deepEqual(findBusy(ps, [], { heldSlots: [2] }).map((l) => l.split(' ')[0]), ['303', '304', '305', '306'], 'slot 3 is not held: its Chrome is an orphan');
  assert.deepEqual(findBusy(ps, [], { heldSlots: [2, 3] }).map((l) => l.split(' ')[0]), ['303', '304', '305']);
  assert.equal(findBusy(ps, []).length, 6, 'without slots held, every one is busy as before');
});

test('auto never runs 3 shards (Stage 3 review)', async () => {
  const { autoTrim } = await import('../tools/smoke_run.mjs');
  assert.deepEqual([1, 2, 3, 4].map(autoTrim), [1, 2, 2, 4]);
});

test('treeKey: the pass record no longer depends on the URL or port', () => {
  const ls = '100644 1111111111111111111111111111111111111111 0\tsrc/logic.js\n';
  assert.equal(treeKey(ls, { url: 'http://localhost:8000' }), treeKey(ls, { url: 'http://localhost:8085' }));
  assert.notEqual(treeKey(ls, { only: ['home'] }), treeKey(ls, {}));
});

test('mergeShardLogs: totals, sections in SECTIONS order, failures named by shard', () => {
  const logs = [
    { shard: 1, text: '== section home\nok   a\nok   b\nsection times (s): home 3\n\n2 checks; by section: home 2\nall checks passed\n' },
    { shard: 2, text: '== section run\nok   c\n== section farts\nFAIL d is wrong\nsection times (s): run 1 · farts 2\n\n2 checks; by section: run 1 · farts 1\n1 check(s) failed\n' },
  ];
  const m = mergeShardLogs(logs, ['home', 'run', 'farts']);
  assert.equal(m.checks, 4);
  assert.equal(m.failedCount, 1);
  assert.deepEqual(m.failed, ['[shard 2, farts] d is wrong']);
  assert.deepEqual(m.bySection.map((s) => `${s.name} ${s.checks}`), ['home 2', 'run 1', 'farts 1']);
  assert.equal(m.passed, false);
  assert.match(m.text, /^4 checks; by section: home 2 · run 1 · farts 1$/m, 'one merged totals line, as a serial log has');
  assert.ok(existsSync(tmpdir()));
  void writeFileSync;
});

// ---------------------------------------------------------------- 75.11 --snapshot (tests first)
import * as smokeRunNs from '../tools/smoke_run.mjs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

test('--snapshot: takes a revision, and not together with --changed', () => {
  assert.equal(parseRunArgs(['--snapshot=HEAD']).snapshot, 'HEAD');
  assert.equal(parseRunArgs([]).snapshot, null);
  assert.throws(() => parseRunArgs(['--snapshot=']), /--snapshot/);
  assert.throws(() => parseRunArgs(['--snapshot=HEAD', '--changed']), /--snapshot/);
});

test('extractSnapshot: the commit\'s tracked files in a fresh folder under the temp dir, named by its full hash', () => {
  const snap = smokeRunNs.extractSnapshot(ROOT, 'HEAD', tmpdir());
  try {
    assert.match(snap.sha, /^[0-9a-f]{40}$/);
    assert.ok(snap.dir.startsWith(tmpdir()), snap.dir);
    assert.ok(existsSync(join(snap.dir, 'tools', 'headless_check.mjs')));
    assert.ok(existsSync(join(snap.dir, 'src', 'logic.js')));
    assert.ok(!existsSync(join(snap.dir, '.git')), 'no git folder: nothing writes into the Dropbox git dir');
  } finally {
    rmSync(snap.dir, { recursive: true, force: true });
  }
  assert.throws(() => smokeRunNs.extractSnapshot(ROOT, 'no-such-rev-75', tmpdir()), /snapshot/);
});

test('snapshotKey: by commit, only and date; freePort gives a port', async () => {
  const a = smokeRunNs.snapshotKey('a'.repeat(40), {});
  assert.match(a, /^[0-9a-f]{64}$/);
  assert.notEqual(a, smokeRunNs.snapshotKey('b'.repeat(40), {}));
  assert.notEqual(a, smokeRunNs.snapshotKey('a'.repeat(40), { only: ['home'] }));
  const port = await smokeRunNs.freePort();
  assert.ok(Number.isInteger(port) && port > 1024 && port < 65536, String(port));
});

test('slots (Stage 3 review): a taker that finds a fresh holder after moving a stale one aside puts it back', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const { tmpdir } = await import('node:os');
  const dir = mkdtempSync(join(tmpdir(), 'slots-race-'));
  mkdirSync(join(dir, 'slot-0'));
  writeFileSync(join(dir, 'slot-0', 'holder.json'), JSON.stringify({ pid: 111 }));
  // pid 111 reads dead on the first look (stale), alive on the re-check after the rename: a racer re-took it.
  let calls = 0;
  const isAlive = (pid) => (Number(pid) === 111 ? (calls++ > 0) : true);
  const got = await takeSlots(dir, { min: 1, max: 1, size: 1, pid: 222, isAlive, waitMs: 0 });
  assert.equal(got.ok, false);
  assert.equal(JSON.parse(readFileSync(join(dir, 'slot-0', 'holder.json'), 'utf8')).pid, 111, 'the holder is back in place');
});

test('busy scan (End review): this run\'s own slots do not exempt leftovers of a killed run', async () => {
  const { otherHeldSlots } = await import('../tools/smoke_run.mjs');
  const holders = [{ slot: 0, pid: 500 }, { slot: 1, pid: 500 }, { slot: 2, pid: 777 }, { slot: 3, owner: 'previewer-78', pid: 500 }];
  assert.deepEqual(otherHeldSlots(holders, 500), [2, 3]);
  const ps = '  401 /Applications/Google Chrome.app/Contents/MacOS/Google Chrome --headless=new --user-data-dir=/var/folders/x/T/flappy-smoke-s0-AA --no-first-run';
  assert.equal(findBusy(ps, [], { heldSlots: otherHeldSlots(holders, 500) }).length, 1, 'a Chrome on our own new slot 0 is a leftover');
});
