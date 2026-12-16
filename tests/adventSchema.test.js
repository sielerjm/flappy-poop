// Plan 17, Stage 2 (Advent), 2.4: the December rules in db/schema.sql, in PGlite as the game's anon role.
// utc_today() is the server's UTC day; each test moves it by redefining the function (the test hook),
// since the December rules key on the posted day. Off season the Daily keeps its first post; in
// December every post that raises the day's row is matched to its run (plan 30), the board keeps each
// player's best, and the 🎁 comes from the pieces table (a piece found on its own day).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, asAnon, id } from './support/postgrest.js';
import { TUNING as T } from '../src/config.js';
import { adventSeason, adventQualityLook, adventPiecePoints } from '../src/logic.js';

const DEC = '2026-12-05';

/** A fresh database whose clock says `day`. */
async function dbOn(day = DEC) {
  const db = await freshDb();
  await setDay(db, day);
  return db;
}
const setDay = (db, day) => db.exec(`create or replace function public.utc_today() returns date language sql stable as $$ select '${day}'::date $$`);
const levelOf = async (db, day) => (await db.query('select public.daily_level($1::date) as l', [day])).rows[0].l;
const post = async (db, pid, name, score, day = DEC, pipes = score) =>
  (await asAnon(db, 'select public.submit_daily_score($1, $2, $3::date, $4, $5, $6) as r', [pid, name, day, score, await levelOf(db, day), pipes])).rows[0].r;
/** Let the next post of everyone through the 5 s pacing. */
const unpace = (db) => db.exec("update public.daily_scores set submitted_at = submitted_at - interval '6 seconds'; update public.held_scores set posted_at = posted_at - interval '6 seconds'; update public.advent_pieces set submitted_at = submitted_at - interval '6 seconds'; update public.run_log set received_at = received_at - interval '6 seconds'");
const row = async (db, pid, day = DEC) => (await db.query('select score, pipes, submitted_at from public.daily_scores where player_id = $1 and day = $2::date', [pid, day])).rows[0] ?? null;
const board = async (db, caller = null, day = DEC) => (await asAnon(db, 'select * from public.daily_board($1, $2::date, 25)', [caller, day])).rows;

let runSeq = 0;
/** Store one Daily run for `pid` (submit_runs, as the game sends it), then clear the 5 s pacing. */
async function dailyRun(db, pid, score, day = DEC) {
  runSeq += 1;
  const end = Date.now() - 1000;
  const r = { run_id: id(`AdvR${runSeq}`), session: 'sessionAB12', mode: 'daily', day, score, level: await levelOf(db, day), toilet: false, won: false,
    started_at: end - 60000, ended_at: end, length_ms: 60000, paused_ms: 0, version: '0.33.0', data: { pipes: score } };
  await asAnon(db, 'select public.submit_runs($1, $2::bigint, $3::jsonb)', [pid, Date.now(), JSON.stringify([r])]);
  await db.query("update public.run_log set received_at = received_at - interval '6 seconds' where player_id = $1", [pid]);
  return r.run_id;
}
const hold = (db, pid, runId) => db.query('select public.hold_run($1, $2) as r', [pid, runId]).then((r) => r.rows[0].r);
const release = (db, pid, runId) => db.query('select public.release_run($1, $2) as r', [pid, runId]).then((r) => r.rows[0].r);
const pieces = async (db, pid, list) => (await asAnon(db, 'select public.submit_advent_piece($1, $2::jsonb) as r', [pid, JSON.stringify(list)])).rows[0].r;
const ownPieces = async (db, pid, season = 2026) => (await asAnon(db, 'select public.advent_progress($1, $2) as r', [pid, season])).rows[0].r;

const A = id('AdvAlice');
const B = id('AdvBob');

test('off season the Daily keeps the day\'s first post, as before', async () => {
  const db = await dbOn('2026-11-20');
  assert.equal(await post(db, A, 'Alice', 30, '2026-11-20'), 'ok');
  await unpace(db);
  assert.equal(await post(db, A, 'Alice', 50, '2026-11-20'), 'duplicate');
  assert.equal((await row(db, A, '2026-11-20')).score, 30);
});

test('December: a higher post raises the row, a lower or equal one is kept and writes nothing', async () => {
  const db = await dbOn();
  assert.equal(await post(db, A, 'Alice', 30), 'ok');
  await unpace(db);
  const first = await row(db, A);
  assert.equal(await post(db, A, 'Alice', 20), 'kept');
  assert.equal(await post(db, A, 'Alice', 30), 'kept', 'a tie keeps the earlier time');
  assert.deepEqual(await row(db, A), first, 'nothing written');
  assert.equal(await post(db, A, 'Alice', 44, DEC, 41), 'ok');
  const raised = await row(db, A);
  assert.deepEqual([raised.score, raised.pipes], [44, 41]);
  assert.ok(raised.submitted_at > first.submitted_at, 'the raise moves the time');
  assert.deepEqual((await board(db)).map((r) => [r.name, r.score]), [['Alice', 44]]);
});

test('December: a raise inside 5 s of the last is refused as too soon; a post that raises nothing is not limited', async () => {
  const db = await dbOn();
  assert.equal(await post(db, A, 'Alice', 30), 'ok');
  assert.equal(await post(db, A, 'Alice', 10), 'kept');
  await assert.rejects(post(db, A, 'Alice', 40), /too soon/);
  await unpace(db);
  assert.equal(await post(db, A, 'Alice', 40), 'ok');
});

test('December: every raise is matched to its run (plan 30); a held one is kept, shown only in the player\'s own row', async () => {
  const db = await dbOn();
  await dailyRun(db, A, 30);
  assert.equal(await post(db, A, 'Alice', 30), 'ok');
  await unpace(db);
  await hold(db, A, await dailyRun(db, A, 60));
  assert.equal(await post(db, A, 'Alice', 60), 'kept', 'its only run is held');
  assert.equal((await row(db, A)).score, 30, 'the board row stays');
  assert.deepEqual((await board(db)).map((r) => r.score), [30], 'others see 30');
  assert.deepEqual((await board(db, A)).map((r) => [r.score, r.me]), [[60, true]], 'Alice sees her held best in her own row');
  // require_run on: a raise with no run behind it is held too.
  await db.query('select public.admin_set_require_run(true)');
  await unpace(db);
  assert.equal(await post(db, B, 'Bob', 70), 'kept');
  assert.deepEqual((await board(db)).map((r) => r.name), ['Alice'], 'Bob is not on the board for others');
  assert.deepEqual((await board(db, B)).filter((r) => r.me).map((r) => r.score), [70]);
});

