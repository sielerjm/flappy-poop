// Race halves and run summaries. Plan 39, 2.8 gave each split-screen race half a summary (mode 'race')
// to back its racer's 🏆 post; plan 61 (1 Dec 2026) took race scores off 🏆, so a match half keeps no
// summary any more (runSummaryMode), its slot carries no run, Versus hands the tournament its slots
// alone, and an older client's queued race run is sent as any run and backs nothing. An online race's
// rows are the server's. runStats still reads a 'race' row, and each press is still routed to the half
// it belongs to (the two halves share one canvas, one keyboard and the pads): those tests keep a
// summary on by hand.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { GAME_HEIGHT, LEADERBOARD, TUNING } from '../src/config.js';
import { createRunStats } from '../src/runStats.js';
import { createRunQueue } from '../src/leaderboard.js';
import { createMatch } from '../src/versus.js';
import { levelEnd, withLevelPipes } from '../src/logic.js';
import { fakeStorage, playScene } from './support/scenes.js';

const timeoutMs = LEADERBOARD.timeoutMs;
LEADERBOARD.timeoutMs = 2000;
after(() => (LEADERBOARD.timeoutMs = timeoutMs));

const A = 'a'.repeat(22);
const B = 'b'.repeat(22);
const LAST = TUNING.levels.lastLevel;

/** A summary begun as start() begins a race half's (mode 'race', off the toilet). */
function raceStats(runId = 'R'.repeat(22)) {
  const s = createRunStats();
  s.begin({ runId, session: 'sessionAB12', mode: 'race', toilet: false, level: 1, version: '0.26.0', now: performance.now() - 120_000, wall: Date.now() - 120_000 });
  return s;
}
const ended = (s) => s.end({ now: performance.now(), wall: Date.now(), score: 0, level: 1 });

/** A finished race half's row, as endRun leaves it on the slot. */
function raceRow(runId, score, level = LAST) {
  const s = raceStats(runId);
  s.flap({ now: 10, internal: true });
  s.frame(16, 4);
  for (let i = 0; i < levelEnd(level, withLevelPipes(TUNING, TUNING.tournament.levelPipes)); i += 1) s.pipe(); // a won race flies every pair of its course (run_limits())
  return s.end({ now: performance.now(), wall: Date.now(), score, level, won: true });
}

/** Both halves of a playing split-screen match: player 1 owns the keyboard's left group, player 2 the right one. */
function halves({ right = { kind: 'keys', group: 'right' } } = {}) {
  const match = createMatch(7);
  match.status = 'playing';
  match.slots[0].device = { kind: 'keys', group: 'left' };
  match.slots[1].device = right;
  const make = (player, fieldX) =>
    playScene({
      player,
      match,
      half: { fieldW: 600, fieldX, inventoryY0: null },
      fieldW: 600,
      fieldX,
      runStats: raceStats(),
      runStatsOn: true,
      flaps: [],
      powers: 0,
      flap(p) {
        this.flaps.push(p ?? null);
      },
      activatePower() {
        this.powers += 1;
      },
      onPadAction() {},
    });
  const a = make(1, 0);
  const b = make(2, 600);
  const host = { halfScene: (i) => [a, b][i] ?? null };
  a.versusHost = b.versusHost = () => host;
  return { a, b, match };
}

test('runStats keeps a race mode (no day); daily stays daily and anything else is single', () => {
  const s = createRunStats();
  s.begin({ runId: 'R'.repeat(22), session: 'sessionAB12', mode: 'race', day: '2026-11-22', now: 0, wall: Date.now() });
  const row = s.end({ now: 1000, wall: Date.now(), score: 5, level: 2 });
  assert.equal(row.mode, 'race');
  assert.equal('day' in row, false, 'a race row carries no day');
  s.begin({ runId: 'R'.repeat(22), mode: 'daily', day: '2026-11-22', now: 0, wall: Date.now() });
  assert.equal(s.end({ now: 1, score: 1, level: 1 }).day, '2026-11-22');
  s.begin({ runId: 'R'.repeat(22), mode: 'online', now: 0, wall: Date.now() });
  assert.equal(s.end({ now: 1, score: 1, level: 1 }).mode, 'single');
});

test('runSummaryMode: single player and the Daily as before; no race half keeps one (plan 61), nor a test or an education run', () => {
  assert.equal(playScene({ match: null }).runSummaryMode(null), 'single');
  assert.equal(playScene({ match: null }).runSummaryMode({ day: '2026-11-22' }), 'daily');
  assert.equal(playScene({ match: createMatch(1) }).runSummaryMode(null), null, 'a split-screen half: its score is a race\'s, for 🏅 only');
  assert.equal(playScene({ match: { ...createMatch(1), hostKey: 'OnlineRace' } }).runSummaryMode(null), null, 'the server writes an online race\'s rows');
  assert.equal(playScene({ match: createMatch(1), runIsTest: true }).runSummaryMode(null), null);
  assert.equal(playScene({ match: null, runIsTest: true }).runSummaryMode(null), null);
  assert.equal(playScene({ match: null, runIsEducation: true }).runSummaryMode(null), null);
});

