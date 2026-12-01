// Race scores stay off the 🏆 board (plan 61, 1 Dec 2026; Michael reversed plan 39's call 42(c)). A
// race (split-screen or online) respawns a racer after a crash, so its score is not a singleplayer
// run: the 🏅 board keeps BEST RACE, and no race score raises, makes or comes back to a 🏆 row,
// whatever require_run says, at any level, through a post, a hold, a release, an online race or a
// stale device. A post that a race run explains (and no unheld single run does), or that equals one
// of the player's score_retractions rows (written by db/plan61-repair.sql), is answered as a post
// that raised nothing: no hold, no step. Run in PGlite against db/schema.sql.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, asAnon, id } from './support/postgrest.js';

const VOID = ''; // PGlite reads a void answer as ''

let seq = 0;
/** One run in run_log, as submit_runs or online_count_race stores it (owner path: only the content matters here). */
async function run(db, pid, { mode = 'single', score, level, toilet = false, held = false }) {
  seq += 1;
  const runId = id(`R61r${seq}`);
  await db.query(
    `insert into public.run_log (player_id, run_id, session, mode, score, level, toilet, version)
     values ($1, $2, 'sessionAB12', $3, $4, $5, $6, '0.39.1')`,
    [pid, runId, mode, score, level, toilet],
  );
  if (held) await db.query('update public.run_log set held = true, held_at = now() where player_id = $1 and run_id = $2', [pid, runId]);
  return runId;
}
const post = (db, pid, name, score, level, toilet = false) =>
  asAnon(db, 'select public.submit_score($1, $2, $3, $4, $5) as r', [pid, name, score, toilet, level]).then((r) => r.rows[0].r);
/** Lets the next 🏆 post of this player through the 5 s pacing. */
const unpace = (db, pid) => Promise.all([
  db.query("update public.scores set updated_at = updated_at - interval '6 seconds' where player_id = $1", [pid]),
  db.query("update public.held_scores set posted_at = posted_at - interval '6 seconds' where player_id = $1", [pid]),
]);
const requireRun = (db, on) => db.query('select public.admin_set_require_run($1)', [on]);
const row = (db, pid, toilet = false) =>
  db.query('select name, score, level from public.scores where player_id = $1 and toilet = $2', [pid, toilet]).then((r) => r.rows[0] ?? null);
const steps = (db, pid) =>
  db.query('select score, level, run_id from public.score_steps where player_id = $1 order by at, score', [pid]).then((r) => r.rows);
const heldPosts = (db, pid) =>
  db.query("select score, level from public.held_scores where player_id = $1 and board = 'scores' and released_at is null order by id", [pid]).then((r) => r.rows);
const ownBest = (db, pid) =>
  db.query('select score, level from public.own_best($1) where not toilet', [pid]).then((r) => r.rows[0] ?? null);
const hold = (db, pid, runId) => db.query('select public.hold_run($1, $2) as r', [pid, runId]).then((r) => r.rows[0].r);
const release = (db, pid, runId) => db.query('select public.release_run($1, $2) as r', [pid, runId]).then((r) => r.rows[0].r);
const hasTable = (db, name) => db.query('select to_regclass($1) is not null as t', [`public.${name}`]).then((r) => r.rows[0].t);

/** A player whose 🏆 row is a single run of `score` at `level`, posted and unpaced. */
async function singleBest(db, tag, name, score, level) {
  const pid = id(tag);
  const runId = await run(db, pid, { score, level });
  assert.equal(await post(db, pid, name, score, level), VOID);
  await unpace(db, pid);
  return { pid, runId };
}

/** The board as the old code left a race raise: the row at the race score, with its step. */
async function oldRaceRaise(db, pid, name, score, level, runId) {
  await db.query(
    `insert into public.scores (player_id, name, score, toilet, level, updated_at) values ($1, $2, $3, false, $4, now() - interval '1 hour')
     on conflict (player_id, toilet) do update set score = excluded.score, level = excluded.level, updated_at = excluded.updated_at`,
    [pid, name, score, level],
  );
  await db.query("insert into public.score_steps (player_id, toilet, score, level, run_id, at) values ($1, false, $2, $3, $4, now() - interval '1 hour')", [pid, score, level, runId]);
}