test('December: a held first post no longer blocks a later honest run that day', async () => {
  const db = await dbOn();
  await hold(db, A, await dailyRun(db, A, 90));
  assert.equal(await post(db, A, 'Alice', 90), 'kept');
  assert.equal(await row(db, A), null);
  await unpace(db);
  await dailyRun(db, A, 35);
  assert.equal(await post(db, A, 'Alice', 35), 'ok', 'off season this answered duplicate');
  assert.equal((await row(db, A)).score, 35);
  assert.deepEqual((await board(db, A)).filter((r) => r.me).map((r) => r.score), [90], 'her own row: the higher, held');
  assert.deepEqual((await board(db)).map((r) => r.score), [35]);
});

test('a 31 Dec run posted on 1 Jan keeps December\'s rule; 1 Jan\'s own Daily is one post again', async () => {
  const db = await dbOn('2027-01-01');
  assert.equal(await post(db, A, 'Alice', 30, '2026-12-31'), 'ok');
  await unpace(db);
  assert.equal(await post(db, A, 'Alice', 40, '2026-12-31'), 'ok', 'yesterday, in December');
  assert.equal(await post(db, A, 'Alice', 10, '2027-01-01'), 'ok');
  await unpace(db);
  assert.equal(await post(db, A, 'Alice', 50, '2027-01-01'), 'duplicate');
});

test('the 🎁 on a board row: that day\'s own piece, found that day; never 25 to 31 Dec', async () => {
  const db = await dbOn();
  for (const [p, n] of [[A, 'Alice'], [B, 'Bob']]) assert.equal(await post(db, p, n, 20), 'ok');
  assert.deepEqual((await pieces(db, A, [{ piece: 5, day: DEC }])).stored, [5]);
  const gifts = Object.fromEntries((await board(db)).map((r) => [r.name, r.gift]));
  assert.deepEqual(gifts, { Alice: true, Bob: false });
  // Bob finds piece 5 late (6 Dec): no 🎁 on 5 Dec's board.
  await setDay(db, '2026-12-06');
  await unpace(db);
  assert.deepEqual((await pieces(db, B, [{ piece: 5, day: '2026-12-06' }])).stored, [5]);
  assert.equal((await board(db, null, DEC)).find((r) => r.name === 'Bob').gift, false);
  // 25 Dec has no piece of its own.
  await setDay(db, '2026-12-25');
  await unpace(db);
  assert.equal(await post(db, A, 'Alice', 9, '2026-12-25'), 'ok');
  assert.deepEqual((await board(db, null, '2026-12-25')).map((r) => r.gift), [false]);
  const off = await dbOn('2026-11-20');
  assert.equal(await post(off, A, 'Alice', 9, '2026-11-20'), 'ok');
  assert.deepEqual((await board(off, null, '2026-11-20')).map((r) => r.gift), [false]);
});

test('submit_advent_piece: today or yesterday, in season, released, one per piece; a batch in one call; paced', async () => {
  const db = await dbOn();
  const r = await pieces(db, A, [{ piece: 5, day: DEC }, { piece: 4, day: '2026-12-04' }, { piece: 3, day: '2026-12-03' }, { piece: 6, day: DEC }]);
  assert.deepEqual(r, { stored: [5, 4], kept: [], refused: [3, 6] }, '3 Dec is two days back; piece 6 is not out on 5 Dec');
  await assert.rejects(pieces(db, A, [{ piece: 2, day: DEC }]), /too soon/);
  await unpace(db);
  assert.deepEqual(await pieces(db, A, [{ piece: 5, day: '2026-12-04' }, { piece: 1, day: DEC }]), { stored: [1], kept: [], refused: [5] }, 'piece 5 was not out on 4 Dec');
  await unpace(db);
  assert.deepEqual((await pieces(db, A, [{ piece: 1, day: DEC }])).stored, [1], 'a piece already stored counts as stored');
  assert.deepEqual(await ownPieces(db, A), [{ piece: 1, day: DEC }, { piece: 4, day: '2026-12-04' }, { piece: 5, day: DEC }]);
  const off = await dbOn('2026-11-30');
  assert.deepEqual((await pieces(off, A, [{ piece: 1, day: '2026-11-30' }])).refused, [1], 'out of season');
  for (const bad of [[], 'x', [{ piece: '1', day: DEC }], [{ piece: 1 }], Array.from({ length: 25 }, () => ({ piece: 1, day: DEC }))]) {
    await assert.rejects(pieces(db, B, bad), /bad pieces/, JSON.stringify(bad).slice(0, 40));
  }
  await assert.rejects(asAnon(db, 'select public.submit_advent_piece($1, $2::jsonb)', ['short', '[{"piece":1,"day":"2026-12-05"}]']), /bad player id/);
});

test('submit_advent_piece: a piece needs an unheld Daily run that day when one is held, or with require_run on (S12)', async () => {
  const db = await dbOn();
  assert.deepEqual((await pieces(db, A, [{ piece: 5, day: DEC }])).stored, [5], 'require_run off, no run: stored');
  await hold(db, B, await dailyRun(db, B, 10));
  assert.deepEqual(await pieces(db, B, [{ piece: 5, day: DEC }]), { stored: [], kept: [5], refused: [] }, 'its only run that day is held');
  await db.query('select public.admin_set_require_run(true)');
  const C = id('AdvCarol');
  assert.deepEqual((await pieces(db, C, [{ piece: 5, day: DEC }])).kept, [5], 'require_run on, no run');
  await unpace(db);
  await dailyRun(db, C, 12);
  assert.deepEqual((await pieces(db, C, [{ piece: 5, day: DEC }])).stored, [5], 'its run arrived: stored');
});