/** A match half at its finish line: what endRun touches, stubbed; publishSlot is the real one. */
function finishing(scene, seen) {
  return Object.assign(scene, {
    score: 180,
    level: LAST,
    won: true,
    pipesPassed: 225,
    distance: 9000,
    poop: { y: 640, angle: 0, alpha: 1, texture: { key: 'poop' } },
    pipes: { getChildren: () => [] },
    items: { getChildren: () => [] },
    beans: { getChildren: () => [] },
    closeShop() {},
    endBoost() {},
    endSweep() {},
    markHowToSeen() {},
    setCharged() {},
    setMultiplierBadge() {},
    setProbioticPulse() {},
    setPauseBanner() {},
    versusHost: () => ({ onRunEnded: (player, r) => seen.push({ player, score: r.score, run: scene.match.slots[player - 1].run ?? null }) }),
  });
}

test('endRun at a split-screen half\'s finish line ends its slot and tells the host; the slot carries no run (plan 61)', () => {
  const { a, match } = halves();
  a.runStatsOn = false; // as start() leaves a match half (runSummaryMode null)
  const seen = [];
  finishing(a, seen).endRun();
  assert.equal(match.slots[0].ended, true);
  assert.equal('run' in match.slots[0], false, 'no run on the slot');
  assert.deepEqual(seen, [{ player: 1, score: 180, run: null }]);
  assert.deepEqual(a.runQueue?.load?.() ?? [], [], 'nothing queued');
});

test('Versus.continueTournament hands the tournament the slots alone: no runs beside them (plan 61)', async () => {
  globalThis.Phaser ??= { Scene: class { constructor(k) { this.sysKey = k; } } };
  const { Versus } = await import('../src/scenes/Versus.js');
  let detail = null;
  const vs = Object.assign(Object.create(Versus.prototype), {
    handedOff: false, buttons: {}, openedAt: -1e9, outcome: { winner: 0, by: 'score' },
    match: { status: 'over', slots: [{ score: 300, deaths: 1, levelWins: 4, finalFirst: true, level: LAST, ended: true }, { score: 250, deaths: 2, levelWins: 3, finalFirst: false, level: 5, ended: true }] },
    game: { loop: { time: 1e9 }, events: { listenerCount: () => 1, emit: (_e, d) => { detail = d; } } },
  });
  vs.continueTournament('next');
  assert.equal('runs' in detail, false);
  assert.deepEqual(detail.slots.map((s) => [s.score, s.level]), [[300, LAST], [250, 5]], 'each racer\'s score and level, for the race\'s result');
});

test('an older client\'s queued race run backs nothing now: runBehindUnposted lets it go', () => {
  const p = playScene({ save: { id: null }, submitStore: { load: () => ({}) }, dailyQueue: { load: () => [] } });
  const row = raceRow('V'.repeat(22), 70);
  assert.equal(p.runBehindUnposted({ playerId: A, row }), false);
});

/** A device's sync over its own storage: the real run queue and drainRuns; the rest stubbed. */
function syncDevice(storage = fakeStorage()) {
  return playScene({
    save: { id: null, name: null },
    mergeStore: { load: () => [] },
    finishAbandonedDaily() {},
    tournamentQueue: { drain: () => Promise.resolve(0) },
    runQueue: createRunQueue(storage),
    submitStore: { load: () => ({}) },
    dailyQueue: { load: () => [] },
    drainResearch: () => Promise.resolve(),
    drainDaily: () => Promise.resolve(),
  });
}

function stubFetch(answers = {}) {
  const calls = [];
  const fetch = async (url, init) => {
    const name = String(url).split('/rpc/')[1];
    const body = JSON.parse(init.body);
    calls.push({ name, body });
    const a = answers[name] ?? { status: 204 };
    return { ok: a.status < 300, status: a.status, text: async () => a.text ?? '' };
  };
  return { calls, fetch };
}

async function withFetch(fetch, fn) {
  const before = globalThis.fetch;
  const api = LEADERBOARD.dataApi;
  globalThis.fetch = fetch;
  LEADERBOARD.dataApi = 'https://stub.invalid/rest/v1';
  try {
    return await fn();
  } finally {
    globalThis.fetch = before;
    LEADERBOARD.dataApi = api;
  }
}

test('a sync sends an older client\'s queued race run once, under its racer\'s id, and posts nothing to 🏆', async () => {
  const dev = syncDevice();
  const row = raceRow('X'.repeat(22), 150);
  dev.runQueue.add({ playerId: A, row });
  const { calls, fetch } = stubFetch();
  await withFetch(fetch, () => dev.syncLeaderboard());
  assert.deepEqual(calls.map((c) => c.name), ['submit_runs']);
  assert.equal(calls[0].body.p_player_id, A);
  assert.deepEqual(calls[0].body.p_rows.map((r) => r.run_id), [row.run_id]);
  assert.deepEqual(dev.runQueue.load(), []);
});

