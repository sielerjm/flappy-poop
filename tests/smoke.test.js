import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as logic from '../src/logic.js';

test('src/logic.js loads and exports a version', () => {
  assert.equal(typeof logic.VERSION, 'string');
});

// Plan 69, 69.1: the driver takes --artifacts=<dir> (where a failed section's screenshots and report go).
test('headless_check parseArgs: --artifacts=<dir> is kept; empty throws; absent is null (plan 69)', async () => {
  const { parseArgs } = await import('../tools/headless_check.mjs');
  assert.equal(parseArgs(['--artifacts=/tmp/a']).artifacts, '/tmp/a');
  assert.equal(parseArgs(['--url=http://localhost:8069', '--only=level1', '--artifacts=/x']).artifacts, '/x');
  assert.equal(parseArgs([]).artifacts, null);
  assert.throws(() => parseArgs(['--artifacts=']), /--artifacts/);
});