test('release_run puts a held December best back as the day\'s best', async () => {
  const db = await dbOn();
  await dailyRun(db, A, 30);
  assert.equal(await post(db, A, 'Alice', 30), 'ok');
  await unpace(db);
  const held = await dailyRun(db, A, 50);
  await hold(db, A, held);
  assert.equal(await post(db, A, 'Alice', 50), 'kept');
  assert.equal(await release(db, A, held), true);
  assert.equal((await row(db, A)).score, 50, 'the higher score, as on a December post');
  const off = await dbOn('2026-11-20');
  await dailyRun(off, A, 30, '2026-11-20');
  assert.equal(await post(off, A, 'Alice', 30, '2026-11-20'), 'ok');
  await unpace(off);
  await off.query("insert into public.held_scores (player_id, board, day, name, score, level, pipes) values ($1, 'daily', '2026-11-20', 'Alice', 50, $2, 50)", [A, await levelOf(off, '2026-11-20')]);
  const run50 = await dailyRun(off, A, 50, '2026-11-20');
  await hold(off, A, run50);
  await release(off, A, run50);
  assert.equal((await row(off, A, '2026-11-20')).score, 30, 'off season the first post stays');
});

test('a merge keeps the higher December best and every piece, at its earlier day', async () => {
  const db = await dbOn();
  assert.equal(await post(db, A, 'Alice', 30), 'ok');
  assert.equal(await post(db, B, 'Bob', 50), 'ok');
  await db.query("insert into public.daily_scores (player_id, day, name, score, level, pipes) values ($1, '2026-11-20', 'Alice', 9, $3, 9), ($2, '2026-11-20', 'Bob', 99, $3, 99)", [A, B, await levelOf(db, '2026-11-20')]);
  await db.query("insert into public.advent_pieces (player_id, season, piece, day) values ($1, 2026, 3, '2026-12-04'), ($2, 2026, 3, '2026-12-03'), ($2, 2026, 4, '2026-12-04')", [A, B]);
  await asAnon(db, 'select public.merge_players($1, $2)', [A, B]);
  assert.equal((await row(db, A)).score, 50, 'December: the higher');
  assert.equal((await row(db, A, '2026-11-20')).score, 9, 'off season: the kept player\'s row, as before');
  assert.deepEqual(await ownPieces(db, A), [{ piece: 3, day: '2026-12-03' }, { piece: 4, day: '2026-12-04' }]);
  assert.equal((await db.query('select count(*)::int as n from public.advent_pieces where player_id = $1', [B])).rows[0].n, 0);
  assert.deepEqual(await ownPieces(db, B), [{ piece: 3, day: '2026-12-03' }, { piece: 4, day: '2026-12-04' }], 'the merged id reads the kept player\'s');
});

/** 24 pieces for `pid`, each on its own day, then `late` moved to `lateDay`. */
async function fullSet(db, pid, lateDay = null, { count = 24 } = {}) {
  for (let k = 1; k <= count; k += 1) {
    const day = k === count && lateDay ? lateDay : `2026-12-${String(k).padStart(2, '0')}`;
    await db.query('insert into public.advent_pieces (player_id, season, piece, day) values ($1, 2026, $2, $3::date)', [pid, k, day]);
  }
}
const award = async (db, pid) => (await db.query('select public.advent_award($1, 2026) as a', [pid])).rows[0].a;

test('advent_award (S1, 26 Nov): 🎄 for all 24 by 24 Dec, late finds included; else 🌲 by 31 Dec; no tree below 24', async () => {
  const db = await dbOn('2026-12-31');
  await fullSet(db, A);
  assert.equal(await award(db, A), 'decorated', 'each on its own day');
  const lateButIn = id('AdvLate');
  await db.query("insert into public.advent_pieces (player_id, season, piece, day) select $1, 2026, k, '2026-12-24'::date from generate_series(1, 24) k", [lateButIn]);
  assert.equal(await award(db, lateButIn), 'decorated', 'all found on 24 Dec: still by 24 Dec');
  await fullSet(db, B, '2026-12-25');
  assert.equal(await award(db, B), 'plain', 'the last on 25 Dec');
  const C = id('AdvCarol');
  await fullSet(db, C, null, { count: 23 });
  assert.equal(await award(db, C), null, '23 pieces');
  assert.equal((await db.query('select public.advent_award($1, 2027) as a', [A])).rows[0].a, null, 'another season');
});

test('advent_board: most pieces, then most on their own day, then the earlier finish; hidden players out except to themselves', async () => {
  const db = await dbOn('2026-12-31');
  const names = { [A]: 'Alice', [B]: 'Bob', [id('AdvCarol')]: 'Carol', [id('AdvHidey')]: 'Hidey' };
  for (const [pid, name] of Object.entries(names)) await db.query("insert into public.daily_scores (player_id, day, name, score, level, pipes) values ($1, '2026-12-01', $2, 1, $3, 1)", [pid, name, await levelOf(db, '2026-12-01')]);
  await fullSet(db, A);
  await fullSet(db, B, '2026-12-25');
  await db.query("insert into public.advent_pieces (player_id, season, piece, day, submitted_at) values ($1, 2026, 1, '2026-12-01', now() - interval '1 day'), ($1, 2026, 2, '2026-12-02', now() - interval '1 day'), ($2, 2026, 1, '2026-12-01', now()), ($2, 2026, 2, '2026-12-02', now())", [id('AdvCarol'), id('AdvHidey')]);
  await db.query("select public.admin_flag_player('Hidey', 'test')");
  const rows = (await asAnon(db, 'select * from public.advent_board(null, 2026, 25)')).rows;
  assert.deepEqual(rows.map((r) => [r.rank, r.name, r.pieces, r.on_day, r.award, r.me, r.total]), [
    [1, 'Alice', 24, 24, 'decorated', false, 3],
    [2, 'Bob', 24, 23, 'plain', false, 3],
    [3, 'Carol', 2, 2, null, false, 3],
  ]);
  const hidey = (await asAnon(db, 'select * from public.advent_board($1, 2026, 25)', [id('AdvHidey')])).rows;
  assert.deepEqual(hidey.filter((r) => r.me).map((r) => [r.name, r.pieces]), [['Hidey', 2]], 'a hidden player still sees their own row');
  assert.equal((await asAnon(db, 'select * from public.advent_board(null, 2026, 1, 1)')).rows.map((r) => r.name).join(), 'Bob', 'a page from p_offset');
});

