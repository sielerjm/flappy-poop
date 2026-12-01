// Plan 61, 1.4: db/plan61-repair.sql, the one-off repair of the 🏆 rows a race score raised (0.28.0 to
// 0.39.1), pasted once by Michael after db/schema.sql. Seeded in PGlite as the old code left the board:
// each affected row goes back to the player's best singleplayer score (a non-race step or an unheld
// single run, never above the row) or leaves the board, held race posts move to the private kept
// schema, retractions are written where no single run backs the score, a second paste changes
// nothing, the kept copies are closed to anon, and plan61.undo_repair() puts everything back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freshDb, asAnon, id } from './support/postgrest.js';
import { dropRetracted } from '../src/save.js';

const REPAIR = readFileSync(new URL('../db/plan61-repair.sql', import.meta.url), 'utf8');

/** Plan 61's diagnostic 0.0, first query (as in the plan): 🏆 rows whose current best a race set, and repair_to, what the repair will set each to. */
const DIAGNOSTIC = `
with cur as (
  select s.player_id, s.name, s.score, s.level, s.updated_at from public.scores s where not s.toilet
), step as (
  select distinct on (st.player_id) st.player_id, st.run_id
  from public.score_steps st join cur on cur.player_id = st.player_id
  where not st.toilet and st.score = cur.score
  order by st.player_id, st.at desc
), target as (
  select cur.player_id, b.score, b.level
  from cur
  left join lateral (
    select c.score, c.level
    from (
      select st.score, st.level, st.at, false as from_run
      from public.score_steps st
      where st.player_id = cur.player_id and not st.toilet
        and (st.run_id is null or not exists (select 1 from public.run_log y
                                              where y.player_id = st.player_id and y.run_id = st.run_id
                                                and (y.held or y.mode = 'race')))
      union all
      select r.score, r.level, r.received_at, true
      from public.run_log r
      where r.player_id = cur.player_id and r.mode = 'single' and not r.held and not r.toilet
    ) c
    where c.score <= cur.score
    order by c.score desc, c.from_run asc, c.at asc
    limit 1
  ) b on true
)
select cur.name, cur.score as board_now, cur.level, r.mode as set_by,
       coalesce(t.score || ' (level ' || t.level || ')', 'removed') as repair_to,
       ts.best_score as best_race, cur.updated_at
from cur
join step on step.player_id = cur.player_id
left join public.run_log r on r.player_id = cur.player_id and r.run_id = step.run_id
left join target t on t.player_id = cur.player_id
left join public.tournament_stats ts on ts.player_id = cur.player_id
where r.mode = 'race'
order by cur.score desc`;

let seq = 0;
async function run(db, pid, { mode = 'single', score, level, toilet = false, held = false }) {
  seq += 1;
  const runId = id(`R61p${seq}`);
  await db.query(
    `insert into public.run_log (player_id, run_id, session, mode, score, level, toilet, version, held, held_at)
     values ($1, $2, 'sessionAB12', $3, $4, $5, $6, '0.39.1', $7, case when $7 then now() end)`,
    [pid, runId, mode, score, level, toilet, held],
  );
  return runId;
}
/** A single run and its post (a 🏆 row, or a raise, with its step), past the 5 s pacing. */
async function single(db, pid, name, score, level, toilet = false) {
  const runId = await run(db, pid, { score, level, toilet });
  await asAnon(db, 'select public.submit_score($1, $2, $3, $4, $5)', [pid, name, score, toilet, level]);
  await db.query("update public.scores set updated_at = updated_at - interval '6 seconds' where player_id = $1", [pid]);
  await db.query("update public.score_steps set at = at - interval '6 seconds' where player_id = $1", [pid]);
  return runId;
}
/** A race raise as 0.28.0 to 0.39.1 left it: the race run, the row at its score and level, its step. */
async function raceRaise(db, pid, name, score, level) {
  const runId = await run(db, pid, { mode: 'race', score, level });
  await db.query(
    `insert into public.scores (player_id, name, score, toilet, level, updated_at) values ($1, $2, $3, false, $4, now() - interval '3 seconds')
     on conflict (player_id, toilet) do update set score = excluded.score, level = excluded.level, updated_at = excluded.updated_at`,
    [pid, name, score, level],
  );
  await db.query("insert into public.score_steps (player_id, toilet, score, level, run_id, at) values ($1, false, $2, $3, $4, now() - interval '3 seconds')", [pid, score, level, runId]);
  return runId;
}