test('a press counts in the half it belongs to: a key group\'s flap key in its own half (never player 1\'s by Space / ↑), a power key in none, a release in the half whose key came up', () => {
  const { a, b } = halves();
  a.onFlapKey(new Event('keydown')); // Space / ↑ in a match: the key group decides
  a.onVersusKey('Space');
  a.onVersusKey('ArrowUp');
  a.onVersusKey('Enter');
  a.onVersusKey('ShiftRight');
  a.onFlapKeyUp();
  a.onVersusKeyUp('ArrowUp');
  a.onVersusKeyUp('ShiftRight');
  const da = ended(a.runStats).data;
  const db = ended(b.runStats).data;
  assert.deepEqual([da.press_key, da.downs, da.ups, a.flaps.length], [1, 1, 0, 1], 'player 1: its own Space only');
  assert.deepEqual([db.press_key, db.downs, db.ups, b.flaps.length, b.powers], [2, 2, 1, 2, 1], 'player 2: ↑ and Enter, one release, the power key no press');
});

test('5.2b AUD-149 / AUD-144: a held key\'s auto-repeat is dropped in an online race only; split screen and single player keep it (AGENTS.md: held-key flaps)', () => {
  const online = playScene({ match: { ...createMatch(1), hostKey: 'OnlineRace' }, player: 1 });
  const split = playScene({ match: createMatch(2), player: 1 });
  const single = playScene({ match: null });
  const repeat = { code: 'Space', repeat: true };
  const press = { code: 'Space', repeat: false };
  assert.equal(online.onlineRepeat(repeat), true, 'online: a repeat is not another flap, Ready or pause');
  assert.equal(online.onlineRepeat(press), false, 'online: the press itself goes through');
  assert.equal(online.onlineRepeat(undefined), false);
  assert.equal(split.onlineRepeat(repeat), false, 'split screen keeps a held key\'s flaps');
  assert.equal(single.onlineRepeat(repeat), false, 'single player too');
});

test('a pad\'s A and RT count in the half that claimed the pad; player 1\'s pad listener counts nothing in a match, everything in single player', () => {
  const { a, b } = halves({ right: { kind: 'pad', index: 0 } });
  a.onPadPress('select', 0);
  a.versusInput({ kind: 'pad', index: 0 }, 'flap');
  a.versusInput({ kind: 'pad', index: 0 }, 'power');
  a.versusInput({ kind: 'pad', index: 3 }, 'flap'); // a pad nobody claimed
  assert.deepEqual([ended(a.runStats).data.press_pad, ended(b.runStats).data.press_pad, b.flaps.length, b.powers], [0, 2, 1, 1]);
  const solo = playScene({ match: null, runStats: raceStats(), runStatsOn: true, onPadAction() {} });
  solo.onPadPress('select', 0);
  solo.onPadPress('power', 0);
  solo.onPadPress('pause', 0);
  assert.equal(ended(solo.runStats).data.press_pad, 2);
});

test('a pointer counts in the half it landed on, in that half\'s coordinates, and its release in the half it went down on; single player as before', () => {
  const { a, b } = halves();
  const touch = { x: 900, y: 320, downX: 900, downY: 320, wasTouch: true, event: null };
  a.onPointerDown(touch);
  b.onPointerDown(touch);
  a.onPointerUp({ ...touch, x: 100 }); // dragged across before it came up: still player 2's
  b.onPointerUp({ ...touch, x: 100 });
  const da = ended(a.runStats).data;
  const db = ended(b.runStats).data;
  assert.deepEqual([da.downs, da.ups, a.flaps.length], [0, 0, 0]);
  assert.deepEqual([db.downs, db.ups, db.press_touch], [1, 1, 1]);
  const cell = Math.floor((320 / GAME_HEIGHT) * 4) * 3 + Math.floor((300 / 600) * 3);
  assert.equal(db.taps[cell], 1, 'the tap grid in player 2\'s own field');
  assert.deepEqual(b.flaps, [{ x: 300, y: 320 }]);
  const solo = playScene({ half: null, match: null, fieldW: 720, runStats: raceStats(), runStatsOn: true, flaps: [], flap(p) { this.flaps.push(p); } });
  const click = { x: 100, y: 900, downX: 100, downY: 900, wasTouch: false, event: null };
  solo.onPointerDown(click);
  solo.onPointerUp(click);
  const ds = ended(solo.runStats).data;
  assert.deepEqual([ds.downs, ds.ups, ds.press_mouse, solo.flaps.length], [1, 1, 1, 1]);
});