test('the December SQL: one submit_daily_score and one daily_board; the internals and the pieces table closed to anon; advent_season agrees with the game', async () => {
  const db = await dbOn();
  const n = async (name) => (await db.query('select count(*)::int as n from pg_proc where proname = $1', [name])).rows[0].n;
  for (const f of ['submit_daily_score', 'daily_board', 'submit_advent_piece', 'advent_progress', 'advent_board']) assert.equal(await n(f), 1, f);
  await assert.rejects(asAnon(db, 'select * from public.advent_pieces'), /permission denied/);
  for (const sql of ['select public.utc_today()', "select public.advent_season('2026-12-05')", `select public.advent_award('${A}', 2026)`]) {
    await assert.rejects(asAnon(db, sql), /permission denied/, sql);
  }
  for (const day of ['2026-11-30', '2026-12-01', '2026-12-24', '2026-12-25', '2026-12-31', '2027-01-01', '2027-12-15']) {
    assert.equal((await db.query('select public.advent_season($1::date) as s', [day])).rows[0].s, adventSeason(day, T), day);
  }
});

// ---------------------------------------------------------------------------
// Plan 54, Stage 3 (Q9, Q14 b, Q16 a): the server copy of each piece's Quality score. A piece found on its own day
// carries its score (0 to 10000, lower is rarer), the run of the day it showed on and the pipes flown before it, so a
// sign-out or a new phone gets its star back. Filled once (by the first submit or the back-fill), never "rarer wins";
// private to its owner, apart from the card's aggregate share.

const fill = async (db, pid, scores, season = 2026) =>
  (await asAnon(db, 'select public.fill_advent_quality($1, $2::int, $3::jsonb) as r', [pid, season, typeof scores === 'string' ? scores : JSON.stringify(scores)])).rows[0].r;
const share = async (db, pid, piece, season = 2026) => (await asAnon(db, 'select public.advent_quality_share($1, $2::int, $3::int) as r', [pid, season, piece])).rows[0].r;
const pieceRow = async (db, pid, piece, season = 2026) =>
  (await db.query("select to_char(day, 'YYYY-MM-DD') as day, submitted_at, quality, quality_run, quality_pipes from public.advent_pieces where player_id = $1 and season = $2 and piece = $3", [pid, season, piece])).rows[0] ?? null;
const scoreOf = (r) => (r ? [r.quality, r.quality_run, r.quality_pipes] : null);
const putPiece = (db, pid, piece, day, q = null, run = null, pipes = null, season = 2026) =>
  db.query('insert into public.advent_pieces (player_id, season, piece, day, quality, quality_run, quality_pipes) values ($1, $2, $3, $4::date, $5, $6, $7)', [pid, season, piece, day, q, run, pipes]);

test('quality columns: a score 0 to 10000, its run 1 or more, its pipes 0 or more, all three or none, only on the piece\'s own day', async () => {
  const db = await dbOn();
  await putPiece(db, A, 1, '2026-12-01', 0, 1, 0);
  await putPiece(db, A, 2, '2026-12-02', 10000, 32767, 900);
  await putPiece(db, A, 3, '2026-12-04');
  assert.deepEqual(scoreOf(await pieceRow(db, A, 2)), [10000, 32767, 900]);
  const bad = [
    [4, '2026-12-04', 10001, 1, 0, 'a score above 10000'],
    [4, '2026-12-04', -1, 1, 0, 'a negative score'],
    [4, '2026-12-04', 50, 0, 0, 'run 0'],
    [4, '2026-12-04', 50, 1, -1, 'negative pipes'],
    [4, '2026-12-04', 50, null, 3, 'a score without its run'],
    [4, '2026-12-04', 50, 2, null, 'a score without its pipes'],
    [4, '2026-12-04', null, 2, 3, 'a run and pipes without a score'],
    [4, '2026-12-05', 50, 2, 3, 'a late find with a score'],
  ];
  for (const [piece, day, q, run, pipes, why] of bad) await assert.rejects(putPiece(db, B, piece, day, q, run, pipes), /violates check constraint/, why);
});

test('submit_advent_piece keeps an on-day piece\'s q, run and pipes; a late piece stores none; the first row stays, as before', async () => {
  const db = await dbOn();
  const r = await pieces(db, A, [{ piece: 5, day: DEC, q: 3456, run: 4, pipes: 47 }, { piece: 4, day: '2026-12-04', q: 120, run: 9, pipes: 0 }, { piece: 3, day: DEC, q: 999, run: 2, pipes: 30 }]);
  assert.deepEqual(r, { stored: [5, 4, 3], kept: [], refused: [] });
  assert.deepEqual(scoreOf(await pieceRow(db, A, 5)), [3456, 4, 47], 'today\'s own piece');
  assert.deepEqual(scoreOf(await pieceRow(db, A, 4)), [120, 9, 0], 'yesterday\'s own piece, sent the next day');
  assert.deepEqual(scoreOf(await pieceRow(db, A, 3)), [null, null, null], 'piece 3 on 5 Dec is late: no score');
  await unpace(db);
  const before = await pieceRow(db, A, 5);
  assert.deepEqual((await pieces(db, A, [{ piece: 5, day: DEC, q: 1, run: 20, pipes: 400 }])).stored, [5], 'already stored counts as stored');
  assert.deepEqual(await pieceRow(db, A, 5), before, 'the first row stays: day, time and score (never rarer wins)');
  assert.deepEqual(await pieces(db, B, [{ piece: 5, day: DEC }]), { stored: [5], kept: [], refused: [] }, 'an older build sends no q');
  assert.deepEqual(scoreOf(await pieceRow(db, B, 5)), [null, null, null]);
});

