// 💪 Trials on the profile (plan 33, 2.3d; Preview A, sheet A8): the section between Tournaments and Career, "Completed
// x/7" and one compact row per trial. Its rows come from a pure builder (trialProfileRows in src/trials.js): the own
// sheet from this device's store (Play.trialsView), another player's from player_stats.trial (filled from 3.5 / 4.3).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TUNING as T } from '../src/config.js';
import { TRIALS, trialRows, trialProfileRows } from '../src/trials.js';
import './support/scenes.js'; // the Phaser stand-in, for Stats.otherView

test('own sheet: the overlay\'s rows as they are (✓, best on this rev, place, locks: level 1 cleared and two ✓ open 1 to 5), with x/7', () => {
  const cleared = { high_low: '2027-01-01', rush_hour: '2027-01-03' };
  const view = trialRows({ progress: { maxLevel: 5 }, cleared, best: (id) => ({ high_low: 41, fast_food: 27, squeeze: 18, rush_hour: 30 })[id] ?? 0, places: { high_low: 2, squeeze: 31 } });
  const p = trialProfileRows(view);
  assert.deepEqual([p.cleared, p.total], [2, 7]);
  assert.deepEqual(p.rows.map((r) => [r.n, r.id, r.cleared, r.best, r.place, r.locked]).slice(0, 6), [
    [1, 'high_low', true, 41, 2, false],
    [2, 'fast_food', false, 27, null, false],
    [3, 'squeeze', false, 18, 31, false],
    [4, 'rush_hour', true, 30, null, false],
    [5, 'tailgate', false, 0, null, false],
    [6, 'peristalsis', false, 0, null, true],
  ]);
});

test('another player\'s sheet from player_stats.trial: ✓ from maxPipes across revs, best and place on the current rev, locks from that player\'s own 🏆 level 1 and ✓ (plan 72, D7; the unlock chain); junk and unknown ids ignored', () => {
  const p = trialProfileRows([
    { id: 'squeeze', best: 12, place: 5, maxPipes: 40 },
    { id: 'high_low', best: 30, place: 1, maxPipes: 30 },
    { id: 'colonoscopy', best: 99, place: 1, maxPipes: 99 },
    { id: 'fast_food', best: 'x', place: null, maxPipes: 3 },
    null,
  ], { maxLevel: 5, wins: 0 });
  assert.deepEqual([p.cleared, p.total], [2, 7], 'two ✓ (a newer build\'s trial never counts)');
  const by = Object.fromEntries(p.rows.map((r) => [r.id, r]));
  assert.deepEqual([by.squeeze.cleared, by.squeeze.best, by.squeeze.place], [true, 12, 5], 'a ✓ from an earlier rev, the best on this one');
  assert.deepEqual([by.high_low.cleared, by.high_low.best, by.high_low.place], [true, 30, 1]);
  assert.deepEqual([by.fast_food.cleared, by.fast_food.best], [false, 0], 'a bad best reads as none');
  assert.equal(by.tailgate.locked, false, 'level 1 cleared and two ✓ (their maxPipes): trials 1 to 5');
  assert.equal(by.peristalsis.locked, true, 'trial 6 waits for a third ✓');
  assert.equal(trialProfileRows([{ id: 'squeeze', best: 1, place: 1, maxPipes: 1 }], { wins: 2 }).rows.filter((r) => !r.locked).length, 3, 'made it out, no ✓: three open');
  assert.ok(trialProfileRows([{ id: 'squeeze', best: 1, place: 1, maxPipes: 1 }]).rows.every((r) => r.locked), 'no levels known: all locked');
  assert.deepEqual(p.rows.map((r) => r.id), TRIALS.map((tr) => tr.id), 'all seven, in order');
  assert.ok(T.trials.goal === 25);
});

test('no rows to show: null (an older server, no trial key, or not an array)', () => {
  for (const v of [null, undefined, {}, 'x', 3]) assert.equal(trialProfileRows(v), null, String(v));
});

test('Stats draws the 💪 section between Tournaments and Career, only once Trials are open (nothing shows in December), from the builder', () => {
  const src = readFileSync(new URL('../src/scenes/Stats.js', import.meta.url), 'utf8');
  const tour = src.indexOf("header('statsTournament')");
  const trials = src.indexOf("header('statsTrials')");
  const career = src.indexOf("header('statsCareer')");
  assert.ok(tour > 0 && tour < trials && trials < career, 'Tournaments < 💪 Trials < Career');
  assert.match(src, /trialProfileRows\(/);
  assert.match(src, /trialProfileRows\(view\.own \? play\.trialsView\?\.\(\) : view\.trial, view\.own \? null : view\.single\)/, 'another player\'s sheet locks by their own single (plan 72, D7; end review)');
  assert.match(src, /trialsOpenNow\?\.\(\)/, 'gated on Play.trialsOpenNow');
});

test('another player\'s sheet carries their 💪 list into the view (Stats.otherView keeps server.trial), so the section shows for them (plan 72 Preview A finding)', async () => {
  const { Stats } = await import('../src/scenes/Stats.js');
  const server = { found: true, name: 'Rival', single: { maxLevel: 5, wins: 0 }, daily: {}, tournament: {}, counters: {}, achievements: [], trial: [{ id: 'squeeze', best: 12, place: 5, maxPipes: 40 }] };
  const play = { fetchProfile: async () => server, educationAvailable: () => false };
  const view = await Stats.prototype.otherView.call({ askedName: 'Rival', sharedEduView: () => null }, play);
  assert.deepEqual(view.trial, server.trial);
  const p = trialProfileRows(view.trial, view.single);
  assert.deepEqual(p.rows.map((r) => r.locked), [false, false, false, false, true, true, true], 'their four cleared levels open trials 1 to 4');
  const older = await Stats.prototype.otherView.call({ askedName: 'Rival', sharedEduView: () => null }, { ...play, fetchProfile: async () => ({ ...server, trial: undefined }) });
  assert.equal(trialProfileRows(older.trial, older.single), null, 'an older server with no trial key: no section');
});
