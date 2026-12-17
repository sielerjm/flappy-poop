// Plan 74, 1.1: the fair start. In a split-screen match a tap in the count's last second ("1", the
// last versus.countLockMs before GO) no longer cancels it (D1): a press before the last
// startBoost.preMs is "Too early!" and spends that GO's start boost (D2); a press inside it books the
// boost, which starts at GO with "Perfect start!" (D3). One verdict per GO per half; a held count
// (an overlay over it) clears both marks; a held key's auto-repeat never books or spends. The match
// start's count never cancels and books the same way. The online race is unchanged (D4).
// Real Versus and Play prototypes on a stub clock (the tests/versusQuit.test.js pattern).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TUNING as T } from '../src/config.js';
import { t } from '../src/i18n.js';
import { Play } from './support/scenes.js';

const { Versus } = await import('../src/scenes/Versus.js');

const CD = T.versus.countdownMs;
const PRE = T.versus.startBoost.preMs;
const ONE = 2 * CD; // "1" shows at this clock time (the first tick at 0 shows "3")
const GO = 3 * CD;

/** A scene clock: delayedCall's timers fire in order as the test runs time forward; getRemaining as Phaser's TimerEvent. */
function clock() {
  const c = { now: 0, timers: [] };
  c.delayedCall = (ms, fn) => {
    const ev = { at: c.now + ms, fn, done: false, getRemaining: () => ev.at - c.now };
    c.timers.push(ev);
    return ev;
  };
  c.run = (ms) => {
    const end = c.now + ms;
    for (;;) {
      const due = c.timers.filter((e) => !e.done && e.at <= end).sort((x, y) => x.at - y.at)[0];
      if (!due) break;
      c.now = due.at;
      due.done = true;
      due.fn();
    }
    c.now = end;
  };
  c.to = (ms) => c.run(ms - c.now);
  return c;
}

/** One Play half in its level break (or, with `ready`, under the match start's count), its start-call labels recorded. */
function half(c, match, player, { ready = false } = {}) {
  const calls = [];
  const h = Object.assign(Object.create(Play.prototype), {
    player,
    match,
    locale: 'en',
    time: c,
    state: ready ? 'ready' : 'paused',
    levelBreak: !ready,
    shopOpen: false,
    boostArmedAt: null,
    boost: null,
    startMark: null,
    scrollMul: 1,
    effects: { powerActive: () => false },
    diff: { pipeSpeed: 300 },
    refreshPoopLook() {},
    applyScroll() {},
    showStartCall(key) { calls.push(key); },
    resumePlay() { this.state = 'playing'; this.levelBreak = false; },
    launch() {},
    startRace() { this.state = 'playing'; this.armStartBoost(); }, // Play.startRace's order: start, the launch flap, then the window
    statCall() {},
    statNow: () => 0,
  });
  return { h, calls };
}

const KEYS = [{ kind: 'keys', group: 'left' }, { kind: 'keys', group: 'right' }];

/** A Versus with both halves ready in a level break (`start`: the match start's join screen, both slots claimed). */
function match({ start = false } = {}) {
  const c = clock();
  const m = { status: start ? 'join' : 'playing', slots: KEYS.map((device) => ({ device })) };
  const a = half(c, m, 1, { ready: start });
  const b = half(c, m, 2, { ready: start });
  const overlay = { open: false };
  const sink = { setVisible() { return this; } };
  const vs = Object.assign(Object.create(Versus.prototype), {
    locale: 'en',
    match: m,
    time: c,
    tweens: { add() {} },
    countText: { text: '', visible: false, setText(v) { this.text = v; return this; }, setVisible(v) { this.visible = v; return this; }, setScale() { return this; } },
    cache: { audio: { exists: () => false } },
    sys: { isActive: () => true },
    readyHalves: new Set([0, 1]),
    levelBeats: new Set([0, 1]),
    levelArrivals: new Map(),
    levelStage: null,
    levelCountToken: 0,
    goToken: 0,
    levelFirst: null,
    halves: () => [a.h, b.h],
    halfScene: (i) => [a.h, b.h][i] ?? null,
    overlayOpen: () => overlay.open,
    isPaused: () => false,
    refreshReady() {},
    refreshJoin() {},
    setJoinVisible() {},
    anyShopOpen: () => false,
    joinHint: sink,
    homeButton: sink,
  });
  for (const x of [a, b]) x.h.versusHost = () => vs;
  return { c, vs, a, b, overlay, m };
}

test('a tap during "3" or "2" takes the ready back and cancels the count, as before (D1)', () => {
  const { c, vs, a } = match();
  vs.startLevelCount();
  c.to(CD + 10); // "2"
  assert.equal(vs.countText.text, '2');
  vs.onLevelTap(a.h);
  assert.deepEqual([vs.levelStage, vs.readyHalves.has(0), a.h.startMark, a.calls], [null, false, null, []]);
  c.to(GO + 100);
  assert.equal(a.h.state, 'paused', 'no GO after a cancel');
});

