// Plan 33, 1.1: the run's per-level numbers ride one object, Play's this.diff (levelDiff), so a 💪 trial can
// change spacing, gravity and the flap per pair without touching this.tune (a per-level table built in create(),
// before start() latches a run). This step changes no play: every level's diff is exactly what the bare helpers
// gave before, the multipliers are 1, and every site that read a bare helper reads the diff.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { playScene } from './support/scenes.js';
import { TUNING as T } from '../src/config.js';
import { levelDiff, levelSpeed, levelGap, pipeSpacing, resumeFlapVelocity } from '../src/logic.js';

const PLAY = new URL('../src/scenes/Play.js', import.meta.url);
const codeLines = (src) => src.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l));

test('levelDiff is the bare helpers per level, with spacing, gravity and flap multipliers of 1 (no behaviour change)', () => {
  for (let level = 1; level <= 9; level += 1) {
    assert.deepEqual(levelDiff(level, T), { pipeSpeed: levelSpeed(level, T), gapHeight: levelGap(level, T), spacing: pipeSpacing(level, T), gravityMul: 1, flapMul: 1 }, `level ${level}`);
  }
  assert.deepEqual([levelDiff(1, T).spacing, levelDiff(2, T).spacing, levelDiff(3, T).spacing], [487, 446, 412], 'the spacings config.js documents');
});

test('applyLevel sets this.diff to levelDiff and pushes the speed onto the world, as before', () => {
  for (const level of [1, 3, 7]) {
    let pushed = 0;
    const s = playScene({ level, applyScroll: () => (pushed += 1) });
    s.applyLevel();
    assert.deepEqual(s.diff, levelDiff(level, T));
    assert.equal(pushed, 1);
  }
});

/** A scene that can flap: the flap reads the diff's multiplier. */
function flapper(diff, fields = {}) {
  const vys = [];
  const s = playScene({
    state: 'playing', time: { now: 1000 }, flapLockedUntil: 0, effects: { powerActive: () => false }, match: null, runStatsOn: false,
    poop: { setVelocityY: (v) => vys.push(v) }, diff, ...fields,
  });
  return { s, vys };
}

test('a flap is flapVelocity × the diff flapMul (× a storm, as before); 1 on every level', () => {
  const plain = flapper(levelDiff(3, T));
  assert.equal(plain.s.doFlap({ internal: true }), true);
  assert.deepEqual(plain.vys, [T.flapVelocity]);
  const heavy = flapper({ ...levelDiff(3, T), flapMul: 1.15 });
  heavy.s.doFlap({ internal: true });
  assert.ok(Math.abs(heavy.vys[0] - T.flapVelocity * 1.15) < 1e-9);
  const storm = flapper({ ...levelDiff(3, T), flapMul: 1.15 }, { stormFlap: 0.92 });
  storm.s.doFlap({ internal: true });
  assert.ok(Math.abs(storm.vys[0] - T.flapVelocity * 1.15 * 0.92) < 1e-9);
});

test('spacing outside a trial is the current level\'s, read live as before 1.1: a level written without applyLevel still moves it (the smoke\'s versus-ghost writes P2\'s level directly)', () => {
  const s = playScene({ level: 2, runIsTrial: false, diff: levelDiff(1, T) });
  assert.equal(s.pairSpacing(), pipeSpacing(2, T), 'level 2\'s 446, not the diff\'s stale 487');
  const trial = playScene({ level: 3, runIsTrial: true, diff: { ...levelDiff(3, T), spacing: 300 } });
  assert.equal(trial.pairSpacing(), 300, 'a trial\'s own spacing for this pair, from the diff');
});

test('Play.js reads spacing through pairSpacing(), gravity and both flaps through the diff, never the bare helpers', () => {
  const lines = codeLines(readFileSync(PLAY, 'utf8'));
  assert.deepEqual(lines.filter((l) => /\bpipeSpacing\(/.test(l)).map((l) => l.trim()), ['return this.runIsTrial ? this.diff.spacing : pipeSpacing(this.level, T);'], 'one live read, inside pairSpacing');
  assert.deepEqual(lines.filter((l) => /\blevelSpeed\(|\blevelGap\(/.test(l)).map((l) => l.trim()), [], 'speed and gap come from levelDiff');
  const spacing = lines.filter((l) => /this\.pairSpacing\(\)/.test(l));
  assert.ok(spacing.length >= 7, `the seven spacing sites read this.pairSpacing() (${spacing.length})`);
  assert.deepEqual(lines.filter((l) => /this\.diff\.spacing/.test(l)).map((l) => l.trim()), ['return this.runIsTrial ? this.diff.spacing : pipeSpacing(this.level, T);'], 'nothing else reads the diff\'s spacing');
  const gravity = lines.filter((l) => /\bT\.gravity\b/.test(l));
  assert.ok(gravity.length >= 1 && gravity.every((l) => /T\.gravity \* this\.diff\.gravityMul/.test(l)), 'gravity × the diff gravityMul');
  const flap = lines.filter((l) => /\bT\.flapVelocity\b/.test(l));
  assert.ok(flap.length >= 1 && flap.every((l) => /T\.flapVelocity \* this\.diff\.flapMul/.test(l)), 'the flap × the diff flapMul');
  const resume = lines.filter((l) => /resumeFlapVelocity\(T\)/.test(l));
  assert.ok(resume.length >= 2 && resume.every((l) => /resumeFlapVelocity\(T\) \* this\.diff\.flapMul/.test(l)), 'both resume flaps × the diff flapMul');
  assert.equal(resumeFlapVelocity(T) * levelDiff(3, T).flapMul, resumeFlapVelocity(T), 'which is the old value on every level');
});
