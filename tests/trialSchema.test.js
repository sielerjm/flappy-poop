// 💪 Trials on the server (plan 33, Stage 3): db/schema.sql's trial_scores, the run row's trial fields,
// submit_trial_score, the hold, the board and the profile, in PGlite as the game's anon role. A trial
// board keys on (trial, rev); the best is kept per player; a post needs its run first (require_run);
// the server opens on TUNING.trials.from (utc_today(), which a test redefines: pinServerDay).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { freshDb, asAnon, id, SCHEMA, SUPABASE_PREAMBLE, pinServerDay } from './support/postgrest.js';
import { TUNING as T } from '../src/config.js';
import { TRIALS } from '../src/trials.js';
import { levelEnd } from '../src/logic.js';
import { BLANK_NAMES, KEPT_NAMES } from './support/names.js';

const FIXTURE = readFileSync(new URL('./fixtures/schema-applied.sql', import.meta.url), 'utf8');
const OPEN_DAY = '2027-01-05'; // a day the Trials are open (TUNING.trials.from is 2027-01-01)
const LEVEL = T.trials.level;

/** A database with the schema applied twice, its clock on `day`. */
async function dbOn(day = OPEN_DAY) {
  const db = await freshDb();
  await pinServerDay(db, day);
  return db;
}

const constraints = (db, table) =>
  db.query("select conname, pg_get_constraintdef(c.oid) as def from pg_constraint c join pg_class t on t.oid = c.conrelid where t.relname = $1 and c.contype = 'c' order by conname", [table])
    .then((r) => Object.fromEntries(r.rows.map((x) => [x.conname, x.def])));

/** One run_log row written by the owner (no run_row_problem: 3.1 is the table's shape). */
const logRow = (db, pid, runId, over = {}) => {
  const r = { mode: 'trial', trial: 'squeeze', trial_rev: 1, score: 30, level: LEVEL, ...over };
  return db.query(
    "insert into public.run_log (player_id, run_id, session, mode, day, score, level, version, trial, trial_rev) values ($1, $2, 'sessionAB12', $3, $4::date, $5, $6, '0.40.0', $7, $8)",
    [pid, runId, r.mode, r.day ?? null, r.score, r.level, r.trial, r.trial_rev],
  );
};
const heldRow = (db, pid, over = {}) => {
  const r = { board: 'trial', trial: 'squeeze', trial_rev: 1, score: 30, level: LEVEL, pipes: 30, ...over };
  return db.query(
    'insert into public.held_scores (player_id, board, day, name, score, level, pipes, trial, trial_rev) values ($1, $2, $3::date, $4, $5, $6, $7, $8, $9)',
    [pid, r.board, r.day ?? null, 'Held', r.score, r.level, r.pipes, r.trial, r.trial_rev],
  );
};

// --- 3.1: the table, the catalog, the widened run_log and held_scores --------------------------------

test('trial_catalog() lists exactly the TRIALS ids and revs, in order; anon cannot call it', async () => {
  const db = await freshDb();
  const rows = (await db.query('select id, rev from public.trial_catalog()')).rows;
  assert.deepEqual(rows, TRIALS.map((t) => ({ id: t.id, rev: t.rev })));
  assert.equal(rows.length, 7, 'push 1: tiers 1 and 2');
  await assert.rejects(asAnon(db, 'select * from public.trial_catalog()'), /permission denied/);
});

test('trial_scores: no role reads or writes it; one row per player, trial and rev; the board index; the checks', async () => {
  const db = await freshDb();
  for (const sql of ['select * from public.trial_scores', "insert into public.trial_scores (player_id, trial, rev, name, pipes) values ('a', 'squeeze', 1, 'x', 1)",
    'update public.trial_scores set pipes = 1', 'delete from public.trial_scores']) {
    await assert.rejects(asAnon(db, sql), /permission denied/, sql);
  }
  const P = id('TsP');
  const ins = (over = {}) => {
    const r = { pid: P, trial: 'squeeze', rev: 1, name: 'Trier', pipes: 12, ...over };
    return db.query('insert into public.trial_scores (player_id, trial, rev, name, pipes) values ($1, $2, $3, $4, $5)', [r.pid, r.trial, r.rev, r.name, r.pipes]);
  };
  await ins();
  await ins({ rev: 2 });
  await ins({ trial: 'tailgate' });
  await assert.rejects(ins(), /duplicate key/, 'one row per (player, trial, rev)');
  await assert.rejects(ins({ trial: 'fast_food', pipes: 10001 }), /check/, 'pipes at most 10000');
  await assert.rejects(ins({ trial: 'fast_food', pipes: -1 }), /check/);
  await assert.rejects(ins({ trial: 'fast_food', rev: 0 }), /check/);
  await assert.rejects(ins({ trial: 'fast_food', name: '' }), /check/);
  await assert.rejects(ins({ pid: 'short', trial: 'fast_food' }), /check/);
  const idx = (await db.query("select indexdef from pg_indexes where tablename = 'trial_scores'")).rows.map((r) => r.indexdef).join('\n');
  assert.match(idx, /trial_scores_board ON public\.trial_scores USING btree \(trial, rev, pipes DESC, posted_at\)/);
  assert.match(idx, /trial_scores_name_key/, 'name_blocked and player_by_name look names up');
  assert.equal((await db.query("select relrowsecurity from pg_class where relname = 'trial_scores'")).rows[0].relrowsecurity, true);
});

test('run_log takes mode trial, with its trial and rev, and only then; held_scores takes board trial the same way', async () => {
  const db = await freshDb();
  const P = id('TrP');
  await logRow(db, P, id('TrR1'));
  await assert.rejects(logRow(db, P, id('TrR2'), { trial: null }), /check/, 'a trial row names its trial');
  await assert.rejects(logRow(db, P, id('TrR3'), { trial_rev: null }), /check/, 'and its rev');
  await assert.rejects(logRow(db, P, id('TrR4'), { mode: 'single' }), /check/, 'a single row names no trial');
  await assert.rejects(logRow(db, P, id('TrR5'), { mode: 'daily', day: '2027-01-05' }), /check/, 'nor a Daily row');
  await logRow(db, P, id('TrR6'), { mode: 'single', trial: null, trial_rev: null, score: 5, level: 1 });
  await assert.rejects(logRow(db, P, id('TrR7'), { mode: 'challenge' }), /check/, 'no other mode');
  await heldRow(db, P);
  await assert.rejects(heldRow(db, P, { trial: null }), /check/);
  await assert.rejects(heldRow(db, P, { board: 'scores' }), /check/, 'a 🏆 hold names no trial');
  await heldRow(db, P, { board: 'scores', trial: null, trial_rev: null });
  await assert.rejects(heldRow(db, P, { board: 'medals', trial: null, trial_rev: null }), /check/);
});

