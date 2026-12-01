// A device drops the race bests the board retracted (plan 61, D3 a). From 0.28.0 to 0.39.1 a race
// score could become a player's 🏆 row, and Play.pullBoardBests then filed it into their devices' top
// lists and as the last confirmed submit, so those devices showed the race score as their own best and
// posted nothing below it. db/plan61-repair.sql puts the rows back and writes score_retractions; on
// every page load and every Load (a stale device or a save code can bring one back), before
// pullBoardBests files anything, Play.dropRetractions asks own_retractions and drops a top entry with a
// retraction's score, level and 🚽, and clears that kind's last confirmed submit when it holds that
// score. Offline changes nothing. A save keeps one entry per score (normalizeTop), so a level-5
// retraction and a level-7 entry of the same score are two saves here.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { LEADERBOARD } from '../src/config.js';
import { dropRetracted } from '../src/save.js';
import { fetchRetractions, createSubmitStore, createRenameStore, createTournamentQueue, createRunQueue, submitPlans } from '../src/leaderboard.js';
import { fakeStorage, playScene } from './support/scenes.js';
import { freshDb, installPostgrest, asAnon, id } from './support/postgrest.js';

const timeoutMs = LEADERBOARD.timeoutMs;
LEADERBOARD.timeoutMs = 2000;
after(() => (LEADERBOARD.timeoutMs = timeoutMs));

const A = 'a'.repeat(22);
const entries = (save) => save.top.map((e) => [e.score, e.level, Boolean(e.toilet)]);

test('dropRetracted: a top entry with a retraction\'s score, level and 🚽 leaves; another level, a toilet entry or junk leaves it', () => {
  const save = { id: A, name: 'Racer', top: [{ score: 500, level: 7 }, { score: 350, level: 5 }, { score: 300, level: 4, toilet: true }] };
  const out = dropRetracted(save, [{ score: 500, level: 7, toilet: false }, { score: 300, level: 4, toilet: false }]);
  assert.deepEqual(entries(out), [[350, 5, false], [300, 4, true]], 'the 🚽 entry of a retracted score stays');
  assert.equal(out.name, 'Racer');
  assert.equal(out.id, A);
  assert.deepEqual(entries(dropRetracted({ ...save, top: [{ score: 420, level: 5 }] }, [{ score: 420, level: 5, toilet: false }])), [], 'a level-5 retraction drops a level-5 entry');
  assert.deepEqual(entries(dropRetracted({ ...save, top: [{ score: 420, level: 7 }] }, [{ score: 420, level: 5, toilet: false }])), [[420, 7, false]], 'and leaves a level-7 entry of that score');
  assert.deepEqual(entries(dropRetracted(save, null)), entries(save));
  assert.deepEqual(entries(dropRetracted(save, [{ score: '500', level: 7 }, null, { level: 7 }])), entries(save), 'junk drops nothing');
});

test('fetchRetractions: the player\'s own rows from own_retractions; null when the board cannot say', async () => {
  const config = { ...LEADERBOARD, dataApi: 'https://stub.invalid/rest/v1' };
  const answer = (status, text) => async () => ({ ok: status < 300, status, text: async () => text });
  const rows = JSON.stringify([{ score: 500, level: 7, toilet: false }, { score: 'x', level: 7 }, { score: 420, level: 5, toilet: false }]);
  assert.deepEqual(await fetchRetractions(A, { fetch: answer(200, rows), config }), [{ score: 500, level: 7, toilet: false }, { score: 420, level: 5, toilet: false }]);
  assert.deepEqual(await fetchRetractions(A, { fetch: answer(200, '[]'), config }), []);
  assert.equal(await fetchRetractions(A, { fetch: async () => { throw new Error('offline'); }, config }), null);
  assert.equal(await fetchRetractions(A, { fetch: answer(404, '{"message":"not found"}'), config }), null, 'not deployed yet');
  assert.equal(await fetchRetractions(A, { fetch: answer(200, 'null'), config }), null);
  assert.equal(await fetchRetractions('short', { fetch: answer(200, '[]'), config }), null);
  assert.equal(await fetchRetractions(A, { fetch: answer(200, '[]'), config: { ...config, dataApi: '' } }), null, 'disabled');
});

/** A named device whose retraction answer is stubbed. */
function stubbed(top, answer) {
  let asked = 0;
  const p = playScene({
    save: { id: A, name: 'Racer', top },
    submitStore: createSubmitStore(fakeStorage()),
    careerStore: { clearBase() {} },
    registry: { remove() {} },
    fetchRetractions: async () => {
      asked += 1;
      return typeof answer === 'function' ? answer() : answer;
    },
    setSaveState(s) {
      this.save = s;
    },
  });
  return { p, asked: () => asked };
}

test('Play.dropRetractions: the entry leaves, the slot holding it clears, the other kind\'s stays; then the real best posts', async () => {
  const { p } = stubbed([{ score: 500, level: 7 }, { score: 350, level: 5 }], [{ score: 500, level: 7, toilet: false }]);
  p.submitStore.save({ playerId: A, name: 'Racer', score: 500, toilet: false, level: 7 });
  p.submitStore.save({ playerId: A, name: 'Racer', score: 120, toilet: true, level: 3 });
  assert.deepEqual(submitPlans(p.save, p.submitStore.load()), [], 'before: the race best holds back every post below it');
  await p.dropRetractions(A);
  assert.deepEqual(entries(p.save), [[350, 5, false]]);
  assert.equal(p.submitStore.load().off, null, 'the slot that held the race best');
  assert.equal(p.submitStore.load().on.score, 120, 'the 🚽 slot stays');
  assert.deepEqual(submitPlans(p.save, p.submitStore.load()).map((x) => [x.score, x.level]), [[350, 5]], 'now the real best posts');
});

