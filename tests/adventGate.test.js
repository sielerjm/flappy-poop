// The run gate (plan 57, Stage 3, D4; Michael, 29 Nov: "play the daily dump about 5 times on average each day"). A
// December Daily run holds a gift at all with chance runChance (0.25) plus runMissChance (0.05) for each of the day's
// runs that ended without it, capped at 1; a run that holds one shows it from adventPairChance's pipe odds. The gate is
// folded into the run's one draw, so plan 54's Quality clock stays pure. A run that ends before pipe 5 adds no miss
// (his call at approval; no player text says so).
// A namespace import, so the file loads before adventRunChance exists and each test fails on its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TUNING as T } from '../src/config.js';
import * as logic from '../src/logic.js';
import { createAdventStore, createAdventQueue } from '../src/leaderboard.js';
import { fakeStorage, playScene, registry } from './support/scenes.js';

const P = T.advent.piece;
const { adventSpawnRoll, adventHidden, adventClock, adventClockShown, adventClockHidden, adventClockCaught, createRng } = logic;

/** adventRunChance, or a failed assertion (not a crash) while it does not exist. */
function gate(misses) {
  assert.equal(typeof logic.adventRunChance, 'function', 'adventRunChance is exported from src/logic.js');
  return logic.adventRunChance(misses, T);
}

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);

test('adventRunChance: 25 % for a day\'s first run, 5 % more for each run that ended without the piece, certain from 15 misses', () => {
  assert.equal(P.runChance, 0.25);
  assert.equal(P.runMissChance, 0.05);
  near(gate(0), 0.25, 1e-12, 'no miss');
  near(gate(1), 0.3, 1e-12, 'one miss');
  near(gate(4), 0.45, 1e-12, 'four misses');
  near(gate(14), 0.95, 1e-12, 'fourteen misses');
  assert.equal(gate(15), 1, 'capped at 1: the 16th run of a day holds a gift');
  assert.equal(gate(40), 1);
  assert.equal(gate(-3), gate(0), 'a negative miss count reads as none');
});

test('adventSpawnRoll with the gate: still one rng() call; a draw at or past the gate holds no gift (pair Infinity), one under it a finite pair', () => {
  for (const m of [0, 1, 5, 15]) {
    const g = gate(m);
    for (const u of [0, 0.001, 0.05, 0.2, 0.2499, 0.25, 0.3, 0.5, 0.9, 0.999999]) {
      let calls = 0;
      const r = adventSpawnRoll(m, () => ((calls += 1), u), T);
      assert.equal(calls, 1, `u ${u}, m ${m}: one rng() call a run`);
      assert.equal(r.keep, 1 - u);
      if (u >= g) {
        assert.equal(r.pair, Infinity, `u ${u}, m ${m}: past the gate ${g}, no gift this run`);
        assert.ok(r.keep <= 1 - g + 1e-12, 'a no-gift roll keeps at most 1 - g');
      } else {
        assert.ok(Number.isInteger(r.pair) && r.pair >= P.minPair, `u ${u}, m ${m}: a gifted roll shows from pipe 5 (${r.pair})`);
        assert.ok(r.keep > adventHidden(r.pair, m, T) - 1e-12 && r.keep <= adventHidden(r.pair - 1, m, T) + 1e-12, `u ${u}, m ${m}: keep in its pair's band`);
      }
    }
  }
});

test("adventHidden with the gate: 1 - g x the pipe odds' chance of an offer; it stops where the odds reach 1, so Infinity ends", () => {
  gate(0); // fail here, not in a loop that never ends, while the gate does not exist yet
  assert.equal(adventHidden(P.minPair - 1, 7, T), 1, 'nothing before pipe 5');
  near(adventHidden(5, 0, T), 1 - 0.25 * 0.03, 1e-12, 'through pipe 5, no miss');
  near(adventHidden(200, 0, T), 0.75, 1e-12, 'a very long run: only the gate keeps it hidden');
  for (const m of [0, 3, 15]) near(adventHidden(Infinity, m, T), 1 - gate(m), 1e-12, `Infinity at ${m} misses`);
  assert.equal(adventHidden(Infinity, 15, T), 0, 'certain gift, certain odds');
});

