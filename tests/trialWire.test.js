// 💪 Trials wired to the live board (plan 33, 4.3), with stubbed calls: the overlay's board (Play.trialBoard over
// fetchTrialBoard: the top 10 and the player's own row, which files their place), this player's places on every trial
// from player_stats.trial once a page load (pullTrialPlaces), and Over's place cell once the run's sync settles
// (trialPlaceAfter: none while the post still waits). The calls themselves run against db/schema.sql in
// tests/trialSync.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { t } from '../src/i18n.js';
import { playScene, fakeStorage, registry } from './support/scenes.js';
import { LEADERBOARD } from '../src/config.js';
import { createTrialStore, createTrialQueue } from '../src/leaderboard.js';
import { trialPlacesFrom } from '../src/trials.js';

const P = 'TestPlayerAAAAAAAAAAAA';
const Q = 'TestPlayerBBBBBBBBBBBB';
const PLAY = readFileSync(new URL('../src/scenes/Play.js', import.meta.url), 'utf8');
const OVER = readFileSync(new URL('../src/scenes/Over.js', import.meta.url), 'utf8');
const TRIALS = readFileSync(new URL('../src/scenes/Trials.js', import.meta.url), 'utf8');

/** Board rows as fetchTrialBoard hands them back: ranks 1..n, the player's row flagged, appended when off the page. */
function boardRows(n, mine = null) {
  const rows = Array.from({ length: n }, (_, i) => ({ rank: i + 1, name: `P${i + 1}`, pipes: 100 - i, me: mine === i + 1, total: 40 }));
  if (mine && mine > n) rows.push({ rank: mine, name: 'Tester', pipes: 12, me: true, total: 40 });
  return rows;
}

/** A Play with what the trial wiring reads; fetchTrialRows and fetchTrialStats are stubs that record their calls. */
function wired({ save = { id: P, name: 'Tester', top: [] }, rows = null, stats = null, open = true, reg = {}, storage = fakeStorage() } = {}) {
  const calls = [];
  const s = playScene({
    match: null, save, registry: registry(reg), trialPlaces: null, trialStore: createTrialStore(storage), trialQueue: createTrialQueue(storage),
    trialsOpenNow: () => open, isTestMode: () => false,
    fetchTrialRows(pid, id) {
      calls.push(['board', pid, id]);
      return typeof rows === 'function' ? rows(id) : rows;
    },
    fetchTrialStats(pid) {
      calls.push(['stats', pid]);
      return stats;
    },
  });
  return { s, calls };
}

test('trialPlacesFrom: player_stats.trial into { id: place } for the trials this build knows; none without a place', () => {
  assert.deepEqual(trialPlacesFrom([{ id: 'squeeze', best: 41, place: 2, maxPipes: 41 }, { id: 'fast_food', best: 9, place: 17, maxPipes: 9 }, { id: 'tailgate', best: null, place: null, maxPipes: 30 }]), { squeeze: 2, fast_food: 17 }, 'a rev not yet flown has no place');
  assert.deepEqual(trialPlacesFrom([{ id: 'colonoscopy', best: 5, place: 1, maxPipes: 5 }, { id: 'squeeze', place: 0 }, null, 'x']), {}, 'a newer build\'s trial, a place under 1 and junk are left out');
  assert.deepEqual(trialPlacesFrom(null), {});
});

test('Play.trialBoard: the top 10 and the player\'s own row (on the page or appended), with the player\'s id; the place is filed for the overlay', async () => {
  const off = wired({ rows: boardRows(10, 23) });
  const board = await off.s.trialBoard('squeeze');
  assert.deepEqual(off.calls, [['board', P, 'squeeze']]);
  assert.equal(board.rows.length, LEADERBOARD.trialLimit);
  assert.deepEqual(board.rows.map((r) => r.rank), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 'the appended row is not on the page');
  assert.deepEqual([board.me.rank, board.me.pipes], [23, 12]);
  assert.deepEqual(off.s.trialPlaces, { squeeze: 23 });
  assert.equal(off.s.trialsView().rows.find((r) => r.id === 'squeeze').place, 23, 'the overlay\'s row and detail read it');
  const on = wired({ rows: boardRows(10, 2) });
  assert.equal((await on.s.trialBoard('high_low')).me.rank, 2);
  assert.deepEqual(on.s.trialPlaces, { high_low: 2 });
});