for (const on of [true, false]) {
  test(`a race score never raises a 🏆 row (require_run ${on ? 'on' : 'off'}): no step, nothing held, and the owner's own view keeps the singleplayer best`, async () => {
    const db = await freshDb();
    await requireRun(db, on);
    const { pid } = await singleBest(db, 'P1', 'Racer', 300, 4);
    await run(db, pid, { mode: 'race', score: 500, level: 7 });
    assert.equal(await post(db, pid, 'Racer', 500, 7), VOID, 'answered as any post');
    assert.deepEqual(await row(db, pid), { name: 'Racer', score: 300, level: 4 });
    assert.deepEqual((await steps(db, pid)).map((s) => s.score), [300], 'no step for the race score');
    assert.deepEqual(await heldPosts(db, pid), [], 'not held either: a held best would reach the owner through own_best');
    assert.deepEqual(await ownBest(db, pid), { score: 300, level: 4 });
  });
}

test('a singleplayer run still raises the row at level 7, even when a race run has the same score and level', async () => {
  const db = await freshDb();
  await requireRun(db, true);
  const { pid } = await singleBest(db, 'P3', 'Solo', 300, 4);
  const single = await run(db, pid, { score: 500, level: 7 });
  assert.equal(await post(db, pid, 'Solo', 500, 7), VOID);
  assert.deepEqual(await row(db, pid), { name: 'Solo', score: 500, level: 7 });
  assert.equal((await steps(db, pid)).at(-1).run_id, single, 'the step names the single run');
  // The same score and level as a race run: a single run backs it, so it is a real run (Risks).
  const { pid: q } = await singleBest(db, 'P3b', 'Both', 300, 4);
  await run(db, q, { mode: 'race', score: 520, level: 7 });
  const qSingle = await run(db, q, { score: 520, level: 7 });
  assert.equal(await post(db, q, 'Both', 520, 7), VOID);
  assert.deepEqual(await row(db, q), { name: 'Both', score: 520, level: 7 });
  assert.equal((await steps(db, q)).at(-1).run_id, qSingle, 'backed by the single run, never the race run');
});

test('a player whose only run is a race gets no 🏆 row; a name another player holds is still refused as before', async () => {
  const db = await freshDb();
  for (const on of [true, false]) {
    await requireRun(db, on);
    const pid = id(`P4${on ? 'on' : 'off'}`);
    await run(db, pid, { mode: 'race', score: 200, level: 5 });
    assert.equal(await post(db, pid, `Newbie${on ? 1 : 0}`, 200, 5), VOID);
    assert.equal(await row(db, pid), null, `require_run ${on}: no row`);
    assert.deepEqual(await heldPosts(db, pid), []);
    assert.equal(await ownBest(db, pid), null);
  }
  await singleBest(db, 'P4owner', 'Taken', 50, 2);
  const late = id('P4late');
  await run(db, late, { mode: 'race', score: 90, level: 3 });
  await assert.rejects(post(db, late, 'Taken', 90, 3), /name taken/, 'the name claim answers as today');
});

test('a split-screen race at level 5 does not raise either: nothing assumes level 7', async () => {
  const db = await freshDb();
  const { pid } = await singleBest(db, 'P6', 'Split', 300, 4);
  await run(db, pid, { mode: 'race', score: 420, level: 5 });
  assert.equal(await post(db, pid, 'Split', 420, 5), VOID);
  assert.deepEqual(await row(db, pid), { name: 'Split', score: 300, level: 4 });
  assert.deepEqual((await steps(db, pid)).map((s) => s.score), [300]);
});

for (const on of [true, false]) {
  test(`a held race run does not raise and is not held (require_run ${on ? 'on' : 'off'})`, async () => {
    const db = await freshDb();
    await requireRun(db, on);
    const { pid } = await singleBest(db, 'P7', 'Heldrace', 300, 4);
    await run(db, pid, { mode: 'race', score: 500, level: 7, held: true });
    assert.equal(await post(db, pid, 'Heldrace', 500, 7), VOID);
    assert.deepEqual(await row(db, pid), { name: 'Heldrace', score: 300, level: 4 });
    assert.deepEqual(await heldPosts(db, pid), [], 'no held_scores row');
    assert.deepEqual(await ownBest(db, pid), { score: 300, level: 4 });
  });
}

