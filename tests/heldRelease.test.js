// Plan 77 (AUD-270): a score post held for want of its run (require_run on and the run not stored yet: one lost or
// rate-limited submit_runs, then a successful post) goes onto its board (🏆, 🌞 Daily, 💪 trial) when the matching
// unheld run is stored, as if the run had come first: submit_runs ends with release_runless_holds. The posts and runs go
// through the game's real calls (src/leaderboard.js) against db/schema.sql in PGlite (tests/support/postgrest.js); the
// owner's calls (hold_run, release_run) and the checks run as the owner. What stays held: a post an owner hold matched
// (its run_id set), a post no stored unheld run matches (board, score, level, 🚽, day, trial or rev), a post whose run was
// refused, and a first post whose name another player now shows under (D4; tried again at each sync, so it goes once the
// name is free, and a rename made while posts wait stands). A hold that cannot be applied leaves the
// runs stored and the call answered as ever, and the player's other holds still go. The audit's own repro (v270) runs
// through the game's queues: the first submit_runs lost, the post sent and held, the run sent at the next sync.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { playScene, fakeStorage, registry } from './support/scenes.js';
import { freshDb, installPostgrest, pinServerDay, asAnon, id, OFF_SEASON_DAY } from './support/postgrest.js';
import { LEADERBOARD, TUNING as T } from '../src/config.js';
import { createRunStats } from '../src/runStats.js';
import {
  submitScore, submitDailyScore, submitTrialScore, submitRuns, fetchDailyBoard, fetchTrialBoard,
  createRunQueue, createTrialQueue, createTrialStore, createSubmitStore, createDailyQueue,
} from '../src/leaderboard.js';

const timeoutMs = LEADERBOARD.timeoutMs;
LEADERBOARD.timeoutMs = 150;
after(() => (LEADERBOARD.timeoutMs = timeoutMs));

/** A database as live: require_run on (since 22 Nov), the server's day pinned. */
async function liveDb(day = OFF_SEASON_DAY) {
  const db = await freshDb();
  await db.query('select public.admin_set_require_run(true)');
  await pinServerDay(db, day);
  return db;
}

/** Each test on its own database, with the game's requests pointed at it. */
async function withDb(day, body) {
  const db = await liveDb(day);
  const net = installPostgrest(db);
  try {
    await body(db, net);
  } finally {
    net.restore();
  }
}

/** The 5 s paces (submit_runs, every board's post) out of the way: every stored time a minute earlier. */
async function rewind(db) {
  await db.exec(`
    update public.run_log set received_at = received_at - interval '1 minute';
    update public.scores set updated_at = updated_at - interval '1 minute';
    update public.held_scores set posted_at = posted_at - interval '1 minute';
    update public.daily_scores set submitted_at = submitted_at - interval '1 minute';
    update public.trial_scores set posted_at = posted_at - interval '1 minute', updated_at = updated_at - interval '1 minute';`);
}

/** A run row as the server takes it (run_row_problem): ended a second ago, `length_ms` long (a minute by default). */
function run(tag, o) {
  const length = o.length_ms ?? 60000;
  const end = Date.now() - 1000;
  return { run_id: id(tag), session: 'sessionHR77', toilet: false, won: false, version: '0.43.0', paused_ms: 0, ...o, started_at: end - length, ended_at: end, length_ms: length };
}
const single = (tag, score, level, pipes, o = {}) => run(tag, { mode: 'single', score, level, data: { pipes }, ...o });
const race = (tag, score, level, pipes) => run(tag, { mode: 'race', score, level, data: { pipes } });
const daily = (tag, day, score, level) => run(tag, { mode: 'daily', day, score, level, data: { pipes: score } });
const trial = (tag, name, pipes) => run(tag, { mode: 'trial', trial: name, trial_rev: 1, score: pipes, level: T.trials.level, data: { pipes }, length_ms: 5000 + 1300 * pipes });

