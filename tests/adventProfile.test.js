// Plan 73 (73.7): the 🧩 board's two row layouts (a server with points, and one from before plan 73 without) through
// Leaderboard.showAdvent on a stub scene, and the profile's 🧩 section: its December gate (Stats.adventSection, days
// pinned, never the real clock) and the own counts from this device's book (Stats.adventView).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TUNING as T } from '../src/config.js';
import { leaderboardLayout } from '../src/logic.js';
import './support/scenes.js'; // Phaser.Scene for the scene modules

const { Leaderboard } = await import('../src/scenes/Leaderboard.js');
const { Stats } = await import('../src/scenes/Stats.js');

/** A text object as the board uses it: 16 px a character, origin ignored (the cases read x, text and scale). */
function stubText(x, y, text, style) {
  const o = { x, y, text: String(text), style, width: String(text).length * 16, scale: 1 };
  o.displayWidth = o.width;
  o.setOrigin = () => o;
  o.setScale = (s) => {
    o.scale = s;
    o.displayWidth = o.width * s;
    return o;
  };
  o.setX = (v) => {
    o.x = v;
    return o;
  };
  return o;
}

/** showAdvent on a stub scene: every text drawn, the footer, the status. */
function drawBoard(rows) {
  const texts = [];
  const scene = Object.assign(Object.create(Leaderboard.prototype), {
    locale: 'en',
    L: leaderboardLayout(360, 640),
    offset: 0,
    cx: 360,
    adventSeason: 2026,
    registry: { get: () => undefined },
    fixed: [],
    footer: null,
    add: { text: (...a) => (texts.push(stubText(...a)), texts.at(-1)) },
    status: { setText() {}, setVisible() {} },
    pageDone() {},
    setFooter(s) {
      this.footer = s;
    },
    rowsBand: () => ({ sv: { add: (o) => o, finish() {} }, visible: 0 }),
    linkName() {},
  });
  scene.showAdvent(rows);
  return { scene, texts, L: scene.L };
}

const ROWS = [
  { rank: 1, name: 'RareCollector', pieces: 11, points: 50, onDay: 11, award: 'decorated', me: false, total: 3 },
  { rank: 2, name: 'BigCollectorWithAVeryLongName', pieces: 17, points: 40, onDay: 9, award: null, me: false, total: 3 },
  { rank: 3, name: 'Me', pieces: 15, points: 38, onDay: 12, award: 'plain', me: true, total: 3 },
];

test('the 🧩 board with points (D3): points in the right column, the pieces small and muted left of them, the footer with both', () => {
  const { scene, texts, L } = drawBoard(ROWS);
  const at = (x) => texts.filter((o) => o.x === x).map((o) => o.text);
  assert.deepEqual(at(L.cols.right), ['50', '40', '38'], 'points on the right, the rank key');
  assert.deepEqual(at(L.cols.advPiecesRight), ['11 \u{1F9E9}', '17 \u{1F9E9}', '15 \u{1F9E9}'], 'pieces beside them');
  const small = texts.filter((o) => o.x === L.cols.advPiecesRight);
  assert.ok(small.every((o) => o.style.fontSize === '20px'), 'small');
  assert.deepEqual(small.map((o) => o.style.color === texts.find((p) => p.text === 'Me').style.color), [false, false, true], 'muted, pink on your own row');
  assert.equal(scene.footer, 'You: #3 of 3 · 38 pts · 15 \u{1F9E9}');
  assert.equal(scene.fixed[0].text, 'Dec 2026 · points, rarer pieces score more');
  const long = texts.find((o) => o.text === 'BigCollectorWithAVeryLongName');
  const pieces = small[1];
  assert.ok(long.scale < 1 && long.x + long.displayWidth <= pieces.x - pieces.width - 12 + 1e-9, 'a long name shrinks to stay clear of the pieces');
});

test('the 🧩 board from a server before plan 73 (no points): the pieces in the right column, no small column, "–" for points in the footer', () => {
  const old = ROWS.map((r) => ({ ...r, points: null }));
  const { scene, texts, L } = drawBoard(old);
  assert.deepEqual(texts.filter((o) => o.x === L.cols.right).map((o) => o.text), ['11', '17', '15']);
  assert.equal(texts.filter((o) => o.x === L.cols.advPiecesRight).length, 0);
  assert.equal(texts.some((o) => o.text.includes('\u{1F9E9}')), false);
  assert.equal(scene.footer, 'You: #3 of 3 · – pts · 15 \u{1F9E9}');
});

const at = (day) => new Date(`${day}Z`);
const gate = (registry, day) => Stats.prototype.adventSection.call({ registry }, { advent: 'counts' }, at(day));
const plain = { get: () => undefined };

test('the profile\'s 🧩 section shows in December only, by the game\'s clock (D6, D10)', () => {
  assert.equal(gate(plain, '2026-12-01T00:00:00'), 'counts', '1 Dec');
  assert.equal(gate(plain, '2026-12-31T23:59:59'), 'counts', 'the last second of the season');
  assert.equal(gate(plain, '2026-11-30T23:59:59'), null, 'the day before');
  assert.equal(gate(plain, '2027-01-01T00:00:00'), null, '1 Jan: gone (D10)');
  assert.equal(gate(plain, '2027-12-15T12:00:00'), 'counts', 'next December again');
  const pretend = (testMode) => ({ get: (k) => ({ testMode, testPretendDay: '2026-12-05' })[k] });
  assert.equal(gate(pretend(true), '2027-01-10T12:00:00'), 'counts', 'a Pretend December day counts in test mode');
  assert.equal(gate(pretend(false), '2027-01-10T12:00:00'), null, 'and only there');
  assert.equal(Stats.prototype.adventSection.call({ registry: plain }, { advent: null }, at('2026-12-15T12:00:00')), null, 'no counts (an older server): no section');
});

test('the own 🧩 counts come from this device\'s book (D7): gold as Common, a late find as Poor; zeros with no book', () => {
  const book = {
    season: 2026,
    found: { 1: '2026-12-01', 2: '2026-12-02', 3: '2026-12-09', 4: '2026-12-04', 5: '2026-12-05', 6: '2027-12-06' },
    quality: { 1: { q: 500, run: 1, pipes: 9 }, 2: { q: 3000, run: 1, pipes: 9 }, 4: { q: 8000, run: 1, pipes: 9 } },
  };
  const view = Stats.prototype.adventView.call({}, { adventBook: () => book });
  assert.deepEqual(view, { pieces: 5, points: 6 + 4 + 1 + 2 + 2, tiers: { poor: 1, common: 2, uncommon: 0, rare: 1, epic: 0, legendary: 1 } }, 'piece 3 late, piece 5 gold, another season\'s day left out');
  const zero = { pieces: 0, points: 0, tiers: { poor: 0, common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0 } };
  assert.deepEqual(Stats.prototype.adventView.call({}, { adventBook: () => null }), zero);
  assert.deepEqual(Stats.prototype.adventView.call({}, {}), zero);
  assert.equal(T.advent.piece.count, 24);
});