const P = Object.fromEntries(['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot', 'Golf', 'Hotel', 'India', 'Juliet', 'Kilo'].map((n) => [n, id(`P61${n}`)]));

/** The board as the old code left it: one player per case. */
async function seed(db) {
  // Alpha: a race best over a single step.
  await single(db, P.Alpha, 'Alpha', 300, 4);
  await raceRaise(db, P.Alpha, 'Alpha', 500, 7);
  // Bravo: a race was their only 🏆 score.
  await raceRaise(db, P.Bravo, 'Bravo', 450, 7);
  // Charlie: a single best above their race (the race raised nothing).
  await single(db, P.Charlie, 'Charlie', 600, 7);
  await run(db, P.Charlie, { mode: 'race', score: 400, level: 7 });
  // Delta: a toilet row, and an off-toilet row only a race set.
  await single(db, P.Delta, 'Delta', 250, 3, true);
  await raceRaise(db, P.Delta, 'Delta', 350, 6);
  // Echo: 300 single, a race raise to 500, then a single run of 400 (below the race: no step).
  await single(db, P.Echo, 'Echo', 300, 4);
  await raceRaise(db, P.Echo, 'Echo', 500, 7);
  await run(db, P.Echo, { score: 400, level: 5 });
  // Foxtrot: a split-screen race best at level 5.
  await single(db, P.Foxtrot, 'Foxtrot', 300, 4);
  await raceRaise(db, P.Foxtrot, 'Foxtrot', 420, 5);
  // Golf: a held race post (its race run held), which own_best shows its owner.
  await single(db, P.Golf, 'Golf', 300, 4);
  const golfRace = await run(db, P.Golf, { mode: 'race', score: 500, level: 7, held: true });
  await db.query("insert into public.held_scores (player_id, board, toilet, name, score, level, run_id) values ($1, 'scores', false, 'Golf', 500, 7, $2)", [P.Golf, golfRace]);
  // Hotel: a held post with no run at all (forged, or a race post whose run never came): left alone.
  await single(db, P.Hotel, 'Hotel', 300, 4);
  await db.query("insert into public.held_scores (player_id, board, toilet, name, score, level) values ($1, 'scores', false, 'Hotel', 700, 7)", [P.Hotel]);
  // India: a race raise to 500 at level 7, then a single run of exactly 500 at level 7 (a real run).
  await single(db, P.India, 'India', 300, 4);
  await raceRaise(db, P.India, 'India', 500, 7);
  await run(db, P.India, { score: 500, level: 7 });
  // Juliet: two race raises, 400 at level 5 then 500 at level 7, over a real 300 (stage review, 1 Dec).
  await single(db, P.Juliet, 'Juliet', 300, 4);
  await raceRaise(db, P.Juliet, 'Juliet', 400, 5);
  await raceRaise(db, P.Juliet, 'Juliet', 500, 7);
  // Kilo: a real 300, a race raise to 400 at level 5, then a real 450 that raised the row past it (not repaired).
  await single(db, P.Kilo, 'Kilo', 300, 4);
  await raceRaise(db, P.Kilo, 'Kilo', 400, 5);
  await db.query("update public.scores set updated_at = updated_at - interval '6 seconds' where player_id = $1", [P.Kilo]); // past submit_score's 5 s pacing
  await single(db, P.Kilo, 'Kilo', 450, 6);
}

