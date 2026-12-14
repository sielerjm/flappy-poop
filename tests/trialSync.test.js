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
import { createRunQueue, createTrialQueue, createTrialStore, createSubmitStore, createDailyQueue, createRenameStore, createTournamentQueue, fetchTrialBoard, fetchTrialBests, fetchPlayerStats } from '../src/leaderboard.js';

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
    assert.deepEqual(await fetchTrialBests(P), [{ id: 'high_low', rev: 1, best: 12, stored: 12 }, { id: 'squeeze', rev: 1, best: 30, stored: 30 }, { id: 'tailgate', rev: 1, best: 15, stored: 15 }]);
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

// Plan 71 (D4 (a), D9 (a)): a rename typed here reaches the player's 💪 rows without a new best. While the rename is
// pending and not yet carried, the sync asks trial_bests again and posts one entry's stored pipes under the new name
// (the server answers 'kept' and renames the rows); a "carried" mark (id and name) stops the repeat. The trial post
// never clears the rename: only a 🏆 post that answers ok does.

/** A device: the real Play.syncLeaderboard with its trial steps and the 🏆 posts over its own storage; the steps beside the point stubbed. */
function renameDevice(save, storage = fakeStorage(), fields = {}) {
  return syncScene(save, storage, {
    mergeStore: { load: () => [] },
    finishAbandonedDaily() {},
    tournamentQueue: createTournamentQueue(storage),
    renameStore: createRenameStore(storage),
    trialCarryStore: createRenameStore(storage, LEADERBOARD.trialCarryKey),
    careerStore: { clearBase() {} },
    streakStore: { clear() {} },
    drainResearch: async () => {},
    drainRuns: async () => {},
    drainDaily: async () => {},
    drainAdvent: async () => {},
    pullAdventProgress: async () => {},
    pullTrialPlaces: async () => {},
    creditCareer() {},
    pullPlayDays: async () => {},
    drainCareer: async () => {},
    drainEduShare: async () => {},
    refreshTrialsButton() {},
    ...fields,
  });
}
const trialNames = async (db, pid) => (await db.query('select trial, name from public.trial_scores where player_id = $1 order by trial', [pid])).rows;

test('a rename reaches the 💪 rows without a new best: the sync posts a stored best under the new name once; a failed 🏆 post leaves the rename pending (plan 71)', async () => {
  const db = await freshDb();
  await pinServerDay(db, '2027-01-01');
  const P = id('CarryP');
  await db.query("insert into public.trial_scores (player_id, trial, rev, name, pipes, posted_at, updated_at) values ($1, 'squeeze', 1, 'Oldie', 30, now() - interval '1 hour', now() - interval '1 hour'), ($1, 'tailgate', 1, 'Oldie', 9, now() - interval '1 hour', now() - interval '1 hour')", [P]);
  const net = installPostgrest(db);
  // The 🏆 post fails before it reaches the server (a 503), while failScore is on.
  let failScore = true;
  const api = globalThis.fetch;
  globalThis.fetch = (url, init) => (failScore && String(url).endsWith('/rpc/submit_score') ? Promise.resolve(new Response('busy', { status: 503 })) : api(url, init));
  try {
    const dev = renameDevice({ id: P, name: 'Newbie', top: [{ score: 40, level: 3 }] });
    dev.renameStore.set({ id: P, name: 'Newbie' });
    await dev.syncLeaderboard();
    assert.equal(posts(net).length, 1, 'one trial post carries the rename');
    assert.equal(posts(net)[0].body.p_name, 'Newbie');
    assert.equal(posts(net)[0].text, '"kept"', 'at the stored pipes: it raises nothing');
    assert.deepEqual(await trialNames(db, P), [{ trial: 'squeeze', name: 'Newbie' }, { trial: 'tailgate', name: 'Newbie' }], "all the player's 💪 rows take the new name");
    assert.deepEqual(dev.trialCarryStore.load(), { id: P, name: 'Newbie' }, 'carried');
    assert.deepEqual(dev.renameStore.load(), { id: P, name: 'Newbie' }, 'the 🏆 post failed: the rename is still pending');
    const bestsCalls = net.log.filter((c) => c.fn === 'trial_bests').length;
    await dev.syncLeaderboard();
    assert.equal(posts(net).length, 1, 'a second sync posts nothing extra');
    assert.equal(net.log.filter((c) => c.fn === 'trial_bests').length, bestsCalls, 'and asks trial_bests nothing more');
    failScore = false;
    await dev.syncLeaderboard();
    assert.deepEqual((await db.query('select name, score from public.scores where player_id = $1', [P])).rows, [{ name: 'Newbie', score: 40 }], 'the 🏆 post landed');
    assert.equal(dev.renameStore.load(), null, 'a 🏆 post that answers ok clears the rename');
    assert.equal(posts(net).length, 1);
    // A second rename is carried again (the mark is for the name it carried).
    await db.query("update public.trial_scores set updated_at = updated_at - interval '1 hour' where player_id = $1", [P]);
    dev.save = { ...dev.save, name: 'Newer' };
    dev.renameStore.set({ id: P, name: 'Newer' });
    failScore = true;
    await dev.syncLeaderboard();
    assert.equal(posts(net).length, 2);
    assert.deepEqual((await trialNames(db, P)).map((r) => r.name), ['Newer', 'Newer']);
  } finally {
    globalThis.fetch = api;
    net.restore();
  }
});