test('the upgrade: over the live schema (tests/fixtures/schema-applied.sql), the alter lines widen run_log and held_scores, whose checks sit inside create table if not exists', async () => {
  const db = new PGlite();
  await db.exec(SUPABASE_PREAMBLE);
  await db.exec(FIXTURE);
  const P = id('TuP');
  await db.query("insert into public.run_log (player_id, run_id, session, mode, score, level, version) values ($1, $2, 'sessionAB12', 'single', 5, 1, '0.39.2')", [P, id('TuOld')]);
  await db.query("insert into public.held_scores (player_id, board, name, score, level) values ($1, 'scores', 'Old', 5, 1)", [P]);
  await db.exec(SCHEMA);
  await db.exec(SCHEMA);
  const held = await constraints(db, 'held_scores');
  assert.match(held.held_scores_board_check, /'trial'/, 'the board check takes trial on a live table too');
  assert.ok(held.held_scores_trial_check, 'the trial check is added on a live table');
  const runs = await constraints(db, 'run_log');
  assert.match(runs.run_log_mode_check, /'trial'/);
  assert.ok(runs.run_log_trial_check);
  await logRow(db, P, id('TuR1'));
  await heldRow(db, P);
  await assert.rejects(logRow(db, P, id('TuR2'), { trial: null }), /check/);
  await assert.rejects(heldRow(db, P, { trial: null }), /check/);
  assert.equal((await db.query('select count(*)::int as n from public.run_log where player_id = $1', [P])).rows[0].n, 2, 'the old row stays');
});

test("the privacy header names trial_scores among the tables no role may touch", () => {
  const header = SCHEMA.slice(0, SCHEMA.indexOf('-- One player across devices'));
  assert.match(header.replace(/\n--\s*/g, ' '), /nothing at all on [^.]*\btrial_scores\b/);
});

// --- 3.2: the run row's contract: trial and trial_rev beside mode; post_must_hold / post_run ----------------

let runSeq = 0;
/** A trial run row as the game sends it (src/runStats.js; plan 33, 4.2): score = its pipes, level TUNING.trials.level. */
function trialRow(over = {}) {
  runSeq += 1;
  const pipes = over.pipes ?? over.score ?? 30;
  const lengthMs = over.length_ms ?? 5000 + 1300 * pipes;
  const end = Date.now() - 1000;
  const r = {
    run_id: id(`TR${runSeq}`), session: 'sessionAB12', mode: 'trial', trial: 'squeeze', trial_rev: 1,
    score: pipes, level: LEVEL, toilet: false, won: false, started_at: end - lengthMs, ended_at: end, length_ms: lengthMs,
    paused_ms: 0, version: '0.40.0', data: { pipes, flaps: 3 * pipes }, ...over,
  };
  delete r.pipes;
  for (const k of Object.keys(r)) if (r[k] === undefined) delete r[k];
  return r;
}
/** Sends `rows` for `pid` through submit_runs (anon), then clears the 5 s pacing; the run ids stored and the reasons counted. */
async function sendRuns(db, pid, rows) {
  await db.query('delete from public.run_rejects');
  await asAnon(db, 'select public.submit_runs($1, $2::bigint, $3::jsonb)', [pid, Date.now(), JSON.stringify(rows)]);
  await db.query("update public.run_log set received_at = received_at - interval '6 seconds' where player_id = $1", [pid]);
  const stored = (await db.query('select run_id from public.run_log where player_id = $1', [pid])).rows.map((r) => r.run_id);
  const reasons = (await db.query('select reason, n from public.run_rejects order by reason')).rows;
  return { stored: rows.map((r) => stored.includes(r.run_id)), reasons: Object.fromEntries(reasons.map((r) => [r.reason, r.n])) };
}
/** One trial run stored for `pid`; its run id. */
const trialRun = async (db, pid, over = {}) => {
  const r = trialRow(over);
  const { stored } = await sendRuns(db, pid, [r]);
  assert.deepEqual(stored, [true], 'the trial run is stored');
  return r.run_id;
};
const singleRun = async (db, pid, score, level) => {
  const r = trialRow({ mode: 'single', trial: undefined, trial_rev: undefined, score, level, data: { pipes: score } });
  r.data.pipes = Math.max(levelEnd(level - 1, T), Math.min(score, levelEnd(level, T))); // inside the level's pairs (run_limits)
  const { stored } = await sendRuns(db, pid, [r]);
  assert.deepEqual(stored, [true], 'the single run is stored');
  return r.run_id;
};
const mustHold = (db, pid, score, trial = null, rev = null, day = null, level = LEVEL) =>
  db.query('select public.post_must_hold($1, false, $2, $3, $4::date, $5, $6) as r', [pid, score, level, day, trial, rev]).then((r) => r.rows[0].r);
const runBehind = (db, pid, score, trial = null, rev = null, day = null, level = LEVEL) =>
  db.query('select public.post_run($1, false, $2, $3, $4::date, $5, $6) as r', [pid, score, level, day, trial, rev]).then((r) => r.rows[0].r);
const requireRun = (db, on) => db.query('select public.admin_set_require_run($1)', [on]);

test('a trial run row names a trial the game has and a rev it has had, beside mode, and submit_runs stores both; a row of any other mode names neither', async () => {
  const db = await freshDb();
  const P = id('TcP');
  const good = trialRow({ trial: 'rush_hour' });
  assert.deepEqual((await sendRuns(db, P, [good])).stored, [true]);
  const stored = (await db.query('select mode, trial, trial_rev, score, level from public.run_log where run_id = $1', [good.run_id])).rows[0];
  assert.deepEqual(stored, { mode: 'trial', trial: 'rush_hour', trial_rev: 1, score: 30, level: LEVEL });
  const bad = [
    trialRow({ trial: undefined }),
    trialRow({ trial_rev: undefined }),
    trialRow({ trial: 'gauntlet' }), // push 2's, not in the catalog yet
    trialRow({ trial: 'SQUEEZE' }),
    trialRow({ trial_rev: 0 }),
    trialRow({ trial_rev: 2 }), // a rev the trial has not had
    trialRow({ trial_rev: '1' }),
    trialRow({ trial: 7 }),
    trialRow({ mode: 'single', score: 20, level: 2, data: { pipes: 20 } }), // a single row naming a trial
    trialRow({ mode: 'daily', day: '2027-01-05', trial: undefined, score: 20, level: 4 }), // a Daily naming a rev
  ];
  const Q = id('TcQ');
  const res = await sendRuns(db, Q, bad);
  assert.deepEqual(res.stored, bad.map(() => false));
  assert.deepEqual(res.reasons, { trial: bad.length });
});

test("a trial row's score runs to 10000 (a single row's to 1000), and only as its pipes", async () => {
  const db = await freshDb();
  const res = await sendRuns(db, id('TkP'), [trialRow({ pipes: 1500 }), trialRow({ pipes: 10000 })]);
  assert.deepEqual(res.stored, [true, true]);
  const over = await sendRuns(db, id('TkQ'), [trialRow({ pipes: 10001 })]);
  assert.deepEqual(over.stored, [false]);
});

