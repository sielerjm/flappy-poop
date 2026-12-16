// 💪 Trials (plan 33, 1.2): the seven courses' rules (src/trials.js over TUNING.trials), their seeds and tiers, the
// date gate, and the analytic checks that every pair is flyable: gapFloor (the smallest gap a perfect flap arc
// clears at a speed) and reachableDy (how far the poop's centre can move in open air). The walk drives each trial's
// first 500 pairs through the real course, as Play spawns them, with that trial's own speed, spacing, gravity and
// flap, and a moving pair's swing added to the gap change. No solver here: a search for taps through a fixed
// course is a bot for this mode (memory anti-cheat-work-stays-private); only closed forms are committed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GAME_HEIGHT, TUNING as T } from '../src/config.js';
import { createCourse, createRng, fnv1a32, gapBounds, levelGap, levelSpeed, mixSeed, pipeGapY, pipeMoveShiftPx, pipeSpacing } from '../src/logic.js';
import { TRIALS, buildTrials, trialRows, placeGlyph, trialById, trialSeed, trialCourse, trialRunStart, trialDiff, trialsOpen, levelsCleared, trialsUnlockedCount, trialUnlocked, clearedCount, gapFloor, reachableDy, stepReach } from '../src/trials.js';

const TR = T.trials;
const START = trialRunStart(T).pipes;
const gapCfg = (gapHeight) => ({ gameHeight: GAME_HEIGHT, ceilingHeight: T.ceilingHeight, groundHeight: T.groundHeight, gapHeight, gapMargin: T.gapMargin });
const bounds = (gapHeight) => gapBounds(gapCfg(gapHeight));

/** Pair k (1-based) of `trial` as Play spawns it: its gap, centre, swing, and the speed and spacing around it. */
function walk(trial, pairs = 500, t = T) {
  const course = trialCourse(trial, t);
  const out = [];
  for (let k = 1; k <= pairs; k += 1) {
    const n = START + k;
    const gap = trial.gap(k);
    const cfg = gapCfg(gap);
    const y = course.gapY(n, cfg);
    const move = course.pipeMove(n, t.trials.level, y, gapBounds(cfg), { centred: false });
    out.push({ k, gap, y, amp: move?.amp ?? 0, move, crossSpeed: trial.speed(k - 1), speed: trial.speed(k), spacing: trial.spacing(k) });
  }
  return out;
}

