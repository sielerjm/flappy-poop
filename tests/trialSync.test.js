// 💪 Trials' sync (plan 33, 4.1): the game's real calls against db/schema.sql through the PostgREST stand-in, on the
// server's launch day (pinServerDay('2027-01-01'); require_run on, as live): the run row first, then the post; 'kept'
// drops the queued post, 'not_open' keeps it; 'too soon' keeps it, so two trials' queued bests go 5 s apart; the board,
// the player's bests and their profile read back; the bests pull into the store. And Q12 (answered 3 Dec, the
// default): a sign-in with another player's code carries none of this device's unposted trial records.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { playScene, fakeStorage, registry } from './support/scenes.js';
import { freshDb, installPostgrest, pinServerDay, id } from './support/postgrest.js';
import { LEADERBOARD, TUNING as T } from '../src/config.js';
import { createRunQueue, createTrialQueue, createTrialStore, createSubmitStore, createDailyQueue, fetchTrialBoard, fetchTrialBests, fetchPlayerStats } from '../src/leaderboard.js';

const timeoutMs = LEADERBOARD.timeoutMs;
LEADERBOARD.timeoutMs = 150;
after(() => (LEADERBOARD.timeoutMs = timeoutMs));

/** A trial run's row as the server takes it (3.2; the game's own summary arrives in 4.2): score = its pipes, its trial's pace. */
function trialRow(tag, trial, pipes) {
  const lengthMs = 5000 + 1300 * pipes;
  const end = Date.now() - 1000;
  return {
    run_id: id(tag), session: 'sessionAB12', mode: 'trial', trial, trial_rev: 1, score: pipes, level: T.trials.level, toilet: false, won: false,
    started_at: end - lengthMs, ended_at: end, length_ms: lengthMs, paused_ms: 0, version: '0.40.0', data: { pipes, flaps: 3 * pipes },
  };
}

/** A Play with the stores the trial sync reads, on one storage. */
function syncScene(save, storage = fakeStorage(), fields = {}) {
  return playScene({
    save, registry: registry(), runQueue: createRunQueue(storage), trialQueue: createTrialQueue(storage), trialStore: createTrialStore(storage),
    submitStore: createSubmitStore(storage), dailyQueue: createDailyQueue(storage), trialsOpenNow: () => true, match: null, ...fields,
  });
}

const posts = (net) => net.log.filter((c) => c.fn === 'submit_trial_score');