test('post_must_hold and post_run are one function each, and match a trial post to an unheld run of its trial, rev and pipes; never to a single or Daily run, nor a trial run to a 🏆 or 🌞 post', async () => {
  const db = await freshDb();
  for (const fn of ['post_must_hold', 'post_run']) {
    const sigs = (await db.query("select pg_get_function_identity_arguments(p.oid) as a from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = $1", [fn])).rows.map((r) => r.a);
    assert.deepEqual(sigs, ['p_id text, p_toilet boolean, p_score integer, p_level integer, p_day date, p_trial text, p_rev integer'], `${fn}: one signature (PostgREST), the trial arguments last`);
  }
  const P = id('TmP');
  const T = await trialRun(db, P, { pipes: 30 });
  const S = await singleRun(db, P, 30, 3);
  assert.equal(await runBehind(db, P, 30, 'squeeze', 1), T, 'the trial run backs its trial post');
  assert.equal(await runBehind(db, P, 30), S, 'the 🏆 post is backed by the single run, as before');
  assert.equal(await runBehind(db, P, 30, 'tailgate', 1), null, 'another trial');
  assert.equal(await runBehind(db, P, 30, 'squeeze', 2), null, 'another rev');
  assert.equal(await runBehind(db, P, 31, 'squeeze', 1), null, 'other pipes');
  assert.equal(await mustHold(db, P, 30, 'squeeze', 1), false);
  assert.equal(await mustHold(db, P, 30, 'tailgate', 1), false, 'no run and require_run off: as a 🏆 post');
  await requireRun(db, true);
  assert.equal(await mustHold(db, P, 30, 'tailgate', 1), true, 'no run and require_run on: held');
  assert.equal(await mustHold(db, P, 30, 'squeeze', 1), false, 'its run backs it');
  await db.query('select public.hold_run($1, $2)', [P, T]);
  assert.equal(await mustHold(db, P, 30, 'squeeze', 1), true, 'its only run is held');
  assert.equal(await runBehind(db, P, 30, 'squeeze', 1), null);
  const Q = id('TmQ'); // only a trial run of 30 pipes at level 3
  await trialRun(db, Q, { pipes: 30 });
  assert.equal(await runBehind(db, Q, 30), null, 'a trial run backs no 🏆 post');
  assert.equal(await mustHold(db, Q, 30), true, 'so a 🏆 raise of the same numbers is held (require_run on)');
  assert.equal(await runBehind(db, Q, 30, null, null, '2027-01-05'), null, 'nor a 🌞 post');
  assert.equal(await mustHold(db, Q, 30, null, null, '2027-01-05'), true);
});

test("a counted online race replacing a device's row under its run id clears a trial's fields, so the race still counts", async () => {
  const db = await freshDb();
  const [h, g] = [id('TxH'), id('TxG')];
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
  const raceId = `match${String(mid).padStart(16, '0')}h`; // online_count_race's run id for the host's seat
  await trialRun(db, h, { run_id: raceId, pipes: 12 });
  await db.query('select public.online_count_race($1)', [mid]);
  const r = (await db.query('select mode, trial, trial_rev, score, version from public.run_log where player_id = $1 and run_id = $2', [h, raceId])).rows[0];
  assert.deepEqual(r, { mode: 'race', trial: null, trial_rev: null, score: 150, version: 'server' });
  assert.equal((await db.query('select count(*)::int as n from public.tournament_stats')).rows[0].n, 2, 'the race counted for both');
});

// --- 3.3: submit_trial_score --------------------------------------------------------------------------------

const VOID_OK = new Set(['ok', 'kept', 'not_open']);
/** A trial post as the game sends it (anon); its answer. */
const tpost = async (db, pid, name, pipes, trial = 'squeeze', rev = 1) => {
  const r = (await asAnon(db, 'select public.submit_trial_score($1, $2, $3, $4, $5) as r', [pid, name, trial, rev, pipes])).rows[0].r;
  assert.ok(VOID_OK.has(r), `an answer the game knows: ${r}`);
  return r;
};
/** Lets the next trial post of `pid` through the 5 s pacing. */
const tunpace = (db, pid) => Promise.all([
  db.query("update public.trial_scores set posted_at = posted_at - interval '6 seconds', updated_at = updated_at - interval '6 seconds' where player_id = $1", [pid]),
  db.query("update public.held_scores set posted_at = posted_at - interval '6 seconds' where player_id = $1", [pid]),
]);
const trow = (db, pid, trial = 'squeeze', rev = 1) =>
  db.query('select name, pipes from public.trial_scores where player_id = $1 and trial = $2 and rev = $3', [pid, trial, rev]).then((r) => r.rows[0] ?? null);
const theld = (db, pid) =>
  db.query("select trial, trial_rev, score, pipes, level, name, run_id, released_at from public.held_scores where player_id = $1 and board = 'trial' order by id", [pid]).then((r) => r.rows);
/** A trial run then its post, as the game sends them (run first); the post's answer. */
const flyAndPost = async (db, pid, name, pipes, trial = 'squeeze', rev = 1) => {
  await trialRun(db, pid, { pipes, trial, trial_rev: rev });
  return tpost(db, pid, name, pipes, trial, rev);
};

test("trials_from() is TUNING.trials.from; before it a trial post answers 'not_open' and writes nothing; from it the post lands", async () => {
  const db = await dbOn('2026-12-31');
  assert.equal((await db.query("select to_char(public.trials_from(), 'YYYY-MM-DD') as d")).rows[0].d, T.trials.from);
  await assert.rejects(asAnon(db, 'select public.trials_from()'), /permission denied/);
  const P = id('ToP');
  await trialRun(db, P, { pipes: 20 });
  assert.equal(await tpost(db, P, 'Early', 20), 'not_open');
  assert.equal(await trow(db, P), null);
  assert.deepEqual(await theld(db, P), []);
  assert.equal((await db.query('select count(*)::int as n from public.player_meta where player_id = $1', [P])).rows[0].n, 0, 'nothing written, the player not even seen');
  await pinServerDay(db, T.trials.from);
  assert.equal(await tpost(db, P, 'Early', 20), 'ok');
  assert.deepEqual(await trow(db, P), { name: 'Early', pipes: 20 });
});

test('submit_trial_score refuses bad input with a "bad ..." error and writes nothing', async () => {
  const db = await dbOn();
  const P = id('TbP');
  const call = (pid, name, trial, rev, pipes) => asAnon(db, 'select public.submit_trial_score($1, $2, $3, $4, $5)', [pid, name, trial, rev, pipes]);
  await assert.rejects(call('short', 'Name', 'squeeze', 1, 5), /bad player id/);
  await assert.rejects(call(null, 'Name', 'squeeze', 1, 5), /bad player id/);
  await assert.rejects(call(P, '', 'squeeze', 1, 5), /bad name/);
  await assert.rejects(call(P, 'x'.repeat(17), 'squeeze', 1, 5), /bad name/);
  await assert.rejects(call(P, 'Name', 'gauntlet', 1, 5), /bad trial/);
  await assert.rejects(call(P, 'Name', null, 1, 5), /bad trial/);
  await assert.rejects(call(P, 'Name', 'squeeze', 0, 5), /bad rev/);
  await assert.rejects(call(P, 'Name', 'squeeze', 2, 5), /bad rev/);
  await assert.rejects(call(P, 'Name', 'squeeze', null, 5), /bad rev/);
  await assert.rejects(call(P, 'Name', 'squeeze', 1, -1), /bad pipes/);
  await assert.rejects(call(P, 'Name', 'squeeze', 1, 10001), /bad pipes/);
  await assert.rejects(call(P, 'Name', 'squeeze', 1, null), /bad pipes/);
  assert.equal((await db.query('select count(*)::int as n from public.trial_scores')).rows[0].n, 0);
});