/** A run stored without its call (a submit_runs that raced the post: neither transaction saw the other's row). */
function storeRunAside(db, p, tag, o) {
  const r = { mode: 'single', trial: null, trial_rev: null, ...o };
  return db.query(
    `insert into public.run_log (player_id, run_id, session, mode, trial, trial_rev, score, level, toilet, version, data, received_at)
     values ($1, $2, 'sessionHR77', $3, $4, $5, $6, $7, false, '0.43.0', $8::jsonb, now() - interval '1 minute')`,
    [p, id(tag), r.mode, r.trial, r.trial_rev, r.score, r.level, JSON.stringify({ pipes: r.score })]
  );
}

/** Every insert or update of this player's 🏆 rows raises (a hold that cannot be applied). */
function failScoresFor(db, p) {
  return db.exec(`
    create function public.test_fail_scores() returns trigger language plpgsql as $f$
    begin
      if new.player_id = '${p}' then raise exception 'forced by the test'; end if;
      return new;
    end $f$;
    create trigger test_fail_scores before insert or update on public.scores for each row execute function public.test_fail_scores();`);
}

const rows = async (db, sql, params = []) => (await db.query(sql, params)).rows;
const holds = (db, p) =>
  rows(db, 'select board, name, score, released_at is not null as released, run_id from public.held_scores where player_id = $1 order by id', [p]);
const best = (db, p, toilet = false) => rows(db, 'select name, score, level from public.scores where player_id = $1 and toilet = $2', [p, toilet]);
const steps = (db, p) => rows(db, 'select score, level, run_id from public.score_steps where player_id = $1 order by score', [p]);
const runCount = async (db, p) => (await rows(db, 'select count(*)::int as n from public.run_log where player_id = $1', [p]))[0].n;
const dailyLevel = async (db, day) => (await rows(db, 'select public.daily_level($1::date) as l', [day]))[0].l;
/** The 🏆 board as the given player sees it (null: anyone else). */
const top = async (db, caller = null) => (await asAnon(db, 'select name, score, toilet, level from public.score_board($1, 100, 0)', [caller])).rows;
const dailyNames = async (day) => (await fetchDailyBoard(null, day)).map((r) => [r.name, r.score]);
const answer = (net, fn) => net.log.filter((c) => c.fn === fn).at(-1).text;
const post = (p, name, score, level, toilet = false) => submitScore({ playerId: p, name, score, toilet, level });

// ---------------------------------------------------------------------------------------------------------------
// Released: red on the schema before plan 77 (0.43.0, 016483c).

test('🏆 a first post held for want of its run goes onto the board when the run arrives, with its step', () =>
  withDb(OFF_SEASON_DAY, async (db) => {
    const p = id('HRs1');
    assert.deepEqual(await post(p, 'Flaky', 10, 1), { ok: true }, 'the game sees ok and drops the post');
    assert.deepEqual(await best(db, p), [], 'held: no row yet');
    assert.equal(await submitRuns(p, [single('HRs1R', 10, 1, 10)]), 'ok');
    assert.deepEqual(await best(db, p), [{ name: 'Flaky', score: 10, level: 1 }]);
    assert.deepEqual(await holds(db, p), [{ board: 'scores', name: 'Flaky', score: 10, released: true, run_id: id('HRs1R') }]);
    assert.deepEqual(await steps(db, p), [{ score: 10, level: 1, run_id: id('HRs1R') }]);
    assert.deepEqual(await top(db), [{ name: 'Flaky', score: 10, toilet: false, level: 1 }], 'others see it');
  }));

