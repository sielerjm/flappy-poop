-- Plan 61 (1 Dec 2026): the one-off repair of the 🏆 rows a race score raised.
--
-- From 0.28.0 (24 Nov) to 0.39.1 every race score (split-screen and online) also posted to the 🏆
-- board, so a revive-inflated race score became some players' singleplayer best. db/schema.sql (plan
-- 61, stamp b59896c479f40a05 or later) stops any race score raising a 🏆 row; this file puts back the
-- rows a race had already raised. It is not part of db/schema.sql: the stamp, `npm run schema:check`
-- and the upgrade test never run it.
--
-- How to apply (owner, Supabase SQL editor), once, AFTER db/schema.sql is live: paste this whole file
-- and Run. It stops at once, changing nothing, if the schema is not there yet. Every change is made
-- by the one DO statement below, which is atomic by itself: an error anywhere in it changes nothing,
-- however the editor groups statements (the CREATE ... IF NOT EXISTS before it only make empty private
-- tables and the undo function). The last result is a count of what it did. Safe to re-run: a second
-- paste finds nothing to change.
--
-- What the DO statement does, in order:
--   0. Takes the 🏆 board's lock (pg_advisory_xact_lock(hashtext('board:scores'))), as board_post does.
--   1. Picks the affected rows: off the toilet, whose current best was set by a race (the latest
--      score_steps row at the row's score names a run_log row of mode 'race'; plan 61's diagnostic 0.0).
--      Copies each whole into plan61.scores_before (kept, for the undo).
--   2. Sets each to the player's best singleplayer score: the greater of their best score_steps entry
--      off the toilet whose run is neither held nor a race (or has no run: a seed row, or a post from
--      before plan 30) and their best unheld single run in run_log, never above the row's current
--      score, with that entry's level and time. A best that came from a run (a single run flown after
--      the race raise and below it, which wrote no step) gets its score_steps row, so hold_run can fall
--      back to it later; each step written is kept in plan61.steps_added. With neither, the row is
--      deleted (the player's only 🏆 score was a race; their 🏅 row keeps their name).
--   3. Moves each held 🏆 post that the live rule now refuses (post_is_race: a race run explains it and
--      no unheld single run does) out of held_scores into plan61.held_before, whole, so own_best stops
--      showing it to its owner. Moved rather than marked released: released_at means "went onto the
--      board through release_run", so setting it would make that history lie, and a note column would
--      widen a live table for a one-off. Nothing is deleted that is not kept.
--   4. Writes each removed race best (step 1's score and level), every other race-backed score_steps
--      row of those players (a player raised by two races, 400 then 500 over a real 300, had both pulled
--      onto their devices: retracting only 500 would leave 400 as that device's best, posted and ignored,
--      so a real 350 would never post; stage review, 1 Dec), and each moved held post into
--      public.score_retractions, except where an unheld single run of that score and level exists
--      (then it is a real run too). The new client drops a matching score from the player's own saves
--      (own_retractions), and board_post refuses a post equal to one (a stale device, or a race whose
--      run left run_log after 90 days). Each retraction written is kept in plan61.retractions_written.
--   5. Moves every race-backed score_steps row, of every player, out of score_steps into
--      plan61.steps_moved, whole. hold_run falls back to "the best before" through score_steps and skips
--      a race-backed step only while run_log still holds that race run (90 days): from about 22 Feb 2027
--      a hold could otherwise put an old race score back on the board (stage re-review, 1 Dec). No race
--      raise can be written after the schema paste, so score_steps then holds singleplayer raises only.
--      Paste this file before the race runs of late November leave run_log (about 22 Feb 2027): after
--      that it can no longer tell a race raise from any other.
-- Left alone: toilet rows; rows whose best a single run set (their race raises still move, step 5); held posts with no race run behind them
-- (a forged post looks the same; read them by eye with 0.0's third query); 👑 counters and badges
-- (plan 61, D4 a). No id is shown.
--
-- Check: plan 61's diagnostic 0.0 again: its first query returns no rows.
-- Undo (owner): select plan61.undo_repair();
--   Each kept row goes back to its race best (never below what the row holds by then, so a score
--   flown since is kept), the steps it wrote go, the race raises it moved come back, the held posts
--   go back to held_scores, the retractions it wrote go, and the kept tables are emptied. A paste of this file afterwards repairs
--   again. Ids are resolved first (resolve_player), so a merge since then is followed.
-- When sure (no undo after it): drop schema plan61 cascade;

do $$
begin
  if to_regclass('public.score_retractions') is null
     or to_regprocedure('public.post_is_race(text, boolean, integer, integer)') is null then
    raise exception 'plan 61: paste db/schema.sql (plan 61) first; nothing was changed';
  end if;
end;
$$;

-- The private schema: not exposed to the Data API, no rights for anon or authenticated, RLS on every
-- table. Player ids act as the login, so these copies must never be readable.
create schema if not exists plan61;
revoke all on schema plan61 from public, anon, authenticated;

create table if not exists plan61.scores_before (   -- step 1: each affected public.scores row, whole
  player_id  text not null,
  name       text not null,
  score      int  not null,
  toilet     boolean not null,
  level      int  not null,
  updated_at timestamptz not null,
  hidden     boolean not null,
  kept_at    timestamptz not null default now(),
  primary key (player_id, toilet)
);
create table if not exists plan61.steps_added (     -- step 2: each score_steps row it wrote
  player_id text not null,
  toilet    boolean not null,
  score     int  not null,
  level     int  not null,
  run_id    text,
  at        timestamptz not null
);
create table if not exists plan61.held_before (     -- step 3: each held_scores row it moved, whole
  id          bigint primary key,
  player_id   text not null,
  board       text not null,
  toilet      boolean not null,
  day         date,
  name        text not null,
  score       int  not null,
  level       int  not null,
  pipes       int,
  run_id      text,
  posted_at   timestamptz not null,
  released_at timestamptz,
  moved_at    timestamptz not null default now()
);
create table if not exists plan61.steps_moved (     -- step 5: each race-backed score_steps row it moved, whole
  player_id text not null,
  toilet    boolean not null,
  score     int  not null,
  level     int  not null,
  run_id    text,
  at        timestamptz not null,
  moved_at  timestamptz not null default now()
);
create table if not exists plan61.retractions_written ( -- step 4: each score_retractions row it wrote
  player_id text not null,
  toilet    boolean not null,
  score     int  not null,
  level     int  not null,
  at        timestamptz not null,
  primary key (player_id, toilet, score, level)
);
alter table plan61.scores_before enable row level security;
alter table plan61.steps_added enable row level security;
alter table plan61.held_before enable row level security;
alter table plan61.retractions_written enable row level security;
alter table plan61.steps_moved enable row level security;
revoke all on all tables in schema plan61 from public, anon, authenticated;

create or replace function plan61.undo_repair()
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('board:scores'));
  -- Rows: back to the kept race best, never below what the row holds now. An equal score is the
  -- repair's own (a post of an equal score raises nothing), so its level and time go back too.
  insert into public.scores (player_id, name, score, toilet, level, updated_at, hidden)
  select public.resolve_player(k.player_id),
         coalesce((select s.name from public.scores s where s.player_id = public.resolve_player(k.player_id)
                   order by s.updated_at desc limit 1), k.name),
         k.score, k.toilet, k.level, k.updated_at, public.player_hidden(public.resolve_player(k.player_id))
  from plan61.scores_before k
  on conflict (player_id, toilet) do update
    set score      = greatest(public.scores.score, excluded.score),
        level      = case when excluded.score >= public.scores.score then excluded.level else public.scores.level end,
        updated_at = case when excluded.score >= public.scores.score then excluded.updated_at else public.scores.updated_at end;
  delete from public.score_steps st using plan61.steps_added a
   where st.player_id = public.resolve_player(a.player_id) and st.toilet = a.toilet and st.score = a.score
     and st.level = a.level and st.run_id is not distinct from a.run_id and st.at = a.at;
  insert into public.held_scores (id, player_id, board, toilet, day, name, score, level, pipes, run_id, posted_at, released_at)
  select h.id, public.resolve_player(h.player_id), h.board, h.toilet, h.day, h.name, h.score, h.level, h.pipes, h.run_id,
         h.posted_at, h.released_at
  from plan61.held_before h
  on conflict (id) do nothing;
  delete from public.score_retractions x using plan61.retractions_written w
   where x.player_id = public.resolve_player(w.player_id) and x.toilet = w.toilet and x.score = w.score and x.level = w.level;
  insert into public.score_steps (player_id, toilet, score, level, run_id, at)
  select public.resolve_player(m.player_id), m.toilet, m.score, m.level, m.run_id, m.at from plan61.steps_moved m;
  truncate plan61.scores_before, plan61.steps_added, plan61.held_before, plan61.retractions_written, plan61.steps_moved;
end;
$$;
revoke execute on function plan61.undo_repair() from public, anon, authenticated;

do $$
declare
  v_now timestamptz := now();
begin
  -- 0. The 🏆 board's lock.
  perform pg_advisory_xact_lock(hashtext('board:scores'));

  -- 1. The affected rows, kept whole.
  drop table if exists pg_temp.plan61_affected, pg_temp.plan61_target;
  create temp table plan61_affected on commit drop as
  select s.player_id, s.name, s.score, s.toilet, s.level, s.updated_at, s.hidden
  from public.scores s
  where not s.toilet
    and exists (
      select 1
      from (select st.run_id from public.score_steps st
             where st.player_id = s.player_id and st.toilet = s.toilet and st.score = s.score
             order by st.at desc limit 1) last
      join public.run_log r on r.player_id = s.player_id and r.run_id = last.run_id and r.mode = 'race');
  insert into plan61.scores_before (player_id, name, score, toilet, level, updated_at, hidden, kept_at)
  select a.player_id, a.name, a.score, a.toilet, a.level, a.updated_at, a.hidden, v_now from plan61_affected a
  on conflict (player_id, toilet) do nothing;

  -- 2. Each row to the best singleplayer score (or off the board).
  create temp table plan61_target on commit drop as
  select a.player_id, a.toilet, b.score, b.level, b.at, b.run_id, coalesce(b.from_run, false) as from_run
  from plan61_affected a
  left join lateral (
    select c.score, c.level, c.at, c.run_id, c.from_run
    from (
      select st.score, st.level, st.at, st.run_id, false as from_run
      from public.score_steps st
      where st.player_id = a.player_id and st.toilet = a.toilet
        and (st.run_id is null or not exists (select 1 from public.run_log y
                                              where y.player_id = st.player_id and y.run_id = st.run_id
                                                and (y.held or y.mode = 'race')))
      union all
      select r.score, r.level, r.received_at, r.run_id, true
      from public.run_log r
      where r.player_id = a.player_id and r.mode = 'single' and not r.held and r.toilet = a.toilet
    ) c
    where c.score <= a.score
    order by c.score desc, c.from_run asc, c.at asc
    limit 1
  ) b on true;
  update public.scores s set score = t.score, level = t.level, updated_at = t.at
  from plan61_target t
  where s.player_id = t.player_id and s.toilet = t.toilet and t.score is not null;
  delete from public.scores s using plan61_target t
  where s.player_id = t.player_id and s.toilet = t.toilet and t.score is null;
  with ins as (
    insert into public.score_steps (player_id, toilet, score, level, run_id, at)
    select t.player_id, t.toilet, t.score, t.level, t.run_id, v_now
    from plan61_target t
    where t.from_run
      and not exists (select 1 from public.score_steps st
                      where st.player_id = t.player_id and st.toilet = t.toilet and st.score = t.score
                        and st.level = t.level and st.run_id = t.run_id)
    returning player_id, toilet, score, level, run_id, at)
  insert into plan61.steps_added (player_id, toilet, score, level, run_id, at)
  select player_id, toilet, score, level, run_id, at from ins;

  -- 3. Held race posts out of held_scores, kept whole.
  with moved as (
    delete from public.held_scores h
    where h.board = 'scores' and h.released_at is null
      and public.post_is_race(h.player_id, h.toilet, h.score, h.level)
    returning h.*)
  insert into plan61.held_before (id, player_id, board, toilet, day, name, score, level, pipes, run_id, posted_at, released_at, moved_at)
  select m.id, m.player_id, m.board, m.toilet, m.day, m.name, m.score, m.level, m.pipes, m.run_id, m.posted_at, m.released_at, v_now
  from moved m;

  -- 4. The retractions: each removed race best, every race-backed step of those players, and each
  -- moved held post, unless a single run backs it.
  with ins as (
    insert into public.score_retractions (player_id, toilet, score, level, at)
    select distinct x.player_id, x.toilet, x.score, x.level, v_now
    from (
      select a.player_id, a.toilet, a.score, a.level from plan61_affected a
      union
      select st.player_id, st.toilet, st.score, st.level
      from public.score_steps st
      join plan61_affected a on a.player_id = st.player_id and a.toilet = st.toilet
      where exists (select 1 from public.run_log r where r.player_id = st.player_id and r.run_id = st.run_id and r.mode = 'race')
      union
      select h.player_id, h.toilet, h.score, h.level from plan61.held_before h
    ) x
    where not exists (select 1 from public.run_log r
                      where r.player_id = x.player_id and r.mode = 'single' and not r.held
                        and r.toilet = x.toilet and r.score = x.score and r.level = x.level)
    on conflict do nothing
    returning player_id, toilet, score, level, at)
  insert into plan61.retractions_written (player_id, toilet, score, level, at)
  select player_id, toilet, score, level, at from ins
  on conflict do nothing;

  -- 5. Every race-backed raise, of every player, out of score_steps, kept whole.
  with moved as (
    delete from public.score_steps st
    where exists (select 1 from public.run_log r where r.player_id = st.player_id and r.run_id = st.run_id and r.mode = 'race')
    returning st.player_id, st.toilet, st.score, st.level, st.run_id, st.at)
  insert into plan61.steps_moved (player_id, toilet, score, level, run_id, at, moved_at)
  select player_id, toilet, score, level, run_id, at, v_now from moved;
end;
$$;

-- What the repair holds now (a second paste adds nothing).
select (select count(*) from plan61.scores_before) as rows_repaired,
       (select count(*) from plan61.scores_before k
         where not exists (select 1 from public.scores s where s.player_id = public.resolve_player(k.player_id)
                             and s.toilet = k.toilet)) as rows_removed,
       (select count(*) from plan61.steps_added) as steps_written,
       (select count(*) from plan61.held_before) as held_posts_moved,
       (select count(*) from plan61.steps_moved) as race_raises_moved,
       (select count(*) from plan61.retractions_written) as retractions_written;