test("end to end at 2027-01-01: the run row goes first, then the post; 'not_open' keeps it, 'kept' drops it; 'too soon' keeps it, so two trials' queued bests go 5 s apart; the board, the bests and the profile read back", async () => {
  const db = await freshDb();
  await db.query('select public.admin_set_require_run(true)'); // as live since 22 Nov: a post needs its run first
  await pinServerDay(db, '2026-12-31');
  const net = installPostgrest(db);
  try {
    const P = id('TsyP');
    const scene = syncScene({ id: P, name: 'Trier', top: [] });
    const pinned = { pinned: (q) => scene.runBehindUnposted(q) };
    // A Squeeze run of 30, as endRun leaves it: its row in the run queue, its best in the trial queue.
    scene.runQueue.add({ playerId: P, row: trialRow('TsyR1', 'squeeze', 30) }, pinned);
    scene.trialQueue.addBetter({ playerId: P, trial: 'squeeze', rev: 1, pipes: 30, name: 'Trier' });
    assert.equal(scene.runBehindUnposted(scene.runQueue.load()[0]), true, 'its run is pinned while its best waits');
    await scene.drainTrial();
    assert.equal(posts(net).length, 0, 'the post waits while its run is still queued (postWaits)');
    await scene.drainRuns();
    assert.deepEqual(scene.runQueue.load(), [], 'the run row is stored');
    // 31 Dec: the server is not open yet; the post stays queued.
    await scene.drainTrial();
    assert.equal(posts(net).at(-1).text, '"not_open"');
    assert.equal(scene.trialQueue.outcome(`${P}:squeeze:1`), 'queued');
    assert.equal((await db.query('select count(*)::int as n from public.trial_scores')).rows[0].n, 0, 'nothing written');
    // 1 Jan: it lands on the board.
    await pinServerDay(db, '2027-01-01');
    await scene.drainTrial();
    assert.equal(posts(net).at(-1).text, '"ok"');
    assert.deepEqual(scene.trialQueue.load(), []);
    assert.equal(scene.trialQueue.outcome(`${P}:squeeze:1`), 'sent');
    assert.deepEqual((await db.query('select player_id, trial, rev, name, pipes from public.trial_scores')).rows, [{ player_id: P, trial: 'squeeze', rev: 1, name: 'Trier', pipes: 30 }]);
    // A lower best (a stale entry) raises nothing: 'kept', and the queue drops it.
    scene.trialQueue.add({ playerId: P, trial: 'squeeze', rev: 1, pipes: 12, name: 'Trier' });
    await scene.drainTrial();
    assert.equal(posts(net).at(-1).text, '"kept"');
    assert.deepEqual(scene.trialQueue.load(), []);
    // Two trials' bests at once, their runs sent first: the second is too soon after the first (any trial, 5 s).
    await db.query("update public.run_log set received_at = received_at - interval '6 seconds'");
    await db.query("update public.trial_scores set posted_at = posted_at - interval '6 seconds', updated_at = updated_at - interval '6 seconds'");
    scene.runQueue.add({ playerId: P, row: trialRow('TsyR2', 'tailgate', 15) }, pinned);
    scene.runQueue.add({ playerId: P, row: trialRow('TsyR3', 'high_low', 12) }, pinned);
    scene.trialQueue.addBetter({ playerId: P, trial: 'tailgate', rev: 1, pipes: 15, name: 'Trier' });
    scene.trialQueue.addBetter({ playerId: P, trial: 'high_low', rev: 1, pipes: 12, name: 'Trier' });
    await scene.drainRuns();
    await scene.drainTrial();
    assert.deepEqual(posts(net).slice(-2).map((c) => [c.body.p_trial, c.status]), [['tailgate', 200], ['high_low', 400]]);
    assert.match(posts(net).at(-1).text, /too soon/);
    assert.deepEqual(scene.trialQueue.load().map((e) => e.trial), ['high_low'], "'too soon' keeps it");
    await scene.drainTrial();
    assert.match(posts(net).at(-1).text, /too soon/, 'a sync inside the 5 s keeps it again');
    await db.query("update public.trial_scores set posted_at = posted_at - interval '5 seconds', updated_at = updated_at - interval '5 seconds'"); // 5 s on
    await scene.drainTrial();
    assert.equal(posts(net).at(-1).text, '"ok"');
    assert.deepEqual(scene.trialQueue.load(), []);
    assert.deepEqual((await db.query('select reason from public.run_rejects')).rows, [], 'every run row was taken');
    assert.equal((await db.query('select count(*)::int as n from public.held_scores')).rows[0].n, 0, 'no post was held: each had its run');
    // The reads the overlay, the sync and the profile use (4.3 wires them).
    assert.deepEqual(await fetchTrialBoard(P, 'squeeze'), [{ rank: 1, name: 'Trier', pipes: 30, me: true, total: 1 }]);
    assert.deepEqual(await fetchTrialBoard(null, 'tailgate'), [{ rank: 1, name: 'Trier', pipes: 15, me: false, total: 1 }]);
    assert.deepEqual(await fetchTrialBests(P), [{ id: 'high_low', rev: 1, best: 12 }, { id: 'squeeze', rev: 1, best: 30 }, { id: 'tailgate', rev: 1, best: 15 }]);
    const profile = await fetchPlayerStats({ name: 'Trier' });
    assert.deepEqual(profile.trial.map((r) => r.id), T.trials.list.map((tr) => tr.id).filter((t) => ['high_low', 'squeeze', 'tailgate'].includes(t)), 'the trials flown, in catalog order (trialProfileRows fills the rest)');
    assert.deepEqual(profile.trial.find((r) => r.id === 'squeeze'), { id: 'squeeze', best: 30, place: 1, maxPipes: 30 });
  } finally {
    net.restore();
  }
});