test('the carry: a held-only best (stored null) is not sent; a stored 0 is; notOpen and nameTaken leave the mark unset; nothing without a pending rename (plan 71)', async () => {
  const P = id('CarryQ');
  const make = ({ bests, answer = 'kept', rename = { id: P, name: 'Newbie' }, save = { id: P, name: 'Newbie', top: [] }, mark = null, open = true } = {}) => {
    const sent = [];
    const asked = [];
    const storage = fakeStorage();
    const dev = renameDevice(save, storage, {
      trialsOpenNow: () => open,
      fetchOwnTrialBests: async (pid) => (asked.push(pid), bests),
      postTrialCarry: async (e) => (sent.push(e), answer),
    });
    if (rename) dev.renameStore.set(rename);
    if (mark) dev.trialCarryStore.set(mark);
    return { dev, sent, asked };
  };
  const stored = (over = {}) => ({ id: 'squeeze', rev: 1, best: 30, stored: 30, ...over });

  let d = make({ bests: [stored({ stored: null })] });
  await d.dev.carryTrialRename(P);
  assert.deepEqual([d.asked.length, d.sent.length, d.dev.trialCarryStore.load()], [1, 0, null], 'held-only: nothing sent, nothing marked');
  await d.dev.carryTrialRename(P);
  assert.equal(d.asked.length, 1, 'nothing stored: not asked again this page load');
  d.dev.save = { ...d.dev.save, name: 'Newer' };
  d.dev.renameStore.set({ id: P, name: 'Newer' });
  await d.dev.carryTrialRename(P);
  assert.equal(d.asked.length, 2, 'a new name is asked about again');
  d = make({ bests: null });
  await d.dev.carryTrialRename(P);
  await d.dev.carryTrialRename(P);
  assert.equal(d.asked.length, 2, 'no answer: asked again at the next sync');

  d = make({ bests: [stored({ id: 'tailgate', stored: null }), stored({ best: 5, stored: 0 })] });
  await d.dev.carryTrialRename(P);
  assert.deepEqual(d.sent, [{ playerId: P, name: 'Newbie', trial: 'squeeze', rev: 1, pipes: 0 }], 'a stored 0 is sent, at its stored pipes, under the new name');
  assert.deepEqual(d.dev.trialCarryStore.load(), { id: P, name: 'Newbie' });

  d = make({ bests: [stored({ best: 40 }), stored({ id: 'tailgate', stored: 9 })] });
  await d.dev.carryTrialRename(P);
  assert.equal(d.sent.length, 1, 'one post carries it (the server renames all the rows)');
  assert.equal(d.sent[0].pipes, 30, 'the stored pipes, not the best: a held post above would take the held path');

  for (const answer of ['notOpen', 'nameTaken', 'keep', 'rejected']) {
    d = make({ bests: [stored()], answer });
    await d.dev.carryTrialRename(P);
    assert.deepEqual([d.sent.length, d.dev.trialCarryStore.load()], [1, null], `${answer}: the mark stays unset`);
    assert.deepEqual(d.dev.renameStore.load(), { id: P, name: 'Newbie' }, `${answer}: the rename stays`);
  }
  d = make({ bests: [stored()], answer: 'nameTaken' });
  await d.dev.carryTrialRename(P);
  assert.equal(d.dev.boardNameTaken, true, 'nameTaken: the panel and the board say so');
  d = make({ bests: [stored()], answer: 'ok' });
  await d.dev.carryTrialRename(P);
  assert.deepEqual(d.dev.trialCarryStore.load(), { id: P, name: 'Newbie' }, "'ok' marks it too");
  assert.deepEqual(d.dev.renameStore.load(), { id: P, name: 'Newbie' }, 'a trial post never clears the rename');

  for (const [label, o] of [
    ['no pending rename', { rename: null }],
    ["another id's rename", { rename: { id: id('CarryR'), name: 'Newbie' } }],
    ['a rename to a name no longer this device\'s', { rename: { id: P, name: 'Elsewho' } }],
    ['carried already', { mark: { id: P, name: 'Newbie' } }],
    ['Trials not open', { open: false }],
  ]) {
    d = make({ bests: [stored()], ...o });
    await d.dev.carryTrialRename(P);
    assert.deepEqual([d.asked.length, d.sent.length], [0, 0], `${label}: nothing asked, nothing sent`);
  }
  d = make({ bests: [stored()], mark: { id: P, name: 'Oldie' } });
  await d.dev.carryTrialRename(P);
  assert.equal(d.sent.length, 1, 'a mark for an earlier name does not stop a new rename');
  d = make({ bests: null });
  await d.dev.carryTrialRename(P);
  assert.deepEqual([d.sent.length, d.dev.trialCarryStore.load()], [0, null], 'no answer: nothing sent, the next sync asks again');
  d = make({ bests: [stored()] });
  d.dev.postTrialCarry = async () => { throw new Error('x'); };
  await d.dev.carryTrialRename(P); // never rejects
  assert.equal(d.dev.trialCarryStore.load(), null);

  // A new rename typed here clears the mark, so a rename back to a name carried before is carried again.
  d = make({ bests: [stored()], mark: { id: P, name: 'Newbie' } });
  d.dev.noteRename('Newbie');
  assert.equal(d.dev.trialCarryStore.load(), null, 'noteRename clears the mark');
  await d.dev.carryTrialRename(P);
  assert.equal(d.sent.length, 1, 'and the rename is carried again');
  // A Load (forgetRename) and a sign-out drop the mark with the rename.
  d = make({ bests: [stored()], mark: { id: P, name: 'Newbie' } });
  d.dev.forgetBoardCache = () => {};
  d.dev.forgetRename();
  assert.equal(d.dev.trialCarryStore.load(), null, 'forgetRename clears the mark');
  const play = readFileSync(new URL('../src/scenes/Play.js', import.meta.url), 'utf8');
  assert.match(play, /signOut\(\) \{[\s\S]*?this\.renameStore\.clear\(\);\s*this\.trialCarryStore\?\.clear\(\);/, 'signOut clears the mark beside the rename');
  assert.match(play, /\.then\(\(\) => this\.pullTrialBests\(id\)\)[\s\S]*?\.then\(\(\) => this\.carryTrialRename\(id\)\)[\s\S]*?submitPlans\(/, 'the carry runs after the bests pull and before the 🏆 posts');
});

test('the carry over the schema: a stored row of 0 pipes takes the new name (plan 71)', async () => {
  const db = await freshDb();
  await pinServerDay(db, '2027-01-01');
  const P = id('CarryZ');
  await db.query("insert into public.trial_scores (player_id, trial, rev, name, pipes, posted_at, updated_at) values ($1, 'squeeze', 1, 'Oldie', 0, now() - interval '1 hour', now() - interval '1 hour')", [P]);
  const net = installPostgrest(db);
  try {
    const dev = renameDevice({ id: P, name: 'Newbie', top: [] });
    dev.renameStore.set({ id: P, name: 'Newbie' });
    await dev.carryTrialRename(P);
    assert.equal(posts(net).at(-1).text, '"kept"');
    assert.deepEqual(await trialNames(db, P), [{ trial: 'squeeze', name: 'Newbie' }]);
    assert.deepEqual(dev.trialCarryStore.load(), { id: P, name: 'Newbie' });
  } finally {
    net.restore();
  }
});