test('🏆 a held post above a lower best raises the row when its run arrives', () =>
  withDb(OFF_SEASON_DAY, async (db) => {
    const p = id('HRs2');
    assert.equal(await submitRuns(p, [single('HRs2A', 10, 1, 10)]), 'ok');
    assert.deepEqual(await post(p, 'Flaky', 10, 1), { ok: true });
    await rewind(db);
    assert.deepEqual(await post(p, 'Flaky', 25, 2), { ok: true });
    assert.deepEqual(await best(db, p), [{ name: 'Flaky', score: 10, level: 1 }], 'held: the row stays at 10');
    await rewind(db);
    assert.equal(await submitRuns(p, [single('HRs2B', 25, 2, 20)]), 'ok');
    assert.deepEqual(await best(db, p), [{ name: 'Flaky', score: 25, level: 2 }]);
    assert.deepEqual(await steps(db, p), [{ score: 10, level: 1, run_id: id('HRs2A') }, { score: 25, level: 2, run_id: id('HRs2B') }]);
    assert.deepEqual(await holds(db, p), [{ board: 'scores', name: 'Flaky', score: 25, released: true, run_id: id('HRs2B') }]);
  }));

test('🌞 December: a held post goes onto the day when its run arrives; a later run of a lower held post keeps the higher row', () =>
  withDb('2026-12-10', async (db, net) => {
    const p = id('HRd1');
    const day = '2026-12-10';
    const lv = await dailyLevel(db, day);
    const entry = (score) => ({ day, playerId: p, level: lv, score, pipes: score, name: 'Flaky' });
    assert.equal(await submitDailyScore(entry(12)), 'ok');
    assert.equal(answer(net, 'submit_daily_score'), '"kept"', 'held in December: answered kept');
    assert.deepEqual(await dailyNames(day), []);
    assert.equal(await submitRuns(p, [daily('HRd1A', day, 12, lv)]), 'ok');
    assert.deepEqual(await dailyNames(day), [['Flaky', 12]]);
    // 15 held over the 12; then 20 with its run first; then 15's run: December keeps the higher, 20.
    await rewind(db);
    assert.equal(await submitDailyScore(entry(15)), 'ok');
    assert.equal(answer(net, 'submit_daily_score'), '"kept"');
    await rewind(db);
    assert.equal(await submitRuns(p, [daily('HRd1C', day, 20, lv)]), 'ok');
    await rewind(db);
    assert.equal(await submitDailyScore(entry(20)), 'ok');
    assert.equal(answer(net, 'submit_daily_score'), '"ok"');
    await rewind(db);
    assert.equal(await submitRuns(p, [daily('HRd1B', day, 15, lv)]), 'ok');
    assert.deepEqual(await dailyNames(day), [['Flaky', 20]]);
    assert.deepEqual((await holds(db, p)).map((h) => [h.score, h.released, h.run_id]), [[12, true, id('HRd1A')], [15, true, id('HRd1B')]]);
  }));

test("🌞 off-season: a held first post goes onto the day when its run arrives; the day's later 'duplicate' stays out", () =>
  withDb(OFF_SEASON_DAY, async (db, net) => {
    const p = id('HRd2');
    const day = OFF_SEASON_DAY;
    const lv = await dailyLevel(db, day);
    const entry = (score) => ({ day, playerId: p, level: lv, score, pipes: score, name: 'Flaky' });
    assert.equal(await submitDailyScore(entry(15)), 'ok');
    assert.equal(answer(net, 'submit_daily_score'), '"ok"', 'held off-season: answered as stored');
    await rewind(db);
    assert.equal(await submitRuns(p, [daily('HRd2B', day, 30, lv)]), 'ok');
    assert.equal(await submitDailyScore(entry(30)), 'ok');
    assert.equal(answer(net, 'submit_daily_score'), '"duplicate"', 'the held first post is the day');
    await rewind(db);
    assert.equal(await submitRuns(p, [daily('HRd2A', day, 15, lv)]), 'ok');
    assert.deepEqual(await dailyNames(day), [['Flaky', 15]], 'the first post stays');
    assert.deepEqual(await holds(db, p), [{ board: 'daily', name: 'Flaky', score: 15, released: true, run_id: id('HRd2A') }]);
  }));