test("the best is kept per player, trial and rev: a first post 'ok', one that raises nothing under the same name 'kept' (nothing written), a higher one 'ok'; other trials are their own rows", async () => {
  const db = await dbOn();
  const P = id('TkP');
  assert.equal(await flyAndPost(db, P, 'Keeper', 30), 'ok');
  const first = (await db.query('select posted_at from public.trial_scores where player_id = $1', [P])).rows[0].posted_at;
  assert.equal(await flyAndPost(db, P, 'Keeper', 30), 'kept', 'a tie raises nothing');
  assert.equal(await flyAndPost(db, P, 'Keeper', 12), 'kept', 'nor a lower one, which writes nothing');
  assert.deepEqual(await trow(db, P), { name: 'Keeper', pipes: 30 });
  assert.equal((await db.query('select posted_at from public.trial_scores where player_id = $1', [P])).rows[0].posted_at.getTime(), first.getTime(), 'the tie-break time stays');
  await tunpace(db, P);
  assert.equal(await flyAndPost(db, P, 'Keeper', 44), 'ok');
  assert.deepEqual(await trow(db, P), { name: 'Keeper', pipes: 44 });
  await tunpace(db, P);
  assert.equal(await flyAndPost(db, P, 'Keeper', 9, 'tailgate'), 'ok', "another trial's first post");
  assert.deepEqual(await trow(db, P, 'tailgate'), { name: 'Keeper', pipes: 9 });
  assert.deepEqual(await trow(db, P), { name: 'Keeper', pipes: 44 });
});

test("a raise within 5 s of the player's last trial raise is refused 'too soon' (the game sends it again); a post that raises nothing is not paced", async () => {
  const db = await dbOn();
  const P = id('TpP');
  assert.equal(await flyAndPost(db, P, 'Pacer', 10), 'ok');
  await trialRun(db, P, { pipes: 20 });
  await assert.rejects(tpost(db, P, 'Pacer', 20), /too soon/);
  await trialRun(db, P, { pipes: 15, trial: 'tailgate' });
  await assert.rejects(tpost(db, P, 'Pacer', 15, 'tailgate'), /too soon/, 'across trials: per player');
  assert.equal(await tpost(db, P, 'Pacer', 5), 'kept', 'not paced');
  await tunpace(db, P);
  assert.equal(await tpost(db, P, 'Pacer', 20), 'ok', 'sent again after 5 s, it lands');
  assert.equal((await trow(db, P)).pipes, 20);
});

test("run first (require_run on): a post with no run behind it, or whose only run is held, is kept in held_scores and answered 'kept'; a backed one lands", async () => {
  const db = await dbOn();
  await requireRun(db, true);
  const P = id('TrP');
  assert.equal(await tpost(db, P, 'Runless', 25), 'kept', 'no run yet: held, and the game drops the post');
  assert.equal(await trow(db, P), null, 'no board row');
  assert.deepEqual((await theld(db, P)).map((h) => [h.trial, h.trial_rev, h.score, h.pipes, h.level, h.run_id]), [['squeeze', 1, 25, 25, LEVEL, null]]);
  await tunpace(db, P);
  const R = await trialRun(db, P, { pipes: 33 });
  await db.query('select public.hold_run($1, $2)', [P, R]);
  assert.equal(await tpost(db, P, 'Runless', 33), 'kept');
  assert.deepEqual((await theld(db, P)).map((h) => [h.score, h.run_id]), [[25, null], [33, R]], 'the held run named');
  await tunpace(db, P);
  assert.equal(await flyAndPost(db, P, 'Runless', 40), 'ok', 'a run that is not held backs its post');
  assert.deepEqual(await trow(db, P), { name: 'Runless', pipes: 40 });
});

test("a trial post follows the name claim: a name another player holds is 'name taken'; a raise renames the player's other trial rows", async () => {
  const db = await dbOn();
  const [A, B] = [id('TnA'), id('TnB')];
  await asAnon(db, 'select public.submit_score($1, $2, 50, false, 2)', [A, 'Owner']);
  await trialRun(db, B, { pipes: 10 });
  await assert.rejects(tpost(db, B, 'owner ', 10), /name taken/);
  assert.equal(await flyAndPost(db, B, 'Bee', 10), 'ok');
  await tunpace(db, B);
  assert.equal(await flyAndPost(db, B, 'Bee', 8, 'tailgate'), 'ok');
  await tunpace(db, B);
  assert.equal(await flyAndPost(db, B, 'Bumble', 11), 'ok');
  assert.deepEqual([await trow(db, B), await trow(db, B, 'tailgate')], [{ name: 'Bumble', pipes: 11 }, { name: 'Bumble', pipes: 8 }]);
});

// --- 3.4: holding a trial run, the fold, the name claim, a trial-only player found by name ---------------------

const hold = (db, pid, runId) => db.query('select public.hold_run($1, $2) as r', [pid, runId]).then((r) => r.rows[0].r);
const release = (db, pid, runId) => db.query('select public.release_run($1, $2) as r', [pid, runId]).then((r) => r.rows[0].r);
const flag = (db, name) => db.query('select public.admin_flag_player($1, null) as n', [name]).then((r) => r.rows[0].n);
const unflag = (db, name) => db.query('select public.admin_unflag_player($1) as n', [name]).then((r) => r.rows[0].n);
/** A trial run and its post; the run id. */
const flown = async (db, pid, name, pipes, trial = 'squeeze') => {
  const R = await trialRun(db, pid, { pipes, trial });
  await tpost(db, pid, name, pipes, trial);
  return R;
};

test('holding a trial run whose best the board shows moves its row to held_scores (no step back: the player has no row on that trial until they fly again); release puts it back', async () => {
  const db = await dbOn();
  const P = id('ThP');
  const R30 = await flown(db, P, 'Holder', 30);
  await tunpace(db, P);
  const R44 = await flown(db, P, 'Holder', 44);
  assert.deepEqual(await trow(db, P), { name: 'Holder', pipes: 44 });
  assert.equal(await hold(db, P, R44), true);
  assert.equal(await hold(db, P, R44), false, 'already held');
  assert.equal(await trow(db, P), null, 'the row leaves the board, as a held Daily row does');
  assert.deepEqual((await theld(db, P)).map((h) => [h.trial, h.trial_rev, h.score, h.pipes, h.level, h.name, h.run_id]), [['squeeze', 1, 44, 44, LEVEL, 'Holder', R44]]);
  assert.equal(await hold(db, P, R30), true, 'a run whose best the board does not show is held');
  assert.equal((await theld(db, P)).length, 1, 'and moves nothing');
  assert.equal(await release(db, P, R44), true);
  assert.deepEqual(await trow(db, P), { name: 'Holder', pipes: 44 });
  assert.notEqual((await theld(db, P))[0].released_at, null, 'nothing is lost: the held row is marked released');
  assert.equal(await release(db, P, R44), false, 'already released');
});

