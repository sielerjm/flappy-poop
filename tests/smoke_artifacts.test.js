// Plan 69, step 69.1 (tests first): tools/smoke_artifacts.mjs, the pure helpers behind a failed smoke
// section's evidence (two screenshots and a report). Node built-ins only; every folder these tests make
// lives in its own mkdtemp folder under os.tmpdir() and is removed, so pruneRuns never sees the real tmp.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ARTIFACT_PREFIX, TIMEOUT, CONSOLE_CAP, REPORT_MAX_LINES,
  artifactDir, artifactName, consoleBuffer, sectionSlice, consoleLine, browserLine,
  formatReport, pruneRuns, withTimeout,
} from '../tools/smoke_artifacts.mjs';

function tempDir() {
  return mkdtempSync(join(tmpdir(), 'flappy-artifacts-test-'));
}

// ---------------------------------------------------------------- artifactDir

test('artifactDir: the flag wins, then FLAPPY_SMOKE_ARTIFACTS, then a managed folder in tmp (D1 a)', () => {
  assert.deepEqual(artifactDir({ flag: '/x/flag', env: '/x/env', tmp: '/t', runId: 'r1' }), { dir: '/x/flag', managed: false });
  assert.deepEqual(artifactDir({ flag: null, env: '/x/env', tmp: '/t', runId: 'r1' }), { dir: '/x/env', managed: false });
  assert.deepEqual(artifactDir({ flag: null, env: '', tmp: '/t', runId: 'r1' }), { dir: join('/t', `${ARTIFACT_PREFIX}r1`), managed: true });
  assert.deepEqual(artifactDir({ tmp: '/t', runId: '20261220-1100-42' }), { dir: join('/t', 'flappy-smoke-artifacts-20261220-1100-42'), managed: true });
  assert.equal(ARTIFACT_PREFIX, 'flappy-smoke-artifacts-');
});

test('artifactDir: a run id that could leave tmp is made safe', () => {
  const { dir, managed } = artifactDir({ tmp: '/t', runId: '../../etc' });
  assert.equal(managed, true);
  assert.ok(dir.startsWith(join('/t', ARTIFACT_PREFIX)), dir);
  assert.ok(!dir.slice('/t/'.length).includes('/'), `one folder directly in tmp: ${dir}`);
});

// ---------------------------------------------------------------- artifactName

test('artifactName: <section>-first.png, <section>-end.png, <section>-report.txt', () => {
  assert.equal(artifactName('level1', 'first'), 'level1-first.png');
  assert.equal(artifactName('howto-seen', 'end'), 'howto-seen-end.png');
  assert.equal(artifactName('level1', 'report'), 'level1-report.txt');
  assert.equal(artifactName('driver', 'report'), 'driver-report.txt');
  assert.throws(() => artifactName('level1', 'middle'));
});

test('artifactName: a name with a slash or a space cannot leave the folder', () => {
  const n = artifactName('../a b/c', 'first');
  assert.ok(!n.includes('/') && !n.includes(' '), n);
  assert.ok(n.endsWith('-first.png'));
});

// ---------------------------------------------------------------- console buffer

test('consoleBuffer: keeps lines in order, stops at the cap and counts what it dropped', () => {
  const buf = consoleBuffer(3);
  for (const l of ['a', 'b', 'c', 'd', 'e']) buf.push(l);
  assert.deepEqual(buf.lines, ['a', 'b', 'c']);
  assert.equal(buf.dropped, 2);
  assert.equal(consoleBuffer().cap, CONSOLE_CAP);
  assert.equal(CONSOLE_CAP, 2000);
});

test('sectionSlice: the lines from a mark on; a mark past the end is empty', () => {
  const buf = consoleBuffer(10);
  buf.push('[home] log: one');
  const mark = buf.lines.length;
  buf.push('[level1] log: planted console');
  buf.push('[level1] warning: two');
  assert.deepEqual(sectionSlice(buf, mark), ['[level1] log: planted console', '[level1] warning: two']);
  assert.deepEqual(sectionSlice(buf, 0).length, 3);
  assert.deepEqual(sectionSlice(buf, 99), []);
});

// ---------------------------------------------------------------- console and browser lines (D3 a)

test('consoleLine: a Runtime.consoleAPICalled event as "[section] type: args"', () => {
  const line = consoleLine('level1', { type: 'log', args: [{ type: 'string', value: 'planted console' }, { type: 'number', value: 3 }, { type: 'object', description: 'Object' }] });
  assert.equal(line, '[level1] log: planted console 3 Object');
  assert.equal(consoleLine('boot', { type: 'error', args: [] }), '[boot] error: ');
});

test('browserLine: a Log.entryAdded entry with its level, source and url; the blocked live-host lines are dropped', () => {
  const line = browserLine('home', { level: 'error', source: 'network', text: 'Failed to load resource: 404', url: 'http://localhost:8069/assets/x.png' });
  assert.equal(line, '[home] browser error (network): Failed to load resource: 404 http://localhost:8069/assets/x.png');
  assert.equal(browserLine('home', { level: 'warning', source: 'other', text: 'deprecated' }), '[home] browser warning (other): deprecated');
  assert.equal(browserLine('home', { level: 'error', source: 'network', text: 'net::ERR_BLOCKED_BY_CLIENT', url: 'https://abc.supabase.co/rest/v1/x' }), null);
  assert.equal(browserLine('home', { level: 'error', source: 'network', text: 'Refused https://abc.supabase.co/x' }), null);
});