const rowOf = (db, pid, toilet = false) =>
  db.query('select score, level from public.scores where player_id = $1 and toilet = $2', [pid, toilet]).then((r) => r.rows[0] ?? null);
const retractions = (db) =>
  db.query('select player_id, toilet, score, level from public.score_retractions order by player_id, score').then((r) => r.rows);
const snapshot = async (db, kept = false) => {
  const q = (sql) => db.query(sql).then((r) => r.rows);
  const s = {
    scores: await q('select player_id, name, score, toilet, level, updated_at, hidden from public.scores order by player_id, toilet'),
    steps: await q('select player_id, toilet, score, level, run_id, at from public.score_steps order by player_id, toilet, score, at, run_id'),
    held: await q('select * from public.held_scores order by id'),
    retractions: await q('select player_id, toilet, score, level from public.score_retractions order by 1, 2, 3, 4'),
  };
  if (kept) {
    s.scoresBefore = await q('select * from plan61.scores_before order by player_id, toilet');
    s.stepsAdded = await q('select * from plan61.steps_added order by player_id, score');
    s.heldBefore = await q('select * from plan61.held_before order by id');
    s.retractionsWritten = await q('select * from plan61.retractions_written order by player_id, score');
    s.stepsMoved = await q('select * from plan61.steps_moved order by player_id, score, at');
  }
  return s;
};

