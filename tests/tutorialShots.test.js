// Plan 78, step 78.2: tools/tutorial_shots.mjs (the README tutorials' screenshot tool): spec validation,
// image names, the --check rules over docs/tutorials/, the busy guard, and the smoke export the tool
// borrows. Node built-ins only; every fixture is made under os.tmpdir() and removed. No Chrome runs here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  LIMITS, validateSpec, imageName, imagePath, checkTutorials, findBusy, lockHeld, pinFor,
} from '../tools/tutorial_shots.mjs';
import { HELPERS_SOURCE } from '../tools/tutorial_helpers.mjs';
import * as smoke from '../tools/headless_check.mjs';

const step = (over = {}) => ({ id: 'home', screen: 'Play ready', caption: 'The ready screen.', size: 'phone', setup: 'return 1', ...over });
const spec = (over = {}) => ({ slug: 'demo', title: 'Demo', steps: [step()], ...over });

test('a good spec has no errors', () => {
  assert.deepEqual(validateSpec(spec()), []);
  assert.deepEqual(validateSpec(spec({ date: '2026-12-05', steps: [step(), step({ id: 'shop', size: 'wide', date: '2027-01-02', query: 'join=482913', fresh: true, wait: 400 })] })), []);
});

test('spec validation names each problem', () => {
  const errs = (s) => validateSpec(s).join(' | ');
  assert.match(errs(spec({ slug: 'Bad Slug' })), /slug/);
  assert.match(errs(spec({ steps: [] })), /no steps/);
  assert.match(errs(spec({ steps: [step({ id: '' })] })), /id/);
  assert.match(errs(spec({ steps: [step({ id: 'Has Space' })] })), /id/);
  assert.match(errs(spec({ steps: [step(), step()] })), /duplicate id home/);
  assert.match(errs(spec({ steps: [step({ size: 'tablet' })] })), /size/);
  assert.match(errs(spec({ steps: [step({ caption: '' })] })), /caption/);
  assert.match(errs(spec({ steps: [step({ screen: '' })] })), /screen/);
  assert.match(errs(spec({ steps: [step({ date: '2026-02-30' })] })), /date/);
  assert.match(errs(spec({ date: 'tomorrow' })), /date/);
  assert.match(errs(spec({ steps: [step({ wait: -5 })] })), /wait/);
});

test('a spec may never reach the live board or the online test switch', () => {
  assert.match(validateSpec(spec({ steps: [step({ query: 'board=live' })] })).join(' '), /board=live/);
  assert.match(validateSpec(spec({ steps: [step({ setup: "location.search = '?onlinetest=1'" })] })).join(' '), /onlinetest/);
  assert.match(validateSpec(spec({ steps: [step({ setup: 'globalThis.__flappyBoard = "live"' })] })).join(' '), /live/);
});

test('image names are numbered from 01 in step order', () => {
  assert.equal(imageName(0, 'home'), '01-home.webp');
  assert.equal(imageName(11, 'podium'), '12-podium.webp');
  assert.equal(imagePath('/r', 'demo', 1, 'shop'), join('/r', 'docs', 'tutorials', 'img', 'demo', '02-shop.webp'));
});

test('a step pins its own date, else the spec date, else none', () => {
  assert.equal(pinFor(spec({ date: '2026-12-05' }), step()), '2026-12-05');
  assert.equal(pinFor(spec({ date: '2026-12-05' }), step({ date: '2027-01-02' })), '2027-01-02');
  assert.equal(pinFor(spec(), step()), null);
});

/** A repo-shaped temp folder with one tutorial; `mutate` changes it before the check. */
function fixture(mutate = () => {}) {
  const root = mkdtempSync(join(tmpdir(), 'tut-check-'));
  const t = join(root, 'docs', 'tutorials');
  mkdirSync(join(t, 'specs'), { recursive: true });
  mkdirSync(join(t, 'img', 'demo'), { recursive: true });
  writeFileSync(join(t, 'index.json'), JSON.stringify({ tutorials: ['demo'] }));
  writeFileSync(join(t, 'specs', 'demo.json'), JSON.stringify(spec({ steps: [step(), step({ id: 'shop' })] })));
  writeFileSync(join(t, 'img', 'demo', '01-home.webp'), Buffer.alloc(1000));
  writeFileSync(join(t, 'img', 'demo', '02-shop.webp'), Buffer.alloc(1000));
  writeFileSync(join(t, 'demo.md'), '# Demo\n\n<img src="img/demo/01-home.webp" width="280">\n\n![Shop](img/demo/02-shop.webp)\n');
  mutate(t);
  return { root, done: () => rmSync(root, { recursive: true, force: true }) };
}
const check = (mutate) => {
  const f = fixture(mutate);
  try {
    return checkTutorials(f.root);
  } finally {
    f.done();
  }
};

test('--check passes a complete tutorial and reports its count and size', () => {
  const r = check();
  assert.deepEqual(r.errors, []);
  assert.equal(r.images, 2);
  assert.equal(r.bytes, 2000);
});

test('--check fails a missing image, an unlinked image, a dead link and an over-size image', () => {
  assert.match(check((t) => rmSync(join(t, 'img', 'demo', '02-shop.webp'))).errors.join(' | '), /02-shop\.webp/);
  assert.match(check((t) => writeFileSync(join(t, 'img', 'demo', '03-extra.webp'), Buffer.alloc(10))).errors.join(' | '), /not linked.*03-extra|03-extra.*not linked/);
  assert.match(check((t) => writeFileSync(join(t, 'demo.md'), '# Demo\n![a](img/demo/01-home.webp) ![b](img/demo/02-shop.webp) ![c](img/demo/09-gone.webp)\n')).errors.join(' | '), /09-gone/);
  assert.match(check((t) => writeFileSync(join(t, 'img', 'demo', '01-home.webp'), Buffer.alloc(LIMITS.imageBytes + 1))).errors.join(' | '), /01-home\.webp.*KB/);
});