// ---------------------------------------------------------------- report

test('formatReport: the failing labels first, then the throw, the state, exceptions and console', () => {
  const text = formatReport({
    section: 'level1',
    failed: ['planted failure'],
    threw: null,
    exceptions: ['TypeError: x is undefined'],
    consoleLines: ['[level1] log: planted console'],
    state: { scenes: ['Play', 'HUD'], play: 'ready' },
  });
  const lines = text.split('\n');
  assert.equal(lines[0], 'section: level1');
  const labelAt = lines.findIndex((l) => l.includes('planted failure'));
  const consoleAt = lines.findIndex((l) => l.includes('planted console'));
  assert.ok(labelAt > 0 && labelAt < consoleAt, text);
  assert.match(text, /Play, HUD/);
  assert.match(text, /play state: ready/);
  assert.match(text, /TypeError: x is undefined/);
  assert.ok(!/threw/.test(text), 'no threw line when nothing threw');
});

test('formatReport: a throw is named; empty lists say none; a missing state says unknown', () => {
  const text = formatReport({ section: 'howto-seen', failed: [], threw: 'Error: planted throw', exceptions: [], consoleLines: [], state: null });
  assert.match(text, /threw: Error: planted throw/);
  assert.match(text, /console \(0 lines\)/);
  assert.match(text, /scenes: unknown/);
});

test('formatReport: capped at 400 lines, labels kept, with a line saying how many were cut', () => {
  const consoleLines = Array.from({ length: 1000 }, (_, i) => `[level1] log: line ${i}`);
  const failed = ['first label', 'second label'];
  const text = formatReport({ section: 'level1', failed, threw: null, exceptions: [], consoleLines, state: null, notes: ['note: one'] });
  const lines = text.replace(/\n$/, '').split('\n');
  assert.equal(REPORT_MAX_LINES, 400);
  assert.ok(lines.length <= 400, `${lines.length} lines`);
  assert.ok(text.includes('first label') && text.includes('second label'));
  assert.match(lines[lines.length - 1], /more lines? cut/);
});

// ---------------------------------------------------------------- pruneRuns

test('pruneRuns: keeps the newest managed folders and never touches the decoys', () => {
  const tmp = tempDir();
  try {
    const now = Date.now() / 1000;
    for (let i = 0; i < 8; i += 1) {
      const d = join(tmp, `${ARTIFACT_PREFIX}run${i}`);
      mkdirSync(d);
      writeFileSync(join(d, 'level1-report.txt'), 'x');
      utimesSync(d, now - 1000 + i, now - 1000 + i); // run7 newest
    }
    // Decoys: the live Chrome profile, the wrapper's log and summary, an unmanaged folder, a file with the prefix.
    mkdirSync(join(tmp, 'flappy-smoke-AbC123'));
    writeFileSync(join(tmp, 'flappy-smoke-42.log'), 'log');
    writeFileSync(join(tmp, 'flappy-smoke-42.summary.txt'), 'sum');
    mkdirSync(join(tmp, 'my-artifacts'));
    writeFileSync(join(tmp, `${ARTIFACT_PREFIX}not-a-folder`), 'file');
    utimesSync(join(tmp, `${ARTIFACT_PREFIX}not-a-folder`), now - 5000, now - 5000);

    const removed = pruneRuns(tmp, 5);
    assert.deepEqual(removed.sort(), [`${ARTIFACT_PREFIX}run0`, `${ARTIFACT_PREFIX}run1`, `${ARTIFACT_PREFIX}run2`]);
    const left = readdirSync(tmp).sort();
    for (const keep of ['flappy-smoke-AbC123', 'flappy-smoke-42.log', 'flappy-smoke-42.summary.txt', 'my-artifacts', `${ARTIFACT_PREFIX}not-a-folder`]) {
      assert.ok(left.includes(keep), `${keep} must survive: ${left.join(', ')}`);
    }
    for (let i = 3; i < 8; i += 1) assert.ok(existsSync(join(tmp, `${ARTIFACT_PREFIX}run${i}`)), `run${i} kept`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('pruneRuns: five or fewer is a no-op; a missing tmp folder returns nothing and does not throw', () => {
  const tmp = tempDir();
  try {
    for (let i = 0; i < 5; i += 1) mkdirSync(join(tmp, `${ARTIFACT_PREFIX}r${i}`));
    assert.deepEqual(pruneRuns(tmp, 5), []);
    assert.equal(readdirSync(tmp).length, 5);
    assert.deepEqual(pruneRuns(join(tmp, 'nope'), 5), []);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- withTimeout

test('withTimeout: the value when it comes in time, the TIMEOUT marker when it does not', async () => {
  assert.equal(await withTimeout(Promise.resolve(7), 50), 7);
  const t0 = Date.now();
  assert.equal(await withTimeout(new Promise(() => {}), 40), TIMEOUT);
  assert.ok(Date.now() - t0 < 1000, 'returns soon after the timeout');
  await assert.rejects(withTimeout(Promise.reject(new Error('boom')), 50), /boom/);
});
