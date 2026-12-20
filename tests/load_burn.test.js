import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseBurnArgs } from '../tools/load_burn.mjs';

const SCRIPT = fileURLToPath(new URL('../tools/load_burn.mjs', import.meta.url));

test('load_burn parses a worker count and an optional --max in s, m or h', () => {
  assert.deepEqual(parseBurnArgs(['8']), { workers: 8, maxMs: 30 * 60 * 1000 });
  assert.deepEqual(parseBurnArgs(['2', '--max=90s']), { workers: 2, maxMs: 90 * 1000 });
  assert.deepEqual(parseBurnArgs(['--max=1h', '3']), { workers: 3, maxMs: 3600 * 1000 });
  assert.throws(() => parseBurnArgs([]), /worker count/);
  assert.throws(() => parseBurnArgs(['0']), /worker count/);
  assert.throws(() => parseBurnArgs(['2', '--max=soon']), /--max/);
});

test('load_burn keeps its workers busy and stops them on SIGINT or at --max', async () => {
  const run = (args, signalAfterMs) => new Promise((resolve) => {
    const child = spawn(process.execPath, [SCRIPT, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    const started = Date.now();
    if (signalAfterMs) setTimeout(() => child.kill('SIGINT'), signalAfterMs);
    child.on('exit', (code) => resolve({ code, out, ms: Date.now() - started }));
  });
  const byMax = await run(['2', '--max=1s']);
  assert.equal(byMax.code, 0);
  assert.match(byMax.out, /burning 2 workers/);
  assert.match(byMax.out, /stopped after/);
  assert.ok(byMax.ms < 10000, `--max=1s ran ${byMax.ms} ms`);
  const bySignal = await run(['1', '--max=60s'], 1500);
  assert.equal(bySignal.code, 0);
  assert.match(bySignal.out, /stopped after/);
  assert.ok(bySignal.ms < 10000, `SIGINT took ${bySignal.ms} ms`);
});