test('💪 a held trial post goes onto its board when its run arrives', () =>
  withDb('2027-01-01', async (db) => {
    const p = id('HRt1');
    assert.equal(await submitTrialScore({ playerId: p, trial: 'squeeze', rev: 1, pipes: 30, name: 'Flaky' }), 'kept', 'held: answered kept');
    assert.deepEqual(await fetchTrialBoard(null, 'squeeze'), []);
    assert.equal(await submitRuns(p, [trial('HRt1R', 'squeeze', 30)]), 'ok');
    assert.deepEqual(await fetchTrialBoard(null, 'squeeze'), [{ rank: 1, name: 'Flaky', pipes: 30, me: false, total: 1 }]);
    assert.deepEqual(await holds(db, p), [{ board: 'trial', name: 'Flaky', score: 30, released: true, run_id: id('HRt1R') }]);
  }));

test('a post and its run that raced (neither saw the other) is released by the next submit_runs', () =>
  withDb(OFF_SEASON_DAY, async (db) => {
    const p = id('HRr1');
    assert.deepEqual(await post(p, 'Flaky', 10, 1), { ok: true });
    await storeRunAside(db, p, 'HRr1R', { score: 10, level: 1 });
    assert.equal((await holds(db, p))[0].released, false, 'nothing swept it yet');
    assert.equal(await submitRuns(p, [single('HRr1X', 3, 1, 3)]), 'ok', 'the next sync, with another run');
    assert.deepEqual(await best(db, p), [{ name: 'Flaky', score: 10, level: 1 }]);
    assert.deepEqual(await holds(db, p), [{ board: 'scores', name: 'Flaky', score: 10, released: true, run_id: id('HRr1R') }]);
  }));

test('D4: a released post takes the name the player shows on that board now, even when its held name is now another player\'s', () =>
  withDb(OFF_SEASON_DAY, async (db) => {
    const p = id('HRn1');
    const q = id('HRn1Q');
    assert.deepEqual(await post(p, 'Zedra', 10, 1), { ok: true }, 'held, as Zedra');
    await rewind(db);
    assert.equal(await submitRuns(p, [single('HRn1T', 8, 1, 8, { toilet: true })]), 'ok');
    assert.deepEqual(await post(p, 'Yanni', 8, 1, true), { ok: true }, 'a 🚽 row, now as Yanni');
    await rewind(db);
    assert.equal(await submitRuns(q, [single('HRn1Q', 12, 1, 10)]), 'ok');
    assert.deepEqual(await post(q, 'Zedra', 12, 1), { ok: true }, 'a held name blocks nobody');
    await rewind(db);
    assert.equal(await submitRuns(p, [single('HRn1R', 10, 1, 10)]), 'ok');
    assert.deepEqual(await best(db, p), [{ name: 'Yanni', score: 10, level: 1 }]);
    assert.deepEqual(await best(db, q), [{ name: 'Zedra', score: 12, level: 1 }], "the other player's row is untouched");
  }));

test("one hold that cannot be applied does not stop the player's other holds", () =>
  withDb('2027-01-01', async (db) => {
    const p = id('HRf1');
    assert.deepEqual(await post(p, 'Flaky', 10, 1), { ok: true });
    await rewind(db);
    assert.equal(await submitTrialScore({ playerId: p, trial: 'squeeze', rev: 1, pipes: 30, name: 'Flaky' }), 'kept');
    await failScoresFor(db, p);
    await rewind(db);
    assert.equal(await submitRuns(p, [single('HRf1A', 10, 1, 10), trial('HRf1B', 'squeeze', 30)]), 'ok');
    assert.equal(await runCount(db, p), 2, 'both runs stored');
    assert.deepEqual((await holds(db, p)).map((h) => [h.board, h.released]), [['scores', false], ['trial', true]]);
    assert.deepEqual(await fetchTrialBoard(null, 'squeeze'), [{ rank: 1, name: 'Flaky', pipes: 30, me: false, total: 1 }]);
  }));