test('submit_advent_piece: a junk or out-of-range q, run or pipes stores the piece with no score and never raises', async () => {
  const db = await dbOn();
  const junk = [
    { q: '5000', run: 1, pipes: 3 }, { q: -1, run: 1, pipes: 3 }, { q: 10001, run: 1, pipes: 3 }, { q: 12.5, run: 1, pipes: 3 },
    { q: null, run: 1, pipes: 3 }, { q: 50, run: 0, pipes: 3 }, { q: 50, run: 40000, pipes: 3 }, { q: 50, run: '2', pipes: 3 },
    { q: 50, run: 2, pipes: -3 }, { q: 50, run: 2, pipes: 1.5 }, { q: 50, run: 2, pipes: 1e12 }, { q: 50, run: 2 }, { q: 50, pipes: 3 },
    { q: 50, run: 2, pipes: [3] }, { q: { n: 5 }, run: 2, pipes: 3 },
  ];
  for (const [i, extra] of junk.entries()) {
    const pid = id(`AdvJunk${i}`);
    assert.deepEqual(await pieces(db, pid, [{ piece: 5, day: DEC, ...extra }]), { stored: [5], kept: [], refused: [] }, JSON.stringify(extra));
    assert.deepEqual(scoreOf(await pieceRow(db, pid, 5)), [null, null, null], JSON.stringify(extra));
  }
  // One junk score does not cost the batch its good one.
  assert.deepEqual((await pieces(db, A, [{ piece: 5, day: DEC, q: 'x', run: 1, pipes: 1 }, { piece: 4, day: '2026-12-04', q: 100, run: 1, pipes: 0 }])).stored, [5, 4]);
  assert.deepEqual([scoreOf(await pieceRow(db, A, 5)), scoreOf(await pieceRow(db, A, 4))], [[null, null, null], [100, 1, 0]]);
});

test('fill_advent_quality: fills a missing score on the player\'s on-day row once; day and time untouched; answers how many', async () => {
  const db = await dbOn('2026-12-10');
  await putPiece(db, A, 3, '2026-12-03');
  await putPiece(db, A, 2, '2026-12-04');
  await putPiece(db, A, 4, '2026-12-04', 900, 2, 10);
  await putPiece(db, A, 7, '2026-12-07');
  await db.query("update public.advent_pieces set submitted_at = '2026-12-07 10:00:00+00'");
  const before = await pieceRow(db, A, 3);
  const n = await fill(db, A, [
    { piece: 3, q: 2500, run: 7, pipes: 80 },
    { piece: 2, q: 10, run: 1, pipes: 0 }, // a late row: no score
    { piece: 4, q: 5, run: 1, pipes: 0 }, // already scored: first stored wins
    { piece: 6, q: 5, run: 1, pipes: 0 }, // no row
    { piece: 7, q: 'junk', run: 1, pipes: 0 }, // a junk score
    { piece: 25, q: 5, run: 1, pipes: 0 }, { q: 5, run: 1, pipes: 0 }, 'x', null,
  ]);
  assert.equal(n, 1);
  const after = await pieceRow(db, A, 3);
  assert.deepEqual(scoreOf(after), [2500, 7, 80]);
  assert.deepEqual([after.day, after.submitted_at], [before.day, before.submitted_at], 'the board\'s ties and submit\'s 5 s pacing read them');
  assert.deepEqual([scoreOf(await pieceRow(db, A, 2)), scoreOf(await pieceRow(db, A, 4)), scoreOf(await pieceRow(db, A, 7))], [[null, null, null], [900, 2, 10], [null, null, null]]);
  assert.equal(await fill(db, A, [{ piece: 3, q: 100, run: 1, pipes: 1 }]), 0, 'a second fill changes nothing');
  assert.deepEqual(scoreOf(await pieceRow(db, A, 3)), [2500, 7, 80]);
  // More than 24 entries, another season, an unknown or bad id, or a batch that is not a list: nothing filled, nothing raised.
  await putPiece(db, B, 7, '2026-12-07');
  const many = Array.from({ length: 25 }, () => ({ piece: 7, q: 40, run: 1, pipes: 1 }));
  assert.equal(await fill(db, B, many), 0);
  assert.equal(await fill(db, B, [{ piece: 7, q: 40, run: 1, pipes: 1 }], 2027), 0);
  assert.equal(await fill(db, id('AdvNobody'), [{ piece: 7, q: 40, run: 1, pipes: 1 }]), 0);
  assert.equal(await fill(db, 'short', [{ piece: 7, q: 40, run: 1, pipes: 1 }]), 0);
  for (const odd of ['{}', '"x"', '[]', 'null']) assert.equal(await fill(db, B, odd), 0, odd);
  assert.deepEqual(scoreOf(await pieceRow(db, B, 7)), [null, null, null]);
  assert.equal(await fill(db, B, [{ piece: 7, q: 40, run: 1, pipes: 1 }]), 1, 'a proper call still fills it');
});

test('advent_progress returns a scored row\'s quality, quality_run and quality_pipes, and only the piece and day of others', async () => {
  const db = await dbOn();
  await putPiece(db, A, 4, '2026-12-04', 4321, 3, 33);
  await putPiece(db, A, 2, '2026-12-03');
  await putPiece(db, A, 5, '2026-12-05');
  assert.deepEqual(await ownPieces(db, A), [
    { piece: 2, day: '2026-12-03' },
    { piece: 4, day: '2026-12-04', quality: 4321, quality_run: 3, quality_pipes: 33 },
    { piece: 5, day: '2026-12-05' },
  ]);
});