test('the model: a player who plays until the piece shows needs about 6.9 / 5.2 / 4.4 runs at a typical reach of 12 / 20 / 30 (runs under pipe 5 add no miss)', () => {
  // As the "pure odds" test in adventQuality.test.js: every run reaches a random pipe around `skill`; the piece is
  // caught the first time it shows; a run that passed 5 pipes or more and ended without it adds a miss.
  for (const [skill, want] of [[12, 6.9], [20, 5.2], [30, 4.4]]) {
    gate(0);
    const rng = createRng(5700 + skill);
    let total = 0;
    const days = 4000;
    for (let day = 0; day < days; day += 1) {
      let misses = 0;
      for (let run = 1; ; run += 1) {
        const roll = adventSpawnRoll(misses, rng, T);
        const reach = 1 + Math.floor(-Math.log(1 - rng()) * skill);
        if (roll.pair <= reach) {
          total += run;
          break;
        }
        if (reach >= P.missMinPipes) misses += 1;
      }
    }
    near(total / days, want, 0.4, `mean runs at reach ${skill}`);
  }
});

test('Quality still holds by construction with the gate: a no-gift run runs the clock on by 1 - g x the odds through its reach', () => {
  const g = gate(0);
  const c = adventClockHidden(adventClock(), { reach: 60, misses: 0 }, T);
  near(c.s, adventHidden(60, 0, T), 1e-12, 's x the hidden chance through the reach');
  near(c.s, 1 - g, 0.001, 'about 1 - g after a long gift-less run');
  const shown = adventClockShown(c, { keep: 0.9, pair: 6, today: true });
  assert.equal(adventClockCaught(shown, { today: true }).quality.q, Math.round(c.s * 0.9 * 10000));
});

// ---- Play's wiring, on stub scenes (tests/support/scenes.js), as in adventQuality.test.js.

const DAY = '2026-12-05';

const drawsOf = (draws) => {
  let i = 0;
  return () => draws[i++ % draws.length];
};

/** A Play stand-in on the 5 Dec Daily with pieces 1 to 4 found, so a roll's first draw always takes today's piece 5. */
function gateScene({ draws }) {
  const storage = fakeStorage();
  const store = createAdventStore(storage, 2026);
  store.merge([1, 2, 3, 4].map((k) => ({ piece: k, day: `2026-12-0${k}` })));
  return playScene({
    cache: { audio: { exists: () => false } },
    sound: { play() {} },
    registry: registry(),
    runIsTest: false,
    isTestMode: () => false,
    adventRng: drawsOf(draws),
    adventStores: new Map([[2026, store]]),
    adventQueue: createAdventQueue(storage),
    daily: { day: DAY, playerId: 'p1' },
    dailyRunDay: DAY,
    textures: { exists: () => true },
  });
}

/** One run from pipe `start`: pairs spawn to `reach`, the poop passes `pipes` of them; the piece is caught where it shows. */
function flyRun(s, { start = 0, reach, pipes = reach }) {
  s.pipesPassed = start;
  s.advent = s.rollAdvent({ day: DAY, level: 3 }, start);
  let shown = false;
  for (let n = start + 1; n <= start + reach; n += 1) {
    if (s.adventPairHere(n, false)) {
      shown = true;
      s.takeAdvent();
      break;
    }
  }
  s.pipesPassed = start + pipes;
  return { shown, outcome: s.adventOutcome() };
}

const storeOf = (s) => s.adventStores.get(2026);

test('Play: a run whose draw is past the gate never shows a piece, counts a miss once past pipe 5, and runs the clock on', () => {
  const g = gate(0);
  const s = gateScene({ draws: [0, 0.9] });
  const { shown, outcome } = flyRun(s, { start: 40, reach: 120 });
  assert.equal(s.advent.pair, Infinity, 'no gift this run');
  assert.equal(shown, false, 'never spawned, however far it flew');
  assert.deepEqual(outcome, { offered: true, found: null, late: false, status: { n: 4, tree: null } }, "Over's \"No gift this run\"");
  assert.equal(storeOf(s).misses(DAY), 1, 'a run with no gift is a miss');
  const c = storeOf(s).clock(DAY);
  near(c.s, adventHidden(120, 0, T), 1e-12, 's x the hidden chance through its reach');
  near(c.s, 1 - g, 1e-6, 'about 1 - g after a long run');
  assert.deepEqual([c.runs, c.pipes, c.held], [1, 120, null]);
  // The next run is rolled with that miss: its gate is 30 %.
  const next = s.rollAdvent({ day: DAY, level: 3 }, 0);
  assert.equal(next.misses, 1);
});