test('seven trials in the plan\'s order, tiers 1 and 2, one goal, a rev each; ids say trial, never challenge', () => {
  assert.deepEqual(TRIALS.map((tr) => [tr.n, tr.id, tr.tier]), [
    [1, 'high_low', 1], [2, 'fast_food', 1], [3, 'squeeze', 1], [4, 'rush_hour', 1],
    [5, 'tailgate', 2], [6, 'peristalsis', 2], [7, 'heavy_load', 2],
  ]);
  for (const tr of TRIALS) {
    assert.ok(Number.isInteger(tr.rev) && tr.rev >= 1, `${tr.id} rev`);
    assert.equal(tr.goal, 25, `${tr.id}: ✓ at 25 pipes`);
    assert.equal(trialById(tr.id), tr);
  }
  assert.equal(trialById('colonoscopy'), null, 'tier 3 waits for push 2');
  assert.equal(TR.level, 3);
  assert.equal(TR.from, '2027-01-01');
  assert.ok(!/challenge/i.test(readFileSync(new URL('../src/trials.js', import.meta.url), 'utf8').replace(/plan 34's ❓ Challenge question/g, '')), 'code says trial (plan 34 owns ❓ Challenge)');
});

test('trialSeed is FNV-1a over id and rev: fixed, and different per trial and per rev', () => {
  assert.equal(trialSeed('squeeze', 1), fnv1a32('squeeze:1:trial'));
  assert.equal(trialSeed('squeeze', 1), trialSeed('squeeze', 1));
  const seeds = new Set(TRIALS.flatMap((tr) => [trialSeed(tr.id, 1), trialSeed(tr.id, 2)]));
  assert.equal(seeds.size, 14);
});

test('a trial run starts on level 3 with its pairs counted and a score of 0 (like the Daily Dump)', () => {
  assert.deepEqual(trialRunStart(T), { level: 3, pipes: 35, score: 0, beanSpawned: true });
});

test('the same course every attempt (determinism per seed and rev); a rev bump draws new gaps', () => {
  for (const tr of TRIALS) assert.deepEqual(walk(tr, 120), walk(tr, 120), tr.id);
  const squeeze = trialById('squeeze');
  const bumped = buildTrials({ ...T, trials: { ...TR, list: TR.list.map((e) => (e.id === 'squeeze' ? { ...e, rev: e.rev + 1 } : e)) } }).find((tr) => tr.id === 'squeeze');
  assert.equal(bumped.rev, squeeze.rev + 1);
  assert.notDeepEqual(walk(bumped, 40).map((p) => p.y), walk(squeeze, 40).map((p) => p.y));
});

test('gapFloor and reachableDy are the closed forms: a flap arc (v²/2g) or a flapless crossing (gT²/8), and min(v·dt, g·dt²/2)', () => {
  const arc = (760 * 760) / (2 * 2600); // 111.08 px
  assert.ok(Math.abs(gapFloor(325, 2600, -760) - (2 * T.poopRadius + arc)) < 1e-9, 'at cruise the arc binds: about 207 px');
  const cross = (T.pipeWidth + 2 * T.poopRadius) / 900;
  assert.ok(Math.abs(gapFloor(900, 2600, -760) - (2 * T.poopRadius + (2600 * cross * cross) / 8)) < 1e-9, 'very fast, a flapless crossing is shorter');
  assert.ok(gapFloor(420, 2600, -760) <= gapFloor(325, 2600, -760), 'never larger at a higher speed');
  assert.equal(reachableDy(0.5, 2600, -760), Math.min(380, 325));
  assert.equal(reachableDy(1, 2600, -760), 760);
  assert.equal(reachableDy(0, 2600, -760), 0);
  assert.ok(reachableDy(0.4, 2600, -760) < reachableDy(0.6, 2600, -760));
});

test('calibration: level 3 as the game flies it passes the same checks with the margin to spare (the model is not too strict)', () => {
  const gap = levelGap(3, T);
  const b = bounds(gap);
  const reach = stepReach({ spacing: pipeSpacing(3, T), speed: levelSpeed(3, T), gravityMul: 1, flapMul: 1, gapA: gap, gapB: gap }, T);
  assert.ok(reach - TR.marginPx >= b.maxY - b.minY, `the widest random change on level 3 (${b.maxY - b.minY} px) is reachable (${Math.round(reach)} px − ${TR.marginPx})`);
  assert.ok(gap >= gapFloor(levelSpeed(3, T), T.gravity, T.flapVelocity) + TR.slackPx);
});

test('the 500-pair walk: every gap clears gapFloor + slack and every change stays reachable − margin, at each trial\'s own physics', () => {
  for (const tr of TRIALS) {
    const g = T.gravity * tr.gravityMul;
    const v = T.flapVelocity * tr.flapMul;
    const pairs = walk(tr);
    for (const p of pairs) {
      const floor = gapFloor(p.crossSpeed, g, v) + TR.slackPx;
      assert.ok(p.gap >= floor, `${tr.id} pair ${p.k}: gap ${p.gap} < ${floor.toFixed(1)}`);
      const b = bounds(p.gap);
      assert.ok(p.y - p.amp >= b.minY - 1e-9 && p.y + p.amp <= b.maxY + 1e-9, `${tr.id} pair ${p.k}: inside the lumen`);
    }
    for (let i = 0; i + 1 < pairs.length; i += 1) {
      const a = pairs[i];
      const b = pairs[i + 1];
      const reach = stepReach({ spacing: a.spacing, speed: a.speed, gravityMul: tr.gravityMul, flapMul: tr.flapMul, gapA: a.gap, gapB: b.gap }, T);
      const change = Math.abs(b.y - a.y) + a.amp + b.amp;
      assert.ok(change <= reach - TR.marginPx + 1e-6, `${tr.id} pairs ${a.k}→${b.k}: change ${change.toFixed(1)} > ${(reach - TR.marginPx).toFixed(1)}`);
      assert.ok(a.spacing > T.pipeWidth + 2 * T.poopRadius, `${tr.id}: open air between pairs ${a.k} and ${b.k}`);
    }
  }
});

test('High Road, Low Road: gaps alternate high and low, the swing widens every 5 pipes up to the full lumen', () => {
  const pairs = walk(trialById('high_low'), 120);
  const mid = (bounds(340).minY + bounds(340).maxY) / 2;
  for (const p of pairs) assert.equal(Math.sign(p.y - mid), p.k % 2 ? -1 : 1, `pair ${p.k}: odd high, even low`);
  const swing = (k) => Math.abs(pairs[k - 1].y - mid) * 2;
  assert.equal(swing(1), swing(5), 'the first five keep their swing');
  assert.ok(swing(6) > swing(5), 'wider from pipe 6');
  const span = bounds(340).maxY - bounds(340).minY;
  assert.ok(Math.abs(swing(120) - span) < 1e-6, 'the hardest: the full lumen');
  assert.ok(pairs.every((p) => p.move === null), 'still pairs');
});

test('Fast Food scrolls at 420 from the first pipe and spaces its pairs for the speed; Rush Hour climbs 15 every 10 pipes from 300 to 520', () => {
  const ff = trialById('fast_food');
  assert.deepEqual([ff.speed(0), ff.speed(1), ff.speed(400)], [420, 420, 420]);
  assert.ok(ff.spacing(1) > pipeSpacing(3, T), 'more room between pairs at 420');
  const rh = trialById('rush_hour');
  assert.deepEqual([rh.speed(0), rh.speed(9), rh.speed(10), rh.speed(20), rh.speed(140), rh.speed(1000)], [300, 300, 315, 330, 510, 520]);
  assert.equal(rh.spacing(1), pipeSpacing(3, T), 'below cruise: the normal spacing');
  assert.ok(rh.spacing(400) > rh.spacing(1), 'wider as it speeds up');
});

test('Squeeze shrinks the gap 10 px every 5 pipes from 340; Heavy Load is heavier (gravity ×1.3, flap ×1.15) and shrinks slowly', () => {
  const sq = trialById('squeeze');
  assert.deepEqual([sq.gap(1), sq.gap(5), sq.gap(6), sq.gap(11), sq.gap(500)], [340, 340, 330, 320, TR.list.find((e) => e.id === 'squeeze').gap.to]);
  const hl = trialById('heavy_load');
  assert.deepEqual([hl.gravityMul, hl.flapMul], [1.3, 1.15]);
  assert.deepEqual([hl.gap(1), hl.gap(10), hl.gap(11), hl.gap(21)], [340, 340, 335, 330]);
  for (const tr of TRIALS.filter((x) => x.id !== 'heavy_load')) assert.deepEqual([tr.gravityMul, tr.flapMul], [1, 1], tr.id);
});

test('Tailgate bunches its pairs 12 px every 5 pipes from 412; the gaps then vary less, so every change stays reachable', () => {
  const tg = trialById('tailgate');
  const to = TR.list.find((e) => e.id === 'tailgate').spacing.to;
  assert.deepEqual([tg.spacing(1), tg.spacing(5), tg.spacing(6), tg.spacing(500)], [412, 412, 400, to]);
  const late = walk(tg, 200).slice(-50);
  const spread = (ps) => Math.max(...ps.map((p) => p.y)) - Math.min(...ps.map((p) => p.y));
  assert.ok(spread(late) < bounds(340).maxY - bounds(340).minY, 'the hardest spacing narrows the band');
});

test('Peristalsis: every pair moves, the swing and the bob speed grow every 10 pipes, and pipeMove clearance still holds', () => {
  const pairs = walk(trialById('peristalsis'), 300);
  assert.ok(pairs.every((p) => p.move && p.move.amp > 0), 'every pair moves');
  const at = (k) => pairs[k - 1].move;
  assert.equal(at(1).periodMs, at(10).periodMs);
  assert.ok(at(11).periodMs < at(10).periodMs, 'quicker from pipe 11');
  assert.ok(at(300).amp > at(1).amp, 'a wider swing later');
  for (const p of pairs) {
    assert.ok(p.move.periodMs >= 4000, `pair ${p.k}: a drift, not a wobble`);
    const shift = pipeMoveShiftPx(p.move.amp, p.move.periodMs, p.crossSpeed, T);
    assert.ok(shift <= 0.75 * (p.gap / 2 - T.poopRadius), `pair ${p.k}: shift ${shift.toFixed(1)} under 3/4 of the clearance`);
    assert.equal(p.move.holdMs, T.pipeMove.holdMs);
  }
  for (const tr of TRIALS.filter((x) => x.id !== 'peristalsis')) assert.ok(walk(tr, 60).every((p) => p.move === null), `${tr.id}: still pairs`);
});

test('every trial keeps pair 1\'s spacing for its first five pairs (a wide field\'s pre-fill lays them at one spacing)', () => {
  for (const tr of TRIALS) for (let k = 2; k <= 5; k += 1) assert.equal(tr.spacing(k), tr.spacing(1), `${tr.id} pair ${k}`);
});

test('trialDiff: the run\'s numbers at pair k with p pipes passed, in levelDiff\'s shape', () => {
  const hl = trialById('heavy_load');
  assert.deepEqual(trialDiff(hl, 1, 0), { pipeSpeed: 325, gapHeight: 340, spacing: 412, gravityMul: 1.3, flapMul: 1.15 });
  const rh = trialById('rush_hour');
  assert.deepEqual(trialDiff(rh, 12, 11), { pipeSpeed: 315, gapHeight: 340, spacing: rh.spacing(12), gravityMul: 1, flapMul: 1 });
});

test('levelsCleared: a 🏆 run that ended in level n cleared n − 1 (at most 6); making it out clears all 7; junk reads 0 (plan 72, D2)', () => {
  assert.equal(levelsCleared({}), 0);
  assert.equal(levelsCleared(null), 0);
  assert.equal(levelsCleared({ maxLevel: 1 }), 0, 'died in level 1: nothing cleared');
  assert.equal(levelsCleared({ maxLevel: 2 }), 1);
  assert.equal(levelsCleared({ maxLevel: 4, wins: 0 }), 3);
  assert.equal(levelsCleared({ maxLevel: 7 }), 6, 'reaching level 7 is not making it out');
  assert.equal(levelsCleared({ maxLevel: 99 }), 6, 'capped below the finish');
  assert.equal(levelsCleared({ maxLevel: 3, wins: 1 }), 7, 'a win clears every level');
  assert.equal(levelsCleared({ winBadge: true }), 7, 'the win badge counts as a win');
  for (const bad of [{ maxLevel: 'x' }, { maxLevel: -3 }, { maxLevel: NaN }, { wins: -1 }, { wins: 'y' }]) assert.equal(levelsCleared(bad), 0, JSON.stringify(bad));
  assert.equal(levelsCleared({ maxLevel: 3.9 }), 2, 'a fraction rounds down');
});

test('trialUnlocked: nothing opens before 🏆 level 1 is cleared; then trials 1 to 3, and each ✓ opens one more in order; a win opens nothing extra; test mode opens all; unknown ids never (the unlock chain, 0.41.2)', () => {
  const at = (maxLevel, done = [], wins = 0) => ({ maxLevel, wins, cleared: Object.fromEntries(done.map((id) => [id, '2027-01-01'])) });
  assert.equal(T.trials.firstOpen, 3, 'three open at the start');
  assert.equal(trialUnlocked('high_low', at(1)), false, 'level 1 not cleared: even trial 1 is locked');
  assert.equal(trialUnlocked('high_low', at(1, ['high_low', 'fast_food'])), false, 'a ✓ before level 1 is cleared opens nothing');
  assert.equal(trialUnlocked('high_low', at(2)), true);
  assert.equal(trialUnlocked('squeeze', at(2)), true, 'level 1 cleared: trials 1 to 3 together');
  assert.equal(trialUnlocked('rush_hour', at(2)), false, 'trial 4 waits for a ✓');
  assert.equal(trialUnlocked('rush_hour', at(7)), false, 'a higher 🏆 level opens nothing more');
  assert.equal(trialUnlocked('rush_hour', at(3, [], 1)), false, 'making it out opens nothing more');
  assert.equal(trialUnlocked('heavy_load', { winBadge: true }), false, 'the win badge opens nothing more');
  assert.equal(trialUnlocked('rush_hour', at(2, ['fast_food'])), true, 'any trial\'s ✓ opens the next one');
  assert.equal(trialUnlocked('tailgate', at(2, ['fast_food'])), false);
  assert.equal(trialUnlocked('tailgate', at(2, ['high_low', 'squeeze'])), true, 'two ✓: trials 4 and 5');
  assert.equal(trialUnlocked('heavy_load', at(2, ['high_low', 'fast_food', 'squeeze', 'rush_hour'])), true, 'four ✓: all seven');
  assert.equal(trialUnlocked('rush_hour', at(2, ['colonoscopy', 'bogus'])), false, 'an id this build does not know never counts');
  assert.equal(trialUnlocked('tailgate', {}, { test: true }), true);
  assert.equal(trialUnlocked('nope', at(7, [], 1), { test: true }), false);
  const ids = TRIALS.map((tr) => tr.id);
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((k) => trialsUnlockedCount(at(2, ids.slice(0, k)))), [3, 4, 5, 6, 7, 7], 'three, then one more a ✓, capped at seven');
  assert.equal(trialsUnlockedCount(at(1, ids)), 0, 'level 1 not cleared: none, whatever the ✓');
  assert.equal(trialsUnlockedCount({ wins: 1 }), 3, 'a win alone: three');
  assert.equal(trialsUnlockedCount(null), 0);
  assert.equal(trialsUnlockedCount({ maxLevel: 2, cleared: 'junk' }), 3, 'junk ✓ reads as none');
  assert.equal(trialsUnlockedCount({}, { test: true }), TRIALS.length, 'test mode: all open');
  assert.equal(clearedCount({ high_low: 'd', bogus: 'd' }), 1);
  assert.equal(clearedCount(null), 0);
  assert.equal(T.trials.tiers, undefined, 'the ✓ tier rule is gone (plan 72)');
});

test('trialsOpen: from 2027-01-01 (UTC day keys), never before, never on junk', () => {
  assert.equal(trialsOpen('2026-12-31'), false);
  assert.equal(trialsOpen('2027-01-01'), true);
  assert.equal(trialsOpen('2027-01-15'), true);
  assert.equal(trialsOpen('2027-13-01'), false);
  assert.equal(trialsOpen(null), false);
});

test('createCourse hooks: a trial\'s gapY and pipeMove get the pair\'s own stream; no hooks, the course is as before', () => {
  const seed = 99;
  const plain = createCourse(seed, T, { shared: true });
  const seen = [];
  const hooked = createCourse(seed, T, {
    shared: true,
    gapY: (n, cfg, rng) => (seen.push(['gap', n]), 500 + rng()),
    pipeMove: (n, level, baseY, b, opts, rng) => (seen.push(['move', n, level]), { baseY, amp: 1, periodMs: 5000, phase: rng(), holdMs: 0 }),
  });
  const cfg = gapCfg(340);
  const y = hooked.gapY(7, cfg);
  assert.equal(y, 500 + createRng(mixSeed(seed, 7, 2))(), 'the hook draws from pair 7\'s gap stream (salt 2)');
  assert.equal(hooked.gapY(7, cfg), y, 'the same stream each time');
  assert.deepEqual(hooked.pipeMove(7, 3, y, bounds(340)).amp, 1);
  assert.deepEqual(seen, [['gap', 7], ['gap', 7], ['move', 7, 3]]);
  assert.equal(plain.gapY(7, cfg), pipeGapY(createRng(mixSeed(seed, 7, 2)), cfg), 'no hook: the shared course draws as before');
  assert.equal(hooked.item(7), plain.item(7), 'the other draws are untouched');
  assert.equal(hooked.pipeMove(8, 3, 600, bounds(340)).amp, 1);
  assert.equal(plain.pipeMove(8, 3, 600, bounds(340)), null, 'level 3 has no moving pairs of its own');
});

test('stepReach: open air between the columns, the reach in it, and half of each gap\'s room for the poop', () => {
  const r = stepReach({ spacing: 412, speed: 325, gravityMul: 1, flapMul: 1, gapA: 340, gapB: 340 }, T);
  const dt = (412 - T.pipeWidth - 2 * T.poopRadius) / 325;
  assert.ok(Math.abs(r - (reachableDy(dt, T.gravity, T.flapVelocity) + 2 * (170 - T.poopRadius))) < 1e-9);
  assert.equal(stepReach({ spacing: 200, speed: 325, gravityMul: 1, flapMul: 1, gapA: 340, gapB: 340 }, T), 2 * (170 - T.poopRadius), 'no open air: only the gaps');
});

// ---- 2.3b: the rows the Trials overlay (and the profile, 2.3d) draw

test('placeGlyph: 🥇 🥈 🥉 for the top three, "#n" after, nothing for no place', () => {
  assert.deepEqual([1, 2, 3, 4, 31].map(placeGlyph), ['\u{1F947}', '\u{1F948}', '\u{1F949}', '#4', '#31']);
  for (const v of [null, undefined, 0, -1, 1.5, '2']) assert.equal(placeGlyph(v), null, String(v));
});

test('trialRows: the seven in order with their lock (level 1 cleared opens three, each ✓ one more), what each locked one needs, ✓, best on the current rev and place; test mode opens all and shows nothing stored', () => {
  const none = trialRows({ progress: {}, cleared: {}, best: () => 0, places: {} });
  assert.deepEqual(none.rows.map((r) => r.id), TRIALS.map((tr) => tr.id));
  assert.deepEqual(none.rows.map((r) => r.locked), [true, true, true, true, true, true, true], 'no level cleared: all locked');
  assert.deepEqual(none.rows.map((r) => r.needs), Array(7).fill({ level: 1 }), 'every row waits for level 1, trials 4 to 7 too');
  assert.deepEqual([none.cleared, none.total, none.open], [0, 7, 0]);
  const cleared = { high_low: '2027-01-01', fast_food: '2027-01-02', rush_hour: '2027-01-02' };
  const best = (id, rev) => ({ 'high_low:1': 41, 'fast_food:1': 27, 'squeeze:1': 18, 'rush_hour:1': 30 })[`${id}:${rev}`] ?? 0;
  const three = trialRows({ progress: { maxLevel: 4 }, cleared, best, places: { high_low: 2, squeeze: 31 } });
  assert.equal(three.cleared, 3);
  assert.equal(three.open, 6, 'level 1 cleared and three ✓: six open');
  assert.deepEqual(three.rows.map((r) => r.locked), [false, false, false, false, false, false, true], 'trials 1 to 6');
  assert.deepEqual(three.rows.slice(0, 4).map((r) => [r.id, r.cleared, r.best, r.place]), [['high_low', true, 41, 2], ['fast_food', true, 27, null], ['squeeze', false, 18, 31], ['rush_hour', true, 30, null]]);
  assert.equal(three.rows[0].needs, null, 'an open row needs nothing');
  assert.deepEqual(three.rows[6].needs, { more: 1 }, 'trial 7: one more ✓');
  assert.deepEqual(three.rows[0].goal, T.trials.goal);
  const start = trialRows({ progress: { maxLevel: 2 } });
  assert.deepEqual(start.rows.map((r) => r.needs), [null, null, null, { more: 1 }, { more: 2 }, { more: 3 }, { more: 4 }], 'level 1 cleared, no ✓: how many more each needs');
  assert.deepEqual(trialRows({ progress: { maxLevel: 2, cleared: { tailgate: 'x' } }, cleared: {} }).open, 3, 'the ✓ come from `cleared`, never from progress');
  assert.equal(trialRows({ progress: { wins: 1 } }).open, 3, 'made it out: three, as anyone with level 1 cleared');
  assert.deepEqual(trialRows().rows.map((r) => r.locked), [true, true, true, true, true, true, true], 'no arguments: all locked');
  const test = trialRows({ progress: {}, cleared, best, places: { high_low: 2 }, test: true });
  assert.ok(test.rows.every((r) => !r.locked && !r.cleared && r.best === 0 && r.place === null), 'practice: all open, nothing stored shown');
  assert.equal(test.cleared, 0);
  assert.equal(trialRows({ cleared: { colonoscopy: '2027-01-01' }, best: () => 0 }).cleared, 0, 'a newer build\'s id never counts');
});
