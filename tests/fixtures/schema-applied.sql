-- Flappy Poop leaderboard: Supabase (Postgres + PostgREST) schema.
--
-- How to apply: Supabase dashboard -> SQL editor -> paste this whole file -> Run.
-- Expect "Success. No rows returned". Safe to re-run (idempotent).
-- After an edit, `npm run schema:stamp` rewrites the stamp at the end of the file (schema_version()).
-- `npm run schema:check` says which version the live database has; `npm run push` refuses to push
-- until the live database has this one, then keeps tests/fixtures/schema-applied.sql equal to it.
-- This file is run by hand only. It is the source of truth: a deleted project
-- can be recreated by running it again. Nothing pushed to GitHub touches the
-- database (the GitHub integration is disabled on purpose).
--
-- Access model. The game ships the project's publishable key, which runs every
-- request as the `anon` role. anon can
--   * SELECT name, score, toilet, level, updated_at  (never player_id: that is the
--     player's secret save-code id, and reading it would let anyone rename them; never
--     a row the owner hid, admin_flag_player, plan 30)
--   * call submit_score(...)   the only way to write; keeps the max score
--   * call player_rank(...)    rank of one of a player's rows, looked up by their own id
--   * call name_available(...) whether a username is free for this player's id
--   * call merge_players(...)  fold one of the player's ids into another (needs both secrets)
--   * call player_name(...)    the name on the board for this player's id (2026-11-09)
--   * call submit_tournament(...) a finished 🏅 tournament, re-checked here (2026-11-09)
--   * call tournament_board(...)  the 🏅 medal board (names and counts, never ids); a page from p_offset (plan 28)
--   * call submit_daily_score(...) a Daily Dump (🌞) score, once per player and UTC day (2026-11-10)
--   * call daily_board(...)        the 🌞 board for a day (names and scores, never ids); a page from p_offset (plan 28)
--   * call submit_counters(...)    add a batch of runs to the player's lifetime counters (2026-11-11)
--   * call claim_achievements(...) record achievements the game says the player earned (2026-11-11)
--   * call player_stats(...)       any player's public profile, by id or board name (never ids); day streaks too (plan 34);
--                                  this season's 🧩 pieces by tier (plan 73);
--                                  💪 trial bests and places (plan 33)
--   * call board_tags(...)         the 🔧 / 🎖️ / 🆕 tags of the names a board shows (2026-11-12)
--   * call share_education(...)    put the player on the 📚 education board, by their own choice (2026-11-13); by invitation (plan 28)
--   * call submit_education_grades(...) add a batch of graded education runs to a sharing player's row
--   * call rename_education(...)   a sharing player's name on the 📚 board follows a rename (never adds a player)
--   * call unshare_education(...)  take the player off the 📚 board: the row is deleted
--   * call education_board(...)    the 📚 board: names, average grades and run counts, never ids; a page from p_offset (plan 28)
--   * call enrol_research(...)     join the education tester pilot with the invite code (2026-11-13)
--   * call submit_research_events(...) a pilot participant's answer events, under their research id
--   * call delete_research(...)    withdraw from the pilot: the participant and their answers are deleted
--   * call submit_runs(...)        a batch of run summaries, as numbers (plan 30); stored owner-only, 90 days; a post
--                                  held for want of one of them then goes onto its board (plan 77)
--   * call score_board(...)        the 🏆 top list as one player sees it: their own rows at their own best (names, never ids); a page from p_offset (plan 28)
--   * call schema_version()        which version of this file the database last ran (a stamp of the file; 2026-11-13)
--   * call play_days(...)          the days the player played, for their day streaks (plan 34): their own id only, days only;
--                                  keeps the time zone it is sent (never shown) and the longest Singleplayer streak
--   * call submit_advent_piece(...) December's Advent pieces a run found (plan 17): today's or yesterday's, one per piece
--   * call advent_progress(...)    the pieces the player holds for a season: their own id only, pieces, days and the
--                                  Quality score of a piece found on its day (plan 54)
--   * call fill_advent_quality(...) the back-fill (plan 54): a score the device holds for an on-day piece the server
--                                  has none for, filled once; never moves a day or a time
--   * call advent_quality_share(...) how many on-day scores of a piece are as rare as the player's own, of how many
--                                  (plan 54, Q14 b, Q17 b): two counts, nothing per player
--   * call advent_board(...)       the 🧩 board for a season: names, points (a piece's tier, plan 73) and piece counts,
--                                  never ids or Quality scores; a page from p_offset
--   * call own_retractions(...)    the race bests the board took off the player's 🏆 rows (plan 61), so their device
--                                  drops them from its save: their own id only, scores and levels only
--   * call submit_trial_score(...) a 💪 trial best (plan 33, from 1 Jan 2027: 'not_open' before): kept per player,
--                                  trial and rev, larger only; its run row first (require_run)
--   * call trial_board(...)        a 💪 trial's board on its current rev: names and pipes, never ids; the top 10 and the
--                                  caller's own place by default, a page from p_offset
--   * call trial_bests(...)        the player's own 💪 bests, every trial and rev: their own id only, numbers only
-- Online play (plan 39). A device entering online play signs in anonymously (Supabase Auth: no email,
-- nothing sent at sign-in), so its requests run as `authenticated`, which may call these and nothing
-- else (anon may call none of them; a session token sent to an anon function is refused):
--   * online link_online_player(...)   link this device to the save-code player id it holds, with the
--                                      player's online name; the first device is trusted, a later one
--                                      waits as pending until a trusted device pairs it, or until it
--                                      links again with no trusted device seen in 7 days (M1, below)
--   * online unlink_online_player()    leave online play on this device: its link and its anonymous user go
--   * online online_devices()          the player's devices, for a trusted device
--   * online remove_online_device(...) remove one (any, from a trusted device; itself, from a pending one)
--   * online online_pair_code()        a trusted device's 6-digit code (10 minutes) for a pending device
--   * online online_pair(...)          a pending device pairs with that code and is trusted
--   * online server_now()              the server clock, for the race countdown (1.2)
--   * online create_room()             host a room under a fresh 6-digit code
--   * online join_room(...)            take a room's guest seat by its code; failed joins are capped per
--                                      device, per IP and in all
--   * online answer_guest(...)         the host accepts its waiting guest, or declines (the room moves code)
--   * online leave_room(...)           leave a room (the host's closes; mid-race the race is abandoned)
--   * online set_room_status(...)      start a race (the host; the server mints its seed and GO time) or end it
--   * online room_state(...)           the room as one of its two seated devices sees it
--   * online online_can(...)           the Realtime channel policies' check, which they run as the device
--                                      asking; it answers only about the caller
--   * online finish_match(...)         report a race's end: both seats' numbers, checked against the race
--                                      the server minted (2.4a); agreed when both devices report the same;
--                                      a counted race goes on the 🏅 board (2.4b; since plan 61 not on 🏆)
--   * online online_history()          the player's online rival and recent races, for a trusted device
--   * online friend_list()             the player's friends, asks both ways and blocks (3.1), each named by
--                                      a peer handle (never an id), for a trusted device
--   * online send_friend_request(...)  ask a player raced (an agreed race from two paired devices, 3.7) to be
--                                      friends; asks are capped
--   * online respond_friend_request(...) accept or decline an ask
--   * online remove_friend(...)        end a friendship, take back an ask, or turn one down
--   * online block_user(...)           block a player raced or befriended: no friendship, no asks either way
--   * online unblock_user(...)         lift one's own block
--   * online mint_friend_code()        a six-digit friend code for the player (plan 74): 15 minutes and 5
--                                      requests; a new one ends the last; 10 an hour
--   * online redeem_friend_code(...)   ask a friend code's owner to be friends, with no race needed (the
--                                      owner answers as any ask); failed redeems are capped per device,
--                                      per IP and in all
--   * online online_beat(...)          this device's heartbeat while its player is in online mode (3.2),
--                                      or word that it left; a trusted device only
--   * online friend_statuses()         the player's friends, each online, in a game or offline (from their
--                                      devices' heartbeats; no shared channel), for a trusted device
--   * online send_invite(...)          invite a friend in online mode into this device's own room (4.1), by a
--                                      peer handle; their paired devices are told on their own topic; capped;
--                                      an invite lives INVITE_TTL (2 minutes)
--   * online invite_list()             the live invites to the player and their recent ones out, for a
--                                      trusted device
--   * online accept_invite(...)        take the guest's seat of the inviting friend's room: no code to type
--   * online decline_invite(...)       turn an invite down (the sender is told)
--   * online cancel_invite(...)        take back one's own invite (the friend is told)
--   Apply this file before pushing a client that calls them.
-- A player has up to two rows: their best on the toilet and their best off it
-- (primary key player_id + toilet, since 2026-11-04).
-- and nothing else: no INSERT / UPDATE / DELETE on the table, and nothing at all
-- on player_aliases, the tournament tables (tournaments, tournament_stats,
-- tournament_matchups), daily_scores, player_counters, achievement_defs,
-- player_achievements, player_meta, education_settings, education_public, research_participants
-- or research_responses (nor the research_* views), run_log, run_rejects, held_scores,
-- score_steps, score_retractions, board_settings, online_profiles, online_players, online_pairings, rooms,
-- join_attempts, online_secret, matches, online_settings, online_trust, friendships, blocks,
-- friend_asks, friend_codes, friend_code_attempts, online_beats, advent_pieces or trial_scores (authenticated has nothing on any table either). Profiles are public
-- (2026-11-11): player_stats returns anyone's stats, counters, achievements and biggest rival, by
-- the name a board shows; and, only for a player who shares them, their education grade (2026-11-13).
--
-- One player across devices (2026-11-08). Every browser mints its own secret id,
-- so one person playing on a second phone used to become a second player. Now:
--   * player_aliases maps an old id to the id it was merged into. Every function
--     resolves an id through it first (resolve_player), so a browser that still
--     holds an old id keeps posting into, and ranking by, the merged player.
--   * merge_players(keep, merge) is what the game calls after "Load user code":
--     the client then holds both secret ids, which is the proof they are one
--     person. A stranger cannot call it usefully.
--   * A username belongs to the player holding it on the board: submit_score
--     raises 'name taken' when another id has rows under the same name key
--     (lower(btrim(name))) and this id has none. The game tells the player to
--     paste their user code instead. Ids that already shared a name before this
--     rule (the duplicates of 2026-11-08) are grandfathered: both keep posting,
--     a third id is refused.
--   * A successful post renames all of that player's rows, so a rename frees the
--     old name.
--   * The board's name is the player's name (2026-11-09): before posting, a
--     device asks player_name and adopts the board's name unless the player
--     typed a rename on that device. So a rename on one phone reaches the
--     others, and a phone holding the old name no longer renames them back.
-- Apply this file BEFORE pushing a client that calls name_available /
-- merge_players / player_name / submit_tournament / tournament_board /
-- submit_daily_score / daily_board / submit_counters / claim_achievements /
-- player_stats / board_tags / share_education / submit_education_grades / rename_education /
-- unshare_education / education_board / enrol_research / submit_research_events / delete_research /
-- submit_runs / score_board / schema_version / play_days / own_retractions / submit_trial_score /
-- trial_board / trial_bests;
-- an old client keeps working (same submit_score signature).
--
-- Maintenance (SQL editor):
--   hide a player from every board and from other players' lookups, by the name a board shows
--   (plan 30; nothing is deleted, and the player's own device sees its rows as before):
--     select public.admin_flag_player('somebody', 'why, for your own notes');
--   show them again: select public.admin_unflag_player('somebody');
--   a player's run summaries, newest first (plan 30): select * from public.admin_runs('somebody');
--   hold one run (its best leaves the board for others; nothing is deleted), and release it:
--     select public.hold_run('<player id>', '<run id>'); select public.release_run('<player id>', '<run id>');
--   hold a best with no run behind it as well: select public.admin_set_require_run(true);
--     (such a post goes onto its board by itself once its run is stored: submit_runs, plan 77)
--   who is hidden: select * from public.admin_flagged();
--   remove a ghost row (a test name, say): delete from public.scores where name = 'somebody';
--   raise the score cap: edit the CHECK below, the submit_score guard, and
--   LEADERBOARD.maxScore in src/config.js to the same number, then paste this
--   whole file again (the drop/add after the primary-key block updates a live
--   table; create table if not exists alone would leave an old CHECK).
--   wipe the board:
--     truncate public.scores; truncate public.player_aliases;
--   wipe the 🏅 board (receipts, stats and head-to-head rows):
--     truncate public.tournaments cascade; truncate public.tournament_stats;
--   remove a player's medals: delete from public.tournament_stats where name = 'somebody';
--   wipe the 🌞 Daily Dump boards: truncate public.daily_scores;
--   remove a daily cheat: delete from public.daily_scores where name = 'somebody' and day = '2026-11-10';
--   wipe the 💪 trial boards (plan 33; every rev): truncate public.trial_scores;
--   remove one trial best: delete from public.trial_scores where name = 'somebody' and trial = 'squeeze';
--     (holding its run is gentler: hold_run takes the row off the board and keeps it in held_scores)
--   head-to-head, e.g. wins per pair (the rows stay owner-only; a profile shows
--   only each player's biggest rival, by name):
--     select player_a, player_b, winner_id, count(*) from public.tournament_matchups
--     where player_a <> player_b group by 1, 2, 3;
--   wipe the profiles' counters and achievements:
--     truncate public.player_counters; truncate public.player_achievements;
--   remove one wrongly earned achievement from everyone:
--     delete from public.player_achievements where achievement_id = 'some_id';
--   tag a game dev 🔧 (or untag with false), by the name a board shows:
--     select public.admin_set_dev('somebody', true);
--   the 📚 education board (plan 21). Sharing is closed to everyone but 🔧 devs until you open it:
--     select public.admin_set_education_open(true);     -- or false to close it again
--   take one player off the 📚 board (their device stops sending when it next syncs):
--     delete from public.education_public where name = 'somebody';
--   wipe the 📚 board: truncate public.education_public;
--   the education tester pilot (plan 21): answer events from testers who joined with the invite
--   code. Set the code (16 characters or more; only its hash is stored; a new code stops the old
--   one; null closes enrolment), then give it to the testers:
--     select public.admin_set_invite('a-long-code-you-made-up');
--   read the answers (owner only): select * from public.research_summary;
--     select * from public.research_by_card; select * from public.research_by_participant;
--     select * from public.research_retention; select * from public.research_responses;
--   delete every participant and answer of a phase (the pilot's, before the beta):
--     select public.admin_purge_phase('pilot');
--   undo everyone's streaks (plan 34, 34.14): restore player_stats, play_days and fold_player from git
--     (34.13's) and run this file; then drop function public.day_streak(date[], date),
--     public.streak_days(text, text, text), public.known_tz(text);
--     alter table public.player_meta drop column tz, drop column single_best, drop column tz_at.
--   undo the streak backfill (plan 34, 34.13): drop function public.play_days(text, text);
--   online play (plan 39): remove every device of a player, by the name a board or online play shows
--   (each links again; the next one is trusted at once; the online name stays; the player's friend
--   codes go, plan 74):
--     select public.admin_reset_online('somebody');
--   free an online name (a name held online by a made-up id, say; a trusted device's next link sets one again):
--     delete from public.online_profiles where public.name_key(name) = public.name_key('somebody');
--   close online play (plan 39, 2.4a: no room is made, joined or started; races running finish), and open it:
--     select public.admin_set_online_open(false); select public.admin_set_online_open(true);
--   online races, e.g. how they ended, and the devices' telemetry (owner only; plan 39, 2.4a):
--     select status, count(*) from public.matches group by 1;
--     select id, status, host_stats, guest_stats from public.matches order by id desc limit 20;
--   friends (plan 39, 3.1), owner only: how many, and who blocked whom (by id):
--     select status, count(*) from public.friendships group by 1; select * from public.blocks;
--   one player's friend rows, e.g. a friend planted on an owner's id by M1's accepted residual (3.2r:
--     someone who linked first, or while the owner was away 7 days, kept trust in a merge); the owner
--     can also Remove or Block it from their Friends screen:
--     select * from public.friendships where '<player id>' in (a_player, b_player);
--   devices in online mode now (plan 39, 3.2), owner only:
--     select count(*) from public.online_beats where at > now() - interval '1 minute';
--   invites (plan 39, 4.1), owner only: the last day's, by how they ended (a pending one past its time
--     or off its room reads expired; nothing stores that):
--     select status, count(*) from public.invites where sent_at > now() - interval '1 day' group by 1;
--   undo invites (plan 39, 4.1), before the narrowed pairing's undo: drop function public.send_invite(text),
--     public.invite_list(), public.accept_invite(uuid), public.decline_invite(uuid),
--     public.cancel_invite(uuid), public.online_invite_live(public.invites),
--     public.online_invite_json(public.invites, text), public.online_invite_friends(text, text); restore
--     online_unseat, join_room, online_cleanup and online_can from git (plan 39, 3.7r, 20161aa) and run this
--     file (4.1r: join_room calls online_invites_end, so it goes back before that is dropped); then drop
--     function public.online_invites_end(uuid), public.online_invite_told(uuid, text, text, text),
--     public.online_user_topic(text);
--     drop table public.invites; delete from public.rooms where source = 'invite';
--     alter table public.rooms drop constraint rooms_source_check,
--       add constraint rooms_source_check check (source in ('code')).
--   online races with a waiting seat (plan 39, 3.7), owner only: saved and counted, never a friendship:
--     select count(*) from public.matches where status = 'agreed' and (host_trusted and guest_trusted) is not true;
--   undo the narrowed pairing (plan 39, 3.7), before online status's undo: first end every race a waiting
--     seat reported, as the old schema would have left it (its 🏅 and 🏆 rows stay; 3.7r), or the old
--     functions make friends and handles of them:
--     update public.matches set status = 'abandoned' where status = 'agreed' and (host_trusted and guest_trusted) is not true;
--     then restore finish_match,
--     online_peer_find, online_peer_shown, friend_eligible and online_races from git (plan 39, 3.2c,
--     4b9e28b) and run this file (without 3.7's do block); then
--     alter table public.matches drop column host_trusted, drop column guest_trusted.
--   undo online status (plan 39, 3.2), before the friends' undo: drop function public.friend_statuses(),
--     public.online_beat(boolean), public.online_state(text); drop table public.online_beats.
--   friend codes (plan 74), owner only: the last hour's codes and the requests they filed, and the
--     redeems by how they went (a failed one is a guess or a typo):
--     select count(*), sum(uses) from public.friend_codes; select ok, count(*) from public.friend_code_attempts group by 1;
--   undo friend codes (plan 74), before the friends' undo: drop function public.mint_friend_code(),
--     public.redeem_friend_code(text), public.online_friend_code_hash(text); restore online_cleanup,
--     online_fold_friends and admin_reset_online from git (0.41.2, f16f39c) and run this file; then
--     drop table public.friend_codes, public.friend_code_attempts.
--     Requests a code filed stay as asks (friendships, pending), which their owner answers as any other.
--   undo friends (plan 39, 3.1), before the boards' races' undo: drop function public.friend_list(),
--     public.send_friend_request(text), public.respond_friend_request(text, boolean),
--     public.remove_friend(text), public.block_user(text), public.unblock_user(text),
--     public.online_friend_start(text), public.online_trusted_me(), public.online_peer_find(text, text),
--     public.online_peer_shown(text, text),
--     public.friend_eligible(text, text), public.online_fold_friends(text, text, text),
--     public.online_peer(text, text); restore fold_player, link_online_player, online_cleanup,
--     online_races and online_history from git (plan 39, 2.7) and run this file; then
--     drop function public.online_shown_name(text);
--     drop table public.friendships, public.blocks, public.friend_asks, public.online_trust.
--   undo 💪 Trials (plan 33), all in one paste (so no 🏆, 🌞 or hold call meets a dropped function and no trial run
--     lands between the deletes and the old file), in this order: first drop function public.submit_trial_score(text, text, text, int, int),
--     public.trial_board(text, text, int, int), public.trial_bests(text), public.trial_rows(text, text, int),
--     public.post_must_hold(text, boolean, int, int, date, text, int),
--     public.post_run(text, boolean, int, int, date, text, int) (so the old file's five-argument pair is not made beside
--     them); delete from public.held_scores where board = 'trial'; delete from public.run_log where mode = 'trial';
--     then restore this file from git (0.39.2, 42394a0) and run it; then drop function public.trial_catalog(),
--     public.trials_from(); drop table public.trial_scores;
--     alter table public.run_log drop constraint run_log_trial_check, drop column trial, drop column trial_rev;
--     alter table public.held_scores drop constraint held_scores_trial_check, drop column trial, drop column trial_rev,
--       drop constraint held_scores_board_check, add constraint held_scores_board_check check (board in ('scores', 'daily')).
--   race scores off the 🏆 board (plan 61, 1 Dec 2026): no race score raises a 🏆 row (post_is_race). The
--     one-off repair of the rows a race had already raised is db/plan61-repair.sql (its own file, with its
--     own undo block). The retracted race bests, owner only: select * from public.score_retractions;
--   undo race scores off 🏆 (plan 61): run db/plan61-repair.sql's undo block first if the repair ran; then
--     restore board_post, post_must_hold, post_run, hold_run, release_run, online_count_race and
--     fold_player from git (0.39.1, 16f678c) and run this file; then drop function
--     public.own_retractions(text), public.post_is_race(text, boolean, int, int);
--     drop table public.score_retractions.
--   undo plan 63 (a waiting device paired when no paired device was seen in 7 days; the online name
--     follows the board name): restore link_online_player and fold_player from git (0.39.2, 42394a0)
--     and run this file.
--   undo plan 64 (a removed device told so; the player's own room told apart): restore
--     link_online_player and join_room from git (0.39.2, 00fcdc9) and run this file.
--   undo plan 71 (a name must be one a board can show, name_ok; a board leaves out a row whose shown
--     name is not): restore submit_score, name_available, submit_tournament, tournament_board,
--     submit_daily_score, daily_board, advent_board, board_tags, share_education, rename_education,
--     player_stats, submit_trial_score, trial_rows, link_online_player, fold_player (a trial post
--     that raises nothing renames; a fold keeps one trial name) and trial_bests (each best says its
--     stored row's pipes) from git (0.40.1, f5ce751) and run this file; then drop function
--     public.name_ok(text).
--   undo plan 77 (a post held for want of its run goes onto its board when the run is stored, AUD-270): restore
--     submit_runs and release_run from git (0.43.0, 016483c) and run this file; then drop function
--     public.release_runless_holds(text), public.apply_held_post(text, public.held_scores, text). The posts it
--     released stay on their boards (held_scores rows with released_at and run_id set); hold_run takes one off.
--   undo the boards' races (plan 39, 2.4b), before online races' undo: restore finish_match, submit_score,
--     submit_tournament, run_row_problem, post_must_hold, post_run, hold_run and release_run from git
--     (2.4a) and run this file; then drop function public.online_count_race(bigint),
--     public.board_post(text, text, int, boolean, int); delete from public.run_log where mode = 'race';
--     alter table public.run_log drop constraint run_log_mode_check, add constraint run_log_mode_check
--     check (mode in ('single', 'daily')); delete from public.tournaments where players = 2 (their
--     matchups go with them; their medals stay counted); alter table public.tournaments drop constraint
--     tournaments_players_check, add constraint tournaments_players_check check (players between 3 and 8).
--   undo 5.2b's pacing (plan 39, AUD-136 to AUD-138), before the races' undo: drop table
--     public.online_links; drop index public.matches_host_uid; restore join_room, answer_guest,
--     set_room_status, link_online_player, online_cleanup and server_now from git and run this file.
--   undo online races (plan 39, 2.4a), before the rooms' undo: drop function public.finish_match(text, int, jsonb),
--     public.online_history(), public.online_races(text), public.admin_set_online_open(boolean),
--     public.online_require_open(); restore set_room_status, create_room, join_room, online_unseat,
--     online_cleanup and fold_player from git (plan 39, 1.10) and run this file; then
--     alter table public.rooms drop column match_id; drop table public.matches, public.online_settings.
--   undo online play's rooms (plan 39, 1.2), before its players: drop policy "online read" on
--     realtime.messages; drop policy "online write" on realtime.messages; drop function
--     public.server_now(), public.create_room(), public.join_room(text), public.answer_guest(text, boolean),
--     public.leave_room(text), public.set_room_status(text, text), public.room_state(text),
--     public.online_can(text, boolean), public.online_room_json(public.rooms, uuid), public.online_cleanup(),
--     public.online_unseat(uuid), public.online_ip_hash(), public.online_ip_bucket(); restore
--     link_online_player, unlink_online_player, remove_online_device, admin_reset_online and
--     fold_player (which moves rooms too) from git (plan 39, 1.1) and run this file; then drop table public.join_attempts, public.rooms, public.online_secret.
--   undo online play's players (plan 39, 1.1): drop function public.link_online_player(text, text),
--     public.unlink_online_player(), public.online_devices(), public.remove_online_device(uuid),
--     public.online_pair_code(), public.online_pair(text), public.admin_reset_online(text),
--     public.online_me(), public.online_forget(text), public.online_code_hash(text, text),
--     public.online_random(bigint); restore name_blocked and fold_player from git and run this file;
--     then drop table public.online_pairings, public.online_players, public.online_profiles.
--   undo the stamp: drop function public.schema_version();
--   undo Advent (plan 17, Stage 2): drop function public.submit_advent_piece(text, jsonb),
--     public.advent_progress(text, int), public.advent_board(text, int, int, int), public.advent_award(text, int);
--     drop function public.daily_board(text, date, int, int); then restore submit_daily_score,
--     daily_board, release_run, fold_player, achievement_catalog and claim_achievements from git (before
--     plan 17) with daily_board's grant, run this file, delete from public.achievement_defs where id in
--     ('advent_tree_2026', 'advent_pine_2026'), and drop function public.advent_season(date),
--     public.utc_today(); drop table public.advent_pieces.
--   undo plan 73 (the 🧩 board by points, the profile's Advent counts; before the Advent undo): drop function
--     public.advent_board(text, int, int, int); restore advent_board and player_stats from git (before plan 73),
--     run this file; then drop function public.advent_tier(date, int, int), public.advent_points(int).
--   undo the pieces' Quality copy (plan 54, Stage 3; before the Advent undo): restore submit_advent_piece,
--     advent_progress and fold_player from git (before plan 54) and run this file; then drop function
--     public.fill_advent_quality(text, int, jsonb), public.advent_quality_share(text, int, int),
--     public.advent_quality_parts(jsonb); alter table public.advent_pieces drop constraint advent_pieces_quality_whole,
--     drop column quality, drop column quality_run, drop column quality_pipes.
--   undo a run row's limits: restore run_row_problem from git and run this file; then
--     drop function public.run_limits().
--   undo the board pages (plan 28, 5.2): drop function public.score_board(text, int, int),
--     public.daily_board(text, date, int, int), public.tournament_board(text, int, int),
--     public.education_board(text, int, int); then restore the four from git (without p_offset)
--     and their grants, and run this file.
--   undo hiding (plan 30): drop function public.admin_flag_player(text, text),
--     public.admin_unflag_player(text), public.admin_flagged(); then restore anon_read (using true),
--     submit_score, submit_daily_score, player_rank, tournament_board, daily_board, education_board,
--     player_stats, board_tags and fold_player from git and run this file; then
--     drop function public.player_hidden(text); alter table public.scores drop column hidden;
--     alter table public.player_meta drop column hidden_at, drop column hidden_note.
--   undo the invitation (plan 28): drop function public.share_education(text, text, boolean, text);
--     alter table public.player_meta drop column edu_invited; then restore share_education,
--     enrol_research and fold_player from git and run this file.
--   undo the 🌞 / 🏅 name rule (plan 25): drop index public.daily_scores_name_key; then restore
--     name_blocked and submit_daily_score from git and run this file.
--   undo the receipt lists (plan 24): alter table public.player_counters drop column recent_batches;
--     alter table public.education_public drop column recent_batches; then restore submit_counters,
--     submit_education_grades and fold_player from git and run this file.
--   undo the pilot (before the 📚 board's undo: the pilot reads education_settings):
--     drop view public.research_summary, public.research_by_card,
--     public.research_by_participant, public.research_retention;
--     drop function public.enrol_research(text, text, boolean, text),
--     public.submit_research_events(text, text, jsonb, timestamptz), public.delete_research(text),
--     public.admin_set_invite(text), public.admin_purge_phase(text);
--     drop table public.research_responses, public.research_participants; then restore
--     fold_player from git and run this file.
--   undo the 📚 board: drop function public.share_education(text, text, boolean, text),
--     public.submit_education_grades(text, text, timestamptz, int, bigint, jsonb),
--     public.rename_education(text, text), public.unshare_education(text),
--     public.education_board(text, int, int), public.admin_set_education_open(boolean),
--     public.education_lock(text), public.education_paced(text);
--     alter table public.player_meta drop column edu_named_at;
--     drop table public.education_public, public.education_settings; then restore
--     player_by_name, fold_player and player_stats from git and run this file.
--   undo the v0.16.0 tags: drop function public.board_tags(text[]), public.player_tags(text),
--     public.admin_set_dev(text, boolean), public.touch_player(text), public.add_server_counter(text, text, int);
--     drop table public.player_meta; then restore submit_score, submit_daily_score,
--     submit_counters, claim_achievements, submit_tournament, fold_player and player_stats from git.
--   undo plan 08 (profiles): drop function public.player_stats(text, text),
--     public.submit_counters(text, text, jsonb), public.claim_achievements(text, text[]),
--     public.player_by_name(text), public.merge_counters(jsonb, jsonb);
--     drop table public.player_counters, public.player_achievements, public.achievement_defs;
--     then restore fold_player from the git history and run this file.
--   fold one person's duplicate ids (same username from several browsers) into
--   one player, keeping the top scorer's id and aliasing the rest so their
--   devices keep working. Only when you know the rows are one person:
--     select public.admin_merge_name('somebody');
--   or every duplicated username at once (the 2026-11-08 one-off):
--     select * from public.admin_merge_all_duplicates();

-- Postgres 15 or later (the pilot's security_invoker views need it): the paste stops here, before
-- anything is changed, on an older server (plan 25).
do $$
begin
  if current_setting('server_version_num')::int < 150000 then
    raise exception 'db/schema.sql needs Postgres 15 or later (this server is %)', current_setting('server_version');
  end if;
end;
$$;

create table if not exists public.scores (
  player_id  text not null check (player_id ~ '^[A-Za-z0-9_-]{22}$'), -- save-code id: 16 random bytes, base64url
  name       text not null check (name ~ '^[^[:cntrl:]]{1,16}$'),        -- NAME_MAX in src/save.js
  score      int  not null check (score between 0 and 1000),              -- LEADERBOARD.maxScore in src/config.js
  toilet     boolean not null default false,                              -- the run that set `score` was on the toilet
  level      int not null default 1 check (level between 1 and 7),        -- level the run that set `score` ended in (TUNING.levels.lastLevel)
  updated_at timestamptz not null default now()
);

-- Added 2026-11-04 (levels): safe on a table created before the column existed.
alter table public.scores add column if not exists level int not null default 1 check (level between 1 and 7);

-- Added 2026-11-04 (two rows per player): the key becomes (player_id, toilet).
-- Changes only the key: no row is deleted or rewritten, and every existing row
-- keeps its toilet flag as that player's row for that kind. Does nothing when
-- the key is already right, so the file stays safe to re-run.
do $$
declare
  key_cols int;
begin
  select count(*) into key_cols
  from pg_index i
  join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey)
  where i.indrelid = 'public.scores'::regclass and i.indisprimary;
  if key_cols <> 2 then
    alter table public.scores drop constraint if exists scores_pkey;
    alter table public.scores add constraint scores_pkey primary key (player_id, toilet);
  end if;
end;
$$;

-- Score cap (LEADERBOARD.maxScore): re-applied on every run so a live table
-- created under an older cap (e.g. 200) picks up the value in this file.
alter table public.scores drop constraint if exists scores_score_check;
alter table public.scores add constraint scores_score_check check (score between 0 and 1000);

-- Level cap (TUNING.levels.lastLevel, 7 since 5 Nov; plan 30): re-applied the same way, so a table
-- made under the old 1–50 check takes it. A row stored above the last level is lowered to it first.
update public.scores set level = 7 where level > 7;
alter table public.scores drop constraint if exists scores_level_check;
alter table public.scores add constraint scores_level_check check (level between 1 and 7);

-- Hidden rows (plan 30): admin_flag_player hides a player's rows instead of deleting them; anon_read
-- leaves them out of the board, and anon has no grant on the column. submit_score keeps it in step
-- with the player's state (player_meta.hidden_at).
alter table public.scores add column if not exists hidden boolean not null default false;

create index if not exists scores_board on public.scores (score desc, updated_at asc);

-- The username key: case-insensitive, surrounding spaces ignored (the game trims
-- names; validateName in src/save.js). Immutable so it can back an index.
create or replace function public.name_key(p_name text)
returns text
language sql
immutable
as $$
  select lower(btrim(p_name));
$$;
revoke execute on function public.name_key(text) from public, anon, authenticated;

-- A name a board can show (plan 71): 1 to 16 characters, none a control character, and at least one
-- that is not blank as the game's validateName trims it. That is JavaScript's trim() set, spelled out
-- because [[:space:]] and \s follow the locale: U+0009 to U+000D, U+0020, U+00A0, U+1680, U+2000 to
-- U+200A, U+2028, U+2029, U+202F, U+205F, U+3000, U+FEFF (tests/support/names.js holds the same
-- list). False for null. Every function that takes a name checks it here, and a board leaves out a
-- row whose shown name fails it. Internal.
create or replace function public.name_ok(p_name text)
returns boolean
language sql
immutable
as $$
  select coalesce(p_name ~ '^[^[:cntrl:]]{1,16}$'
                  and p_name ~ E'[^\u0009-\u000D\u0020\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]',
                  false);
$$;
revoke execute on function public.name_ok(text) from public, anon, authenticated;

create index if not exists scores_name_key on public.scores (public.name_key(name));

-- Added 2026-11-08 (one player across devices): an old id and the id it was
-- merged into. Kept flat (a merge re-points the merged id's own aliases), so one
-- hop resolves any id. No role may read it: the ids are the players' secrets.
create table if not exists public.player_aliases (
  alias_id     text primary key check (alias_id ~ '^[A-Za-z0-9_-]{22}$'),
  canonical_id text not null check (canonical_id ~ '^[A-Za-z0-9_-]{22}$'),
  merged_at    timestamptz not null default now()
);
alter table public.player_aliases enable row level security;
revoke all on public.player_aliases from public, anon, authenticated;

-- The id a player's rows live under: the canonical id of an alias, else the id itself.
create or replace function public.resolve_player(p_id text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select a.canonical_id from public.player_aliases a where a.alias_id = p_id), p_id);
$$;
revoke execute on function public.resolve_player(text) from public, anon, authenticated;

-- The claim rule: a name key is blocked for a (resolved) id when another id has
-- rows under it and this id has none. Rows that already share a key stay as
-- they are (grandfathered). A name another player shows under on the 📚 board
-- (education_public, below) is held the same way, unless this player holds it
-- there or on the score board (plan 24, AUD-022). plpgsql, so the 📚 table may be
-- made further down this file. A player's online name (online_profiles, plan 39) counts as a board
-- name both ways: theirs to keep, and held for everyone else. A 💪 trial name (trial_scores, plan 33)
-- counts as a 🌞 name does: theirs to keep, and another player's when they have no score row.
create or replace function public.name_blocked(p_key text, p_id text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  -- The score board's claim: another player's score row holds the name and this player has none
  -- under it.
  if exists (select 1 from public.scores s where public.name_key(s.name) = p_key and s.player_id <> p_id)
     and not exists (select 1 from public.scores s where public.name_key(s.name) = p_key and s.player_id = p_id) then
    return true;
  end if;
  -- A name this player already shows under, on any board, stays theirs (plan 25).
  if exists (select 1 from public.scores s where public.name_key(s.name) = p_key and s.player_id = p_id)
     or exists (select 1 from public.daily_scores d where public.name_key(d.name) = p_key and d.player_id = p_id)
     or exists (select 1 from public.tournament_stats t where public.name_key(t.name) = p_key and t.player_id = p_id)
     or exists (select 1 from public.education_public e where public.name_key(e.name) = p_key and e.player_id = p_id)
     or exists (select 1 from public.online_profiles o where public.name_key(o.name) = p_key and o.player_id = p_id)
     or exists (select 1 from public.trial_scores x where public.name_key(x.name) = p_key and x.player_id = p_id) then
    return false;
  end if;
  -- Otherwise the name is another player's when they show under it on the 📚 board (plan 24,
  -- AUD-022), or on the 🌞 or 🏅 board with no score row (the players a tapped name opens,
  -- player_by_name; plan 25). The 🏅 placeholder 'Player' is no one's.
  return exists (select 1 from public.education_public e where public.name_key(e.name) = p_key and e.player_id <> p_id)
      or exists (select 1 from public.daily_scores d
                  where public.name_key(d.name) = p_key and d.player_id <> p_id
                    and not exists (select 1 from public.scores s where s.player_id = d.player_id))
      or exists (select 1 from public.trial_scores x -- plan 33: a 💪 trial name, as a 🌞 one
                  where public.name_key(x.name) = p_key and x.player_id <> p_id
                    and not exists (select 1 from public.scores s where s.player_id = x.player_id))
      or (p_key <> 'player' and exists (select 1 from public.tournament_stats t
                  where public.name_key(t.name) = p_key and t.player_id <> p_id
                    and not exists (select 1 from public.scores s where s.player_id = t.player_id)))
      -- or as their online name (plan 39): the claim holds both ways between the boards and online play.
      or exists (select 1 from public.online_profiles o where public.name_key(o.name) = p_key and o.player_id <> p_id);
end;
$$;
revoke execute on function public.name_blocked(text, text) from public, anon, authenticated;

alter table public.scores enable row level security;

drop policy if exists anon_read on public.scores;
create policy anon_read on public.scores for select to anon using (not hidden);

grant usage on schema public to anon;
-- And to authenticated, the role of a device signed in for online play (plan 39), which may call only the
-- online functions (granted one by one below) and reads no table.
grant usage on schema public to authenticated;
revoke all on public.scores from anon, authenticated;
grant select (name, score, toilet, level, updated_at) on public.scores to anon;

-- The run log and holding (plan 30): the tables, and the two read helpers the 🏆 and rank functions
-- below use. What they are for is said where submit_runs and hold_run are defined, further down.
-- Run summaries (plan 30): one row per finished single-player or Daily run, as numbers (src/runStats.js
-- makes them; never a test run or an education run). The device sends them in submit_runs before its
-- score posts. A race (plan 39, 2.4b; mode 'race') is kept for review and backs no 🏆 post (plan 61): an
-- online race's run the server writes from the agreed numbers (online_count_race; session 'online-race',
-- version 'server'), or an older client's split-screen half. A 💪 trial run (plan 33; mode 'trial') names its trial
-- and rev (trial, trial_rev; a row of any other mode names neither) and backs its trial post. Owner-only: no role may read or write the tables, and no
-- profile or board shows them. A row is kept 90 days (received_at), except a held row and a hidden
-- player's rows. Times: started_at and ended_at are the device's clock; clock_offset_ms is the
-- server's clock minus the device's, measured when the batch was sent; received_at is the server's.
create table if not exists public.run_log (
  player_id       text not null check (player_id ~ '^[A-Za-z0-9_-]{22}$'), -- resolved (resolve_player)
  run_id          text not null check (run_id ~ '^[A-Za-z0-9_-]{22}$'),    -- made by the device
  session         text not null check (session ~ '^[A-Za-z0-9_-]{8,22}$'), -- one page load
  mode            text not null check (mode in ('single', 'daily', 'race', 'trial')),
  day             date,                                                    -- the Daily's day
  trial           text,                                                    -- a trial run's trial (trial_catalog), plan 33
  trial_rev       int,                                                     -- and its rev
  stub            boolean not null default false,                          -- a Daily cut off by a reload
  score           int  not null check (score between 0 and 10000),
  level           int  not null check (level between 1 and 7),
  toilet          boolean not null default false,
  won             boolean not null default false,
  started_at      timestamptz,
  ended_at        timestamptz,
  length_ms       int check (length_ms between 0 and 86400000),           -- start to end, monotonic clock
  paused_ms       int check (paused_ms between 0 and 86400000),           -- paused or hidden, inside length_ms
  clock_offset_ms bigint not null default 0,
  version         text not null check (version ~ '^[0-9A-Za-z.+-]{1,24}$'),
  data            jsonb not null default '{}'::jsonb,                      -- run_data_keys(): numbers only
  received_at     timestamptz not null default now(),
  held            boolean not null default false,                          -- hold_run (moderation)
  held_at         timestamptz,
  primary key (player_id, run_id),
  check ((mode = 'daily') = (day is not null)),
  check (not stub or mode = 'daily')
);
create index if not exists run_log_received on public.run_log (player_id, received_at);
-- A table from before plan 39 (2.4b) takes single and daily only; one from before plan 33 has no trial.
alter table public.run_log drop constraint if exists run_log_mode_check;
alter table public.run_log add constraint run_log_mode_check check (mode in ('single', 'daily', 'race', 'trial'));
-- Plan 33 on a live table (create table if not exists leaves it as it was): a trial run names its trial and rev,
-- and a row of any other mode names neither.
alter table public.run_log add column if not exists trial text;
alter table public.run_log add column if not exists trial_rev int;
alter table public.run_log drop constraint if exists run_log_trial_check;
alter table public.run_log add constraint run_log_trial_check
  check ((mode = 'trial') = (trial is not null) and (trial is null) = (trial_rev is null));
create index if not exists run_log_started on public.run_log (player_id, started_at);
alter table public.run_log enable row level security;
revoke all on public.run_log from public, anon, authenticated;

-- What submit_runs could not store, counted by UTC day, reason and client version (no ids).
create table if not exists public.run_rejects (
  day     date not null default (now() at time zone 'utc')::date,
  reason  text not null,
  version text not null,
  n       int  not null default 0,
  primary key (day, reason, version)
);
alter table public.run_rejects enable row level security;
revoke all on public.run_rejects from public, anon, authenticated;

create table if not exists public.held_scores (
  id          bigserial primary key,
  player_id   text not null,
  board       text not null check (board in ('scores', 'daily', 'trial')),
  toilet      boolean not null default false,
  day         date,
  trial       text,                                  -- a 💪 trial post's trial and rev (plan 33)
  trial_rev   int,
  name        text not null,
  score       int  not null,
  level       int  not null,
  pipes       int,
  run_id      text,                                  -- the held run it matched, if any
  posted_at   timestamptz not null default now(),
  released_at timestamptz,
  check ((board = 'daily') = (day is not null))
);
-- Plan 33 on a live table: the board check above is inline in create table if not exists, which leaves a live
-- table as it was, so it is dropped and made again here (a hold on a trial post would otherwise fail on live), with
-- the trial columns and their check (a trial post names its trial and rev; a 🏆 or 🌞 post names neither).
alter table public.held_scores add column if not exists trial text;
alter table public.held_scores add column if not exists trial_rev int;
alter table public.held_scores drop constraint if exists held_scores_board_check;
alter table public.held_scores add constraint held_scores_board_check check (board in ('scores', 'daily', 'trial'));
alter table public.held_scores drop constraint if exists held_scores_trial_check;
alter table public.held_scores add constraint held_scores_trial_check
  check ((board = 'trial') = (trial is not null) and (trial is null) = (trial_rev is null));
create index if not exists held_scores_player on public.held_scores (player_id, board);
alter table public.held_scores enable row level security;
revoke all on public.held_scores from public, anon, authenticated;
revoke all on sequence public.held_scores_id_seq from public, anon, authenticated;

-- Every raise of a 🏆 row: score, level and the run that backed it (null: none, or a row from
-- before this table). hold_run reads it to put a row back to the best before a held run. Seeded
-- once with the rows of the day it was made. Owner-only.
create table if not exists public.score_steps (
  player_id text not null,
  toilet    boolean not null,
  score     int  not null,
  level     int  not null,
  run_id    text,
  at        timestamptz not null default now()
);
create index if not exists score_steps_player on public.score_steps (player_id, toilet, score);
alter table public.score_steps enable row level security;
revoke all on public.score_steps from public, anon, authenticated;
insert into public.score_steps (player_id, toilet, score, level, run_id, at)
select s.player_id, s.toilet, s.score, s.level, null, s.updated_at from public.scores s
where not exists (select 1 from public.score_steps);

-- Race bests taken off the 🏆 board (plan 61): db/plan61-repair.sql writes one row for each race score
-- it took off a player's row, and for each held race post it set aside. A 🏆 post equal to one, with no
-- unheld single run behind it, raises nothing (post_is_race), so a stale device or a save code cannot
-- bring it back after its run left run_log; own_retractions lets the player's own devices drop it from
-- their saves. fold_player moves a merged id's rows to the kept id. Owner-only.
create table if not exists public.score_retractions (
  player_id text not null,
  toilet    boolean not null default false,
  score     int  not null,
  level     int  not null,
  at        timestamptz not null default now(),
  primary key (player_id, toilet, score, level)
);
alter table public.score_retractions enable row level security;
revoke all on public.score_retractions from public, anon, authenticated;

-- Board switches (one row). require_run: a raise with no run behind it is held too.
create table if not exists public.board_settings (
  id          boolean primary key default true check (id),
  require_run boolean not null default false
);
insert into public.board_settings (id) values (true) on conflict (id) do nothing;
alter table public.board_settings enable row level security;
revoke all on public.board_settings from public, anon, authenticated;
-- own_best: a player's own 🏆 rows as their own device should see them: for each 🚽 kind, the
-- higher of the stored row and a held best (held_scores), under the name they last posted. A
-- player's own views read it; nobody else's do. Internal.
create or replace function public.own_best(p_id text)
returns table (pid text, name text, score int, toilet boolean, level int, at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select p_id,
         coalesce((select s.name from public.scores s where s.player_id = p_id order by s.updated_at desc limit 1),
                  (select h.name from public.held_scores h where h.player_id = p_id order by h.posted_at desc limit 1)),
         c.score, c.toilet, c.level, c.at
  from (
    select distinct on (x.toilet) x.toilet, x.score, x.level, x.at
    from (
      select s.toilet, s.score, s.level, s.updated_at as at, 0 as pri from public.scores s where s.player_id = p_id
      union all
      select h.toilet, h.score, h.level, h.posted_at, 1 from public.held_scores h
      where h.player_id = p_id and h.board = 'scores' and h.released_at is null
    ) x
    order by x.toilet, x.score desc, x.pri asc
  ) c
  where p_id is not null;
$$;
revoke execute on function public.own_best(text) from public, anon, authenticated;

-- board_rows: the 🏆 rows as p_caller sees them: everyone's visible rows, and the caller's own
-- (own_best, hidden or not). p_caller null: the visible rows alone. Internal.
create or replace function public.board_rows(p_caller text)
returns table (pid text, name text, score int, toilet boolean, level int, at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select s.player_id, s.name, s.score, s.toilet, s.level, s.updated_at from public.scores s
  where not s.hidden and s.player_id is distinct from p_caller
  union all
  select * from public.own_best(p_caller);
$$;
revoke execute on function public.board_rows(text) from public, anon, authenticated;

-- One 🏆 post once its input is checked, its name free and its pace kept: the board's rules for a
-- raise (plan 30's holds and steps, plan 61's race scores, the 👑 counter) and the name on every row
-- of the player. submit_score's post (since plan 61 a counted online race posts nothing). Internal.
create or replace function public.board_post(v_id text, p_name text, p_score int, p_toilet boolean, p_level int)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_top_before text;
  v_top_after text;
  v_hidden boolean;
  v_current public.scores%rowtype;
  v_score int := p_score;
  v_level int := p_level;
  v_raise boolean;
begin
  perform public.touch_player(v_id);
  v_hidden := public.player_hidden(v_id);

  -- A post that raises the row (or makes the first) is matched to its run (plan 30): held, it is
  -- kept in held_scores and the post goes on as one that raised nothing.
  select * into v_current from public.scores where player_id = v_id and toilet = coalesce(p_toilet, false);
  v_raise := v_current.player_id is null or p_score > v_current.score;
  -- A race score (plan 61: a race respawns a racer after a crash, so its score is no singleplayer
  -- run) raises nothing, whatever require_run says: no hold (own_best would show a held best to its
  -- owner), no step; the post goes on as one that raised nothing. An old client still posts races.
  if v_raise and public.post_is_race(v_id, coalesce(p_toilet, false), p_score, p_level) then
    v_raise := false;
    if v_current.player_id is null then
      update public.scores set name = p_name where player_id = v_id and name <> p_name;
      return;
    end if;
    v_score := v_current.score;
    v_level := v_current.level;
  elsif v_raise and public.post_must_hold(v_id, coalesce(p_toilet, false), p_score, p_level, null) then
    insert into public.held_scores (player_id, board, toilet, name, score, level, run_id)
    values (v_id, 'scores', coalesce(p_toilet, false), p_name, p_score, p_level,
            (select r.run_id from public.run_log r where r.player_id = v_id and r.mode = 'single' and r.held
               and r.toilet = coalesce(p_toilet, false) and r.score = p_score and r.level = p_level
             order by r.received_at desc limit 1));
    v_raise := false;
    if v_current.player_id is null then
      update public.scores set name = p_name where player_id = v_id and name <> p_name;
      return;
    end if;
    v_score := v_current.score;
    v_level := v_current.level;
  end if;

  -- 👑 Dethroned: the 🏆 #1 (score, then the earlier write) before and after this post, among the
  -- rows the board shows (plan 30).
  perform pg_advisory_xact_lock(hashtext('board:scores'));
  select s.player_id into v_top_before from public.scores s where not s.hidden order by s.score desc, s.updated_at asc limit 1;
  insert into public.scores (player_id, name, score, toilet, level, updated_at, hidden)
  values (v_id, p_name, v_score, coalesce(p_toilet, false), v_level, now(), v_hidden)
  on conflict (player_id, toilet) do update
    set name       = excluded.name,
        score      = greatest(public.scores.score, excluded.score),
        level      = case when excluded.score > public.scores.score then excluded.level else public.scores.level end,
        updated_at = now(),
        hidden     = excluded.hidden;
  if v_raise then
    insert into public.score_steps (player_id, toilet, score, level, run_id)
    values (v_id, coalesce(p_toilet, false), p_score, p_level, public.post_run(v_id, coalesce(p_toilet, false), p_score, p_level, null));
  end if;
  -- The player's other row (the other toilet kind) follows the name too.
  update public.scores set name = p_name where player_id = v_id and name <> p_name;
  select s.player_id into v_top_after from public.scores s where not s.hidden order by s.score desc, s.updated_at asc limit 1;
  if v_top_after = v_id and v_top_before is not null and v_top_before <> v_id then
    perform public.add_server_counter(v_id, 'dethroned', 1);
  end if;
end;
$$;
revoke execute on function public.board_post(text, text, int, boolean, int) from public, anon, authenticated;

-- Upsert one player's best for one toilet state (p_toilet picks the row). Raises
-- (HTTP 400 through PostgREST) on bad input, on a username another player holds
-- ('name taken'), or when that row was written less than 5 s ago, so the client
-- never records a skipped write as confirmed. The id is resolved through
-- player_aliases first. Name always overwrites, on every row of the player, so a
-- rename frees the old name; score keeps the max; the level follows the score
-- only when the new score is higher. p_toilet / p_level default so older
-- clients still post.
drop function if exists public.submit_score(text, text, int, boolean);
create or replace function public.submit_score(p_player_id text, p_name text, p_score int, p_toilet boolean default false, p_level int default 1)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  last_write timestamptz;
  v_id text;
  v_key text;
begin
  if p_player_id is null or p_player_id !~ '^[A-Za-z0-9_-]{22}$' then
    raise exception 'bad player id';
  end if;
  if not public.name_ok(p_name) then
    raise exception 'bad name';
  end if;
  if p_score is null or p_score < 0 or p_score > 1000 then
    raise exception 'bad score';
  end if;
  if p_level is null or p_level < 1 or p_level > 7 then
    raise exception 'bad level';
  end if;

  v_id := public.resolve_player(p_player_id);
  v_key := public.name_key(p_name);
  -- One claimant at a time per name: two first-time posts of the same name cannot both insert.
  perform pg_advisory_xact_lock(hashtext(v_key));
  if public.name_blocked(v_key, v_id) then
    raise exception 'name taken';
  end if;

  select updated_at into last_write from public.scores where player_id = v_id and toilet = coalesce(p_toilet, false);
  if last_write is null then -- a held first post paces like a stored one (plan 30)
    select max(h.posted_at) into last_write from public.held_scores h
    where h.player_id = v_id and h.board = 'scores' and h.toilet = coalesce(p_toilet, false);
  end if;
  if last_write is not null and last_write > now() - interval '5 seconds' then
    raise exception 'rate limited';
  end if;
  perform public.board_post(v_id, p_name, p_score, coalesce(p_toilet, false), p_level);
end;
$$;

-- Is p_name free for this player (true), or held by another id (false)? False
-- too on a bad name or id. Read-only: the game asks before storing a username.
create or replace function public.name_available(p_name text, p_player_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when not public.name_ok(p_name) then false
    when p_player_id is null or p_player_id !~ '^[A-Za-z0-9_-]{22}$' then false
    else not public.name_blocked(public.name_key(p_name), public.resolve_player(p_player_id))
  end;
$$;

-- The name on the board for this player (their rows share one; the latest write
-- wins if not), or null when the player has no rows. The id is resolved first,
-- so an old device's id answers with the merged player's name. Read-only: the
-- game adopts it before posting, so a rename made on another device sticks.
create or replace function public.player_name(p_player_id text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select s.name from public.scores s
  where p_player_id ~ '^[A-Za-z0-9_-]{22}$' and s.player_id = public.resolve_player(p_player_id)
  order by s.updated_at desc
  limit 1;
$$;

-- Added 2026-11-09 (tournament, Release B). A finished same-device tournament
-- (🏅) arrives once through submit_tournament, which re-checks the bracket and
-- derives the medals. Three tables, none readable by any role (ids are secrets):
--   tournaments          one receipt per tournament (its client-minted id): a resend
--                        is a no-op, and the host's last receipt paces the next one
--   tournament_stats     one row per linked player: medals, events, best race score
--   tournament_matchups  one row per race between two linked players: the owner's
--                        head-to-head analysis in the SQL editor, and each
--                        profile's biggest rival (player_stats, by name only)
-- Guests never reach the server: the payload carries { id: null, name: null }.
create table if not exists public.tournaments (
  id           text primary key check (id ~ '^[A-Za-z0-9_-]{22}$'),
  host_id      text not null check (host_id ~ '^[A-Za-z0-9_-]{22}$'),
  players      int  not null check (players between 2 and 8),   -- TUNING.tournament minPlayers / maxPlayers
  level_pipes  int[] not null,                                  -- the level table the races ran on
  submitted_at timestamptz not null default now()
);
create index if not exists tournaments_host on public.tournaments (host_id, submitted_at desc);
-- A table from before plan 39 (2.4b) checks 3-8: two players now race a lone final (gold and silver).
alter table public.tournaments drop constraint if exists tournaments_players_check;
alter table public.tournaments add constraint tournaments_players_check check (players between 2 and 8);

create table if not exists public.tournament_stats (
  player_id  text primary key check (player_id ~ '^[A-Za-z0-9_-]{22}$'),
  name       text not null check (name ~ '^[^[:cntrl:]]{1,16}$'),
  best_score int  not null default 0 check (best_score between 0 and 1000),
  gold       int  not null default 0 check (gold >= 0),
  silver     int  not null default 0 check (silver >= 0),
  bronze     int  not null default 0 check (bronze >= 0),
  events     int  not null default 0 check (events >= 0),
  updated_at timestamptz not null default now()
);

-- No player_a <> player_b check: a later merge of two ids that once raced each
-- other leaves a self-edge (filter it in analysis).
create table if not exists public.tournament_matchups (
  id            bigserial primary key,
  tournament_id text not null references public.tournaments (id) on delete cascade,
  match_id      text not null,                                  -- quarter0..3 / semi0..1 / bronze / final
  round         text not null check (round in ('quarter', 'semi', 'bronze', 'final')),
  player_a      text not null,
  player_b      text not null,
  winner_id     text not null,
  score_a       int  not null,
  score_b       int  not null,
  deaths_a      int  not null,
  deaths_b      int  not null,
  level_wins_a  int  not null,
  level_wins_b  int  not null,
  decided_by    text not null check (decided_by in ('score', 'deaths', 'levelWins', 'finalFirst')),
  played_at     timestamptz not null default now(),
  check (winner_id in (player_a, player_b))
);
create index if not exists tournament_matchups_a on public.tournament_matchups (player_a);
create index if not exists tournament_matchups_b on public.tournament_matchups (player_b);

alter table public.tournaments enable row level security;
alter table public.tournament_stats enable row level security;
alter table public.tournament_matchups enable row level security;
revoke all on public.tournaments, public.tournament_stats, public.tournament_matchups from public, anon, authenticated;
revoke all on sequence public.tournament_matchups_id_seq from public, anon, authenticated;

-- Added 2026-11-10 (Daily Dump, 🌞). Once per UTC day every player flies the same
-- date-seeded endless course at one level (3–7, from the date); one crash ends
-- the attempt. One row per (resolved) player and day: the first post is kept,
-- a resend answers 'duplicate'. Readable by no role (ids are secrets): the board
-- is daily_board(). Scores here never touch public.scores (the 🏆 board).
create table if not exists public.daily_scores (
  player_id    text not null check (player_id ~ '^[A-Za-z0-9_-]{22}$'),
  day          date not null,
  name         text not null check (name ~ '^[^[:cntrl:]]{1,16}$'),
  score        int  not null check (score between 0 and 10000),   -- LEADERBOARD.dailyMaxScore
  level        int  not null check (level between 3 and 7),       -- TUNING.daily minLevel / maxLevel
  pipes        int  not null check (pipes >= 0),
  submitted_at timestamptz not null default now(),
  primary key (player_id, day)
);
create index if not exists daily_scores_board on public.daily_scores (day, score desc, submitted_at asc);
create index if not exists daily_scores_name_key on public.daily_scores (public.name_key(name)); -- name_blocked (plan 25)
alter table public.daily_scores enable row level security;
revoke all on public.daily_scores from public, anon, authenticated;

-- The server's UTC day (plan 17, 2.4): one function, so a PGlite test can move it (tests/adventSchema.test.js
-- redefines it). The Daily, its board and the Advent pieces read it. Internal.
create or replace function public.utc_today()
returns date
language sql
stable
as $$
  select (now() at time zone 'utc')::date;
$$;
revoke execute on function public.utc_today() from public, anon, authenticated;

-- Christmas (plan 17): is p_day in the season, all of December (adventSeason in src/logic.js with
-- TUNING.advent's seasonMonth 12 and seasonLastDay 31; tests/adventSchema.test.js keeps the two the same)?
-- Keyed by the posted day, so a 31 Dec run posted on 1 Jan keeps December's rules. Internal.
create or replace function public.advent_season(p_day date)
returns boolean
language sql
immutable
as $$
  select coalesce(extract(month from p_day) = 12 and extract(day from p_day) <= 31, false);
$$;
revoke execute on function public.advent_season(date) from public, anon, authenticated;

-- Advent (plan 17, Stage 2): the pieces of December's puzzle a player found. Piece k releases on k Dec;
-- `day` is the Daily's day the run that found it started on (today or yesterday when it was posted), so
-- day = k Dec means found on its own day (the board's 🎁 and the 🧩 board's tiebreak). One row per
-- piece and season; readable by no role (advent_progress, advent_board, daily_board and player_stats answer).
create table if not exists public.advent_pieces (
  player_id    text not null check (player_id ~ '^[A-Za-z0-9_-]{22}$'),
  season       smallint not null check (season between 2026 and 9999),
  piece        smallint not null check (piece between 1 and 24),
  day          date not null,
  submitted_at timestamptz not null default now(),
  primary key (player_id, season, piece),
  check (extract(year from day) = season and extract(month from day) = 12 and extract(day from day) >= piece)
);
alter table public.advent_pieces enable row level security;
revoke all on public.advent_pieces from public, anon, authenticated;
-- Plan 54, Stage 3 (Q9, Q16): a piece found on its own day keeps its Quality score, made on the player's device
-- (logic.js adventQualityScore: 0 to 10000, lower is rarer), the run of that day it showed on and the pipes flown
-- before it, so a sign-out or a new phone gets its star back. All three or none, and none on a late find. Filled once
-- (submit_advent_piece or fill_advent_quality), never "rarer wins". The score is private to its owner: advent_progress
-- returns it to that player only, and advent_quality_share counts scores without naming anyone. Its tier is public
-- since plan 73 (Michael, 16 Dec, D4): advent_tier reads it for the 🧩 board's points (advent_board) and the
-- profile's counts (player_stats.advent); neither returns the score.
alter table public.advent_pieces add column if not exists quality smallint check (quality between 0 and 10000);
alter table public.advent_pieces add column if not exists quality_run smallint check (quality_run >= 1);
alter table public.advent_pieces add column if not exists quality_pipes int check (quality_pipes >= 0);
alter table public.advent_pieces drop constraint if exists advent_pieces_quality_whole;
alter table public.advent_pieces add constraint advent_pieces_quality_whole check (
  (quality is null) = (quality_run is null) and (quality is null) = (quality_pipes is null)
  and (quality is null or extract(day from day) = piece));

-- 32-bit FNV-1a over a text's characters (fnv1a32 in src/logic.js: day keys are
-- ASCII, so the code points match the client's UTF-16 units). Internal.
create or replace function public.fnv1a32(p text)
returns bigint
language plpgsql
immutable
as $$
declare
  h bigint := 2166136261;
  i int;
begin
  for i in 1 .. coalesce(length(p), 0) loop
    h := ((h # ascii(substr(p, i, 1))) * 16777619) & 4294967295;
  end loop;
  return h;
end;
$$;
revoke execute on function public.fnv1a32(text) from public, anon, authenticated;

-- A day's level, as the client's dailyLevel: 3 + fnv1a32('YYYY-MM-DD:level') % 5, except every 1 December, which is
-- level 4 (TUNING.daily.firstAdventLevel; added 2026-11-29, plan 57, D7: the Advent season's first day, whose gift is
-- sure from pair 9). Internal.
create or replace function public.daily_level(p_day date)
returns int
language sql
immutable
as $$
  select case when to_char(p_day, 'MM-DD') = '12-01' then 4
              else (3 + public.fnv1a32(to_char(p_day, 'YYYY-MM-DD') || ':level') % 5)::int end;
$$;
revoke execute on function public.daily_level(date) from public, anon, authenticated;

-- 💪 Trials (plan 33, from 1 Jan 2027): hand-built endless courses, the same for every player and attempt, scored by
-- pipes passed. One row per (resolved) player, trial and rev: the player's best on that rev, kept larger
-- (submit_trial_score). A retune after launch bumps a trial's rev, which starts its board afresh. posted_at is when
-- this best was posted (the board's tie-break: the earlier post first); updated_at the row's last write. No hidden
-- column: the boards leave a hidden player out with player_hidden(), as daily_board does. Readable by no role (ids
-- are secrets): the board is trial_board(), a player's own rows trial_bests(), anyone's profile player_stats().
create table if not exists public.trial_scores (
  player_id  text not null check (player_id ~ '^[A-Za-z0-9_-]{22}$'),
  trial      text not null check (trial ~ '^[a-z_]{1,24}$'),        -- trial_catalog() id
  rev        int  not null check (rev between 1 and 1000),
  name       text not null check (name ~ '^[^[:cntrl:]]{1,16}$'),
  pipes      int  not null check (pipes between 0 and 10000),       -- the run's pipes passed
  posted_at  timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (player_id, trial, rev)
);
create index if not exists trial_scores_board on public.trial_scores (trial, rev, pipes desc, posted_at asc);
create index if not exists trial_scores_name_key on public.trial_scores (public.name_key(name)); -- name_blocked, player_by_name
alter table public.trial_scores enable row level security;
revoke all on public.trial_scores from public, anon, authenticated;

-- The game's trials and their current revs: TRIALS in src/trials.js (TUNING.trials.list), in its order
-- (tests/trialSchema.test.js keeps the two the same). A run row, a post and a board take only these ids; a rev bump
-- here and in TUNING together starts that trial's board afresh. Push 2 adds trials 8 to 10. Internal.
create or replace function public.trial_catalog()
returns table (id text, rev int)
language sql
immutable
as $$
  values ('high_low', 1), ('fast_food', 1), ('squeeze', 1), ('rush_hour', 1),
         ('tailgate', 1), ('peristalsis', 1), ('heavy_load', 1);
$$;
revoke execute on function public.trial_catalog() from public, anon, authenticated;

-- The UTC day the Trials open (TUNING.trials.from; tests/trialSchema.test.js keeps the two the same). Before it
-- submit_trial_score answers 'not_open', so a client cached early cannot post. Internal.
create or replace function public.trials_from()
returns date
language sql
immutable
as $$
  select date '2027-01-01';
$$;
revoke execute on function public.trials_from() from public, anon, authenticated;

-- Added 2026-11-11 (player profiles, plan 08). Lifetime counters: one flat jsonb
-- object of whole numbers per (resolved) player, summed batch by batch
-- (submit_counters); a key starting "max" keeps the larger value instead. The
-- client names the keys (games, wins, sumScore, sumLevel, maxLevel, dailyGames,
-- deaths, farts, fiber, ...), so a new counter needs no change here. last_batch
-- is the receipt: a resend of the same batch changes nothing. No name is stored
-- (the claim rule only guards names in scores). Readable by no role: the profile
-- is player_stats().
create table if not exists public.player_counters (
  player_id      text primary key check (player_id ~ '^[A-Za-z0-9_-]{22}$'),
  counters       jsonb not null default '{}'::jsonb,
  last_batch     text,
  updated_at     timestamptz not null default now(),
  recent_batches text[] not null default '{}'
);
-- recent_batches (plan 24): the receipts of the latest 64 batches, newest first. A player's devices
-- each resend their own batch until it is confirmed, so one receipt (last_batch) let a device's
-- resend after another device's batch count twice. last_batch stays the latest, for older rows.
alter table public.player_counters add column if not exists recent_batches text[] not null default '{}';
-- A row from before the list keeps its one receipt in it (a re-run finds the list filled and leaves it).
update public.player_counters set recent_batches = array[last_batch] where last_batch is not null and recent_batches = '{}';
alter table public.player_counters enable row level security;
revoke all on public.player_counters from public, anon, authenticated;

-- Achievements (plan 08). The game decides a badge was earned and claims its id
-- (claim_achievements); the server keeps the first claim per player and id.
-- achievement_defs lists only the time-boxed quests, each with its UTC window: a
-- claim outside it (plus two days' grace) is refused. Every other id is an
-- always-available badge and needs no row here. Neither table is readable by any
-- role: player_stats() returns a player's ids and dates.
create table if not exists public.achievement_defs (
  id     text primary key check (id ~ '^[a-z0-9_]{1,40}$'),  -- an id in ACHIEVEMENTS (src/achievements.js)
  starts date not null,                                      -- its from (UTC day)
  ends   date not null,                                      -- its to (UTC day, inclusive)
  check (ends >= starts)
);
alter table public.achievement_defs enable row level security;
revoke all on public.achievement_defs from public, anon, authenticated;
-- Time-boxed quests: one row per catalog entry with from / to (tests/achievements.test.js
-- checks they agree). Re-running the file updates a window. The Advent trees (plan 17, 2.6b; S1,
-- Michael 26 Nov): one a player for December 2026, 🎄 for all 24 pieces found by 24 Dec, else 🌲 by
-- 31 Dec; the game claims them from its own pieces (S11 (a)), and claims close on 2 Jan (the grace).
insert into public.achievement_defs (id, starts, ends) values
  ('advent_tree_2026', '2026-12-01', '2026-12-31'),
  ('advent_pine_2026', '2026-12-01', '2026-12-31')
on conflict (id) do update set starts = excluded.starts, ends = excluded.ends;

create table if not exists public.player_achievements (
  player_id      text not null check (player_id ~ '^[A-Za-z0-9_-]{22}$'),
  achievement_id text not null check (achievement_id ~ '^[a-z0-9_]{1,40}$'),
  earned_at      timestamptz not null default now(),
  primary key (player_id, achievement_id)
);
alter table public.player_achievements enable row level security;
revoke all on public.player_achievements from public, anon, authenticated;

-- Added 2026-11-12 (player tags, v0.16.0). One row per (resolved) player: when the
-- server first saw them (joined_at; exact = recorded by a write function, false
-- for the backfill below, which only knows the earliest timestamp a table still
-- holds) and whether they are a game dev (set by the owner: admin_set_dev).
-- Readable by no role: player_stats and board_tags return the tags.
create table if not exists public.player_meta (
  player_id text primary key check (player_id ~ '^[A-Za-z0-9_-]{22}$'),
  joined_at timestamptz not null default now(),
  exact     boolean not null default true,
  dev       boolean not null default false
);
-- When this player last shared or renamed on the 📚 board (plan 25): share_education and
-- rename_education wait 5 s between two (education_paced). Here, not on the 📚 row, because Stop
-- sharing deletes that row.
alter table public.player_meta add column if not exists edu_named_at timestamptz;
-- Invited to share on the 📚 board (plan 28, 2.4): set by every share share_education takes (the first
-- with the invite code); an invited player shares and joins the pilot without it. Joining the pilot sets
-- nothing here (AUD-040): the pilot keeps to its own tables.
alter table public.player_meta add column if not exists edu_invited boolean not null default false;
-- Hidden by the owner (plan 30, admin_flag_player): when, and the owner's note. Every board and every
-- lookup by name leaves a hidden player out for everyone but the player.
alter table public.player_meta add column if not exists hidden_at timestamptz;
alter table public.player_meta add column if not exists hidden_note text check (hidden_note is null or length(hidden_note) <= 200);
-- Day streaks for every profile (plan 34, 34.14, Michael: "Store time zone"): the IANA time zone the
-- player's device last sent with play_days (never shown; player_stats counts their Singleplayer days in
-- it), and the longest Singleplayer streak play_days has seen, kept past the run log's 90 days.
alter table public.player_meta add column if not exists tz text check (tz is null or length(tz) <= 64);
alter table public.player_meta add column if not exists single_best int not null default 0 check (single_best >= 0);
-- When tz last changed (Checkpoint 34c): play_days raises single_best only once the zone has stood for a
-- week, so a zone sent once and taken back leaves nothing behind.
alter table public.player_meta add column if not exists tz_at timestamptz;
alter table public.player_meta enable row level security;
revoke all on public.player_meta from public, anon, authenticated;

-- Backfill: every player the tables already know, at their earliest timestamp
-- (inexact: a score row's time moves when the best improves). Re-running adds
-- nobody new: the write functions record players as they post (touch_player).
insert into public.player_meta (player_id, joined_at, exact)
select pid, min(ts), false from (
  select player_id as pid, updated_at as ts from public.scores
  union all select player_id, submitted_at from public.daily_scores
  union all select player_id, updated_at from public.tournament_stats
  union all select host_id, submitted_at from public.tournaments
  union all select player_id, updated_at from public.player_counters
  union all select player_id, earned_at from public.player_achievements
) x
group by pid
on conflict (player_id) do nothing;

-- A (resolved) player seen by a write function: recorded once, exact. Internal.
create or replace function public.touch_player(v_id text)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.player_meta (player_id, joined_at, exact) values (v_id, now(), true)
  on conflict (player_id) do nothing;
$$;
revoke execute on function public.touch_player(text) from public, anon, authenticated;

-- Is this (resolved) player hidden by the owner (plan 30)? Internal.
create or replace function public.player_hidden(v_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.player_meta m where m.player_id = v_id and m.hidden_at is not null);
$$;
revoke execute on function public.player_hidden(text) from public, anon, authenticated;

-- Added 2026-11-13 (education mode's 📚 board, plan 21 Stage 3b). Education mode keeps its
-- answers, grades and badges on the device. A player may choose to show a little of it: their
-- name, the average of their graded runs, how many runs that is, and their education badges.
-- That choice is one row here, made by share_education and deleted by unshare_education; nothing
-- about a player who has not chosen is ever stored. Right and wrong counts never come here.
--
-- education_settings: one row. board_open: while false only 🔧 dev players may share (the owner
-- opens it: admin_set_education_open). invite_hash and phase belong to the tester pilot's
-- answer uploads (a later step of plan 21).
create table if not exists public.education_settings (
  id          boolean primary key default true check (id),
  board_open  boolean not null default false,
  invite_hash text,
  phase       text not null default 'pilot' check (phase in ('pilot', 'beta', 'study'))
);
insert into public.education_settings (id) values (true) on conflict (id) do nothing;
alter table public.education_settings enable row level security;
revoke all on public.education_settings from public, anon, authenticated;

-- education_public: one row per (resolved) player who shares. runs = graded runs; grade_sum =
-- their grades added up, each a whole number of hundredths of a percent (0–10000), so the
-- average is grade_sum / runs. badges = { id: 'YYYY-MM-DD' }, ids starting edu_ (EDU_ACHIEVEMENTS
-- in src/achievements.js). name follows the score board's claim rule and is what the 📚 board
-- shows for a player with no score-board row. last_batch is the receipt of the latest batch.
-- shared_at names this round of sharing: a device sends it with every batch, and a device still
-- holding an older round's (sharing was stopped and started again elsewhere) is told to start
-- over, so no run is counted twice or left out. A new row's updated_at starts an hour back, so
-- the first batch is not rate limited. Readable by no role: education_board and player_stats.
create table if not exists public.education_public (
  player_id  text primary key check (player_id ~ '^[A-Za-z0-9_-]{22}$'),
  name       text not null check (name ~ '^[^[:cntrl:]]{1,16}$'),
  runs       int not null default 0 check (runs >= 0),
  grade_sum  bigint not null default 0 check (grade_sum >= 0),
  badges     jsonb not null default '{}'::jsonb,
  last_batch text,
  shared_at  timestamptz not null default date_trunc('milliseconds', clock_timestamp()),
  updated_at timestamptz not null default now() - interval '1 hour',
  recent_batches text[] not null default '{}',
  check (grade_sum <= runs::bigint * 10000)
);
-- recent_batches (plan 24): the receipts of the latest 64 batches in this round, newest first (as
-- player_counters', above: several devices feed one row).
alter table public.education_public add column if not exists recent_batches text[] not null default '{}';
update public.education_public set recent_batches = array[last_batch] where last_batch is not null and recent_batches = '{}';
create index if not exists education_public_name_key on public.education_public (public.name_key(name));
alter table public.education_public enable row level security;
revoke all on public.education_public from public, anon, authenticated;

-- Added 2026-11-13 (the education tester pilot, plan 21 Stage 3b). A tester who chooses to, in
-- the game's Education data panel, sends each quiz answer here: an adult, with the invite code.
-- The pilot tests the tools. Its answers are never analysed or quoted, and are deleted before
-- the next phase (admin_purge_phase).
--
-- research_participants: one row per (resolved) player who joined. research_id is a random id
-- made here; it is the only id the answers carry. phase is education_settings.phase when they
-- joined. last_batch is the receipt of their latest batch of events. This table is the one
-- place a player id meets a research id: readable by no role, and withdrawing deletes the row.
create table if not exists public.research_participants (
  player_id       text primary key check (player_id ~ '^[A-Za-z0-9_-]{22}$'),
  research_id     text not null unique default replace(gen_random_uuid()::text, '-', ''),
  phase           text not null check (phase in ('pilot', 'beta', 'study')),
  adult           boolean not null check (adult),
  consent_version text not null check (consent_version ~ '^[a-z0-9._-]{1,24}$'),
  consented_at    timestamptz not null default now(),
  last_batch      text,
  updated_at      timestamptz not null default now() - interval '1 hour',
  joined_at       timestamptz not null default date_trunc('milliseconds', clock_timestamp())
);
-- joined_at (plan 24): this participation's token. Set when the row is made and never changed, so
-- every device of one participation holds the same value (enrol_research hands it out); a withdrawal
-- and a new join make a new one, and a device still holding the old one is refused ('not enrolled').
alter table public.research_participants add column if not exists joined_at timestamptz not null default date_trunc('milliseconds', clock_timestamp());
alter table public.research_participants enable row level security;
revoke all on public.research_participants from public, anon, authenticated;

-- research_responses: one row per quiz answer, under the research id, never a player id.
-- event_id is made on the device, so a resent batch adds nothing. The columns are what the
-- owner's views read; data is the whole event as the game recorded it (src/research.js
-- answerEvent), its known fields only. client_at is the device's clock, received_at ours.
create table if not exists public.research_responses (
  event_id    text primary key check (event_id ~ '^[A-Za-z0-9_-]{22}$'),
  research_id text not null,
  phase       text not null check (phase in ('pilot', 'beta', 'study')),
  card_id     text not null check (card_id ~ '^[A-Z]{2}-[0-9]{2}$'),
  context     text not null check (context in ('break', 'revive', 'bonus')),
  correct     boolean not null,
  rt_ms       int check (rt_ms is null or rt_ms >= 0),
  seen        int not null default 0 check (seen >= 0),
  since_ms    bigint check (since_ms is null or since_ms >= 0),
  client_at   timestamptz not null,
  received_at timestamptz not null default now(),
  data        jsonb not null default '{}'::jsonb
);
create index if not exists research_responses_participant on public.research_responses (research_id, client_at);
create index if not exists research_responses_card on public.research_responses (card_id);

-- The invitation's backfill (plan 28, 2.4): players already on the 📚 board were invited before the
-- column existed; marked so Stop then Share still works. Re-running changes nothing. A pilot
-- participant gets no mark: taking part lets them share and join without the code, and the pilot
-- leaves nothing in player_meta, so Withdraw and the purge leave only what RESEARCH.md names (AUD-040).
insert into public.player_meta (player_id, joined_at, exact, edu_invited)
select player_id, now(), false, true from public.education_public
on conflict (player_id) do update set edu_invited = true;
alter table public.research_responses enable row level security;
revoke all on public.research_responses from public, anon, authenticated;

-- Profiles look players up by the name a board shows (player_by_name).
create index if not exists tournament_stats_name_key on public.tournament_stats (public.name_key(name));
create index if not exists daily_scores_name_key on public.daily_scores (public.name_key(name));

-- Two counter objects as one: per key the larger value for keys starting "max",
-- else the sum (addCounters in src/achievements.js). Internal.
create or replace function public.merge_counters(a jsonb, b jsonb)
returns jsonb
language sql
immutable
as $$
  select coalesce(jsonb_object_agg(k,
           case when k like 'max%'
                then greatest(coalesce((a->>k)::bigint, 0), coalesce((b->>k)::bigint, 0))
                else coalesce((a->>k)::bigint, 0) + coalesce((b->>k)::bigint, 0) end), '{}'::jsonb)
  from (select jsonb_object_keys(coalesce(a, '{}'::jsonb)) as k
        union
        select jsonb_object_keys(coalesce(b, '{}'::jsonb))) keys;
$$;
revoke execute on function public.merge_counters(jsonb, jsonb) from public, anon, authenticated;

-- Add n to a server-only counter (SERVER_COUNTERS: dethroned) of a (resolved)
-- player. Leaves last_batch and updated_at alone; a row it creates starts an hour
-- back, so the player's next counter batch is not rate limited by it. Internal.
create or replace function public.add_server_counter(v_id text, p_key text, p_n int)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.player_counters (player_id, counters, last_batch, updated_at)
  values (v_id, jsonb_build_object(p_key, p_n), null, now() - interval '1 hour')
  on conflict (player_id) do update
    set counters = public.merge_counters(public.player_counters.counters, excluded.counters);
$$;
revoke execute on function public.add_server_counter(text, text, int) from public, anon, authenticated;

-- The player a board name belongs to, as the boards pick a display name: the
-- latest score-board name first; then a tournament, daily, 💪 trial (plan 33) or
-- 📚 education board name, for a player with no score-board rows. Null when nobody
-- shows under that name. admin_flag_player, admin_unflag_player, admin_runs and
-- player_stats by name find a player through it. Internal.
create or replace function public.player_by_name(p_name text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select s.player_id from public.scores s
      where public.name_key(s.name) = public.name_key(p_name)
      order by s.updated_at desc limit 1),
    (select t.player_id from public.tournament_stats t
      where public.name_key(t.name) = public.name_key(p_name)
        and not exists (select 1 from public.scores s where s.player_id = t.player_id)
      order by t.updated_at desc limit 1),
    (select d.player_id from public.daily_scores d
      where public.name_key(d.name) = public.name_key(p_name)
        and not exists (select 1 from public.scores s where s.player_id = d.player_id)
      order by d.submitted_at desc limit 1),
    (select x.player_id from public.trial_scores x
      where public.name_key(x.name) = public.name_key(p_name)
        and not exists (select 1 from public.scores s where s.player_id = x.player_id)
      order by x.updated_at desc limit 1),
    (select e.player_id from public.education_public e
      where public.name_key(e.name) = public.name_key(p_name)
        and not exists (select 1 from public.scores s where s.player_id = e.player_id)
      order by e.shared_at desc limit 1));
$$;
revoke execute on function public.player_by_name(text) from public, anon, authenticated;

-- Fold the player v_merge into v_keep (both already resolved, distinct): per
-- toilet kind the kept row takes the higher score with that score's level and
-- write time, every kept row carries the kept player's name (the merged one's
-- when the kept player had no rows yet), the merged rows go, the merged id
-- becomes an alias of v_keep and its own aliases are re-pointed. Tournament
-- stats fold too (medals and events summed, best race score kept, the kept
-- player's stats name), and matchups and receipts are re-pointed. Daily Dump
-- rows move to the kept id; on a day both played, the kept player's row stays.
-- 💪 trial rows (plan 33) move to the kept id; on a trial and rev both flew, the
-- larger best stays (with its post time and name); held trial posts follow.
-- Lifetime counters merge (merge_counters) and achievements join, each keeping
-- its earlier date; player_meta keeps the earlier join and either's dev flag.
-- The 📚 education row: when only the merged player shares, the row moves to the
-- kept id as it is. When both share, their devices each hold a different round
-- (shared_at) and each has sent its own runs: adding the rows would count a
-- device's runs twice once it is told to start over. So the kept row starts a
-- new, empty round instead (the kept name stays) and every device sends its
-- whole record again when it next syncs. A research participant moves to the kept
-- id; when both joined, the merged one's answers move under the kept research id
-- (one person, one participant). Online devices follow to the kept id (plan 39), and the online
-- name is the kept board name when there is one (plan 63). Internal.
create or replace function public.fold_player(v_keep text, v_merge text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
  r record;
  v_keep_first timestamptz;
  v_merge_first timestamptz;
  v_lost text; -- the side whose devices lose trust in this fold, if one does
  v_tname text; -- the kept player's trial name after the fold (plan 71)
begin
  if v_keep = v_merge then
    return;
  end if;
  -- Both players' rows, locked in a fixed order so two folds cannot deadlock.
  perform pg_advisory_xact_lock(hashtext(least(v_keep, v_merge)));
  perform pg_advisory_xact_lock(hashtext(greatest(v_keep, v_merge)));
  -- And their 📚 rows (plan 25, A2): a grade batch, share, rename or unshare waits for the fold
  -- instead of writing a row the fold is moving, then follows the alias (education_lock).
  perform pg_advisory_xact_lock(hashtext('education:' || least(v_keep, v_merge)));
  perform pg_advisory_xact_lock(hashtext('education:' || greatest(v_keep, v_merge)));
  select name into v_name from public.scores where player_id = v_keep order by updated_at desc limit 1;
  if v_name is null then
    select name into v_name from public.scores where player_id = v_merge order by updated_at desc limit 1;
  end if;
  for r in select * from public.scores where player_id = v_merge loop
    insert into public.scores (player_id, name, score, toilet, level, updated_at)
    values (v_keep, v_name, r.score, r.toilet, r.level, r.updated_at)
    on conflict (player_id, toilet) do update
      set score      = greatest(public.scores.score, excluded.score),
          level      = case when excluded.score > public.scores.score then excluded.level else public.scores.level end,
          updated_at = case when excluded.score > public.scores.score then excluded.updated_at else public.scores.updated_at end;
  end loop;
  delete from public.scores where player_id = v_merge;
  insert into public.tournament_stats (player_id, name, best_score, gold, silver, bronze, events, updated_at)
  select v_keep, m.name, m.best_score, m.gold, m.silver, m.bronze, m.events, m.updated_at
  from public.tournament_stats m where m.player_id = v_merge
  on conflict (player_id) do update
    set best_score = greatest(public.tournament_stats.best_score, excluded.best_score),
        gold       = public.tournament_stats.gold + excluded.gold,
        silver     = public.tournament_stats.silver + excluded.silver,
        bronze     = public.tournament_stats.bronze + excluded.bronze,
        events     = public.tournament_stats.events + excluded.events,
        updated_at = greatest(public.tournament_stats.updated_at, excluded.updated_at);
  delete from public.tournament_stats where player_id = v_merge;
  update public.tournament_matchups
    set player_a  = case when player_a = v_merge then v_keep else player_a end,
        player_b  = case when player_b = v_merge then v_keep else player_b end,
        winner_id = case when winner_id = v_merge then v_keep else winner_id end
  where v_merge in (player_a, player_b);
  update public.tournaments set host_id = v_keep where host_id = v_merge;
  insert into public.daily_scores (player_id, day, name, score, level, pipes, submitted_at)
  select v_keep, d.day, d.name, d.score, d.level, d.pipes, d.submitted_at
  from public.daily_scores d where d.player_id = v_merge
  on conflict (player_id, day) do update -- a December day keeps the higher (plan 17); else the kept player's row
    set score = excluded.score, level = excluded.level, pipes = excluded.pipes, submitted_at = excluded.submitted_at
    where public.advent_season(excluded.day) and excluded.score > public.daily_scores.score;
  delete from public.daily_scores where player_id = v_merge;
  -- 💪 rows end under one name (plan 71): the kept player's latest trial name, else the merged one's (as release_run).
  select x.name into v_tname from public.trial_scores x where x.player_id = v_keep order by x.updated_at desc limit 1;
  if v_tname is null then
    select x.name into v_tname from public.trial_scores x where x.player_id = v_merge order by x.updated_at desc limit 1;
  end if;
  insert into public.trial_scores (player_id, trial, rev, name, pipes, posted_at, updated_at) -- plan 33
  select v_keep, x.trial, x.rev, x.name, x.pipes, x.posted_at, x.updated_at
  from public.trial_scores x where x.player_id = v_merge
  on conflict (player_id, trial, rev) do update
    set name = excluded.name, pipes = excluded.pipes, posted_at = excluded.posted_at, updated_at = excluded.updated_at
    where excluded.pipes > public.trial_scores.pipes;
  delete from public.trial_scores where player_id = v_merge;
  update public.trial_scores set name = v_tname where player_id = v_keep and name <> v_tname;
  -- Advent pieces (plan 17): every piece of both, at the earlier day each was found, with that row's Quality score
  -- (plan 54, Stage 3); found on the same day, the kept player's score, else the merged one's (the day and time stay).
  insert into public.advent_pieces (player_id, season, piece, day, submitted_at, quality, quality_run, quality_pipes)
  select v_keep, a.season, a.piece, a.day, a.submitted_at, a.quality, a.quality_run, a.quality_pipes
  from public.advent_pieces a where a.player_id = v_merge
  on conflict (player_id, season, piece) do update
    set day           = least(public.advent_pieces.day, excluded.day),
        submitted_at  = case when excluded.day < public.advent_pieces.day then excluded.submitted_at else public.advent_pieces.submitted_at end,
        quality       = excluded.quality,
        quality_run   = excluded.quality_run,
        quality_pipes = excluded.quality_pipes
    where excluded.day < public.advent_pieces.day
       or (excluded.day = public.advent_pieces.day and public.advent_pieces.quality is null and excluded.quality is not null);
  delete from public.advent_pieces where player_id = v_merge;
  insert into public.player_counters (player_id, counters, last_batch, updated_at, recent_batches)
  select v_keep, m.counters, m.last_batch, m.updated_at, m.recent_batches
  from public.player_counters m where m.player_id = v_merge
  on conflict (player_id) do update
    set counters   = public.merge_counters(public.player_counters.counters, excluded.counters),
        updated_at = greatest(public.player_counters.updated_at, excluded.updated_at),
        recent_batches = (public.player_counters.recent_batches || array_remove(array[excluded.last_batch], null) || excluded.recent_batches)[1:64];
  delete from public.player_counters where player_id = v_merge;
  insert into public.player_achievements (player_id, achievement_id, earned_at)
  select v_keep, a.achievement_id, a.earned_at
  from public.player_achievements a where a.player_id = v_merge
  on conflict (player_id, achievement_id) do update
    set earned_at = least(public.player_achievements.earned_at, excluded.earned_at);
  delete from public.player_achievements where player_id = v_merge;
  insert into public.player_meta (player_id, joined_at, exact, dev, edu_named_at, edu_invited, hidden_at, hidden_note, tz, single_best, tz_at)
  select v_keep, m.joined_at, m.exact, m.dev, m.edu_named_at, m.edu_invited, m.hidden_at, m.hidden_note, m.tz, m.single_best, m.tz_at from public.player_meta m where m.player_id = v_merge
  on conflict (player_id) do update
    set exact     = case when excluded.joined_at < public.player_meta.joined_at then excluded.exact else public.player_meta.exact end,
        joined_at = least(public.player_meta.joined_at, excluded.joined_at),
        dev       = public.player_meta.dev or excluded.dev,
        edu_named_at = greatest(public.player_meta.edu_named_at, excluded.edu_named_at),
        edu_invited = public.player_meta.edu_invited or excluded.edu_invited,
        hidden_at = least(public.player_meta.hidden_at, excluded.hidden_at), -- hidden when either was (plan 30)
        hidden_note = coalesce(public.player_meta.hidden_note, excluded.hidden_note),
        tz = coalesce(public.player_meta.tz, excluded.tz), -- plan 34, 34.14
        tz_at = case when public.player_meta.tz is not null then public.player_meta.tz_at else excluded.tz_at end,
        single_best = greatest(public.player_meta.single_best, excluded.single_best);
  delete from public.player_meta where player_id = v_merge;
  update public.scores set hidden = public.player_hidden(v_keep) where player_id = v_keep;
  if exists (select 1 from public.education_public where player_id = v_keep) then
    if exists (select 1 from public.education_public where player_id = v_merge) then
      update public.education_public
        set runs = 0, grade_sum = 0, badges = '{}'::jsonb, last_batch = null, recent_batches = '{}',
            shared_at = date_trunc('milliseconds', clock_timestamp()), updated_at = now() - interval '1 hour'
      where player_id = v_keep;
      delete from public.education_public where player_id = v_merge;
    end if;
  else
    update public.education_public set player_id = v_keep where player_id = v_merge;
  end if;
  if exists (select 1 from public.research_participants where player_id = v_keep) then
    -- (The alias is not `r`: that is this function's loop record.)
    update public.research_responses resp
      set research_id = k.research_id
    from public.research_participants k, public.research_participants m
    where k.player_id = v_keep and m.player_id = v_merge and resp.research_id = m.research_id;
    delete from public.research_participants where player_id = v_merge;
  else
    update public.research_participants set player_id = v_keep where player_id = v_merge;
  end if;
  delete from public.run_log m where m.player_id = v_merge
    and exists (select 1 from public.run_log k where k.player_id = v_keep and k.run_id = m.run_id);
  update public.run_log set player_id = v_keep where player_id = v_merge; -- plan 30
  update public.held_scores set player_id = v_keep where player_id = v_merge;
  update public.score_steps set player_id = v_keep where player_id = v_merge;
  insert into public.score_retractions (player_id, toilet, score, level, at) -- plan 61
  select v_keep, x.toilet, x.score, x.level, x.at from public.score_retractions x where x.player_id = v_merge
  on conflict do nothing;
  delete from public.score_retractions where player_id = v_merge;
  -- Online play (plan 39): the merged player's devices follow. Trust (M1): a merge needs only the two
  -- ids, so trust goes to a side with a device trusted and seen in the last 7 days. When only one side
  -- has one, the other side's devices drop to pending (they pair with a code), as a link does for
  -- stale devices; when both have one, the senior side keeps it: the one first trusted earlier
  -- (online_trust, which a Clear and a removed device keep, so an owner who cleared and came back is
  -- still senior to a made-up player linked since: AUD-103, plan 39 3.1). So a made-up player merged
  -- with a stolen id, either way round, gains nothing, however long its device sat idle (AUD-094).
  -- When neither has one, every device keeps its trust and the 7-day rule decides the next link (M1's
  -- accepted residual). The online name is the board name every kept row now carries (v_name; plan 63,
  -- D2: before it, a merge that kept a throwaway's id kept its online name over the board name),
  -- when either side has board rows; under D2 (a), accepted, a made-up player kept with a board row
  -- and merged with a stolen id shows its own name online, as the board already does, until the
  -- owner renames (their post takes the board back, their paired link then online; a merge needs both
  -- secret ids, and the stolen one already lets its holder post as the owner). With no board rows
  -- on either side it is the side's that keeps trust (the kept player's when nobody loses it, or the
  -- merged one's when the kept player has none). The pairing codes of the merged player, and of a
  -- side that lost trust, go. Rooms follow, so a merge mid-race keeps both racers seated.
  select case when count(*) > 0 then least(min(o.linked_at), (select t.since from public.online_trust t where t.player_id = v_keep)) end
    into v_keep_first from public.online_players o
   where o.player_id = v_keep and o.trusted and o.seen_at > now() - interval '7 days';
  select case when count(*) > 0 then least(min(o.linked_at), (select t.since from public.online_trust t where t.player_id = v_merge)) end
    into v_merge_first from public.online_players o
   where o.player_id = v_merge and o.trusted and o.seen_at > now() - interval '7 days';
  if v_keep_first is not null and (v_merge_first is null or v_keep_first <= v_merge_first) then
    update public.online_players set trusted = false where player_id = v_merge;
    v_lost := v_merge;
  elsif v_merge_first is not null then
    update public.online_players set trusted = false where player_id = v_keep;
    delete from public.online_pairings where player_id = v_keep;
    v_lost := v_keep;
  end if;
  update public.online_players set player_id = v_keep where player_id = v_merge;
  insert into public.online_profiles (player_id, name, updated_at)
  select v_keep, o.name, o.updated_at from public.online_profiles o where o.player_id = v_merge
  on conflict (player_id) do update set name = excluded.name, updated_at = excluded.updated_at
    where v_lost = v_keep;
  delete from public.online_profiles where player_id = v_merge;
  if v_name is not null then -- the board name, when either side has board rows (plan 63, D2)
    update public.online_profiles set name = v_name, updated_at = now()
     where player_id = v_keep and name is distinct from v_name;
  end if;
  -- A player's first trust goes with trust: the merged side's when the kept side lost it, the older of
  -- the two when nobody did; the kept side keeps its own when the merged side lost it.
  if v_lost = v_keep then
    insert into public.online_trust (player_id, since) values (v_keep, v_merge_first)
    on conflict (player_id) do update set since = excluded.since;
  elsif v_lost = v_merge then
    insert into public.online_trust (player_id, since) values (v_keep, v_keep_first)
    on conflict (player_id) do nothing;
  else
    insert into public.online_trust (player_id, since)
    select v_keep, t.since from public.online_trust t where t.player_id = v_merge
    on conflict (player_id) do update set since = least(public.online_trust.since, excluded.since);
  end if;
  delete from public.online_trust where player_id = v_merge;
  delete from public.online_pairings where player_id = v_merge;
  update public.rooms set host_player = v_keep where host_player = v_merge;
  update public.rooms set guest_player = v_keep where guest_player = v_merge;
  -- Online races follow trust (plan 39, 2.4r; Michael, 21 Nov), as the devices do: they are the player's
  -- private history, and a merge needs only the two ids. A side that lost trust above leaves its races
  -- under the id that is folded away (the merged side's stay; the kept side's move there, as the trusted
  -- side's come to the kept id), so a made-up player merged with a stolen id adds nothing to the owner's
  -- history, either way round. When nobody lost trust, every race moves. A race between the two ids is
  -- one player's now and shows nowhere (online_races).
  if v_lost = v_keep then
    update public.matches set host_player = case when host_player = v_keep then v_merge else v_keep end
     where host_player in (v_keep, v_merge);
    update public.matches set guest_player = case when guest_player = v_keep then v_merge else v_keep end
     where guest_player in (v_keep, v_merge);
  elsif v_lost is null then
    update public.matches set host_player = v_keep where host_player = v_merge;
    update public.matches set guest_player = v_keep where guest_player = v_merge;
  end if;
  -- Friends, asks and blocks follow trust in the same way (plan 39, 3.1; item 33a's proposal).
  perform public.online_fold_friends(v_keep, v_merge, v_lost);
  update public.player_aliases set canonical_id = v_keep, merged_at = now() where canonical_id = v_merge;
  insert into public.player_aliases (alias_id, canonical_id)
  values (v_merge, v_keep)
  on conflict (alias_id) do update set canonical_id = v_keep, merged_at = now();
end;
$$;
revoke execute on function public.fold_player(text, text) from public, anon, authenticated;

-- The game's merge after "Load user code": p_keep_id is the pasted code's id (the
-- one the device adopts), p_merge_id the id the device had before. Holding both
-- secrets is the proof they are one person. Both are resolved first, so merging
-- an alias, or an id already folded into the other, is a no-op; safe to retry.
create or replace function public.merge_players(p_keep_id text, p_merge_id text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_keep text;
  v_merge text;
begin
  if p_keep_id is null or p_keep_id !~ '^[A-Za-z0-9_-]{22}$' or p_merge_id is null or p_merge_id !~ '^[A-Za-z0-9_-]{22}$' then
    raise exception 'bad player id';
  end if;
  v_keep := public.resolve_player(p_keep_id);
  v_merge := public.resolve_player(p_merge_id);
  if v_keep = v_merge then
    return;
  end if;
  perform public.fold_player(v_keep, v_merge);
end;
$$;

-- Maintenance only (no role may call these; run them in the SQL editor as the
-- project owner). admin_merge_name folds every id holding p_name's key into the
-- one with the highest score (ties: the earliest write) and returns how many it
-- folded. admin_merge_all_duplicates does that for every duplicated key. Only
-- when you know the duplicates are one person: a fold cannot be undone.
create or replace function public.admin_merge_name(p_name text)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_key text;
  v_keep text;
  v_id text;
  n int := 0;
begin
  v_key := public.name_key(p_name);
  select player_id into v_keep from public.scores where public.name_key(name) = v_key order by score desc, updated_at asc limit 1;
  if v_keep is null then
    return 0;
  end if;
  for v_id in select distinct player_id from public.scores where public.name_key(name) = v_key and player_id <> v_keep loop
    perform public.fold_player(v_keep, v_id);
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke execute on function public.admin_merge_name(text) from public, anon, authenticated;

create or replace function public.admin_merge_all_duplicates()
returns table (username text, folded int)
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
begin
  for r in
    select public.name_key(name) as k from public.scores group by 1 having count(distinct player_id) > 1
  loop
    username := r.k;
    folded := public.admin_merge_name(r.k);
    return next;
  end loop;
end;
$$;
revoke execute on function public.admin_merge_all_duplicates() from public, anon, authenticated;

-- Standing of one of a player's rows (on or off the toilet) on the mixed board,
-- in the order the board uses (score desc, then earlier write first), among the
-- rows the board shows and the player's own rows (plan 30). Returns null when the
-- player has no row of that kind.
--   {"rank": 23, "total": 150, "score": 41, "toilet": true, "level": 3}
drop function if exists public.player_rank(text);
create or replace function public.player_rank(p_player_id text, p_toilet boolean default false)
returns json
language sql
stable
security definer
set search_path = public
as $$
  -- Among the rows this player sees (board_rows: their own at their own best, held ones included, plan 30).
  with b as (
    select * from public.board_rows(public.resolve_player(p_player_id))
  ), me as (
    select * from b where b.pid = public.resolve_player(p_player_id) and b.toilet = coalesce(p_toilet, false)
  )
  select json_build_object(
    'rank',   1 + (select count(*) from b o where o.score > me.score or (o.score = me.score and o.at < me.at)),
    'total',  (select count(*) from b),
    'score',  me.score,
    'toilet', me.toilet,
    'level',  me.level)
  from me;
$$;

-- A finished tournament (🏅) from the host device: one call per tournament.
-- p_tournament (src/tournament.js tournamentPayload):
--   { "id": 22-char id, "levelPipes": [10, 25, …],
--     "players": [{ "id": player id | null, "name": name | null }, …],   (null id = a guest)
--     "matches": [{ "id": "quarter0", "round": "quarter", "a": 0, "b": 3, "winner": 0 | 1,
--                   "by": "score" | "deaths" | "levelWins" | "finalFirst",
--                   "slots": [{ "score", "deaths", "levelWins", "finalFirst" }, …] }, …] }
-- Raced matches only (byes are implied). Returns 'ok', or 'duplicate' for a
-- tournament already received (a resend after a lost answer). Raises 'bad host
-- id', 'rate limited' (another tournament from this host in the last 60 s) or
-- 'bad tournament: <why>' when the bracket is not one createTournament can
-- produce: per-round counts from the player count, each player at most once per
-- round, every semi side the winner of its quarter or a bye, the final the two
-- semi winners (3 players: the semi winner and the bye; 2 players: the final alone, plan 39), the bronze match the
-- two semi losers, and each winner the one its slots give (score, then fewer
-- crashes, then more level wins, then first across the final line: raceOutcome).
-- The medals are derived here: the client only reports races. Then each linked
-- player's stats row gets +1 event, their medal and their best race score, and
-- every race between two linked players becomes a matchup row.
create or replace function public.submit_tournament(p_host_id text, p_tournament jsonb)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  t jsonb := p_tournament;
  v_host text;
  v_tid text;
  v_n int;
  v_size int;
  v_pipes int[];
  v_ids text[];
  v_names text[];
  v_pid text;
  v_pname text;
  p jsonb;
  m jsonb;
  i int;
  k int;
  a int;
  b int;
  w int;
  v_by text;
  v_mid text;
  v_round text;
  sc0 int; sc1 int; d0 int; d1 int; lw0 int; lw1 int; ff0 boolean; ff1 boolean;
  v_want text;
  v_rows int;
  -- per match id: the winner / loser player index, and the two sides
  win jsonb := '{}'::jsonb;
  lose jsonb := '{}'::jsonb;
  sides jsonb := '{}'::jsonb;
  in_quarters int[] := '{}';
  in_semis int[] := '{}';
  seen int[];
  v_gold int;
  v_silver int;
  v_bronze int;
  v_best int;
  v_name text;
  q int;
  side_player int;
begin
  if p_host_id is null or p_host_id !~ '^[A-Za-z0-9_-]{22}$' then
    raise exception 'bad host id';
  end if;
  if t is null or jsonb_typeof(t) <> 'object' or jsonb_typeof(t->'players') is distinct from 'array' or jsonb_typeof(t->'matches') is distinct from 'array' then
    raise exception 'bad tournament: shape';
  end if;
  v_tid := t->>'id';
  if v_tid is null or v_tid !~ '^[A-Za-z0-9_-]{22}$' then
    raise exception 'bad tournament: id';
  end if;
  if jsonb_typeof(t->'levelPipes') is distinct from 'array' or jsonb_array_length(t->'levelPipes') not between 1 and 50
     or exists (select 1 from jsonb_array_elements(t->'levelPipes') e where jsonb_typeof(e) <> 'number' or (e #>> '{}') !~ '^[0-9]{1,4}$' or (e #>> '{}')::int not between 1 and 1000) then
    raise exception 'bad tournament: levelPipes';
  end if;
  select array_agg((e #>> '{}')::int order by o) into v_pipes from jsonb_array_elements(t->'levelPipes') with ordinality x(e, o);

  -- One tournament at a time per host; the receipt first, so a resend (or two
  -- drains racing) is answered 'duplicate' before anything is counted twice.
  v_host := public.resolve_player(p_host_id);
  perform pg_advisory_xact_lock(hashtext('tournament:' || v_host));
  v_n := jsonb_array_length(t->'players');
  if v_n < 2 or v_n > 8 then
    raise exception 'bad tournament: % players', v_n;
  end if;
  insert into public.tournaments (id, host_id, players, level_pipes) values (v_tid, v_host, v_n, v_pipes)
  on conflict (id) do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    return 'duplicate';
  end if;
  if exists (select 1 from public.tournaments r where r.host_id = v_host and r.id <> v_tid and r.submitted_at > now() - interval '60 seconds') then
    raise exception 'rate limited';
  end if;

  -- Players: a valid id and name, or a guest (both null). Linked ids are resolved
  -- and must be distinct: two codes of one (merged) player are one competitor.
  v_ids := array_fill(null::text, array[v_n]);
  v_names := array_fill(null::text, array[v_n]);
  for i in 0 .. v_n - 1 loop
    p := t->'players'->i;
    if jsonb_typeof(p) is distinct from 'object' then
      raise exception 'bad tournament: player %', i;
    end if;
    v_pid := p->>'id';
    v_pname := p->>'name';
    if v_pid is null then
      continue;
    end if;
    if v_pid !~ '^[A-Za-z0-9_-]{22}$' or not public.name_ok(v_pname) then
      raise exception 'bad tournament: player %', i;
    end if;
    v_pid := public.resolve_player(v_pid);
    if v_pid = any(v_ids) then
      raise exception 'bad tournament: one player twice';
    end if;
    v_ids[i + 1] := v_pid;
    v_names[i + 1] := v_pname;
  end loop;

  -- Matches: the right number per round for v_n players, each id once.
  v_size := case when v_n <= 4 then 4 else 8 end;
  if (select count(*) from jsonb_array_elements(t->'matches') e where e->>'round' = 'quarter') <> greatest(0, v_n - 4)
     or (select count(*) from jsonb_array_elements(t->'matches') e where e->>'round' = 'semi') <> (case when v_n >= 4 then 2 when v_n = 3 then 1 else 0 end)
     or (select count(*) from jsonb_array_elements(t->'matches') e where e->>'round' = 'bronze') <> (case when v_n >= 4 then 1 else 0 end)
     or (select count(*) from jsonb_array_elements(t->'matches') e where e->>'round' = 'final') <> 1
     or jsonb_array_length(t->'matches') <> v_n - 1 + (case when v_n >= 4 then 1 else 0 end) then
    raise exception 'bad tournament: match count';
  end if;

  for k in 0 .. jsonb_array_length(t->'matches') - 1 loop
    m := t->'matches'->k;
    v_mid := m->>'id';
    v_round := m->>'round';
    if v_mid is null or sides ? v_mid
       or not (v_round = 'quarter' and v_size = 8 and v_mid ~ '^quarter[0-3]$'
            or v_round = 'semi' and v_mid ~ '^semi[01]$'
            or v_round = 'bronze' and v_mid = 'bronze'
            or v_round = 'final' and v_mid = 'final') then
      raise exception 'bad tournament: match id %', coalesce(v_mid, '?');
    end if;
    if coalesce(m->>'a', '') !~ '^[0-9]$' or coalesce(m->>'b', '') !~ '^[0-9]$' or coalesce(m->>'winner', '') !~ '^[01]$' then
      raise exception 'bad tournament: % sides', v_mid;
    end if;
    a := (m->>'a')::int;
    b := (m->>'b')::int;
    w := (m->>'winner')::int;
    if a >= v_n or b >= v_n or a = b then
      raise exception 'bad tournament: % sides', v_mid;
    end if;
    if jsonb_typeof(m->'slots') is distinct from 'array' or jsonb_array_length(m->'slots') <> 2
       or exists (select 1 from jsonb_array_elements(m->'slots') e
                  where jsonb_typeof(e) is distinct from 'object'
                     or coalesce(e->>'score', '') !~ '^[0-9]{1,4}$' or coalesce(e->>'deaths', '') !~ '^[0-9]{1,4}$'
                     or coalesce(e->>'levelWins', '') !~ '^[0-9]{1,2}$' or jsonb_typeof(e->'finalFirst') is distinct from 'boolean') then
      raise exception 'bad tournament: % slots', v_mid;
    end if;
    sc0 := (m->'slots'->0->>'score')::int;  sc1 := (m->'slots'->1->>'score')::int;
    d0  := (m->'slots'->0->>'deaths')::int; d1  := (m->'slots'->1->>'deaths')::int;
    lw0 := (m->'slots'->0->>'levelWins')::int; lw1 := (m->'slots'->1->>'levelWins')::int;
    ff0 := (m->'slots'->0->>'finalFirst')::boolean; ff1 := (m->'slots'->1->>'finalFirst')::boolean;
    if sc0 > 1000 or sc1 > 1000 then
      raise exception 'bad tournament: % score', v_mid;
    end if;
    -- The winner its slots give (raceOutcome); a tournament race cannot be a draw.
    v_by := m->>'by';
    v_want := case when sc0 <> sc1 then 'score' when d0 <> d1 then 'deaths' when lw0 <> lw1 then 'levelWins' when ff0 <> ff1 then 'finalFirst' end;
    if v_want is null or v_by is distinct from v_want
       or w <> (case v_want when 'score' then (case when sc0 > sc1 then 0 else 1 end)
                            when 'deaths' then (case when d0 < d1 then 0 else 1 end)
                            when 'levelWins' then (case when lw0 > lw1 then 0 else 1 end)
                            else (case when ff0 then 0 else 1 end) end) then
      raise exception 'bad tournament: % winner', v_mid;
    end if;
    sides := sides || jsonb_build_object(v_mid, jsonb_build_array(a, b));
    win := win || jsonb_build_object(v_mid, case when w = 0 then a else b end);
    lose := lose || jsonb_build_object(v_mid, case when w = 0 then b else a end);
    if v_round = 'quarter' then
      in_quarters := in_quarters || array[a, b];
    elsif v_round = 'semi' then
      in_semis := in_semis || array[a, b];
    end if;
  end loop;

  -- Each player at most once per round.
  if (select count(distinct x) from unnest(in_quarters) x) <> coalesce(array_length(in_quarters, 1), 0)
     or (select count(distinct x) from unnest(in_semis) x) <> coalesce(array_length(in_semis, 1), 0) then
    raise exception 'bad tournament: a player twice in a round';
  end if;

  -- Semis (8 slots): side k of semi s is the winner of quarter 2s + k, or, when
  -- that quarter had a bye, a player who raced no quarter.
  if v_size = 8 then
    for k in 0 .. 1 loop
      for i in 0 .. 1 loop
        side_player := (sides->('semi' || k)->>i)::int;
        q := 2 * k + i;
        if sides ? ('quarter' || q) then
          if side_player <> (win->>('quarter' || q))::int then
            raise exception 'bad tournament: semi% side %', k, i;
          end if;
        elsif side_player = any(in_quarters) then
          raise exception 'bad tournament: semi% side %', k, i;
        end if;
      end loop;
    end loop;
  end if;

  -- The final: side s is the winner of semi s, or (3 players, or 2) a player in no semi.
  for i in 0 .. 1 loop
    side_player := (sides->'final'->>i)::int;
    if sides ? ('semi' || i) then
      if side_player <> (win->>('semi' || i))::int then
        raise exception 'bad tournament: final side %', i;
      end if;
    elsif v_size <> 4 or side_player = any(in_semis) then
      raise exception 'bad tournament: final side %', i;
    end if;
  end loop;

  -- The bronze match: side s is the loser of semi s.
  if sides ? 'bronze' then
    for i in 0 .. 1 loop
      if (sides->'bronze'->>i)::int <> (lose->>('semi' || i))::int then
        raise exception 'bad tournament: bronze side %', i;
      end if;
    end loop;
  end if;

  -- Every player raced at least once (the counts and the checks above imply it; cheap to state).
  select array_agg(distinct x) into seen from (
    select (e->>'a')::int x from jsonb_array_elements(t->'matches') e
    union select (e->>'b')::int from jsonb_array_elements(t->'matches') e) s;
  if coalesce(array_length(seen, 1), 0) <> v_n then
    raise exception 'bad tournament: a player never raced';
  end if;

  v_gold := (win->>'final')::int;
  v_silver := (lose->>'final')::int;
  v_bronze := case when sides ? 'bronze' then (win->>'bronze')::int
                   else (lose->>(case when sides ? 'semi0' then 'semi0' else 'semi1' end))::int end;

  -- Stats, one linked player at a time in id order (two tournaments sharing
  -- players lock rows in the same order). The name: the player's score-board
  -- name when they have one; else the code's name unless another player holds
  -- it on the score board (a code can carry any name), then their stats name or 'Player'.
  for i in select o - 1 from unnest(v_ids) with ordinality u(id, o) where id is not null order by id loop
    v_pid := v_ids[i + 1];
    select max(case when (e->>'a')::int = i then (e->'slots'->0->>'score')::int else (e->'slots'->1->>'score')::int end)
      into v_best
      from jsonb_array_elements(t->'matches') e
      where (e->>'a')::int = i or (e->>'b')::int = i;
    select s.name into v_name from public.scores s where s.player_id = v_pid order by s.updated_at desc limit 1;
    if v_name is null then
      if public.name_blocked(public.name_key(v_names[i + 1]), v_pid) then
        select st.name into v_name from public.tournament_stats st where st.player_id = v_pid;
        v_name := coalesce(v_name, 'Player');
      else
        v_name := v_names[i + 1];
      end if;
    end if;
    perform public.touch_player(v_pid);
    insert into public.tournament_stats (player_id, name, best_score, gold, silver, bronze, events, updated_at)
    values (v_pid, v_name, coalesce(v_best, 0),
            case when i = v_gold then 1 else 0 end, case when i = v_silver then 1 else 0 end, case when i = v_bronze then 1 else 0 end,
            1, now())
    on conflict (player_id) do update
      set name       = excluded.name,
          best_score = greatest(public.tournament_stats.best_score, excluded.best_score),
          gold       = public.tournament_stats.gold + excluded.gold,
          silver     = public.tournament_stats.silver + excluded.silver,
          bronze     = public.tournament_stats.bronze + excluded.bronze,
          events     = public.tournament_stats.events + 1,
          updated_at = now();
  end loop;

  -- Head-to-head: every race between two linked players.
  insert into public.tournament_matchups (tournament_id, match_id, round, player_a, player_b, winner_id, score_a, score_b, deaths_a, deaths_b, level_wins_a, level_wins_b, decided_by)
  select v_tid, e->>'id', e->>'round', v_ids[(e->>'a')::int + 1], v_ids[(e->>'b')::int + 1],
         v_ids[(case when (e->>'winner')::int = 0 then e->>'a' else e->>'b' end)::int + 1],
         (e->'slots'->0->>'score')::int, (e->'slots'->1->>'score')::int,
         (e->'slots'->0->>'deaths')::int, (e->'slots'->1->>'deaths')::int,
         (e->'slots'->0->>'levelWins')::int, (e->'slots'->1->>'levelWins')::int,
         e->>'by'
  from jsonb_array_elements(t->'matches') e
  where v_ids[(e->>'a')::int + 1] is not null and v_ids[(e->>'b')::int + 1] is not null;

  return 'ok';
end;
$$;

-- The 🏅 board: the top p_limit (1–100) linked players by gold, silver, bronze,
-- best race score (earlier first on a full tie), each with the name on the
-- score board when they have one. With p_player_id, that player's row is
-- flagged `me` and appended with its true rank when it is not on the page. No
-- ids leave the server. p_offset (plan 28, 5.2; default 0, so page 1's call is
-- unchanged): the page of places p_offset + 1 to p_offset + p_limit. The old
-- two-argument signature is dropped first, so a call never finds two. A row whose
-- shown name fails name_ok is left out before ranks, for everyone (plan 71).
drop function if exists public.tournament_board(text, int);
create or replace function public.tournament_board(p_player_id text default null, p_limit int default 25, p_offset int default 0)
returns table (rank int, name text, best_score int, gold int, silver int, bronze int, events int, me boolean)
language sql
stable
security definer
set search_path = public
as $$
  with caller as (
    select public.resolve_player(p_player_id) as cid where p_player_id ~ '^[A-Za-z0-9_-]{22}$'
  ), page as ( -- places lo + 1 to hi (plan 28, 5.2)
    select least(greatest(coalesce(p_offset, 0), 0), 1000000) as lo, least(greatest(coalesce(p_offset, 0), 0), 1000000) + least(greatest(coalesce(p_limit, 25), 1), 100) as hi
  ), ranked as (
    select st.player_id as pid,
           coalesce((select s.name from public.scores s where s.player_id = st.player_id order by s.updated_at desc limit 1), st.name) as pname,
           st.best_score as pbest, st.gold as pgold, st.silver as psilver, st.bronze as pbronze, st.events as pevents,
           row_number() over (order by st.gold desc, st.silver desc, st.bronze desc, st.best_score desc, st.updated_at asc)::int as prank
    from public.tournament_stats st
    where (not public.player_hidden(st.player_id) or st.player_id = (select cid from caller)) -- plan 30
      and public.name_ok(coalesce((select s.name from public.scores s where s.player_id = st.player_id order by s.updated_at desc limit 1), st.name)) -- plan 71
  )
  select r.prank, r.pname, r.pbest, r.pgold, r.psilver, r.pbronze, r.pevents,
         coalesce(r.pid = (select cid from caller), false)
  from ranked r
  where (r.prank > (select lo from page) and r.prank <= (select hi from page)) or r.pid = (select cid from caller)
  order by r.prank;
$$;

-- A Daily Dump score (🌞). p_day is the run's UTC day: today, or yesterday (a run
-- that ended after midnight, or posted later from offline); p_level must be that
-- day's level (daily_level). The name follows the score board's claim rule. The
-- first post per player and day is kept: a resend (or a second device) answers
-- 'duplicate' and changes nothing. Returns 'ok' or 'duplicate'; errors raise.
create or replace function public.submit_daily_score(p_player_id text, p_name text, p_day date, p_score int, p_level int, p_pipes int)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := public.utc_today();
  v_id text;
  v_key text;
  v_rows int;
  v_top_before text;
  v_top_after text;
  v_cur public.daily_scores%rowtype;
  v_last timestamptz;
begin
  if p_player_id is null or p_player_id !~ '^[A-Za-z0-9_-]{22}$' then
    raise exception 'bad player id';
  end if;
  if not public.name_ok(p_name) then
    raise exception 'bad name';
  end if;
  if p_score is null or p_score < 0 or p_score > 10000 then
    raise exception 'bad score';
  end if;
  if p_pipes is null or p_pipes < 0 then
    raise exception 'bad pipes';
  end if;
  if p_day is null or p_day not in (v_today, v_today - 1) then
    raise exception 'bad day';
  end if;
  if p_level is null or p_level <> public.daily_level(p_day) then
    raise exception 'bad level';
  end if;

  v_id := public.resolve_player(p_player_id);
  v_key := public.name_key(p_name);
  perform pg_advisory_xact_lock(hashtext(v_key));
  if public.name_blocked(v_key, v_id) then
    raise exception 'name taken';
  end if;

  perform public.touch_player(v_id);

  -- December (plan 17, 2.4): play as often as you like; the board keeps each player's best of the day.
  -- Every post that raises the row (or makes the first) is matched to its run (plan 30, as board_post
  -- does for 🏆): held, it is kept in held_scores and answered 'kept', like a post that raised nothing,
  -- which writes nothing. A raise within 5 s of the player's last one that day is refused ('too soon';
  -- not a "bad" message, so the game keeps it and sends it again). A held post never blocks a later one.
  if public.advent_season(p_day) then
    perform pg_advisory_xact_lock(hashtext('board:daily:' || p_day::text));
    select * into v_cur from public.daily_scores ds where ds.player_id = v_id and ds.day = p_day;
    if v_cur.player_id is not null and p_score <= v_cur.score then
      return 'kept';
    end if;
    select greatest(v_cur.submitted_at, max(h.posted_at)) into v_last
    from public.held_scores h where h.player_id = v_id and h.board = 'daily' and h.day = p_day;
    if v_last is not null and v_last > now() - interval '5 seconds' then
      raise exception 'too soon';
    end if;
    if public.post_must_hold(v_id, false, p_score, p_level, p_day) then
      insert into public.held_scores (player_id, board, day, name, score, level, pipes, run_id)
      values (v_id, 'daily', p_day, p_name, p_score, p_level, p_pipes,
              (select r.run_id from public.run_log r where r.player_id = v_id and r.mode = 'daily' and r.held
                 and r.day = p_day and r.score = p_score order by r.received_at desc limit 1));
      update public.daily_scores set name = p_name where player_id = v_id and name <> p_name;
      return 'kept';
    end if;
    select ds.player_id into v_top_before from public.daily_scores ds where ds.day = p_day and not public.player_hidden(ds.player_id) order by ds.score desc, ds.submitted_at asc limit 1;
    insert into public.daily_scores (player_id, day, name, score, level, pipes)
    values (v_id, p_day, p_name, p_score, p_level, p_pipes)
    on conflict (player_id, day) do update
      set name = excluded.name, score = excluded.score, level = excluded.level, pipes = excluded.pipes, submitted_at = now()
      where excluded.score > public.daily_scores.score;
    get diagnostics v_rows = row_count;
    if v_rows = 0 then
      return 'kept';
    end if;
    update public.daily_scores set name = p_name where player_id = v_id and name <> p_name;
    select ds.player_id into v_top_after from public.daily_scores ds where ds.day = p_day and not public.player_hidden(ds.player_id) order by ds.score desc, ds.submitted_at asc limit 1;
    if v_top_after = v_id and v_top_before is not null and v_top_before <> v_id then
      perform public.add_server_counter(v_id, 'dethroned', 1);
    end if;
    return 'ok';
  end if;

  -- The day's first post is matched to its run (plan 30): held, it is kept in held_scores and
  -- answered as stored ('ok', then 'duplicate'); the player's earlier days follow the name as usual.
  if not exists (select 1 from public.daily_scores ds where ds.player_id = v_id and ds.day = p_day) then
    if exists (select 1 from public.held_scores h where h.player_id = v_id and h.board = 'daily' and h.day = p_day and h.released_at is null) then
      return 'duplicate';
    end if;
    if public.post_must_hold(v_id, false, p_score, p_level, p_day) then
      insert into public.held_scores (player_id, board, day, name, score, level, pipes, run_id)
      values (v_id, 'daily', p_day, p_name, p_score, p_level, p_pipes,
              (select r.run_id from public.run_log r where r.player_id = v_id and r.mode = 'daily' and r.held
                 and r.day = p_day and r.score = p_score order by r.received_at desc limit 1));
      update public.daily_scores set name = p_name where player_id = v_id and name <> p_name;
      return 'ok';
    end if;
  end if;

  -- 👑 Dethroned: that day's #1 (score, then the earlier post) before and after this post.
  perform pg_advisory_xact_lock(hashtext('board:daily:' || p_day::text));
  select ds.player_id into v_top_before from public.daily_scores ds where ds.day = p_day and not public.player_hidden(ds.player_id) order by ds.score desc, ds.submitted_at asc limit 1;
  insert into public.daily_scores (player_id, day, name, score, level, pipes)
  values (v_id, p_day, p_name, p_score, p_level, p_pipes)
  on conflict (player_id, day) do nothing;
  get diagnostics v_rows = row_count;
  if v_rows > 0 then
    -- The player's earlier days follow the name posted now, as score rows do, so a rename frees the
    -- old name (name_blocked counts 🌞 names; plan 25).
    update public.daily_scores set name = p_name where player_id = v_id and name <> p_name;
    select ds.player_id into v_top_after from public.daily_scores ds where ds.day = p_day and not public.player_hidden(ds.player_id) order by ds.score desc, ds.submitted_at asc limit 1;
    if v_top_after = v_id and v_top_before is not null and v_top_before <> v_id then
      perform public.add_server_counter(v_id, 'dethroned', 1);
    end if;
  end if;
  return case when v_rows = 0 then 'duplicate' else 'ok' end;
end;
$$;

-- The 🌞 board for p_day (default: today, UTC): the top p_limit (1–100) by score,
-- earlier post first on a tie, each with the name on the score board when the
-- player has one. With p_player_id, that player's row is flagged `me` and
-- appended with its true rank when it is not on the page. `total` is how many
-- played that day. No ids leave the server. p_offset (plan 28, 5.2; default 0,
-- so page 1's call is unchanged): the page of places p_offset + 1 to p_offset +
-- p_limit. The old three-argument signature is dropped first.
-- December (plan 17, 2.4): `gift` (🎁) when the player found that day's own piece on that day (advent_pieces;
-- never 25 to 31 Dec), and the caller's own row is the higher of their stored row and their best held post.
-- The answer gained `gift`, so the four-argument signature is dropped and made again (its grant below).
drop function if exists public.daily_board(text, date, int);
drop function if exists public.daily_board(text, date, int, int);
create or replace function public.daily_board(p_player_id text default null, p_day date default null, p_limit int default 25, p_offset int default 0)
returns table (rank int, name text, score int, level int, pipes int, me boolean, total int, gift boolean)
language sql
stable
security definer
set search_path = public
as $$
  with caller as (
    select public.resolve_player(p_player_id) as cid where p_player_id ~ '^[A-Za-z0-9_-]{22}$'
  ), page as ( -- places lo + 1 to hi (plan 28, 5.2)
    select least(greatest(coalesce(p_offset, 0), 0), 1000000) as lo, least(greatest(coalesce(p_offset, 0), 0), 1000000) + least(greatest(coalesce(p_limit, 25), 1), 100) as hi
  ), today as (
    select coalesce(p_day, public.utc_today()) as d
  ), held as ( -- the caller's best held post of the day (plan 30): one row
    select h.player_id, h.day, h.name, h.score, h.level, coalesce(h.pipes, 0) as pipes, h.posted_at
    from public.held_scores h
    where h.board = 'daily' and h.released_at is null and h.player_id = (select cid from caller) and h.day = (select d from today)
    order by h.score desc, h.posted_at asc limit 1
  ), ranked as (
    select ds.player_id as pid,
           coalesce((select s.name from public.scores s where s.player_id = ds.player_id order by s.updated_at desc limit 1), ds.name) as pname,
           ds.score as pscore, ds.level as plevel, ds.pipes as ppipes,
           row_number() over (order by ds.score desc, ds.submitted_at asc)::int as prank,
           (count(*) over ())::int as ptotal,
           exists (select 1 from public.advent_pieces a -- plan 17: that day's own piece, found that day
                   where a.player_id = ds.player_id and a.season = extract(year from ds.day) and a.piece = extract(day from ds.day) and a.day = ds.day) as pgift
    from (
      select x.player_id, x.day, x.name, x.score, x.level, x.pipes, x.submitted_at from public.daily_scores x
      where x.day = (select d from today)
        and not exists (select 1 from held where held.player_id = x.player_id and held.score > x.score and public.advent_season(x.day))
      union all -- the caller's own held post of the day (plan 30); in December when it is higher than their row
      select h.player_id, h.day, h.name, h.score, h.level, h.pipes, h.posted_at from held h
      where not exists (select 1 from public.daily_scores y where y.player_id = h.player_id and y.day = h.day
                          and (not public.advent_season(y.day) or y.score >= h.score))
    ) ds
    where ds.day = (select d from today)
      and (not public.player_hidden(ds.player_id) or ds.player_id = (select cid from caller)) -- plan 30
      and public.name_ok(coalesce((select s.name from public.scores s where s.player_id = ds.player_id order by s.updated_at desc limit 1), ds.name)) -- plan 71
  )
  select r.prank, r.pname, r.pscore, r.plevel, r.ppipes,
         coalesce(r.pid = (select cid from caller), false), r.ptotal, r.pgift
  from ranked r
  where (r.prank > (select lo from page) and r.prank <= (select hi from page)) or r.pid = (select cid from caller)
  order by r.prank;
$$;

-- A piece's Quality score from one entry of a batch (plan 54, Stage 3): its q (0 to 10000), run (1 to 32767) and
-- pipes (0 or more) as whole JSON numbers, all three, as array[q, run, pipes]; null for anything else, never an error
-- (a device-made score that is junk costs the piece its score, never the batch). Internal.
create or replace function public.advent_quality_parts(e jsonb)
returns int[]
language plpgsql
immutable
as $$
begin
  if jsonb_typeof(e) is distinct from 'object' then
    return null;
  end if;
  if jsonb_typeof(e -> 'q') is distinct from 'number' or jsonb_typeof(e -> 'run') is distinct from 'number'
     or jsonb_typeof(e -> 'pipes') is distinct from 'number' then
    return null;
  end if;
  if (e ->> 'q') !~ '^\d{1,5}$' or (e ->> 'run') !~ '^\d{1,5}$' or (e ->> 'pipes') !~ '^\d{1,9}$' then
    return null;
  end if;
  if (e ->> 'q')::int > 10000 or (e ->> 'run')::int not between 1 and 32767 then
    return null;
  end if;
  return array[(e ->> 'q')::int, (e ->> 'run')::int, (e ->> 'pipes')::int];
end;
$$;
revoke execute on function public.advent_quality_parts(jsonb) from public, anon, authenticated;

-- Advent (plan 17, 2.4): the pieces a Daily run found, sent as a batch, 1 to 24 { piece, day } entries
-- (day: the Daily's day the run started on). Each is judged alone: refused when its day is neither today
-- nor yesterday (utc_today), is outside December, or its piece is not out yet on that day (piece k on k
-- Dec); kept (not stored; the game keeps it while its day is today or yesterday) when the player's Daily
-- runs of that day are all held, or with require_run on (plan 30) when there is none; else stored, once
-- per piece and season (one already stored counts as stored; its earlier day and score stay). One call per player
-- per 5 s ('too soon'). Answers { stored, kept, refused } (piece numbers). Errors raise ('bad ...').
-- Plan 54, Stage 3 (Q16): an entry may also carry the piece's Quality score { q, run, pipes } (a 0.39.0 build or
-- later); a new row found on the piece's own day keeps it (advent_quality_parts: junk is stored as no score, never
-- raised); a late find keeps none. A row stored without one gets it from fill_advent_quality.
create or replace function public.submit_advent_piece(p_player_id text, p_pieces jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := public.utc_today();
  v_id text;
  v_last timestamptz;
  v_need boolean;
  v_hold boolean;
  e jsonb;
  v_piece int;
  v_day date;
  v_q int[];
  v_stored int[] := '{}';
  v_kept int[] := '{}';
  v_refused int[] := '{}';
begin
  if p_player_id is null or p_player_id !~ '^[A-Za-z0-9_-]{22}$' then
    raise exception 'bad player id';
  end if;
  if p_pieces is null or jsonb_typeof(p_pieces) <> 'array' or jsonb_array_length(p_pieces) not between 1 and 24 then
    raise exception 'bad pieces';
  end if;
  for e in select value from jsonb_array_elements(p_pieces) loop
    if jsonb_typeof(e) is distinct from 'object' or jsonb_typeof(e -> 'piece') is distinct from 'number' or coalesce(e ->> 'piece', '') !~ '^\d{1,2}$'
       or jsonb_typeof(e -> 'day') is distinct from 'string' or coalesce(e ->> 'day', '') !~ '^\d{4}-\d{2}-\d{2}$' then
      raise exception 'bad pieces';
    end if;
  end loop;
  v_id := public.resolve_player(p_player_id);
  perform public.touch_player(v_id);
  perform pg_advisory_xact_lock(hashtext('advent:' || v_id));
  select max(a.submitted_at) into v_last from public.advent_pieces a where a.player_id = v_id;
  if v_last is not null and v_last > now() - interval '5 seconds' then
    raise exception 'too soon';
  end if;
  v_need := coalesce((select b.require_run from public.board_settings b where b.id), false);
  for e in select value from jsonb_array_elements(p_pieces) loop
    v_piece := (e ->> 'piece')::int;
    begin
      v_day := (e ->> 'day')::date;
    exception when others then
      raise exception 'bad pieces';
    end;
    if v_day not in (v_today, v_today - 1) or not public.advent_season(v_day) or v_piece < 1 or v_piece > least(24, extract(day from v_day)::int) then
      v_refused := v_refused || v_piece;
      continue;
    end if;
    -- As post_must_hold judges a post (plan 30): an unheld run that day clears it; only held ones hold it; none, require_run.
    v_hold := case when exists (select 1 from public.run_log r where r.player_id = v_id and r.mode = 'daily' and r.day = v_day and not r.held) then false
                   when exists (select 1 from public.run_log r where r.player_id = v_id and r.mode = 'daily' and r.day = v_day) then true
                   else v_need end;
    if v_hold then
      v_kept := v_kept || v_piece;
      continue;
    end if;
    v_q := case when extract(day from v_day)::int = v_piece then public.advent_quality_parts(e) end; -- a late find: none
    insert into public.advent_pieces (player_id, season, piece, day, quality, quality_run, quality_pipes)
    values (v_id, extract(year from v_day)::smallint, v_piece, v_day, v_q[1], v_q[2], v_q[3])
    on conflict (player_id, season, piece) do nothing;
    v_stored := v_stored || v_piece;
  end loop;
  return jsonb_build_object('stored', to_jsonb(v_stored), 'kept', to_jsonb(v_kept), 'refused', to_jsonb(v_refused));
end;
$$;

-- The pieces this player holds for p_season, [{ piece, day }] by piece (the game merges them into its
-- store: the earlier day wins). The player's own id only (aliases resolved); nothing else. A piece with a Quality
-- score (plan 54, Stage 3) adds quality, quality_run and quality_pipes; an older build reads piece and day only.
create or replace function public.advent_progress(p_player_id text, p_season int)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object('piece', a.piece, 'day', to_char(a.day, 'YYYY-MM-DD'))
                            || case when a.quality is null then '{}'::jsonb
                                    else jsonb_build_object('quality', a.quality, 'quality_run', a.quality_run, 'quality_pipes', a.quality_pipes) end
                            order by a.piece), '[]'::jsonb)
  from public.advent_pieces a
  where p_player_id ~ '^[A-Za-z0-9_-]{22}$' and a.player_id = public.resolve_player(p_player_id) and a.season = p_season;
$$;

-- The back-fill (plan 54, Stage 3, Q9): Quality scores this player's device holds for pieces of p_season it found on
-- their own day, 1 to 24 { piece, q, run, pipes } entries, sent after the page load's advent_progress for the ones the
-- server has none for (scores made before 0.39.0, or a row another device stored without one). Each fills the
-- player's row of that piece once: only when the row exists, was found on the piece's own day and has no score yet
-- (first stored wins, never "rarer wins"); day and submitted_at stay (the 🧩 board's ties and submit's 5 s pacing read
-- them). Answers how many rows it filled. Never raises: a junk entry, a bad id or batch, or more than 24 entries fill
-- nothing (the device asks again next page load, so no "sent" flag is kept). Unpaced: a call can only fill, once.
create or replace function public.fill_advent_quality(p_player_id text, p_season int, p_scores jsonb)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id text;
  e jsonb;
  v_q int[];
  v_one int;
  v_n int := 0;
begin
  if p_player_id is null or p_player_id !~ '^[A-Za-z0-9_-]{22}$' or p_season is null or p_scores is null
     or jsonb_typeof(p_scores) <> 'array' or jsonb_array_length(p_scores) not between 1 and 24 then
    return 0;
  end if;
  v_id := public.resolve_player(p_player_id);
  for e in select value from jsonb_array_elements(p_scores) loop
    v_q := public.advent_quality_parts(e);
    if v_q is null or jsonb_typeof(e -> 'piece') is distinct from 'number' or coalesce(e ->> 'piece', '') !~ '^\d{1,2}$' then
      continue;
    end if;
    update public.advent_pieces a
       set quality = v_q[1], quality_run = v_q[2], quality_pipes = v_q[3]
     where a.player_id = v_id and a.season = p_season and a.piece = (e ->> 'piece')::int
       and a.quality is null and extract(day from a.day) = a.piece;
    get diagnostics v_one = row_count;
    v_n := v_n + v_one;
  end loop;
  return v_n;
end;
$$;

-- The tap card's line (plan 54, Stage 3, Q14 b and Q17 b): around the caller's own stored Quality score of piece p_piece
-- in p_season (aliases resolved), how many of that piece's on-day scores are at or under it (as rare or rarer: lower is
-- rarer; the caller's own counts) and how many there are, { at_or_rarer, of }; null for a bad id, no row, a row without
-- a score, or a junk season or piece. Hidden players (plan 30) are left out, except the caller's own row. It takes no
-- score to compare, only the caller's own (Michael's Q17 (b), 30 Nov: a form taking any score let a 🎁 finder's exact
-- score be probed), so a new finder moves the counts by at most one, telling only whether they matched or beat you.
-- Two counts and nothing per player. The scores are device-made (unchecked), so a forged one moves its piece's counts
-- by one; the card (Stage 4) leaves the line out below a minimum count. Since plan 73 a piece's tier (never its score)
-- is public through advent_board's points and player_stats.advent; this answer is unchanged.
create or replace function public.advent_quality_share(p_player_id text, p_season int, p_piece int)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with me as (
    select public.resolve_player(p_player_id) as id where p_player_id ~ '^[A-Za-z0-9_-]{22}$'
  ), mine as (
    select a.quality as q from public.advent_pieces a, me
    where a.player_id = me.id and a.season = p_season and a.piece = p_piece and a.quality is not null
  )
  select (select jsonb_build_object('at_or_rarer', count(*) filter (where a.quality <= mine.q), 'of', count(*))
          from public.advent_pieces a
          where a.season = p_season and a.piece = p_piece and a.quality is not null -- on its day: the table's check
            and (not public.player_hidden(a.player_id) or a.player_id = (select id from me)))
  from mine;
$$;

-- A player's tree for p_season (plan 17, S1 as Michael decided 26 Nov): 'decorated' (🎄) for all 24 pieces
-- found by 24 Dec, late finds included; else 'plain' (🌲) for all 24 by 31 Dec; else null. Internal.
create or replace function public.advent_award(v_id text, p_season int)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case when count(*) < 24 then null
              when max(a.day) <= make_date(p_season, 12, 24) then 'decorated'
              else 'plain' end
  from public.advent_pieces a where a.player_id = v_id and a.season = p_season;
$$;
revoke execute on function public.advent_award(text, int) from public, anon, authenticated;

-- A piece's Quality tier (plan 73, D1, D4): the server's copy of adventQualityLook (src/logic.js, with
-- TUNING.advent.quality.cuts 7000, 4500, 2500, 1000 in src/config.js; tests/adventSchema.test.js keeps them equal).
-- -1 Poor for a piece found after its own day (whatever it holds); 0 Common for an on-day piece with no score (the
-- book's gold); else 0 Common to 4 Legendary, how many cuts the score is at or under (lower is rarer). Internal.
create or replace function public.advent_tier(p_day date, p_piece int, p_quality int)
returns int
language sql
immutable
as $$
  select case when p_day is null or p_piece is null or extract(month from p_day) <> 12 or extract(day from p_day) <> p_piece then -1
              when p_quality is null or p_quality < 0 or p_quality > 10000 then 0
              else (p_quality <= 7000)::int + (p_quality <= 4500)::int + (p_quality <= 2500)::int + (p_quality <= 1000)::int end;
$$;
revoke execute on function public.advent_tier(date, int, int) from public, anon, authenticated;

-- A tier's points on the 🧩 board (plan 73, D1): Poor 1, Common 2, Uncommon 3, Rare 4, Epic 5, Legendary 6, so a found
-- piece always outscores a missing one. The mirror of adventPiecePoints and TUNING.advent.quality.points
-- (tests/adventSchema.test.js keeps them equal). Internal.
create or replace function public.advent_points(p_tier int)
returns int
language sql
immutable
as $$
  select case when p_tier is null then 0 when p_tier < 0 then 1 else least(p_tier, 4) + 2 end;
$$;
revoke execute on function public.advent_points(int) from public, anon, authenticated;

-- The 🧩 board for p_season (default: this year): players by points (plan 73, D2: each piece's advent_points, so rarer
-- pieces count more), then pieces found (most first), then pieces found on their own day (most first), then the time
-- the last of them came in (earlier first) (S13), each with their tree (advent_award). Points come from the stored
-- rows at read time; a piece's tier is public, its score is not (D4). Names as daily_board picks them; no ids. Hidden
-- players (plan 30) are left out except the caller's own row, which comes with every page (me). A page from p_offset,
-- as daily_board's. A player whose shown name fails name_ok is left out before ranks, for everyone (plan 71).
-- The answer gained `points` (plan 73), so the signature is dropped and made again (its grant below).
drop function if exists public.advent_board(text, int, int, int);
create or replace function public.advent_board(p_player_id text default null, p_season int default null, p_limit int default 25, p_offset int default 0)
returns table (rank int, name text, pieces int, points int, on_day int, award text, me boolean, total int)
language sql
stable
security definer
set search_path = public
as $$
  with caller as (
    select public.resolve_player(p_player_id) as cid where p_player_id ~ '^[A-Za-z0-9_-]{22}$'
  ), page as (
    select least(greatest(coalesce(p_offset, 0), 0), 1000000) as lo, least(greatest(coalesce(p_offset, 0), 0), 1000000) + least(greatest(coalesce(p_limit, 25), 1), 100) as hi
  ), season as (
    select coalesce(p_season, extract(year from public.utc_today())::int) as y
  ), agg as (
    select a.player_id as pid, count(*)::int as n,
           sum(public.advent_points(public.advent_tier(a.day, a.piece, a.quality)))::int as pts,
           (count(*) filter (where a.day = make_date(a.season, 12, a.piece)))::int as onday,
           max(a.submitted_at) as last_at
    from public.advent_pieces a
    where a.season = (select y from season)
      and (not public.player_hidden(a.player_id) or a.player_id = (select cid from caller))
    group by a.player_id
  ), named as (
    select g.*, coalesce((select s.name from public.scores s where s.player_id = g.pid order by s.updated_at desc limit 1),
                         (select d.name from public.daily_scores d where d.player_id = g.pid order by d.submitted_at desc limit 1)) as pname
    from agg g
  ), ranked as (
    select n.*, row_number() over (order by n.pts desc, n.n desc, n.onday desc, n.last_at asc)::int as prank, (count(*) over ())::int as ptotal
    from named n where public.name_ok(n.pname) -- a name the board can show (plan 71); null is none
  )
  select r.prank, r.pname, r.n, r.pts, r.onday, public.advent_award(r.pid, (select y from season)),
         coalesce(r.pid = (select cid from caller), false), r.ptotal
  from ranked r
  where (r.prank > (select lo from page) and r.prank <= (select hi from page)) or r.pid = (select cid from caller)
  order by r.prank;
$$;

-- Lifetime counters (plan 08): add one batch of this device's runs to the
-- player's totals and return the totals (merged across every device and merged
-- id), so the game can judge lifetime badges on them. p_batch is the receipt: the
-- same batch again (a reply lost on the way back) changes nothing and returns the
-- totals. One batch per player per 5 s ('rate limited': the client keeps it and
-- retries). A batch is checked as a whole: every value a whole number up to
-- 1,000,000; a run scores at most LEADERBOARD.maxScore and reaches at most level
-- TUNING.levels.lastLevel. Errors raise ('bad ...': the client drops the batch).
create or replace function public.submit_counters(p_player_id text, p_batch text, p_counters jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id text;
  v_row public.player_counters%rowtype;
  v_merged jsonb;
  v_games bigint;
  r record;
begin
  if p_player_id is null or p_player_id !~ '^[A-Za-z0-9_-]{22}$' then
    raise exception 'bad player id';
  end if;
  if p_batch is null or p_batch !~ '^[A-Za-z0-9_-]{22}$' then
    raise exception 'bad batch';
  end if;
  if p_counters is null or jsonb_typeof(p_counters) <> 'object' then
    raise exception 'bad counters';
  end if;
  if (select count(*) from jsonb_object_keys(p_counters)) not between 1 and 40 then
    raise exception 'bad counters: keys';
  end if;
  for r in select e.key, e.value from jsonb_each(p_counters) e loop
    if r.key !~ '^[a-z][A-Za-z0-9]{0,23}$' or jsonb_typeof(r.value) <> 'number' or (r.value #>> '{}') !~ '^[0-9]{1,7}$' then
      raise exception 'bad counters: %', r.key;
    end if;
    if (r.value #>> '{}')::bigint > 1000000 then
      raise exception 'bad counters: %', r.key;
    end if;
  end loop;
  -- Server-only counters (add_server_counter) never come from a client.
  if p_counters ? 'dethroned' then
    raise exception 'bad counters: dethroned';
  end if;
  v_games := coalesce((p_counters->>'games')::bigint, 0);
  if coalesce((p_counters->>'maxLevel')::bigint, 0) > 7
     or coalesce((p_counters->>'sumScore')::bigint, 0) > v_games * 1000
     or coalesce((p_counters->>'sumLevel')::bigint, 0) > v_games * 7
     or coalesce((p_counters->>'wins')::bigint, 0) > v_games then
    raise exception 'bad counters: totals';
  end if;

  v_id := public.resolve_player(p_player_id);
  perform public.touch_player(v_id);
  perform pg_advisory_xact_lock(hashtext('counters:' || v_id));
  select * into v_row from public.player_counters where player_id = v_id;
  if found and (v_row.last_batch = p_batch or p_batch = any(v_row.recent_batches)) then
    return v_row.counters;
  end if;
  if found and v_row.updated_at > now() - interval '5 seconds' then
    raise exception 'rate limited';
  end if;
  v_merged := public.merge_counters(coalesce(v_row.counters, '{}'::jsonb), p_counters);
  if (select count(*) from jsonb_object_keys(v_merged)) > 60 then
    raise exception 'bad counters: too many keys';
  end if;
  insert into public.player_counters (player_id, counters, last_batch, updated_at, recent_batches)
  values (v_id, v_merged, p_batch, now(), array[p_batch])
  on conflict (player_id) do update
    set counters = excluded.counters, last_batch = excluded.last_batch, updated_at = excluded.updated_at,
        recent_batches = (array[excluded.last_batch] || public.player_counters.recent_batches)[1:64];
  return v_merged;
end;
$$;

-- A player's tags (v0.16.0), in display order: 'dev' (🔧 set by the owner),
-- 'og' (🎖️ first seen before 1 Dec 2026: the game's first month), 'new' (🆕
-- first seen by a write function in the last 7 days; the backfill never is).
-- Internal: player_stats and board_tags return them.
create or replace function public.player_tags(v_id text)
returns text[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select array_remove(array[
      case when m.dev then 'dev' end,
      case when m.joined_at < timestamptz '2026-12-01 00:00:00+00' then 'og' end,
      case when m.exact and m.joined_at > now() - interval '7 days' then 'new' end], null)
    from public.player_meta m where m.player_id = v_id), '{}'::text[]);
$$;
revoke execute on function public.player_tags(text) from public, anon, authenticated;

-- The tags of the names a board shows (at most 100), each looked up as the boards
-- name players (player_by_name): [{ name, tags }]. No ids leave the server.
create or replace function public.board_tags(p_names text[])
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object('name', x.n, 'tags',
           to_jsonb(case when public.player_hidden(x.pid) then '{}'::text[] else public.player_tags(x.pid) end))), '[]'::jsonb)
  from (select d.n, public.player_by_name(d.n) as pid
        from (select distinct n from unnest((coalesce(p_names, '{}'::text[]))[1:100]) n where public.name_ok(n)) d) x;
$$;

-- Maintenance only (no role may call it): mark the player a board shows under
-- p_name as a game dev (🔧), or not. Returns 1, or 0 when nobody has that name.
--   select public.admin_set_dev('somebody', true);
create or replace function public.admin_set_dev(p_name text, p_on boolean)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id text;
begin
  v_id := public.player_by_name(p_name);
  if v_id is null then
    return 0;
  end if;
  insert into public.player_meta (player_id, joined_at, exact, dev) values (v_id, now(), false, coalesce(p_on, false))
  on conflict (player_id) do update set dev = coalesce(p_on, false);
  return 1;
end;
$$;
revoke execute on function public.admin_set_dev(text, boolean) from public, anon, authenticated;

-- Maintenance only (no role may call these; plan 30). admin_flag_player hides the player a board shows
-- under p_name: their rows stay, every board and every lookup by name leaves them out for everyone
-- else, and their own device sees what it saw before. p_note is the owner's own (200 characters at
-- most). A merge keeps the player hidden. admin_unflag_player shows them again. Each returns 1, or 0
-- when nobody has that name (unflag: or the player is not hidden). admin_flagged lists who is hidden.
--   select public.admin_flag_player('somebody', 'a note');
--   select public.admin_unflag_player('somebody');
--   select * from public.admin_flagged();
create or replace function public.admin_flag_player(p_name text, p_note text default null)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id text;
begin
  v_id := public.player_by_name(p_name);
  if v_id is null then
    return 0;
  end if;
  insert into public.player_meta (player_id, joined_at, exact, hidden_at, hidden_note) values (v_id, now(), false, now(), left(p_note, 200))
  on conflict (player_id) do update
    set hidden_at = coalesce(public.player_meta.hidden_at, now()),
        hidden_note = coalesce(left(p_note, 200), public.player_meta.hidden_note);
  update public.scores set hidden = true where player_id = v_id;
  return 1;
end;
$$;
revoke execute on function public.admin_flag_player(text, text) from public, anon, authenticated;

create or replace function public.admin_unflag_player(p_name text)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id text;
  v_rows int;
begin
  v_id := public.player_by_name(p_name);
  if v_id is null then
    return 0;
  end if;
  update public.player_meta set hidden_at = null, hidden_note = null where player_id = v_id and hidden_at is not null;
  get diagnostics v_rows = row_count;
  update public.scores set hidden = false where player_id = v_id;
  return v_rows;
end;
$$;
revoke execute on function public.admin_unflag_player(text) from public, anon, authenticated;

create or replace function public.admin_flagged()
returns table (name text, hidden_at timestamptz, note text)
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
           (select s.name from public.scores s where s.player_id = m.player_id order by s.updated_at desc limit 1),
           (select t.name from public.tournament_stats t where t.player_id = m.player_id),
           (select d.name from public.daily_scores d where d.player_id = m.player_id order by d.submitted_at desc limit 1),
           (select x.name from public.trial_scores x where x.player_id = m.player_id order by x.updated_at desc limit 1),
           (select e.name from public.education_public e where e.player_id = m.player_id)),
         m.hidden_at, m.hidden_note
  from public.player_meta m
  where m.hidden_at is not null
  order by m.hidden_at;
$$;
revoke execute on function public.admin_flagged() from public, anon, authenticated;

-- The 📚 education board (plan 21, Stage 3b). Sharing is the player's own choice, made in the
-- game's Education data panel, for adults only.
--
-- education_lock (internal, plan 25): take this player's 📚 lock and return the id it holds. The
-- caller resolved the id before the lock; a fold that held it meanwhile (fold_player takes both
-- players' 📚 locks) may have made that id an alias, so the id is resolved again under the lock
-- and the kept player's lock taken too, until they agree.
create or replace function public.education_lock(p_id text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id text := p_id;
  v_now text;
begin
  loop
    perform pg_advisory_xact_lock(hashtext('education:' || v_id));
    v_now := public.resolve_player(v_id);
    exit when v_now = v_id;
    v_id := v_now;
  end loop;
  return v_id;
end;
$$;
revoke execute on function public.education_lock(text) from public, anon, authenticated;

-- education_paced (internal, plan 25): a share or rename on the 📚 board, at most one per 5 s per
-- player ('too soon'; the game reads it as offline and tries again later). Called under the
-- player's 📚 lock. Stop sharing is never paced.
create or replace function public.education_paced(v_id text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.touch_player(v_id);
  if exists (select 1 from public.player_meta where player_id = v_id and edu_named_at > now() - interval '5 seconds') then
    raise exception 'too soon';
  end if;
  update public.player_meta set edu_named_at = now() where player_id = v_id;
end;
$$;
revoke execute on function public.education_paced(text) from public, anon, authenticated;
--
-- share_education: put this player on the board under p_name, or rename a player already on it
-- (the game calls it again after a rename; nothing else about the row changes). p_adult must be
-- true: the game's "I am 18 or older" box. While the board is closed (education_settings) only
-- a 🔧 dev may share: 'closed'. The name follows the score board's claim rule ('name taken'): a
-- player who only plays education has no score-board row, so the name travels with the share.
-- Returns the row's shared_at, which names this round of sharing. Errors raise.
-- Sharing is by invitation (plan 28, 2.4): a 🔧 dev, a player the server knows as invited
-- (player_meta.edu_invited), a pilot participant or a player already on the board shares as before;
-- anyone else brings p_invite, the code whose SHA-256 is education_settings.invite_hash (the pilot's),
-- which marks them invited (as every share the server takes does). 'needs invite' otherwise (also while
-- no code is set). An old client's
-- 3-argument call reaches this one through p_invite's default.
drop function if exists public.share_education(text, text, boolean);
create or replace function public.share_education(p_player_id text, p_name text, p_adult boolean, p_invite text default null)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id text;
  v_key text;
  v_at timestamptz;
  v_hash text;
begin
  if p_player_id is null or p_player_id !~ '^[A-Za-z0-9_-]{22}$' then
    raise exception 'bad player id';
  end if;
  if not public.name_ok(p_name) then
    raise exception 'bad name';
  end if;
  if p_adult is not true then
    raise exception 'not adult';
  end if;
  v_id := public.resolve_player(p_player_id);
  if not (select es.board_open from public.education_settings es)
     and not coalesce((select m.dev from public.player_meta m where m.player_id = v_id), false) then
    raise exception 'closed';
  end if;
  if not (coalesce((select m.dev or m.edu_invited from public.player_meta m where m.player_id = v_id), false)
          or exists (select 1 from public.research_participants r where r.player_id = v_id)
          or exists (select 1 from public.education_public e where e.player_id = v_id)) then
    select es.invite_hash into v_hash from public.education_settings es;
    if v_hash is null or p_invite is null or length(p_invite) > 200
       or encode(sha256(convert_to(p_invite, 'UTF8')), 'hex') <> v_hash then
      raise exception 'needs invite';
    end if;
  end if;
  v_key := public.name_key(p_name);
  perform pg_advisory_xact_lock(hashtext(v_key));
  if public.name_blocked(v_key, v_id) then
    raise exception 'name taken';
  end if;
  -- A name a 🌞 or 🏅 player shows under (player_by_name) is theirs on the 📚 board too, unless
  -- this player holds it on the score board (plan 24, AUD-022).
  if coalesce(public.player_by_name(p_name) <> v_id, false)
     and not exists (select 1 from public.scores s where s.player_id = v_id and public.name_key(s.name) = v_key) then
    raise exception 'name taken';
  end if;
  perform public.touch_player(v_id);
  v_id := public.education_lock(v_id);
  perform public.education_paced(v_id);
  update public.player_meta set edu_invited = true where player_id = v_id; -- any share the server takes: invited from now on
  insert into public.education_public (player_id, name) values (v_id, p_name)
  on conflict (player_id) do update set name = excluded.name
  returning shared_at into v_at;
  return v_at;
end;
$$;

-- submit_education_grades: add one batch of this device's graded education runs to a sharing
-- player's row. p_runs graded runs (0–50) whose grades add up to p_grade_sum (hundredths of a
-- percent: at most p_runs × 10000), and p_badges = { edu_id: 'YYYY-MM-DD' } (a badge keeps its
-- earlier day; a day after tomorrow or before 2000 is stored as today). p_shared_at is the round
-- the device believes it is in. Answers
--   { status: 'ok', shared_at, runs, grade_sum }   added (or p_batch, the receipt, was already in:
--                                                  a resend changes nothing)
--   { status: 'restart', shared_at }               the row is another round's: nothing changed; the
--                                                  device takes this shared_at and sends its whole
--                                                  record again, from zero
-- and raises 'not shared' for a player with no row (the device then turns sharing off), 'rate
-- limited' (one batch per player per 5 s: the device keeps it and retries), or 'bad ...' (the
-- device drops the batch). A batch with no runs and no badges is a probe: it gets 'restart' or the
-- totals and changes nothing, so a device with nothing new still learns of a new round (plan 24).
create or replace function public.submit_education_grades(p_player_id text, p_batch text, p_shared_at timestamptz, p_runs int, p_grade_sum bigint, p_badges jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id text;
  v_row public.education_public%rowtype;
  v_badges jsonb;
  v_in jsonb := '{}'::jsonb;
  v_today text := to_char((now() at time zone 'utc')::date, 'YYYY-MM-DD');
  r record;
begin
  if p_player_id is null or p_player_id !~ '^[A-Za-z0-9_-]{22}$' then
    raise exception 'bad player id';
  end if;
  if p_batch is null or p_batch !~ '^[A-Za-z0-9_-]{22}$' then
    raise exception 'bad batch';
  end if;
  if p_runs is null or p_runs < 0 or p_runs > 50 then
    raise exception 'bad runs';
  end if;
  if p_grade_sum is null or p_grade_sum < 0 or p_grade_sum > p_runs::bigint * 10000 then
    raise exception 'bad grade sum';
  end if;
  if p_badges is null or jsonb_typeof(p_badges) <> 'object' or (select count(*) from jsonb_object_keys(p_badges)) > 20 then
    raise exception 'bad badges';
  end if;
  -- A badge's day is the device's clock: one after tomorrow or before 2000 (a clock set wrong) is
  -- stored as today, so the batch's runs still reach the board (plan 24, AUD-010).
  for r in select e.key, e.value from jsonb_each(p_badges) e loop
    if r.key !~ '^edu_[a-z0-9_]{1,36}$' or jsonb_typeof(r.value) <> 'string' or (r.value #>> '{}') !~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$' then
      raise exception 'bad badges: %', r.key;
    end if;
    v_in := v_in || jsonb_build_object(r.key, case
      when (r.value #>> '{}') < '2000-01-01' or (r.value #>> '{}') > to_char((now() at time zone 'utc')::date + 1, 'YYYY-MM-DD') then v_today
      else r.value #>> '{}' end);
  end loop;
  v_id := public.resolve_player(p_player_id);
  v_id := public.education_lock(v_id);
  select * into v_row from public.education_public where player_id = v_id;
  if not found then
    raise exception 'not shared';
  end if;
  if p_shared_at is distinct from v_row.shared_at then
    return jsonb_build_object('status', 'restart', 'shared_at', v_row.shared_at);
  end if;
  -- An empty batch is a probe (plan 24, AUD-009): a device with nothing new asks whether its round
  -- is still the row's. It writes nothing and takes no receipt and no rate-limit slot.
  if p_runs = 0 and p_badges = '{}'::jsonb then
    return jsonb_build_object('status', 'ok', 'shared_at', v_row.shared_at, 'runs', v_row.runs, 'grade_sum', v_row.grade_sum);
  end if;
  if v_row.last_batch = p_batch or p_batch = any(v_row.recent_batches) then
    return jsonb_build_object('status', 'ok', 'shared_at', v_row.shared_at, 'runs', v_row.runs, 'grade_sum', v_row.grade_sum);
  end if;
  if v_row.updated_at > now() - interval '5 seconds' then
    raise exception 'rate limited';
  end if;
  if v_row.runs + p_runs > 1000000 then
    raise exception 'bad runs: too many';
  end if;
  -- Badges join; one held already keeps the earlier of its two days (ISO days compare as text).
  select coalesce(jsonb_object_agg(k, least(v_row.badges ->> k, v_in ->> k)), '{}'::jsonb)
  into v_badges
  from (select jsonb_object_keys(v_row.badges) as k union select jsonb_object_keys(v_in)) keys;
  if (select count(*) from jsonb_object_keys(v_badges)) > 40 then
    raise exception 'bad badges: too many';
  end if;
  update public.education_public
    set runs = runs + p_runs, grade_sum = grade_sum + p_grade_sum, badges = v_badges, last_batch = p_batch, updated_at = now(),
        recent_batches = (array[p_batch] || recent_batches)[1:64]
  where player_id = v_id;
  return jsonb_build_object('status', 'ok', 'shared_at', v_row.shared_at, 'runs', v_row.runs + p_runs, 'grade_sum', v_row.grade_sum + p_grade_sum);
end;
$$;

-- rename_education: a sharing player's name on the 📚 board follows a rename made on their
-- device. It changes the name of an existing row and nothing else, and never puts a player on
-- the board (a device that has not heard the player stopped sharing must not share for them
-- again): true when renamed, false when the player does not share. The name follows the score
-- board's claim rule ('name taken'). Errors raise.
create or replace function public.rename_education(p_player_id text, p_name text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id text;
  v_key text;
  v_rows int;
begin
  if p_player_id is null or p_player_id !~ '^[A-Za-z0-9_-]{22}$' then
    raise exception 'bad player id';
  end if;
  if not public.name_ok(p_name) then
    raise exception 'bad name';
  end if;
  v_id := public.resolve_player(p_player_id);
  v_key := public.name_key(p_name);
  perform pg_advisory_xact_lock(hashtext(v_key));
  if public.name_blocked(v_key, v_id) then
    raise exception 'name taken';
  end if;
  -- A name a 🌞 or 🏅 player shows under (player_by_name) is theirs on the 📚 board too, unless
  -- this player holds it on the score board (plan 24, AUD-022).
  if coalesce(public.player_by_name(p_name) <> v_id, false)
     and not exists (select 1 from public.scores s where s.player_id = v_id and public.name_key(s.name) = v_key) then
    raise exception 'name taken';
  end if;
  v_id := public.education_lock(v_id);
  if not exists (select 1 from public.education_public where player_id = v_id) then
    return false; -- not sharing: nothing to rename, and no pace taken
  end if;
  perform public.education_paced(v_id);
  update public.education_public set name = p_name where player_id = v_id;
  get diagnostics v_rows = row_count;
  return v_rows > 0;
end;
$$;

-- unshare_education: take this player off the 📚 board. The row is deleted at once; true when
-- there was one. Their other devices are told 'not shared' when they next send a batch.
create or replace function public.unshare_education(p_player_id text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id text;
  v_rows int;
begin
  if p_player_id is null or p_player_id !~ '^[A-Za-z0-9_-]{22}$' then
    raise exception 'bad player id';
  end if;
  v_id := public.resolve_player(p_player_id);
  v_id := public.education_lock(v_id);
  delete from public.education_public where player_id = v_id;
  get diagnostics v_rows = row_count;
  return v_rows > 0;
end;
$$;

-- The 📚 board: sharing players with at least 3 graded runs (TUNING.education.boardMinRuns in
-- src/config.js), the top p_limit (1–100) by average grade, then more runs, then who shared
-- first. grade is the average in percent to one decimal. Each row carries the name on the score
-- board when the player has one, else the name they shared under. With p_player_id, that
-- player's row is flagged `me` and appended with its true rank when it is not on the page (a
-- caller with fewer than 3 runs is not on the board). `total` is how many are on it. No ids
-- leave the server. p_offset (plan 28, 5.2; default 0, so page 1's call is unchanged): the page
-- of places p_offset + 1 to p_offset + p_limit. The old two-argument signature is dropped first.
drop function if exists public.education_board(text, int);
create or replace function public.education_board(p_player_id text default null, p_limit int default 25, p_offset int default 0)
returns table (rank int, name text, grade numeric, runs int, me boolean, total int)
language sql
stable
security definer
set search_path = public
as $$
  with caller as (
    select public.resolve_player(p_player_id) as cid where p_player_id ~ '^[A-Za-z0-9_-]{22}$'
  ), page as ( -- places lo + 1 to hi (plan 28, 5.2)
    select least(greatest(coalesce(p_offset, 0), 0), 1000000) as lo, least(greatest(coalesce(p_offset, 0), 0), 1000000) + least(greatest(coalesce(p_limit, 25), 1), 100) as hi
  ), ranked as (
    select e.player_id as pid,
           coalesce((select s.name from public.scores s where s.player_id = e.player_id order by s.updated_at desc limit 1), e.name) as pname,
           round(e.grade_sum::numeric / e.runs / 100, 1) as pgrade,
           e.runs as pruns,
           row_number() over (order by e.grade_sum::numeric / e.runs desc, e.runs desc, e.shared_at asc)::int as prank,
           (count(*) over ())::int as ptotal
    from public.education_public e
    where e.runs >= 3
      and (not public.player_hidden(e.player_id) or e.player_id = (select cid from caller)) -- plan 30
  )
  select r.prank, r.pname, r.pgrade, r.pruns,
         coalesce(r.pid = (select cid from caller), false), r.ptotal
  from ranked r
  where (r.prank > (select lo from page) and r.prank <= (select hi from page)) or r.pid = (select cid from caller)
  order by r.prank;
$$;

-- Maintenance only (no role may call it): open the 📚 board to every adult who chooses to share
-- (true), or close it again so only 🔧 devs can (false). Returns the new setting. Rows already on
-- the board stay either way.
--   select public.admin_set_education_open(true);
create or replace function public.admin_set_education_open(p_on boolean)
returns boolean
language sql
security definer
set search_path = public
as $$
  update public.education_settings set board_open = coalesce(p_on, false) returning board_open;
$$;
revoke execute on function public.admin_set_education_open(boolean) from public, anon, authenticated;

-- The education tester pilot (plan 21, Stage 3b). Joining is the tester's own choice, made in the
-- game's Education data panel, for adults only, with the invite code the owner gave them.
--
-- enrol_research: join. p_invite must hash to education_settings.invite_hash ('bad invite' for a
-- wrong or missing code; 'closed' while no code is set), unless the player is invited (a share
-- marked them: player_meta.edu_invited). It writes only to the pilot's tables (AUD-040). The code's length is the protection:
-- player ids are free to make, so a limit on guesses per player would stop nobody, and
-- admin_set_invite refuses a short code. p_adult must be true. p_consent_version names the
-- notice the tester agreed to (RESEARCH.md's version, from the game). Joining again keeps the
-- research id, the phase they joined in (so admin_purge_phase removes everyone who joined in it)
-- and the participation's token, and records the newer consent. Returns { status: 'ok', phase,
-- since }: since is joined_at, the token the device sends with its answers. Errors raise.
create or replace function public.enrol_research(p_player_id text, p_invite text, p_adult boolean, p_consent_version text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id text;
  v_set public.education_settings%rowtype;
  v_phase text;
  v_since timestamptz;
begin
  if p_player_id is null or p_player_id !~ '^[A-Za-z0-9_-]{22}$' then
    raise exception 'bad player id';
  end if;
  if p_adult is not true then
    raise exception 'not adult';
  end if;
  if p_consent_version is null or p_consent_version !~ '^[a-z0-9._-]{1,24}$' then
    raise exception 'bad consent';
  end if;
  select * into v_set from public.education_settings;
  if v_set.invite_hash is null then
    raise exception 'closed';
  end if;
  v_id := public.resolve_player(p_player_id);
  -- An invited player (plan 28, 2.4: the 📚 board's invitation, marked by a share) joins without the code.
  if not coalesce((select m.edu_invited from public.player_meta m where m.player_id = v_id), false)
     and (p_invite is null or length(p_invite) > 200
          or encode(sha256(convert_to(p_invite, 'UTF8')), 'hex') <> v_set.invite_hash) then
    raise exception 'bad invite';
  end if;
  perform pg_advisory_xact_lock(hashtext('research:' || v_id));
  -- Nothing outside the pilot's own tables (AUD-040): no player_meta row, no invitation mark, so
  -- Withdraw and the purge leave nothing behind that RESEARCH.md does not name. While taking part,
  -- share_education lets the participant in without the code.
  insert into public.research_participants (player_id, phase, adult, consent_version)
  values (v_id, v_set.phase, true, p_consent_version)
  on conflict (player_id) do update
    set consent_version = excluded.consent_version, consented_at = now()
  returning phase, joined_at into v_phase, v_since;
  return jsonb_build_object('status', 'ok', 'phase', v_phase, 'since', v_since);
end;
$$;

-- submit_research_events: a participant's answer events, 1–200 a batch, stored under their
-- research id and the phase they joined in. Only a player who joined may send, from this
-- participation: p_since must be the token enrol_research gave (joined_at), so a device that joined
-- before a withdrawal and a new join cannot send its older answers under the new research id
-- (plan 24, AUD-002). 'not enrolled' otherwise (the device then stops recording). p_batch is the receipt: the same batch again
-- changes nothing; one batch per participant per 5 s ('rate limited': the device keeps it). An
-- event already stored (its event_id) is skipped, so a resend never doubles an answer. Each
-- event is checked: its ids, the card id, the context, a boolean `correct`, a device time no
-- more than 90 days old or a day ahead; only the fields the game is known to record are kept
-- (src/research.js answerEvent; since 2026-11-14 the schedule's FSRS stability, difficulty and
-- retrievability in place of SM-2's ease and interval_ms), and an event may not exceed 2000 characters. Returns
-- { status: 'ok', stored } (how many were new). Errors raise ('bad ...': the device drops the batch).
drop function if exists public.submit_research_events(text, text, jsonb);
create or replace function public.submit_research_events(p_player_id text, p_batch text, p_events jsonb, p_since timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id text;
  v_part public.research_participants%rowtype;
  v_keys text[] := array['event_id', 'session_id', 'run_id', 'card_id', 'card_hash', 'audited', 'deck', 'context', 'seq', 'step', 'level',
                         'order', 'chosen', 'correct', 'rt_ms', 'interrupted', 'grade', 'reason',
                         'stability', 'difficulty', 'retrievability', 'reps', 'lapses', 'seen', 'since_ms',
                         'client_at', 'app', 'tuning', 'locale', 'field', 'input', 'consent', 'phase'];
  e jsonb;
  v_at timestamptz;
  v_rows int;
  v_stored int := 0;
begin
  if p_player_id is null or p_player_id !~ '^[A-Za-z0-9_-]{22}$' then
    raise exception 'bad player id';
  end if;
  if p_batch is null or p_batch !~ '^[A-Za-z0-9_-]{22}$' then
    raise exception 'bad batch';
  end if;
  if p_events is null or jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) not between 1 and 200 then
    raise exception 'bad events';
  end if;
  for e in select value from jsonb_array_elements(p_events) loop
    if jsonb_typeof(e) <> 'object' or length(e::text) > 2000 then
      raise exception 'bad events: shape';
    end if;
    if coalesce(e ->> 'event_id', '') !~ '^[A-Za-z0-9_-]{22}$' then
      raise exception 'bad events: event id';
    end if;
    if coalesce(e ->> 'card_id', '') !~ '^[A-Z]{2}-[0-9]{2}$' then
      raise exception 'bad events: card';
    end if;
    if coalesce(e ->> 'context', '') not in ('break', 'revive', 'bonus') or jsonb_typeof(e -> 'correct') is distinct from 'boolean' then
      raise exception 'bad events: answer';
    end if;
    if jsonb_typeof(e -> 'client_at') is distinct from 'number' or (e ->> 'client_at') !~ '^[0-9]{12,14}$' then
      raise exception 'bad events: time';
    end if;
    v_at := to_timestamp((e ->> 'client_at')::bigint / 1000.0);
    if v_at < now() - interval '90 days' or v_at > now() + interval '1 day' then
      raise exception 'bad events: time';
    end if;
    if (e ? 'rt_ms' and jsonb_typeof(e -> 'rt_ms') not in ('number', 'null'))
       or (e ? 'seen' and jsonb_typeof(e -> 'seen') <> 'number')
       or (e ? 'since_ms' and jsonb_typeof(e -> 'since_ms') not in ('number', 'null')) then
      raise exception 'bad events: numbers';
    end if;
  end loop;

  v_id := public.resolve_player(p_player_id);
  perform pg_advisory_xact_lock(hashtext('research:' || v_id));
  select * into v_part from public.research_participants where player_id = v_id;
  if not found or p_since is distinct from v_part.joined_at then
    raise exception 'not enrolled';
  end if;
  if v_part.last_batch = p_batch then
    return jsonb_build_object('status', 'ok', 'stored', 0);
  end if;
  if v_part.updated_at > now() - interval '5 seconds' then
    raise exception 'rate limited';
  end if;
  for e in select value from jsonb_array_elements(p_events) loop
    insert into public.research_responses (event_id, research_id, phase, card_id, context, correct, rt_ms, seen, since_ms, client_at, data)
    values (
      e ->> 'event_id', v_part.research_id, v_part.phase, e ->> 'card_id', e ->> 'context', (e ->> 'correct')::boolean,
      case when jsonb_typeof(e -> 'rt_ms') = 'number' then least(greatest(round((e ->> 'rt_ms')::numeric), 0), 3600000)::int end,
      case when jsonb_typeof(e -> 'seen') = 'number' then least(greatest(round((e ->> 'seen')::numeric), 0), 1000000)::int else 0 end,
      case when jsonb_typeof(e -> 'since_ms') = 'number' then least(greatest(round((e ->> 'since_ms')::numeric), 0), 9007199254740991)::bigint end,
      to_timestamp((e ->> 'client_at')::bigint / 1000.0),
      (select coalesce(jsonb_object_agg(f.key, f.value), '{}'::jsonb) from jsonb_each(e) f where f.key = any(v_keys)))
    on conflict (event_id) do nothing;
    get diagnostics v_rows = row_count;
    v_stored := v_stored + v_rows;
  end loop;
  update public.research_participants set last_batch = p_batch, updated_at = now() where player_id = v_id;
  return jsonb_build_object('status', 'ok', 'stored', v_stored);
end;
$$;

-- delete_research: withdraw. The participant and every answer under their research id are
-- deleted at once; true when there was a participant. (Backups keep them until they roll off.)
create or replace function public.delete_research(p_player_id text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id text;
  v_rid text;
begin
  if p_player_id is null or p_player_id !~ '^[A-Za-z0-9_-]{22}$' then
    raise exception 'bad player id';
  end if;
  v_id := public.resolve_player(p_player_id);
  perform pg_advisory_xact_lock(hashtext('research:' || v_id));
  select research_id into v_rid from public.research_participants where player_id = v_id;
  if v_rid is null then
    return false;
  end if;
  delete from public.research_responses where research_id = v_rid;
  delete from public.research_participants where player_id = v_id;
  return true;
end;
$$;

-- Maintenance only (no role may call these). admin_set_invite: set the pilot's invite code
-- (only its SHA-256 is stored), which stops the old one; null closes enrolment. The code is 16 to
-- 200 of A-Z a-z 0-9 - . _ ~ +, so it works typed and in an invite link (AUD-041); its length is what
-- keeps guessers out. Returns 'set' or 'closed'.
--   select public.admin_set_invite('a-long-code-you-made-up');
create or replace function public.admin_set_invite(p_code text)
returns text
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_code is null then
    update public.education_settings set invite_hash = null;
    return 'closed';
  end if;
  -- Only a code the game can send, typed or in an invite link (AUD-041): no space at an end (the game
  -- trims), nothing a link cannot carry raw (& # % or a space), ASCII only (the game counts UTF-16 units).
  if p_code !~ '^[A-Za-z0-9._~+-]{16,200}$' then
    raise exception 'bad code: 16 to 200 of A-Z a-z 0-9 - . _ ~ +';
  end if;
  update public.education_settings set invite_hash = encode(sha256(convert_to(p_code, 'UTF8')), 'hex');
  return 'set';
end;
$$;
revoke execute on function public.admin_set_invite(text) from public, anon, authenticated;

-- admin_purge_phase: delete every participant and answer of a phase (the pilot's before the
-- beta, the beta's before the study). Returns how many answers went.
--   select public.admin_purge_phase('pilot');
create or replace function public.admin_purge_phase(p_phase text)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rows int;
begin
  delete from public.research_responses where phase = p_phase;
  get diagnostics v_rows = row_count;
  delete from public.research_participants where phase = p_phase;
  return v_rows;
end;
$$;
revoke execute on function public.admin_purge_phase(text) from public, anon, authenticated;

-- The owner's views of the answers (readable by no other role; security_invoker, so even a
-- stray grant would not open the tables behind them). A first sight is an answer to a card the
-- device had never shown before (seen = 0): it measures what the player already knew.
--   research_summary         per phase: participants, answers, the first and last received
--   research_by_card         per phase and card: answers and right ones, at first sight and later
--   research_by_participant  per research id: answers, right ones, cards, the first and last answer
--   research_retention       per phase and time since the card was last seen: answers and right ones
create or replace view public.research_summary with (security_invoker = true) as
  select p.phase,
         count(distinct p.research_id)::int as participants,
         count(r.event_id)::int as answers,
         min(r.received_at) as first_received,
         max(r.received_at) as last_received
  from public.research_participants p
  left join public.research_responses r on r.research_id = p.research_id
  group by p.phase;

create or replace view public.research_by_card with (security_invoker = true) as
  select phase, card_id,
         count(*)::int as answers,
         count(*) filter (where correct)::int as correct,
         count(*) filter (where seen = 0)::int as first_answers,
         count(*) filter (where seen = 0 and correct)::int as first_correct,
         count(*) filter (where seen > 0)::int as later_answers,
         count(*) filter (where seen > 0 and correct)::int as later_correct
  from public.research_responses
  group by phase, card_id;

create or replace view public.research_by_participant with (security_invoker = true) as
  select research_id, phase,
         count(*)::int as answers,
         count(*) filter (where correct)::int as correct,
         count(distinct card_id)::int as cards,
         min(client_at) as first_answer,
         max(client_at) as last_answer
  from public.research_responses
  group by research_id, phase;

create or replace view public.research_retention with (security_invoker = true) as
  select phase,
         case when since_ms is null then '0 first sight'
              when since_ms < 600000 then '1 under 10 min'
              when since_ms < 86400000 then '2 under 1 day'
              when since_ms < 604800000 then '3 under 1 week'
              else '4 1 week or more' end as since_last_seen,
         count(*)::int as answers,
         count(*) filter (where correct)::int as correct
  from public.research_responses
  group by 1, 2;

revoke all on public.research_summary, public.research_by_card, public.research_by_participant, public.research_retention from public, anon, authenticated;

-- A player's profile (plan 08), for anyone: by id (the player's own, resolved)
-- or by a name as a board shows it (player_by_name); a valid id wins. Never an id
-- in the answer. {found: false} for a name nobody shows under; otherwise
--   name         the board's name for them (null with no rows anywhere)
--   single       games, bestScore (their best score-board row, either kind),
--                wins, maxLevel (the counter or their best board row's
--                level, whichever is higher), avgLevel, avgScore (null at 0 games)
--   daily        dumps played; gold / silver / bronze = days they ranked 1st / 2nd
--                / 3rd, ranked as daily_board ranks (score, then earlier post)
--   tournament   events and medals (tournament_stats), and rival: the opponent
--                they lost to most (then met most, then by name) in
--                tournament_matchups, self-races left by merges ignored; or null
--   counters     their lifetime counters as stored
--   achievements [{ id, at: 'YYYY-MM-DD' (UTC) }], oldest first
--   tags         player_tags: 'dev' / 'og' / 'new'
--   education    null unless the player shares it (education_public): { grade (their average
--                in percent to one decimal; null before a graded run), runs, badges
--                { id: 'YYYY-MM-DD' } }
--   streaks      plan 34, 34.14 (Michael: "Users should be able to see everyone's streaks"):
--                { single, daily }, each { now, best } in days (day_streak). Daily: UTC course days.
--                Single: local days in the player's time zone (player_meta.tz, from play_days; UTC
--                before their device has sent one), best never below player_meta.single_best.
--   trial        plan 33: [{ id, best, place, maxPipes }] for each 💪 trial (trial_catalog order) the
--                player has flown on any rev: best and place on its current rev (null before they
--                fly it), ranked as trial_board; maxPipes, their most on any rev (another player's ✓
--                count). By name, as anyone sees the board; by id, as the player does (their held
--                best too, trial_rows).
--   advent       plan 73 (D4, D7): { season, pieces, points, tiers { poor, common, uncommon, rare, epic, legendary } }
--                for the season of utc_today(): the player's 🧩 pieces by advent_tier (an on-day piece with no score
--                counts as Common), points as advent_board ranks them; zeros with none. Tiers only, never a score.
create or replace function public.player_stats(p_player_id text default null, p_name text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_id text;
  v_name text;
  v_c jsonb;
  v_games bigint;
  v_daily jsonb;
  v_tour jsonb;
  v_rival jsonb;
  v_ach jsonb;
  v_tz text;
  v_single jsonb;
  v_streak_daily jsonb;
  v_trial jsonb;
  v_advent jsonb;
  v_own boolean := p_player_id ~ '^[A-Za-z0-9_-]{22}$';
begin
  if p_player_id ~ '^[A-Za-z0-9_-]{22}$' then
    v_id := public.resolve_player(p_player_id);
  elsif public.name_ok(p_name) then
    v_id := public.player_by_name(p_name);
    if public.player_hidden(v_id) then
      v_id := null; -- hidden by the owner (plan 30): their own device asks by id
    end if;
  end if;
  if v_id is null then
    return jsonb_build_object('found', false);
  end if;

  v_name := coalesce(
    (select s.name from public.scores s where s.player_id = v_id order by s.updated_at desc limit 1),
    (select t.name from public.tournament_stats t where t.player_id = v_id),
    (select d.name from public.daily_scores d where d.player_id = v_id order by d.submitted_at desc limit 1),
    (select x.name from public.trial_scores x where x.player_id = v_id order by x.updated_at desc limit 1),
    (select e.name from public.education_public e where e.player_id = v_id));
  v_c := coalesce((select pc.counters from public.player_counters pc where pc.player_id = v_id), '{}'::jsonb);
  v_games := coalesce((v_c->>'games')::bigint, 0);

  select jsonb_build_object(
           'dumps', count(*),
           'gold', count(*) filter (where x.rk = 1),
           'silver', count(*) filter (where x.rk = 2),
           'bronze', count(*) filter (where x.rk = 3))
  into v_daily
  from (
    select 1 + (select count(*) from public.daily_scores o
                where o.day = d.day and (o.score > d.score or (o.score = d.score and o.submitted_at < d.submitted_at))
                  and not public.player_hidden(o.player_id)
                  and public.name_ok(coalesce((select s.name from public.scores s where s.player_id = o.player_id order by s.updated_at desc limit 1), o.name))) as rk -- plan 71: as daily_board
    from public.daily_scores d
    where d.player_id = v_id
  ) x;

  select jsonb_build_object('name', y.oname, 'meetings', y.meetings, 'losses', y.losses)
  into v_rival
  from (
    select coalesce((select s.name from public.scores s where s.player_id = x.opp order by s.updated_at desc limit 1),
                    (select t.name from public.tournament_stats t where t.player_id = x.opp)) as oname,
           x.meetings, x.losses
    from (
      select case when m.player_a = v_id then m.player_b else m.player_a end as opp,
             count(*)::int as meetings,
             count(*) filter (where m.winner_id <> v_id)::int as losses
      from public.tournament_matchups m
      where v_id in (m.player_a, m.player_b) and m.player_a <> m.player_b
      group by 1
    ) x
    where not public.player_hidden(x.opp) -- a hidden player is nobody's rival (plan 30)
  ) y
  order by y.losses desc, y.meetings desc, y.oname asc nulls last
  limit 1;

  select jsonb_build_object('events', t.events, 'gold', t.gold, 'silver', t.silver, 'bronze', t.bronze)
  into v_tour
  from public.tournament_stats t where t.player_id = v_id;

  select coalesce(jsonb_agg(jsonb_build_object('id', a.achievement_id, 'at', to_char(a.earned_at at time zone 'utc', 'YYYY-MM-DD'))
                            order by a.earned_at, a.achievement_id), '[]'::jsonb)
  into v_ach
  from public.player_achievements a where a.player_id = v_id;

  -- Day streaks (plan 34, 34.14).
  v_tz := coalesce(public.known_tz((select m.tz from public.player_meta m where m.player_id = v_id)), 'UTC');
  v_single := public.day_streak(public.streak_days(v_id, 'single', v_tz), (now() at time zone v_tz)::date);
  v_single := jsonb_set(v_single, '{best}', to_jsonb(greatest((v_single ->> 'best')::int,
                coalesce((select m.single_best from public.player_meta m where m.player_id = v_id), 0))));
  v_streak_daily := public.day_streak(public.streak_days(v_id, 'daily', 'UTC'), (now() at time zone 'utc')::date);

  -- 💪 Trials (plan 33).
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'best', b.pipes, 'place', b.place, 'maxPipes', m.most)
                            order by c.ord), '[]'::jsonb)
  into v_trial
  from public.trial_catalog() with ordinality as c(id, rev, ord)
  cross join lateral (
    select max(y.pipes)::int as most
    from (
      select x.pipes from public.trial_scores x where x.player_id = v_id and x.trial = c.id
      union all
      select coalesce(h.pipes, h.score) from public.held_scores h
      where v_own and h.player_id = v_id and h.board = 'trial' and h.trial = c.id and h.released_at is null
    ) y
  ) m
  left join lateral (
    select r.pipes, r.place
    from (
      select t.pid, t.pipes, row_number() over (order by t.pipes desc, t.at asc, t.pid asc)::int as place
      from public.trial_rows(case when v_own then v_id end, c.id, c.rev) t
    ) r
    where r.pid = v_id
  ) b on true
  where m.most is not null;

  -- 🧩 Advent pieces (plan 73, D7): this season's count per tier and the board's points.
  select jsonb_build_object(
           'season', s.y,
           'pieces', count(x.tier),
           'points', coalesce(sum(public.advent_points(x.tier)), 0),
           'tiers', jsonb_build_object(
             'poor', count(*) filter (where x.tier = -1),
             'common', count(*) filter (where x.tier = 0),
             'uncommon', count(*) filter (where x.tier = 1),
             'rare', count(*) filter (where x.tier = 2),
             'epic', count(*) filter (where x.tier = 3),
             'legendary', count(*) filter (where x.tier = 4)))
  into v_advent
  from (select extract(year from public.utc_today())::int as y) s
  left join lateral (
    select public.advent_tier(a.day, a.piece, a.quality) as tier
    from public.advent_pieces a where a.player_id = v_id and a.season = s.y
  ) x on true
  group by s.y;

  return jsonb_build_object(
    'found', true,
    'name', v_name,
    'single', jsonb_build_object(
      'games', v_games,
      'bestScore', coalesce(case when p_player_id ~ '^[A-Za-z0-9_-]{22}$' -- their own device: their own best (plan 30)
                                 then (select max(o.score) from public.own_best(v_id) o)
                                 else (select max(s.score) from public.scores s where s.player_id = v_id) end, 0),
      'wins', coalesce((v_c->>'wins')::bigint, 0),
      'maxLevel', greatest(coalesce((v_c->>'maxLevel')::int, 0),
                           coalesce(case when p_player_id ~ '^[A-Za-z0-9_-]{22}$'
                                         then (select max(o.level) from public.own_best(v_id) o)
                                         else (select max(s.level) from public.scores s where s.player_id = v_id) end, 0)),
      'avgLevel', case when v_games > 0 then round(coalesce((v_c->>'sumLevel')::numeric, 0) / v_games, 1) end,
      'avgScore', case when v_games > 0 then round(coalesce((v_c->>'sumScore')::numeric, 0) / v_games, 1) end),
    'daily', v_daily,
    'tournament', coalesce(v_tour, jsonb_build_object('events', 0, 'gold', 0, 'silver', 0, 'bronze', 0))
                  || jsonb_build_object('rival', v_rival),
    'counters', v_c,
    'achievements', v_ach,
    'tags', to_jsonb(public.player_tags(v_id)),
    'education', (select jsonb_build_object(
                    'grade', case when e.runs > 0 then round(e.grade_sum::numeric / e.runs / 100, 1) end,
                    'runs', e.runs,
                    'badges', e.badges)
                  from public.education_public e where e.player_id = v_id),
    'streaks', jsonb_build_object('single', v_single, 'daily', v_streak_daily),
    'trial', v_trial,
    'advent', v_advent);
end;
$$;

-- The ids of the game's badges: ACHIEVEMENTS in src/achievements.js, in its order
-- (tests/achievements.test.js keeps the two the same; education badges are never claimed).
-- A new badge adds its id here, and this file is applied before the client that awards it
-- is pushed. Internal.
create or replace function public.achievement_catalog()
returns text[]
language sql
immutable
as $$
  select array[
    'score_10', 'score_100', 'score_250', 'score_500', 'score_1000', 'level_2', 'level_3', 'level_4',
    'level_5', 'level_6', 'level_7', 'win_game', 'toilet_win', 'games_1000', 'deaths_1000', 'fart_100',
    'super_fart_25', 'fiber_1000', 'probiotic_1000', 'postbiotic_100', 'bacteria_1000', 'bean_100',
    'mystery_100', 'coin_1000', 'sky_diver', 'close_shave', 'ibs', 'constipated', 'icarus',
    'four_of_a_kind', 'lets_go_gambling', 'advent_tree_2026', 'advent_pine_2026'
  ]::text[];
$$;
revoke execute on function public.achievement_catalog() from public, anon, authenticated;

-- Claim achievements the game says this player earned (plan 08). Returns
-- { stored: [...], closed: [...] }: stored = kept (or already held); closed = a
-- time-boxed quest (achievement_defs) claimed outside its window plus two days'
-- grace, which the game then forgets. Any other id in achievement_catalog() is an
-- always-available badge and is kept. An id that is neither (plan 30) is left out
-- of both lists and changes nothing. 1–50 ids a call, 300 per player. Errors
-- raise ('bad ...': the client drops those claims). The day is utc_today() (plan 17,
-- 2.6b: a test redefines it, since the Advent trees are the first quests).
create or replace function public.claim_achievements(p_player_id text, p_ids text[])
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id text;
  v_today date := public.utc_today();
  v_stored text[] := '{}';
  v_closed text[] := '{}';
  x text;
  d record;
begin
  if p_player_id is null or p_player_id !~ '^[A-Za-z0-9_-]{22}$' then
    raise exception 'bad player id';
  end if;
  if p_ids is null or cardinality(p_ids) not between 1 and 50 then
    raise exception 'bad ids';
  end if;
  if exists (select 1 from unnest(p_ids) u where u is null or u !~ '^[a-z0-9_]{1,40}$') then
    raise exception 'bad ids';
  end if;

  v_id := public.resolve_player(p_player_id);
  perform public.touch_player(v_id);
  perform pg_advisory_xact_lock(hashtext('achievements:' || v_id));
  foreach x in array array(select distinct u from unnest(p_ids) u order by u) loop
    select ad.starts, ad.ends into d from public.achievement_defs ad where ad.id = x;
    if found and (v_today < d.starts or v_today > d.ends + 2) then
      v_closed := v_closed || x;
      continue;
    end if;
    if not found and not (x = any(public.achievement_catalog())) then
      continue; -- not a badge the game has: neither stored nor closed (closed would delete it on the device)
    end if;
    insert into public.player_achievements (player_id, achievement_id) values (v_id, x)
    on conflict (player_id, achievement_id) do nothing;
    v_stored := v_stored || x;
  end loop;
  if (select count(*) from public.player_achievements pa where pa.player_id = v_id) > 300 then
    raise exception 'bad ids: too many achievements';
  end if;
  return jsonb_build_object('stored', to_jsonb(v_stored), 'closed', to_jsonb(v_closed));
end;
$$;


-- The keys a run row's `data` may hold (src/runStats.js RUN_DATA_KEYS, in its order; tests keep the
-- two the same). Each value is a number, a boolean, or a list of at most 16 numbers. Internal.
create or replace function public.run_data_keys()
returns text[]
language sql
immutable
as $$
  select array[
    'frame_ms', 'distance', 'pipes', 'falls', 'close_calls', 'deaths',
    'lv_pipes', 'lv_falls', 'lv_close', 'lv_deaths', 'lv_ms',
    'lip_n', 'lip_mean', 'lip_sd', 'lip_hist', 'gap_n', 'gap_med', 'gap_sd', 'gap_min', 'gap_hist',
    'fart_pipes', 'skip_pipes',
    'press_touch', 'press_mouse', 'press_key', 'press_pad', 'downs', 'ups', 'hold_mean', 'hold_sd', 'hold_min', 'taps',
    'webdriver', 'touch',
    'flaps', 'flaps_physics', 'flaps_internal', 'flaps_pressed', 'flaps_trusted', 'flaps_fresh',
    'break_ms', 'shop_opens', 'shop_buys', 'fps_mean', 'fps_sd', 'long_frames', 'field_w', 'pauses', 'hidden_ms'
  ]::text[];
$$;
revoke execute on function public.run_data_keys() from public, anon, authenticated;

-- A single, race or trial run row's hard limits, the game's own numbers (tests/runLimits.test.js computes each
-- from TUNING). single_ends / race_ends: the pairs passed by the end of each level (levels.pipes;
-- tournament.levelPipes for a race). per_pair: a pair and the fiber after it, both at the postbiotic
-- multiplier; per_buy: a fiber from the shop or a box at the multiplier (and one more found); level_bonus:
-- a race's points for the first over a line; pair_ms: half the fastest a pair can pass (a super fart).
-- 💪 Trials (plan 33): trial_level, the level a trial run sits on for good (TUNING.trials.level);
-- trial_pair_ms, per trial, about 40% of its fastest pair (spacing over speed, no farts in a trial) at the
-- numbers of 1 Dec 2026, so a tuning retune up to a quarter faster keeps twice the floor under its pace;
-- a retune past that turns tests/runLimits.test.js red: a schema step, never a tuning edit. Internal.
create or replace function public.run_limits()
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object(
    'single_ends', jsonb_build_array(10, 35, 85, 135, 185, 235, 285),
    'race_ends', jsonb_build_array(10, 35, 70, 105, 140, 175, 225),
    'per_pair', 8,
    'per_buy', 6,
    'level_bonus', 25,
    'pair_ms', 100,
    'trial_level', 3,
    'trial_pair_ms', jsonb_build_object(
      'high_low', 500, 'fast_food', 440, 'squeeze', 500, 'rush_hour', 440,
      'tailgate', 360, 'peristalsis', 500, 'heavy_load', 500)
  );
$$;
revoke execute on function public.run_limits() from public, anon, authenticated;

-- Why a run row cannot be stored, or null when it can. p_sent is the device's clock when the batch
-- was sent (epoch ms). A single or race row also keeps to run_limits(): its pairs a whole number inside
-- the level it ended on (it flew every pair of the levels before), its score at most what those pairs and
-- its shop buys carry (+ a race's line bonuses), and its length at least pair_ms a pair. A trial row (plan
-- 33) names its trial and rev (trial_catalog) beside mode, sits on trial_level, scores exactly its pairs
-- (up to 10000), and is at least its trial's trial_pair_ms a pair long. Every mode has its own branch: a
-- trial row never falls into another mode's rule. Internal.
create or replace function public.run_row_problem(e jsonb, p_sent bigint)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  v_mode text;
  v_start bigint;
  v_end bigint;
  f record;
  x jsonb;
  v_num text;
  v_lim jsonb;
  v_ends jsonb;
  v_pipes int;
  v_level int;
  v_buys int;
begin
  if jsonb_typeof(e) is distinct from 'object' then
    return 'shape';
  end if;
  if length(e::text) > 4096 then
    return 'size';
  end if;
  if exists (select 1 from jsonb_object_keys(e) k
             where k <> all(array['run_id', 'session', 'mode', 'day', 'trial', 'trial_rev', 'stub', 'score', 'level',
                                  'toilet', 'won', 'started_at', 'ended_at', 'length_ms', 'paused_ms', 'version', 'data'])) then
    return 'key';
  end if;
  if coalesce(e ->> 'run_id', '') !~ '^[A-Za-z0-9_-]{22}$' or coalesce(e ->> 'session', '') !~ '^[A-Za-z0-9_-]{8,22}$' then
    return 'id';
  end if;
  if coalesce(e ->> 'version', '') !~ '^[0-9A-Za-z.+-]{1,24}$' then
    return 'version';
  end if;
  v_mode := e ->> 'mode';
  if v_mode is null or v_mode not in ('single', 'daily', 'race', 'trial') then
    return 'mode';
  end if;
  if (v_mode = 'daily') <> (coalesce(e ->> 'day', '') ~ '^\d{4}-\d{2}-\d{2}$') then
    return 'day';
  end if;
  if v_mode = 'daily' then
    perform (e ->> 'day')::date; -- a real date (the guard below answers 'invalid' otherwise)
  end if;
  -- A trial row (plan 33) names a trial the game has and a rev it has had, as row fields beside mode; a row of
  -- any other mode names neither.
  if (v_mode = 'trial') <> (e ? 'trial' or e ? 'trial_rev') then
    return 'trial';
  end if;
  if v_mode = 'trial' then
    if jsonb_typeof(e -> 'trial') is distinct from 'string' or jsonb_typeof(e -> 'trial_rev') is distinct from 'number'
       or (e ->> 'trial_rev') !~ '^\d{1,4}$'
       or not exists (select 1 from public.trial_catalog() c
                      where c.id = e ->> 'trial' and (e ->> 'trial_rev')::int between 1 and c.rev) then
      return 'trial';
    end if;
  end if;
  if e ? 'stub' and jsonb_typeof(e -> 'stub') <> 'boolean' then
    return 'stub';
  end if;
  if coalesce((e ->> 'stub')::boolean, false) and v_mode <> 'daily' then
    return 'stub';
  end if;
  if jsonb_typeof(e -> 'score') is distinct from 'number' or (e ->> 'score') !~ '^\d{1,5}$' then
    return 'score';
  end if;
  if (e ->> 'score')::int > (case when v_mode in ('daily', 'trial') then 10000 when v_mode in ('single', 'race') then 1000 end) then
    return 'score';
  end if;
  if jsonb_typeof(e -> 'level') is distinct from 'number' or (e ->> 'level') !~ '^[1-7]$' then
    return 'level';
  end if;
  if (e ? 'toilet' and jsonb_typeof(e -> 'toilet') <> 'boolean') or (e ? 'won' and jsonb_typeof(e -> 'won') <> 'boolean') then
    return 'flag';
  end if;
  -- Times: whole epoch ms, start <= end, from the 90 days before the batch was sent, never after it.
  if e ? 'started_at' or e ? 'ended_at' then
    if jsonb_typeof(e -> 'started_at') is distinct from 'number' or (e ->> 'started_at') !~ '^\d{12,14}$' then
      return 'time';
    end if;
    if jsonb_typeof(e -> 'ended_at') is distinct from 'number' or (e ->> 'ended_at') !~ '^\d{12,14}$' then
      return 'time';
    end if;
    v_start := (e ->> 'started_at')::bigint;
    v_end := (e ->> 'ended_at')::bigint;
    if v_start > v_end or v_end > p_sent + 60000 or v_start < p_sent - 90::bigint * 86400000 then
      return 'time';
    end if;
  end if;
  foreach v_num in array array['length_ms', 'paused_ms'] loop
    if e ? v_num then
      if jsonb_typeof(e -> v_num) <> 'number' or (e ->> v_num) !~ '^\d{1,8}$' then
        return 'length';
      end if;
      if (e ->> v_num)::bigint > 86400000 then
        return 'length';
      end if;
    end if;
  end loop;
  if not coalesce((e ->> 'stub')::boolean, false) and not (e ? 'started_at' and e ? 'length_ms') then
    return 'time';
  end if;
  if e ? 'data' then
    if jsonb_typeof(e -> 'data') <> 'object' then
      return 'data';
    end if;
    for f in select key, value from jsonb_each(e -> 'data') loop
      if f.key <> all(public.run_data_keys()) then
        return 'data key';
      end if;
      if jsonb_typeof(f.value) = 'boolean' then
        continue;
      elsif jsonb_typeof(f.value) = 'number' then
        if abs((f.value #>> '{}')::numeric) > 1000000000 then
          return 'data number';
        end if;
      elsif jsonb_typeof(f.value) = 'array' then
        if jsonb_array_length(f.value) > 16 then
          return 'data list';
        end if;
        for x in select value from jsonb_array_elements(f.value) loop
          if jsonb_typeof(x) <> 'number' or abs((x #>> '{}')::numeric) > 1000000000 then
            return 'data list';
          end if;
        end loop;
      else
        return 'data value';
      end if;
    end loop;
  end if;
  if v_mode in ('single', 'race') then
    v_lim := public.run_limits();
    if jsonb_typeof(e -> 'data' -> 'pipes') is distinct from 'number' or (e -> 'data' ->> 'pipes') !~ '^\d{1,4}$' then
      return 'pipes';
    end if;
    v_pipes := (e -> 'data' ->> 'pipes')::int;
    v_level := (e ->> 'level')::int;
    v_ends := v_lim -> (case when v_mode = 'race' then 'race_ends' else 'single_ends' end);
    if v_pipes > (v_ends ->> (v_level - 1))::int or (v_level > 1 and v_pipes < (v_ends ->> (v_level - 2))::int) then
      return 'course';
    end if;
    v_buys := case when jsonb_typeof(e -> 'data' -> 'shop_buys') = 'number' and (e -> 'data' ->> 'shop_buys') ~ '^\d{1,6}$'
                   then (e -> 'data' ->> 'shop_buys')::int else 0 end;
    if (e ->> 'score')::int > (v_lim ->> 'per_pair')::int * v_pipes + (v_lim ->> 'per_buy')::int * (1 + v_buys)
                              + (case when v_mode = 'race' then (v_lim ->> 'level_bonus')::int * v_level else 0 end) then
      return 'points';
    end if;
    if (e ->> 'length_ms')::bigint < (v_lim ->> 'pair_ms')::bigint * v_pipes then
      return 'pace';
    end if;
  elsif v_mode = 'trial' then
    -- Endless on one level, scored by pairs passed (plan 33): no level ends, no shop, no points but the pairs.
    v_lim := public.run_limits();
    if jsonb_typeof(e -> 'data' -> 'pipes') is distinct from 'number' or (e -> 'data' ->> 'pipes') !~ '^\d{1,5}$' then
      return 'pipes';
    end if;
    v_pipes := (e -> 'data' ->> 'pipes')::int;
    if (e ->> 'level')::int <> (v_lim ->> 'trial_level')::int then
      return 'course';
    end if;
    if (e ->> 'score')::int <> v_pipes then
      return 'points';
    end if;
    if (v_lim -> 'trial_pair_ms' -> (e ->> 'trial')) is null
       or (e ->> 'length_ms')::bigint < (v_lim -> 'trial_pair_ms' ->> (e ->> 'trial'))::bigint * v_pipes then
      return 'pace';
    end if;
  end if;
  return null;
exception when others then
  return 'invalid'; -- never let one odd row fail the batch
end;
$$;
revoke execute on function public.run_row_problem(jsonb, bigint) from public, anon, authenticated;

-- submit_runs: up to 20 run summaries (run_row_problem says what a row may hold). p_sent_at is the
-- device's clock as it sends (epoch ms). A row that cannot be stored is left out and counted in
-- run_rejects; a row already stored (player and run id) is skipped. One batch per player per 5 s
-- ('rate limited': the device keeps them). Errors raise only for the batch itself ('bad ...').
-- The answer never depends on the rows. Then the player's posts held for want of a run that a stored
-- run now matches go onto their boards (release_runless_holds, plan 77), in a block of their own, so a
-- release that fails leaves the runs stored and the answer as it was. Each call also deletes this
-- player's rows older than 90 days, except held rows and a hidden player's.
create or replace function public.submit_runs(p_player_id text, p_sent_at bigint, p_rows jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id text;
  v_offset bigint;
  v_problem text;
  e jsonb;
begin
  if p_player_id is null or p_player_id !~ '^[A-Za-z0-9_-]{22}$' then
    raise exception 'bad player id';
  end if;
  if p_sent_at is null or p_sent_at < 100000000000 or p_sent_at > 99999999999999 then
    raise exception 'bad time';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) not between 1 and 20 then
    raise exception 'bad rows';
  end if;
  v_id := public.resolve_player(p_player_id);
  perform pg_advisory_xact_lock(hashtext('runs:' || v_id));
  if exists (select 1 from public.run_log r where r.player_id = v_id and r.received_at > now() - interval '5 seconds') then
    raise exception 'rate limited';
  end if;
  v_offset := round(extract(epoch from now()) * 1000)::bigint - p_sent_at;
  for e in select value from jsonb_array_elements(p_rows) loop
    v_problem := public.run_row_problem(e, p_sent_at);
    if v_problem is not null then
      insert into public.run_rejects (reason, version, n)
      values (v_problem, coalesce(substring(e ->> 'version' from '^[0-9A-Za-z.+-]{1,24}$'), '?'), 1)
      on conflict (day, reason, version) do update set n = public.run_rejects.n + 1;
      continue;
    end if;
    insert into public.run_log (player_id, run_id, session, mode, day, trial, trial_rev, stub, score, level, toilet, won,
                                started_at, ended_at, length_ms, paused_ms, clock_offset_ms, version, data)
    values (
      v_id, e ->> 'run_id', e ->> 'session', e ->> 'mode', (e ->> 'day')::date, e ->> 'trial', (e ->> 'trial_rev')::int,
      coalesce((e ->> 'stub')::boolean, false),
      (e ->> 'score')::int, (e ->> 'level')::int, coalesce((e ->> 'toilet')::boolean, false), coalesce((e ->> 'won')::boolean, false),
      case when e ? 'started_at' then to_timestamp((e ->> 'started_at')::bigint / 1000.0) end,
      case when e ? 'ended_at' then to_timestamp((e ->> 'ended_at')::bigint / 1000.0) end,
      (e ->> 'length_ms')::int, (e ->> 'paused_ms')::int, v_offset, e ->> 'version', coalesce(e -> 'data', '{}'::jsonb))
    on conflict (player_id, run_id) do nothing;
  end loop;
  begin
    perform public.release_runless_holds(v_id);
  exception when others then
    null; -- the runs stay stored; the holds wait for the next call
  end;
  if not public.player_hidden(v_id) then
    delete from public.run_log r where r.player_id = v_id and r.received_at < now() - interval '90 days' and not r.held;
  end if;
end;
$$;

-- day_streak (plan 34, 34.14; internal): a day streak from the days played, as src/streak.js counts it
-- (mergeDayStreak, dayStreakNow): { now, best }. best is the longest run of days in a row; now is the
-- run ending on the latest day while that day is p_today, the day before or the day after (a clock a
-- day off), else 0. A day more than one after p_today is a clock error and is left out.
create or replace function public.day_streak(p_days date[], p_today date)
returns jsonb
language sql
immutable
as $$
  with d as (
    select distinct x as day from unnest(coalesce(p_days, '{}'::date[])) x where x is not null and x <= p_today + 1
  ), g as (
    select day, day - (row_number() over (order by day))::int as grp from d
  ), runs as (
    select count(*)::int as len, max(day) as last from g group by grp
  )
  select jsonb_build_object(
    'now', coalesce((select r.len from runs r where r.last = (select max(day) from d) and abs(r.last - p_today) <= 1), 0),
    'best', coalesce((select max(r.len) from runs r), 0));
$$;
revoke execute on function public.day_streak(date[], date) from public, anon, authenticated;

-- streak_days (plan 34, 34.14; internal): a (resolved) player's days played, newest 400, oldest first.
-- Both kinds count by the server's clock, since every profile shows the streaks they make:
-- 'daily': Daily Dump course days (UTC) from daily_scores, which takes a day's score only on that day
-- or the next (since 2026-11-10, kept; a Daily cut off by a reload posts its score as it stood).
-- 'single': the local day, in time zone p_tz, on which a one-player run ended: the device's end time
-- set right by the clock offset measured when its batch arrived (run_log.ended_at + clock_offset_ms),
-- for a row that arrived within 48 hours of it (a device back from offline). A row that arrived later,
-- one with no end time and a held run (hold_run) count for no day (Checkpoint 34c): the day it arrived
-- was not a day played. Nor does a run that crossed no pipe (plan 48, call S: data.pipes = 0; the game
-- counts it as no run but still sends its summary); a row with no pipes key still counts, so older
-- history stays, and so does one whose pipes is not a number (run_row_problem lets a data key hold a
-- boolean or a list; it is read as a number only when it is one, never an error). run_log keeps 90
-- days and starts with 0.19.1 (2026-11-15).
create or replace function public.streak_days(v_id text, p_kind text, p_tz text)
returns date[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(array_agg(x.day order by x.day), '{}'::date[])
  from (
    select d.day from public.daily_scores d where p_kind = 'daily' and d.player_id = v_id
    union
    select ((r.ended_at + r.clock_offset_ms * interval '1 millisecond') at time zone p_tz)::date
    from public.run_log r
    where p_kind = 'single' and r.player_id = v_id and r.mode = 'single' and not r.held and r.ended_at is not null
      and r.received_at - (r.ended_at + r.clock_offset_ms * interval '1 millisecond')
          between interval '-5 minutes' and interval '48 hours'
      and case when jsonb_typeof(r.data -> 'pipes') = 'number' then (r.data ->> 'pipes')::numeric > 0 else true end
    order by 1 desc
    limit 400
  ) x;
$$;
revoke execute on function public.streak_days(text, text, text) from public, anon, authenticated;

-- A time zone name as given when it is an IANA Area/Location name (or UTC) Postgres can use, else null
-- (internal, plan 34): no POSIX rules or abbreviations (Checkpoint 34c). The shape, then tried; not a
-- lookup in pg_timezone_names, a view that reads every zone file.
create or replace function public.known_tz(p_tz text)
returns text
language plpgsql
stable
as $$
begin
  if p_tz is null or p_tz !~ '^(UTC|(Africa|America|Antarctica|Arctic|Asia|Atlantic|Australia|Europe|Indian|Pacific|Etc)/[A-Za-z0-9_+-]{1,31}(/[A-Za-z0-9_+-]{1,31})?)$' then
    return null;
  end if;
  perform now() at time zone p_tz;
  return p_tz;
exception when others then
  return null;
end;
$$;
revoke execute on function public.known_tz(text) from public, anon, authenticated;

-- play_days (plan 34, 34.13): the days a player played, so a device can fill in their day streaks
-- (src/streak.js mergeDayStreak), from any device with their save code: { daily, single }, each the
-- newest 400 days, oldest first, as 'YYYY-MM-DD' (streak_days, which says how a day counts).
-- Singleplayer days are local days in p_tz, an IANA name the device sends (anything unknown reads as
-- UTC). By the player's own secret id
-- (resolved), never by name; null for a malformed id. Days only: no score, time or name.
-- 34.14 (Michael: "Store time zone"): for a player the server already knows (player_meta), a known
-- p_tz is kept as their time zone, so other players' views of their profile count the same days
-- (player_stats), and the longest Singleplayer streak seen is kept (single_best), past the 90 days.
-- Checkpoint 34c: the row is written only when something changed; single_best rises only in a zone
-- that has stood for a week (tz_at); singleBest in the answer lets a device that lost its record (a
-- Load, a new device) show the same Longest streak as everyone else.
create or replace function public.play_days(p_player_id text, p_tz text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id text;
  v_tz text;
  v_meta public.player_meta%rowtype;
  v_single date[];
  v_best int;
begin
  if p_player_id is null or p_player_id !~ '^[A-Za-z0-9_-]{22}$' then
    return null;
  end if;
  v_id := public.resolve_player(p_player_id);
  v_tz := public.known_tz(p_tz);
  select * into v_meta from public.player_meta m where m.player_id = v_id;
  if found then
    if v_tz is not null and v_tz is distinct from v_meta.tz then
      -- A new zone: kept, and its clock starts (Checkpoint 34c); the best waits a week.
      update public.player_meta set tz = v_tz, tz_at = now() where player_id = v_id;
    elsif v_meta.tz is not null and (v_meta.tz_at is null or v_meta.tz_at <= now() - interval '7 days') then
      v_best := (public.day_streak(public.streak_days(v_id, 'single', v_meta.tz), (now() at time zone v_meta.tz)::date) ->> 'best')::int;
      if v_best > v_meta.single_best then
        update public.player_meta set single_best = v_best where player_id = v_id;
        v_meta.single_best := v_best;
      end if;
    end if;
  end if;
  v_single := public.streak_days(v_id, 'single', coalesce(v_tz, v_meta.tz, 'UTC'));
  return jsonb_build_object(
    'daily', (select coalesce(jsonb_agg(to_char(x, 'YYYY-MM-DD') order by x), '[]'::jsonb) from unnest(public.streak_days(v_id, 'daily', 'UTC')) x),
    'single', (select coalesce(jsonb_agg(to_char(x, 'YYYY-MM-DD') order by x), '[]'::jsonb) from unnest(v_single) x),
    'singleBest', coalesce(v_meta.single_best, 0));
end;
$$;

-- admin_runs: the run rows of the player a board shows under this name, newest first (owner only,
-- in the SQL editor).
create or replace function public.admin_runs(p_name text)
returns setof public.run_log
language sql
stable
security definer
set search_path = public
as $$
  select r.* from public.run_log r
  where r.player_id = public.player_by_name(p_name)
  order by r.received_at desc;
$$;
revoke execute on function public.admin_runs(text) from public, anon, authenticated;

-- Holding a run (plan 30): a moderator can hold a stored run (hold_run). A score post whose only
-- matching runs are held (or, with board_settings.require_run on, that has no run at all) does not
-- reach the board for others: it is kept in held_scores, and the post is answered and paced as a
-- post that raised nothing. The player's own views read held_scores too. A post is matched to its
-- run by content: the same player, 🚽, score and level (a Daily: the same day and score). Only a
-- post that would raise the player's row, or make their first, needs a run. Owner-only tables.
-- A post held for want of its run (run_id null) goes onto its board once a matching unheld run is
-- stored: submit_runs ends with release_runless_holds (plan 77, AUD-270). One an owner-held run
-- matched (run_id set) waits for release_run.

-- Owner only (SQL editor): turn require_run on or off.
create or replace function public.admin_set_require_run(p_on boolean)
returns boolean
language sql
security definer
set search_path = public
as $$
  update public.board_settings set require_run = coalesce(p_on, false) where id returning require_run;
$$;
revoke execute on function public.admin_set_require_run(boolean) from public, anon, authenticated;

-- Whether a 🏆 post of this content is a race score (plan 61), which board_post never lets raise a
-- row: no unheld single run backs it, and a race run of the player does (held or not, at any level:
-- a split-screen race posts at the level its half reached, an online one at 7), or it equals one of
-- the player's score_retractions rows (a race best taken off the board; its run may have left
-- run_log after 90 days). A single run of the same content is a real run and raises. Internal.
create or replace function public.post_is_race(p_id text, p_toilet boolean, p_score int, p_level int)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not exists (select 1 from public.run_log r
                     where r.player_id = p_id and r.mode = 'single' and not r.held
                       and r.toilet = coalesce(p_toilet, false) and r.score = p_score and r.level = p_level)
     and (exists (select 1 from public.run_log r
                  where r.player_id = p_id and r.mode = 'race'
                    and r.toilet = coalesce(p_toilet, false) and r.score = p_score and r.level = p_level)
          or exists (select 1 from public.score_retractions x
                     where x.player_id = p_id and x.toilet = coalesce(p_toilet, false)
                       and x.score = p_score and x.level = p_level));
$$;
revoke execute on function public.post_is_race(text, boolean, int, int) from public, anon, authenticated;

-- own_retractions (plan 61): the race bests the board took off this player's 🏆 rows
-- (score_retractions), so their own devices drop them from their saves (a device's best came from the
-- board, Play.pullBoardBests). By the player's own secret id (resolved), never by name; null for a
-- malformed id. [{ score, level, toilet }], highest first.
create or replace function public.own_retractions(p_player_id text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_player_id is null or p_player_id !~ '^[A-Za-z0-9_-]{22}$' then null
    else coalesce((select jsonb_agg(jsonb_build_object('score', x.score, 'level', x.level, 'toilet', x.toilet)
                                    order by x.score desc, x.level desc, x.toilet)
                   from public.score_retractions x where x.player_id = public.resolve_player(p_player_id)),
                  '[]'::jsonb)
  end;
$$;

-- Whether a post of this content must be held: its only matching runs are held, or it has none
-- and require_run is on. p_trial set: a 💪 trial post (plan 33), matched to trial runs of that trial
-- and rev with p_score pairs; else p_day null: a 🏆 post, matched to single runs only (plan 61: a race
-- run backs no 🏆 post); else a Daily post (score and day only). Each kind matches its own mode only.
-- The trial arguments came last (plan 33), so the old five-argument calls answer as before; the old
-- signature is dropped first, so PostgREST and the callers find one function. Internal.
drop function if exists public.post_must_hold(text, boolean, int, int, date);
create or replace function public.post_must_hold(p_id text, p_toilet boolean, p_score int, p_level int, p_day date,
                                                 p_trial text default null, p_rev int default null)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  with m as (
    select r.held from public.run_log r
    where r.player_id = p_id and r.score = p_score
      and case when p_trial is not null then r.mode = 'trial' and r.trial = p_trial and r.trial_rev = p_rev
               when p_day is null then r.mode = 'single' and r.toilet = coalesce(p_toilet, false) and r.level = p_level
               when p_day is not null then r.mode = 'daily' and r.day = p_day
               else false end
  )
  select case
    when exists (select 1 from m where not m.held) then false
    when exists (select 1 from m) then true
    else coalesce((select b.require_run from public.board_settings b where b.id), false)
  end;
$$;
revoke execute on function public.post_must_hold(text, boolean, int, int, date, text, int) from public, anon, authenticated;

-- The latest unheld run behind a post of this content, or null (a 🏆 post: a single run, plan 61; a 💪
-- trial post: a run of its trial and rev, plan 33; the kinds as post_must_hold matches them, one
-- signature, the old one dropped first). Internal.
drop function if exists public.post_run(text, boolean, int, int, date);
create or replace function public.post_run(p_id text, p_toilet boolean, p_score int, p_level int, p_day date,
                                           p_trial text default null, p_rev int default null)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select r.run_id from public.run_log r
  where r.player_id = p_id and r.score = p_score and not r.held
    and case when p_trial is not null then r.mode = 'trial' and r.trial = p_trial and r.trial_rev = p_rev
             when p_day is null then r.mode = 'single' and r.toilet = coalesce(p_toilet, false) and r.level = p_level
             when p_day is not null then r.mode = 'daily' and r.day = p_day
             else false end
  order by r.received_at desc limit 1;
$$;
revoke execute on function public.post_run(text, boolean, int, int, date, text, int) from public, anon, authenticated;

-- hold_run (owner only): hold one of a player's stored runs. If the board already shows the best that
-- run set (and no other unheld run of the same content backs it), that best moves to held_scores and
-- the row goes back to the best before it (score_steps), or leaves the board when there was none; a
-- Daily row moves to held_scores. Nothing is deleted. True when the run was found and not yet held.
-- Plan 61: a race run can still be held, for review, and moves no row; the best before skips a step
-- a race run backed (one from before plan 61), as it skips a held run's. A 💪 trial run (plan 33) moves
-- its trial row to held_scores as a Daily's does (no steps: the player has no row on that trial until
-- they fly again). Each mode has its own branch; the signature stays (moderation calls it by these arguments).
create or replace function public.hold_run(p_player_id text, p_run_id text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id text := public.resolve_player(p_player_id);
  r public.run_log%rowtype;
  cur public.scores%rowtype;
  prev record;
  d public.daily_scores%rowtype;
  tr public.trial_scores%rowtype;
begin
  perform pg_advisory_xact_lock(hashtext('runs:' || v_id));
  update public.run_log x set held = true, held_at = now()
  where x.player_id = v_id and x.run_id = p_run_id and not x.held
  returning * into r;
  if not found then
    return false;
  end if;
  if r.mode = 'single' then
    perform pg_advisory_xact_lock(hashtext('board:scores'));
    select * into cur from public.scores s where s.player_id = v_id and s.toilet = r.toilet;
    if found and cur.score = r.score and cur.level = r.level
       and public.post_run(v_id, r.toilet, r.score, r.level, null) is null then
      insert into public.held_scores (player_id, board, toilet, name, score, level, run_id, posted_at)
      values (v_id, 'scores', r.toilet, cur.name, cur.score, cur.level, r.run_id, cur.updated_at);
      select st.score, st.level, st.at into prev from public.score_steps st
      where st.player_id = v_id and st.toilet = r.toilet and st.score < cur.score
        and (st.run_id is null or not exists (select 1 from public.run_log y where y.player_id = v_id and y.run_id = st.run_id
                                                and (y.held or y.mode = 'race')))
      order by st.score desc, st.at desc limit 1;
      if found then
        update public.scores set score = prev.score, level = prev.level, updated_at = prev.at
        where player_id = v_id and toilet = r.toilet;
      else
        delete from public.scores where player_id = v_id and toilet = r.toilet;
      end if;
    end if;
  elsif r.mode = 'daily' then
    perform pg_advisory_xact_lock(hashtext('board:daily:' || r.day::text));
    select * into d from public.daily_scores ds where ds.player_id = v_id and ds.day = r.day;
    if found and d.score = r.score and public.post_run(v_id, false, r.score, r.level, r.day) is null then
      insert into public.held_scores (player_id, board, day, name, score, level, pipes, run_id, posted_at)
      values (v_id, 'daily', d.day, d.name, d.score, d.level, d.pipes, r.run_id, d.submitted_at);
      delete from public.daily_scores where player_id = v_id and day = r.day;
    end if;
  elsif r.mode = 'trial' then
    perform pg_advisory_xact_lock(hashtext('trial:' || v_id));
    select * into tr from public.trial_scores x where x.player_id = v_id and x.trial = r.trial and x.rev = r.trial_rev;
    if found and tr.pipes = r.score
       and public.post_run(v_id, false, r.score, r.level, null, r.trial, r.trial_rev) is null then
      insert into public.held_scores (player_id, board, trial, trial_rev, name, score, level, pipes, run_id, posted_at)
      values (v_id, 'trial', tr.trial, tr.rev, tr.name, tr.pipes, r.level, tr.pipes, r.run_id, tr.posted_at);
      delete from public.trial_scores where player_id = v_id and trial = r.trial and rev = r.trial_rev;
    end if;
  end if;
  return true;
end;
$$;
revoke execute on function public.hold_run(text, text) from public, anon, authenticated;

-- release_run (owner only): undo hold_run. The run counts again, and every held best of that
-- player with the run's content goes onto the board through the normal rules (apply_held_post: the higher
-- score wins; a Daily day keeps the first, a December day the higher, plan 17; a 💪 trial the higher, plan 33),
-- released by this run (held_scores.run_id, plan 77), under the name the player shows on that board now, else
-- the name of their latest held post there unless another player now shows under it (then it stays held, plan 77
-- D4, and the player's next submit_runs tries it again).
-- True when the run was found and held. Plan 61: a race run counts again for review only and puts nothing
-- on the 🏆 board. Each board has its own branch; the signature stays (moderation calls it by these arguments).
create or replace function public.release_run(p_player_id text, p_run_id text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id text := public.resolve_player(p_player_id);
  r public.run_log%rowtype;
  h public.held_scores%rowtype;
begin
  perform pg_advisory_xact_lock(hashtext('runs:' || v_id));
  update public.run_log x set held = false, held_at = null
  where x.player_id = v_id and x.run_id = p_run_id and x.held
  returning * into r;
  if not found then
    return false;
  end if;
  for h in select * from public.held_scores hs
           where hs.player_id = v_id and hs.released_at is null and hs.score = r.score
             and case when r.mode = 'single' then hs.board = 'scores' and hs.toilet = r.toilet and hs.level = r.level
                      when r.mode = 'daily' then hs.board = 'daily' and hs.day = r.day
                      when r.mode = 'trial' then hs.board = 'trial' and hs.trial = r.trial and hs.trial_rev = r.trial_rev
                      else false end
           order by hs.id loop
    perform public.apply_held_post(v_id, h, r.run_id);
  end loop;
  return true;
end;
$$;
revoke execute on function public.release_run(text, text) from public, anon, authenticated;

-- apply_held_post (plan 77; internal): held post h onto its board as released by run p_run_id, through the rules
-- release_run always had: the higher score wins (a 🏆 row, with its score_steps row; a 💪 trial), a Daily day keeps
-- the first and a December day the higher (plan 17). Its name (D4): the one the player shows on that board now when
-- they have a row there (release_run's rule for 🏆 and 💪 before, now the Daily's too), else the name of their latest
-- held post on that board (what their own view shows, as own_best; a rename made while posts wait stands), unless
-- another player now shows under it (name_blocked; a held post blocks nobody, so the name may have gone meanwhile):
-- then it stays held and the answer is false (release_runless_holds tries it again at the player's next sync). True
-- when it was released (held_scores.released_at and run_id set). Takes runs:<id> (its callers hold it already), then
-- board:scores, board:daily:<day> or trial:<id>, the order hold_run keeps.
create or replace function public.apply_held_post(v_id text, h public.held_scores, p_run_id text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  perform pg_advisory_xact_lock(hashtext('runs:' || v_id));
  v_name := case h.board
              when 'scores' then (select s.name from public.scores s where s.player_id = v_id order by s.updated_at desc limit 1)
              when 'daily' then (select d.name from public.daily_scores d where d.player_id = v_id order by d.submitted_at desc limit 1)
              when 'trial' then (select x.name from public.trial_scores x where x.player_id = v_id order by x.updated_at desc limit 1)
            end;
  if v_name is null then
    select coalesce((select x.name from public.held_scores x
                     where x.player_id = v_id and x.board = h.board and x.released_at is null
                     order by x.posted_at desc, x.id desc limit 1), h.name)
    into v_name;
    if public.name_blocked(public.name_key(v_name), v_id) then
      return false;
    end if;
  end if;
  update public.held_scores x set released_at = now(), run_id = p_run_id where x.id = h.id and x.released_at is null;
  if not found then
    return false;
  end if;
  if h.board = 'scores' then
    perform pg_advisory_xact_lock(hashtext('board:scores'));
    insert into public.scores (player_id, name, score, toilet, level, updated_at, hidden)
    values (v_id, v_name, h.score, h.toilet, h.level, h.posted_at, public.player_hidden(v_id))
    on conflict (player_id, toilet) do update
      set score      = greatest(public.scores.score, excluded.score),
          level      = case when excluded.score > public.scores.score then excluded.level else public.scores.level end,
          updated_at = case when excluded.score > public.scores.score then excluded.updated_at else public.scores.updated_at end;
    insert into public.score_steps (player_id, toilet, score, level, run_id, at) values (v_id, h.toilet, h.score, h.level, p_run_id, h.posted_at);
  elsif h.board = 'daily' then
    perform pg_advisory_xact_lock(hashtext('board:daily:' || h.day::text));
    insert into public.daily_scores (player_id, day, name, score, level, pipes, submitted_at)
    values (v_id, h.day, v_name, h.score, h.level, coalesce(h.pipes, 0), h.posted_at)
    on conflict (player_id, day) do update -- December keeps the higher (plan 17); else the first post stays
      set score = excluded.score, level = excluded.level, pipes = excluded.pipes, submitted_at = excluded.submitted_at
      where public.advent_season(excluded.day) and excluded.score > public.daily_scores.score;
  elsif h.board = 'trial' then -- plan 33: the higher best stays
    perform pg_advisory_xact_lock(hashtext('trial:' || v_id));
    insert into public.trial_scores (player_id, trial, rev, name, pipes, posted_at, updated_at)
    values (v_id, h.trial, h.trial_rev, v_name, coalesce(h.pipes, h.score), h.posted_at, now())
    on conflict (player_id, trial, rev) do update
      set pipes = excluded.pipes, posted_at = excluded.posted_at, updated_at = now()
      where excluded.pipes > public.trial_scores.pipes;
  end if;
  return true;
end;
$$;
revoke execute on function public.apply_held_post(text, public.held_scores, text) from public, anon, authenticated;

-- release_runless_holds (plan 77, AUD-270; internal): this player's posts held for want of a run (run_id null: held
-- with require_run on before their run was stored), or whose run is no longer held (release_run left it held for its
-- name, D4; a post whose owner-held run is still held waits for release_run), that a stored unheld run now matches, as
-- post_must_hold matches a post (post_run: a 🏆 post a single run of its 🚽, score and level; a 🌞 post a Daily run of
-- its day and score; a 💪 post a run of its trial, rev and pipes), go onto their boards through apply_held_post, oldest
-- first, as released by that run (the latest). Each in a block of its own: one that raises stays held and the rest
-- still go; one apply_held_post leaves held (D4) is tried again on the next call. The number released. submit_runs
-- calls it after storing a batch. Takes runs:<id> itself.
create or replace function public.release_runless_holds(v_id text)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  h public.held_scores%rowtype;
  v_run text;
  v_n int := 0;
begin
  perform pg_advisory_xact_lock(hashtext('runs:' || v_id));
  for h in select * from public.held_scores hs
           where hs.player_id = v_id and hs.released_at is null
             and (hs.run_id is null
                  or exists (select 1 from public.run_log r where r.player_id = v_id and r.run_id = hs.run_id and not r.held))
           order by hs.id loop
    v_run := public.post_run(v_id, h.toilet, h.score, h.level, h.day, h.trial, h.trial_rev);
    continue when v_run is null;
    begin
      if public.apply_held_post(v_id, h, v_run) then
        v_n := v_n + 1;
      end if;
    exception when others then
      null; -- this one stays held; the others still go
    end;
  end loop;
  return v_n;
end;
$$;
revoke execute on function public.release_runless_holds(text) from public, anon, authenticated;

-- ===========================================================================
-- 💪 Trials (plan 33, from 1 Jan 2027): the post, the board and the player's own bests. The table and the
-- catalog are with the Daily's (trial_scores, trial_catalog, trials_from); the run row's trial fields are
-- run_row_problem's; holding is hold_run / release_run's trial branch.

-- submit_trial_score: p_pipes pairs passed on trial p_trial at rev p_rev (trial_catalog; an earlier rev posts to that
-- rev's own row). Raises (HTTP 400) on bad input ('bad ...': the game drops the post), on a name another player
-- holds ('name taken'), and on a raise within 5 s of the player's last trial raise or held post, on any trial ('too
-- soon': not a "bad" message, so the game keeps the post and sends it again). Answers 'not_open' before
-- trials_from() (nothing written; the game keeps the post), 'kept' for a post that raises nothing (no score written;
-- the player's rows under another name take this one, plan 71) or that is held, else 'ok'; the game drops its queued post on 'ok' and 'kept'. Held (plan 30, as board_post and
-- the December Daily do): the post's only matching runs (trial, rev, pipes) are held, or it has none and require_run
-- is on, so the run row comes first (submit_runs) and the game keeps the post back until its run has gone; a held
-- post is kept in held_scores and changes no row until its run is stored (submit_runs then releases it, plan 77). A raise renames the player's other trial rows, so a rename frees
-- the old name (name_blocked counts trial names). A post that raises nothing but renames is paced as a raise is; the
-- 5 s run from the player's last trial post, rename or held post (plan 71).
create or replace function public.submit_trial_score(p_player_id text, p_name text, p_trial text, p_rev int, p_pipes int)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id text;
  v_key text;
  v_cur public.trial_scores%rowtype;
  v_last timestamptz;
  v_level int := (public.run_limits() ->> 'trial_level')::int;
begin
  if p_player_id is null or p_player_id !~ '^[A-Za-z0-9_-]{22}$' then
    raise exception 'bad player id';
  end if;
  if not public.name_ok(p_name) then
    raise exception 'bad name';
  end if;
  if p_trial is null or not exists (select 1 from public.trial_catalog() c where c.id = p_trial) then
    raise exception 'bad trial';
  end if;
  if p_rev is null or not exists (select 1 from public.trial_catalog() c where c.id = p_trial and p_rev between 1 and c.rev) then
    raise exception 'bad rev';
  end if;
  if p_pipes is null or p_pipes < 0 or p_pipes > 10000 then
    raise exception 'bad pipes';
  end if;
  if public.utc_today() < public.trials_from() then
    return 'not_open';
  end if;

  v_id := public.resolve_player(p_player_id);
  v_key := public.name_key(p_name);
  perform pg_advisory_xact_lock(hashtext(v_key));
  if public.name_blocked(v_key, v_id) then
    raise exception 'name taken';
  end if;
  perform public.touch_player(v_id);

  perform pg_advisory_xact_lock(hashtext('trial:' || v_id));
  select * into v_cur from public.trial_scores x where x.player_id = v_id and x.trial = p_trial and x.rev = p_rev;
  -- The 5 s pacing runs from the player's last trial post, rename (updated_at, plan 71) or held post, so a rename,
  -- on any path, is never repeated faster than a post.
  select greatest(max(x.posted_at), max(x.updated_at),
                  (select max(h.posted_at) from public.held_scores h where h.player_id = v_id and h.board = 'trial'))
  into v_last
  from public.trial_scores x where x.player_id = v_id;
  if v_cur.player_id is not null and p_pipes <= v_cur.pipes then
    -- Raises nothing: no score is written, but the player's rows under another name take this one (plan 71), so a
    -- rename reaches the boards without a new best; paced as a post is. Under the name the rows have, nothing is
    -- written and nothing is paced.
    if exists (select 1 from public.trial_scores x where x.player_id = v_id and x.name <> p_name) then
      if v_last is not null and v_last > now() - interval '5 seconds' then
        raise exception 'too soon';
      end if;
      update public.trial_scores set name = p_name, updated_at = now() where player_id = v_id and name <> p_name;
    end if;
    return 'kept';
  end if;
  if v_last is not null and v_last > now() - interval '5 seconds' then
    raise exception 'too soon';
  end if;
  if public.post_must_hold(v_id, false, p_pipes, v_level, null, p_trial, p_rev) then
    insert into public.held_scores (player_id, board, trial, trial_rev, name, score, level, pipes, run_id)
    values (v_id, 'trial', p_trial, p_rev, p_name, p_pipes, v_level, p_pipes,
            (select r.run_id from public.run_log r where r.player_id = v_id and r.mode = 'trial' and r.held
               and r.trial = p_trial and r.trial_rev = p_rev and r.score = p_pipes
             order by r.received_at desc limit 1));
    update public.trial_scores set name = p_name, updated_at = now() where player_id = v_id and name <> p_name;
    return 'kept';
  end if;
  insert into public.trial_scores (player_id, trial, rev, name, pipes)
  values (v_id, p_trial, p_rev, p_name, p_pipes)
  on conflict (player_id, trial, rev) do update
    set name = excluded.name, pipes = excluded.pipes, posted_at = now(), updated_at = now()
    where excluded.pipes > public.trial_scores.pipes;
  update public.trial_scores set name = p_name, updated_at = now() where player_id = v_id and name <> p_name;
  return 'ok';
end;
$$;

-- trial_rows: one 💪 trial board (trial and rev) as p_caller sees it: everyone's visible rows (a hidden player's left
-- out, plan 30) and the caller's own at their own best, the higher of their stored row and their best unreleased
-- held post, hidden or not (as own_best does for 🏆; a held run's row is shown to its player alone). p_caller null:
-- the visible rows alone. A row whose shown name (the 🏆 one, else its own) fails name_ok is left out for everyone,
-- its own player too (plan 71). trial_board and player_stats rank it the same way: most pipes, then the earlier
-- post. Internal.
create or replace function public.trial_rows(p_caller text, p_trial text, p_rev int)
returns table (pid text, name text, pipes int, at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select x.player_id, x.name, x.pipes, x.posted_at
  from public.trial_scores x
  where x.trial = p_trial and x.rev = p_rev and x.player_id is distinct from p_caller
    and not public.player_hidden(x.player_id)
    and public.name_ok(coalesce((select s.name from public.scores s where s.player_id = x.player_id order by s.updated_at desc limit 1), x.name)) -- plan 71
  union all
  select o.pid, o.name, o.pipes, o.at
  from (
    select distinct on (y.pid) y.pid, y.name, y.pipes, y.at
    from (
      select x.player_id as pid, x.name, x.pipes, x.posted_at as at, 0 as pri from public.trial_scores x
      where x.player_id = p_caller and x.trial = p_trial and x.rev = p_rev
      union all
      select h.player_id, h.name, coalesce(h.pipes, h.score), h.posted_at, 1 from public.held_scores h
      where h.player_id = p_caller and h.board = 'trial' and h.trial = p_trial and h.trial_rev = p_rev
        and h.released_at is null
    ) y
    order by y.pid, y.pipes desc, y.pri asc
  ) o
  where public.name_ok(coalesce((select s.name from public.scores s where s.player_id = o.pid order by s.updated_at desc limit 1), o.name)); -- plan 71
$$;
revoke execute on function public.trial_rows(text, text, int) from public, anon, authenticated;

-- trial_board: trial p_trial's board on its current rev (trial_catalog; empty for a trial it does not have): p_limit
-- places from p_offset + 1 (1 to 100; the top 10 by default, as the Trials overlay shows), most pipes first, the
-- earlier post first on a tie, each named by the player's 🏆 name when they have one (as daily_board). With
-- p_player_id, that player's row is flagged `me` and appended with its true rank when it is not on the page, at their
-- own best (trial_rows: their held best too, and their row when hidden). `total` is how many the board holds as the
-- caller sees it. Names and numbers, never ids. p_offset keeps a later push's pages free of a signature change.
create or replace function public.trial_board(p_player_id text default null, p_trial text default null, p_limit int default 10, p_offset int default 0)
returns table (rank int, name text, pipes int, me boolean, total int)
language sql
stable
security definer
set search_path = public
as $$
  with caller as (
    select public.resolve_player(p_player_id) as cid where p_player_id ~ '^[A-Za-z0-9_-]{22}$'
  ), page as (
    select least(greatest(coalesce(p_offset, 0), 0), 1000000) as lo,
           least(greatest(coalesce(p_offset, 0), 0), 1000000) + least(greatest(coalesce(p_limit, 10), 1), 100) as hi
  ), cur as (
    select c.id, c.rev from public.trial_catalog() c where c.id = p_trial
  ), ranked as (
    select t.pid,
           coalesce((select s.name from public.scores s where s.player_id = t.pid order by s.updated_at desc limit 1), t.name) as pname,
           t.pipes as ppipes,
           row_number() over (order by t.pipes desc, t.at asc, t.pid asc)::int as prank,
           (count(*) over ())::int as ptotal
    from cur, public.trial_rows((select cid from caller), cur.id, cur.rev) t
  )
  select r.prank, r.pname, r.ppipes, coalesce(r.pid = (select cid from caller), false), r.ptotal
  from ranked r
  where (r.prank > (select lo from page) and r.prank <= (select hi from page)) or r.pid = (select cid from caller)
  order by r.prank;
$$;

-- trial_bests: the player's own 💪 bests, every trial and rev they have a row or an unreleased held post on, each the
-- higher of the two (their own view, as own_best), so a device pulls its bests and its ✓ (a best at the trial's goal
-- on any rev) at sync. By the player's own secret id (resolved), never by name; null for a malformed id.
-- [{ id, rev, best, stored }] by id, then rev. stored: the stored row's own pipes, null when the player has no row
-- on that trial and rev (plan 71), so a device carries a rename with a post that raises nothing.
create or replace function public.trial_bests(p_player_id text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_player_id is null or p_player_id !~ '^[A-Za-z0-9_-]{22}$' then null
    else coalesce((
      select jsonb_agg(jsonb_build_object('id', b.trial, 'rev', b.rev, 'best', b.best, 'stored', b.stored)
                       order by b.trial, b.rev)
      from (
        select y.trial, y.rev, max(y.pipes)::int as best, (max(y.pipes) filter (where y.stored))::int as stored
        from (
          select x.trial, x.rev, x.pipes, true as stored from public.trial_scores x
          where x.player_id = public.resolve_player(p_player_id)
          union all
          select h.trial, h.trial_rev, coalesce(h.pipes, h.score), false from public.held_scores h
          where h.player_id = public.resolve_player(p_player_id) and h.board = 'trial' and h.released_at is null
        ) y
        group by y.trial, y.rev
      ) b), '[]'::jsonb)
  end;
$$;


-- score_board: the 🏆 top list for the player with this id (their own rows at their own best,
-- plan 30), or for nobody (null: the visible rows, as the table read gives them). Names, never ids.
-- p_offset (plan 28, 5.2; default 0, so page 1's call is unchanged): the rows after the first
-- p_offset. The old two-argument signature is dropped first, so a call never finds two.
drop function if exists public.score_board(text, int);
create or replace function public.score_board(p_player_id text default null, p_limit int default 25, p_offset int default 0)
returns table (name text, score int, toilet boolean, level int)
language sql
stable
security definer
set search_path = public
as $$
  select b.name, b.score, b.toilet, b.level
  from public.board_rows(case when p_player_id ~ '^[A-Za-z0-9_-]{22}$' then public.resolve_player(p_player_id) end) b
  order by b.score desc, b.at asc
  limit least(greatest(coalesce(p_limit, 25), 1), 100)
  offset least(greatest(coalesce(p_offset, 0), 0), 1000000);
$$;

revoke execute on function public.submit_score(text, text, int, boolean, int) from public, authenticated;
grant  execute on function public.submit_score(text, text, int, boolean, int) to anon;
revoke execute on function public.player_rank(text, boolean) from public, authenticated;
grant  execute on function public.player_rank(text, boolean) to anon;
revoke execute on function public.name_available(text, text) from public, authenticated;
grant  execute on function public.name_available(text, text) to anon;
revoke execute on function public.merge_players(text, text) from public, authenticated;
grant  execute on function public.merge_players(text, text) to anon;
revoke execute on function public.player_name(text) from public, authenticated;
grant  execute on function public.player_name(text) to anon;
revoke execute on function public.submit_tournament(text, jsonb) from public, authenticated;
grant  execute on function public.submit_tournament(text, jsonb) to anon;
revoke execute on function public.tournament_board(text, int, int) from public, authenticated;
grant  execute on function public.tournament_board(text, int, int) to anon;
revoke execute on function public.submit_daily_score(text, text, date, int, int, int) from public, authenticated;
grant  execute on function public.submit_daily_score(text, text, date, int, int, int) to anon;
revoke execute on function public.daily_board(text, date, int, int) from public, authenticated;
grant  execute on function public.daily_board(text, date, int, int) to anon;
revoke execute on function public.submit_counters(text, text, jsonb) from public, authenticated;
grant  execute on function public.submit_counters(text, text, jsonb) to anon;
revoke execute on function public.player_stats(text, text) from public, authenticated;
grant  execute on function public.player_stats(text, text) to anon;
revoke execute on function public.claim_achievements(text, text[]) from public, authenticated;
grant  execute on function public.claim_achievements(text, text[]) to anon;
revoke execute on function public.board_tags(text[]) from public, authenticated;
grant  execute on function public.board_tags(text[]) to anon;
revoke execute on function public.share_education(text, text, boolean, text) from public, authenticated;
grant  execute on function public.share_education(text, text, boolean, text) to anon;
revoke execute on function public.submit_education_grades(text, text, timestamptz, int, bigint, jsonb) from public, authenticated;
grant  execute on function public.submit_education_grades(text, text, timestamptz, int, bigint, jsonb) to anon;
revoke execute on function public.rename_education(text, text) from public, authenticated;
grant  execute on function public.rename_education(text, text) to anon;
revoke execute on function public.unshare_education(text) from public, authenticated;
grant  execute on function public.unshare_education(text) to anon;
revoke execute on function public.education_board(text, int, int) from public, authenticated;
grant  execute on function public.education_board(text, int, int) to anon;
revoke execute on function public.enrol_research(text, text, boolean, text) from public, authenticated;
grant  execute on function public.enrol_research(text, text, boolean, text) to anon;
revoke execute on function public.submit_research_events(text, text, jsonb, timestamptz) from public, authenticated;
grant  execute on function public.submit_research_events(text, text, jsonb, timestamptz) to anon;
revoke execute on function public.delete_research(text) from public, authenticated;
grant  execute on function public.delete_research(text) to anon;
revoke execute on function public.submit_runs(text, bigint, jsonb) from public, authenticated;
grant  execute on function public.submit_runs(text, bigint, jsonb) to anon;
revoke execute on function public.play_days(text, text) from public, authenticated;
grant  execute on function public.play_days(text, text) to anon;
revoke execute on function public.own_retractions(text) from public, authenticated;
grant  execute on function public.own_retractions(text) to anon;
revoke execute on function public.score_board(text, int, int) from public, authenticated;
grant  execute on function public.score_board(text, int, int) to anon;
revoke execute on function public.submit_advent_piece(text, jsonb) from public, authenticated;
grant  execute on function public.submit_advent_piece(text, jsonb) to anon;
revoke execute on function public.advent_progress(text, int) from public, authenticated;
grant  execute on function public.advent_progress(text, int) to anon;
revoke execute on function public.fill_advent_quality(text, int, jsonb) from public, authenticated;
grant  execute on function public.fill_advent_quality(text, int, jsonb) to anon;
revoke execute on function public.advent_quality_share(text, int, int) from public, authenticated;
grant  execute on function public.advent_quality_share(text, int, int) to anon;
revoke execute on function public.advent_board(text, int, int, int) from public, authenticated;
grant  execute on function public.advent_board(text, int, int, int) to anon;
revoke execute on function public.submit_trial_score(text, text, text, int, int) from public, authenticated;
grant  execute on function public.submit_trial_score(text, text, text, int, int) to anon;
revoke execute on function public.trial_board(text, text, int, int) from public, authenticated;
grant  execute on function public.trial_board(text, text, int, int) to anon;
revoke execute on function public.trial_bests(text) from public, authenticated;
grant  execute on function public.trial_bests(text) to anon;

-- ===========================================================================
-- Online play (plan 39): a race by code between two devices, over Supabase Realtime.
-- A device enters online play by signing in anonymously (Supabase Auth; the client sends nothing at
-- sign-in, and no function reads user_metadata, which the client could write), which makes it a user
-- in auth.users whose requests run as `authenticated`. It then links that user to the save-code
-- player id it holds (link_online_player). Many devices may link to one player: their rows follow the
-- player through merges (fold_player), and the player can remove a device.
-- Every online function: security definer, set search_path = '' with every name qualified, the
-- caller's auth.uid() checked first; granted to authenticated and revoked from public and anon (a
-- function is granted to anon by default on Supabase, so the revoke is load-bearing). A call a good
-- client never makes raises, as the board functions do; an outcome a player can cause that the server
-- counts (a wrong code) is answered as { ok: false, error }, because a raise would undo the count.

-- A player's online name, one per (resolved) player: their board name when they have board rows
-- (plan 63, D2), written by a trusted link (or a first one) and by a merge. Checked against the boards'
-- claim when set, and a claim itself (name_blocked): a name shown online is held on the boards for
-- everyone else, and the reverse. The last device unlinking deletes it. Readable by no role.
create table if not exists public.online_profiles (
  player_id  text primary key check (player_id ~ '^[A-Za-z0-9_-]{22}$'),
  name       text not null check (name ~ '^[^[:cntrl:]]{1,16}$'),
  updated_at timestamptz not null default now()
);
alter table public.online_profiles enable row level security;
revoke all on public.online_profiles from public, anon, authenticated;
create index if not exists online_profiles_name_key on public.online_profiles (public.name_key(name));

-- One row per signed-in device (auth user), linked to one (resolved) player. M1, the id-theft
-- mitigation (plan 39, D1): the save code's secret ships in the client, so holding a player id proves
-- nothing. The first device of a player is trusted; a later one links as pending until a trusted
-- device pairs it (online_pair_code / online_pair). A pending device may race by code; what is
-- private (the device list here; friends, invites, rivals and match history later) needs a trusted
-- one. When none of the player's trusted devices has been seen for 7 days, the next device is trusted
-- at once and the stale ones drop to pending (a phone whose storage the browser wiped relinks without
-- help); so is a pending device at its next link (plan 63, D1: an owner whose only paired device is
-- gone is never left waiting for a code nobody can show). seen_at: this device's last link. Deleting
-- the auth user deletes the row.
create table if not exists public.online_players (
  uid       uuid primary key references auth.users (id) on delete cascade,
  player_id text not null check (player_id ~ '^[A-Za-z0-9_-]{22}$'),
  trusted   boolean not null,
  linked_at timestamptz not null default now(),
  seen_at   timestamptz not null default now()
);
alter table public.online_players enable row level security;
revoke all on public.online_players from public, anon, authenticated;
create index if not exists online_players_player on public.online_players (player_id);

-- The one pairing code a trusted device showed for its player: hashed, 10 minutes, five tries.
create table if not exists public.online_pairings (
  player_id  text primary key check (player_id ~ '^[A-Za-z0-9_-]{22}$'),
  code_hash  text not null,
  expires_at timestamptz not null,
  tries      int not null default 0
);
alter table public.online_pairings enable row level security;
revoke all on public.online_pairings from public, anon, authenticated;

-- The caller's link: the row of this device, or null. Internal.
create or replace function public.online_me()
returns public.online_players
language sql
stable
security definer
set search_path = ''
as $$
  select o.* from public.online_players o where o.uid = auth.uid();
$$;

-- A random whole number in [0, p_n), from gen_random_uuid()'s strong randomness (32 bits). Internal.
create or replace function public.online_random(p_n bigint)
returns bigint
language sql
volatile
set search_path = ''
as $$
  select ('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::bigint % p_n;
$$;

-- How a pairing code is stored: never as itself. Internal.
create or replace function public.online_code_hash(p_player text, p_code text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(sha256(convert_to(p_player || ':' || p_code, 'UTF8')), 'hex');
$$;

-- After a device leaves a player: the online name goes with the last device, a pairing code with the
-- last trusted one. Internal.
create or replace function public.online_forget(p_player text)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  delete from public.online_profiles p where p.player_id = p_player
    and not exists (select 1 from public.online_players o where o.player_id = p_player);
  delete from public.online_pairings c where c.player_id = p_player
    and not exists (select 1 from public.online_players o where o.player_id = p_player and o.trusted);
$$;

-- Link this device to the player whose id it holds (an old id links as the player it was merged
-- into), with the player's online name: the board name when they have one (player_name; plan 63, D2:
-- a name typed on a device shows online once its post reaches the board), else the name they chose;
-- the name sent is checked against the claim. Called on every entry into online play, so it also
-- refreshes seen_at and, from a trusted device, the name; a pending device gets the stored name back
-- (the write stays a trusted device's, so a stolen id's waiting device cannot rename the player
-- online by renaming the board, plan 63 D2 (b)). A pending device
-- is trusted when none of the player's trusted devices was seen in 7 days, as a new one is (plan 63,
-- D1). A device already linked to another player (Load user code) moves, and is judged as a new
-- device. Returns { trusted, name }. Past three pending devices the new one replaces the pending
-- device seen longest ago (2.4e). Raises 'not signed in', 'device removed' (this device's auth user
-- is gone while its page still holds the token, plan 64: another device removed it, a fourth waiting
-- device took its place, admin_reset_online, online_cleanup, or another tab of this browser left
-- online play), 'bad player id', 'bad name', 'name taken', 'too many devices
-- waiting' only when all three pending devices are seated in a race, and 'rate limited' when this
-- device has linked 10 players it was not linked to within the hour (online_links; plan 39, 5.2b,
-- AUD-138: each could leave an online_trust row for 90 days); a refresh of its own player is never paced.
create or replace function public.link_online_player(p_player_id text, p_name text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_name text := btrim(p_name);
  v_id text;
  v_again text;
  v_me public.online_players;
  v_trusted boolean;
  v_old uuid;
  c_links constant int := 10; -- links of a player this device was not linked to, an hour (5.2b, AUD-138)
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  -- This device's auth user is gone, yet its open page still holds the token: another device removed
  -- it (remove_online_device), a fourth waiting device took its place (below), admin_reset_online,
  -- online_cleanup, or unlink_online_player from another tab of this browser. Told so before anything
  -- is written, never online_players' foreign-key error; the client signs in anew once on this answer
  -- (plan 64, D1).
  if not exists (select 1 from auth.users u where u.id = v_uid) then
    raise exception 'device removed';
  end if;
  if p_player_id is null or p_player_id !~ '^[A-Za-z0-9_-]{22}$' then
    raise exception 'bad player id';
  end if;
  if not public.name_ok(v_name) then
    raise exception 'bad name';
  end if;
  -- Paced before any lock or housekeeping runs; the same player again (every 🌐 entry) never is.
  if not exists (select 1 from public.online_players o where o.uid = v_uid and o.player_id = public.resolve_player(p_player_id))
     and (select count(*) from public.online_links l where l.uid = v_uid and l.at > now() - interval '1 hour') >= c_links then
    raise exception 'rate limited';
  end if;
  -- The name's lock first (submit_score takes it), then the player's (fold_player takes it), and the id
  -- resolved again under it, so a merge running alongside is followed rather than undone.
  perform pg_advisory_xact_lock(hashtext(public.name_key(v_name)));
  v_id := public.resolve_player(p_player_id);
  perform pg_advisory_xact_lock(hashtext(v_id));
  v_again := public.resolve_player(p_player_id);
  if v_again <> v_id then
    v_id := v_again;
    perform pg_advisory_xact_lock(hashtext(v_id));
  end if;
  if public.name_blocked(public.name_key(v_name), v_id) then
    raise exception 'name taken';
  end if;
  perform public.online_cleanup();

  select * into v_me from public.online_players o where o.uid = v_uid for update;
  if v_me.uid is not null and v_me.player_id = v_id then
    update public.online_players o set seen_at = now() where o.uid = v_uid;
    v_trusted := v_me.trusted;
    -- A pending device with no trusted device of its player seen in 7 days is trusted, and the stale
    -- ones drop to pending, as for a new device below (plan 63, D1; M1's 7-day rule): nobody is around
    -- to show it a code, and removing it and linking again would give it the same. Never while a
    -- trusted device was seen in the last 7 days.
    if not v_trusted and not exists (select 1 from public.online_players o
                                      where o.player_id = v_id and o.trusted and o.seen_at > now() - interval '7 days') then
      update public.online_players o set trusted = false where o.player_id = v_id and o.trusted;
      update public.online_players o set trusted = true where o.uid = v_uid;
      v_trusted := true;
    end if;
  else
    insert into public.online_links (uid) values (v_uid);
    if v_me.uid is not null then
      perform public.online_unseat(v_uid); -- its seats were the other player's
      delete from public.online_players o where o.uid = v_uid;
      perform public.online_forget(v_me.player_id);
    end if;
    v_trusted := not exists (select 1 from public.online_players o
                              where o.player_id = v_id and o.trusted and o.seen_at > now() - interval '7 days');
    if v_trusted then
      update public.online_players o set trusted = false where o.player_id = v_id and o.trusted;
    elsif (select count(*) from public.online_players o where o.player_id = v_id and not o.trusted) >= 3 then
      -- At most three wait (M1 rule 6). Past that the new device takes the place of the waiting device
      -- seen longest ago (most often a closed private window's, which never comes back), removed as
      -- remove_online_device removes one; never a paired device, nor one seated in a race (plan 39,
      -- 2.4e; Michael, 21 Nov: a refusal locked owners out for good). A waiting device holds nothing
      -- private, so whoever links gains nothing but the slot.
      select o.uid into v_old from public.online_players o
       where o.player_id = v_id and not o.trusted
         and not exists (select 1 from public.rooms r where o.uid in (r.host_uid, r.guest_uid) and r.status = 'playing')
       order by o.seen_at, o.linked_at, o.uid
       limit 1;
      if v_old is null then
        raise exception 'too many devices waiting';
      end if;
      perform public.online_unseat(v_old);
      delete from public.online_players o where o.uid = v_old;
      delete from auth.users u where u.id = v_old and u.is_anonymous;
    end if;
    insert into public.online_players (uid, player_id, trusted) values (v_uid, v_id, v_trusted);
  end if;
  if v_trusted then -- the player's first trust (merge seniority, AUD-103), and the player seen now (3.2r)
    insert into public.online_trust (player_id, since) values (v_id, now())
    on conflict (player_id) do update set seen_at = now();
  else
    update public.online_trust t set seen_at = now() where t.player_id = v_id;
  end if;

  if v_trusted or not exists (select 1 from public.online_profiles p where p.player_id = v_id) then
    insert into public.online_profiles (player_id, name) values (v_id, coalesce(public.player_name(v_id), v_name))
    on conflict (player_id) do update set name = excluded.name, updated_at = now()
      where public.online_profiles.name is distinct from excluded.name;
  end if;
  return jsonb_build_object('trusted', v_trusted,
                            'name', (select p.name from public.online_profiles p where p.player_id = v_id));
end;
$$;

-- Leave online play on this device (the game calls it on Clear, and before a sign-out): it leaves its
-- rooms (online_unseat), and its link and its anonymous user are deleted, which ends its session (an access token already issued lasts until
-- it expires, at most an hour, but links nothing).
create or replace function public.unlink_online_player()
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_me public.online_players;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  v_me := public.online_me();
  perform public.online_unseat(v_uid);
  if v_me.uid is not null then
    perform pg_advisory_xact_lock(hashtext(v_me.player_id));
    delete from public.online_players o where o.uid = v_uid;
    perform public.online_forget(v_me.player_id);
  end if;
  delete from auth.users u where u.id = v_uid and u.is_anonymous;
end;
$$;

-- The player's devices, for a trusted device: when each linked, when it was last seen, trusted or
-- pending, and which one is asking. Raises 'not signed in', 'not linked', 'not trusted'.
create or replace function public.online_devices()
returns table (device uuid, linked_at timestamptz, seen_at timestamptz, trusted boolean, this_device boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me public.online_players;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  v_me := public.online_me();
  if v_me.uid is null then
    raise exception 'not linked';
  end if;
  if not v_me.trusted then
    raise exception 'not trusted';
  end if;
  return query
    select o.uid, o.linked_at, o.seen_at, o.trusted, o.uid = v_me.uid
    from public.online_players o
    where o.player_id = v_me.player_id
    order by o.linked_at, o.uid;
end;
$$;

-- Remove one of the player's devices: any, from a trusted device; only itself, from a pending one. An
-- anonymous user is deleted with it, so the removed device's session ends and, linking again, it
-- comes back pending. Raises 'not signed in', 'not linked', 'no device' (not this player's),
-- 'not trusted'.
create or replace function public.remove_online_device(p_uid uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me public.online_players;
  v_target public.online_players;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  v_me := public.online_me();
  if v_me.uid is null then
    raise exception 'not linked';
  end if;
  perform pg_advisory_xact_lock(hashtext(v_me.player_id));
  select * into v_target from public.online_players o where o.uid = p_uid;
  if v_target.uid is null or v_target.player_id <> v_me.player_id then
    raise exception 'no device';
  end if;
  if p_uid <> v_me.uid and not v_me.trusted then
    raise exception 'not trusted';
  end if;
  perform public.online_unseat(p_uid);
  delete from public.online_players o where o.uid = p_uid;
  delete from auth.users u where u.id = p_uid and u.is_anonymous;
  perform public.online_forget(v_me.player_id);
end;
$$;

-- A trusted device's pairing code for a pending device of the same player: 6 digits, valid 10
-- minutes, one per player (a new one replaces the old and its tries). Raises 'not signed in',
-- 'not linked', 'not trusted'.
create or replace function public.online_pair_code()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me public.online_players;
  v_code text;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  v_me := public.online_me();
  if v_me.uid is null then
    raise exception 'not linked';
  end if;
  if not v_me.trusted then
    raise exception 'not trusted';
  end if;
  v_code := lpad(public.online_random(1000000)::text, 6, '0');
  insert into public.online_pairings (player_id, code_hash, expires_at, tries)
  values (v_me.player_id, public.online_code_hash(v_me.player_id, v_code), now() + interval '10 minutes', 0)
  on conflict (player_id) do update
    set code_hash = excluded.code_hash, expires_at = excluded.expires_at, tries = 0;
  return v_code;
end;
$$;

-- A pending device pairs with its player's code (spaces ignored) and is trusted:
-- { ok: true, trusted: true } (also for a device already trusted). { ok: false, error: 'no code' }
-- when the player has no live code; { ok: false, error: 'wrong code', left } otherwise, left being the
-- tries the code has left (0: it is burnt; null: not six digits, which costs no try).
create or replace function public.online_pair(p_code text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me public.online_players;
  v_code text := replace(coalesce(p_code, ''), ' ', '');
  v_pair public.online_pairings;
  v_left int;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  v_me := public.online_me();
  if v_me.uid is null then
    raise exception 'not linked';
  end if;
  if v_me.trusted then
    return jsonb_build_object('ok', true, 'trusted', true);
  end if;
  if v_code !~ '^[0-9]{6}$' then
    return jsonb_build_object('ok', false, 'error', 'wrong code', 'left', null);
  end if;
  perform pg_advisory_xact_lock(hashtext(v_me.player_id));
  select * into v_pair from public.online_pairings c where c.player_id = v_me.player_id for update;
  if v_pair.player_id is null or v_pair.expires_at <= now() then
    delete from public.online_pairings c where c.player_id = v_me.player_id;
    return jsonb_build_object('ok', false, 'error', 'no code');
  end if;
  if v_pair.code_hash = public.online_code_hash(v_me.player_id, v_code) then
    update public.online_players o set trusted = true where o.uid = v_me.uid;
    delete from public.online_pairings c where c.player_id = v_me.player_id;
    return jsonb_build_object('ok', true, 'trusted', true);
  end if;
  v_left := greatest(4 - v_pair.tries, 0);
  if v_left = 0 then
    delete from public.online_pairings c where c.player_id = v_me.player_id;
  else
    update public.online_pairings c set tries = c.tries + 1 where c.player_id = v_me.player_id;
  end if;
  return jsonb_build_object('ok', false, 'error', 'wrong code', 'left', v_left);
end;
$$;

-- The owner's reset (SQL editor only): every device of a player, found by the name a board or online
-- play shows, is removed (anonymous users deleted), so the next device to link is trusted at once. The
-- player's friend codes go with them (plan 74), so a code a lost device minted files no more requests.
-- The online name stays. Returns how many devices went.
create or replace function public.admin_reset_online(p_name text)
returns int
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_id text;
  v_n int;
begin
  v_id := coalesce(public.player_by_name(p_name),
                   (select p.player_id from public.online_profiles p
                     where public.name_key(p.name) = public.name_key(p_name)
                     order by p.updated_at desc limit 1));
  if v_id is null then
    return 0;
  end if;
  perform pg_advisory_xact_lock(hashtext(v_id));
  select count(*) into v_n from public.online_players o where o.player_id = v_id;
  perform public.online_unseat(o.uid) from public.online_players o where o.player_id = v_id;
  delete from auth.users u
   where u.is_anonymous and u.id in (select o.uid from public.online_players o where o.player_id = v_id);
  delete from public.online_players o where o.player_id = v_id;
  delete from public.online_pairings c where c.player_id = v_id;
  delete from public.friend_codes c where c.player_id = v_id; -- plan 74
  return v_n;
end;
$$;

revoke execute on function public.online_me() from public, anon, authenticated;
revoke execute on function public.online_random(bigint) from public, anon, authenticated;
revoke execute on function public.online_code_hash(text, text) from public, anon, authenticated;
revoke execute on function public.online_forget(text) from public, anon, authenticated;
revoke execute on function public.admin_reset_online(text) from public, anon, authenticated;
revoke execute on function public.link_online_player(text, text) from public, anon;
grant  execute on function public.link_online_player(text, text) to authenticated;
revoke execute on function public.unlink_online_player() from public, anon;
grant  execute on function public.unlink_online_player() to authenticated;
revoke execute on function public.online_devices() from public, anon;
grant  execute on function public.online_devices() to authenticated;
revoke execute on function public.remove_online_device(uuid) from public, anon;
grant  execute on function public.remove_online_device(uuid) to authenticated;
revoke execute on function public.online_pair_code() from public, anon;
grant  execute on function public.online_pair_code() to authenticated;
revoke execute on function public.online_pair(text) from public, anon;
grant  execute on function public.online_pair(text) to authenticated;

-- Rooms (plan 39, 1.2): a race by code. The host creates a room and shares its 6-digit code; a guest
-- who types it takes the seat and waits ('asked') while the host sees their name and accepts ('ready')
-- or declines. A decline moves the host to a new code: a guest's channel policy is re-checked only at
-- join and at token refresh (up to an hour), so a removed seat on the same topic would keep reading
-- and writing (finding 19). The host starts each race ('playing'): the server mints its seed and GO
-- time, and either player ends it ('finished', 'abandoned'); a finished room can race again (a
-- rematch, a new seed). The two devices talk over the private Realtime channel room:<code>, which only
-- the room's two seated devices may join (the policies below). The server tells them what changed with
-- realtime.send: 'guest' (a guest sat down), 'answer' (accepted or declined), 'left' and 'status'.
-- For the same reason a guest leaving closes the room (online_unseat): no code is offered twice.
-- source: how the room was made: 'code' (create_room) or 'invite' (send_invite made it, 4.1; a room
-- send_invite reuses keeps its own). A share link (4.3) carries a code, so its room is a 'code' room.
-- Rooms expire when anything is created (online_cleanup; no pg_cron). Readable by no role.
create table if not exists public.rooms (
  code         text primary key check (code ~ '^[1-9][0-9]{5}$'),
  host_uid     uuid not null references auth.users (id) on delete cascade,
  host_player  text not null check (host_player ~ '^[A-Za-z0-9_-]{22}$'),
  guest_uid    uuid references auth.users (id) on delete set null,
  guest_player text check (guest_player ~ '^[A-Za-z0-9_-]{22}$'),
  status       text not null default 'open'
               check (status in ('open', 'asked', 'ready', 'playing', 'finished', 'abandoned')),
  source       text not null default 'code' check (source in ('code', 'invite')),
  seed         bigint check (seed between 0 and 4294967295),
  started_at   timestamptz,                    -- the current race's GO time, minted by set_room_status
  round        int not null default 0,         -- races started in this room
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
alter table public.rooms enable row level security;
revoke all on public.rooms from public, anon, authenticated;
create unique index if not exists rooms_host on public.rooms (host_uid);   -- one room per host device
create index if not exists rooms_guest on public.rooms (guest_uid);
-- A table from before plan 39 (4.1) takes 'code' only.
alter table public.rooms drop constraint if exists rooms_source_check;
alter table public.rooms add constraint rooms_source_check check (source in ('code', 'invite'));

-- Every join_room call, for its caps (failed joins per device, per IP and in all; seated ones per
-- device and per IP, 5.2b), kept an hour. The
-- IP is never stored: only a hash of its bucket (online_ip_bucket) with this database's own random
-- pepper (online_secret), so a stored value cannot be turned back into an address.
create table if not exists public.join_attempts (
  id      bigserial primary key,
  uid     uuid,
  ip_hash text,
  ok      boolean not null,
  at      timestamptz not null default now()
);
alter table public.join_attempts enable row level security;
revoke all on public.join_attempts from public, anon, authenticated;
revoke all on sequence public.join_attempts_id_seq from public, anon, authenticated;
create index if not exists join_attempts_at on public.join_attempts (at);
create index if not exists join_attempts_uid on public.join_attempts (uid, at);
create index if not exists join_attempts_ip on public.join_attempts (ip_hash, at);

-- Each time a device links a player it was not linked to (its first link, or a move: Load user code),
-- for link_online_player's pacing (plan 39, 5.2b, AUD-138: every such link can leave an online_trust
-- row for 90 days), kept an hour. Only the device's uid and the time.
create table if not exists public.online_links (
  id  bigserial primary key,
  uid uuid not null,
  at  timestamptz not null default now()
);
alter table public.online_links enable row level security;
revoke all on public.online_links from public, anon, authenticated;
revoke all on sequence public.online_links_id_seq from public, anon, authenticated;
create index if not exists online_links_uid on public.online_links (uid, at);

-- One row per race (plan 39, 2.4a), minted when the host starts it (set_room_status 'playing'): the
-- room's code and round, the seed and GO the server minted, both seats' devices and (resolved)
-- players. A rematch overwrites the room's seed and GO, so each race is checked against its own row
-- (rooms.match_id points at the race running). Each seated device, paired or waiting (3.7, item 61),
-- reports the race's final numbers for both seats (finish_match): agreed, disputed or refused, or
-- abandoned on a leave mid-race. counted: an agreed race between two players, within the caps, which the boards and the
-- owner's online rival line read. host_stats / guest_stats: each device's numbers-only telemetry
-- (round trips, messages, reconnects, pauses), for the owner's eyes in the SQL editor. Kept: it is the
-- players' online history. A device's row going (auth.users) leaves the race with its players.
-- Readable by no role.
create table if not exists public.matches (
  id           bigserial primary key,
  room_code    text not null check (room_code ~ '^[1-9][0-9]{5}$'),
  round        int  not null check (round >= 1),
  seed         bigint not null check (seed between 0 and 4294967295),
  started_at   timestamptz not null,                       -- GO, as minted
  host_uid     uuid references auth.users (id) on delete set null,
  guest_uid    uuid references auth.users (id) on delete set null,
  host_player  text not null check (host_player ~ '^[A-Za-z0-9_-]{22}$'),
  guest_player text not null check (guest_player ~ '^[A-Za-z0-9_-]{22}$'),
  status       text not null default 'playing'
               check (status in ('playing', 'agreed', 'disputed', 'refused', 'abandoned')),
  host_report  jsonb,                                      -- [host, guest] slots, as the host saw them
  guest_report jsonb,                                      -- the same, as the guest saw them
  host_stats   jsonb,
  guest_stats  jsonb,
  winner_seat  text check (winner_seat in ('host', 'guest')),     -- null: a draw, or not agreed
  decided_by   text check (decided_by in ('score', 'deaths', 'levelWins', 'finalFirst', 'draw')),
  counted      boolean not null default false,
  created_at   timestamptz not null default now(),
  finished_at  timestamptz
);
alter table public.matches enable row level security;
revoke all on public.matches from public, anon, authenticated;
revoke all on sequence public.matches_id_seq from public, anon, authenticated;
create index if not exists matches_room on public.matches (room_code, round);
create index if not exists matches_host on public.matches (host_player, finished_at);
create index if not exists matches_guest on public.matches (guest_player, finished_at);
create index if not exists matches_playing on public.matches (started_at) where status = 'playing';
create index if not exists matches_host_uid on public.matches (host_uid, started_at); -- set_room_status's pacing (5.2b)
alter table public.rooms add column if not exists match_id bigint;  -- the race running (no FK: races outlive rooms)
-- Each seat's trust as its report landed (plan 39, 3.7, item 61): true from a paired device, false from
-- a waiting one, null until that seat reports. Only a race with both seats true makes two players
-- eligible to be friends (friend_eligible) or gives a handle (online_peer_find), so a stolen id racing
-- an accomplice from a waiting device saves a race but reaches nobody. A pairing, a demotion or a
-- removal after the report changes nothing; a merge moves the race with both as they are. Added once:
-- every report before 3.7 came from a paired device (finish_match refused a waiting one), so a seat
-- that had reported is true and one that had not waits for its report. A re-paste changes nothing.
do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'matches' and column_name = 'host_trusted') then
    alter table public.matches add column host_trusted boolean, add column guest_trusted boolean;
    update public.matches set host_trusted = case when host_report is not null then true end,
                              guest_trusted = case when guest_report is not null then true end;
  end if;
end;
$$;

-- Online play's switch (one row; plan 39, 2.4a). open false: no room is made, joined or started
-- (create_room, join_room and set_room_status 'playing' raise 'online closed'); a race already
-- running finishes and reports. For the Realtime quota the live boards' project shares. Readable by no role.
create table if not exists public.online_settings (
  id   boolean primary key default true check (id),
  open boolean not null default true
);
insert into public.online_settings (id) values (true) on conflict (id) do nothing;
alter table public.online_settings enable row level security;
revoke all on public.online_settings from public, anon, authenticated;

-- The pepper join_attempts hashes IPs with: made once, at the first paste, and never shown.
create table if not exists public.online_secret (
  id     int primary key check (id = 1),
  pepper text not null
);
alter table public.online_secret enable row level security;
revoke all on public.online_secret from public, anon, authenticated;
insert into public.online_secret (id, pepper)
values (1, replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict (id) do nothing;

-- When a player first had a trusted device (plan 39, 3.1, AUD-103): set by the first trusted link and
-- kept when devices go (a Clear, a removal, the 7-day relink), so merge seniority (fold_player) is
-- the player's age online, not their newest device's. Filled once from the devices trusted at the
-- paste (their first link; a player who had cleared and come back before it counts from then).
-- seen_at: the player's last link by any device (3.2r). A row goes 90 days after it once nothing is left
-- (online_cleanup: no device, agreed race, friendship or block), so one device linking made-up ids in
-- a loop leaves nothing for good; a player with races or friends keeps theirs. Readable by no role.
create table if not exists public.online_trust (
  player_id text primary key check (player_id ~ '^[A-Za-z0-9_-]{22}$'),
  since     timestamptz not null,
  seen_at   timestamptz not null default now()
);
alter table public.online_trust add column if not exists seen_at timestamptz not null default now(); -- a 3.1 paste
alter table public.online_trust enable row level security;
revoke all on public.online_trust from public, anon, authenticated;
insert into public.online_trust (player_id, since)
select o.player_id, min(o.linked_at) from public.online_players o where o.trusted group by o.player_id
on conflict (player_id) do nothing;

-- Friends (plan 39, 3.1). A pair of players who raced (an agreed race stored under both ids), once,
-- either way round (a_player < b_player), and which of them asked. pending: asked; accepted: friends.
-- A decline, a removal and a block delete the row. Keyed on resolved player ids, never devices, so a
-- lost anonymous session costs nothing; a merge moves rows as it moves races, following trust
-- (online_fold_friends). Readable by no role: a device reads its own through friend_list(), which
-- names the other player by a peer handle (online_peer), never by an id.
create table if not exists public.friendships (
  a_player    text not null check (a_player ~ '^[A-Za-z0-9_-]{22}$'),
  b_player    text not null check (b_player ~ '^[A-Za-z0-9_-]{22}$'),
  asker       text not null,
  status      text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at  timestamptz not null default now(),  -- the ask
  accepted_at timestamptz,
  primary key (a_player, b_player),
  check (a_player < b_player),
  check (asker in (a_player, b_player))
);
alter table public.friendships enable row level security;
revoke all on public.friendships from public, anon, authenticated;
create index if not exists friendships_b on public.friendships (b_player);

-- A player's blocks (3.1): no friendship and no asks between the two, either way, and their races
-- leave both players' recent races and rival lines. Readable by no role.
create table if not exists public.blocks (
  blocker    text not null check (blocker ~ '^[A-Za-z0-9_-]{22}$'),
  blocked    text not null check (blocked ~ '^[A-Za-z0-9_-]{22}$'),
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);
alter table public.blocks enable row level security;
revoke all on public.blocks from public, anon, authenticated;
create index if not exists blocks_blocked on public.blocks (blocked);

-- Each ask sent (3.1), for send_friend_request's caps: kept 7 days (online_cleanup). Taking an ask back
-- gives none back. Readable by no role.
create table if not exists public.friend_asks (
  id        bigserial primary key,
  player_id text not null,
  other_id  text not null,
  at        timestamptz not null default now()
);
alter table public.friend_asks enable row level security;
revoke all on public.friend_asks from public, anon, authenticated;
revoke all on sequence public.friend_asks_id_seq from public, anon, authenticated;
create index if not exists friend_asks_player on public.friend_asks (player_id, at);

-- Friend codes (plan 74, D8 (a)): a trusted device's six-digit code (100000-999999, as a room's) that
-- another player's trusted device redeems to ask the player to be friends with no race needed
-- (redeem_friend_code); the owner answers the ask as any other (respond_friend_request). One row per
-- code minted, stored only as the pepper's hash of it (online_friend_code_hash), live 15 minutes and 5
-- requests, and only the player's newest (a mint ends the last). A row stays an hour from its minting
-- for mint_friend_code's cap (10 an hour per player), then goes (online_cleanup); a merge drops the
-- merged player's codes and a side's that lost trust (online_fold_friends), and the owner's reset
-- (admin_reset_online) drops the player's. Readable by no role.
create table if not exists public.friend_codes (
  id         bigserial primary key,
  player_id  text not null check (player_id ~ '^[A-Za-z0-9_-]{22}$'),
  code_hash  text not null unique,
  made_at    timestamptz not null default now(),
  expires_at timestamptz not null,
  uses       int not null default 0 check (uses between 0 and 5)
);
alter table public.friend_codes enable row level security;
revoke all on public.friend_codes from public, anon, authenticated;
revoke all on sequence public.friend_codes_id_seq from public, anon, authenticated;
create index if not exists friend_codes_player on public.friend_codes (player_id, made_at);
create index if not exists friend_codes_made on public.friend_codes (made_at);

-- Every redeem_friend_code call that got past its caps, for those caps (failed redeems per device, per
-- IP and in all), kept an hour. Its own table, never join_attempts: that one's counts have no kind, so
-- shared rows would let code guessing hold back room joins, and the other way round. The IP is stored
-- only as online_ip_hash gives it. Readable by no role.
create table if not exists public.friend_code_attempts (
  id      bigserial primary key,
  uid     uuid,
  ip_hash text,
  ok      boolean not null,
  at      timestamptz not null default now()
);
alter table public.friend_code_attempts enable row level security;
revoke all on public.friend_code_attempts from public, anon, authenticated;
revoke all on sequence public.friend_code_attempts_id_seq from public, anon, authenticated;
create index if not exists friend_code_attempts_at on public.friend_code_attempts (at);
create index if not exists friend_code_attempts_uid on public.friend_code_attempts (uid, at);
create index if not exists friend_code_attempts_ip on public.friend_code_attempts (ip_hash, at);

-- How a device names another player (3.1): a hash of the pepper, the viewer's id and the other's, 32
-- hex characters. No player id leaves the server (an id is a save code's identity), and one viewer's
-- handle for a player names nobody for anyone else. Internal.
create or replace function public.online_peer(p_me text, p_other text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select left(encode(sha256(convert_to(s.pepper || ':peer:' || p_me || ':' || p_other, 'UTF8')), 'hex'), 32)
    from public.online_secret s where s.id = 1;
$$;
revoke execute on function public.online_peer(text, text) from public, anon, authenticated;

-- The player a viewer's peer handle names, or null: only someone the viewer raced (an agreed race under
-- both ids, from two paired devices: 3.7, as friend_eligible), befriended, asked or was asked by, or
-- blocked, and never an id a merge folded away. So a handle, whoever holds it, reaches nobody else,
-- and a race with a waiting seat gives none. Internal.
create or replace function public.online_peer_find(p_me text, p_peer text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select c.other from (
    select case when m.host_player = p_me then m.guest_player else m.host_player end as other
      from public.matches m where m.status = 'agreed' and m.host_trusted and m.guest_trusted
                                and p_me in (m.host_player, m.guest_player)
    union
    select case when f.a_player = p_me then f.b_player else f.a_player end
      from public.friendships f where p_me in (f.a_player, f.b_player)
    union
    select b.blocked from public.blocks b where b.blocker = p_me
  ) c
  where c.other <> p_me and public.resolve_player(c.other) = c.other and public.online_peer(p_me, c.other) = p_peer
  limit 1;
$$;
revoke execute on function public.online_peer_find(text, text) from public, anon, authenticated;

-- The handle a list shows p_me for p_other, or null when online_peer_find would find nobody by it, so no
-- button hangs on a handle nothing takes (3.2r): a race a merge left under an old id shows under the
-- kept player's name with no handle, until the two race under their current ids; so does a race with a
-- waiting seat (3.7), until the two race from paired devices. Internal.
create or replace function public.online_peer_shown(p_me text, p_other text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case when public.online_peer_find(p_me, h.peer) = p_other then h.peer end
    from (select public.online_peer(p_me, p_other) as peer) h;
$$;
revoke execute on function public.online_peer_shown(text, text) from public, anon, authenticated;

-- May p_me ask p_other to be friends (3.1)? Only when they raced: an agreed race stored under both ids
-- with both seats paired as they reported (3.7: a waiting device's race is saved but makes nobody
-- eligible, so a stolen id racing an accomplice cannot reach the owner with an ask; a race a merge
-- left under an old id does not count either, so a made-up player merged with a stolen id makes
-- nobody eligible), neither id folded away, neither hidden (plan 30), and no block either way. Internal.
create or replace function public.friend_eligible(p_me text, p_other text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_me <> p_other
     and public.resolve_player(p_me) = p_me and public.resolve_player(p_other) = p_other
     and not public.player_hidden(p_me) and not public.player_hidden(p_other)
     and exists (select 1 from public.matches m where m.status = 'agreed' and m.host_trusted and m.guest_trusted
                  and ((m.host_player = p_me and m.guest_player = p_other) or (m.host_player = p_other and m.guest_player = p_me)))
     and not exists (select 1 from public.blocks b
                      where (b.blocker = p_me and b.blocked = p_other) or (b.blocker = p_other and b.blocked = p_me));
$$;
revoke execute on function public.friend_eligible(text, text) from public, anon, authenticated;

-- The caller's IP as the per-IP caps count it (finding 18): cf-connecting-ip, which Cloudflare sets
-- and refuses from a client; failing that the last x-forwarded-for entry (the first is the client's
-- own to write; true-client-ip and forwarded pass through as sent). IPv6 counts by its /64, one
-- household or phone. Null when the request carries neither (the SQL editor, a test). Internal.
create or replace function public.online_ip_bucket()
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  v_h jsonb;
  v_ip text;
  v_inet inet;
begin
  begin
    v_h := nullif(current_setting('request.headers', true), '')::jsonb;
  exception when others then
    return null;
  end;
  v_ip := nullif(btrim(v_h ->> 'cf-connecting-ip'), '');
  if v_ip is null then
    v_ip := nullif(btrim(reverse(split_part(reverse(coalesce(v_h ->> 'x-forwarded-for', '')), ',', 1))), '');
  end if;
  if v_ip is null then
    return null;
  end if;
  begin
    v_inet := v_ip::inet;
  exception when others then
    return null;
  end;
  if family(v_inet) = 6 then
    return host(network(set_masklen(v_inet, 64))) || '/64';
  end if;
  return host(v_inet);
end;
$$;

-- The stored form of the caller's IP bucket (see join_attempts). Internal.
create or replace function public.online_ip_hash()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case when b.bucket is null then null
              else encode(sha256(convert_to(s.pepper || '|' || b.bucket, 'UTF8')), 'hex') end
  from (select public.online_ip_bucket() as bucket) b
  left join public.online_secret s on s.id = 1;
$$;

-- Invites (plan 39, 4.1): a paired device asks a friend in online mode into its own open room, by the
-- handle its lists gave it (send_invite). An invite lives c_ttl (INVITE_TTL, 2 minutes, stored on the row
-- as expires_at, so a client shows what the server checks) and only while its room is open under the
-- device that sent it, that device beats (online mode) and the two are still friends, neither hidden nor
-- merged away (online_invite_live, read every time: no pg_cron, and 'expired' is never stored). One live
-- invite per sending device and per pair. Keyed on resolved player ids; the room by its code. Kept two
-- days for the caps (online_cleanup), whatever becomes of the device: its anonymous user's deletion (an
-- unlink, a removal) only clears from_uid, so unlinking and linking again starts no new count (4.1r).
-- Readable by no role. Defined here because online_unseat and online_cleanup use it; its functions come
-- after online status.
create table if not exists public.invites (
  id          uuid primary key default gen_random_uuid(),
  from_uid    uuid references auth.users (id) on delete set null, -- the sending device, its room's host; null once it is gone
  from_player text not null check (from_player ~ '^[A-Za-z0-9_-]{22}$'),
  to_player   text not null check (to_player ~ '^[A-Za-z0-9_-]{22}$'),
  room_code   text not null check (room_code ~ '^[1-9][0-9]{5}$'),
  status      text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  sent_at     timestamptz not null default now(),
  expires_at  timestamptz not null
);
alter table public.invites enable row level security;
revoke all on public.invites from public, anon, authenticated;
create index if not exists invites_to on public.invites (to_player, sent_at);
create index if not exists invites_from on public.invites (from_player, sent_at);
create index if not exists invites_device on public.invites (from_uid) where status = 'pending';

-- A player's own Realtime topic (4.1): 'user:' and 32 hex characters of sha256 of the pepper and the
-- player's resolved id, given to their paired devices by invite_list. Named by the server, not by the id
-- the device holds: a device whose save still holds an id a merge folded away hears its player's invites
-- all the same (4.1r), and the name carries no player id (a save code's identity, ACC-001). Only that
-- player's paired devices may read it, and nobody write it (online_can). Internal.
create or replace function public.online_user_topic(p_player text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select 'user:' || left(encode(sha256(convert_to(s.pepper || ':user:' || p_player, 'UTF8')), 'hex'), 32)
    from public.online_secret s where s.id = 1;
$$;
revoke execute on function public.online_user_topic(text) from public, anon, authenticated;

-- Tell both players an invite changed ('invite_update' { invite, status } on each one's own topic,
-- online_user_topic, which only that player's paired devices read: online_can), so the friend's ✉️ and
-- the sender's wait follow at once. Internal.
create or replace function public.online_invite_told(p_invite uuid, p_status text, p_from text, p_to text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform realtime.send(jsonb_build_object('invite', p_invite, 'status', p_status), 'invite_update', public.online_user_topic(p_to), true);
  perform realtime.send(jsonb_build_object('invite', p_invite, 'status', p_status), 'invite_update', public.online_user_topic(p_from), true);
end;
$$;
revoke execute on function public.online_invite_told(uuid, text, text, text) from public, anon, authenticated;

-- A device's invites end with its room (online_unseat: it left, hosts or joins another, or its link
-- went) and when a code guest takes its room's seat (join_room): each one still in its time is cancelled
-- and both players are told. One already past its time is
-- left as it is (it reads expired, and nobody needs telling). Internal.
create or replace function public.online_invites_end(p_uid uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  r record;
begin
  for r in
    update public.invites i set status = 'cancelled'
     where i.from_uid = p_uid and i.status = 'pending' and i.expires_at > now()
    returning i.id, i.from_player, i.to_player
  loop
    perform public.online_invite_told(r.id, 'cancelled', r.from_player, r.to_player);
  end loop;
end;
$$;
revoke execute on function public.online_invites_end(uuid) from public, anon, authenticated;

-- Take a device out of every room it sits in (it left, hosts or joins another room, unlinked, was
-- removed, or moved to another player), and tell the room's channel ('left', with the seat). A race
-- in progress is abandoned (no winner) and kept, so the other device can read why. Any other room is
-- closed, the guest's seat included: a device that leaves keeps its channel until its token
-- refreshes (finding 19), so a freed seat is never offered again under the same code; the host makes
-- a new room. An abandoned room waits for housekeeping. The device's invites go with its room
-- (online_invites_end, after the rooms: rooms are locked before invites everywhere). Internal.
create or replace function public.online_unseat(p_uid uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  r record;
begin
  for r in
    select x.code, x.status, x.host_uid = p_uid as hosting, x.match_id
      from public.rooms x
     where p_uid in (x.host_uid, x.guest_uid) and x.status <> 'abandoned'
     order by x.code
       for update
  loop
    perform realtime.send(jsonb_build_object('seat', case when r.hosting then 'host' else 'guest' end),
                          'left', 'room:' || r.code, true);
    if r.status = 'playing' then
      update public.rooms x set status = 'abandoned', updated_at = now() where x.code = r.code;
      update public.matches m set status = 'abandoned', finished_at = now() -- a race one seat reported waits for the other
       where m.id = r.match_id and m.status = 'playing' and m.host_report is null and m.guest_report is null;
    else
      delete from public.rooms x where x.code = r.code;
    end if;
  end loop;
  perform public.online_invites_end(p_uid);
end;
$$;

-- Housekeeping, run whenever something is created (link_online_player, create_room); bounded, so a
-- call stays cheap. A playing room is never cleaned: each player's hourly token refresh re-runs the
-- channel policy, and a room gone mid-race would close both channels (finding 19). The one exception
-- is a race started 6 hours ago: none lasts that long, and a pair that crashed would hold the room
-- for ever (its race, unreported, is abandoned with it). Anonymous users go when stale: never linked a day after signing in, or not seen for 90
-- days; never one seated in a room, nor the device asking. Their link goes with them; the player
-- loses nothing else.
create or replace function public.online_cleanup()
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  delete from public.rooms r where r.code in (
    select x.code from public.rooms x
     where (x.status <> 'playing' and x.updated_at < now() - interval '15 minutes')
        or (x.status = 'playing' and x.started_at < now() - interval '6 hours')
     limit 100);
  update public.matches m set status = 'abandoned', finished_at = now() where m.id in (
    select x.id from public.matches x where x.status = 'playing' and x.started_at < now() - interval '6 hours' limit 100);
  delete from public.matches m where m.id in ( -- an abandoned race nobody reported is nobody's history
    select x.id from public.matches x
     where x.status = 'abandoned' and x.host_report is null and x.guest_report is null
       and x.created_at < now() - interval '1 day'
     limit 100);
  -- A race nobody sees (refused, disputed, or abandoned with a report: only agreed ones are anyone's
  -- history, rival line or friend eligibility) keeps its numbers 30 days for debugging, then goes
  -- (plan 39, 5.2b, AUD-137: re-minted races were never deleted).
  delete from public.matches m where m.id in (
    select x.id from public.matches x
     where x.status in ('refused', 'disputed', 'abandoned') and x.created_at < now() - interval '30 days'
     order by x.created_at
     limit 200);
  delete from public.online_links l where l.id in ( -- link_online_player's pacing counts an hour (5.2b)
    select x.id from public.online_links x where x.at < now() - interval '1 hour' order by x.at limit 500);
  delete from public.join_attempts a where a.id in (
    select x.id from public.join_attempts x where x.at < now() - interval '1 hour' order by x.at limit 500);
  delete from public.online_pairings c where c.expires_at < now();
  delete from public.friend_asks k where k.id in ( -- the ask caps count 7 days at most (3.1)
    select x.id from public.friend_asks x where x.at < now() - interval '7 days' order by x.at limit 500);
  delete from public.friend_codes c where c.id in ( -- a code lives 15 minutes; its row an hour, for the mint cap (plan 74)
    select x.id from public.friend_codes x where x.made_at < now() - interval '1 hour' order by x.made_at limit 500);
  delete from public.friend_code_attempts a where a.id in ( -- the redeem caps count 10 minutes (plan 74)
    select x.id from public.friend_code_attempts x where x.at < now() - interval '1 hour' order by x.at limit 500);
  delete from public.invites i where i.id in ( -- the invite caps count a day at most (4.1)
    select x.id from public.invites x where x.sent_at < now() - interval '2 days' order by x.sent_at limit 500);
  delete from auth.users u where u.id in (
    select x.id from auth.users x
      left join public.online_players o on o.uid = x.id
     where x.is_anonymous
       and ((o.uid is null and x.created_at < now() - interval '24 hours')
            or o.seen_at < now() - interval '90 days')
       and not exists (select 1 from public.rooms r where x.id in (r.host_uid, r.guest_uid))
       and x.id is distinct from auth.uid() -- never the device asking: it is about to link or host
     limit 20);
  delete from public.online_profiles p
   where p.updated_at < now() - interval '90 days'
     and not exists (select 1 from public.online_players o where o.player_id = p.player_id);
  -- A first trust with nothing left, 90 days after the player's last link (3.2r), oldest first. A player
  -- back after 90 days who links in the same instant may lose it: their seniority starts again (M1's
  -- accepted residual covers a player away that long).
  delete from public.online_trust t where t.player_id in (
    select x.player_id from public.online_trust x
     where x.seen_at < now() - interval '90 days'
       and not exists (select 1 from public.online_players o where o.player_id = x.player_id)
       and not exists (select 1 from public.matches m where m.status = 'agreed' and x.player_id in (m.host_player, m.guest_player))
       and not exists (select 1 from public.friendships f where x.player_id in (f.a_player, f.b_player))
       and not exists (select 1 from public.blocks b where x.player_id in (b.blocker, b.blocked))
     order by x.seen_at
     limit 100);
end;
$$;

-- The server's clock in ms since the epoch, for the countdown's clock offset (best of a few round
-- trips; the spike measured ±25 ms). Definer with the signed-in check like every online function
-- (plan 39, 5.2b, AUD-102 / AUD-141), though it reads only the clock.
create or replace function public.server_now()
returns bigint
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  return floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
end;
$$;

-- A room's state for one of its two seated devices. Internal: room_state and the 'status' event.
create or replace function public.online_room_json(p_room public.rooms, p_uid uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'ok', true,
    'code', p_room.code,
    'status', p_room.status,
    'source', p_room.source,
    'seat', case when p_uid = p_room.host_uid then 'host' when p_uid = p_room.guest_uid then 'guest' end,
    'host_name', (select p.name from public.online_profiles p where p.player_id = p_room.host_player),
    'guest_name', (select p.name from public.online_profiles p where p.player_id = p_room.guest_player),
    'seed', p_room.seed,
    'start_ms', floor(extract(epoch from p_room.started_at) * 1000)::bigint,
    'round', p_room.round,
    'server_ms', floor(extract(epoch from clock_timestamp()) * 1000)::bigint);
$$;

-- Host a room: a fresh 6-digit code (100000-999999), open. One room per device: its last one goes,
-- unless it is mid-race ('in a race': leave it first). Returns { ok, code, status }. Raises 'not
-- signed in', 'not linked', 'online closed' (the switch, online_settings), 'rate limited' (one room
-- per 2 seconds), 'in a race'.
create or replace function public.create_room()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me public.online_players;
  v_code text;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  v_me := public.online_me();
  if v_me.uid is null then
    raise exception 'not linked';
  end if;
  perform public.online_require_open();
  if exists (select 1 from public.rooms r where r.host_uid = v_me.uid and r.created_at > now() - interval '2 seconds') then
    raise exception 'rate limited';
  end if;
  if exists (select 1 from public.rooms r where v_me.uid in (r.host_uid, r.guest_uid) and r.status = 'playing') then
    raise exception 'in a race';
  end if;
  perform public.online_cleanup();
  perform public.online_unseat(v_me.uid);
  delete from public.rooms r where r.host_uid = v_me.uid; -- its abandoned or finished room too
  for i in 1 .. 20 loop
    v_code := (100000 + public.online_random(900000))::text;
    begin
      insert into public.rooms (code, host_uid, host_player) values (v_code, v_me.uid, v_me.player_id);
      return jsonb_build_object('ok', true, 'code', v_code, 'status', 'open');
    exception when unique_violation then
      null; -- that code is taken: draw another
    end;
  end loop;
  raise exception 'busy';
end;
$$;

-- Take the guest's seat of an open room by its code: { ok: true, code, status: 'asked', host_name };
-- the host is told ('guest', with the guest's online name) and accepts or declines. Every refusal is
-- the same { ok: false, error: 'no room' } (no such code, a seat taken, a room idle 15 minutes),
-- so a guess learns nothing, and counts as a failed join. The one exception is the player's own open
-- room (hosted by this device or another device of its player): { ok: false, error: 'own room' }, not
-- counted (plan 64, D2). Only the player's own devices can get that answer, and they know the code
-- already, so it tells a guesser nothing. Failed joins are capped before the code is even looked at
-- (an IP and the whole game are capped as well as a device, since a new anonymous device costs nothing):
-- { ok: false, error: 'rate limited' } past 5 failures from this device or 20 from its IP in 10
-- minutes, 'busy' past 200 in all in a minute. Seated joins are paced too (plan 39, 5.2b, AUD-136: each
-- one makes the server send to the room, so a colluding pair looping join and decline would send at
-- the speed of its calls): 'rate limited' past 10 from this device or 50 from its IP in 10 minutes. A
-- room idle 15 minutes is no room, housekeeping or not.
-- Raises 'not signed in', 'not linked', 'in a race' (checked first, so a racing device learns nothing),
-- 'online closed' (the switch; no try is spent). The seat taken, the host's live invite ends (4.1: its
-- friend is told).
create or replace function public.join_room(p_code text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c_device_fails constant int := 5;      -- failed joins per device in 10 minutes
  c_ip_fails     constant int := 20;     -- per IP bucket in 10 minutes (a school's wifi is one IP)
  c_all_fails    constant int := 200;    -- in all, per minute
  c_device_oks   constant int := 10;     -- seated joins per device in 10 minutes (5.2b, AUD-136)
  c_ip_oks       constant int := 50;     -- per IP bucket in 10 minutes
  v_uid uuid := auth.uid();
  v_me public.online_players;
  v_ip text;
  v_code text := replace(coalesce(p_code, ''), ' ', '');
  v_room public.rooms;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  v_me := public.online_me();
  if v_me.uid is null then
    raise exception 'not linked';
  end if;
  -- A device mid-race is told so before any code is looked at: it learns nothing and spends no try.
  if exists (select 1 from public.rooms r where v_uid in (r.host_uid, r.guest_uid) and r.status = 'playing') then
    raise exception 'in a race';
  end if;
  perform public.online_require_open(); -- before anything is counted
  v_ip := public.online_ip_hash();
  -- One join at a time per device and per IP, so parallel calls cannot all count under the cap.
  perform pg_advisory_xact_lock(hashtext('join:' || v_uid::text));
  if v_ip is not null then
    perform pg_advisory_xact_lock(hashtext('join:' || v_ip));
  end if;
  delete from public.join_attempts a where a.id in (
    select x.id from public.join_attempts x where x.at < now() - interval '1 hour' order by x.at limit 200);
  if (select count(*) from public.join_attempts a where not a.ok and a.at > now() - interval '1 minute') >= c_all_fails then
    return jsonb_build_object('ok', false, 'error', 'busy');
  end if;
  if (select count(*) from public.join_attempts a
       where not a.ok and a.uid = v_uid and a.at > now() - interval '10 minutes') >= c_device_fails
     or (v_ip is not null and (select count(*) from public.join_attempts a
       where not a.ok and a.ip_hash = v_ip and a.at > now() - interval '10 minutes') >= c_ip_fails)
     or (select count(*) from public.join_attempts a
       where a.ok and a.uid = v_uid and a.at > now() - interval '10 minutes') >= c_device_oks
     or (v_ip is not null and (select count(*) from public.join_attempts a
       where a.ok and a.ip_hash = v_ip and a.at > now() - interval '10 minutes') >= c_ip_oks) then
    return jsonb_build_object('ok', false, 'error', 'rate limited');
  end if;
  select * into v_room from public.rooms r
   where r.code = v_code and r.status = 'open' and r.updated_at > now() - interval '15 minutes'
     and r.host_uid <> v_uid and r.host_player <> v_me.player_id
   for update;
  if v_room.code is null then
    -- The player's own open room, which the query above leaves out: told apart, no try spent (plan 64, D2).
    if exists (select 1 from public.rooms r
                where r.code = v_code and r.status = 'open' and r.updated_at > now() - interval '15 minutes'
                  and (r.host_uid = v_uid or r.host_player = v_me.player_id)) then
      return jsonb_build_object('ok', false, 'error', 'own room');
    end if;
    insert into public.join_attempts (uid, ip_hash, ok) values (v_uid, v_ip, false);
    return jsonb_build_object('ok', false, 'error', 'no room');
  end if;
  insert into public.join_attempts (uid, ip_hash, ok) values (v_uid, v_ip, true);
  perform public.online_unseat(v_uid);
  update public.rooms r
     set guest_uid = v_uid, guest_player = v_me.player_id, status = 'asked', updated_at = now()
   where r.code = v_code;
  perform public.online_invites_end(v_room.host_uid); -- the seat is taken: the host's invite ends (4.1)
  perform realtime.send(
    jsonb_build_object('name', (select p.name from public.online_profiles p where p.player_id = v_me.player_id)),
    'guest', 'room:' || v_code, true);
  return jsonb_build_object('ok', true, 'code', v_code, 'status', 'asked',
    'host_name', (select p.name from public.online_profiles p where p.player_id = v_room.host_player));
end;
$$;

-- The host answers its waiting guest. Accept: { ok, code, status: 'ready' }. Decline: the guest is
-- told ('answer', accept false) on the old topic, and the room moves to a new code, open and empty:
-- { ok, code: <new>, status: 'open' }, so the declined device, which may stay on the old topic
-- until its token refreshes, reaches nobody (finding 19). Raises 'not signed in', 'no room' (not
-- this device's room), 'no guest' (nobody waiting), 'rate limited' (a decline within 2 seconds of the
-- code's minting, as create_room's: nobody can learn a new code and knock that fast, so only a loop
-- does; 5.2b, AUD-136).
create or replace function public.answer_guest(p_code text, p_accept boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_room public.rooms;
  v_code text;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  select * into v_room from public.rooms r where r.code = p_code and r.host_uid = v_uid for update;
  if v_room.code is null then
    raise exception 'no room';
  end if;
  if v_room.status <> 'asked' then
    raise exception 'no guest';
  end if;
  if not coalesce(p_accept, false) and v_room.created_at > now() - interval '2 seconds' then
    raise exception 'rate limited';
  end if;
  perform realtime.send(jsonb_build_object('accept', coalesce(p_accept, false)), 'answer', 'room:' || p_code, true);
  if coalesce(p_accept, false) then
    update public.rooms r set status = 'ready', updated_at = now() where r.code = p_code;
    return jsonb_build_object('ok', true, 'code', p_code, 'status', 'ready');
  end if;
  delete from public.rooms r where r.code = p_code;
  for i in 1 .. 20 loop
    v_code := (100000 + public.online_random(900000))::text;
    continue when v_code = p_code;
    begin
      insert into public.rooms (code, host_uid, host_player, source)
      values (v_code, v_room.host_uid, v_room.host_player, v_room.source);
      return jsonb_build_object('ok', true, 'code', v_code, 'status', 'open');
    exception when unique_violation then
      null; -- that code is taken: draw another
    end;
  end loop;
  raise exception 'busy';
end;
$$;

-- Leave a room (every exit path of the game calls it; leaving twice is fine). The room closes,
-- whichever seat leaves (a freed guest seat is never offered again under the same code: the host
-- makes a new room); mid-race the race is abandoned (no winner) and the room stays until
-- housekeeping, so the other device can read why. The other device is told ('left', with the seat).
-- Raises 'not signed in'.
create or replace function public.leave_room(p_code text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_room public.rooms;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  select * into v_room from public.rooms r where r.code = p_code and v_uid in (r.host_uid, r.guest_uid) for update;
  if v_room.code is null then
    return;
  end if;
  perform public.online_unseat(v_uid); -- tells the channel ('left')
end;
$$;

-- Move the room on. 'playing' (the host only, from 'ready' or after a race, 'finished'): the server
-- mints the race's seed and its GO time, 4 seconds from now (the countdown runs on server time),
-- counts the round and mints the race's row in matches (2.4a), which finish_match checks reports
-- against. 'finished' or 'abandoned' (either seated device, from 'playing'): a finished room leaves
-- its race to the reports; an abandoned one abandons it unless a seat has reported (that race waits for
-- the other report; housekeeping ends it 6 hours after GO). Both devices are told ('status', the room as
-- room_state shows it). Returns the room as room_state does. Raises 'not signed in', 'no room', 'not
-- host', 'bad status', 'online closed' (the switch: no new race, a rematch included), 'rate limited' (a
-- rematch within a minute of the last race's GO, or a race from this host device in any room within a
-- minute of its last race's GO: 5.2b, AUD-137, since leaving and creating a room again re-minted at will).
create or replace function public.set_room_status(p_code text, p_status text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c_lead constant interval := interval '4 seconds';   -- from 'playing' to GO
  c_rematch constant interval := interval '60 seconds'; -- from one race's GO to the next one's start
  v_uid uuid := auth.uid();
  v_room public.rooms;
  v_match bigint;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  select * into v_room from public.rooms r where r.code = p_code and v_uid in (r.host_uid, r.guest_uid) for update;
  if v_room.code is null then
    raise exception 'no room';
  end if;
  if p_status = 'playing' then
    if v_uid <> v_room.host_uid then
      raise exception 'not host';
    end if;
    if v_room.status not in ('ready', 'finished') or v_room.guest_uid is null then
      raise exception 'bad status';
    end if;
    perform public.online_require_open();
    if v_room.started_at > now() - c_rematch
       or exists (select 1 from public.matches m -- another room's: this room's own is the line above
                   where m.host_uid = v_uid and m.room_code <> v_room.code and m.started_at > now() - c_rematch) then
      raise exception 'rate limited'; -- no race ends that soon: a loop of starts would only mint rows
    end if;
    update public.rooms r
       set status = 'playing', seed = public.online_random(4294967296), started_at = now() + c_lead,
           round = r.round + 1, updated_at = now()
     where r.code = p_code
    returning * into v_room;
    insert into public.matches (room_code, round, seed, started_at, host_uid, guest_uid, host_player, guest_player)
    values (v_room.code, v_room.round, v_room.seed, v_room.started_at, v_room.host_uid, v_room.guest_uid,
            v_room.host_player, v_room.guest_player)
    returning id into v_match;
    update public.rooms r set match_id = v_match where r.code = p_code
    returning * into v_room;
  elsif p_status in ('finished', 'abandoned') then
    if v_room.status <> 'playing' then
      raise exception 'bad status';
    end if;
    update public.rooms r set status = p_status, updated_at = now() where r.code = p_code
    returning * into v_room;
    if p_status = 'abandoned' then
      update public.matches m set status = 'abandoned', finished_at = now()
       where m.id = v_room.match_id and m.status = 'playing' and m.host_report is null and m.guest_report is null;
    end if;
  else
    raise exception 'bad status';
  end if;
  perform realtime.send(public.online_room_json(v_room, null) - 'seat' - 'server_ms' - 'ok', 'status', 'room:' || p_code, true);
  return public.online_room_json(v_room, v_uid);
end;
$$;

-- The room as one of its two seated devices sees it: { ok, code, status, source, seat ('host' or
-- 'guest'), host_name, guest_name, seed, start_ms, round, server_ms }; a reload rejoins from it.
-- Raises 'not signed in', 'no room' (not seated there).
create or replace function public.room_state(p_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_room public.rooms;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  select * into v_room from public.rooms r where r.code = p_code and v_uid in (r.host_uid, r.guest_uid);
  if v_room.code is null then
    raise exception 'no room';
  end if;
  return public.online_room_json(v_room, v_uid);
end;
$$;

-- Raises 'online closed' while online play's switch is off (online_settings). Internal.
create or replace function public.online_require_open()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not coalesce((select s.open from public.online_settings s where s.id), true) then
    raise exception 'online closed';
  end if;
end;
$$;

-- Owner only (SQL editor): open (true) or close (false) online play. Returns the switch as set.
create or replace function public.admin_set_online_open(p_on boolean)
returns boolean
language sql
volatile
security definer
set search_path = ''
as $$
  update public.online_settings s set open = coalesce(p_on, true) where s.id returning s.open;
$$;

-- A seated device, paired or waiting (3.7), reports its race's end (plan 39, 2.4a). p_result is { slots, stats }:
-- slots are both seats' final numbers in seat order (host, guest) as this device saw them, each
-- { score, deaths, levelWins, finalFirst } (what raceOutcome reads); stats are its own numbers-only
-- telemetry (a key not in c_stat_keys, a non-number or a number out of range is dropped, never the
-- race). The race is the one this device sat in under that room code and round. The first report per
-- seat stands, and a resend answers the same. A report sooner than c_min_race_s after GO, or a score
-- over c_score_base + c_score_rate a second since GO, refuses the race (two devices could otherwise
-- invent one). Once both seats have reported, equal reports agree (the winner in raceOutcome's
-- order: score, deaths, level wins, the final line, else a draw) and different ones dispute. An
-- agreed race counts unless one player sat on both seats, the pair has c_pair_day counted races in
-- 24 hours, or either player has c_player_day; a counted race goes on the 🏅 board
-- (online_count_race, 2.4b; since plan 61 not on 🏆). A waiting device's report is taken like a paired one's (3.7, item 61:
-- pairing guards only what a stolen id would show of other people); each seat's trust is kept with
-- its report (host_trusted, guest_trusted), and only a race with both paired makes two players
-- eligible to be friends. Returns { ok: true, status, counted }. Raises 'not signed in', 'not
-- linked', 'no match' (this device sat in no race of that code and round, or has moved to another
-- player since), 'bad result'.
create or replace function public.finish_match(p_code text, p_round int, p_result jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c_min_race_s constant int := 180;    -- no race is shorter: the fastest course is about 360 s (Michael, 21 Nov: half of it)
  c_score_base constant int := 200;    -- a score may be at most c_score_base + c_score_rate per second since GO
  c_score_rate constant int := 4;
  c_pair_day   constant int := 10;     -- counted races per pair of players in 24 hours
  c_player_day constant int := 20;     -- counted races per player in 24 hours
  c_stat_keys  constant text[] := array['sent', 'received', 'lost', 'bad', 'stale', 'verifies', 'rejoins',
                                        'retries', 'tracks', 'rttMs', 'rttMinMs', 'pauses', 'pausedMs'];
  v_uid uuid := auth.uid();
  v_me public.online_players;
  v_m public.matches;
  v_host boolean;
  v_slots jsonb := '[]'::jsonb;
  v_stats jsonb;
  v_secs numeric;
  s jsonb;
  a jsonb;
  b jsonb;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  v_me := public.online_me();
  if v_me.uid is null then
    raise exception 'not linked';
  end if;
  select * into v_m from public.matches m
   where m.room_code = p_code and m.round = p_round and v_uid in (m.host_uid, m.guest_uid)
   order by m.id desc limit 1;
  if v_m.id is null then
    raise exception 'no match';
  end if;
  -- The two players' locks, as fold_player takes them, before the race's row, so a merge and a report
  -- wait for each other in one order, and the caps' counts below run one at a time per player. The
  -- boards' part (online_count_race) then takes only 'board:scores', as submit_score does last.
  perform pg_advisory_xact_lock(hashtext(least(v_m.host_player, v_m.guest_player)));
  perform pg_advisory_xact_lock(hashtext(greatest(v_m.host_player, v_m.guest_player)));
  select * into v_m from public.matches m where m.id = v_m.id for update;
  v_me := public.online_me(); -- again: a merge that ran while this call waited for the locks moved it
  v_host := v_m.host_uid = v_uid;
  if v_me.player_id is distinct from public.resolve_player(case when v_host then v_m.host_player else v_m.guest_player end) then
    raise exception 'no match';
  end if;

  if p_result is null or jsonb_typeof(p_result) <> 'object'
     or exists (select 1 from jsonb_object_keys(p_result) x where x not in ('slots', 'stats'))
     or jsonb_typeof(p_result -> 'slots') is distinct from 'array' or jsonb_array_length(p_result -> 'slots') <> 2 then
    raise exception 'bad result';
  end if;
  for s in select e.value from jsonb_array_elements(p_result -> 'slots') with ordinality e(value, o) order by e.o loop
    if jsonb_typeof(s) is distinct from 'object' or (select count(*) from jsonb_object_keys(s)) <> 4
       or jsonb_typeof(s -> 'score') is distinct from 'number' or (s ->> 'score') !~ '^[0-9]{1,4}$' or (s ->> 'score')::int > 1000
       or jsonb_typeof(s -> 'deaths') is distinct from 'number' or (s ->> 'deaths') !~ '^[0-9]{1,4}$'
       or jsonb_typeof(s -> 'levelWins') is distinct from 'number' or (s ->> 'levelWins') !~ '^[0-9]{1,2}$'
       or jsonb_typeof(s -> 'finalFirst') is distinct from 'boolean' then
      raise exception 'bad result';
    end if;
    v_slots := v_slots || jsonb_build_array(jsonb_build_object(
      'score', (s ->> 'score')::int, 'deaths', (s ->> 'deaths')::int,
      'levelWins', (s ->> 'levelWins')::int, 'finalFirst', (s ->> 'finalFirst')::boolean));
  end loop;
  if jsonb_typeof(p_result -> 'stats') = 'object' and length((p_result -> 'stats')::text) <= 1024 then
    select jsonb_object_agg(e.key, (e.value #>> '{}')::bigint) into v_stats
      from jsonb_each(p_result -> 'stats') e
     where e.key = any(c_stat_keys) and jsonb_typeof(e.value) = 'number' and (e.value #>> '{}') ~ '^[0-9]{1,9}$';
  end if;

  if v_m.status = 'playing' and (case when v_host then v_m.host_report else v_m.guest_report end) is null then
    v_secs := extract(epoch from (now() - v_m.started_at));
    if v_secs < c_min_race_s
       or (v_slots -> 0 ->> 'score')::int > c_score_base + c_score_rate * v_secs
       or (v_slots -> 1 ->> 'score')::int > c_score_base + c_score_rate * v_secs then
      v_m.status := 'refused';
    end if;
    if v_host then -- this device's trust as it reports, read after the locks (3.7)
      v_m.host_report := v_slots;
      v_m.host_stats := v_stats;
      v_m.host_trusted := v_me.trusted;
    else
      v_m.guest_report := v_slots;
      v_m.guest_stats := v_stats;
      v_m.guest_trusted := v_me.trusted;
    end if;
    if v_m.status = 'playing' and v_m.host_report is not null and v_m.guest_report is not null then
      if v_m.host_report = v_m.guest_report then
        a := v_m.host_report -> 0;
        b := v_m.host_report -> 1;
        v_m.status := 'agreed';
        v_m.decided_by := case when (a ->> 'score')::int <> (b ->> 'score')::int then 'score'
                               when (a ->> 'deaths')::int <> (b ->> 'deaths')::int then 'deaths'
                               when (a ->> 'levelWins')::int <> (b ->> 'levelWins')::int then 'levelWins'
                               when (a ->> 'finalFirst')::boolean <> (b ->> 'finalFirst')::boolean then 'finalFirst'
                               else 'draw' end;
        v_m.winner_seat := case v_m.decided_by
          when 'score' then case when (a ->> 'score')::int > (b ->> 'score')::int then 'host' else 'guest' end
          when 'deaths' then case when (a ->> 'deaths')::int < (b ->> 'deaths')::int then 'host' else 'guest' end
          when 'levelWins' then case when (a ->> 'levelWins')::int > (b ->> 'levelWins')::int then 'host' else 'guest' end
          when 'finalFirst' then case when (a ->> 'finalFirst')::boolean then 'host' else 'guest' end
        end;
        v_m.counted := public.resolve_player(v_m.host_player) <> public.resolve_player(v_m.guest_player)
          and (select count(*) from public.matches x
                where x.counted and x.finished_at > now() - interval '24 hours'
                  and least(x.host_player, x.guest_player) = least(v_m.host_player, v_m.guest_player)
                  and greatest(x.host_player, x.guest_player) = greatest(v_m.host_player, v_m.guest_player)) < c_pair_day
          and (select count(*) from public.matches x
                where x.counted and x.finished_at > now() - interval '24 hours'
                  and v_m.host_player in (x.host_player, x.guest_player)) < c_player_day
          and (select count(*) from public.matches x
                where x.counted and x.finished_at > now() - interval '24 hours'
                  and v_m.guest_player in (x.host_player, x.guest_player)) < c_player_day;
      else
        v_m.status := 'disputed';
      end if;
    end if;
    if v_m.status <> 'playing' then
      v_m.finished_at := now();
    end if;
    update public.matches m
       set status = v_m.status, host_report = v_m.host_report, guest_report = v_m.guest_report,
           host_stats = v_m.host_stats, guest_stats = v_m.guest_stats, winner_seat = v_m.winner_seat,
           decided_by = v_m.decided_by, counted = v_m.counted, finished_at = v_m.finished_at,
           host_trusted = v_m.host_trusted, guest_trusted = v_m.guest_trusted
     where m.id = v_m.id;
    if v_m.counted then
      perform public.online_count_race(v_m.id);
    end if;
  end if;
  return jsonb_build_object('ok', true, 'status', v_m.status, 'counted', v_m.counted);
end;
$$;

-- A counted online race on the 🏅 board (plan 39, 2.4b), once: for each racer, in player id order (as
-- submit_tournament locks its rows), the 🏅 row (gold to the winner and silver to the loser, Michael's
-- call of 21 Nov; neither on a draw; an event and the best race score) and a race run the server
-- writes from the agreed numbers at the race's last level, kept for review (hold_run can hold it; a
-- row a device wrote first under that run id is replaced). Nothing goes to 🏆 (plan 61, Michael's
-- call of 1 Dec, reversing plan 39's 42(c)): a race respawns a racer after a crash, so its score is
-- no singleplayer run; board_post refuses a post that race run explains. No tournament receipt and no
-- matchup: online pairings stay off the public rival line. The 🏅 name: the board's, else the one
-- shown online, else 'Player'. Internal: finish_match.
create or replace function public.online_count_race(p_id bigint)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c_race_level constant int := 7;      -- a race ends on the last level (TUNING.levels.lastLevel)
  m public.matches;
  r record;
begin
  select * into m from public.matches x where x.id = p_id and x.counted;
  if m.id is null then
    return;
  end if;
  for r in
    select x.seat, x.pid, (m.host_report -> x.i ->> 'score')::int as score, coalesce(m.winner_seat = x.seat, false) as won,
           coalesce((select sc.name from public.scores sc where sc.player_id = x.pid order by sc.updated_at desc limit 1),
                    (select p.name from public.online_profiles p where p.player_id = x.pid)) as name,
           'match' || lpad(m.id::text, 16, '0') || left(x.seat, 1) as run_id
      from (values ('host', public.resolve_player(m.host_player), 0),
                   ('guest', public.resolve_player(m.guest_player), 1)) x(seat, pid, i)
     order by x.pid
  loop
    perform public.touch_player(r.pid);
    insert into public.tournament_stats (player_id, name, best_score, gold, silver, bronze, events, updated_at)
    values (r.pid, coalesce(r.name, 'Player'), r.score,
            case when r.won then 1 else 0 end,
            case when m.winner_seat is not null and not r.won then 1 else 0 end,
            0, 1, now())
    on conflict (player_id) do update
      set name       = excluded.name,
          best_score = greatest(public.tournament_stats.best_score, excluded.best_score),
          gold       = public.tournament_stats.gold + excluded.gold,
          silver     = public.tournament_stats.silver + excluded.silver,
          events     = public.tournament_stats.events + 1,
          updated_at = now();
    insert into public.run_log (player_id, run_id, session, mode, day, stub, score, level, toilet, won, started_at,
                                ended_at, length_ms, paused_ms, clock_offset_ms, version, data)
    values (r.pid, r.run_id, 'online-race', 'race', null, false, r.score, c_race_level, false, r.won, m.started_at,
            m.finished_at, least(greatest(floor(extract(epoch from (m.finished_at - m.started_at)) * 1000), 0), 86400000)::int,
            null, 0, 'server', '{}'::jsonb)
    on conflict (player_id, run_id) do update -- a row a device wrote first under this id is replaced
      set session = excluded.session, mode = excluded.mode, day = null, trial = null, trial_rev = null, stub = false,
          score = excluded.score,
          level = excluded.level, toilet = false, won = excluded.won, started_at = excluded.started_at,
          ended_at = excluded.ended_at, length_ms = excluded.length_ms, paused_ms = null, clock_offset_ms = 0,
          version = excluded.version, data = excluded.data, received_at = now(), held = false, held_at = null
      where public.run_log.version <> 'server';
  end loop;
end;
$$;

-- The name online play shows for a player: their online name, else their board name, else 'Player'.
-- Internal: online_races, friend_list.
create or replace function public.online_shown_name(p_player text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.name from public.online_profiles p where p.player_id = p_player),
                  (select s.name from public.scores s where s.player_id = p_player order by s.updated_at desc limit 1),
                  'Player');
$$;
revoke execute on function public.online_shown_name(text) from public, anon, authenticated;

-- A player's agreed online races against another player, as they saw them: the opponent's (resolved)
-- id and shown name (online, else the board's), won (null: a draw), both scores, when. A race whose two
-- ids are now one player (a merge), a hidden opponent (plan 30), and an opponent blocked either way
-- (3.1) are left out. Only races stored under the player's own id: a merge leaves a side that lost
-- trust behind (fold_player). A race with a waiting seat counts here as any other (3.7, item 61): it
-- is the player's race, shown only to a paired device. Internal: online_history.
create or replace function public.online_races(p_player text)
returns table (opp text, oname text, won boolean, mine int, theirs int, at timestamptz, mid bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select x.opp,
         public.online_shown_name(x.opp),
         case when x.winner_seat is null then null else x.winner_seat = x.my_seat end,
         (x.host_report -> (case when x.my_seat = 'host' then 0 else 1 end) ->> 'score')::int,
         (x.host_report -> (case when x.my_seat = 'host' then 1 else 0 end) ->> 'score')::int,
         x.finished_at, x.id
    from (
      select m.*, case when m.host_player = p_player then 'host' else 'guest' end as my_seat,
             public.resolve_player(case when m.host_player = p_player then m.guest_player else m.host_player end) as opp
        from public.matches m
       where m.status = 'agreed' and p_player in (m.host_player, m.guest_player)
    ) x
   where x.opp <> p_player and not public.player_hidden(x.opp)
     and not exists (select 1 from public.blocks b
                      where (b.blocker = p_player and b.blocked = x.opp) or (b.blocker = x.opp and b.blocked = p_player));
$$;

-- The owner's online races (plan 39, 2.4a), for a trusted device of the player: { rival, recent }.
-- rival: the player they lost to most online (then met most), { name, meetings, losses }, or null;
-- recent: their last c_recent agreed races, newest first, { name, won, mine, theirs, at } (won null:
-- a draw; at in ms). Online pairings are private (Design rules): the public profile's rival line
-- (player_stats) counts split-screen races only. No ids: the rival and each recent race carry the
-- opponent's peer handle (3.1: what send_friend_request and block_user take). Raises 'not signed in',
-- 'not linked', 'not trusted' (a pending device, M1).
create or replace function public.online_history()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c_recent constant int := 10;
  v_me public.online_players;
  v_rival jsonb;
  v_recent jsonb;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  v_me := public.online_me();
  if v_me.uid is null then
    raise exception 'not linked';
  end if;
  if not v_me.trusted then
    raise exception 'not trusted';
  end if;
  select jsonb_build_object('name', y.oname, 'meetings', y.meetings, 'losses', y.losses,
                            'peer', public.online_peer_shown(v_me.player_id, y.opp)) into v_rival
    from (
      select r.opp, min(r.oname) as oname, count(*)::int as meetings, count(*) filter (where r.won = false)::int as losses
        from public.online_races(v_me.player_id) r
       group by r.opp
    ) y
   order by y.losses desc, y.meetings desc, y.oname asc
   limit 1;
  select coalesce(jsonb_agg(jsonb_build_object('name', z.oname, 'peer', public.online_peer_shown(v_me.player_id, z.opp),
                                               'won', z.won, 'mine', z.mine, 'theirs', z.theirs,
                                               'at', floor(extract(epoch from z.at) * 1000)::bigint)
                            order by z.at desc, z.mid desc), '[]'::jsonb) into v_recent
    from (select r.* from public.online_races(v_me.player_id) r order by r.at desc, r.mid desc limit c_recent) z;
  return jsonb_build_object('rival', v_rival, 'recent', v_recent);
end;
$$;

-- Friends (plan 39, 3.1). Only between players who raced (friend_eligible); no search, no lists of
-- strangers (the Safety rules): a device names another player only by the peer handle its own lists
-- gave it (friend_list, online_history). Every function is for a trusted device (M1 rule 2: friends
-- are private) and keyed on resolved player ids.

-- The caller's link, for a function only a trusted device may call. Raises 'not signed in', 'not
-- linked', 'not trusted'. Internal.
create or replace function public.online_trusted_me()
returns public.online_players
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me public.online_players;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  v_me := public.online_me();
  if v_me.uid is null then
    raise exception 'not linked';
  end if;
  if not v_me.trusted then
    raise exception 'not trusted';
  end if;
  return v_me;
end;
$$;
revoke execute on function public.online_trusted_me() from public, anon, authenticated;

-- The start of every friend function that takes a peer handle: the caller (a trusted device), the
-- player the handle names (online_peer_find; null when none), and both players' locks, taken as
-- fold_player takes them, so a merge and a friend call wait for each other in one order. The link is
-- read again under the locks: a merge that ran meanwhile moved it, and the handle then names nobody.
-- Raises as online_trusted_me, and 'bad peer'. Internal.
create or replace function public.online_friend_start(p_peer text, out me text, out other text)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me public.online_players := public.online_trusted_me();
begin
  if p_peer is null or p_peer !~ '^[0-9a-f]{32}$' then
    raise exception 'bad peer';
  end if;
  me := v_me.player_id;
  other := public.online_peer_find(me, p_peer);
  if other is null then
    return;
  end if;
  perform pg_advisory_xact_lock(hashtext(least(me, other)));
  perform pg_advisory_xact_lock(hashtext(greatest(me, other)));
  v_me := public.online_me();
  if v_me.uid is null or not v_me.trusted or v_me.player_id <> me then
    other := null;
  end if;
end;
$$;
revoke execute on function public.online_friend_start(text) from public, anon, authenticated;

-- The player's friends, asks and blocks: { friends: [{ peer, name, since }], incoming: [{ peer, name,
-- at }], outgoing: [{ peer, name, at }], blocked: [{ peer, name }] } (times in ms; friends and blocks by
-- name, asks newest first). A hidden player (plan 30) and an id a merge folded away are left out (a
-- block of one stays listed while it is not folded away). No ids.
create or replace function public.friend_list()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_id text := (public.online_trusted_me()).player_id;
  v_rows jsonb;
  v_blocked jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('peer', public.online_peer(v_id, x.other), 'name', public.online_shown_name(x.other),
                                               'status', x.status, 'mine', x.asker = v_id,
                                               'at', floor(extract(epoch from x.created_at) * 1000)::bigint,
                                               'since', floor(extract(epoch from x.accepted_at) * 1000)::bigint)), '[]'::jsonb)
    into v_rows
    from (select case when f.a_player = v_id then f.b_player else f.a_player end as other, f.*
            from public.friendships f where v_id in (f.a_player, f.b_player)) x
   where public.resolve_player(x.other) = x.other and not public.player_hidden(x.other);
  select coalesce(jsonb_agg(jsonb_build_object('peer', y.peer, 'name', y.name) order by lower(y.name), y.peer), '[]'::jsonb)
    into v_blocked
    from (select public.online_peer(v_id, b.blocked) as peer, public.online_shown_name(b.blocked) as name
            from public.blocks b where b.blocker = v_id and public.resolve_player(b.blocked) = b.blocked) y;
  return jsonb_build_object(
    'friends', coalesce((select jsonb_agg(jsonb_build_object('peer', r ->> 'peer', 'name', r ->> 'name', 'since', (r ->> 'since')::bigint)
                                          order by lower(r ->> 'name'), r ->> 'peer')
                           from jsonb_array_elements(v_rows) r where r ->> 'status' = 'accepted'), '[]'::jsonb),
    'incoming', coalesce((select jsonb_agg(jsonb_build_object('peer', r ->> 'peer', 'name', r ->> 'name', 'at', (r ->> 'at')::bigint)
                                           order by (r ->> 'at')::bigint desc, r ->> 'peer')
                            from jsonb_array_elements(v_rows) r where r ->> 'status' = 'pending' and not (r ->> 'mine')::boolean), '[]'::jsonb),
    'outgoing', coalesce((select jsonb_agg(jsonb_build_object('peer', r ->> 'peer', 'name', r ->> 'name', 'at', (r ->> 'at')::bigint)
                                           order by (r ->> 'at')::bigint desc, r ->> 'peer')
                            from jsonb_array_elements(v_rows) r where r ->> 'status' = 'pending' and (r ->> 'mine')::boolean), '[]'::jsonb),
    'blocked', v_blocked);
end;
$$;

-- Ask a player raced to be friends, by the peer handle a list gave: { ok: true, status: 'pending' } (asked,
-- or asked already), { ok: true, status: 'accepted' } (already friends, or they had asked: both want it),
-- { ok: false, error: 'not eligible' } (the handle names nobody this player raced, or a block either way,
-- or a hidden player: never which), { ok: false, error: 'rate limited' } (c_asks_day asks in 24 hours,
-- or c_pair_week to one player in 7 days; taking an ask back gives none back).
create or replace function public.send_friend_request(p_peer text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c_asks_day  constant int := 20;  -- asks a player sends in 24 hours
  c_pair_week constant int := 3;   -- asks to one player in 7 days: a decline, and two more tries
  s record;
  v_a text;
  v_b text;
  v_f public.friendships;
begin
  select * into s from public.online_friend_start(p_peer);
  if s.other is null or not public.friend_eligible(s.me, s.other) then
    return jsonb_build_object('ok', false, 'error', 'not eligible');
  end if;
  v_a := least(s.me, s.other);
  v_b := greatest(s.me, s.other);
  select * into v_f from public.friendships f where f.a_player = v_a and f.b_player = v_b for update;
  if v_f.a_player is not null then
    if v_f.status = 'pending' and v_f.asker <> s.me then
      update public.friendships f set status = 'accepted', accepted_at = now() where f.a_player = v_a and f.b_player = v_b;
      return jsonb_build_object('ok', true, 'status', 'accepted');
    end if;
    return jsonb_build_object('ok', true, 'status', v_f.status);
  end if;
  if (select count(*) from public.friend_asks k where k.player_id = s.me and k.at > now() - interval '1 day') >= c_asks_day
     or (select count(*) from public.friend_asks k
          where k.player_id = s.me and k.other_id = s.other and k.at > now() - interval '7 days') >= c_pair_week then
    return jsonb_build_object('ok', false, 'error', 'rate limited');
  end if;
  insert into public.friend_asks (player_id, other_id) values (s.me, s.other);
  insert into public.friendships (a_player, b_player, asker) values (v_a, v_b, s.me);
  return jsonb_build_object('ok', true, 'status', 'pending');
end;
$$;

-- Answer an ask the other player sent: { ok: true, status: 'accepted' | 'declined' } (a decline
-- deletes it; they may ask again, within send_friend_request's caps), or { ok: false, error: 'no
-- request' } (none waits from them: taken back, answered, or the handle names nobody).
create or replace function public.respond_friend_request(p_peer text, p_accept boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  s record;
begin
  select * into s from public.online_friend_start(p_peer);
  if s.other is not null and coalesce(p_accept, false) then
    update public.friendships f set status = 'accepted', accepted_at = now()
     where f.a_player = least(s.me, s.other) and f.b_player = greatest(s.me, s.other) and f.status = 'pending' and f.asker = s.other;
    if found then
      return jsonb_build_object('ok', true, 'status', 'accepted');
    end if;
  elsif s.other is not null then
    delete from public.friendships f
     where f.a_player = least(s.me, s.other) and f.b_player = greatest(s.me, s.other) and f.status = 'pending' and f.asker = s.other;
    if found then
      return jsonb_build_object('ok', true, 'status', 'declined');
    end if;
  end if;
  return jsonb_build_object('ok', false, 'error', 'no request');
end;
$$;

-- End a friendship, take back an ask, or turn one down: { ok: true }, also when there was nothing (a
-- stale handle). The race stays, so either may ask again.
create or replace function public.remove_friend(p_peer text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  s record;
begin
  select * into s from public.online_friend_start(p_peer);
  if s.other is not null then
    delete from public.friendships f where f.a_player = least(s.me, s.other) and f.b_player = greatest(s.me, s.other);
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- Block a player raced, befriended or asked by: any friendship or ask between the two goes, neither may
-- ask the other, and their races leave both players' recent races and rival lines (online_races).
-- { ok: true } (also when already blocked), or { ok: false, error: 'no peer' } (the handle names
-- nobody this player knows).
create or replace function public.block_user(p_peer text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  s record;
begin
  select * into s from public.online_friend_start(p_peer);
  if s.other is null then
    return jsonb_build_object('ok', false, 'error', 'no peer');
  end if;
  insert into public.blocks (blocker, blocked) values (s.me, s.other) on conflict (blocker, blocked) do nothing;
  delete from public.friendships f where f.a_player = least(s.me, s.other) and f.b_player = greatest(s.me, s.other);
  return jsonb_build_object('ok', true);
end;
$$;

-- Lift this player's own block (the other's block of them, if any, stands): { ok: true }, also when
-- there was none.
create or replace function public.unblock_user(p_peer text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  s record;
begin
  select * into s from public.online_friend_start(p_peer);
  if s.other is not null then
    delete from public.blocks b where b.blocker = s.me and b.blocked = s.other;
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- Friend codes (plan 74, D8 (a); the table's note says how they are kept). A code is a way to ask
-- without having raced, so it reaches only a player who handed it out, and every refusal a guess could
-- learn from is the same 'no code'.

-- How a friend code is stored: the pepper's hash of it, so a copy of the table cannot be turned back
-- into codes by trying all 900,000. Internal.
create or replace function public.online_friend_code_hash(p_code text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select encode(sha256(convert_to(s.pepper || ':friend-code:' || p_code, 'UTF8')), 'hex')
    from public.online_secret s where s.id = 1;
$$;
revoke execute on function public.online_friend_code_hash(text) from public, anon, authenticated;

-- A trusted device's friend code for its player: { ok: true, code, expires_ms, server_ms } (six digits,
-- 100000-999999; times in ms), live c_live and 5 requests (redeem_friend_code's c_uses). The player's last
-- code ends with it. Only the hash is kept, so a code is minted again, never shown again.
-- { ok: false, error: 'rate limited' } past c_mints in an hour for the player (whichever device asks);
-- 'busy' when c_draws draws all hit a code held (as create_room), or a merge moved this device during
-- the call (ask again). Raises 'not signed in', 'not linked', 'not trusted'.
create or replace function public.mint_friend_code()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c_live  constant interval := interval '15 minutes';
  c_mints constant int := 10;  -- codes a player mints in an hour
  c_draws constant int := 20;
  v_me public.online_players := public.online_trusted_me();
  v_code text;
  v_exp timestamptz := now() + c_live;
begin
  -- The player's lock, as fold_player takes it: a merge and a mint wait for each other, and two of the
  -- player's devices minting at once can neither both pass the cap nor leave two live codes.
  perform pg_advisory_xact_lock(hashtext(v_me.player_id));
  if (public.online_trusted_me()).player_id <> v_me.player_id then
    return jsonb_build_object('ok', false, 'error', 'busy');
  end if;
  if (select count(*) from public.friend_codes c
       where c.player_id = v_me.player_id and c.made_at > now() - interval '1 hour') >= c_mints then
    return jsonb_build_object('ok', false, 'error', 'rate limited');
  end if;
  perform public.online_cleanup();
  update public.friend_codes c set expires_at = now() where c.player_id = v_me.player_id and c.expires_at > now();
  for i in 1 .. c_draws loop
    v_code := (100000 + public.online_random(900000))::text;
    begin
      insert into public.friend_codes (player_id, code_hash, expires_at)
      values (v_me.player_id, public.online_friend_code_hash(v_code), v_exp);
      return jsonb_build_object('ok', true, 'code', v_code,
        'expires_ms', floor(extract(epoch from v_exp) * 1000)::bigint,
        'server_ms', floor(extract(epoch from clock_timestamp()) * 1000)::bigint);
    exception when unique_violation then
      null; -- a code held (live or within its hour): draw another
    end;
  end loop;
  return jsonb_build_object('ok', false, 'error', 'busy');
end;
$$;

-- Redeem another player's friend code: a friend request to its owner, as send_friend_request files one
-- but with no race needed; the owner accepts or declines it as any other (respond_friend_request, by
-- the handle friend_list gives). With the owner's shown name: { ok: true, status: 'pending', name }
-- (asked, or asked already), 'accepted' (the owner had asked this player: both want it), 'already'
-- (friends already). Only a request filed or completed uses the code. { ok: false, error: 'no code' }
-- for every code that names nobody this player may ask, never saying which: none, expired, used up,
-- their own, a block either way, either player hidden (plan 30) or merged away. 'bad code' when p_code
-- is not six digits with no leading zero (spaces ignored), which costs no try. Failed redeems are
-- capped before the code is looked at, in their own table (friend_code_attempts: room joins and
-- redeems never hold each other back): 'rate limited' past c_device_fails from this device or
-- c_ip_fails from its IP in 10 minutes, 'busy' past c_all_fails in all in a minute. A filed request is
-- an ask (friend_asks) under send_friend_request's caps: 'rate limited' past them, the code unused.
-- Raises 'not signed in', 'not linked', 'not trusted'.
create or replace function public.redeem_friend_code(p_code text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c_device_fails constant int := 5;    -- failed redeems per device in 10 minutes
  c_ip_fails     constant int := 20;   -- per IP bucket in 10 minutes
  c_all_fails    constant int := 200;  -- in all, per minute
  c_uses         constant int := 5;    -- requests one code files
  c_asks_day     constant int := 20;   -- send_friend_request's caps
  c_pair_week    constant int := 3;
  v_me public.online_players := public.online_trusted_me();
  v_code text := replace(coalesce(p_code, ''), ' ', '');
  v_ip text;
  v_hash text;
  v_owner text;
  v_c public.friend_codes;
  v_f public.friendships;
  v_a text;
  v_b text;
begin
  if v_code !~ '^[1-9][0-9]{5}$' then
    return jsonb_build_object('ok', false, 'error', 'bad code');
  end if;
  v_ip := public.online_ip_hash();
  -- One redeem at a time per device and per IP, so parallel calls cannot all count under the cap.
  perform pg_advisory_xact_lock(hashtext('friend-code:' || v_me.uid::text));
  if v_ip is not null then
    perform pg_advisory_xact_lock(hashtext('friend-code:' || v_ip));
  end if;
  delete from public.friend_code_attempts a where a.id in (
    select x.id from public.friend_code_attempts x where x.at < now() - interval '1 hour' order by x.at limit 200);
  if (select count(*) from public.friend_code_attempts a where not a.ok and a.at > now() - interval '1 minute') >= c_all_fails then
    return jsonb_build_object('ok', false, 'error', 'busy');
  end if;
  if (select count(*) from public.friend_code_attempts a
       where not a.ok and a.uid = v_me.uid and a.at > now() - interval '10 minutes') >= c_device_fails
     or (v_ip is not null and (select count(*) from public.friend_code_attempts a
       where not a.ok and a.ip_hash = v_ip and a.at > now() - interval '10 minutes') >= c_ip_fails) then
    return jsonb_build_object('ok', false, 'error', 'rate limited');
  end if;
  v_hash := public.online_friend_code_hash(v_code);
  select c.player_id into v_owner from public.friend_codes c
   where c.code_hash = v_hash and c.expires_at > now() and c.uses < c_uses;
  if v_owner is not null and v_owner <> v_me.player_id then
    -- Both players' locks in fold_player's order, then all of it read again under them: a merge that
    -- ran meanwhile moved this device or dropped the code.
    perform pg_advisory_xact_lock(hashtext(least(v_me.player_id, v_owner)));
    perform pg_advisory_xact_lock(hashtext(greatest(v_me.player_id, v_owner)));
    select * into v_c from public.friend_codes c
     where c.code_hash = v_hash and c.player_id = v_owner and c.expires_at > now() and c.uses < c_uses
     for update;
    if v_c.id is null
       or (public.online_trusted_me()).player_id <> v_me.player_id
       or public.resolve_player(v_owner) <> v_owner
       or public.player_hidden(v_owner) or public.player_hidden(v_me.player_id)
       or exists (select 1 from public.blocks b
                   where (b.blocker = v_me.player_id and b.blocked = v_owner)
                      or (b.blocker = v_owner and b.blocked = v_me.player_id)) then
      v_owner := null;
    end if;
  else
    v_owner := null;
  end if;
  if v_owner is null then
    insert into public.friend_code_attempts (uid, ip_hash, ok) values (v_me.uid, v_ip, false);
    return jsonb_build_object('ok', false, 'error', 'no code');
  end if;
  insert into public.friend_code_attempts (uid, ip_hash, ok) values (v_me.uid, v_ip, true);
  v_a := least(v_me.player_id, v_owner);
  v_b := greatest(v_me.player_id, v_owner);
  select * into v_f from public.friendships f where f.a_player = v_a and f.b_player = v_b for update;
  if v_f.a_player is not null then
    if v_f.status = 'accepted' then
      return jsonb_build_object('ok', true, 'status', 'already', 'name', public.online_shown_name(v_owner));
    end if;
    if v_f.asker = v_me.player_id then
      return jsonb_build_object('ok', true, 'status', 'pending', 'name', public.online_shown_name(v_owner));
    end if;
    update public.friendships f set status = 'accepted', accepted_at = now() where f.a_player = v_a and f.b_player = v_b;
    update public.friend_codes c set uses = c.uses + 1 where c.id = v_c.id;
    return jsonb_build_object('ok', true, 'status', 'accepted', 'name', public.online_shown_name(v_owner));
  end if;
  if (select count(*) from public.friend_asks k where k.player_id = v_me.player_id and k.at > now() - interval '1 day') >= c_asks_day
     or (select count(*) from public.friend_asks k
          where k.player_id = v_me.player_id and k.other_id = v_owner and k.at > now() - interval '7 days') >= c_pair_week then
    return jsonb_build_object('ok', false, 'error', 'rate limited');
  end if;
  insert into public.friend_asks (player_id, other_id) values (v_me.player_id, v_owner);
  insert into public.friendships (a_player, b_player, asker) values (v_a, v_b, v_me.player_id);
  update public.friend_codes c set uses = c.uses + 1 where c.id = v_c.id;
  return jsonb_build_object('ok', true, 'status', 'pending', 'name', public.online_shown_name(v_owner));
end;
$$;

-- A merge's friend data (fold_player, 3.1), following trust as races do (item 33a): when the merged
-- side lost trust (p_lost = p_merge), its friendships, asks and blocks stay under its id, which no list
-- shows, so a made-up player merged with a stolen id brings the owner no stranger's friendship and no
-- block of the owner's friends; when the kept side lost it, the two sides swap (the trusted side's come
-- to the kept id, the other's stay under the merged one); when nobody lost it, all of it moves. Moved
-- rows merge: a friendship beats an ask, and asks crossed between the two sides (one asked a player
-- who had asked the other) become a friendship. Between the two ids nothing stays: they are one player.
-- A block that lands on a friendship ends it. Friend codes (plan 74) do not move: the merged player's
-- go, and the kept player's when the kept side lost trust (as fold_player drops pairing codes), so no
-- code minted on a side that lost trust files a request. Internal: fold_player, which holds both
-- players' locks.
create or replace function public.online_fold_friends(p_keep text, p_merge text, p_lost text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_swap boolean := p_lost is not distinct from p_keep;
  v_rows jsonb;
  r record;
  v_a text;
  v_b text;
  v_asker text;
begin
  delete from public.friend_codes c where c.player_id = p_merge or c.player_id = p_lost; -- plan 74
  delete from public.friendships f where f.a_player = least(p_keep, p_merge) and f.b_player = greatest(p_keep, p_merge);
  delete from public.blocks b where (b.blocker, b.blocked) in ((p_keep, p_merge), (p_merge, p_keep));
  if p_lost = p_merge then
    return;
  end if;
  with d as (
    delete from public.friendships f where f.a_player in (p_keep, p_merge) or f.b_player in (p_keep, p_merge) returning f.*
  ) select coalesce(jsonb_agg(to_jsonb(d)), '[]'::jsonb) into v_rows from d;
  for r in select * from jsonb_to_recordset(v_rows)
             as x(a_player text, b_player text, asker text, status text, created_at timestamptz, accepted_at timestamptz) loop
    v_a := case when r.a_player = p_merge then p_keep when v_swap and r.a_player = p_keep then p_merge else r.a_player end;
    v_b := case when r.b_player = p_merge then p_keep when v_swap and r.b_player = p_keep then p_merge else r.b_player end;
    v_asker := case when r.asker = p_merge then p_keep when v_swap and r.asker = p_keep then p_merge else r.asker end;
    insert into public.friendships (a_player, b_player, asker, status, created_at, accepted_at)
    values (least(v_a, v_b), greatest(v_a, v_b), v_asker, r.status, r.created_at, r.accepted_at)
    on conflict (a_player, b_player) do update
      set status      = case when public.friendships.status = 'accepted' or excluded.status = 'accepted'
                                  or public.friendships.asker <> excluded.asker then 'accepted' else 'pending' end,
          accepted_at = case when public.friendships.status = 'accepted' or excluded.status = 'accepted'
                                  or public.friendships.asker <> excluded.asker
                             then coalesce(least(public.friendships.accepted_at, excluded.accepted_at), now()) end,
          created_at  = least(public.friendships.created_at, excluded.created_at);
  end loop;
  with d as (
    delete from public.blocks b where b.blocker in (p_keep, p_merge) or b.blocked in (p_keep, p_merge) returning b.*
  ) select coalesce(jsonb_agg(to_jsonb(d)), '[]'::jsonb) into v_rows from d;
  insert into public.blocks (blocker, blocked, created_at)
  select y.blocker, y.blocked, min(y.created_at)
    from (select case when x.blocker = p_merge then p_keep when v_swap and x.blocker = p_keep then p_merge else x.blocker end as blocker,
                 case when x.blocked = p_merge then p_keep when v_swap and x.blocked = p_keep then p_merge else x.blocked end as blocked,
                 x.created_at
            from jsonb_to_recordset(v_rows) as x(blocker text, blocked text, created_at timestamptz)) y
   group by y.blocker, y.blocked;
  delete from public.friendships f
   where (f.a_player in (p_keep, p_merge) or f.b_player in (p_keep, p_merge))
     and exists (select 1 from public.blocks b
                  where (b.blocker = f.a_player and b.blocked = f.b_player) or (b.blocker = f.b_player and b.blocked = f.a_player));
  update public.friend_asks k
     set player_id = case when k.player_id = p_merge then p_keep else p_merge end
   where k.player_id = p_merge or (v_swap and k.player_id = p_keep);
  update public.friend_asks k
     set other_id = case when k.other_id = p_merge then p_keep else p_merge end
   where k.other_id = p_merge or (v_swap and k.other_id = p_keep);
end;
$$;
revoke execute on function public.online_fold_friends(text, text, text) from public, anon, authenticated;

-- Online status (plan 39, 3.2). A friend's dot: online (in online mode: the 🌐 window), in a game (in
-- an online race, paused or not) or offline (anything else: solo, split screen, other menus, the app
-- closed, no connection). No shared presence channel: any anonymous account could list every online
-- device there (the Design rules). So each trusted device beats while its player is in online mode, a
-- row read through friend_statuses by the player's friends and nobody else.
-- One row per device, not per player: two devices of one player never overwrite each other's beat, a
-- device that drops to pending stops counting at once (trust is read when the state is), and the row
-- goes with the device's link (unlinked, removed, reset, a stale anonymous user), which a merge moves
-- with its trust (fold_player), so nothing here needs housekeeping or a merge rule. Readable by no role.
create table if not exists public.online_beats (
  uid uuid primary key references public.online_players (uid) on delete cascade,
  at  timestamptz not null default now()
);
alter table public.online_beats enable row level security;
revoke all on public.online_beats from public, anon, authenticated;

-- A player's state, from their trusted devices' beats: 'in_game' when one that beat within c_fresh sits
-- in a running race (a room 'playing': its pauses too, and a room still being set up is not one),
-- 'online' when one beat within c_fresh, else 'offline'. A device stops beating when its player leaves
-- online mode, and says so (online_beat(false)), so its friends see it go at once; a closed app or a
-- lost connection goes after c_fresh. Internal: friend_statuses, and invites (Tier 4: both online).
create or replace function public.online_state(p_player text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c_fresh constant interval := interval '60 seconds';
begin
  if exists (select 1 from public.online_players o
               join public.online_beats b on b.uid = o.uid
              where o.player_id = p_player and o.trusted and b.at > now() - c_fresh
                and exists (select 1 from public.rooms r
                             where r.status = 'playing' and (r.host_uid = o.uid or r.guest_uid = o.uid))) then
    return 'in_game';
  end if;
  if exists (select 1 from public.online_players o
               join public.online_beats b on b.uid = o.uid
              where o.player_id = p_player and o.trusted and b.at > now() - c_fresh) then
    return 'online';
  end if;
  return 'offline';
end;
$$;
revoke execute on function public.online_state(text) from public, anon, authenticated;

-- This device's heartbeat while its player is in online mode (the 🌐 window or an online race):
-- { ok: true }. p_here false (or null) says the device left online mode: its beat goes, so its friends
-- see it offline at once. A trusted device only (M1 rule 2): a pending device, which may be someone
-- else's, never shows its player online. A beat within c_gap of the last writes nothing, so a client
-- that beats too often costs no more writes than one beat each c_gap.
create or replace function public.online_beat(p_here boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c_gap constant interval := interval '5 seconds';
  v_me public.online_players := public.online_trusted_me();
begin
  if p_here then
    insert into public.online_beats as b (uid, at) values (v_me.uid, now())
    on conflict (uid) do update set at = excluded.at where b.at < now() - c_gap;
  else
    delete from public.online_beats b where b.uid = v_me.uid;
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- The player's friends with each one's state, for a trusted device: { friends: [{ peer, name, state }] },
-- state 'online' | 'in_game' | 'offline' (online_state), sorted online, in a game, offline, then by name.
-- The friends are friend_list's: accepted only, a hidden player (plan 30) and an id a merge folded away
-- left out; a block ends the friendship, so it ends the state too. No ids. No function gives anyone
-- else's state: a stranger, an ask either way and a blocked player read nothing.
create or replace function public.friend_statuses()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_id text := (public.online_trusted_me()).player_id;
begin
  return jsonb_build_object('friends', coalesce((
    select jsonb_agg(jsonb_build_object('peer', y.peer, 'name', y.name, 'state', y.state)
                     order by array_position(array['online', 'in_game', 'offline'], y.state), lower(y.name), y.peer)
      from (select public.online_peer(v_id, x.other) as peer, public.online_shown_name(x.other) as name,
                   public.online_state(x.other) as state
              from (select case when f.a_player = v_id then f.b_player else f.a_player end as other
                      from public.friendships f
                     where v_id in (f.a_player, f.b_player) and f.status = 'accepted') x
             where public.resolve_player(x.other) = x.other and not public.player_hidden(x.other)) y), '[]'::jsonb));
end;
$$;

-- Invites (plan 39, 4.1; the table is with the rooms). Only between accepted friends, both in online mode
-- (the outline's "both online": 🟢 means "can be invited now"), each named by a peer handle, never an id.
-- Every function is for a trusted device (M1 rule 2: invites are private, item 61) and keyed on resolved
-- player ids. The server tells the players on their own topics (online_user_topic: 'invite' to the friend
-- when one is sent; 'invite_update' { invite, status } to both when one is accepted, declined or
-- cancelled), which only that player's paired devices read and nobody writes (online_can). An invite past
-- its time is told to nobody: both sides count down from its expires_at.

-- Are two players friends who may invite each other? An accepted friendship, neither id folded away,
-- neither hidden (plan 30: their friends do not list them), no block either way. Internal.
create or replace function public.online_invite_friends(p_me text, p_other text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_me <> p_other
     and public.resolve_player(p_me) = p_me and public.resolve_player(p_other) = p_other
     and not public.player_hidden(p_me) and not public.player_hidden(p_other)
     and exists (select 1 from public.friendships f
                  where f.a_player = least(p_me, p_other) and f.b_player = greatest(p_me, p_other) and f.status = 'accepted')
     and not exists (select 1 from public.blocks b
                      where (b.blocker = p_me and b.blocked = p_other) or (b.blocker = p_other and b.blocked = p_me));
$$;
revoke execute on function public.online_invite_friends(text, text) from public, anon, authenticated;

-- Is an invite live? Pending and inside its time; its room open (and inside its 15 minutes) under the
-- device that sent it, as the player it sent as; that device still paired and beating within c_fresh
-- (online_state's: in online mode, so a closed app's invite goes with its beat, at once when its pagehide
-- beacon lands); and the two still friends (online_invite_friends). Read every time, never stored: an
-- unfriend, a block, a merge, a demotion or a lost beat ends it at once,
-- with nothing to clean up. Internal.
create or replace function public.online_invite_live(p_inv public.invites)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c_fresh constant interval := interval '60 seconds';
begin
  return p_inv.status = 'pending' and p_inv.expires_at > now()
     and exists (select 1 from public.rooms r
                   join public.online_players o on o.uid = r.host_uid
                  where r.code = p_inv.room_code and r.host_uid = p_inv.from_uid and r.host_player = p_inv.from_player
                    and r.status = 'open' and r.updated_at > now() - interval '15 minutes'
                    and o.player_id = p_inv.from_player and o.trusted)
     and exists (select 1 from public.online_beats b where b.uid = p_inv.from_uid and b.at > now() - c_fresh)
     and public.online_invite_friends(p_inv.from_player, p_inv.to_player);
end;
$$;
revoke execute on function public.online_invite_live(public.invites) from public, anon, authenticated;

-- An invite as p_viewer sees it: { invite, peer, name, sent_at, expires_at }, the other player's handle
-- for p_viewer (the one friend_list gives) and their shown name, times in ms. No ids. Internal.
create or replace function public.online_invite_json(p_inv public.invites, p_viewer text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'invite', p_inv.id,
    'peer', public.online_peer(p_viewer, x.other),
    'name', public.online_shown_name(x.other),
    'sent_at', floor(extract(epoch from p_inv.sent_at) * 1000)::bigint,
    'expires_at', floor(extract(epoch from p_inv.expires_at) * 1000)::bigint)
  from (select case when p_viewer = p_inv.from_player then p_inv.to_player else p_inv.from_player end as other) x;
$$;
revoke execute on function public.online_invite_json(public.invites, text) from public, anon, authenticated;

-- Invite a friend (by the handle friend_list or friend_statuses gave) into this device's own room: its
-- open room when it hosts one (the code stays, so a Resend keeps the host on its channel; its 15 minutes
-- start again), else a new one ('invite'; create_room's rules: one per 2 seconds, housekeeping, the
-- device's other seat goes). The friend's paired devices are told at once ('invite' on their player's
-- topic, online_user_topic, as invite_list shows it) and list it. { ok: true, invite, code, sent_at, expires_at } (ms; expires_at
-- is sent_at + c_ttl, INVITE_TTL), { ok: false, error: 'unavailable' } (the handle names no accepted
-- friend, or the friend is not in online mode now or is in a game, or either is hidden: never which),
-- { ok: false, error: 'rate limited' } (c_minute invites a minute or c_day a day from this player,
-- c_pair_hour to this friend an hour, a replaced one counted; or a new room within 2 seconds). One live
-- invite per sending device and per pair: this device's other one and this player's other one to this
-- friend are cancelled first, both players told. Sending is a beat: the device is in online mode, sending
-- from it, so another window of the same browser that just left online mode (and deleted this device's
-- beat: item 60's two-tab note) does not leave the invite dead or the sender offline. Raises as
-- online_friend_start ('not signed in', 'not linked', 'not trusted', 'bad peer'), 'in a race' (as
-- create_room), 'online closed' (the switch) and 'busy' (no free code).
create or replace function public.send_invite(p_peer text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c_ttl constant interval := interval '2 minutes'; -- INVITE_TTL, stored on the row
  c_minute    constant int := 5;   -- invites a player sends in a minute
  c_pair_hour constant int := 10;  -- to one friend in an hour
  c_day       constant int := 100; -- a player in a day
  s record;
  v_me public.online_players;
  v_code text;
  v_inv public.invites;
  r record;
begin
  select * into s from public.online_friend_start(p_peer); -- a paired device, a well-formed handle, both players' locks
  v_me := public.online_me();
  if exists (select 1 from public.rooms x where v_me.uid in (x.host_uid, x.guest_uid) and x.status = 'playing') then
    raise exception 'in a race';
  end if;
  perform public.online_require_open();
  if s.other is null or not public.online_invite_friends(s.me, s.other) or public.online_state(s.other) <> 'online' then
    return jsonb_build_object('ok', false, 'error', 'unavailable');
  end if;
  if (select count(*) from public.invites i where i.from_player = s.me and i.sent_at > now() - interval '1 minute') >= c_minute
     or (select count(*) from public.invites i where i.from_player = s.me and i.sent_at > now() - interval '1 day') >= c_day
     or (select count(*) from public.invites i
          where i.from_player = s.me and i.to_player = s.other and i.sent_at > now() - interval '1 hour') >= c_pair_hour then
    return jsonb_build_object('ok', false, 'error', 'rate limited');
  end if;
  select x.code into v_code from public.rooms x
   where x.host_uid = v_me.uid and x.status = 'open' and x.updated_at > now() - interval '15 minutes'
   for update;
  if v_code is null then
    if exists (select 1 from public.rooms x where x.host_uid = v_me.uid and x.created_at > now() - interval '2 seconds') then
      return jsonb_build_object('ok', false, 'error', 'rate limited');
    end if;
    perform public.online_cleanup();
    perform public.online_unseat(v_me.uid); -- its seat elsewhere, and its invites with its room
    delete from public.rooms x where x.host_uid = v_me.uid; -- its abandoned or finished room too
    for i in 1 .. 20 loop
      v_code := (100000 + public.online_random(900000))::text;
      begin
        insert into public.rooms (code, host_uid, host_player, source) values (v_code, v_me.uid, v_me.player_id, 'invite');
        exit;
      exception when unique_violation then
        v_code := null; -- that code is taken: draw another
      end;
    end loop;
    if v_code is null then
      raise exception 'busy';
    end if;
  else
    update public.rooms x set updated_at = now() where x.code = v_code;
  end if;
  for r in
    update public.invites i set status = 'cancelled'
     where i.status = 'pending' and i.expires_at > now()
       and (i.from_uid = v_me.uid or (i.from_player = s.me and i.to_player = s.other))
    returning i.id, i.from_player, i.to_player
  loop
    perform public.online_invite_told(r.id, 'cancelled', r.from_player, r.to_player);
  end loop;
  insert into public.online_beats as b (uid, at) values (v_me.uid, now())
  on conflict (uid) do update set at = excluded.at;
  insert into public.invites (from_uid, from_player, to_player, room_code, expires_at)
  values (v_me.uid, s.me, s.other, v_code, now() + c_ttl)
  returning * into v_inv;
  perform realtime.send(public.online_invite_json(v_inv, s.other), 'invite', public.online_user_topic(s.other), true);
  return (public.online_invite_json(v_inv, s.me) - 'peer' - 'name') || jsonb_build_object('ok', true, 'code', v_code);
end;
$$;

-- The player's invites, for a trusted device: { incoming: [{ invite, peer, name, sent_at, expires_at }],
-- outgoing: [{ invite, peer, name, status, sent_at, expires_at }], topic } (ms, newest first; topic is
-- the player's own Realtime topic, online_user_topic, the one the device subscribes to for 'invite' and
-- 'invite_update' while in online mode). Incoming: the live
-- ones (online_invite_live), what a missed 'invite' event would have shown; read on entering online mode.
-- Outgoing: this player's from the last c_recent (up to 20), from any of its devices, each 'pending'
-- (live), 'accepted', 'declined', 'cancelled' or 'expired' (anything else: past its time, its room gone
-- or taken, the sender out of online mode, the friendship ended: never which); a hidden friend and an id
-- a merge folded away are left out. No ids.
create or replace function public.invite_list()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c_recent constant interval := interval '10 minutes';
  v_id text := (public.online_trusted_me()).player_id;
begin
  return jsonb_build_object(
    'incoming', coalesce((select jsonb_agg(public.online_invite_json(i, v_id) order by i.sent_at desc, i.id)
                            from public.invites i
                           where i.to_player = v_id and i.status = 'pending' and i.expires_at > now()
                             and public.online_invite_live(i)), '[]'::jsonb),
    'outgoing', coalesce((select jsonb_agg(public.online_invite_json(i, v_id)
                                           || jsonb_build_object('status', case when i.status = 'pending' and not public.online_invite_live(i)
                                                                                then 'expired' else i.status end)
                                           order by i.sent_at desc, i.id)
                            from (select * from public.invites x
                                   where x.from_player = v_id and x.sent_at > now() - c_recent
                                     and public.resolve_player(x.to_player) = x.to_player and not public.player_hidden(x.to_player)
                                   order by x.sent_at desc, x.id
                                   limit 20) i), '[]'::jsonb),
    'topic', public.online_user_topic(v_id));
end;
$$;

-- Take the guest's seat of a friend's room by their invite, with one tap: no code (so no join cap) and no
-- Let in (the host chose this guest): { ok: true, code, status: 'ready', host_name }. The host is told
-- ('status' on room:<code>, the room as room_state shows it, as set_room_status tells it), and both
-- players ('invite_update', accepted). This device leaves its other seat first, as join_room, and its
-- own invite goes with its room. { ok: false, error: 'expired' } for anything but a live invite to this
-- player (past its time, answered, cancelled, its room gone or taken, the sender out of online mode, the
-- friendship ended, or not this player's at all: never which). Raises as online_trusted_me, 'in a race'
-- (first, as join_room) and 'online closed' (the switch).
create or replace function public.accept_invite(p_invite uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me public.online_players := public.online_trusted_me();
  v_inv public.invites;
  v_room public.rooms;
begin
  if exists (select 1 from public.rooms x where v_me.uid in (x.host_uid, x.guest_uid) and x.status = 'playing') then
    raise exception 'in a race';
  end if;
  perform public.online_require_open();
  select * into v_inv from public.invites i where i.id = p_invite and i.to_player = v_me.player_id;
  if v_inv.id is null then
    return jsonb_build_object('ok', false, 'error', 'expired');
  end if;
  -- Both players' locks, as fold_player and the friend functions take them; then the room, then the
  -- invite (rooms before invites, as online_unseat). The link is read again under the locks.
  perform pg_advisory_xact_lock(hashtext(least(v_inv.from_player, v_inv.to_player)));
  perform pg_advisory_xact_lock(hashtext(greatest(v_inv.from_player, v_inv.to_player)));
  v_me := public.online_me();
  select * into v_room from public.rooms x where x.code = v_inv.room_code for update;
  select * into v_inv from public.invites i where i.id = p_invite for update;
  if v_me.uid is null or not v_me.trusted or v_me.player_id is distinct from v_inv.to_player
     or not public.online_invite_live(v_inv) then
    return jsonb_build_object('ok', false, 'error', 'expired');
  end if;
  perform public.online_unseat(v_me.uid);
  update public.rooms x
     set guest_uid = v_me.uid, guest_player = v_me.player_id, status = 'ready', updated_at = now()
   where x.code = v_room.code
  returning * into v_room;
  update public.invites i set status = 'accepted' where i.id = p_invite;
  perform realtime.send(public.online_room_json(v_room, null) - 'seat' - 'server_ms' - 'ok', 'status', 'room:' || v_room.code, true);
  perform public.online_invite_told(p_invite, 'accepted', v_inv.from_player, v_inv.to_player);
  return jsonb_build_object('ok', true, 'code', v_room.code, 'status', 'ready',
    'host_name', (select p.name from public.online_profiles p where p.player_id = v_room.host_player));
end;
$$;

-- Turn a friend's invite down: both players are told ('invite_update', declined: the sender's "<name>
-- can't play right now"), and the sender's room stays open (invite someone else, or resend). { ok: true }
-- whatever the id: someone else's, or one no longer live, changes nothing and tells nobody. Raises as
-- online_trusted_me.
create or replace function public.decline_invite(p_invite uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me public.online_players := public.online_trusted_me();
  v_inv public.invites;
begin
  select * into v_inv from public.invites i where i.id = p_invite and i.to_player = v_me.player_id for update;
  if v_inv.id is not null and public.online_invite_live(v_inv) then
    update public.invites i set status = 'declined' where i.id = p_invite;
    perform public.online_invite_told(p_invite, 'declined', v_inv.from_player, v_inv.to_player);
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- Take back one's own invite, from any of the player's paired devices: both players are told
-- ('invite_update', cancelled), and the room stays open. { ok: true } whatever the id: someone else's,
-- or one no longer live, changes nothing and tells nobody. Raises as online_trusted_me. (Leaving the
-- room, or online play, cancels it too: online_unseat.)
create or replace function public.cancel_invite(p_invite uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me public.online_players := public.online_trusted_me();
  v_inv public.invites;
begin
  select * into v_inv from public.invites i where i.id = p_invite and i.from_player = v_me.player_id for update;
  if v_inv.id is not null and public.online_invite_live(v_inv) then
    update public.invites i set status = 'cancelled' where i.id = p_invite;
    perform public.online_invite_told(p_invite, 'cancelled', v_inv.from_player, v_inv.to_player);
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- The Realtime policies' check (granted to authenticated, because a policy runs it as the device
-- asking): may this device read (p_write false) or write a channel topic? room:<code>: its two seated
-- devices, each still linked as the player it sat down as. A player's own topic (invites, 4.1:
-- online_user_topic, 'user:' and a handle, never the id): read by that player's paired devices only (M1
-- rule 2: a waiting device, which may be someone else's, reads nothing private) and written by nobody:
-- only the server sends there (realtime.send runs as the definer), so what arrives there is the server's
-- word. Every other topic: nobody. Answers only about the caller.
create or replace function public.online_can(p_topic text, p_write boolean)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_topic ~ '^room:[1-9][0-9]{5}$' then exists (
      select 1 from public.rooms r
        join public.online_players o on o.uid = auth.uid()
       where r.code = substr(p_topic, 6)
         and ((r.host_uid = o.uid and r.host_player = o.player_id)
              or (r.guest_uid = o.uid and r.guest_player = o.player_id)))
    when p_topic ~ '^user:[0-9a-f]{32}$' then not coalesce(p_write, true) and exists (
      select 1 from public.online_players o
       where o.uid = auth.uid() and o.trusted and public.online_user_topic(o.player_id) = p_topic)
    else false
  end;
$$;

-- Who may use a private Realtime channel: broadcast and presence only, on a topic online_can allows
-- (the 0.3 spike's policies, as proven there). Realtime checks them when a device joins and when its
-- token refreshes; public channels are off in the project's Realtime settings.
drop policy if exists "online read" on realtime.messages;
create policy "online read" on realtime.messages
  for select to authenticated
  using (realtime.messages.extension in ('broadcast', 'presence')
         and (select public.online_can((select realtime.topic()), false)));
drop policy if exists "online write" on realtime.messages;
create policy "online write" on realtime.messages
  for insert to authenticated
  with check (realtime.messages.extension in ('broadcast', 'presence')
              and (select public.online_can((select realtime.topic()), true)));

revoke execute on function public.online_ip_bucket() from public, anon, authenticated;
revoke execute on function public.online_ip_hash() from public, anon, authenticated;
revoke execute on function public.online_unseat(uuid) from public, anon, authenticated;
revoke execute on function public.online_cleanup() from public, anon, authenticated;
revoke execute on function public.online_room_json(public.rooms, uuid) from public, anon, authenticated;
revoke execute on function public.server_now() from public, anon;
grant  execute on function public.server_now() to authenticated;
revoke execute on function public.create_room() from public, anon;
grant  execute on function public.create_room() to authenticated;
revoke execute on function public.join_room(text) from public, anon;
grant  execute on function public.join_room(text) to authenticated;
revoke execute on function public.answer_guest(text, boolean) from public, anon;
grant  execute on function public.answer_guest(text, boolean) to authenticated;
revoke execute on function public.leave_room(text) from public, anon;
grant  execute on function public.leave_room(text) to authenticated;
revoke execute on function public.set_room_status(text, text) from public, anon;
grant  execute on function public.set_room_status(text, text) to authenticated;
revoke execute on function public.room_state(text) from public, anon;
grant  execute on function public.room_state(text) to authenticated;
revoke execute on function public.online_can(text, boolean) from public, anon;
grant  execute on function public.online_can(text, boolean) to authenticated;
revoke execute on function public.online_require_open() from public, anon, authenticated;
revoke execute on function public.admin_set_online_open(boolean) from public, anon, authenticated;
revoke execute on function public.online_races(text) from public, anon, authenticated;
revoke execute on function public.online_count_race(bigint) from public, anon, authenticated;
revoke execute on function public.finish_match(text, int, jsonb) from public, anon;
grant  execute on function public.finish_match(text, int, jsonb) to authenticated;
revoke execute on function public.online_history() from public, anon;
grant  execute on function public.online_history() to authenticated;
revoke execute on function public.friend_list() from public, anon;
grant  execute on function public.friend_list() to authenticated;
revoke execute on function public.send_friend_request(text) from public, anon;
grant  execute on function public.send_friend_request(text) to authenticated;
revoke execute on function public.respond_friend_request(text, boolean) from public, anon;
grant  execute on function public.respond_friend_request(text, boolean) to authenticated;
revoke execute on function public.remove_friend(text) from public, anon;
grant  execute on function public.remove_friend(text) to authenticated;
revoke execute on function public.block_user(text) from public, anon;
grant  execute on function public.block_user(text) to authenticated;
revoke execute on function public.unblock_user(text) from public, anon;
grant  execute on function public.unblock_user(text) to authenticated;
revoke execute on function public.mint_friend_code() from public, anon;
grant  execute on function public.mint_friend_code() to authenticated;
revoke execute on function public.redeem_friend_code(text) from public, anon;
grant  execute on function public.redeem_friend_code(text) to authenticated;
revoke execute on function public.online_beat(boolean) from public, anon;
grant  execute on function public.online_beat(boolean) to authenticated;
revoke execute on function public.friend_statuses() from public, anon;
grant  execute on function public.friend_statuses() to authenticated;
revoke execute on function public.send_invite(text) from public, anon;
grant  execute on function public.send_invite(text) to authenticated;
revoke execute on function public.invite_list() from public, anon;
grant  execute on function public.invite_list() to authenticated;
revoke execute on function public.accept_invite(uuid) from public, anon;
grant  execute on function public.accept_invite(uuid) to authenticated;
revoke execute on function public.decline_invite(uuid) from public, anon;
grant  execute on function public.decline_invite(uuid) to authenticated;
revoke execute on function public.cancel_invite(uuid) from public, anon;
grant  execute on function public.cancel_invite(uuid) to authenticated;

-- Which version of this file the database last ran: a short SHA-256 of the file with the value
-- below blanked (tools/schema_check.mjs). `npm run schema:stamp` rewrites it after an edit, and
-- tests/schema.test.js fails until it does. It is the last thing this file makes, so the live
-- database answers the new value only once a whole paste has run. Anyone may ask: the file is
-- public, so the value says nothing new. `npm run schema:check` and `npm run push` read it.
create or replace function public.schema_version()
returns text
language sql
immutable
as $$
  select 'd8824e11b1a70826'::text; -- schema stamp
$$;
revoke execute on function public.schema_version() from public, authenticated;
grant  execute on function public.schema_version() to anon;

-- Tell PostgREST about the new functions right away.
notify pgrst, 'reload schema';