test('Play: a run that ends before pipe 5 adds no miss, gift or not (his call); one that passes pipe 5 does', () => {
  const short = gateScene({ draws: [0, 0.9] });
  flyRun(short, { reach: 6, pipes: P.missMinPipes - 1 });
  assert.equal(storeOf(short).misses(DAY), 0, 'four pipes: no miss');
  assert.equal(storeOf(short).clock(DAY).runs, 1, 'the clock still counts the run');
  // A gifted run whose piece would show at pipe 5: it dies at pipe 3 first.
  const gifted = gateScene({ draws: [0, 0] });
  const r = flyRun(gifted, { reach: 3 });
  assert.equal(r.shown, false);
  assert.equal(storeOf(gifted).misses(DAY), 0, 'a short run with a gift waiting: no miss either');
  // Exactly pipe 5: a miss.
  const five = gateScene({ draws: [0, 0.9] });
  flyRun(five, { start: 7, reach: 7, pipes: P.missMinPipes });
  assert.equal(storeOf(five).misses(DAY), 1, 'five pipes passed: a miss');
  // A caught piece is never a miss.
  const caught = gateScene({ draws: [0, 0] });
  assert.equal(flyRun(caught, { reach: 30 }).shown, true);
  assert.equal(storeOf(caught).misses(DAY), 0);
});

// ---- The sure 1 December gift (plan 57, D5; Michael, 29 Nov: "at pipe ten on the first day Dec 1st, no matter what. So
// people learn that it's possible to see the mystery box"; pair 9 since 1 Dec 2026 at level 4 storms over 10 to 13).
// Every 1 Dec run that rolls a piece shows it from pair firstDayPair, past the gate and the pipe odds, until piece 1 is
// caught; plainest Quality (keep 1, and a sure run that ends without it leaves the clock's s at 1).

/** adventSureRoll, or a failed assertion (not a crash) while it does not exist. */
function sureRoll(day) {
  assert.equal(typeof logic.adventSureRoll, 'function', 'adventSureRoll is exported from src/logic.js');
  return logic.adventSureRoll(day, T);
}

test('adventSureRoll: on 1 December (every year) the roll is pair firstDayPair (9) with keep 1 and sure; any other day null', () => {
  assert.equal(P.firstDayPair, 9, 'pair 9 (he asked for 10; 1 Dec 2026 at level 4 storms over 10 to 13)');
  for (const day of ['2026-12-01', '2027-12-01', '2030-12-01']) assert.deepEqual(sureRoll(day), { pair: 9, keep: 1, sure: true }, day);
  for (const day of ['2026-11-30', '2026-12-02', '2026-12-24', '2027-01-01', '2026-01-12', 'nope', null]) assert.equal(sureRoll(day), null, String(day));
});

test('adventClockHidden on a sure run: s stays (the piece was certain), the runs and pipes count as before', () => {
  assert.equal(typeof logic.adventSureRoll, 'function', 'adventSureRoll is exported from src/logic.js');
  const c = adventClockHidden({ s: 1, held: null, runs: 2, pipes: 11 }, { reach: 8, misses: 2, sure: true }, T);
  assert.deepEqual(c, { s: 1, held: null, runs: 3, pipes: 19 });
  const plain = adventClockHidden({ s: 1, held: null, runs: 2, pipes: 11 }, { reach: 8, misses: 2 }, T);
  near(plain.s, adventHidden(8, 2, T), 1e-12, 'a normal run still runs s on');
});

/** A Play stand-in on `day`'s Daily with the pieces before it found (on 1 Dec: nothing; piece 1 is the only one out). */
function dayScene({ day, draws = [0], test = false, reg = registry() }) {
  const storage = fakeStorage();
  const store = createAdventStore(storage, 2026);
  const date = Number(day.slice(8, 10));
  store.merge(Array.from({ length: date - 1 }, (_, i) => ({ piece: i + 1, day: `2026-12-${String(i + 1).padStart(2, '0')}` })));
  return playScene({
    cache: { audio: { exists: () => false } },
    sound: { play() {} },
    registry: reg,
    runIsTest: test,
    isTestMode: () => test,
    adventRng: drawsOf(draws),
    adventStores: new Map([[2026, store]]),
    adventQueue: createAdventQueue(storage),
    daily: test ? null : { day, playerId: 'SureGiftPlayer00000001' },
    dailyRunDay: day,
    textures: { exists: () => true },
  });
}