test('a post equal to one of the player\'s score_retractions rows, with no run left, neither raises nor is held', async () => {
  const db = await freshDb();
  assert.ok(await hasTable(db, 'score_retractions'), 'score_retractions exists (plan 61, 1.3)');
  for (const on of [false, true]) {
    await requireRun(db, on);
    const { pid } = await singleBest(db, `P8${on ? 'on' : 'off'}`, `Stale${on ? 1 : 0}`, 300, 4);
    await db.query('insert into public.score_retractions (player_id, score, level, toilet) values ($1, 500, 7, false)', [pid]);
    assert.equal(await post(db, pid, `Stale${on ? 1 : 0}`, 500, 7), VOID, 'a stale device, or a run_log row pruned after 90 days');
    assert.deepEqual((await row(db, pid)).score, 300, `require_run ${on}: no raise`);
    assert.deepEqual(await heldPosts(db, pid), [], `require_run ${on}: no hold`);
    // Another level, or a single run behind the same content: a real post.
    await unpace(db, pid);
    await run(db, pid, { score: 500, level: 6 });
    assert.equal(await post(db, pid, `Stale${on ? 1 : 0}`, 500, 6), VOID);
    assert.deepEqual(await row(db, pid), { name: `Stale${on ? 1 : 0}`, score: 500, level: 6 }, 'a retraction matches its own level only');
  }
  const { pid: r } = await singleBest(db, 'P8real', 'Realrun', 300, 4);
  await db.query('insert into public.score_retractions (player_id, score, level, toilet) values ($1, 500, 7, false)', [r]);
  await run(db, r, { score: 500, level: 7 });
  assert.equal(await post(db, r, 'Realrun', 500, 7), VOID);
  assert.deepEqual((await row(db, r)).score, 500, 'a single run of the retracted score is a real run');
});

test('hold_run falls back past a race-backed step to the best singleplayer step, or takes the row off the board', async () => {
  const db = await freshDb();
  // P: 300 (single), then an old race raise to 500, then a single run of 600.
  const { pid } = await singleBest(db, 'P9', 'Fallback', 300, 4);
  const race = await run(db, pid, { mode: 'race', score: 500, level: 7 });
  await oldRaceRaise(db, pid, 'Fallback', 500, 7, race);
  const s600 = await run(db, pid, { score: 600, level: 7 });
  assert.equal(await post(db, pid, 'Fallback', 600, 7), VOID);
  assert.equal((await row(db, pid)).score, 600);
  assert.equal(await hold(db, pid, s600), true);
  assert.deepEqual(await row(db, pid), { name: 'Fallback', score: 300, level: 4 }, 'past the race step');
  // Q: only an old race raise (500), then a single run of 600: holding it takes the row off.
  const q = id('P9only');
  const qRace = await run(db, q, { mode: 'race', score: 500, level: 7 });
  await oldRaceRaise(db, q, 'Raceonly', 500, 7, qRace);
  const q600 = await run(db, q, { score: 600, level: 7 });
  assert.equal(await post(db, q, 'Raceonly', 600, 7), VOID);
  assert.equal(await hold(db, q, q600), true);
  assert.equal(await row(db, q), null, 'no singleplayer step: the row leaves the board');
});

test('holding or releasing a race run moves no 🏆 row', async () => {
  const db = await freshDb();
  const { pid } = await singleBest(db, 'P10', 'Release', 300, 4);
  const race = await run(db, pid, { mode: 'race', score: 500, level: 7, held: true });
  // A held race post as the old code kept it.
  await db.query("insert into public.held_scores (player_id, board, toilet, name, score, level, run_id) values ($1, 'scores', false, 'Release', 500, 7, $2)", [pid, race]);
  assert.equal(await release(db, pid, race), true, 'the run counts again, for review');
  assert.deepEqual(await row(db, pid), { name: 'Release', score: 300, level: 4 }, 'release_run puts no race score on the board');
  assert.deepEqual((await steps(db, pid)).map((s) => s.score), [300], 'and writes no step');
  // An old race raise left on the board: holding its run takes nothing off and puts nothing in held_scores.
  const { pid: q } = await singleBest(db, 'P10b', 'Holdrace', 200, 3);
  const qRace = await run(db, q, { mode: 'race', score: 450, level: 7 });
  await oldRaceRaise(db, q, 'Holdrace', 450, 7, qRace);
  const before = (await db.query("select count(*)::int as n from public.held_scores where player_id = $1", [q])).rows[0].n;
  assert.equal(await hold(db, q, qRace), true);
  assert.equal((await db.query("select count(*)::int as n from public.held_scores where player_id = $1", [q])).rows[0].n, before, 'nothing held');
});

