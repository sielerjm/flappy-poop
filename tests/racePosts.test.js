// Split-screen races post nothing to 🏆 (plan 61, 1 Dec 2026; plan 39's 2.5 queued every linked
// racer's race score for submit_score). A race respawns a racer after a crash, so its score counts on
// the 🏅 board only: a finished race queues no 🏆 post (tournamentPanel's onRace records the result,
// nothing else), the race-post queue and its sender are gone, and an older client's queue
// (LEADERBOARD.racePostsKey) is dropped unsent on every load (clearRacePosts), so it never drains after
// the update. The server refuses a race score all the same (tests/raceScoresOffBoard.test.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LEADERBOARD } from '../src/config.js';
import * as leaderboard from '../src/leaderboard.js';
import * as tournament from '../src/tournament.js';
import { fakeStorage } from './support/scenes.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const PLAY = read('src/scenes/Play.js');
const PANEL = read('src/ui/tournamentPanel.js');

test('an older client\'s queued race posts are dropped unsent: clearRacePosts empties the key and never sends', () => {
  const storage = fakeStorage();
  storage.setItem(LEADERBOARD.racePostsKey, JSON.stringify([{ id: 'r1', playerId: 'a'.repeat(22), name: 'Ann', score: 41, level: 7 }]));
  const before = globalThis.fetch;
  let fetched = 0;
  globalThis.fetch = async () => {
    fetched += 1;
    throw new Error('nothing may be sent');
  };
  try {
    assert.equal(leaderboard.clearRacePosts(storage), true);
    assert.equal(storage.getItem(LEADERBOARD.racePostsKey), null, 'the queue is gone');
    assert.equal(leaderboard.clearRacePosts(storage), false, 'nothing left: a no-op');
  } finally {
    globalThis.fetch = before;
  }
  assert.equal(fetched, 0);
  const broken = { getItem() { throw new Error('blocked'); }, setItem() {}, removeItem() {} };
  assert.equal(leaderboard.clearRacePosts(broken), false, 'blocked storage: never throws');
});

test('Play clears that queue on every load, where it used to make it', () => {
  const create = PLAY.slice(PLAY.indexOf('    this.tournamentQueue = createTournamentQueue();'), PLAY.indexOf('    this.dailyStore = createDailyStore();'));
  assert.match(create, /clearRacePosts\(\);/);
  assert.doesNotMatch(PLAY, /racePostQueue|queueRacePosts|postRace|queueRaceRun|fetchBoardName/, 'no race-post queue, sender or run hand-off left in Play');
});

test('a finished split-screen race queues no 🏆 post: the race-post builder and queue are gone, and onRace records the result only', () => {
  assert.equal('racePosts' in tournament, false);
  for (const gone of ['createRacePostQueue', 'fetchBoardName']) assert.equal(gone in leaderboard, false, gone);
  assert.equal('racePostQueueMax' in LEADERBOARD, false);
  const onRace = PANEL.slice(PANEL.indexOf('function onRace(detail) {'), PANEL.indexOf('function queueFinished('));
  assert.ok(onRace.includes('recordResult('), 'the race\'s result is still recorded (🏅 at the Final)');
  assert.doesNotMatch(onRace, /queueRacePosts|racePosts|submitScore|runs/);
  assert.doesNotMatch(PANEL, /racePosts|queueRacePosts/);
});