/** One run on `day` from pair 0: pairs 1 to `reach` spawn (`taken` slots are busy); caught where it shows unless `skip`. */
function dayRun(s, day, { reach, pipes = reach, skip = false, taken = [] }) {
  s.pipesPassed = 0;
  s.advent = s.rollAdvent({ day, level: 4 }, 0);
  let at = null;
  for (let n = 1; n <= reach; n += 1) {
    if (s.adventPairHere(n, taken.includes(n))) {
      at = n;
      if (!skip) s.takeAdvent();
      break;
    }
  }
  s.pipesPassed = pipes;
  return { at, roll: s.advent, outcome: s.adventOutcome() };
}

const FIRST = '2026-12-01';

test('Play on 1 Dec: every roll is pair 9 with keep 1 and sure, whatever the draw and the misses, with one rng() call fewer (the piece draw only)', () => {
  sureRoll(FIRST);
  for (const u of [0, 0.2, 0.25, 0.7, 0.999999]) {
    for (const misses of [0, 3, 20]) {
      const s = dayScene({ day: FIRST });
      for (let i = 0; i < misses; i += 1) s.adventStores.get(2026).addMiss(FIRST);
      let calls = 0;
      s.adventRng = () => ((calls += 1), u);
      const a = s.rollAdvent({ day: FIRST, level: 4 }, 30);
      assert.deepEqual(a, { piece: 1, day: FIRST, season: 2026, startN: 30, pair: 9, keep: 1, sure: true, misses, reach: 0, spawned: false, found: false }, `u ${u}, ${misses} misses`);
      assert.equal(calls, 1, `u ${u}: the piece draw only`);
    }
  }
  // 2 Dec: the normal gated roll, two draws (piece, then pair), and no sure field.
  const s = dayScene({ day: '2026-12-02' });
  let calls = 0;
  s.adventRng = () => ((calls += 1), 0.1);
  const a = s.rollAdvent({ day: '2026-12-02', level: 3 }, 0);
  assert.equal(calls, 2);
  assert.equal('sure' in a, false, "a normal day's roll has no sure field");
  assert.deepEqual({ pair: a.pair, keep: a.keep }, adventSpawnRoll(0, () => 0.1, T));
});

test('Play on 1 Dec: the gift shows at pair 9 (a taken slot pushes it to 10); a run that ends before it leaves s at 1; one that lets it go is a miss, and the next run shows it at 9 again', () => {
  sureRoll(FIRST);
  assert.equal(dayRun(dayScene({ day: FIRST, draws: [0.99] }), FIRST, { reach: 40 }).at, 9, 'pair 9, even on a draw past the gate');
  assert.equal(dayRun(dayScene({ day: FIRST }), FIRST, { reach: 40, taken: [9] }).at, 10, 'a busy slot at 9: pair 10');
  const s = dayScene({ day: FIRST, draws: [0.5] });
  const short = dayRun(s, FIRST, { reach: 8 });
  assert.equal(short.at, null, 'it ends at pair 8, before the gift');
  assert.equal(s.adventStores.get(2026).misses(FIRST), 1, 'past pipe 5: a miss as usual');
  assert.deepEqual(s.adventStores.get(2026).clock(FIRST), { s: 1, held: null, runs: 1, pipes: 8 }, 's held at 1; the run and its pipes counted');
  const letGo = dayRun(s, FIRST, { reach: 40, skip: true });
  assert.equal(letGo.at, 9);
  assert.equal(s.adventStores.get(2026).misses(FIRST), 2, 'seen and let go: a miss');
  assert.deepEqual(s.adventStores.get(2026).clock(FIRST).held, { q: 10000, run: 2, pipes: 16, today: true }, 'held at the plainest score on its first showing');
  assert.equal(dayRun(s, FIRST, { reach: 40 }).at, 9, 'the next 1 Dec run: pair 9 again');
});