test('D4 with release_run: a post it left held for its name goes on at the player\'s next sync once the name is free', () =>
  withDb(OFF_SEASON_DAY, async (db) => {
    const p = id('HRn3');
    const q = id('HRn3Q');
    assert.equal(await submitRuns(p, [single('HRn3R', 20, 2, 20)]), 'ok');
    assert.deepEqual(await post(p, 'Zedra', 20, 2), { ok: true });
    assert.equal((await rows(db, 'select public.hold_run($1, $2) as r', [p, id('HRn3R')]))[0].r, true, 'the owner holds the run: the row leaves the board');
    await rewind(db);
    assert.equal(await submitRuns(q, [single('HRn3Q', 12, 1, 10)]), 'ok');
    assert.deepEqual(await post(q, 'Zedra', 12, 1), { ok: true }, 'another player takes the name meanwhile');
    assert.equal((await rows(db, 'select public.release_run($1, $2) as r', [p, id('HRn3R')]))[0].r, true, 'the run is released');
    assert.deepEqual((await holds(db, p)).map((h) => [h.name, h.released]), [['Zedra', false]], 'the post stays held: its name is taken');
    await rewind(db);
    assert.deepEqual(await post(q, 'Quill', 12, 1), { ok: true }, 'the other player renames: the name is free');
    await rewind(db);
    assert.equal(await submitRuns(p, [single('HRn3X', 3, 1, 3)]), 'ok', "the player's next sync");
    assert.deepEqual(await best(db, p), [{ name: 'Zedra', score: 20, level: 2 }]);
    assert.deepEqual(await holds(db, p), [{ board: 'scores', name: 'Zedra', score: 20, released: true, run_id: id('HRn3R') }]);
  }));

test('a rename made while posts wait stands: the first row takes the name of the latest held post', () =>
  withDb(OFF_SEASON_DAY, async (db) => {
    const p = id('HRn4');
    assert.deepEqual(await post(p, 'Olda', 5, 1), { ok: true });
    await rewind(db);
    assert.deepEqual(await post(p, 'Newa', 10, 1), { ok: true });
    assert.deepEqual(await top(db, p), [{ name: 'Newa', score: 10, toilet: false, level: 1 }], 'their own view before');
    await rewind(db);
    assert.equal(await submitRuns(p, [single('HRn4A', 5, 1, 5), single('HRn4B', 10, 1, 10)]), 'ok');
    assert.deepEqual(await best(db, p), [{ name: 'Newa', score: 10, level: 1 }]);
    assert.deepEqual((await holds(db, p)).map((h) => [h.name, h.released]), [['Olda', true], ['Newa', true]]);
  }));

/** One lost submit_runs (a dropped uplink): the request never reaches the server. */
function loseFirstRunSend() {
  const through = globalThis.fetch;
  let lost = 0;
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith('/rpc/submit_runs') && lost++ === 0) throw new TypeError('Failed to fetch');
    return through(url, init);
  };
  return () => (globalThis.fetch = through);
}

test("💪 through the game's queues (the audit's repro): the run's send lost once, the post held; the next sync's run puts it on the board", () =>
  withDb('2027-01-01', async () => {
    const restore = loseFirstRunSend();
    try {
      const p = id('HRq1');
      const s = fakeStorage();
      const scene = playScene({
        save: { id: p, name: 'Flaky', top: [] }, registry: registry(), runQueue: createRunQueue(s), trialQueue: createTrialQueue(s),
        trialStore: createTrialStore(s), submitStore: createSubmitStore(s), dailyQueue: createDailyQueue(s), trialsOpenNow: () => true, match: null,
      });
      scene.runQueue.add({ playerId: p, row: trial('HRq1R', 'squeeze', 30) });
      scene.trialQueue.addBetter({ playerId: p, trial: 'squeeze', rev: 1, pipes: 30, name: 'Flaky' });
      await scene.drainRuns();
      await scene.drainTrial(); // sync 1: the run's send is lost; the post goes and is held
      await scene.drainRuns();
      await scene.drainTrial(); // sync 2: the run goes
      assert.deepEqual(await fetchTrialBoard(null, 'squeeze'), [{ rank: 1, name: 'Flaky', pipes: 30, me: false, total: 1 }]);
    } finally {
      restore();
    }
  }));