test('a tap during "1" keeps the count: "Too early!", that GO\'s boost spent; spent stays spent through GO (D1, D2)', () => {
  const { c, vs, a, b } = match();
  vs.startLevelCount();
  c.to(ONE);
  assert.equal(vs.countText.text, '1');
  vs.onLevelTap(a.h); // exactly 900 ms before GO: the lock's first moment
  assert.deepEqual([vs.levelStage, vs.readyHalves.has(0), a.h.startMark, a.calls], ['count', true, 'spent', ['versusTooEarly']]);
  c.to(GO);
  assert.equal(vs.countText.text, t('en', 'versusGo'));
  assert.deepEqual([a.h.state, b.h.state], ['playing', 'playing'], 'the count ran on to GO; no slowdown');
  assert.deepEqual([a.h.boostArmedAt, a.h.boost, a.h.startMark], [null, null, null], 'no window for the spent half, and the mark is used up');
  c.run(50);
  assert.equal(a.h.tryStartBoost(), false, 'a flap right after GO earns nothing');
  assert.equal(b.h.boostArmedAt, GO, 'the other half keeps today\'s after-GO window');
  assert.equal(b.h.tryStartBoost(), true);
});

test('a press within preMs of GO books the boost: it starts at GO with "Perfect start!", and a flap after GO does not restart it (D3)', () => {
  const { c, vs, a, b } = match();
  vs.startLevelCount();
  c.to(GO - PRE - 1);
  vs.onLevelTap(a.h); // 151 ms before GO: still early
  c.to(GO - PRE);
  vs.onLevelTap(b.h); // 150 ms: perfect
  assert.deepEqual([a.h.startMark, b.h.startMark, b.calls], ['spent', 'booked', []], 'the label waits for GO');
  c.to(GO);
  assert.ok(b.h.boost, 'the booked boost runs from GO');
  assert.deepEqual([b.calls, b.h.boostArmedAt, b.h.startMark], [['versusPerfectStart'], null, null]);
  const boost = b.h.boost;
  c.run(100);
  assert.equal(b.h.tryStartBoost(), false, 'one boost per GO: the next flap inside the window starts nothing');
  assert.equal(b.h.boost, boost);
  assert.equal(a.h.boost, null);
});

test('a due GO whose tick has not run still counts as perfect (a timer past due after a hitch)', () => {
  const { c, vs, b } = match();
  vs.startLevelCount();
  c.to(GO - 1);
  c.now = GO + 40; // the frame ran late: GO's timer is due, its tick has not run
  vs.onLevelTap(b.h);
  assert.equal(b.h.startMark, 'booked');
  c.run(0);
  assert.ok(b.h.boost);
});

test('one verdict per GO: the first press in the lock window decides, later ones change nothing', () => {
  const { c, vs, a, b } = match();
  vs.startLevelCount();
  c.to(ONE + 100);
  vs.onLevelTap(a.h);
  c.to(GO - 50);
  vs.onLevelTap(a.h);
  vs.onLevelTap(b.h);
  vs.onLevelTap(b.h);
  assert.deepEqual([a.h.startMark, a.calls, b.h.startMark, b.calls], ['spent', ['versusTooEarly'], 'booked', []]);
  assert.equal(vs.levelStage, 'count');
  c.to(GO);
  assert.deepEqual([a.h.boost, Boolean(b.h.boost), b.calls], [null, true, ['versusPerfectStart']]);
});

test('a hold (an overlay over the count) clears both marks; the replayed "1" is the lock again', () => {
  const { c, vs, a, b, overlay } = match();
  vs.startLevelCount();
  c.to(ONE + 300);
  vs.onLevelTap(a.h);
  c.to(GO - 100);
  vs.onLevelTap(b.h);
  assert.deepEqual([a.h.startMark, b.h.startMark], ['spent', 'booked']);
  overlay.open = true;
  c.to(GO + 500);
  assert.deepEqual([a.h.state, b.h.state, a.h.startMark, b.h.startMark], ['paused', 'paused', null, null], 'held under the overlay: no GO, no marks');
  overlay.open = false;
  c.run(100);
  assert.equal(vs.countText.text, '1', 'the step before GO again, for a full beat');
  const shown = c.now;
  c.to(shown + CD - PRE);
  vs.onLevelTap(b.h);
  c.to(shown + CD);
  assert.deepEqual([a.h.state, Boolean(a.h.boost), a.h.boostArmedAt, Boolean(b.h.boost)], ['playing', false, shown + CD, true], 'the spent half has a fresh window, the new booking runs');
});

