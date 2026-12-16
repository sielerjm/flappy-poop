// Plan 73 (D1, D7): a piece's points on the 🧩 board and a book's count per tier, pure. Points are
// TUNING.advent.quality.points (Poor 1, Common 2 to Legendary 6; an on-day piece with no score, the book's gold, counts
// as Common); db/schema.sql's advent_points(advent_tier(...)) is their server mirror (tests/adventSchema.test.js).
// Every case passes its own day; none reads the real clock.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TUNING as T } from '../src/config.js';
import { adventPiecePoints, adventTierCounts, adventBookPieces, ADVENT_TIERS } from '../src/logic.js';

const zero = { poor: 0, common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0 };

test('adventPiecePoints (D1): Poor 1, gold as Common 2, tiers 0 to 4 score 2 to 6; anything else 0', () => {
  assert.deepEqual(T.advent.quality.points, { poor: 1, tiers: [2, 3, 4, 5, 6] });
  assert.equal(T.advent.quality.points.tiers.length, T.advent.quality.cuts.length + 1, 'one point value per tier');
  assert.deepEqual(['poor', 'gold', 0, 1, 2, 3, 4].map((look) => adventPiecePoints(look, T)), [1, 2, 2, 3, 4, 5, 6]);
  for (const junk of [5, -1, 2.5, '3', null, undefined, 'legendary']) assert.equal(adventPiecePoints(junk, T), 0, JSON.stringify(junk));
  assert.ok(adventPiecePoints('poor', T) > 0, 'a found piece always outscores a missing one');
});

test('ADVENT_TIERS: the six tier keys, Poor first, then Common to Legendary in look order', () => {
  assert.deepEqual(ADVENT_TIERS, ['poor', 'common', 'uncommon', 'rare', 'epic', 'legendary']);
});

test('adventTierCounts (D7) over the book\'s looks: { pieces, points, tiers }, gold as Common; empty and junk read as zeros', () => {
  const found = { 1: '2026-12-01', 2: '2026-12-02', 3: '2026-12-03', 4: '2026-12-04', 5: '2026-12-05', 6: '2026-12-06', 7: '2026-12-09', 8: '2025-12-08' };
  const quality = { 1: { q: 500 }, 2: { q: 2000 }, 3: { q: 3000 }, 4: { q: 5000 }, 5: { q: 8000 }, 7: { q: 10 } };
  const pieces = adventBookPieces(found, 2026, T, quality);
  assert.deepEqual(pieces.map((p) => p.look), [4, 3, 2, 1, 0, 'gold', 'poor'], 'piece 8 is another season; 7 is late whatever it holds');
  assert.deepEqual(adventTierCounts(pieces, T), { pieces: 7, points: 23, tiers: { poor: 1, common: 2, uncommon: 1, rare: 1, epic: 1, legendary: 1 } });
  assert.deepEqual(adventTierCounts([], T), { pieces: 0, points: 0, tiers: zero });
  assert.deepEqual(adventTierCounts(null, T), { pieces: 0, points: 0, tiers: zero });
  assert.deepEqual(adventTierCounts([{ look: 9 }, null, { look: 'x' }, { look: 0 }], T), { pieces: 1, points: 2, tiers: { ...zero, common: 1 } }, 'junk looks are skipped');
});