test('a held trial run with another unheld run of the same pipes leaves the row; holding a trial run moves no 🏆 or 🌞 row of the same numbers', async () => {
  const db = await dbOn();
  const P = id('TiP');
  const A = await trialRun(db, P, { pipes: 35 });
  await trialRun(db, P, { pipes: 35 });
  assert.equal(await tpost(db, P, 'Twice', 35), 'ok');
  await singleRun(db, P, 35, 3);
  await asAnon(db, 'select public.submit_score($1, $2, 35, false, 3)', [P, 'Twice']);
  assert.equal(await hold(db, P, A), true);
  assert.deepEqual(await trow(db, P), { name: 'Twice', pipes: 35 }, 'another run backs it');
  assert.deepEqual(await theld(db, P), []);
  assert.deepEqual((await db.query('select score, level from public.scores where player_id = $1', [P])).rows, [{ score: 35, level: 3 }], 'the 🏆 row stays');
  assert.equal((await db.query("select count(*)::int as n from public.held_scores where player_id = $1 and board <> 'trial'", [P])).rows[0].n, 0);
});

test('release keeps the larger best: a best flown since a hold stays; a post held at its run is released onto the board', async () => {
  const db = await dbOn();
  const P = id('TlP');
  const R44 = await flown(db, P, 'Larger', 44);
  await hold(db, P, R44);
  await tunpace(db, P);
  await flown(db, P, 'Larger', 50);
  assert.equal(await release(db, P, R44), true);
  assert.deepEqual(await trow(db, P), { name: 'Larger', pipes: 50 }, 'the 50 flown since stays');
  await tunpace(db, P);
  const R60 = await trialRun(db, P, { pipes: 60 });
  await hold(db, P, R60);
  assert.equal(await tpost(db, P, 'Larger', 60), 'kept', 'its only run is held');
  assert.deepEqual(await trow(db, P), { name: 'Larger', pipes: 50 });
  assert.equal(await release(db, P, R60), true);
  assert.deepEqual(await trow(db, P), { name: 'Larger', pipes: 60 });
});

test("a fold keeps the larger best per trial and rev, moves the merged rows and carries held trial posts; every kept row takes the kept player's latest trial name (plan 71)", async () => {
  const db = await dbOn();
  const [K, M] = [id('TfK'), id('TfM')];
  await flown(db, K, 'Keep', 20);
  await tunpace(db, K);
  await flown(db, K, 'Keep', 9, 'tailgate');
  await flown(db, M, 'Merge', 35);
  await tunpace(db, M);
  await flown(db, M, 'Merge', 7, 'tailgate');
  await tunpace(db, M);
  await flown(db, M, 'Merge', 4, 'heavy_load');
  await tunpace(db, M);
  const RH = await trialRun(db, M, { pipes: 50 });
  await hold(db, M, RH);
  assert.equal(await tpost(db, M, 'Merge', 50), 'kept');
  await asAnon(db, 'select public.merge_players($1, $2)', [K, M]);
  assert.deepEqual(await trow(db, K), { name: 'Keep', pipes: 35 }, "the larger best, under the kept player's name");
  assert.deepEqual(await trow(db, K, 'tailgate'), { name: 'Keep', pipes: 9 }, "the kept player's larger best stays");
  assert.deepEqual(await trow(db, K, 'heavy_load'), { name: 'Keep', pipes: 4 }, 'a trial only the merged player flew moves, under the same name');
  assert.equal((await db.query('select count(*)::int as n from public.trial_scores where player_id = $1', [M])).rows[0].n, 0);
  assert.deepEqual((await theld(db, K)).map((h) => h.pipes), [50], 'the held post follows');
  assert.equal(await release(db, K, RH), true, 'and its run');
  assert.equal((await trow(db, K)).pipes, 50);
});

test("a trial name is its player's on every board (name_blocked): another player's 🏆 or trial post under it is 'name taken'; a rename frees it", async () => {
  const db = await dbOn();
  const [P, O] = [id('TcP'), id('TcO')];
  await flown(db, P, 'Trialist', 12);
  await assert.rejects(asAnon(db, 'select public.submit_score($1, $2, 5, false, 1)', [O, 'TRIALIST']), /name taken/, 'not on 🏆');
  await trialRun(db, O, { pipes: 5 });
  await assert.rejects(tpost(db, O, 'trialist', 5), /name taken/, 'nor on a trial');
  assert.equal((await asAnon(db, 'select public.name_available($1, $2) as r', ['Trialist', O])).rows[0].r, false);
  assert.equal((await asAnon(db, 'select public.name_available($1, $2) as r', ['Trialist', P])).rows[0].r, true, 'its holder keeps it');
  await tunpace(db, P);
  await flown(db, P, 'Renamed', 13);
  assert.equal((await asAnon(db, 'select public.name_available($1, $2) as r', ['Trialist', O])).rows[0].r, true, 'a rename frees the old name');
});

test('the owner finds a player who has only flown trials by their trial name: flag hides them (admin_flagged names them), admin_runs lists their runs, unflag shows them', async () => {
  const db = await dbOn();
  const P = id('TgP');
  await flown(db, P, 'OnlyTrials', 22);
  assert.equal(await flag(db, 'onlytrials'), 1, 'found');
  assert.equal((await db.query('select public.player_hidden($1) as h', [P])).rows[0].h, true);
  assert.deepEqual((await db.query('select name from public.admin_flagged()')).rows.map((r) => r.name), ['OnlyTrials']);
  assert.equal((await db.query('select count(*)::int as n from public.admin_runs($1)', ['OnlyTrials'])).rows[0].n, 1);
  assert.equal(await unflag(db, 'OnlyTrials'), 1);
  assert.equal((await db.query('select public.player_hidden($1) as h', [P])).rows[0].h, false);
});

test('the upgrade, on: over the live schema, a trial run is stored, posted, held and released', async () => {
  const db = new PGlite();
  await db.exec(SUPABASE_PREAMBLE);
  await db.exec(FIXTURE);
  await db.exec(SCHEMA);
  await db.exec(SCHEMA);
  await pinServerDay(db, OPEN_DAY);
  await requireRun(db, true);
  const P = id('TuQ');
  const R = await flown(db, P, 'Upgraded', 27);
  assert.deepEqual(await trow(db, P), { name: 'Upgraded', pipes: 27 });
  assert.equal(await hold(db, P, R), true);
  assert.equal(await trow(db, P), null);
  assert.deepEqual((await theld(db, P)).map((h) => [h.trial, h.pipes, h.run_id]), [['squeeze', 27, R]]);
  assert.equal(await release(db, P, R), true);
  assert.deepEqual(await trow(db, P), { name: 'Upgraded', pipes: 27 });
});