test('a merge keeps the earlier day\'s row with its score; on the same day the kept player\'s score, else the merged one\'s', async () => {
  const db = await dbOn('2026-12-10');
  await putPiece(db, A, 3, '2026-12-03', 4000, 1, 9);
  await putPiece(db, B, 3, '2026-12-03', 100, 8, 99); // same day, both scored: the kept player's
  await putPiece(db, A, 4, '2026-12-04');
  await putPiece(db, B, 4, '2026-12-04', 200, 2, 20); // same day, kept has none: the merged one's
  await putPiece(db, A, 5, '2026-12-06');
  await putPiece(db, B, 5, '2026-12-05', 300, 3, 30); // the merged one's earlier, on-day row
  await putPiece(db, A, 6, '2026-12-06', 600, 6, 60);
  await putPiece(db, B, 6, '2026-12-07'); // the kept one's earlier row stays
  await putPiece(db, A, 7, '2026-12-08', null);
  await putPiece(db, B, 7, '2026-12-07', null); // earlier, both unscored
  await db.query("update public.advent_pieces set submitted_at = case when player_id = $1 then '2026-12-08 10:00:00+00'::timestamptz else '2026-12-09 10:00:00+00'::timestamptz end", [A]);
  await asAnon(db, 'select public.merge_players($1, $2)', [A, B]);
  assert.deepEqual(await ownPieces(db, A), [
    { piece: 3, day: '2026-12-03', quality: 4000, quality_run: 1, quality_pipes: 9 },
    { piece: 4, day: '2026-12-04', quality: 200, quality_run: 2, quality_pipes: 20 },
    { piece: 5, day: '2026-12-05', quality: 300, quality_run: 3, quality_pipes: 30 },
    { piece: 6, day: '2026-12-06', quality: 600, quality_run: 6, quality_pipes: 60 },
    { piece: 7, day: '2026-12-07' },
  ]);
  const t = async (piece) => (await pieceRow(db, A, piece)).submitted_at.toISOString();
  assert.deepEqual([await t(3), await t(4), await t(5), await t(6)], ['2026-12-08T10:00:00.000Z', '2026-12-08T10:00:00.000Z', '2026-12-09T10:00:00.000Z', '2026-12-08T10:00:00.000Z'],
    'a same-day score moves alone; an earlier day brings its own time');
});

test('advent_quality_share (Q14 b, Q17 b): around the caller\'s own stored score, the piece\'s on-day scores as rare or rarer, of all its scored on-day finds; hidden players out; nothing without a score', async () => {
  const db = await dbOn('2026-12-10');
  const P = (k) => id(`AdvShare${k}`);
  for (const [k, q] of [[1, 500], [2, 2000], [3, 2000], [4, 7000]]) await putPiece(db, P(k), 3, '2026-12-03', q, 1, 10);
  await putPiece(db, P(5), 3, '2026-12-03'); // on its day, no score (gold): not counted, and no share of its own
  await putPiece(db, P(6), 3, '2026-12-05'); // late: not counted, no share
  await putPiece(db, P(7), 4, '2026-12-04', 100, 1, 1); // another piece
  await putPiece(db, P(8), 3, '2027-12-03', 100, 1, 1, 2027); // another season
  const H = id('AdvShareHidey');
  await putPiece(db, H, 3, '2026-12-03', 100, 1, 1);
  await db.query("insert into public.daily_scores (player_id, day, name, score, level, pipes) values ($1, '2026-12-03', 'Hidey', 1, $2, 1)", [H, await levelOf(db, '2026-12-03')]);
  assert.deepEqual(await share(db, P(2), 3), { at_or_rarer: 4, of: 5 }, 'before hiding: 100, 500, 2000, 2000 of five');
  await db.query("select public.admin_flag_player('Hidey', 'test')");
  assert.deepEqual(await share(db, P(2), 3), { at_or_rarer: 3, of: 4 }, 'a tie counts as rare as yours');
  assert.deepEqual(await share(db, P(1), 3), { at_or_rarer: 1, of: 4 });
  assert.deepEqual(await share(db, P(4), 3), { at_or_rarer: 4, of: 4 });
  assert.deepEqual(await share(db, H, 3), { at_or_rarer: 1, of: 5 }, 'a hidden player still counts their own row');
  for (const pid of [P(1), P(2), P(3), P(4), H]) {
    const s = await share(db, pid, 3);
    assert.ok(s.at_or_rarer >= 1 && s.at_or_rarer <= s.of, `never above its total, and never under one (yours): ${JSON.stringify(s)}`);
  }
  assert.deepEqual(await share(db, P(8), 3, 2027), { at_or_rarer: 1, of: 1 }, 'its own season only');
  assert.deepEqual(await share(db, P(7), 4), { at_or_rarer: 1, of: 1 }, 'its own piece only');
  // No stored score of that piece for the caller, or junk: nothing. There is no way to ask about a score that is not yours.
  for (const [pid, piece, season, why] of [[P(5), 3, 2026, 'on its day, no score'], [P(6), 3, 2026, 'late'], [P(1), 4, 2026, 'not found'], [P(1), 3, 2027, 'another season'],
    [id('AdvNobody'), 3, 2026, 'unknown id'], ['short', 3, 2026, 'bad id'], [null, 3, 2026, 'no id'], [P(1), 0, 2026, 'piece 0'], [P(1), 25, 2026, 'piece 25'], [P(1), null, 2026, 'no piece'], [P(1), 3, null, 'no season']]) {
    assert.equal(await share(db, pid, piece, season), null, why);
  }
  // A merged id reads the kept player's score.
  const M = id('AdvShareMerged');
  await putPiece(db, M, 9, '2026-12-09');
  await asAnon(db, 'select public.merge_players($1, $2)', [P(1), M]);
  assert.deepEqual(await share(db, M, 3), { at_or_rarer: 1, of: 4 });
});

test('the quality SQL: anon may run fill_advent_quality and advent_quality_share, authenticated and public may not; the parts helper is closed', async () => {
  const db = await dbOn();
  const can = async (role, fn) => (await db.query('select has_function_privilege($1, $2, \'execute\') as x', [role, fn])).rows[0].x;
  for (const fn of ['public.fill_advent_quality(text, int, jsonb)', 'public.advent_quality_share(text, int, int)']) {
    assert.equal(await can('anon', fn), true, `anon: ${fn}`);
    assert.equal(await can('authenticated', fn), false, `authenticated (and so public): ${fn}`);
  }
  for (const role of ['anon', 'authenticated']) assert.equal(await can(role, 'public.advent_quality_parts(jsonb)'), false, role);
  const n = async (name) => (await db.query('select count(*)::int as n from pg_proc where proname = $1', [name])).rows[0].n;
  for (const f of ['fill_advent_quality', 'advent_quality_share', 'advent_quality_parts', 'submit_advent_piece', 'advent_progress']) assert.equal(await n(f), 1, f);
});

