// 💪 Trials in Play (plan 33): the run's frame (1.3) and its rules from the scene (1.4, 1.5). startTrial's gates,
// start() latching the trial on level 3 with its own course and numbers, everything a trial turns off, the local
// best and ✓ per player (createTrialStore), Retry through Over's one-shot playAgain, and what endRun records.
// Stage 1 commits no visuals: no HUD, popup or overlay (those wait for Preview A).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { playScene, absorb, fakeStorage, registry, toggleStub } from './support/scenes.js';
import { LEADERBOARD, TUNING as T } from '../src/config.js';
import { createSettingsStore, levelDiff, utcDayKey } from '../src/logic.js';
import { createTrialsSeenStore, createTrialStore, createTrialQueue, createDailyStore, createDailyQueue, createRunQueue, createStreakStore } from '../src/leaderboard.js';
import { trialById, trialSeed, trialDiff, trialsOpen, trialRows, trialsFirstRow } from '../src/trials.js';
import { t } from '../src/i18n.js';

const P = 'TestPlayerAAAAAAAAAAAA';
const Q = 'TestPlayerBBBBBBBBBBBB';
const OPEN = { testMode: true, testPretendDay: '2027-01-01' }; // test mode on the launch day: Trials open

/** A ready Play that can be asked to start a trial; launch() is a spy. */
function ready(fields = {}, reg = {}) {
  const launches = [];
  const s = playScene({
    match: null, launching: false, state: 'ready', registry: registry(reg), save: { id: P, name: 'Tester', top: [] },
    trialStore: createTrialStore(fakeStorage()), trialNext: null,
    launch(opts) {
      launches.push(opts);
      this.launching = true;
    },
    ...fields,
  });
  return { s, launches };
}

test('startTrial: from the ready screen, a known and open trial sets trialNext and launches straight in (Retry: the quick slide)', () => {
  const { s, launches } = ready({}, OPEN);
  assert.equal(s.startTrial({ id: 'squeeze' }), true);
  assert.deepEqual(s.trialNext, { id: 'squeeze' });
  assert.deepEqual(launches, [{ trial: true, solo: false }]);
  const again = ready({}, OPEN);
  again.s.startTrial({ id: 'squeeze', again: true });
  assert.deepEqual(again.launches, [{ trial: true, solo: true }], 'Retry slides like Play again');
});

test('startTrial refuses in a match, mid-slide, off the ready screen, for an unknown trial, and for a locked one outside test mode', () => {
  for (const [why, fields] of [['match', { match: { seed: 1 } }], ['sliding', { launching: true }], ['playing', { state: 'playing' }]]) {
    const { s, launches } = ready(fields, OPEN);
    assert.equal(s.startTrial({ id: 'squeeze' }), false, why);
    assert.deepEqual(launches, [], why);
  }
  assert.equal(ready({}, OPEN).s.startTrial({ id: 'colonoscopy' }), false, 'tier 3 is push 2');
  assert.equal(ready({}, OPEN).s.startTrial({}), false);
  // Outside test mode (the dev switch opens Trials before the date): nothing before 🏆 level 1 is cleared, then trials 1
  // to 3 and one more a ✓ (the unlock chain, 0.41.2).
  const store = createTrialStore(fakeStorage());
  const locked = ready({ trialStore: store }, { trialsDevOpen: true });
  assert.equal(locked.s.startTrial({ id: 'high_low' }), false, 'no level cleared: trial 1 locked');
  for (const id of ['high_low', 'fast_food', 'squeeze']) store.record(P, { id, rev: 1, pipes: 25, goal: 25, day: '2027-01-02' });
  assert.equal(locked.s.startTrial({ id: 'high_low' }), false, 'three ✓ open nothing before level 1 is cleared');
  const one = ready({ save: { id: P, name: 'Tester', top: [{ score: 9, toilet: false, level: 2 }] } }, { trialsDevOpen: true });
  assert.equal(one.s.startTrial({ id: 'rush_hour' }), false, 'level 1 cleared, no ✓: trial 4 locked');
  assert.equal(one.s.startTrial({ id: 'squeeze' }), true, 'a run that ended in level 2 cleared 1: trials 1 to 3');
  assert.equal(ready({}, OPEN).s.startTrial({ id: 'tailgate' }), true, 'test mode opens all seven');
});

test('startTrial keeps the date gate: before 2027-01-01 on the decorations\' day (test mode\'s Pretend date, else the real day), nothing starts', () => {
  assert.equal(ready({}, { testMode: true, testPretendDay: '2026-12-31' }).s.startTrial({ id: 'high_low' }), false, 'the day before');
  assert.equal(ready({}, { testMode: true, testPretendDay: '2027-01-15' }).s.startTrial({ id: 'high_low' }), true);
  const cleared1 = { save: { id: P, name: 'Tester', top: [{ score: 30, toilet: false, level: 2 }] } }; // level 1 cleared: trial 1 open (plan 72)
  assert.equal(ready(cleared1).s.startTrial({ id: 'high_low' }), trialsOpen(utcDayKey()), 'a normal run follows the real UTC day');
});

test('startAgain: Over\'s one-shot playAgain "trial:<id>" starts that trial again with the quick slide; a junk id starts nothing', () => {
  const { s, launches } = ready({}, OPEN);
  assert.equal(s.startAgain('trial:peristalsis'), true);
  assert.deepEqual([s.trialNext, launches], [{ id: 'peristalsis' }, [{ trial: true, solo: true }]]);
  const junk = ready({}, OPEN);
  assert.equal(junk.s.startAgain('trial:nope'), false);
  assert.deepEqual(junk.launches, []);
});

test('startAgain: Over\'s 💪 Trials button ("trials", stage review 2) opens the Trials overlay at home and starts no run', () => {
  const chrome = [];
  const { s, launches } = ready({ handleChrome: (id) => chrome.push(id) }, OPEN);
  assert.equal(s.startAgain('trials'), false, 'no run');
  assert.deepEqual([chrome, launches, s.trialNext], [['trials'], [], null]);
});