// --- 3.5: trial_board, trial_bests, player_stats.trial -------------------------------------------------------

const tboard = (db, caller, trial = 'squeeze', limit = null, offset = null) =>
  asAnon(db, 'select * from public.trial_board($1, $2, coalesce($3::int, 10), coalesce($4::int, 0))', [caller, trial, limit, offset]).then((r) => r.rows);
const tboardDefault = (db, caller, trial = 'squeeze') => asAnon(db, 'select * from public.trial_board($1, $2)', [caller, trial]).then((r) => r.rows);
const bests = (db, pid) => asAnon(db, 'select public.trial_bests($1) as r', [pid]).then((r) => r.rows[0].r);
const stats = (db, { pid = null, name = null }) => asAnon(db, 'select public.player_stats($1, $2) as r', [pid, name]).then((r) => r.rows[0].r);
const line = (rows) => rows.map((r) => `${r.rank} ${r.name} ${r.pipes}${r.me ? ' me' : ''}`);
/** Writes a board straight into trial_scores (owner): [tag, name, pipes, seconds ago] each; their ids. */
async function seedBoard(db, rows, trial = 'squeeze', rev = 1) {
  const ids = {};
  for (const [tag, name, pipes, ago] of rows) {
    ids[tag] = id(tag);
    await db.query(`insert into public.trial_scores (player_id, trial, rev, name, pipes, posted_at, updated_at)
                    values ($1, $2, $3, $4, $5, now() - make_interval(secs => $6), now() - make_interval(secs => $6))`, [ids[tag], trial, rev, name, pipes, ago]);
  }
  return ids;
}

test("trial_board: a trial's board on its current rev, most pipes first and the earlier post first on a tie; the caller flagged, and appended with their true rank; the total; names and numbers, never ids", async () => {
  const db = await dbOn();
  const rows = [];
  for (let i = 1; i <= 14; i += 1) rows.push([`Tb${i}`, `P${i}`, 100 - i, 1000 - i]);
  rows.push(['TbTieA', 'TieEarly', 95, 2000], ['TbTieB', 'TieLate', 95, 10]); // a tie with P5 (95, 995 s ago)
  const ids = await seedBoard(db, rows);
  await seedBoard(db, [['TbOld', 'OldRev', 500, 50]], 'squeeze', 2); // a rev the catalog has not reached: never shown
  await seedBoard(db, [['TbOther', 'Elsewhere', 400, 50]], 'tailgate');
  const top = await tboardDefault(db, null);
  assert.equal(top.length, 10, 'the top 10 by default');
  assert.deepEqual(line(top).slice(3, 8), ['4 P4 96', '5 TieEarly 95', '6 P5 95', '7 TieLate 95', '8 P6 94'], 'a tie: the earlier post first');
  assert.ok(top.every((r) => r.total === 16 && r.me === false));
  assert.deepEqual(Object.keys(top[0]).sort(), ['me', 'name', 'pipes', 'rank', 'total']);
  const mine = await tboardDefault(db, ids.Tb14);
  assert.equal(mine.length, 11);
  assert.equal(line(mine).at(-1), '16 P14 86 me', 'appended with its true rank');
  assert.equal(line(await tboardDefault(db, ids.Tb2))[1], '2 P2 98 me', 'flagged on its own page, not appended');
  assert.deepEqual(line(await tboard(db, null, 'squeeze', 3, 10)), ['11 P9 91', '12 P10 90', '13 P11 89'], 'a page from p_offset');
  assert.deepEqual(await tboard(db, null, 'gauntlet'), [], 'a trial the catalog does not have');
  assert.deepEqual(line(await tboard(db, null, 'tailgate')), ['1 Elsewhere 400']);
  await assert.rejects(asAnon(db, 'select * from public.trial_rows(null, $1, 1)', ['squeeze']), /permission denied/, 'the rows helper is internal');
});

test('trial_board names a player by their 🏆 name when they have one, as the other boards do', async () => {
  const db = await dbOn();
  const P = id('TwP');
  await flown(db, P, 'TrialName', 15);
  await db.query("insert into public.scores (player_id, name, score, toilet, level) values ($1, 'BoardName', 10, false, 1)", [P]);
  assert.deepEqual(line(await tboard(db, null)), ['1 BoardName 15']);
});

test('a hidden player leaves every trial board but their own view of it; their held best is shown to them alone, at its rank', async () => {
  const db = await dbOn();
  const ids = await seedBoard(db, [['ThA', 'Ann', 40, 100], ['ThB', 'Bob', 20, 90]]);
  const H = id('ThH');
  const R = await flown(db, H, 'Hidey', 30);
  assert.deepEqual(line(await tboard(db, null)), ['1 Ann 40', '2 Hidey 30', '3 Bob 20']);
  await hold(db, H, R);
  assert.deepEqual(line(await tboard(db, ids.ThA)), ['1 Ann 40 me', '2 Bob 20'], 'held: gone for others');
  assert.deepEqual(line(await tboard(db, H)), ['1 Ann 40', '2 Hidey 30 me', '3 Bob 20'], 'but the held player sees their best');
  await release(db, H, R);
  assert.equal(await flag(db, 'Hidey'), 1);
  assert.deepEqual(line(await tboard(db, null)), ['1 Ann 40', '2 Bob 20'], 'hidden: gone for others');
  assert.ok((await tboard(db, null)).every((r) => r.total === 2), 'and from the count');
  assert.deepEqual(line(await tboard(db, H)), ['1 Ann 40', '2 Hidey 30 me', '3 Bob 20'], 'their own view unchanged');
  await unflag(db, 'Hidey');
  assert.deepEqual(line(await tboard(db, null)), ['1 Ann 40', '2 Hidey 30', '3 Bob 20'], 'unflagged: back');
});

test("trial_bests: the player's own bests, every trial and rev, each the higher of the stored row and a held post, with the stored row's own pipes (null when none, plan 71); by their own id (resolved), never by name", async () => {
  const db = await dbOn();
  const P = id('TtP');
  assert.deepEqual(await bests(db, P), [], 'none yet');
  assert.equal(await bests(db, 'not-an-id'), null);
  await flown(db, P, 'Bester', 26);
  await tunpace(db, P);
  await flown(db, P, 'Bester', 11, 'rush_hour');
  await tunpace(db, P);
  await db.query("insert into public.trial_scores (player_id, trial, rev, name, pipes, posted_at, updated_at) values ($1, 'squeeze', 2, 'Bester', 3, now() - interval '1 hour', now() - interval '1 hour')", [P]); // a later rev's row (after a retune)
  const R = await trialRun(db, P, { pipes: 31 });
  await hold(db, P, R);
  assert.equal(await tpost(db, P, 'Bester', 31), 'kept');
  await tunpace(db, P);
  await hold(db, P, await flown(db, P, 'Bester', 9, 'tailgate')); // its row moves to held_scores: nothing stored on tailgate
  assert.deepEqual(await bests(db, P), [
    { id: 'rush_hour', rev: 1, best: 11, stored: 11 },
    { id: 'squeeze', rev: 1, best: 31, stored: 26 },
    { id: 'squeeze', rev: 2, best: 3, stored: 3 },
    { id: 'tailgate', rev: 1, best: 9, stored: null },
  ], 'best is the higher of the two; stored is the stored row alone');
  const M = id('TtOld');
  await db.query('insert into public.player_aliases (alias_id, canonical_id) values ($1, $2)', [M, P]);
  assert.deepEqual((await bests(db, M)).length, 4, 'an old id reads the player it was merged into');
});