test('the repair puts each race-raised 🏆 row back to the best singleplayer score, sets held race posts aside, writes the retractions, and a second paste changes nothing', async () => {
  const db = await freshDb();
  await seed(db);
  const before = await snapshot(db);
  const listed = (await db.query(DIAGNOSTIC)).rows;
  assert.deepEqual(listed.map((r) => r.name).sort(),
    ['Alpha', 'Bravo', 'Delta', 'Echo', 'Foxtrot', 'India', 'Juliet'], 'the diagnostic finds the seeded race bests');

  await db.exec(REPAIR);

  assert.deepEqual(await rowOf(db, P.Alpha), { score: 300, level: 4 }, 'Alpha: back to the single step');
  assert.equal(await rowOf(db, P.Bravo), null, 'Bravo: a race was the only score, so the row leaves');
  assert.deepEqual(await rowOf(db, P.Charlie), { score: 600, level: 7 }, 'Charlie: untouched');
  assert.equal(await rowOf(db, P.Delta), null, 'Delta: the race-only off-toilet row leaves');
  assert.deepEqual(await rowOf(db, P.Delta, true), { score: 250, level: 3 }, 'Delta: the toilet row stays');
  assert.equal((await db.query('select name from public.scores where player_id = $1', [P.Delta])).rows[0].name, 'Delta');
  assert.deepEqual(await rowOf(db, P.Echo), { score: 400, level: 5 }, 'Echo: the single run flown after the race raise');
  assert.deepEqual(await rowOf(db, P.Foxtrot), { score: 300, level: 4 }, 'Foxtrot: a level-5 race best goes too');
  assert.deepEqual(await rowOf(db, P.Golf), { score: 300, level: 4 });
  assert.deepEqual(await rowOf(db, P.India), { score: 500, level: 7 }, 'India: a single run of the same score and level keeps it');
  assert.deepEqual(await rowOf(db, P.Juliet), { score: 300, level: 4 }, 'Juliet: past both race raises');
  // The diagnostic's repair_to said each row's outcome before the paste.
  for (const r of listed) {
    const now = await rowOf(db, P[r.name]);
    assert.equal(r.repair_to, now ? `${now.score} (level ${now.level})` : 'removed', `${r.name}: repair_to`);
  }

  const echoStep = (await db.query('select score, level, run_id from public.score_steps where player_id = $1 and score = 400', [P.Echo])).rows;
  assert.equal(echoStep.length, 1, 'the best from a run gets its step, so hold_run can fall back to it');

  assert.deepEqual((await db.query("select player_id, score from public.held_scores where released_at is null order by player_id")).rows,
    [{ player_id: P.Hotel, score: 700 }], 'Golf\'s held race post is set aside; Hotel\'s run-less held post is left alone');
  assert.deepEqual((await db.query('select score, level from public.own_best($1) where not toilet', [P.Golf])).rows, [{ score: 300, level: 4 }],
    'Golf\'s own devices no longer see the held race post');
  assert.deepEqual((await db.query('select player_id, score from plan61.held_before')).rows, [{ player_id: P.Golf, score: 500 }], 'kept whole');

  assert.deepEqual(await retractions(db), [
    { player_id: P.Alpha, toilet: false, score: 500, level: 7 },
    { player_id: P.Bravo, toilet: false, score: 450, level: 7 },
    { player_id: P.Delta, toilet: false, score: 350, level: 6 },
    { player_id: P.Echo, toilet: false, score: 500, level: 7 },
    { player_id: P.Foxtrot, toilet: false, score: 420, level: 5 },
    { player_id: P.Golf, toilet: false, score: 500, level: 7 },
    { player_id: P.Juliet, toilet: false, score: 400, level: 5 },
    { player_id: P.Juliet, toilet: false, score: 500, level: 7 },
  ].sort((a, b) => (a.player_id < b.player_id ? -1 : a.player_id > b.player_id ? 1 : a.score - b.score)), 'none for Charlie, Hotel or India (a single run backs India\'s 500)');
  assert.deepEqual((await db.query('select player_id from plan61.scores_before order by player_id')).rows.map((r) => r.player_id),
    [P.Alpha, P.Bravo, P.Delta, P.Echo, P.Foxtrot, P.India, P.Juliet].sort(), 'each affected row kept whole');
  // Juliet's device pulled both race bests; own_retractions names both, so it keeps only the real 300.
  const julietOwn = (await asAnon(db, 'select public.own_retractions($1) as r', [P.Juliet])).rows[0].r;
  const device = dropRetracted({ id: P.Juliet, name: 'Juliet', top: [{ score: 500, level: 7 }, { score: 400, level: 5 }, { score: 300, level: 4 }] }, julietOwn);
  assert.deepEqual(device.top.map((e) => [e.score, e.level]), [[300, 4]], 'no earlier race best is left as the device\'s best');
  assert.deepEqual((await db.query(DIAGNOSTIC)).rows, [], 'the diagnostic finds nothing after the repair');
  // Every race-backed raise, of every player (Kilo's too), left score_steps for the kept copy (stage re-review, 1 Dec).
  const raceSteps = "select count(*)::int as n from public.score_steps st where exists (select 1 from public.run_log r where r.player_id = st.player_id and r.run_id = st.run_id and r.mode = 'race')";
  assert.equal((await db.query(raceSteps)).rows[0].n, 0, 'no race-backed raise left in score_steps');
  assert.deepEqual((await db.query('select player_id, score, level from plan61.steps_moved order by player_id, score')).rows.map((r) => [r.player_id, r.score, r.level]),
    [[P.Alpha, 500, 7], [P.Bravo, 450, 7], [P.Delta, 350, 6], [P.Echo, 500, 7], [P.Foxtrot, 420, 5], [P.India, 500, 7], [P.Juliet, 400, 5], [P.Juliet, 500, 7], [P.Kilo, 400, 5]]
      .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1])), 'kept whole');
  assert.deepEqual(await rowOf(db, P.Kilo), { score: 450, level: 6 }, 'Kilo: a single run set the row, so it is not repaired');

  // The untouched rows are exactly as they were.
  const after = await snapshot(db);
  for (const pid of [P.Charlie, P.Hotel]) {
    assert.deepEqual(after.scores.filter((s) => s.player_id === pid), before.scores.filter((s) => s.player_id === pid));
  }

  // A second paste changes nothing.
  const once = await snapshot(db, true);
  await db.exec(REPAIR);
  assert.deepEqual(await snapshot(db, true), once, 'idempotent');

  // The kept copies are closed to the game's roles.
  for (const sql of ['select * from plan61.scores_before', 'select * from plan61.held_before', 'select * from plan61.steps_moved', 'select plan61.undo_repair()']) {
    await assert.rejects(asAnon(db, sql), /permission denied/, sql);
  }
  await assert.rejects(asAnon(db, 'select * from public.score_retractions'), /permission denied/);
});