test('Play on 1 Dec: the catch stores q 10000, its run and pipes counting the short sure runs before it; then nothing is left to roll', () => {
  sureRoll(FIRST);
  const s = dayScene({ day: FIRST, draws: [0.3] });
  dayRun(s, FIRST, { reach: 3 }); // dies at pipe 3: no miss
  dayRun(s, FIRST, { reach: 8 }); // ends at pair 8: a miss
  const caught = dayRun(s, FIRST, { reach: 30 });
  assert.equal(caught.at, 9);
  assert.equal(caught.outcome.found, 1);
  const store = s.adventStores.get(2026);
  assert.deepEqual(store.found(), { 1: FIRST });
  assert.deepEqual(store.quality(), { 1: { q: 10000, run: 3, pipes: 3 + 8 + 8 } }, 'the plainest score; run 3, after 11 pipes of short runs and 8 before its pair');
  assert.deepEqual(s.adventQueue.load().map((e) => [e.piece, e.day]), [[1, FIRST]], 'queued for the board');
  assert.equal(s.rollAdvent({ day: FIRST, level: 4 }, 0), null, 'piece 1 caught: nothing left on 1 Dec');
});

test('Play: a Pretend 1 Dec practice Daily does the same in the sandbox, the real record untouched', () => {
  sureRoll(FIRST);
  const reg = registry();
  const s = dayScene({ day: FIRST, draws: [0.95], test: true, reg });
  const real = s.adventStores.get(2026);
  const r = dayRun(s, FIRST, { reach: 20 });
  assert.equal(r.roll.sure, true);
  assert.equal(r.at, 9);
  const box = reg.get('adventSandbox').get(2026);
  assert.deepEqual(box.found(), { 1: FIRST });
  assert.deepEqual(box.quality(), { 1: { q: 10000, run: 1, pipes: 8 } });
  assert.deepEqual(real.found(), {}, 'the real record as it was');
  assert.deepEqual(s.adventQueue.load(), [], 'nothing queued');
});

// ---- 1 Dec at level 4 (plan 57, D7) and the sure gift's pair: the D7 audit's course model (29 Nov), as Play's
// spawnPipePair takes a band slot in a Daily: a bean or a band item (fiber, a box, a coin) on the pair, or a storm over it
// (starting there or at the next pair). A Daily arms no kernel, its guaranteed first box is a level 3 pair, and the
// challenge bubble is 📚's, so none of those can take a slot at level 4.
function daySlots(day, level, upTo = 20) {
  const course = logic.createCourse(logic.dailySeed(day), T, { shared: true });
  const begin = logic.dailyRunStart(level, T);
  const startN = begin.pipes;
  const mysteryPair = course.mysteryPair();
  const starts = [];
  let beanSpawned = begin.beanSpawned;
  const out = [];
  for (let n = startN + 1; n <= startN + upTo; n += 1) {
    const kind = course.item(n, { score: n, hazards: logic.hazardsAllowed(n, T), mystery: logic.mysteryRolls(n, mysteryPair) });
    const bean = course.bean(n, { score: n, spawnedThisRun: beanSpawned, holding: false });
    if (bean) beanSpawned = true;
    if (logic.stormStartsHere(course.storm(n), n, starts.at(-1) ?? null, startN, T, null)) starts.push(n);
    const stormy = logic.stormCovers(starts, n, T) || logic.stormStartsHere(course.storm(n + 1), n + 1, starts.at(-1) ?? null, startN, T, null);
    out.push({ pair: n - startN, taken: Boolean(bean) || logic.BAND_ITEMS.includes(kind), stormy });
  }
  return out;
}

test("1 Dec 2026's Daily at its level 4 (D7): from firstDayPair the first free, calm slot is pair 9 itself; a storm covers 10 to 13", () => {
  const day = '2026-12-01';
  assert.equal(logic.dailyLevel(day, T), 4, '1 Dec is level 4');
  const slots = daySlots(day, logic.dailyLevel(day, T));
  const free = slots.find((x) => x.pair >= P.firstDayPair && !x.taken && !x.stormy);
  assert.equal(free?.pair, 9, 'the sure gift shows at pair 9');
  assert.deepEqual(slots.filter((x) => x.pair >= 9 && x.pair <= 14 && x.stormy).map((x) => x.pair), [10, 11, 12, 13], 'why 9 and not 10');
});