test('advent_board leaves out a player whose shown name (the 🏆 name, else the latest 🌞 one) is blank once trimmed, before ranks are counted: every other place as before (plan 71)', async () => {
  const db = await dbOn('2026-12-31');
  const lv = await levelOf(db, '2026-12-01');
  const daily = (pid, name) => db.query("insert into public.daily_scores (player_id, day, name, score, level, pipes) values ($1, '2026-12-01', $2, 1, $3, 1)", [pid, name, lv]);
  const pieces = (pid, n, minsAgo) => db.query(
    "insert into public.advent_pieces (player_id, season, piece, day, submitted_at) select $1, 2026, p, make_date(2026, 12, p), now() - make_interval(mins => $3) from generate_series(1, $2::int) p",
    [pid, n, minsAgo]);
  const view = async (me = null) => (await asAnon(db, 'select * from public.advent_board($1, 2026, 25)', [me])).rows.map((r) => [r.rank, r.name, r.pieces, r.total, r.me]);
  const [Ada, Ben, Cy, X, Z] = ['AdvBnA', 'AdvBnB', 'AdvBnC', 'AdvBnX', 'AdvBnZ'].map(id);
  await daily(Ada, 'Ada');
  await pieces(Ada, 5, 9);
  await daily(Ben, 'Ben');
  await pieces(Ben, 3, 8);
  await daily(Cy, 'Cy');
  await pieces(Cy, 1, 7);
  const before = await view();
  const benBefore = await view(Ben);
  assert.deepEqual(before.map((r) => r.slice(0, 4)), [[1, 'Ada', 5, 3], [2, 'Ben', 3, 3], [3, 'Cy', 1, 3]]);
  await daily(X, ' '); // stored before the rule
  await pieces(X, 4, 6);
  assert.deepEqual(await view(), before, 'left out before ranks: no gap, the same total');
  assert.deepEqual(await view(Ben), benBefore, "another player's own place is unchanged");
  assert.deepEqual((await view(X)).filter((r) => r[4]), [], 'not even to its own player');
  await db.query("insert into public.scores (player_id, name, score, toilet, level) values ($1, 'Zed', 5, false, 1)", [Z]);
  await daily(Z, ' ');
  await pieces(Z, 2, 5);
  assert.deepEqual((await view()).map((r) => r.slice(0, 2)), [[1, 'Ada'], [2, 'Ben'], [3, 'Zed'], [4, 'Cy']], 'a 🏆 name that can be shown keeps the row');
});

// ---------------------------------------------------------------------------
// Plan 73 (D1, D2, D4, D7): a piece's tier and its points on the server. advent_tier is the client's adventQualityLook
// (poor -1, gold read as Common 0, else the cuts the score is at or under); the 🧩 board ranks by points; each profile
// carries this season's count per tier. The score itself stays private (advent_progress, advent_quality_share unchanged).

const tierOf = async (db, day, piece, q) => (await db.query('select public.advent_tier($1::date, $2::int, $3::int) as t', [day, piece, q])).rows[0].t;
/** adventQualityLook's answer as the server's tier: poor -1, gold (an on-day piece with no score) Common 0. */
const lookTier = (look) => (look === 'poor' ? -1 : look === 'gold' ? 0 : look);

test('advent_tier (plan 73) is adventQualityLook: -1 off its day whatever it holds, 0 on its day with no score (gold as Common), else the cuts the score is at or under', async () => {
  const db = await dbOn('2026-12-15');
  const cases = [['2026-12-05', 4, 500, false], ['2026-12-05', 4, null, false], ['2026-12-04', 4, null, true]];
  for (const q of [0, 1000, 1001, 2500, 2501, 4500, 4501, 7000, 7001, 10000]) cases.push(['2026-12-04', 4, q, true]);
  for (const [day, piece, q, onDay] of cases) {
    const look = adventQualityLook(q === null ? undefined : { q }, onDay, T);
    assert.equal(await tierOf(db, day, piece, q), lookTier(look), `${day} piece ${piece} q ${q}: ${look}`);
  }
  assert.deepEqual([await tierOf(db, '2026-12-04', 4, 1000), await tierOf(db, '2026-12-04', 4, 10000)], [4, 0], 'Legendary at the last cut, Common at the plainest');
  const can = async (role, fn) => (await db.query('select has_function_privilege($1, $2, \'execute\') as x', [role, fn])).rows[0].x;
  for (const fn of ['public.advent_tier(date, int, int)', 'public.advent_points(int)']) {
    for (const role of ['anon', 'authenticated']) assert.equal(await can(role, fn), false, `${role}: ${fn} is internal`);
  }
});

test('advent_board (plan 73, D1, D2): points first (Poor 1, Common 2 to Legendary 6; gold as Common), then pieces, then on-day pieces; fewer but rarer pieces rank above', async () => {
  const db = await dbOn('2026-12-15');
  const lv = await levelOf(db, '2026-12-01');
  const P = { Ra: id('AdvPtsRa'), Bi: id('AdvPtsBi'), Mx: id('AdvPtsMx'), Fw: id('AdvPtsFw') };
  for (const [name, pid] of Object.entries(P)) await db.query("insert into public.daily_scores (player_id, day, name, score, level, pipes) values ($1, '2026-12-01', $2, 1, $3, 1)", [pid, name, lv]);
  const on = (k) => `2026-12-${String(k).padStart(2, '0')}`;
  // Ra: three Legendary pieces (18 points, 3 pieces).
  for (const k of [1, 2, 3]) await putPiece(db, P.Ra, k, on(k), 500, 1, 1);
  // Bi: eight on-day pieces with no score (gold as Common: 16 points, 8 pieces, 8 on their day).
  for (let k = 1; k <= 8; k += 1) await putPiece(db, P.Bi, k, on(k));
  // Mx: five gold, a Rare (4) and two late (1 each): 16 points, 8 pieces, 6 on their day.
  for (let k = 1; k <= 5; k += 1) await putPiece(db, P.Mx, k, on(k));
  await putPiece(db, P.Mx, 6, on(6), 3000, 1, 1);
  await putPiece(db, P.Mx, 7, on(9));
  await putPiece(db, P.Mx, 8, on(9));
  // Fw: Legendary, Legendary, Rare: 16 points, 3 pieces.
  await putPiece(db, P.Fw, 1, on(1), 500, 1, 1);
  await putPiece(db, P.Fw, 2, on(2), 900, 1, 1);
  await putPiece(db, P.Fw, 3, on(3), 4000, 1, 1);
  const rows = (await asAnon(db, 'select * from public.advent_board($1, 2026, 25)', [P.Mx])).rows;
  assert.deepEqual(rows.map((r) => [r.rank, r.name, r.points, r.pieces, r.on_day, r.me, r.total]), [
    [1, 'Ra', 18, 3, 3, false, 4],
    [2, 'Bi', 16, 8, 8, false, 4],
    [3, 'Mx', 16, 8, 6, true, 4],
    [4, 'Fw', 16, 3, 3, false, 4],
  ]);
  const fields = (await asAnon(db, 'select * from public.advent_board(null, 2026, 1)')).fields.map((f) => f.name);
  assert.deepEqual(fields, ['rank', 'name', 'pieces', 'points', 'on_day', 'award', 'me', 'total'], 'points comes after pieces');
});