test('launch: a trial goes straight in past the 👥 and 📚 switches, like a Daily Dump', () => {
  const src = readFileSync(new URL('../src/scenes/Play.js', import.meta.url), 'utf8');
  const launch = src.slice(src.indexOf('  launch({ hold = false'), src.indexOf('  startDaily({ day }'));
  assert.match(launch, /launch\(\{ hold = false, daily = false, trial = false, solo = false, intro = true \} = \{\}\)/);
  assert.match(launch, /if \(!daily && !trial && !solo && this\.versusOn/);
  assert.match(launch, /if \(intro && !hold && !daily && !trial && !solo && this\.educationOn/);
});

/** A Play with what start() reads (heavy objects are sinks): the poop's body records its gravity. */
function starter({ trialId = 'heavy_load', reg = OPEN, save = { id: P, name: 'Tester', top: [] }, educationOn = false, toilet = true } = {}) {
  const storage = fakeStorage();
  const seen = { gravity: null, levelBar: null };
  const s = playScene({
    match: null, player: 1, tune: T, registry: registry(reg), locale: 'en', toilet, dailyNext: null, save,
    diff: levelDiff(1, T), trialNext: trialId ? { id: trialId } : null, trialStore: createTrialStore(storage),
    settings: createSettingsStore(storage, T.settingsKey), educationOn, eduAvailable: true, versusOn: false,
    bob: absorb(), scoreText: absorb(), toiletHud: absorb(), dailyHud: absorb(), bgColor: absorb(), course: absorb(),
    poop: { body: { setAllowGravity() {}, setGravityY: (g) => (seen.gravity = g) } },
    levelBar: { setVisible: (v) => (seen.levelBar = v), setProgress() {} },
    effects: { coins: () => 0, spendCoins() {}, powerActive: () => false },
    testBadge: null, educationToggle: toggleStub(), versusToggle: toggleStub(), readyBoxes: null,
  });
  for (const m of ['prefillPipes', 'applyScroll', 'refreshCoinHud', 'closeShop', 'clearReveal', 'armKernel', 'refreshLevelBar']) s[m] = () => {};
  return { s, seen };
}

test('start(): a trial latches on level 3 with its pairs counted, a score of 0, its own shared course and its numbers (gravity included)', () => {
  const { s, seen } = starter({ trialId: 'heavy_load' });
  s.start();
  const tr = trialById('heavy_load');
  assert.equal(s.runIsTrial, true);
  assert.equal(s.trialNext, null, 'one-shot');
  assert.deepEqual(s.trial, { id: 'heavy_load', rev: tr.rev, goal: 25, startPipes: 35, playerId: null, reached: false }, 'a test run keeps no player');
  assert.deepEqual([s.level, s.pipesPassed, s.pipesSpawned, s.score], [3, 35, 35, 0]);
  assert.equal(s.course.seed, trialSeed('heavy_load', tr.rev));
  assert.equal(s.course.shared, true);
  assert.deepEqual(s.diff, trialDiff(tr, 1, 0));
  assert.equal(seen.gravity, T.gravity * 1.3, 'Heavy Load\'s gravity from the start');
  assert.equal(seen.levelBar, false, 'no level bar: the trial HUD line takes its place (2.3c)');
});

test('start(): everything a trial turns off: 🚽, 📚, the guaranteed box, the kernel, December storms and Advent pieces, the run summary', () => {
  const { s } = starter({ trialId: 'squeeze', reg: { testMode: true, testPretendDay: '2027-01-01' }, educationOn: true, toilet: true });
  s.start();
  assert.equal(s.toilet, false, 'the toilet is forced off');
  assert.equal(s.runIsEducation, false, '📚 never applies');
  assert.equal(s.mysteryPair, null, 'no guaranteed first mystery box');
  assert.equal(s.kernel, null, 'no kernel');
  assert.equal(s.superQ, null, 'no challenge bubble');
  assert.equal(s.advent, null, 'no Advent piece');
  assert.equal(s.stormRun, null, 'no storm');
  assert.equal(s.runSummaryMode(), null, 'a practice trial (test mode) keeps no summary; a normal one does (4.2, below)');
  // A December Pretend date: the storms and Advent rolls of a Daily never reach a trial.
  const dec = starter({ trialId: 'squeeze', reg: { testMode: true, testPretendDay: '2026-12-10' } }).s;
  dec.start();
  assert.deepEqual([dec.stormRun, dec.advent], [null, null], 'calm and giftless in December');
});

test('4.2: a normal trial keeps its run summary, mode \'trial\' with its trial and rev on level 3; a practice one keeps none', () => {
  const { s } = starter({ trialId: 'squeeze', reg: {} });
  let begun = null;
  s.runStats = { begin: (info) => (begun = info) };
  s.start();
  assert.equal(s.runSummaryMode(), 'trial');
  assert.equal(s.runStatsOn, true);
  assert.deepEqual([begun.mode, begun.trial, begun.trialRev, begun.level, begun.day], ['trial', 'squeeze', trialById('squeeze').rev, T.trials.level, null]);
  const practice = starter({ trialId: 'squeeze', reg: OPEN }).s;
  practice.runStats = { begin: () => assert.fail('no summary for practice') };
  practice.start();
  assert.equal(practice.runStatsOn, false);
});

test('start(): a normal trial run keeps the player\'s id; an unnamed device gets one (ensureId), which a saved name keeps', () => {
  const named = starter({ reg: {}, save: { id: P, name: 'Tester', top: [] } }).s;
  named.start();
  assert.equal(named.trial.playerId, P);
  const unnamed = starter({ reg: {}, save: { id: null, name: '', top: [] } }).s;
  unnamed.start();
  assert.match(unnamed.trial.playerId, /^[A-Za-z0-9_-]{22}$/, 'a fresh id');
  assert.equal(unnamed.save.id, unnamed.trial.playerId, 'held by the save, so the first saved name keeps it');
});

test('createTrialStore: the best per player, trial and rev (kept larger), ✓ per player and trial id at the goal (permanent, first day kept)', () => {
  const store = createTrialStore(fakeStorage());
  assert.deepEqual(store.cleared(P), {});
  assert.equal(store.best(P, 'squeeze', 1), 0);
  assert.deepEqual(store.record(P, { id: 'squeeze', rev: 1, pipes: 12, goal: 25, day: '2027-01-01' }), { pipes: 12, best: 12, newBest: true, cleared: false, newCleared: false });
  assert.deepEqual(store.record(P, { id: 'squeeze', rev: 1, pipes: 8, goal: 25, day: '2027-01-01' }), { pipes: 8, best: 12, newBest: false, cleared: false, newCleared: false });
  assert.deepEqual(store.record(P, { id: 'squeeze', rev: 1, pipes: 31, goal: 25, day: '2027-01-02' }), { pipes: 31, best: 31, newBest: true, cleared: true, newCleared: true });
  assert.deepEqual(store.record(P, { id: 'squeeze', rev: 2, pipes: 3, goal: 25, day: '2027-01-05' }), { pipes: 3, best: 3, newBest: true, cleared: true, newCleared: false }, 'a new rev: a new best, the ✓ held');
  assert.deepEqual(store.cleared(P), { squeeze: '2027-01-02' });
  assert.deepEqual([store.best(P, 'squeeze', 1), store.best(P, 'squeeze', 2)], [31, 3]);
  assert.deepEqual(store.cleared(Q), {}, 'another player on this device starts clean');
  assert.equal(store.best(Q, 'squeeze', 1), 0);
  for (const bad of [[null, { id: 'squeeze', rev: 1, pipes: 3, goal: 25, day: '2027-01-01' }], [P, { id: 'nope', rev: 1, pipes: 3, goal: 25, day: '2027-01-01' }], [P, { id: 'squeeze', rev: 0, pipes: 3, goal: 25, day: '2027-01-01' }], [P, { id: 'squeeze', rev: 1, pipes: 0, goal: 25, day: '2027-01-01' }], [P, { id: 'squeeze', rev: 1, pipes: 1.5, goal: 25, day: '2027-01-01' }], [P, { id: 'squeeze', rev: 1, pipes: 3, goal: 25, day: 'soon' }]]) {
    assert.equal(store.record(...bad), null, JSON.stringify(bad));
  }
  const storage = fakeStorage();
  createTrialStore(storage).record(P, { id: 'tailgate', rev: 1, pipes: 40, goal: 25, day: '2027-01-03' });
  assert.deepEqual(createTrialStore(storage).cleared(P), { tailgate: '2027-01-03' }, 'kept on the device');
  storage.setItem(LEADERBOARD.trialKey, '{"players":{"x":{"best":{"squeeze:1":-4,"bad key":3},"cleared":{"squeeze":"no"}}}}');
  assert.deepEqual([createTrialStore(storage).best('x', 'squeeze', 1), createTrialStore(storage).cleared('x')], [0, {}], 'junk is dropped');
});

/** A Play at a trial's game over: what endRun reads, a real trial store, spies for the rest. */
function trialOver({ flown = 0, playerId = P, test = false, store = createTrialStore(fakeStorage()), storage = fakeStorage(), name = 'Tester' } = {}) {
  const calls = [];
  const NONE = { getChildren: () => [] };
  const s = playScene({
    match: null, runIsTest: test, runIsEducation: false, runIsDaily: false, runIsTrial: true, state: 'playing',
    trial: { id: 'squeeze', rev: 1, goal: 25, startPipes: 35, playerId, reached: flown >= 25 },
    pipes: NONE, items: NONE, beans: NONE, save: { id: P, name, top: [] }, toilet: false,
    best: { save: (n) => calls.push(['best.save', n]), load: () => 0 },
    careerStore: { markRun: () => calls.push('career'), addRun: () => calls.push('career'), totals: () => ({}), unlocked: () => ({}), unlock: () => [] },
    streakStore: createStreakStore(storage), dailyStore: createDailyStore(storage), dailyQueue: createDailyQueue(storage), runQueue: createRunQueue(storage), trialQueue: createTrialQueue(storage),
    trialStore: store, collected: {}, closeCallsByLevel: {}, score: flown, level: 3, pipesPassed: 35 + flown, won: false, runBadges: [],
    queueRunSummary: () => calls.push('summary'), syncLeaderboard: () => calls.push('sync'),
  });
  for (const m of ['closeShop', 'endBoost', 'endSweep', 'markHowToSeen', 'setCharged', 'setMultiplierBadge', 'setProbioticPulse', 'setPauseBanner', 'calmAir']) s[m] = () => {};
  return { s, calls, store };
}

test('endRun: a trial records its best and ✓ in the trial store and its career counters (4.2): no 🏆 best, top list, streak or Daily', () => {
  const { s, calls, store } = trialOver({ flown: 30 });
  let added = null;
  s.careerStore.addRun = (d) => (calls.push('career'), (added = d));
  s.endRun();
  assert.equal(s.runNotCounted, false);
  assert.deepEqual(s.trialResult, { pipes: 30, best: 30, newBest: true, cleared: true, newCleared: true });
  assert.equal(store.best(P, 'squeeze', 1), 30);
  assert.equal(Boolean(store.cleared(P).squeeze), true);
  assert.deepEqual(calls, ['summary', 'career', 'sync'], 'the summary, the career\'s counters (addRun) and the sync; no best.save, and no markRun (stage review 4: a trial leaves 🧱\'s days-away clock and 🏃\'s wins as they were)');
  assert.deepEqual(added, { trialGames: 1, deaths: 1, pipes: 30 }, 'trialGames and the pipes it flew itself (not level 3\'s counted pairs)');
  assert.deepEqual(s.save.top, [], 'no top-list entry');
  assert.equal(Boolean(s.personalBest), false);
  assert.deepEqual(s.streakStore.load(), {}, 'a trial keeps no streak day');
  assert.equal(s.dailyStore.peek(), null);
  assert.deepEqual(s.trialQueue.load(), [{ playerId: P, trial: 'squeeze', rev: 1, pipes: 30, name: 'Tester' }], 'the new best waits for its board (4.1)');
});

test('endRun queues a trial best only when it is new on this device: a lower run queues nothing, a higher one takes the queued one\'s place; an unnamed device queues it with no name (plan 33, 4.1)', () => {
  const storage = fakeStorage();
  const store = createTrialStore(storage);
  const fly = (flown, name = 'Tester') => {
    const { s } = trialOver({ flown, store, storage, name });
    s.endRun();
    return s.trialQueue.load().map((e) => [e.pipes, e.name]);
  };
  assert.deepEqual(fly(20, ''), [[20, null]], 'no username yet: queued under the id with no name (it posts once one is saved)');
  assert.deepEqual(fly(12), [[20, null]], 'a lower run: nothing new to post');
  assert.deepEqual(fly(27), [[27, 'Tester']], 'a new best in the place of the queued one');
  assert.deepEqual(fly(0), [[27, 'Tester']], 'a run that flew no pipe of its own is nothing');
});

test('endRun: a trial that flew no pipe of its own adds no career counter (plan 47); its summary still goes', () => {
  const { s, calls } = trialOver({ flown: 0 });
  s.endRun();
  assert.equal(s.runNotCounted, true);
  assert.deepEqual(calls, ['summary', 'sync']);
});

test('endRun: a test-mode trial (practice) records nothing at all', () => {
  const { s, calls, store } = trialOver({ flown: 40, test: true });
  s.endRun();
  assert.deepEqual(calls, []);
  assert.deepEqual(s.trialQueue.load(), [], 'nothing queued');
  assert.equal(store.best(P, 'squeeze', 1), 0);
  assert.equal(s.trialResult ?? null, null);
});

test('the run\'s frame in the source: the finish line, the pre-fill\'s level end, coins, the skip and test grants never reach a trial', () => {
  const src = readFileSync(new URL('../src/scenes/Play.js', import.meta.url), 'utf8');
  assert.match(src, /if \(!this\.runIsDaily && !this\.runIsTrial && this\.pipesSpawned === levelEnd\(this\.level, this\.tune\) && !this\.finishSpawned\)/, 'no finish line');
  assert.match(src, /if \(!this\.runIsDaily && !this\.runIsTrial && this\.pipesSpawned >= levelEnd\(this\.level, this\.tune\)\) break;/, 'the pre-fill never stops at the level\'s end');
  assert.match(src, /this\.level >= 2 && !this\.runIsDaily && !this\.runIsTrial && this\.course\.coin\(n\)/, 'no rolled coin');
  assert.match(src, /takeCoins\(n\) \{\n    if \(this\.runIsDaily \|\| this\.runIsTrial\) return;/, 'takeCoins refuses');
  assert.match(src, /skipToFinish\(\) \{\n    if \(this\.runIsDaily \|\| this\.runIsTrial\) return;/, 'no skip');
  assert.match(src, /grantTest\(draw\) \{\n    if \(!this\.runIsTest \|\| !this\.isTestMode\(\) \|\| this\.runIsTrial\) return null;/, 'test mode\'s power-ups stay out: pure flying');
});

/** A Play that spawns a trial's pairs: the real trial course, sinks for sprites; records items and pairs. */
function trialSpawner(id, { pairs = 1, test = false } = {}) {
  const got = [];
  const s = starter({ trialId: id }).s;
  s.start();
  Object.assign(s, {
    fieldW: 720, nextGapY: null, centreNextGap: false, superQStill: null, beanBounds: { min: 300, max: 900 }, runIsTest: test,
    pipes: { create: (x, y) => { const p = absorb(); got.push(['pipe', x, y]); return p; } },
    beans: { create: () => (got.push(['bean']), absorb()) }, items: { create: (_x, _y, key) => (got.push(['item', key]), absorb()) },
    finishItem() {}, scrollSpeed: () => s.diff.pipeSpeed, anims: { get: () => ({ frames: [1, 2, 3] }) },
    spawnGapItem: (kind) => got.push(['gapItem', kind]), markKernel() {},
    skin: { twins: {}, fartFrames: [], snowCap: null, files: {} }, textures: { exists: () => false },
  });
  for (let i = 0; i < pairs; i += 1) s.spawnPipePair();
  return { s, got };
}

test('spawnPipePair in a trial: pipes only (no item, bean, box, coin, kernel or Advent piece), on every trial', () => {
  for (const tr of ['high_low', 'fast_food', 'squeeze', 'rush_hour', 'tailgate', 'peristalsis', 'heavy_load']) {
    const { got } = trialSpawner(tr, { pairs: 60 });
    assert.deepEqual([...new Set(got.map((g) => g[0]))], ['pipe'], `${tr}: nothing but pipes`);
    assert.equal(got.length, 120, `${tr}: sixty pairs`);
  }
});

test('the ✓ flag: set as the trial\'s own pipes reach the goal, never before (its popup: 2.3c)', () => {
  const s = playScene({ trial: { id: 'squeeze', rev: 1, goal: 25, startPipes: 35, playerId: P, reached: false }, pipesPassed: 35 + 24, diff: levelDiff(3, T), applyScroll() {}, showTrialCleared() {}, fadeBackground() {} });
  s.onTrialPipe();
  assert.equal(s.trial.reached, false, '24 of its own');
  s.pipesPassed += 1;
  s.onTrialPipe();
  assert.equal(s.trial.reached, true, 'the 25th');
  s.pipesPassed += 1;
  s.onTrialPipe();
  assert.equal(s.trial.reached, true, 'held');
});

// 1.4, rule families A: gap and gap height (trials 1, 3, 7) and speed (2, 4), read from the scene.

/** Each spawned pair's gap from the pipes Play placed: { k, top, bottom, h, y }. */
function pairsFrom(got) {
  const pipes = got.filter((g) => g[0] === 'pipe');
  const out = [];
  for (let i = 0; i + 1 < pipes.length; i += 2) {
    const top = pipes[i][2];
    const bottom = pipes[i + 1][2];
    out.push({ k: i / 2 + 1, h: bottom - top, y: (top + bottom) / 2 });
  }
  return out;
}

test('gap height per pair from the scene: Squeeze shrinks 10 every 5, Heavy Load 5 every 10; the others hold 340', async () => {
  const { trialCourse: course, trialRunStart: begin } = await import('../src/trials.js');
  const { gapBounds } = await import('../src/logic.js');
  for (const id of ['squeeze', 'heavy_load', 'high_low', 'fast_food']) {
    const tr = trialById(id);
    const seen = pairsFrom(trialSpawner(id, { pairs: 70 }).got);
    const ref = course(tr, T);
    for (const p of seen) {
      assert.ok(Math.abs(p.h - tr.gap(p.k)) < 1e-9, `${id} pair ${p.k}: the gap Play built (${p.h})`);
      const cfg = { gameHeight: 1280, ceilingHeight: T.ceilingHeight, groundHeight: T.groundHeight, gapHeight: tr.gap(p.k), gapMargin: T.gapMargin };
      assert.ok(Math.abs(p.y - ref.gapY(begin(T).pipes + p.k, cfg)) < 1e-9, `${id} pair ${p.k}: the trial's centre`);
      const b = gapBounds(cfg);
      assert.ok(p.y >= b.minY && p.y <= b.maxY);
    }
  }
  const sq = pairsFrom(trialSpawner('squeeze', { pairs: 11 }).got);
  assert.deepEqual([sq[0].h, sq[4].h, sq[5].h, sq[10].h].map(Math.round), [340, 340, 330, 320]);
});

test('High Road, Low Road from the scene: odd pairs high, even pairs low, every attempt the same', () => {
  const a = pairsFrom(trialSpawner('high_low', { pairs: 30 }).got);
  const b = pairsFrom(trialSpawner('high_low', { pairs: 30 }).got);
  assert.deepEqual(a, b, 'the same course each attempt');
  for (const p of a) assert.equal(Math.sign(p.y - 640), p.k % 2 ? -1 : 1, `pair ${p.k}`);
});

test('speed from the scene: Fast Food at 420 from the start; Rush Hour +15 at every 10th pipe, pushed onto everything scrolling', () => {
  const ff = trialSpawner('fast_food').s;
  ff.showTrialCleared = ff.fadeBackground = () => {}; // 2.3c's popup and background step
  assert.equal(ff.diff.pipeSpeed, 420);
  ff.pipesPassed = 35 + 37;
  ff.onTrialPipe();
  assert.equal(ff.diff.pipeSpeed, 420, 'no escalation');
  const rh = trialSpawner('rush_hour').s;
  let pushed = 0;
  rh.applyScroll = () => (pushed += 1);
  rh.showTrialCleared = rh.fadeBackground = () => {};
  assert.equal(rh.diff.pipeSpeed, 300, 'below cruise at the start');
  for (let p = 1; p <= 9; p += 1) {
    rh.pipesPassed = 35 + p;
    rh.onTrialPipe();
  }
  assert.deepEqual([rh.diff.pipeSpeed, pushed], [300, 0], 'nothing moves before the 10th');
  rh.pipesPassed = 35 + 10;
  rh.onTrialPipe();
  assert.deepEqual([rh.diff.pipeSpeed, pushed], [315, 1], 'the 10th pipe: faster, and the world re-speeded (applyScroll)');
  rh.pipesPassed = 35 + 20;
  rh.onTrialPipe();
  assert.equal(rh.diff.pipeSpeed, 330);
  assert.equal(rh.diff.gapHeight, trialById('rush_hour').gap(1), 'the pass touches only the speed');
});

test('a pair spawned after a speed change scrolls at the new speed (spawnPipePair reads scrollSpeed from the diff)', () => {
  const { s, got } = trialSpawner('rush_hour');
  const speeds = [];
  s.pipes = { create: () => ({ ...absorb(), setVelocityX: (v) => speeds.push(v), setOrigin() { return this; }, setFlipY() { return this; }, setDisplaySize() { return this; }, setData() { return this; }, setTexture() { return this; }, frame: { width: 128, height: 1280 }, body: { setSize() {} } }) };
  s.applyScroll = () => {};
  s.pipesPassed = 35 + 10;
  s.onTrialPipe();
  s.spawnPipePair();
  assert.deepEqual(speeds, [-315, -315]);
  assert.ok(got.length >= 2);
});

// 1.5, rule families B: spacing (trial 5, and the speed-spaced 2 and 4), moving pairs (6), gravity and flap (7).

test('spacing from the scene: after pair k spawns, the cadence waits the trial\'s spacing(k) (Tailgate bunches; Rush Hour widens as it speeds up)', () => {
  for (const id of ['tailgate', 'rush_hour', 'fast_food', 'squeeze']) {
    const tr = trialById(id);
    const { s } = trialSpawner(id, { pairs: 0 });
    const seen = [];
    for (let k = 1; k <= 120; k += 1) {
      s.spawnPipePair();
      seen.push(s.diff.spacing);
      assert.equal(s.diff.spacing, tr.spacing(k), `${id} pair ${k}`);
    }
    if (id === 'tailgate') assert.deepEqual([seen[0], seen[4], seen[5], seen[119]], [412, 412, 400, tr.spacing(120)]);
  }
  const src = readFileSync(new URL('../src/scenes/Play.js', import.meta.url), 'utf8');
  assert.match(src, /const spacing = this\.pairSpacing\(\);\n      if \(this\.spawnHeldByFart\(\)\)/, 'the spawn cadence reads pairSpacing (a trial: the diff) each frame');
});

/** A pipe sprite that keeps what Play sets on it. */
function keepingPipe(log) {
  const data = {};
  const p = {
    data, frame: { width: 128, height: 1280 }, body: { setSize() {} },
    setOrigin() { return p; }, setFlipY() { return p; }, setDisplaySize() { return p; }, setVelocityX() { return p; },
    setTexture(key) { log.push(key); return p; },
    setData(k, v) { if (typeof k === 'object') Object.assign(data, k); else data[k] = v; return p; },
    getData(k) { return data[k]; },
  };
  return p;
}

test('moving pairs from the scene: every Peristalsis pair moves by its pair\'s swing and sweep, on the moving texture; no other trial\'s does', () => {
  const tr = trialById('peristalsis');
  const textures = [];
  const tops = [];
  const { s } = trialSpawner('peristalsis', { pairs: 0 });
  s.pipes = { create: () => { const p = keepingPipe(textures); tops.push(p); return p; } };
  for (let k = 1; k <= 40; k += 1) s.spawnPipePair();
  const moving = tops.filter((p) => p.data.move);
  assert.equal(moving.length, 40, 'one top pipe a pair carries the motion');
  for (const [i, p] of moving.entries()) {
    const k = i + 1;
    assert.equal(p.data.move.periodMs, tr.move(k, 640, { minY: 0, maxY: 2000 }, () => 0).periodMs, `pair ${k}'s sweep`);
    assert.ok(p.data.move.amp > 0 && p.data.gapH === tr.gap(k));
  }
  assert.equal(textures.filter((t) => t === 'pipe-moving').length, 80, 'both pipes of every pair');
  for (const id of ['high_low', 'tailgate', 'heavy_load']) {
    const still = trialSpawner(id, { pairs: 0 }).s;
    const kept = [];
    still.pipes = { create: () => { const p = keepingPipe([]); kept.push(p); return p; } };
    for (let k = 1; k <= 40; k += 1) still.spawnPipePair();
    assert.equal(kept.filter((p) => p.data.move).length, 0, `${id}: still pairs`);
  }
});

test('gravity and flap from the scene: Heavy Load falls at 1.3× and flaps at 1.15×, resume flaps too, and pairs keep the multipliers', () => {
  const { s, seen } = starter({ trialId: 'heavy_load' });
  s.start();
  assert.equal(seen.gravity, T.gravity * 1.3);
  Object.assign(s, { fieldW: 720, nextGapY: null, centreNextGap: false, superQStill: null, pipes: { create: () => absorb() }, items: absorb(), beans: absorb(), scrollSpeed: () => 325, skin: { twins: {}, fartFrames: [], snowCap: null, files: {} }, textures: { exists: () => false } });
  for (let k = 0; k < 15; k += 1) s.spawnPipePair();
  assert.deepEqual([s.diff.gravityMul, s.diff.flapMul], [1.3, 1.15], 'still heavy after fifteen pairs');
  const vys = [];
  Object.assign(s, { state: 'playing', time: { now: 1000 }, flapLockedUntil: 0, runStatsOn: false, poop: { setVelocityY: (v) => vys.push(v) } });
  s.doFlap({ internal: true });
  assert.ok(Math.abs(vys[0] - T.flapVelocity * 1.15) < 1e-9, 'the flap');
  const plain = starter({ trialId: 'tailgate' });
  plain.s.start();
  assert.equal(plain.seen.gravity, T.gravity, 'every other trial: normal gravity');
});

// ---- 2.3a: the home screen's 💪, the Advent button's exit, the TEST badge and the dev-host switch (Q8)

import { readyLayout } from '../src/logic.js';
import { trialsDevSwitch } from '../src/trials.js';

/** A ready Play with the 💪 button's parts as stubs that remember what they were told. */
function homeScene(reg = {}, fields = {}) {
  const seen = {};
  const stub = (name) => ({ setText(v) { seen[`${name}Text`] = v; return this; }, setVisible(v) { seen[name] = v; return this; }, setPosition(x, y) { seen[`${name}At`] = [x, y]; return this; } });
  const s = playScene({
    match: null, launching: false, state: 'ready', locale: 'en', readyUiShown: true, registry: registry(reg), save: { id: P, name: 'Tester', top: [] },
    col: { x: 0, width: 720 }, readyBoxes: readyLayout(720, 1280, T),
    trialStore: createTrialStore(fakeStorage()), trialsBtn: stub('btn'), trialsGlyph: stub('glyph'), trialsCount: stub('count'), testBadge: null,
    launch() { this.launching = true; },
    ...fields,
  });
  return { s, seen };
}

test('2.3a: the 💪 shows from trialsOpen on the decorations\' day (test mode\'s Pretend date), with "x/7" from the store; hidden before it, in a match and with the ready UI off', () => {
  const { s, seen } = homeScene({ testMode: true, testPretendDay: '2027-01-01' });
  s.refreshTrialsButton('2027-01-01');
  assert.deepEqual([seen.btn, seen.glyph, seen.count, seen.countText, s.trialsShown], [true, true, true, '0/7', true], 'test mode counts no ✓');
  s.refreshTrialsButton('2026-12-30');
  assert.deepEqual([seen.btn, seen.count, s.trialsShown], [false, false, false], 'before 1 Jan');
  s.refreshTrialsButton(null);
  assert.equal(s.trialsShown, false, 'a match');
  s.readyUiShown = false;
  s.refreshTrialsButton('2027-01-01');
  assert.equal(seen.btn, false, 'a run');
  const own = homeScene();
  for (const id of ['high_low', 'squeeze']) own.s.trialStore.record(P, { id, rev: 1, pipes: 30, goal: 25, day: '2027-01-02' });
  own.s.refreshTrialsButton('2027-01-15');
  assert.equal(own.seen.countText, '2/7', 'outside test mode: the player\'s ✓ count');
});

test('2.3a: the TEST badge moves under the 💪\'s halo while it shows (Q7), clear of the 🌞\'s, and keeps its old place otherwise', () => {
  const at = {};
  const badge = { setVisible() { return this; }, setText() { return this; }, setPosition(x, y) { at.x = x; at.y = y; return this; } };
  const { s } = homeScene({ testMode: true, testPretendDay: '2027-01-01' }, { testBadge: badge, isTestMode: () => true });
  s.trialsShown = true;
  s.refreshTestBadge();
  const b = s.readyBoxes.trials;
  const halo = b.width / 2 + T.readyPromptGlowPx;
  assert.ok(at.y - 17 > b.y + halo, 'below the 💪\'s halo (34 px text)');
  assert.ok(at.y + 17 < s.readyBoxes.title.y - 40, 'above the title');
  assert.equal(at.x, 24);
  s.trialsShown = false;
  s.refreshTestBadge();
  assert.deepEqual([at.x, at.y], [24, 56], 'before 1 Jan: where it was');
});

test('2.3a (Q8): ?trials=open opens Trials early only on a dev host (localHost), never on the public site', () => {
  assert.equal(trialsDevSwitch('?trials=open', 'localhost'), true);
  assert.equal(trialsDevSwitch('?trials=open&perf', '192.168.1.20'), true, 'the LAN address');
  assert.equal(trialsDevSwitch('?trials=open', 'sielerjm.github.io'), false, 'the public site');
  assert.equal(trialsDevSwitch('?trials=1', 'localhost'), false);
  assert.equal(trialsDevSwitch('', 'localhost'), false);
  assert.equal(trialsDevSwitch(undefined, undefined), false);
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(main, /if \(trialsDevSwitch\(globalThis\.location\?\.search, globalThis\.location\?\.hostname\)\) game\.registry\.set\('trialsDevOpen', true\)/, 'main.js sets the flag only through the switch');
});

test('2.3a (Q8): the dev flag opens both gates before the date, startTrial and the home 💪; without it (any public host) both stay shut', () => {
  const early = { testMode: true, testPretendDay: '2026-12-30' };
  const shut = homeScene(early);
  assert.equal(shut.s.trialsOpenNow(), false);
  assert.equal(shut.s.startTrial({ id: 'squeeze' }), false, 'startTrial before 1 Jan');
  shut.s.refreshTrialsButton('2026-12-30');
  assert.equal(shut.s.trialsShown, false, 'home gate before 1 Jan');
  const dev = homeScene({ ...early, trialsDevOpen: true });
  assert.equal(dev.s.trialsOpenNow(), true);
  dev.s.refreshTrialsButton('2026-12-30');
  assert.equal(dev.s.trialsShown, true, 'home gate open on a dev host');
  assert.equal(dev.s.startTrial({ id: 'squeeze' }), true, 'startTrial open on a dev host');
});

test('2.3b: Play.trialsView is trialRows over this player\'s store and 🏆 progress (named or not, test mode), and the board is null until 4.3 wires it', async () => {
  const { s } = homeScene();
  s.trialStore.record(P, { id: 'squeeze', rev: 1, pipes: 31, goal: 25, day: '2027-01-02' });
  const v = s.trialsView();
  assert.deepEqual([v.test, v.named, v.cleared, v.total, v.open, v.fresh], [false, true, 1, 7, 0, false], 'no level cleared: none open, no glow');
  assert.deepEqual(v.rows.find((r) => r.id === 'squeeze'), { id: 'squeeze', n: 3, tier: 1, goal: 25, locked: true, needs: { level: 1 }, cleared: true, best: 31, place: null });
  s.save.top = [{ score: 50, toilet: false, level: 2 }];
  assert.deepEqual([s.trialsView().open, s.trialsView().rows[3].locked, s.trialsView().rows[4].locked], [4, false, true], 'level 1 cleared: trials 1 to 3, and the Squeeze ✓ opens trial 4 (the unlock chain)');
  const t = homeScene({ testMode: true }).s.trialsView();
  assert.equal(t.test, true);
  assert.ok(t.rows.every((r) => !r.locked));
  assert.equal(homeScene({}, { save: { id: P } }).s.trialsView().named, false, 'no username yet');
  s.fetchTrialRows = async () => null; // no network: the live trial_board answers once its schema is applied
  assert.equal(await s.trialBoard('squeeze'), null);
});

// ---- 2.3c: the run's HUD, the ✓ popup, the background's step, the purse rows, and what Over is handed

test('2.3c: the HUD line in the level bar\'s place: "💪 3 · Squeeze", then "· Best 41" once the player has a best on this rev; zh names too', () => {
  const said = {};
  const hud = { setScale() { return this; }, setText(v) { said.text = v; return this; }, setVisible(v) { said.visible = v; return this; }, width: 300 };
  const s = playScene({ locale: 'en', trial: { id: 'squeeze', rev: 1, playerId: P }, trialStore: createTrialStore(fakeStorage()), dailyHud: hud, col: { x: 0, width: 720 } });
  s.refreshTrialHud();
  assert.deepEqual(said, { text: '\u{1F4AA} 3 · Squeeze', visible: true });
  s.trialStore.record(P, { id: 'squeeze', rev: 1, pipes: 41, goal: 25, day: '2027-01-02' });
  s.refreshTrialHud();
  assert.equal(said.text, '\u{1F4AA} 3 · Squeeze · Best 41');
  s.locale = 'zh-Hans';
  s.trial = { id: 'heavy_load', rev: 1, playerId: null };
  s.refreshTrialHud();
  assert.equal(said.text, '\u{1F4AA} 7 · 负重', 'a practice run has no best to show');
});

test('2.3c: at the goal the ✓ popup plays once, the run goes on; the background steps a colour every goal (25) pipes', () => {
  const calls = [];
  const s = playScene({
    trial: { id: 'squeeze', rev: 1, goal: 25, startPipes: 35, reached: false }, level: 3, diff: trialDiff(trialById('squeeze'), 1, 0), pipesPassed: 35,
    applyScroll() {}, showTrialCleared: () => calls.push('cleared'), fadeBackground: (lv) => calls.push(['bg', lv]),
  });
  for (let k = 1; k <= 51; k += 1) {
    s.pipesPassed = 35 + k;
    s.onTrialPipe();
  }
  assert.deepEqual(calls, ['cleared', ['bg', 4], ['bg', 5]], 'one popup at 25; colours at 25 and 50');
  assert.equal(s.trial.reached, true);
});

test('2.3c: a trial shows no coin or bean rows (test mode\'s ×∞ beans included); other runs keep them', () => {
  const rows = (runIsTrial) => {
    const seen = {};
    const row = (k) => ({ setVisible(v) { seen[k] = v; return this; }, setY() { return this; }, setText() { return this; } });
    const s = playScene({ runIsTrial, effects: { beans: () => Infinity }, purseCoins: () => 7, coinIcon: row('coin'), coinText: row('coinText'), beanIcon: row('bean'), beanText: row('beanText'), giftIcon: null });
    s.refreshInventory();
    return [seen.coin, seen.bean];
  };
  assert.deepEqual(rows(true), [false, false]);
  assert.deepEqual(rows(false), [true, true]);
});

test('2.3c: Over is handed the trial: its id, number and rev, the store\'s best and ✓, the place known so far and the run\'s sync (4.3)', () => {
  const launched = [];
  const s = playScene({
    match: null, runIsTrial: true, runIsTest: false, runIsDaily: false, runIsEducation: false, score: 31, toilet: false, level: 3, pipesPassed: 66, collected: {}, runBadges: [],
    trial: { id: 'squeeze', rev: 1, goal: 25, startPipes: 35, reached: true }, trialResult: { pipes: 31, best: 31, newBest: true, cleared: true, newCleared: true }, trialPlaces: null,
    time: { delayedCall: (_ms, fn) => fn() }, physics: { pause() {} }, scene: { launch: (k, d) => launched.push([k, d]) },
  });
  s.showOver();
  const [key, data] = launched[0];
  assert.equal(key, 'Over');
  assert.deepEqual(data.trial, { id: 'squeeze', n: 3, rev: 1, sync: null, best: 31, newBest: true, cleared: true, newCleared: true, place: null });
  assert.equal(data.pipes, 31);
  s.runIsTrial = false;
  s.trial = null;
  launched.length = 0;
  s.showOver();
  assert.equal(launched[0][1].trial, null, 'any other run: no trial');
});

// ---- plan 72 and the unlock chain (0.41.2): 🏆 level 1 cleared opens three trials, each ✓ one more; the 💪 glows for a new one; the overlay marks it seen

/** A career store stand-in: totals for one player, the badges unlocked. */
const career = (totals = {}, unlocked = {}) => ({ totals: (pid) => (pid === P ? totals : {}), unlocked: () => unlocked });

test('plan 72: trialProgress takes the largest maxLevel and wins of the career totals, the kept player_stats single (this id only) and the top list, and the win badge', () => {
  const { s } = homeScene({}, { careerStore: career({ maxLevel: 3, wins: 0 }), save: { id: P, name: 'Tester', top: [{ score: 9, level: 5 }, null] } });
  assert.deepEqual(s.trialProgress(), { maxLevel: 5, wins: 0, winBadge: false });
  s.trialSingle = { id: P, single: { maxLevel: 6, wins: 1 } };
  assert.deepEqual(s.trialProgress(), { maxLevel: 6, wins: 1, winBadge: false });
  s.trialSingle = { id: Q, single: { maxLevel: 7, wins: 9 } };
  assert.deepEqual(s.trialProgress(), { maxLevel: 5, wins: 0, winBadge: false }, 'another player\'s read never counts');
  s.careerStore = career({}, { win_game: '2026-12-01' });
  assert.equal(s.trialProgress().winBadge, true);
  assert.deepEqual(homeScene({}, { save: null }).s.trialProgress(), { maxLevel: 0, wins: 0, winBadge: false }, 'no save, no store: nothing');
});

test('plan 72: the seen store keeps a count per player (\'\' with none), reads junk as 0, and clears', () => {
  const st = createTrialsSeenStore(fakeStorage());
  assert.equal(st.get(P), 0);
  st.set(P, 3);
  st.set(null, 1);
  assert.deepEqual([st.get(P), st.get(null), st.get(Q)], [3, 1, 0]);
  st.set(P, -2);
  st.set(P, 'x');
  assert.equal(st.get(P), 3, 'a bad count is ignored');
  st.clear();
  assert.equal(st.get(P), 0);
  const junk = fakeStorage();
  junk.setItem(LEADERBOARD.trialsSeenKey, '[1,2]');
  assert.equal(createTrialsSeenStore(junk).get(P), 0);
});

test('plan 72: the 💪 glows while more trials are open than this player last saw, stops once the overlay marks them seen; never in test mode, never while hidden', () => {
  const halo = {};
  const mk = (reg, fields = {}) => homeScene(reg, { trialsHalo: { setVisible(v) { halo.on = v; return this; } }, trialsSeenStore: createTrialsSeenStore(fakeStorage()), careerStore: career({ maxLevel: 4 }), ...fields });
  const { s } = mk({ trialsDevOpen: true });
  s.refreshTrialsButton('2026-12-16');
  assert.equal(s.trialsShown, true);
  assert.equal(halo.on, true, 'three open, none seen');
  assert.equal(s.trialsView().fresh, true);
  assert.equal(s.trialsView().firstVisit, true, 'nothing seen yet: the first visit (D5)');
  s.markTrialsSeen();
  assert.equal(s.trialsSeenStore.get(P), 3);
  assert.equal(halo.on, false, 'marking seen refreshes the button');
  s.careerStore = career({ maxLevel: 7, wins: 1 });
  s.refreshTrialsButton('2026-12-16');
  assert.equal(halo.on, false, 'a higher 🏆 level or a win opens nothing more: no glow (the unlock chain)');
  s.trialStore.record(P, { id: 'fast_food', rev: 1, pipes: 25, goal: 25, day: '2027-01-02' });
  s.refreshTrialsButton('2026-12-16');
  assert.equal(halo.on, true, 'a ✓ opens trial 4: the 💪 glows');
  assert.equal(s.trialsView().firstVisit, false, 'seen before: not a first visit');
  s.markTrialsSeen();
  assert.equal(s.trialsSeenStore.get(P), 4);
  assert.equal(halo.on, false);
  s.refreshTrialsButton('2026-12-16');
  s.readyUiShown = false;
  s.refreshTrialsButton('2026-12-16');
  assert.equal(halo.on, false, 'hidden with the button');
  const t = mk({ testMode: true, testPretendDay: '2027-01-01' });
  t.s.refreshTrialsButton('2027-01-01');
  assert.equal(halo.on, false, 'test mode: all open, no glow');
  t.s.markTrialsSeen();
  assert.equal(t.s.trialsSeenStore.get(P), 0, 'a practice visit marks nothing seen');
  const back = mk({ trialsDevOpen: true });
  back.s.trialsSeenStore.set(P, 7);
  back.s.markTrialsSeen();
  assert.equal(back.s.trialsSeenStore.get(P), 7, 'the seen mark never goes down (a ✓ from another device not synced yet; end review)');
  const none = mk({ trialsDevOpen: true }, { careerStore: career({}) });
  none.s.refreshTrialsButton('2026-12-16');
  assert.equal(halo.on, false, 'no level cleared: nothing to glow for');
});

test('the unlock chain: startTrial refuses trial 4 until a ✓, whatever the 🏆 level; then it starts', () => {
  const { s } = homeScene({ trialsDevOpen: true }, { careerStore: career({ maxLevel: 7, wins: 1 }) });
  assert.equal(s.startTrial({ id: 'rush_hour' }), false, 'a win and level 7: trial 4 still locked');
  assert.equal(s.launching, false);
  s.trialStore.record(P, { id: 'high_low', rev: 1, pipes: 26, goal: 25, day: '2027-01-02' });
  assert.equal(s.startTrial({ id: 'rush_hour' }), true, 'one ✓: trial 4 opens');
  const fresh = homeScene({ trialsDevOpen: true }, { careerStore: career({ maxLevel: 1 }) });
  fresh.s.trialStore.record(P, { id: 'high_low', rev: 1, pipes: 30, goal: 25, day: '2027-01-02' });
  assert.equal(fresh.s.startTrial({ id: 'high_low' }), false, 'level 1 not cleared: even a ✓ opens nothing');
});

test('plan 72: pullTrialPlaces keeps player_stats single for its id and refreshes the 💪; signing out drops it with the places', async () => {
  let refreshed = 0;
  const { s } = homeScene({ trialsDevOpen: true }, { fetchTrialStats: async () => ({ trial: [], single: { maxLevel: 3, wins: 0 } }), refreshTrialsButton() { refreshed += 1; } });
  await s.pullTrialPlaces(P);
  assert.deepEqual(s.trialSingle, { id: P, single: { maxLevel: 3, wins: 0 } });
  assert.equal(refreshed, 1);
  const src = readFileSync(new URL('../src/scenes/Play.js', import.meta.url), 'utf8');
  assert.match(src, /this\.trialPlaces = null;\s*\n\s*this\.trialSingle = null;/, 'dropped beside trialPlaces');
});

test('plan 72: the Trials overlay marks the trials seen when it opens, opens on the newest when the 💪 was glowing (not on a first visit), and shows a locked row\'s own hint', () => {
  const src = readFileSync(new URL('../src/scenes/Trials.js', import.meta.url), 'utf8');
  assert.match(src, /markTrialsSeen\?\.\(\)/);
  assert.match(src, /v\.fresh/);
  assert.match(src, /v\.firstVisit/);
  assert.doesNotMatch(src, /trialsUnlockOut/);
  assert.match(src, /trialsUnlockLevel/);
  assert.match(src, /trialsUnlockNext/);
  assert.match(src, /trialsUnlockMore/);
  assert.doesNotMatch(src, /trialsLockedHint/);
});

/** The Trials overlay on stubs: just what select() and unlockHint read; the hint and the Play button record what they show. */
async function trialsOverlay(view, locale = 'en') {
  const { Trials } = await import('../src/scenes/Trials.js');
  const o = Object.create(Trials.prototype);
  const shown = { lock: null, lockOn: null, button: null };
  const reg = registry();
  Object.assign(o, {
    view, locale, registry: reg, boardGen: 0,
    rowObjs: view.rows.map(() => ({ bg: absorb() })),
    dName: absorb(), dRule: absorb(), dGoal: absorb(), dMine: absorb(),
    showMine() {}, showBoard() {}, showPlace() {},
    scene: { get: () => ({ trialBoard: async () => null }) },
    sys: { isActive: () => false },
    button: { setText() { return this; }, setVisible(v) { shown.button = v; return this; } },
    buttonZone: { setVisible() { return this; } },
    lockText: { setText(s) { shown.lock = s; return this; }, setVisible(v) { shown.lockOn = v; return this; } },
  });
  return { o, shown, reg };
}

test('the unlock chain (D1): a locked row shows its own hint where Play would be: "Clear level 1" before level 1 is cleared (every row), then how many more ✓ it needs; an open row shows Play and no hint; zh too', async () => {
  const view = trialRows({ progress: { maxLevel: 2, wins: 0 }, cleared: { squeeze: '2027-01-02' } }); // level 1 cleared, one ✓: trials 1 to 4 open
  const { o, shown } = await trialsOverlay(view);
  o.select(0);
  assert.deepEqual(shown, { lock: '', lockOn: false, button: true }, 'trial 1: open');
  o.select(3);
  assert.deepEqual(shown, { lock: '', lockOn: false, button: true }, 'trial 4: opened by the ✓');
  o.select(4);
  assert.deepEqual(shown, { lock: t('en', 'trialsUnlockNext'), lockOn: true, button: false }, 'trial 5: one more ✓');
  assert.equal(shown.lock, 'Clear 1 more trial to unlock this trial');
  o.select(6);
  assert.deepEqual(shown, { lock: 'Clear 3 more trials to unlock this trial', lockOn: true, button: false }, 'trial 7: three more');
  const zh = await trialsOverlay(view, 'zh-Hans');
  zh.o.select(5);
  assert.equal(zh.shown.lock, t('zh-Hans', 'trialsUnlockMore').replace('{k}', '2'));
  assert.ok(zh.shown.lock.includes('2') && !zh.shown.lock.includes('{k}'));
  zh.o.select(4);
  assert.equal(zh.shown.lock, t('zh-Hans', 'trialsUnlockNext'));
  // The overlay's own first row (create() calls firstRow): a first visit opens on trial 1, a later glow on the newest (D5).
  const glowing = { ...trialRows({ progress: { maxLevel: 2, wins: 0 } }), fresh: true };
  const first = await trialsOverlay({ ...glowing, firstVisit: true });
  first.reg.set('trialsSel', 4);
  assert.equal(first.o.firstRow(first.o.view), 0, 'first visit: trial 1, even with a locked row remembered');
  const later = await trialsOverlay({ ...glowing, firstVisit: false });
  assert.equal(later.o.firstRow(later.o.view), 2, 'a later glow: the newest open trial');
  const none = await trialsOverlay(trialRows({ progress: { maxLevel: 1, wins: 0 }, cleared: { high_low: '2027-01-02' } }));
  none.o.select(0);
  assert.deepEqual(none.shown, { lock: 'Clear level 1 to unlock this trial', lockOn: true, button: false }, 'level 1 not cleared: row 1 names level 1');
  none.o.select(4);
  assert.equal(none.shown.lock, 'Clear level 1 to unlock this trial', 'trial 5 too, never "more trials" with none open');
});

test('plan 72 (72.4, D5) with the unlock chain: the first visit opens on the first open trial without a ✓; a later glow on the newest open one; else the last chosen this page load', () => {
  const rows = (done = [], maxLevel = 2) => trialRows({ progress: { maxLevel, wins: 0 }, cleared: Object.fromEntries(done.map((id) => [id, '2027-01-01'])) }).rows;
  assert.equal(trialsFirstRow(rows(), { fresh: true, firstVisit: true }), 0, 'first visit (1 Jan, three open, none seen): trial 1, not Squeeze');
  assert.equal(trialsFirstRow(rows(), { fresh: true, firstVisit: true, remembered: 4 }), 0, 'a locked row tapped earlier this page load (before level 1) does not win over the first visit (end audit)');
  assert.equal(trialsFirstRow(rows(), { fresh: true }), 2, 'a later glow: the newest of three open');
  assert.equal(trialsFirstRow(rows(['fast_food']), { fresh: true, firstVisit: false }), 3, 'a ✓ opened trial 4: it opens there');
  assert.equal(trialsFirstRow(rows(), { fresh: true, remembered: 0 }), 2, 'the glow wins over the remembered row');
  assert.equal(trialsFirstRow(rows(), { fresh: false, remembered: 1 }), 1, 'no glow: the row chosen this page load');
  assert.equal(trialsFirstRow(rows(), { fresh: false, remembered: 9 }), 0, 'a remembered row that is gone falls back');
  assert.equal(trialsFirstRow(rows(['high_low']), { fresh: false }), 1, 'the first open one without a ✓');
  assert.equal(trialsFirstRow(rows([], 1), { fresh: true }), 0, 'nothing open: trial 1 (its hint names level 1)');
  assert.equal(trialsFirstRow(rows(['high_low', 'fast_food', 'squeeze', 'rush_hour'], 2), {}), 4, 'trials 1 to 4 cleared: the first open one without a ✓ is trial 5');
});