test('a held key\'s auto-repeat never books or spends; above the lock it cancels as a repeat did before', () => {
  const { c, vs, a, b } = match();
  vs.startLevelCount();
  c.to(GO - 50);
  vs.onLevelTap(a.h, { repeat: true });
  assert.deepEqual([a.h.startMark, a.calls, vs.levelStage], [null, [], 'count']);
  c.to(GO);
  assert.equal(a.h.boostArmedAt, GO, 'today\'s after-GO window');
  const again = match();
  again.vs.startLevelCount();
  again.c.to(CD + 10);
  again.vs.onLevelTap(again.b.h, { repeat: true });
  assert.deepEqual([again.vs.levelStage, again.b.h.startMark], [null, null]);
  assert.equal(b.h.startMark, null);
});

test('a key group\'s press reaches the verdict through Play (versusInput, the break\'s continue tap); withInput carries the repeat flag', () => {
  const { c, vs, a, b } = match();
  for (const x of [a, b]) x.h.flap = function () { this.applyChrome({ do: 'resume' }); }; // the level break's flap is a continue tap
  vs.startLevelCount();
  c.to(GO - 60);
  a.h.onVersusKey('ArrowUp'); // the right group drives P2, through P1's keyboard listener
  assert.deepEqual([a.h.startMark, b.h.startMark], [null, 'booked']);
  const play = readFileSync(new URL('../src/scenes/Play.js', import.meta.url), 'utf8');
  const withInput = play.slice(play.indexOf('function withInput('), play.indexOf('\n}\n', play.indexOf('function withInput(')));
  assert.match(withInput, /PRESS_REPEAT = Boolean\(event\?\.repeat\);/, 'a key event\'s repeat flag is set for the press');
  assert.match(withInput, /PRESS_REPEAT = wasRepeat;/, 'and put back after it');
  assert.match(play, /host\?\.onLevelTap\?\.\(this, \{ repeat: PRESS_REPEAT \}\)/);
  assert.match(play, /host\.onJoinInput\?\.\(device, role, \{ repeat: PRESS_REPEAT \}\)/);
});

test('the match start\'s count never cancels; "1" books or spends from any claimed device, a repeat or a power key never', () => {
  const { c, vs, a, b, m } = match({ start: true });
  vs.startCountdown();
  assert.equal(m.status, 'countdown');
  c.to(CD + 10);
  vs.onJoinInput(KEYS[0], 'flap'); // during "2"
  assert.deepEqual([m.status, a.h.startMark], ['countdown', null], 'never a cancel at the match start');
  c.to(ONE + 200);
  vs.onJoinInput(KEYS[0], 'power');
  vs.onJoinInput({ kind: 'pad', index: 3 }, 'flap'); // no slot holds it
  vs.onJoinInput(KEYS[1], 'flap', { repeat: true });
  assert.deepEqual([a.h.startMark, b.h.startMark], [null, null]);
  vs.onJoinInput(KEYS[0], 'flap');
  c.to(GO - 20);
  b.h.onVersusKey('Enter'); // Play.versusInput under the count: Versus.onJoinInput
  assert.deepEqual([a.h.startMark, b.h.startMark, a.calls], ['spent', 'booked', ['versusTooEarly']]);
  c.to(GO);
  assert.equal(m.status, 'playing');
  assert.deepEqual([a.h.boost, a.h.boostArmedAt, Boolean(b.h.boost), b.calls], [null, null, true, ['versusPerfectStart']]);
});

test('with no mark armStartBoost is today\'s: the window opens at GO and the first flap inside it boosts once (the online race, D4)', () => {
  const { c, a } = match();
  a.h.state = 'playing';
  c.now = 5000;
  a.h.armStartBoost();
  assert.equal(a.h.boostArmedAt, 5000);
  c.now = 5000 + T.versus.startBoost.windowMs;
  assert.equal(a.h.tryStartBoost(), true);
  assert.equal(a.h.tryStartBoost(), false);
  const online = readFileSync(new URL('../src/scenes/OnlineRace.js', import.meta.url), 'utf8');
  assert.ok(!/bookStartBoost|spendStartBoost|countTapVerdict/.test(online), 'the online race never books (D4 (a))');
});

test('the two calls have both locales', () => {
  for (const key of ['versusTooEarly', 'versusPerfectStart']) {
    assert.ok(t('en', key) && t('zh-Hans', key) && t('en', key) !== key, key);
  }
  assert.equal(t('en', 'versusTooEarly'), 'Too early!');
  assert.equal(t('en', 'versusPerfectStart'), 'Perfect start!');
});

test('a pad\'s A under the match start\'s count (Play\'s versusSelect → onPadSelect) is that pad\'s flap: it books in the perfect window (found by the 1.3 smoke)', () => {
  const { c, vs, a, m } = match({ start: true });
  m.slots[0].device = { kind: 'pad', index: 1 };
  vs.startCountdown();
  c.to(GO - 20);
  vs.onPadSelect(1);
  vs.onPadSelect(2); // no slot holds pad 2
  assert.equal(a.h.startMark, 'booked');
  c.to(GO);
  assert.equal(Boolean(a.h.boost), true);
});