test('advent_board (plan 73, D2, stage review): on equal points more pieces rank above more on-day pieces; on equal points, pieces and on-day the earlier last find ranks above', async () => {
  const db = await dbOn('2026-12-15');
  const lv = await levelOf(db, '2026-12-01');
  const P = { La: id('AdvKeyLa'), Go: id('AdvKeyGo'), Ea: id('AdvKeyEa'), Lt: id('AdvKeyLt') };
  for (const [name, pid] of Object.entries(P)) await db.query("insert into public.daily_scores (player_id, day, name, score, level, pipes) values ($1, '2026-12-01', $2, 1, $3, 1)", [pid, name, lv]);
  // Go: two gold pieces (4 points, 2 pieces, 2 on their day). La: four late pieces (4 points, 4 pieces, none on their day).
  await putPiece(db, P.Go, 1, '2026-12-01');
  await putPiece(db, P.Go, 2, '2026-12-02');
  for (const k of [1, 2, 3, 4]) await putPiece(db, P.La, k, '2026-12-10');
  // Ea and Lt: one Common piece each (2 points, 1 piece, 1 on its day); Ea's came in first.
  await putPiece(db, P.Ea, 5, '2026-12-05');
  await putPiece(db, P.Lt, 5, '2026-12-05');
  await db.query("update public.advent_pieces set submitted_at = case when player_id = $1 then now() - interval '2 hours' else now() - interval '1 hour' end where player_id in ($1, $2)", [P.Ea, P.Lt]);
  const rows = (await asAnon(db, 'select * from public.advent_board(null, 2026, 25)')).rows;
  assert.deepEqual(rows.map((r) => [r.rank, r.name, r.points, r.pieces, r.on_day]), [
    [1, 'La', 4, 4, 0],
    [2, 'Go', 4, 2, 2],
    [3, 'Ea', 2, 1, 1],
    [4, 'Lt', 2, 1, 1],
  ]);
});

const profileOf = async (db, pid, name) => (await asAnon(db, 'select public.player_stats($1, $2) as r', [pid, name])).rows[0].r;
const zeroTiers = { poor: 0, common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0 };

test('player_stats.advent (plan 73, D7): the season of utc_today, its pieces, points and a count per tier, by id and by name; zeros with none; nothing for a hidden player by name', async () => {
  const db = await dbOn('2026-12-15');
  const lv = await levelOf(db, '2026-12-01');
  const [Pr, Ze] = [id('AdvProf'), id('AdvZero')];
  for (const [pid, name] of [[Pr, 'Prof'], [Ze, 'Zero']]) await db.query("insert into public.daily_scores (player_id, day, name, score, level, pipes) values ($1, '2026-12-01', $2, 1, $3, 1)", [pid, name, lv]);
  await putPiece(db, Pr, 1, '2026-12-01', 500, 1, 1); // Legendary 6
  await putPiece(db, Pr, 2, '2026-12-02', 2000, 1, 1); // Epic 5
  await putPiece(db, Pr, 3, '2026-12-03', 3000, 1, 1); // Rare 4
  await putPiece(db, Pr, 4, '2026-12-04', 5000, 1, 1); // Uncommon 3
  await putPiece(db, Pr, 5, '2026-12-05', 8000, 1, 1); // Common 2
  await putPiece(db, Pr, 6, '2026-12-06'); // gold: Common 2
  await putPiece(db, Pr, 7, '2026-12-09'); // late: Poor 1
  await putPiece(db, Pr, 3, '2027-12-03', 100, 1, 1, 2027); // another season: not counted
  const want = { season: 2026, pieces: 7, points: 23, tiers: { poor: 1, common: 2, uncommon: 1, rare: 1, epic: 1, legendary: 1 } };
  assert.deepEqual((await profileOf(db, Pr, null)).advent, want, 'by id');
  assert.deepEqual((await profileOf(db, null, 'Prof')).advent, want, 'by name');
  assert.deepEqual((await profileOf(db, null, 'Zero')).advent, { season: 2026, pieces: 0, points: 0, tiers: zeroTiers }, 'zeros with no pieces');
  await db.query("select public.admin_flag_player('Prof', 'test')");
  assert.deepEqual(await profileOf(db, null, 'Prof'), { found: false }, 'a hidden player by name: nothing');
  assert.deepEqual((await profileOf(db, Pr, null)).advent, want, 'their own device still sees theirs');
  await setDay(db, '2027-01-02');
  assert.deepEqual((await profileOf(db, Pr, null)).advent, { season: 2027, pieces: 1, points: 6, tiers: { ...zeroTiers, legendary: 1 } }, 'a new year: that season\'s pieces only');
});

test('points parity (plan 73, D1): advent_points(advent_tier(...)) is adventPiecePoints for all seven looks (poor, gold, tiers 0 to 4)', async () => {
  const db = await dbOn('2026-12-15');
  const cases = [['poor', '2026-12-05', null], ['gold', '2026-12-04', null], [0, '2026-12-04', 9000], [1, '2026-12-04', 6000], [2, '2026-12-04', 3000], [3, '2026-12-04', 2000], [4, '2026-12-04', 500]];
  for (const [look, day, q] of cases) {
    assert.equal(adventQualityLook(q === null ? undefined : { q }, day === '2026-12-04', T), look, `the case is ${look}`);
    const sql = (await db.query('select public.advent_points(public.advent_tier($1::date, 4, $2::int)) as p', [day, q])).rows[0].p;
    assert.equal(sql, adventPiecePoints(look, T), `${look}`);
  }
});