test('Play.dropRetractions asks once per page and player, again after a Load (forgetBoardCache); offline changes nothing and asks again', async () => {
  let online = false;
  const { p, asked } = stubbed([{ score: 500, level: 7 }], () => (online ? [{ score: 500, level: 7, toilet: false }] : null));
  await p.dropRetractions(A);
  assert.deepEqual(entries(p.save), [[500, 7, false]], 'offline: nothing changes');
  online = true;
  await p.dropRetractions(A);
  assert.deepEqual(entries(p.save), [], 'asked again, and dropped');
  assert.equal(asked(), 2);
  p.save = { ...p.save, top: [{ score: 500, level: 7 }] }; // a save code holding the race best, merged in by a Load
  await p.dropRetractions(A);
  assert.equal(asked(), 2, 'once per page load and player');
  p.forgetBoardCache(); // what a Load does (forgetRename)
  await p.dropRetractions(A);
  assert.equal(asked(), 3);
  assert.deepEqual(entries(p.save), [], 'dropped again');
  p.save = { ...p.save, name: '' };
  p.forgetBoardCache();
  await p.dropRetractions(A);
  assert.equal(asked(), 3, 'a device with no username asks nothing (as pullBoardBests)');
});

/** A device: the real Play.syncLeaderboard (dropRetractions, pullBoardBests, the 🏆 posts) over its own storage; the steps beside the point stubbed. */
function device(save, storage = fakeStorage()) {
  return playScene({
    save,
    mergeStore: { load: () => [] },
    finishAbandonedDaily() {},
    tournamentQueue: createTournamentQueue(storage),
    renameStore: createRenameStore(storage),
    submitStore: createSubmitStore(storage),
    runQueue: createRunQueue(storage),
    careerStore: { clearBase() {} },
    registry: { remove() {}, get() {}, set() {} },
    drainResearch: async () => {},
    drainRuns: async () => {},
    drainDaily: async () => {},
    drainAdvent: async () => {},
    pullAdventProgress: async () => {},
    creditCareer() {},
    pullPlayDays: async () => {},
    drainCareer: async () => {},
    drainEduShare: async () => {},
    setSaveState(s) {
      this.save = s;
    },
    adoptBoardName(name) {
      this.save = { ...this.save, name };
    },
  });
}
const unpace = (db, pid) => db.query("update public.scores set updated_at = updated_at - interval '1 hour' where player_id = $1", [pid]);

test('end to end over the schema: the retracted race best leaves the device, the real 350 then posts and raises the repaired row, and a Load bringing the race best back drops it again', async () => {
  const db = await freshDb();
  const api = installPostgrest(db);
  try {
    const P = id('Retract');
    // The board after db/plan61-repair.sql: the row back at 300 (a single run), a single run of 350 flown after
    // the race raise (below it, so it raised nothing then), and the retracted race best, 500 at level 7.
    await db.query("insert into public.run_log (player_id, run_id, session, mode, score, level, version) values ($1, $2, 'sessionAB12', 'single', 300, 4, '0.39.1'), ($1, $3, 'sessionAB12', 'single', 350, 5, '0.39.1')", [P, id('Rr300'), id('Rr350')]);
    await asAnon(db, 'select public.submit_score($1, $2, 300, false, 4)', [P, 'Racer']);
    await unpace(db, P);
    await db.query('insert into public.score_retractions (player_id, toilet, score, level) values ($1, false, 500, 7)', [P]);
    // The device as the pull left it: the race best in its list and filed as confirmed.
    const dev = device({ id: P, name: 'Racer', top: [{ score: 500, level: 7 }, { score: 350, level: 5 }, { score: 300, level: 4 }] });
    dev.submitStore.save({ playerId: P, name: 'Racer', score: 500, toilet: false, level: 7 });
    await dev.syncLeaderboard();
    assert.deepEqual(entries(dev.save), [[350, 5, false], [300, 4, false]], 'the race best left this device');
    assert.deepEqual((await db.query('select score, level from public.scores where player_id = $1', [P])).rows, [{ score: 350, level: 5 }], 'the real 350 posted and raised the row');
    assert.equal(dev.submitStore.load().off.score, 350, 'and is the confirmed submit now');
    // A Load of an old save code holding the race best (importCode's merge), then the sync it starts.
    dev.save = { ...dev.save, top: [{ score: 500, level: 7 }, ...dev.save.top] };
    dev.forgetRename();
    await unpace(db, P);
    await dev.syncLeaderboard();
    assert.deepEqual(entries(dev.save), [[350, 5, false], [300, 4, false]], 'dropped again before anything posts');
    assert.deepEqual((await db.query('select score from public.scores where player_id = $1', [P])).rows, [{ score: 350 }]);
    assert.equal((await db.query('select count(*)::int as n from public.held_scores')).rows[0].n, 0);
  } finally {
    api.restore();
  }
});