test("🏆 through the game's queues (the audit's repro): the run's send lost once, the post held and dropped as ok; the next sync's run makes the row", () =>
  withDb(OFF_SEASON_DAY, async (db) => {
    const restore = loseFirstRunSend();
    try {
      const p = id('HRq2');
      const s = fakeStorage();
      const scene = playScene({ save: { id: p, name: 'Flakey', top: [] }, registry: registry(), runQueue: createRunQueue(s), submitStore: createSubmitStore(s), dailyQueue: createDailyQueue(s), match: null });
      const st = createRunStats();
      const now = performance.now();
      st.begin({ runId: id('HRq2R'), session: 'sessionAB12', mode: 'single', day: null, toilet: false, level: 1, version: '0.43.0', now: now - 30_000, wall: Date.now() - 30_000 });
      for (let i = 0; i < 10; i += 1) st.pipe();
      scene.runQueue.add({ playerId: p, row: st.end({ now, wall: Date.now() - 1000, score: 10, level: 1 }) });
      await scene.drainRuns(); // sync 1: lost, so the post is not kept back and goes at once (Play.js)
      assert.deepEqual(await submitScore({ playerId: p, name: 'Flakey', score: 10, toilet: false, level: 1 }), { ok: true }, 'held, answered as ok');
      await scene.drainRuns(); // sync 2: the run goes
      assert.deepEqual(await best(db, p), [{ name: 'Flakey', score: 10, level: 1 }]);
    } finally {
      restore();
    }
  }));

// ---------------------------------------------------------------------------------------------------------------
// Stays as it is: green on the schema before plan 77 too.

test("an owner-held run's post (run_id set) stays held, even when an unheld run of the same content arrives", () =>
  withDb(OFF_SEASON_DAY, async (db) => {
    const p = id('HRo1');
    assert.equal(await submitRuns(p, [single('HRo1A', 20, 2, 20)]), 'ok');
    assert.equal((await rows(db, 'select public.hold_run($1, $2) as r', [p, id('HRo1A')]))[0].r, true);
    await rewind(db);
    assert.deepEqual(await post(p, 'Flaky', 20, 2), { ok: true });
    assert.deepEqual(await holds(db, p), [{ board: 'scores', name: 'Flaky', score: 20, released: false, run_id: id('HRo1A') }]);
    await rewind(db);
    assert.equal(await submitRuns(p, [single('HRo1B', 20, 2, 20)]), 'ok');
    assert.deepEqual(await holds(db, p), [{ board: 'scores', name: 'Flaky', score: 20, released: false, run_id: id('HRo1A') }]);
    assert.deepEqual(await best(db, p), []);
  }));

test('🏆 a run of another score, level, 🚽 or board releases nothing', () =>
  withDb(OFF_SEASON_DAY, async (db) => {
    const p = id('HRm1');
    const lv = await dailyLevel(db, OFF_SEASON_DAY);
    assert.deepEqual(await post(p, 'Flaky', 20, 2), { ok: true });
    await rewind(db);
    const runs = [single('HRm1A', 21, 2, 20), single('HRm1B', 20, 1, 10), single('HRm1C', 20, 2, 20, { toilet: true }), daily('HRm1D', OFF_SEASON_DAY, 20, lv), race('HRm1E', 20, 2, 20)];
    assert.equal(await submitRuns(p, runs), 'ok');
    assert.equal(await runCount(db, p), 5, 'every run stored');
    assert.deepEqual(await holds(db, p), [{ board: 'scores', name: 'Flaky', score: 20, released: false, run_id: null }]);
    assert.deepEqual([await best(db, p), await best(db, p, true)], [[], []]);
  }));