test("the bests pull: once a page load and player, while Trials are open, the board's bests raise this device's (✓ at the goal); another player's answer is not filed (plan 33, 4.1)", async () => {
  const db = await freshDb();
  await pinServerDay(db, '2027-01-01');
  const P = id('TpullP');
  await db.query("insert into public.trial_scores (player_id, trial, rev, name, pipes) values ($1, 'squeeze', 1, 'Puller', 30), ($1, 'tailgate', 1, 'Puller', 9)", [P]);
  const net = installPostgrest(db);
  try {
    const shut = syncScene({ id: P, name: 'Puller', top: [] }, fakeStorage(), { trialsOpenNow: () => false });
    await shut.pullTrialBests(P);
    assert.equal(net.log.length, 0, 'December: no call (the board holds nothing yet)');
    const scene = syncScene({ id: P, name: 'Puller', top: [] }); // a second device: nothing stored here
    scene.trialStore.record(P, { id: 'tailgate', rev: 1, pipes: 11, goal: 25, day: '2027-01-01' });
    await scene.pullTrialBests(P);
    assert.deepEqual([scene.trialStore.best(P, 'squeeze', 1), scene.trialStore.best(P, 'tailgate', 1)], [30, 11], 'larger only');
    assert.equal(Boolean(scene.trialStore.cleared(P).squeeze), true, '30 ≥ the goal: ✓');
    assert.equal(Boolean(scene.trialStore.cleared(P).tailgate), false);
    await scene.pullTrialBests(P);
    assert.equal(net.log.filter((c) => c.fn === 'trial_bests').length, 1, 'once a page load and player');
    const offline = syncScene({ id: P, name: 'Puller', top: [] });
    net.hang(({ fn }) => fn === 'trial_bests');
    await offline.pullTrialBests(P);
    net.hang(null);
    assert.equal(offline.trialStore.best(P, 'squeeze', 1), 0, 'no answer: nothing filed');
    await offline.pullTrialBests(P);
    assert.equal(offline.trialStore.best(P, 'squeeze', 1), 30, 'and the next sync asks again');
    const late = syncScene({ id: P, name: 'Puller', top: [] });
    const p2 = late.pullTrialBests(P);
    late.save = { id: id('TpullQ'), name: 'Other', top: [] };
    await p2;
    assert.equal(late.trialStore.best(P, 'squeeze', 1), 0, "an answer for a player no longer on this device is not filed");
  } finally {
    net.restore();
  }
});

test("Q12 (answered 3 Dec, the default): a sign-in with another player's code carries none of this device's unposted trial records; they stay under the earlier id", async () => {
  const db = await freshDb();
  await pinServerDay(db, '2027-01-01');
  const net = installPostgrest(db);
  try {
    const A = id('Q12A');
    const B = id('Q12B');
    const storage = fakeStorage();
    // No username yet: the first trial made the device its id (trialPlayerId), and the best waits with no name.
    const scene = syncScene({ id: A, name: '', top: [] }, storage, {
      refreshProfile() {}, refreshDailyPrompt() {}, scene: { get: () => null }, eduInvited: () => false, settings: { set() {} },
    });
    scene.trialStore.record(A, { id: 'squeeze', rev: 1, pipes: 30, goal: 25, day: '2027-01-01' });
    scene.trialQueue.addBetter({ playerId: A, trial: 'squeeze', rev: 1, pipes: 30, name: null });
    await scene.drainTrial();
    assert.equal(posts(net).length, 0, 'no name yet: it waits');
    assert.equal(scene.trialQueue.load().length, 1);
    // Load another player's code.
    scene.setSaveState({ id: B, name: 'Bee', top: [] });
    assert.deepEqual([scene.trialStore.best(B, 'squeeze', 1), scene.trialStore.cleared(B)], [0, {}], 'the player signed in starts with none of them');
    assert.deepEqual([scene.trialStore.best(A, 'squeeze', 1), Object.keys(scene.trialStore.cleared(A))], [30, ['squeeze']], 'they stay under the earlier id');
    assert.deepEqual(scene.trialQueue.load().map((e) => e.playerId), [A], 'the queued best is still the earlier id\'s');
    // A best the earlier id can never post (no name, no longer this device's player) leaves the queue unsent, as a
    // Daily leftover does; the device's record of it stays.
    await scene.drainTrial();
    assert.equal(posts(net).length, 0, 'nothing posted under either id');
    assert.deepEqual(scene.trialQueue.load(), []);
    assert.equal((await db.query('select count(*)::int as n from public.trial_scores')).rows[0].n, 0);
    assert.equal(scene.trialStore.best(A, 'squeeze', 1), 30);
    // A Load never counts trial records as this device's own player, so no merge carries them either.
    const panel = readFileSync(new URL('../src/ui/savePanel.js', import.meta.url), 'utf8');
    assert.match(panel, /const ownPlayer = before\.name \|\| before\.top\.length \|\| ctx\.play\?\.researchConsent\?\.\(\);/);
  } finally {
    net.restore();
  }
});
