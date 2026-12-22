import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const pkg = readFileSync(new URL('../package.json', import.meta.url), 'utf8');
const serve = readFileSync(new URL('../tools/serve.py', import.meta.url), 'utf8');

test('npm start runs tools/serve.py', () => {
  const json = JSON.parse(pkg);
  assert.match(json.scripts.start, /tools\/serve\.py/);
});

test('serve.py binds all IPv4 interfaces and prints localhost plus a phone URL', () => {
  assert.match(serve, /0\.0\.0\.0/);
  assert.match(serve, /localhost/);
  assert.match(serve, /Phone:/);
});

test('serve.py forbids caching so a dev reload never mixes old and new modules', () => {
  assert.match(serve, /Cache-Control",\s*"no-store"/);
  assert.match(serve, /NoStoreHandler/);
  assert.ok(!/ReuseTCPServer\(\(HOST, PORT\), http\.server\.SimpleHTTPRequestHandler\)/.test(serve), 'the server must use the no-store handler');
});

// ---- plan 75 (75.2): --port and --root, threaded, so any worktree serves itself on its own port
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { createServer, connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SERVE = fileURLToPath(new URL('../tools/serve.py', import.meta.url));

const freePort = () => new Promise((resolve, reject) => {
  const srv = createServer();
  srv.once('error', reject);
  srv.listen(0, '127.0.0.1', () => { const { port } = srv.address(); srv.close(() => resolve(port)); });
});

async function startServe(args) {
  const child = spawn('python3', [SERVE, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  const port = Number(args[args.indexOf('--port') + 1]);
  for (let i = 0; i < 50; i += 1) {
    try { await fetch(`http://127.0.0.1:${port}/`); return { child, port, out: () => out }; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  child.kill();
  throw new Error(`serve.py did not answer on ${port}: ${out}`);
}

test('serve.py --port and --root serve that folder on that port, still no-store', async () => {
  const root = mkdtempSync(join(tmpdir(), 'flappy-serve-test-'));
  writeFileSync(join(root, 'marker.txt'), 'plan 75 root');
  const port = await freePort();
  const srv = await startServe(['--port', String(port), '--root', root]);
  try {
    const res = await fetch(`http://127.0.0.1:${port}/marker.txt`);
    assert.equal(res.status, 200);
    assert.equal(await res.text(), 'plan 75 root');
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.match(srv.out(), new RegExp(`localhost:${port}`));
  } finally {
    srv.child.kill('SIGTERM');
    rmSync(root, { recursive: true, force: true });
  }
});

test('serve.py answers a second request while a first one is still open (threaded)', async () => {
  const root = mkdtempSync(join(tmpdir(), 'flappy-serve-test-'));
  writeFileSync(join(root, 'a.txt'), 'a');
  const port = await freePort();
  const srv = await startServe(['--port', String(port), '--root', root]);
  // a client that sends half a request and waits: a single-threaded server blocks on it
  const stalled = connect(port, '127.0.0.1');
  await new Promise((r) => stalled.once('connect', r));
  stalled.write('GET /a.txt HTTP/1.1\r\nHost: x\r\n');
  try {
    const res = await fetch(`http://127.0.0.1:${port}/a.txt`, { signal: AbortSignal.timeout(3000) });
    assert.equal(await res.text(), 'a');
  } finally {
    stalled.destroy();
    srv.child.kill('SIGTERM');
    rmSync(root, { recursive: true, force: true });
  }
});

test('serve.py keeps port 8000 and the repo root as its defaults', () => {
  assert.match(serve, /DEFAULT_PORT = 8000/);
  assert.match(serve, /"--port", type=int, default=DEFAULT_PORT/);
  assert.match(serve, /--root[\s\S]{0,160}default=/);
  assert.match(serve, /ThreadingHTTPServer|ThreadingMixIn/);
});