test('plan61.undo_repair() puts every row, step, held post and retraction back, never lowering a row flown since; a later paste repairs again', async () => {
  const db = await freshDb();
  await seed(db);
  const before = await snapshot(db);
  await db.exec(REPAIR);
  const repaired = await snapshot(db);
  await db.query('select plan61.undo_repair()');
  assert.deepEqual(await snapshot(db), before, 'exactly as before the repair');
  for (const t of ['scores_before', 'steps_added', 'held_before', 'retractions_written', 'steps_moved']) {
    assert.equal((await db.query(`select count(*)::int as n from plan61.${t}`)).rows[0].n, 0, `plan61.${t} emptied`);
  }
  // Paste again: the same repair.
  await db.exec(REPAIR);
  const again = await snapshot(db);
  assert.deepEqual(again.scores.map((s) => [s.player_id, s.score, s.level, s.toilet]), repaired.scores.map((s) => [s.player_id, s.score, s.level, s.toilet]));
  assert.deepEqual(again.retractions, repaired.retractions);
  // Alpha flies a real 700 after the repair; an undo then keeps it.
  await single(db, P.Alpha, 'Alpha', 700, 7);
  assert.deepEqual(await rowOf(db, P.Alpha), { score: 700, level: 7 });
  await db.query('select plan61.undo_repair()');
  assert.deepEqual(await rowOf(db, P.Alpha), { score: 700, level: 7 }, 'never below what the row holds by then');
  assert.deepEqual(await rowOf(db, P.Bravo), { score: 450, level: 7 }, 'a removed row comes back');
});

test('after the repair a hold never falls back onto an old race raise, even once the race runs have left run_log (90 days)', async () => {
  const db = await freshDb();
  await seed(db);
  await db.exec(REPAIR);
  // Juliet (repaired to 300) flies a real 600; Kilo's row is a real 450 over an old race raise of 400.
  const j600 = await single(db, P.Juliet, 'Juliet', 600, 7);
  assert.deepEqual(await rowOf(db, P.Juliet), { score: 600, level: 7 });
  const kiloRuns = (await db.query("select run_id from public.run_log where player_id = $1 and mode = 'single' and score = 450", [P.Kilo])).rows;
  // 90 days on: submit_runs has pruned every unheld run_log row older than that, the race runs with them.
  await db.query("delete from public.run_log where mode = 'race'");
  assert.equal(await db.query('select public.hold_run($1, $2) as r', [P.Juliet, j600]).then((r) => r.rows[0].r), true);
  assert.deepEqual(await rowOf(db, P.Juliet), { score: 300, level: 4 }, 'Juliet falls back to her real 300, not a race raise');
  assert.equal(await db.query('select public.hold_run($1, $2) as r', [P.Kilo, kiloRuns[0].run_id]).then((r) => r.rows[0].r), true);
  assert.deepEqual(await rowOf(db, P.Kilo), { score: 300, level: 4 }, 'Kilo falls back past the old race raise of 400');
});

test('the repair changes nothing and says so when the plan 61 schema is not there yet', async () => {
  const db = await freshDb();
  await seed(db);
  await db.exec('drop function public.post_is_race(text, boolean, int, int) cascade');
  const before = await snapshot(db);
  await assert.rejects(db.exec(REPAIR), /paste db\/schema.sql \(plan 61\) first/);
  assert.deepEqual(await snapshot(db), before);
  assert.equal((await db.query("select to_regnamespace('plan61') is null as gone")).rows[0].gone, true, 'no kept schema made');
});