test("player_stats' trial: for each trial a player flew, their best and place on its current rev and their most pipes on any rev; by name as anyone sees it, by id with their own held best", async () => {
  const db = await dbOn();
  await seedBoard(db, [['TsA', 'Ann', 40, 100], ['TsB', 'Bob', 20, 90]]);
  const P = id('TsP');
  await flown(db, P, 'Statter', 30);
  await tunpace(db, P);
  await flown(db, P, 'Statter', 26, 'tailgate');
  await db.query("insert into public.trial_scores (player_id, trial, rev, name, pipes, posted_at) values ($1, 'peristalsis', 2, 'Statter', 60, now() - interval '1 hour')", [P]); // only a later rev's row
  const byName = await stats(db, { name: 'Statter' });
  assert.equal(byName.found, true);
  assert.equal(byName.name, 'Statter', 'a player with trial rows only is named by them');
  assert.deepEqual(byName.trial, [
    { id: 'squeeze', best: 30, place: 2, maxPipes: 30 },
    { id: 'tailgate', best: 26, place: 1, maxPipes: 26 },
    { id: 'peristalsis', best: null, place: null, maxPipes: 60 },
  ], 'in catalog order; no best or place on a rev not yet flown');
  await tunpace(db, P);
  const R = await trialRun(db, P, { pipes: 45 });
  await hold(db, P, R);
  assert.equal(await tpost(db, P, 'Statter', 45), 'kept');
  assert.deepEqual((await stats(db, { name: 'Statter' })).trial[0], { id: 'squeeze', best: 30, place: 2, maxPipes: 30 }, 'others see the stored best');
  assert.deepEqual((await stats(db, { pid: P })).trial[0], { id: 'squeeze', best: 45, place: 1, maxPipes: 45 }, 'their own device sees its held best');
  assert.deepEqual((await stats(db, { name: 'Ann' })).trial, [{ id: 'squeeze', best: 40, place: 1, maxPipes: 40 }], 'a trial-only player is found by their trial name');
  const none = id('TsNone');
  await asAnon(db, 'select public.submit_score($1, $2, 5, false, 1)', [none, 'NoTrials']);
  assert.deepEqual((await stats(db, { pid: none })).trial, [], 'never flown: an empty list');
});

test('anon may call submit_trial_score, trial_board and trial_bests, and nothing else of the trials; a signed-in device none of them', async () => {
  const db = await freshDb();
  const can = async (role, sig) => (await db.query(`select has_function_privilege($1, $2, 'execute') as r`, [role, sig])).rows[0].r;
  for (const sig of ['public.submit_trial_score(text, text, text, int, int)', 'public.trial_board(text, text, int, int)', 'public.trial_bests(text)']) {
    assert.equal(await can('anon', sig), true, sig);
    assert.equal(await can('authenticated', sig), false, sig);
  }
  for (const sig of ['public.trial_catalog()', 'public.trials_from()', 'public.trial_rows(text, text, int)',
    'public.post_must_hold(text, boolean, int, int, date, text, int)', 'public.post_run(text, boolean, int, int, date, text, int)']) {
    assert.equal(await can('anon', sig), false, sig);
    assert.equal(await can('authenticated', sig), false, sig);
  }
});

// --- 3.6: the board's index ---------------------------------------------------------------------------------

test("the board's rows come off the board index in its own order (trial and rev, most pipes, the earlier post: no sort), and a name lookup uses the name index", async () => {
  const db = await dbOn();
  await db.exec(`insert into public.trial_scores (player_id, trial, rev, name, pipes, posted_at)
                 select left(md5(c.id || ':' || g), 22), c.id, c.rev, 'N' || g, (g * 7919) % 500, now() - make_interval(secs => g)
                 from public.trial_catalog() c, generate_series(1, 300) g`);
  await db.exec('analyze public.trial_scores');
  await db.exec('set enable_seqscan = off; set enable_bitmapscan = off');
  const explain = async (sql) => (await db.query(`explain ${sql}`)).rows.map((r) => r['QUERY PLAN']).join('\n');
  // trial_rows' read of one board, in trial_board's ranking order.
  const board = await explain("select x.player_id, x.pipes, x.posted_at from public.trial_scores x where x.trial = 'squeeze' and x.rev = 1 order by x.pipes desc, x.posted_at asc");
  assert.match(board, /Index (Only )?Scan using trial_scores_board on trial_scores/, board);
  assert.doesNotMatch(board, /Sort/, 'the index gives the order');
  const named = await explain("select x.player_id from public.trial_scores x where public.name_key(x.name) = public.name_key('N7')");
  assert.match(named, /trial_scores_name_key/, named);
  await db.exec('reset enable_seqscan; reset enable_bitmapscan');
  assert.equal((await tboardDefault(db, null)).length, 10, 'the board still answers over 2,100 rows');
});

// --- plan 71: the name rule (D1), the trial rename (D4 (a)) and a board's unshowable rows (D2) ---------------------

test('submit_trial_score refuses a name blank once trimmed (each trimmed character alone) with "bad name" and writes nothing; names beside the set still post', async () => {
  const db = await dbOn();
  const P = id('TbnP');
  for (const { name, label } of BLANK_NAMES) {
    await assert.rejects(asAnon(db, 'select public.submit_trial_score($1, $2, $3, $4, $5)', [P, name, 'squeeze', 1, 5]), /bad name/, label);
  }
  assert.equal((await db.query('select count(*)::int as n from public.trial_scores')).rows[0].n, 0);
  assert.equal((await db.query("select count(*)::int as n from public.held_scores where board = 'trial'")).rows[0].n, 0);
  let k = 0;
  for (const name of KEPT_NAMES) {
    k += 1;
    assert.equal(await flyAndPost(db, id(`TknP${k}`), name, 5 + k), 'ok', JSON.stringify(name));
  }
});