test('--check fails the total budget, a listed tutorial with no page or spec, and Liquid markers', () => {
  const big = check((t) => {
    for (let i = 0; i < Math.ceil(LIMITS.totalBytes / LIMITS.imageBytes) + 1; i += 1) {
      const id = `s${i}`;
      writeFileSync(join(t, 'img', 'demo', imageName(i + 2, id)), Buffer.alloc(LIMITS.imageBytes));
    }
  });
  assert.match(big.errors.join(' | '), /total/);
  assert.match(check((t) => writeFileSync(join(t, 'index.json'), JSON.stringify({ tutorials: ['demo', 'other'] }))).errors.join(' | '), /other/);
  assert.match(check((t) => rmSync(join(t, 'specs', 'demo.json'))).errors.join(' | '), /spec/);
  assert.match(check((t) => writeFileSync(join(t, 'demo.md'), '# Demo {{ site.x }}\n![a](img/demo/01-home.webp) ![b](img/demo/02-shop.webp)\n')).errors.join(' | '), /Liquid/);
  assert.match(check((t) => writeFileSync(join(t, 'demo.md'), '# Demo {% raw %}\n![a](img/demo/01-home.webp) ![b](img/demo/02-shop.webp)\n')).errors.join(' | '), /Liquid/);
});

test('--check on an empty list passes with nothing to check, and a page off the list fails', () => {
  const r = check((t) => {
    writeFileSync(join(t, 'index.json'), JSON.stringify({ tutorials: [] }));
  });
  assert.match(r.errors.join(' | '), /demo.*not in index\.json/);
  const empty = mkdtempSync(join(tmpdir(), 'tut-empty-'));
  try {
    mkdirSync(join(empty, 'docs', 'tutorials'), { recursive: true });
    writeFileSync(join(empty, 'docs', 'tutorials', 'index.json'), JSON.stringify({ tutorials: [] }));
    assert.deepEqual(checkTutorials(empty).errors, []);
  } finally {
    rmSync(empty, { recursive: true, force: true });
  }
});

test('the busy guard sees a smoke, a shot driver or a headless Chrome, and ignores shells and its own pids', () => {
  const ps = [
    '  101 /bin/zsh -c node tools/headless_check.mjs',
    '  102 grep headless_check',
    '  103 /Applications/Google Chrome.app/Contents/MacOS/Google Chrome --type=renderer',
    '  104 node tools/headless_check.mjs --only=home',
    '  105 /Applications/Google Chrome.app/Contents/MacOS/Google Chrome --headless=new --remote-debugging-port=9301',
    '  106 node .claude/plans/26-tools/shot.mjs spec.json',
    '  107 /Applications/Google Chrome.app/Contents/MacOS/Google Chrome --headless=new --remote-debugging-port=9555',
  ].join('\n');
  const busy = findBusy(ps, [107]);
  assert.deepEqual(busy.map((l) => l.split(' ')[0]), ['104', '105', '106']);
  assert.deepEqual(findBusy('  1 /sbin/launchd\n  2 node server.js'), []);
});

test('a smoke lock or slot dir counts as busy; none, not', () => {
  const d = mkdtempSync(join(tmpdir(), 'tut-lock-'));
  try {
    assert.deepEqual(lockHeld(d), []);
    mkdirSync(join(d, 'flappy-smoke.lock'));
    assert.deepEqual(lockHeld(d), [join(d, 'flappy-smoke.lock')]);
    rmSync(join(d, 'flappy-smoke.lock'), { recursive: true });
    mkdirSync(join(d, 'flappy-smoke-slot-2.lock'));
    assert.equal(lockHeld(d).length, 1);
    rmSync(join(d, 'flappy-smoke-slot-2.lock'), { recursive: true });
    mkdirSync(join(d, 'flappy-smoke.slots'));
    assert.deepEqual(lockHeld(d), [], 'an empty slot pool is free');
    writeFileSync(join(d, 'flappy-smoke.slots', '3'), 'pid');
    assert.deepEqual(lockHeld(d), [join(d, 'flappy-smoke.slots')]);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test('the smoke still exports the clock pin the tool borrows (plan 76 must keep it or update the tool)', () => {
  assert.equal(typeof smoke.clockStubSource, 'function');
  assert.equal(typeof smoke.pinMs, 'function');
  assert.match(smoke.clockStubSource(5), /off = 5/);
});

test('the page helpers parse and name each helper', () => {
  assert.doesNotThrow(() => new Function(HELPERS_SOURCE));
  for (const name of ['seedSave', 'stubBoard', 'stubProfile', 'wait', 'waitFor', 'roomLobby', 'onlineRace', 'tournament', 'dailyToPiece', 'trials']) assert.match(HELPERS_SOURCE, new RegExp(`\\b${name}\\b`));
});

test('tutorial Chrome is muted (--mute-audio), like the smoke', () => {
  const src = readFileSync(new URL('../tools/tutorial_shots.mjs', import.meta.url), 'utf8');
  assert.match(src, /spawn\(chrome, \[[^\]]*'--mute-audio'/);
});
