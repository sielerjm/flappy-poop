// Plan 59 (Michael, 30 Nov): December snow on the floor's front villi, two tiles from his drawings: a grey blanket
// behind the ground strip (seen only between the arch tips, his layering A) and white puffs in front of it, both
// tiled the field's width and scrolled with the ground; decoration only. And the postbiotic's December twin, the
// ornament cluster.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { GAME_HEIGHT, TUNING as T } from '../src/config.js';
import { ADVENT_ART } from '../src/advent.js';
import { groundSnowLayout } from '../src/logic.js';
import { readPng, alphaRun } from './support/png.js';

const root = new URL('..', import.meta.url).pathname;
const G = T.advent.groundSnow;

test('the art: the two snow tiles at the knobs\' size, in ADVENT_ART\'s one lazy flight, each repeating with no step at the seam', () => {
  assert.deepEqual(ADVENT_ART.groundSnow, { back: 'ground-snow-back', front: 'ground-snow-front' });
  const src = readFileSync(`${root}src/advent.js`, 'utf8');
  for (const key of ['ground-snow-back', 'ground-snow-front']) {
    const path = `assets/advent/${key}.png`;
    assert.equal(ADVENT_ART.files[key], path);
    assert.ok(src.includes(`'${path}'`), `${key}: a full literal, so the service worker precaches it`);
    assert.ok(existsSync(`${root}${path}`));
    const png = readPng(`${root}${path}`);
    assert.deepEqual([png.width, png.height], [G.texW, G.texH], key);
    const left = alphaRun(png, 0);
    const right = alphaRun(png, png.width - 1);
    assert.ok(left && right, `${key}: the snow meets both edges`);
    assert.ok(Math.abs(left[0] - right[0]) <= 2 && Math.abs(left[1] - right[1]) <= 2, `${key}: its top and bottom at the seam, ${left} / ${right}`);
  }
});

test('the ornaments: the postbiotic\'s December twin, a 192 px item like the stock, in the same flight', () => {
  assert.equal(ADVENT_ART.twins.postbiotic, 'ornaments');
  assert.equal(ADVENT_ART.files.ornaments, 'assets/advent/ornaments.png');
  assert.ok(readFileSync(`${root}src/advent.js`, 'utf8').includes("'assets/advent/ornaments.png'"));
  const png = readPng(`${root}assets/advent/ornaments.png`);
  const stock = readPng(`${root}assets/postbiotic.png`);
  assert.deepEqual([png.width, png.height], [stock.width, stock.height]);
});

test('groundSnowLayout: a 720 x 128 tile at half scale whose top sits `above` px over the ground strip; the blanket under the strip and over the pipes\' snow, the puffs over the strip and under the lights', () => {
  assert.equal(G.scale, 0.5);
  const lay = groundSnowLayout(GAME_HEIGHT, T);
  assert.deepEqual(lay, {
    y: GAME_HEIGHT - T.groundHeight - G.above,
    height: G.texH * G.scale,
    tileW: G.texW * G.scale,
    tileScale: G.scale,
    backDepth: G.backDepth,
    frontDepth: G.frontDepth,
  });
  assert.equal(lay.tileW, 720, 'one tile per 720 px, like the ground strip');
  assert.equal(lay.height, 128);
  assert.equal(G.above, 32, 'the guide: 32 game px over the strip\'s top');
  assert.ok(G.backDepth > 0.5 && G.backDepth < 5, `back ${G.backDepth}: over the pipes (0) and their snow caps (0.5), under the ground strip (5)`);
  assert.ok(G.frontDepth > 5 && G.frontDepth < T.advent.lights.depth, `front ${G.frontDepth}: over the ground strip (5), under the fairy lights (${T.advent.lights.depth})`);
});