test("a trial post that raises nothing still renames the player's trial rows (pipes and post time stay), paced like a post: a rename, raise or held post inside 5 s of the last trial post or rename is 'too soon'; a post under the name the rows have is not paced", async () => {
  const db = await dbOn();
  const [P, R] = [id('TrnP'), id('TrnR')];
  assert.equal(await flyAndPost(db, P, 'Alpha', 30), 'ok');
  await tunpace(db, P);
  assert.equal(await flyAndPost(db, P, 'Alpha', 9, 'tailgate'), 'ok');
  await tunpace(db, P);
  const at = (await db.query("select posted_at from public.trial_scores where player_id = $1 and trial = 'squeeze'", [P])).rows[0].posted_at;
  assert.equal(await tpost(db, P, 'Beta', 30), 'kept', 'a tie raises nothing');
  assert.deepEqual([await trow(db, P), await trow(db, P, 'tailgate')], [{ name: 'Beta', pipes: 30 }, { name: 'Beta', pipes: 9 }], 'every trial row of the player takes the new name');
  assert.equal((await db.query("select posted_at from public.trial_scores where player_id = $1 and trial = 'squeeze'", [P])).rows[0].posted_at.getTime(), at.getTime(), 'the tie-break time stays');
  await assert.rejects(tpost(db, P, 'Gamma', 12), /too soon/, 'a second rename inside 5 s');
  assert.equal((await trow(db, P)).name, 'Beta');
  assert.equal(await tpost(db, P, 'Beta', 12), 'kept', 'under the name the rows have: nothing to write, not paced');
  await trialRun(db, P, { pipes: 40 });
  await assert.rejects(tpost(db, P, 'Beta', 40), /too soon/, 'a raise inside 5 s of a rename');
  await requireRun(db, true);
  await assert.rejects(tpost(db, P, 'Gamma', 50), /too soon/, 'nor a held post (no run behind it), which would rename too');
  await requireRun(db, false);
  await trialRun(db, R, { pipes: 5 });
  await assert.rejects(tpost(db, R, 'beta', 5), /name taken/, 'the new name is the player\'s at once');
  assert.equal((await trow(db, P)).name, 'Beta');
  await tunpace(db, P);
  assert.equal(await tpost(db, P, 'Gamma', 12), 'kept');
  assert.deepEqual([await trow(db, P), await trow(db, P, 'tailgate')], [{ name: 'Gamma', pipes: 30 }, { name: 'Gamma', pipes: 9 }]);
  await tunpace(db, P);
  assert.equal(await tpost(db, P, 'Gamma', 40), 'ok', 'the raise lands once paced');
  assert.deepEqual(await trow(db, P), { name: 'Gamma', pipes: 40 });
});

test("a merge of two players with no 🏆 row leaves the kept player's trial rows under one name: the kept player's latest trial name, else the merged player's latest", async () => {
  const db = await dbOn();
  const put = (pid, trial, name, pipes, minsAgo) =>
    db.query('insert into public.trial_scores (player_id, trial, rev, name, pipes, posted_at, updated_at) values ($1, $2, 1, $3, $4, now() - make_interval(mins => $5), now() - make_interval(mins => $5))', [pid, trial, name, pipes, minsAgo]);
  const names = (pid) => db.query('select distinct name from public.trial_scores where player_id = $1 order by name', [pid]).then((r) => r.rows.map((x) => x.name));
  const [K, M] = [id('TmK'), id('TmM')];
  await put(K, 'squeeze', 'Kold', 10, 30);
  await put(K, 'tailgate', 'Know', 8, 3); // the kept player's latest name
  await put(M, 'squeeze', 'Mia', 50, 1);
  await put(M, 'heavy_load', 'Mia', 4, 1);
  await asAnon(db, 'select public.merge_players($1, $2)', [K, M]);
  assert.equal((await db.query('select count(*)::int as n from public.scores where player_id in ($1, $2)', [K, M])).rows[0].n, 0, 'no 🏆 row on either side');
  assert.deepEqual(await names(K), ['Know']);
  assert.deepEqual([await trow(db, K), await trow(db, K, 'tailgate'), await trow(db, K, 'heavy_load')], [{ name: 'Know', pipes: 50 }, { name: 'Know', pipes: 8 }, { name: 'Know', pipes: 4 }]);
  const [K2, M2] = [id('TmK2'), id('TmM2')];
  await put(M2, 'squeeze', 'Mo', 12, 20);
  await put(M2, 'tailgate', 'Max', 6, 2);
  await asAnon(db, 'select public.merge_players($1, $2)', [K2, M2]);
  assert.deepEqual(await names(K2), ['Max'], "a kept player with no trial row takes the merged player's latest");
  const board = async (trial) => (await asAnon(db, 'select * from public.trial_board(null, $1, 10)', [trial])).rows.map((r) => r.name);
  assert.deepEqual([await board('squeeze'), await board('tailgate')], [['Know', 'Max'], ['Know', 'Max']], 'one name on every trial board');
});

test("trial_board and player_stats leave out a row whose shown name (the 🏆 name, else its own) is blank once trimmed, before ranks are counted: no gap, the same total, every other place as before", async () => {
  const db = await dbOn();
  const put = (tag, name, pipes, minsAgo) =>
    db.query("insert into public.trial_scores (player_id, trial, rev, name, pipes, posted_at, updated_at) values ($1, 'squeeze', 1, $2, $3, now() - make_interval(mins => $4), now() - make_interval(mins => $4))", [id(tag), name, pipes, minsAgo]);
  const view = async (me = null) => (await asAnon(db, "select * from public.trial_board($1, 'squeeze', 10)", [me])).rows.map((r) => [r.rank, r.name, r.pipes, r.total, r.me]);
  const place = async (tag) => (await asAnon(db, 'select public.player_stats($1, null) as r', [id(tag)])).rows[0].r.trial.find((t) => t.id === 'squeeze')?.place ?? null;
  await put('TzA', 'Ada', 30, 9);
  await put('TzB', 'Ben', 20, 8);
  await put('TzC', 'Cy', 10, 7);
  const before = await view();
  const benBefore = await view(id('TzB'));
  assert.deepEqual(before.map((r) => r.slice(0, 4)), [[1, 'Ada', 30, 3], [2, 'Ben', 20, 3], [3, 'Cy', 10, 3]]);
  assert.equal(await place('TzB'), 2);
  await put('TzX', ' ', 25, 6); // stored before the rule
  await put('TzY', '  ', 40, 5);
  assert.deepEqual(await view(), before, 'left out before ranks: no gap, no placeholder, the same total');
  assert.deepEqual(await view(id('TzB')), benBefore, "another player's own place is unchanged");
  assert.equal(await place('TzB'), 2, "and so is the place on their profile and the 💪 overlay");
  assert.deepEqual((await view(id('TzX'))).filter((r) => r[4]), [], 'not even to its own player: there is no name to show');
  await db.query("insert into public.scores (player_id, name, score, toilet, level) values ($1, 'Zed', 5, false, 1)", [id('TzZ')]);
  await put('TzZ', '　', 15, 4);
  assert.deepEqual((await view()).map((r) => r.slice(0, 2)), [[1, 'Ada'], [2, 'Ben'], [3, 'Zed'], [4, 'Cy']], 'a 🏆 name that can be shown keeps the row');
});