test('a counted online race writes its 🏅 rows and both race runs, and no 🏆 row moves', async () => {
  const db = await freshDb();
  const { pid: h } = await singleBest(db, 'P5h', 'Hostie', 50, 2);
  const { pid: g } = await singleBest(db, 'P5g', 'Guestie', 100, 3);
  const report = JSON.stringify([
    { score: 150, deaths: 1, levelWins: 0, finalFirst: true },
    { score: 120, deaths: 2, levelWins: 0, finalFirst: false },
  ]);
  const mid = (await db.query(
    `insert into public.matches (room_code, round, seed, started_at, host_player, guest_player, status, host_report, guest_report,
                                 winner_seat, decided_by, counted, finished_at)
     values ('100001', 1, 1, now() - interval '400 seconds', $1, $2, 'agreed', $3::jsonb, $3::jsonb, 'host', 'score', true, now())
     returning id`,
    [h, g, report],
  )).rows[0].id;
  await db.query('select public.online_count_race($1)', [mid]);
  const ts = (await db.query('select player_id, best_score, gold, silver, events from public.tournament_stats order by best_score desc')).rows;
  assert.deepEqual(ts.map((t) => [t.player_id, t.best_score, t.gold, t.silver, t.events]), [[h, 150, 1, 0, 1], [g, 120, 0, 1, 1]], 'the 🏅 rows as before');
  const runs = (await db.query("select player_id, score, version from public.run_log where mode = 'race' order by score desc")).rows;
  assert.deepEqual(runs.map((x) => [x.player_id, x.score, x.version]), [[h, 150, 'server'], [g, 120, 'server']], 'both race runs, for review');
  assert.deepEqual(await row(db, h), { name: 'Hostie', score: 50, level: 2 }, 'no 🏆 raise for the winner');
  assert.deepEqual(await row(db, g), { name: 'Guestie', score: 100, level: 3 }, 'nor for the loser');
  assert.deepEqual((await steps(db, h)).map((s) => s.score), [50]);
  assert.deepEqual((await steps(db, g)).map((s) => s.score), [100]);
});

test('score_retractions is owner-only; own_retractions answers a player\'s own rows by their secret id, resolved through a merge', async () => {
  const db = await freshDb();
  assert.ok(await hasTable(db, 'score_retractions'), 'score_retractions exists (plan 61, 1.3)');
  const keep = id('P11keep');
  const merged = id('P11old');
  const other = id('P11other');
  await db.query(`insert into public.score_retractions (player_id, score, level, toilet) values
    ($1, 500, 7, false), ($1, 420, 5, false), ($2, 321, 7, false), ($3, 99, 7, false)`, [keep, merged, other]);
  await assert.rejects(asAnon(db, 'select * from public.score_retractions'), /permission denied/, 'anon reads nothing');
  const mine = async (pid) => (await asAnon(db, 'select public.own_retractions($1) as r', [pid])).rows[0].r;
  const sorted = (rows) => [...rows].sort((a, b) => b.score - a.score);
  assert.deepEqual(sorted(await mine(keep)), [{ score: 500, level: 7, toilet: false }, { score: 420, level: 5, toilet: false }]);
  assert.deepEqual(await mine(id('P11none')), [], 'a player with none');
  assert.equal(await mine('not-an-id'), null, 'a malformed id');
  // A merge (merge_players → fold_player) moves the merged id's retractions to the kept id.
  await db.query("insert into public.scores (player_id, name, score, toilet, level) values ($1, 'Keeper', 10, false, 1), ($2, 'Keeper', 5, false, 1)", [keep, merged]);
  await asAnon(db, 'select public.merge_players($1, $2)', [keep, merged]);
  assert.deepEqual(sorted(await mine(keep)).map((x) => x.score), [500, 420, 321]);
  assert.deepEqual(sorted(await mine(merged)).map((x) => x.score), [500, 420, 321], 'the old id resolves to the kept player');
  assert.equal((await db.query('select count(*)::int as n from public.score_retractions where player_id = $1', [merged])).rows[0].n, 0);
});
