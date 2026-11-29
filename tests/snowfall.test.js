// Plan 57, 1.1: the storm's snow must swirl without clumping, and the light snow must be even again soon after a storm.
// A pure simulation of Play.tickAir's air on src/ui/snowfall.js (no Phaser): the light pool (TUNING.advent.snow.count)
// and the storm pool (storm.extra, made as createSnowfall.setStorm makes it) over a 720 x 1280 field, the storm's look
// eased in and out over rampMs, its headwind (stormWind) and its swirls (swirlCentres, S scaled by the look, drifting
// with swirlDrift of the wind), the storm pool stepped only while the look is above 0. Over SEEDS seeds, against the
// same flakes in calm air:
//   clump: the most flakes (light and storm) within CLUMP_R of any one flake, the worst moment from 2 s to the storm's end;
//   disc: the most storm flakes within R of any swirl's centre (uniform: extra x pi R^2 / field, about 9.8 of 200);
//   coverage: the share of a 6 x 8 grid with at least one light flake, AFTER_MS after the storm.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TUNING as T } from '../src/config.js';
import { createRng, stormWind, swirlCentres } from '../src/logic.js';
import { makeFlakes, stepFlakes } from '../src/ui/snowfall.js';

const S = T.advent.storm;
const SNOW = T.advent.snow;
const AREA = { x: 0, y: 0, width: 720, height: 1280 };
const SEEDS = 30;
const DT = 16;
const STORM_MS = 8000;
const AFTER_MS = 5000;
const CLUMP_R = 40;
const SAMPLE_FROM_MS = 2000;
const SAMPLE_EVERY_MS = 500;
const GRID = { cols: 6, rows: 8 };

/** The storm pool's snow, as createSnowfall.setStorm makes it. */
const STORM_SNOW = { ...SNOW, count: S.extra, minSpeed: SNOW.minSpeed * S.fallMul, maxSpeed: SNOW.maxSpeed * S.fallMul, minPx: S.minPx, maxPx: S.maxPx };

/** The most flakes within `r` of any one flake (itself counted). */
export function clump(points, r = CLUMP_R) {
  const r2 = r * r;
  let best = 0;
  for (const a of points) {
    let n = 0;
    for (const b of points) if ((a.x - b.x) ** 2 + (a.y - b.y) ** 2 <= r2) n += 1;
    if (n > best) best = n;
  }
  return best;
}

/** The most of `points` within R of any of `centres`. */
export function discMax(points, centres) {
  let best = 0;
  for (const c of centres) {
    let n = 0;
    for (const p of points) if (Math.hypot(p.x - c.x, p.y - c.y) < c.R) n += 1;
    if (n > best) best = n;
  }
  return best;
}

/** The share of a cols x rows grid over `area` with at least one of `points` in it. */
export function coverage(points, area = AREA, grid = GRID) {
  const cw = area.width / grid.cols;
  const ch = area.height / grid.rows;
  const hit = new Set();
  for (const p of points) {
    const c = Math.floor((p.x - area.x) / cw);
    const r = Math.floor((p.y - area.y) / ch);
    if (c >= 0 && c < grid.cols && r >= 0 && r < grid.rows) hit.add(r * grid.cols + c);
  }
  return hit.size / (grid.cols * grid.rows);
}

/**
 * One seed's run: calm until t = 0, the storm's pairs from 0 to STORM_MS (the look eased in and out over rampMs, as
 * Play.tickAir does), then calm for AFTER_MS. `stormy` false keeps the air calm throughout (the control: the same
 * flakes, the same swirl centres, held still). Returns the worst clump and disc counts over the storm's samples and
 * the light pool's coverage at the end.
 */
function run(seed, { stormy = true, swirlPatch = null } = {}) {
  const rng = createRng(seed);
  const light = makeFlakes(SNOW.count, rng, AREA, SNOW);
  const pool = makeFlakes(S.extra, rng, AREA, STORM_SNOW);
  const swirls = swirlCentres(rng, AREA, T).map((s) => ({ ...s, ...(swirlPatch ?? {}) }));
  let look = 0;
  let worstClump = 0;
  let worstDisc = 0;
  let now = 0;
  const end = STORM_MS + AFTER_MS;
  for (let t = 0; t < end; t += DT) {
    now += DT;
    const inStorm = stormy && t < STORM_MS;
    look = inStorm ? Math.min(1, look + DT / S.rampMs) : Math.max(0, look - DT / S.rampMs);
    const sw = stormWind(look, t / 1000, T);
    if (look > 0) for (const s of swirls) s.x = ((((s.x + (S.swirlDrift * sw * DT) / 1000) % AREA.width) + AREA.width) % AREA.width);
    const air = sw || look ? { wind: sw, swirls: look > 0 ? swirls.map((s) => ({ ...s, S: s.S * look })) : [], tau: 0, soft: false } : null;
    stepFlakes(light, DT, now, AREA, SNOW, air, rng);
    if (look > 0 || !stormy) stepFlakes(pool, DT, now, AREA, STORM_SNOW, air, rng);
    if (t >= SAMPLE_FROM_MS && t < STORM_MS && (t - SAMPLE_FROM_MS) % SAMPLE_EVERY_MS < DT) {
      worstClump = Math.max(worstClump, clump([...light, ...pool]));
      worstDisc = Math.max(worstDisc, discMax(pool, swirls));
    }
  }
  return { clump: worstClump, disc: worstDisc, coverage: coverage(light) };
}