test('🌞 a run of another day, score or board releases nothing', () =>
  withDb(OFF_SEASON_DAY, async (db) => {
    const p = id('HRm2');
    const day = OFF_SEASON_DAY;
    const prev = '2026-11-19';
    const lv = await dailyLevel(db, day);
    assert.equal(await submitDailyScore({ day, playerId: p, level: lv, score: 15, pipes: 15, name: 'Flaky' }), 'ok');
    await rewind(db);
    const runs = [daily('HRm2A', prev, 15, await dailyLevel(db, prev)), daily('HRm2B', day, 14, lv), single('HRm2C', 15, 2, 20)];
    assert.equal(await submitRuns(p, runs), 'ok');
    assert.equal(await runCount(db, p), 3);
    assert.deepEqual((await holds(db, p)).map((h) => [h.board, h.score, h.released]), [['daily', 15, false]]);
    assert.deepEqual(await rows(db, 'select score from public.daily_scores where player_id = $1', [p]), []);
  }));

test('💪 a run of another trial, pipes or rev releases nothing', () =>
  withDb('2027-01-01', async (db) => {
    const p = id('HRm3');
    assert.equal(await submitTrialScore({ playerId: p, trial: 'squeeze', rev: 1, pipes: 30, name: 'Flaky' }), 'kept');
    await rewind(db);
    assert.equal(await submitRuns(p, [trial('HRm3A', 'fast_food', 30), trial('HRm3B', 'squeeze', 29)]), 'ok');
    // A run of another rev of the same trial: stored aside (no rev 2 in the catalog yet), then the next sync.
    await storeRunAside(db, p, 'HRm3C', { mode: 'trial', trial: 'squeeze', trial_rev: 2, score: 30, level: T.trials.level });
    await rewind(db);
    assert.equal(await submitRuns(p, [single('HRm3D', 3, 1, 3)]), 'ok');
    assert.equal(await runCount(db, p), 4);
    assert.deepEqual((await holds(db, p)).map((h) => [h.board, h.score, h.released]), [['trial', 30, false]]);
    assert.deepEqual(await rows(db, 'select pipes from public.trial_scores where player_id = $1', [p]), []);
  }));

test('the same run sent twice releases its post at most once', () =>
  withDb(OFF_SEASON_DAY, async (db) => {
    const p = id('HRw1');
    assert.deepEqual(await post(p, 'Flaky', 10, 1), { ok: true });
    await rewind(db);
    assert.equal(await submitRuns(p, [single('HRw1R', 10, 1, 10)]), 'ok');
    await rewind(db);
    assert.equal(await submitRuns(p, [single('HRw1R', 10, 1, 10)]), 'ok', 'a resend after a lost answer');
    assert.equal(await runCount(db, p), 1);
    const released = (await holds(db, p)).filter((h) => h.released);
    const st = await steps(db, p);
    assert.ok(released.length <= 1 && st.length === released.length, `one release and one step at most: ${JSON.stringify({ released, st })}`);
    assert.ok((await best(db, p)).every((r) => r.score === 10));
  }));

test("a hidden player's released 🏆 row stays hidden from everyone but them", () =>
  withDb(OFF_SEASON_DAY, async (db) => {
    const p = id('HRh1');
    assert.deepEqual(await post(p, 'Flaky', 10, 1), { ok: true });
    await db.query(
      `insert into public.player_meta (player_id, hidden_at, hidden_note) values ($1, now(), 'test')
       on conflict (player_id) do update set hidden_at = now(), hidden_note = 'test'`,
      [p]
    );
    await rewind(db);
    assert.equal(await submitRuns(p, [single('HRh1R', 10, 1, 10)]), 'ok');
    assert.deepEqual(await top(db), [], 'nobody else sees it');
    assert.deepEqual(await top(db, p), [{ name: 'Flaky', score: 10, toilet: false, level: 1 }], 'they see their own best');
    assert.ok((await rows(db, 'select hidden from public.scores where player_id = $1', [p])).every((r) => r.hidden));
  }));