test('Play.trialBoard: no row of the player\'s takes the place away; no answer (or a throw) is null and keeps the place', async () => {
  const none = wired({ rows: boardRows(3) });
  none.s.trialPlaces = { squeeze: 4, fast_food: 1 };
  assert.deepEqual(await none.s.trialBoard('squeeze'), { rows: boardRows(3), me: null });
  assert.deepEqual(none.s.trialPlaces, { fast_food: 1 }, 'held, or never posted: no place');
  const quiet = wired({ rows: null });
  quiet.s.trialPlaces = { squeeze: 4 };
  assert.equal(await quiet.s.trialBoard('squeeze'), null, 'no answer (a dev host has the board off)');
  assert.deepEqual(quiet.s.trialPlaces, { squeeze: 4 });
  const broken = wired({ rows: () => Promise.reject(new Error('down')) });
  assert.equal(await broken.s.trialBoard('squeeze'), null);
  const unnamed = wired({ save: { id: null, top: [] }, rows: boardRows(2) });
  await unnamed.s.trialBoard('squeeze');
  assert.deepEqual(unnamed.calls, [['board', null, 'squeeze']], 'a device with no id yet still sees the board');
});

test('Play.trialBoard reads fetchTrialBoard (fetchTrialRows) and drainTrial posts through postTrialScore, methods the smoke stubs; orphans no longer allowlists fetchTrialBoard', () => {
  assert.match(PLAY, /fetchTrialRows\(pid, id\) \{\s+return fetchTrialBoard\(pid, id\);/);
  assert.match(PLAY, /postTrialScore\(entry\) \{\s+return submitTrialScore\(entry\);/, 'drainTrial posts through a method the smoke stubs (4.4)');
  assert.match(PLAY, /return this\.postTrialScore\(\{ \.\.\.e, name \}\)/);
  const orphans = readFileSync(new URL('./orphans.test.js', import.meta.url), 'utf8');
  assert.doesNotMatch(orphans, /fetchTrialBoard:/);
});

test('pullTrialPlaces: this player\'s places on every trial from player_stats.trial, once a page load and player, only while Trials are open', async () => {
  const stats = { trial: [{ id: 'squeeze', best: 41, place: 2, maxPipes: 41 }, { id: 'rush_hour', best: 7, place: 30, maxPipes: 7 }] };
  const { s, calls } = wired({ stats });
  await s.pullTrialPlaces(P);
  assert.deepEqual(calls, [['stats', P]]);
  assert.deepEqual(s.trialPlaces, { squeeze: 2, rush_hour: 30 });
  assert.equal(s.registry.get('trialPlacesFor'), P);
  await s.pullTrialPlaces(P);
  assert.equal(calls.length, 1, 'once a page load');
  const shut = wired({ stats, open: false });
  await shut.s.pullTrialPlaces(P);
  assert.deepEqual(shut.calls, [], 'December: no call');
  const quiet = wired({ stats: null });
  await quiet.s.pullTrialPlaces(P);
  assert.equal(quiet.s.registry.get('trialPlacesFor'), undefined, 'no answer: the next sync asks again');
  const old = wired({ stats: { trial: null } });
  await old.s.pullTrialPlaces(P);
  assert.equal(old.s.trialPlaces, null, 'an older server sends no trial key: nothing filed');
  const moved = wired({ stats, save: { id: Q, name: 'Other', top: [] } });
  await moved.s.pullTrialPlaces(P);
  assert.equal(moved.s.trialPlaces, null, 'the device is another player by the time it answers');
});

test('the sync asks for the places after the bests pull; Sign out forgets them (and the page-load mark)', () => {
  assert.match(PLAY, /\.then\(\(\) => this\.pullTrialBests\(id\)\)[^\n]*\n\s+\.then\(\(\) => this\.pullTrialPlaces\(id\)\)/);
  assert.match(PLAY, /this\.registry\?\.remove\?\.\('trialBestsFor'\);[^\n]*\n\s+this\.registry\?\.remove\?\.\('trialPlacesFor'\);[^\n]*\n\s+this\.trialPlaces = null;/);
});

test('trialPlaceAfter (Over\'s place cell): once the sync settles, the place read fresh off the board; nothing while the post waits', async () => {
  const trial = { id: 'squeeze', rev: 1 };
  const sent = wired({ rows: boardRows(10, 4) });
  assert.equal(await sent.s.trialPlaceAfter(Promise.resolve(), trial), 4);
  assert.deepEqual(sent.s.trialPlaces, { squeeze: 4 });
  const gone = wired({ rows: boardRows(5) });
  assert.equal(await gone.s.trialPlaceAfter(Promise.resolve(), trial), null, 'no row (held): the cell goes blank');
  const quiet = wired({ rows: null });
  assert.equal(await quiet.s.trialPlaceAfter(Promise.resolve(), trial), undefined, 'no answer: the cell keeps what it had');
  const waiting = wired({ rows: boardRows(10, 4) });
  waiting.s.trialQueue.addBetter({ playerId: P, trial: 'squeeze', rev: 1, pipes: 30, name: 'Tester' });
  assert.equal(await waiting.s.trialPlaceAfter(Promise.reject(new Error('offline')), trial), undefined, 'still queued (too soon, before 1 Jan, offline)');
  assert.deepEqual(waiting.calls, [], 'and no board call');
  const unnamed = wired({ save: { id: P, top: [] }, rows: boardRows(10, 4) });
  assert.equal(await unnamed.s.trialPlaceAfter(Promise.resolve(), trial), undefined, 'no username: nothing posts');
  assert.deepEqual(unnamed.calls, []);
  assert.equal(await sent.s.trialPlaceAfter(Promise.resolve(), null), undefined);
});

test('endRun keeps the trial\'s sync for Over, and Over fills its place cell from trialPlaceAfter (Over is not loadable in Node)', () => {
  assert.match(PLAY, /this\.trialSync = this\.syncLeaderboard\(\);/);
  assert.match(PLAY, /rev: tr\.rev, sync: this\.trialSync \?\? null,/);
  assert.match(OVER, /play\?\.trialPlaceAfter\?\.\(trial\.sync, trial\)/);
  assert.match(OVER, /const placeToken = \(this\.placeToken = \{\}\);/, 'a token per panel (stage review 4): a late answer for an earlier run never lands on a newer panel');
  assert.match(OVER, /if \(place !== undefined && this\.rankText && this\.placeToken === placeToken\) this\.setRank\(trialPlaceCell\(place\)\);/);
});

test('the 💪 board says when it cannot be read (plan 71, D3 (a)): the offline line on a failed read, nothing while loading, the empty line for nobody yet (Trials is not loadable in Node)', () => {
  // Loading: select() clears the board with no line before it asks Play.
  assert.match(TRIALS, /this\.showMine\(r\);\s+this\.showBoard\(null\);\s+const gen = \+\+this\.boardGen;/);
  // The answer: null (no answer, offline, the board off) is a failed read.
  assert.match(TRIALS, /\.catch\(\(\) => null\)[\s\S]*?this\.showBoard\(board, board === null\);/);
  // One line in the empty line's place: leaderboardOffline when failed, else trialsBoardEmpty; shown when failed or
  // when an answer has no rows, never while loading.
  assert.match(TRIALS, /showBoard\(board, failed = false\) \{/);
  assert.match(TRIALS, /this\.boardEmpty\.setText\(t\(this\.locale, failed \? 'leaderboardOffline' : 'trialsBoardEmpty'\)\);\s+this\.boardEmpty\.setVisible\(failed \|\| \(board !== null && rows\.length === 0\)\);/);
  for (const loc of ['en', 'zh-Hans']) assert.ok(t(loc, 'leaderboardOffline') && t(loc, 'leaderboardOffline') !== 'leaderboardOffline', `${loc} has the offline line (no new string)`);
});

test('the overlay redraws the chosen row\'s place and the detail line once its board answers (Trials is not loadable in Node)', () => {
  assert.match(TRIALS, /if \(gen === this\.boardGen && this\.sys\.isActive\(\)\) \{\s+this\.showBoard\(board, board === null\);\s+this\.showPlace\(i, board\);/);
  assert.match(TRIALS, /showPlace\(i, board\) \{/);
});
