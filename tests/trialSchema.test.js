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