test('a run that run_row_problem refuses releases nothing', () =>
  withDb(OFF_SEASON_DAY, async (db) => {
    const p = id('HRj1');
    assert.deepEqual(await post(p, 'Flaky', 10, 1), { ok: true });
    await rewind(db);
    assert.equal(await submitRuns(p, [single('HRj1R', 10, 1, 10, { length_ms: 500 })]), 'ok', 'the answer never depends on the rows');
    assert.equal(await runCount(db, p), 0);
    assert.deepEqual(await rows(db, 'select reason, n from public.run_rejects'), [{ reason: 'pace', n: 1 }]);
    assert.deepEqual((await holds(db, p)).map((h) => h.released), [false]);
    assert.deepEqual(await best(db, p), []);
  }));

test('a hold that cannot be applied leaves the runs stored and the call answered', () =>
  withDb(OFF_SEASON_DAY, async (db) => {
    const p = id('HRf2');
    assert.deepEqual(await post(p, 'Flaky', 10, 1), { ok: true });
    await failScoresFor(db, p);
    await rewind(db);
    assert.equal(await submitRuns(p, [single('HRf2R', 10, 1, 10)]), 'ok');
    assert.equal(await runCount(db, p), 1, 'the run is stored');
    assert.deepEqual((await holds(db, p)).map((h) => h.released), [false]);
    assert.deepEqual(await best(db, p), []);
  }));

test('D4: a first post whose held name another player now shows under stays held', () =>
  withDb(OFF_SEASON_DAY, async (db) => {
    const p = id('HRn2');
    const q = id('HRn2Q');
    assert.deepEqual(await post(p, 'Zedra', 10, 1), { ok: true });
    await rewind(db);
    assert.equal(await submitRuns(q, [single('HRn2Q', 12, 1, 10)]), 'ok');
    assert.deepEqual(await post(q, 'Zedra', 12, 1), { ok: true }, 'a held name blocks nobody');
    await rewind(db);
    assert.equal(await submitRuns(p, [single('HRn2R', 10, 1, 10)]), 'ok');
    assert.deepEqual((await holds(db, p)).map((h) => [h.name, h.released]), [['Zedra', false]]);
    assert.deepEqual(await best(db, p), []);
    assert.deepEqual(await top(db), [{ name: 'Zedra', score: 12, toilet: false, level: 1 }], "only the other player's row");
  }));

test('release_run on an owner-held run puts its best back as before, with the run on the held row', () =>
  withDb(OFF_SEASON_DAY, async (db) => {
    const p = id('HRo2');
    assert.equal(await submitRuns(p, [single('HRo2R', 20, 2, 20)]), 'ok');
    assert.deepEqual(await post(p, 'Flaky', 20, 2), { ok: true });
    assert.equal((await rows(db, 'select public.hold_run($1, $2) as r', [p, id('HRo2R')]))[0].r, true);
    assert.deepEqual(await best(db, p), [], 'held by the owner');
    assert.deepEqual(await holds(db, p), [{ board: 'scores', name: 'Flaky', score: 20, released: false, run_id: id('HRo2R') }]);
    assert.equal((await rows(db, 'select public.release_run($1, $2) as r', [p, id('HRo2R')]))[0].r, true);
    assert.deepEqual(await best(db, p), [{ name: 'Flaky', score: 20, level: 2 }]);
    assert.deepEqual(await holds(db, p), [{ board: 'scores', name: 'Flaky', score: 20, released: true, run_id: id('HRo2R') }]);
  }));