/** The mean of each measure over SEEDS seeds. */
function mean(opts) {
  const sum = { clump: 0, disc: 0, coverage: 0 };
  for (let seed = 1; seed <= SEEDS; seed += 1) {
    const r = run(seed, opts);
    for (const k of Object.keys(sum)) sum[k] += r[k];
  }
  for (const k of Object.keys(sum)) sum[k] /= SEEDS;
  return sum;
}

const fmt = (o) => Object.entries(o).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', ');

test('the measures on even snow: calm air keeps the flakes spread (the control each check is held against)', () => {
  const calm = mean({ stormy: false });
  const uniformDisc = (S.extra * Math.PI * S.swirlR ** 2) / (AREA.width * AREA.height);
  // 236 flakes over the field: about 1.3 within 40 px of a flake on average, a worst of about 5 to 6.
  assert.ok(calm.clump >= 3 && calm.clump <= 9, `calm: ${fmt(calm)}`);
  // The worst of four discs at about 9.8 each (uniform) over 13 samples sits a little above 9.8, well under twice it.
  assert.ok(calm.disc >= uniformDisc && calm.disc < 2 * uniformDisc, `calm: ${fmt(calm)}, uniform disc ${uniformDisc.toFixed(1)}`);
  assert.ok(calm.coverage >= 0.4 && calm.coverage <= 0.7, `calm: ${fmt(calm)}`);
  // Each measure passes on a fresh uniform draw, and fails on a clump.
  const pts = makeFlakes(SNOW.count + S.extra, createRng(7), AREA, SNOW);
  assert.ok(clump(pts) < 2 * calm.clump && coverage(pts.slice(0, SNOW.count)) > 0.9 * calm.coverage, 'uniform passes');
  const heap = pts.map((p, i) => (i < 60 ? { x: 300 + (i % 8) * 3, y: 600 + Math.floor(i / 8) * 3 } : p));
  assert.ok(clump(heap) >= 2 * calm.clump, `a heap of 60 fails: ${clump(heap)}`);
});

test('a storm swirls the snow without gathering it: the worst clump and the fullest swirl disc stay under twice calm air\'s', () => {
  const calm = mean({ stormy: false });
  const storm = mean();
  const msg = `clump: storm ${storm.clump.toFixed(1)} vs calm ${calm.clump.toFixed(1)}; disc: storm ${storm.disc.toFixed(1)} vs calm ${calm.disc.toFixed(1)}`;
  assert.ok(storm.clump < 2 * calm.clump, msg);
  assert.ok(storm.disc < 2 * calm.disc, msg);
});

test('the negative control: the same storm with the pull of 0.38.0 (swirlPull 0.45) gathers the snow and fails the clump and disc checks', () => {
  const calm = mean({ stormy: false });
  const sink = mean({ swirlPatch: { pull: 0.45 } });
  assert.ok(sink.clump >= 2 * calm.clump && sink.disc >= 2 * calm.disc, `pull 0.45: ${fmt(sink)} vs calm ${fmt(calm)}`);
});

test('after a storm the light snow is even again: its coverage 5 s after is within 10 % of calm air\'s', () => {
  const calm = mean({ stormy: false });
  const storm = mean();
  assert.ok(Math.abs(storm.coverage - calm.coverage) <= 0.1 * calm.coverage, `coverage: after ${storm.coverage.toFixed(3)} vs calm ${calm.coverage.toFixed(3)}`);
});

test('a flake that falls off the bottom comes back in at a fresh x (stepFlakes with an rng)', () => {
  const f = { x: 100, y: AREA.height + 50, px: 8, vy: 40, phase: 0, m: 1 };
  const flakes = [f];
  const vy = f.vy;
  const px = f.px;
  stepFlakes(flakes, 16, 0, AREA, SNOW, null, () => 0.75);
  assert.ok(f.y < AREA.y + 1, 'back at the top');
  assert.equal(f.x, AREA.x + 0.75 * AREA.width, 'a fresh x from the rng');
  assert.deepEqual([f.vy, f.px], [vy, px], 'its own fall and size kept');
  assert.equal(f.phase, 0.75 * Math.PI * 2, 'a fresh drift phase from the rng');
  const up = { x: 100, y: AREA.y - 50, px: 8, vy: 40, phase: 0, m: 1 };
  stepFlakes([up], 16, 0, AREA, SNOW, null, () => 0.25);
  assert.ok(up.y < AREA.y + 1, 'one lifted past the top is held at the top');
  assert.deepEqual([up.x, up.phase], [AREA.x + 0.25 * AREA.width, 0.25 * Math.PI * 2], 'and also takes a fresh x and phase');
  const bare = { x: 100, y: AREA.height + 50, px: 8, vy: 40, phase: 0, m: 1 };
  stepFlakes([bare], 16, 0, AREA, SNOW);
  assert.deepEqual([bare.x, bare.phase], [100, 0], 'without an rng the x and phase stay');
});
