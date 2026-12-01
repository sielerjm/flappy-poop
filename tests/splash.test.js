import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { SPLASH_NOTES, splashPool, splashGiftDealt, nextNote, createBrowser, swipeIntent, createSplashStore, splashReady, setSplashProgress, startSplash, ringTarget, ringStep, ringCachedLoad, splashArtUrl, skipWanted } from '../src/splash.js';
import { ACHIEVEMENTS } from '../src/achievements.js';
import { LOCALES, catalogFor, t } from '../src/i18n.js';
import { createRng, VERSION } from '../src/logic.js';
import { TUNING as T, EDUCATION } from '../src/config.js';
import { ADVENT_ART } from '../src/advent.js';

const POOL = splashPool();
const ids = (notes) => notes.map((n) => n.id);

/** Draws n cards from a state, threading the state through. */
function draw(state, n, rng, pool = POOL) {
  const out = [];
  let s = state;
  for (let i = 0; i < n; i += 1) {
    const r = nextNote(s, pool, rng);
    out.push(r.note);
    s = r.state;
  }
  return { notes: out, state: s };
}

/** A storage stub over a Map; `fail` makes every call throw (private mode). */
function memoryStorage({ fail = false } = {}) {
  const m = new Map();
  const guard = () => {
    if (fail) throw new Error('blocked');
  };
  return {
    getItem: (k) => (guard(), m.has(k) ? m.get(k) : null),
    setItem: (k, v) => (guard(), m.set(k, String(v))),
    map: m,
  };
}

test('the catalog: unique ids, a known kind, a glyph and a string in every locale, short enough for a small card', () => {
  assert.equal(new Set(ids(SPLASH_NOTES)).size, SPLASH_NOTES.length, 'ids are unique');
  assert.ok(SPLASH_NOTES.some((n) => n.kind === 'feature') && SPLASH_NOTES.some((n) => n.kind === 'hint'));
  const caps = { en: 100, 'zh-Hans': 50 }; // ‹ › beside the card leave ~22 characters a line on a 360 px phone
  for (const n of SPLASH_NOTES) {
    assert.ok(['feature', 'hint'].includes(n.kind), `${n.id}: kind ${n.kind}`);
    assert.ok(typeof n.glyph === 'string' && n.glyph.length > 0, `${n.id} has a glyph (a renamed badge id?)`);
    for (const locale of LOCALES) {
      const s = catalogFor(locale)[n.key];
      assert.ok(typeof s === 'string' && s.length > 0, `${n.id}: ${n.key} missing in ${locale}`);
      assert.ok([...s].length <= caps[locale], `${n.id}: ${locale} is ${[...s].length} characters (cap ${caps[locale]})`);
    }
  }
  for (const locale of LOCALES) {
    for (const key of ['splashTip', 'splashNew', 'splashLoading', 'splashContinue', 'splashPrev', 'splashNext']) {
      assert.ok(catalogFor(locale)[key], `${key} in ${locale}`);
    }
  }
});

// One glyph per thing (plan 08's tables, as shipped in ACHIEVEMENTS, plus the chrome glyphs).
const BADGE_OF = {
  fiber: 'fiber_1000',
  bacteria: 'bacteria_1000',
  probiotic: 'probiotic_1000',
  postbiotic: 'postbiotic_100',
  bean: 'bean_100',
  fart: 'fart_100',
  superFart: 'super_fart_25',
  mystery: 'mystery_100',
  coin: 'coin_1000',
  toilet: 'toilet_win',
  rectum: 'win_game',
};
const CHROME_GLYPH = { trials: '\u{1F4AA}', adventGift: '🎁', online: '🌐', superQ: '\u2753', streaksAll: '📅🔥', education: '📚', profile: '👤', daily: '🌞', tournament: '🏅', shop: '💰', leaderboard: '🏆', twoPlayer: '👥', userCode: '🔑', controller: '🎮', lowPower: '🔋' };
// The one shared glyph, by name (Michael's call, 2026-11-11): the controller note and the games badge.
// The streak card pairs 📅 with 🔥, the game's streak sign (Michael at plan 36's Preview A, 2026-11-18): the pair is
// its own glyph, so the rule below (whole glyphs) lets it pass while 🔥 alone stays the score_250 badge's.
const SHARED_OK = { controller: 'games_1000' };

test('emoji: a note about a counted thing wears its badge glyph; chrome notes their chrome glyph', () => {
  for (const n of SPLASH_NOTES) {
    if (n.id in BADGE_OF) {
      const b = ACHIEVEMENTS.find((a) => a.id === BADGE_OF[n.id]);
      assert.ok(b, `${n.id}: badge ${BADGE_OF[n.id]} exists`);
      assert.equal(n.glyph, b.glyph, `${n.id} wears ${BADGE_OF[n.id]}'s glyph`);
    } else {
      assert.equal(n.glyph, CHROME_GLYPH[n.id], `${n.id}: add it to BADGE_OF or CHROME_GLYPH`);
    }
  }
});

test('emoji: no note borrows a glyph another badge means, and no two notes share one', () => {
  for (const n of SPLASH_NOTES) {
    const owners = ACHIEVEMENTS.filter((a) => a.glyph === n.glyph).map((a) => a.id);
    if (!owners.length) continue;
    const allowed = BADGE_OF[n.id] ?? SHARED_OK[n.id];
    assert.deepEqual(owners, [allowed], `${n.id}'s ${n.glyph} belongs to ${owners.join(', ')}`);
  }
  const glyphs = SPLASH_NOTES.map((n) => n.glyph);
  assert.equal(new Set(glyphs).size, glyphs.length, 'every note has its own glyph');
});

test('splashPool: every hint and only the newest featureMax features (a December day, the 🎁 card in its window)', () => {
  const features = SPLASH_NOTES.filter((n) => n.kind === 'feature');
  const hints = SPLASH_NOTES.filter((n) => n.kind === 'hint');
  const dec = splashPool(SPLASH_NOTES, T, EDUCATION, '2026-12-15');
  const dated = features.slice(0, T.splash.featureMax).filter((n) => n.from && n.from > '2026-12-15').length; // the 💪 card waits for its day (plan 33)
  assert.equal(dec.length, hints.length + Math.min(features.length, T.splash.featureMax) - dated);
  const two = splashPool(SPLASH_NOTES, { splash: { ...T.splash, featureMax: 2 } }, EDUCATION, '2026-12-15');
  assert.deepEqual(ids(two.filter((n) => n.kind === 'feature')), ids(features.slice(0, 2).filter((n) => !n.from || n.from <= '2026-12-15')), 'the newest two (listed first), less a card before its day (💪, plan 33)');
  assert.equal(two.filter((n) => n.kind === 'hint').length, hints.length);
  // The module's POOL (the real day) is one of the two shapes, so the deck tests below hold on any day (a 2027-01-01 pin too).
  const jan = splashPool(SPLASH_NOTES, T, EDUCATION, '2027-01-01');
  assert.ok([ids(dec), ids(jan)].some((x) => JSON.stringify(x) === JSON.stringify(ids(POOL))), 'POOL is the December pool or the one without the 🎁');
});

test('a first visit: the unseen features come first, as NEW, then the deck deals every other card once', () => {
  const rng = createRng(7);
  const features = POOL.filter((n) => n.kind === 'feature');
  const { notes } = draw(null, POOL.length, rng);
  assert.deepEqual(ids(notes.slice(0, features.length)), ids(features), 'features first, newest first');
  assert.ok(notes.slice(0, features.length).every((n) => n.isNew));
  assert.ok(notes.slice(features.length).every((n) => !n.isNew));
  assert.equal(new Set(ids(notes)).size, POOL.length, 'one full cycle shows every card once');
});

test('a feature is NEW once per device; afterwards it is an ordinary card in the deck', () => {
  const rng = createRng(3);
  const { notes } = draw(null, POOL.length * 4, rng);
  const fresh = notes.filter((n) => n.isNew);
  assert.equal(fresh.length, POOL.filter((n) => n.kind === 'feature').length);
  assert.equal(new Set(ids(fresh)).size, fresh.length);
  for (const f of POOL.filter((n) => n.kind === 'feature')) {
    assert.ok(notes.filter((n) => n.id === f.id).length >= 3, `${f.id} keeps coming back after its NEW showing`);
  }
});

test('the deck: each cycle shows every card once, and a reshuffle never repeats the last card', () => {
  for (const seed of [1, 2, 3, 42, 99, 1234]) {
    const rng = createRng(seed);
    const first = draw(null, POOL.length, rng); // features first, then the rest of the first cycle
    const { notes } = draw(first.state, POOL.length * 6, rng);
    for (let c = 0; c < 6; c += 1) {
      const cycle = notes.slice(c * POOL.length, (c + 1) * POOL.length);
      assert.equal(new Set(ids(cycle)).size, POOL.length, `seed ${seed}, cycle ${c}: every card once`);
    }
    const all = [...first.notes, ...notes];
    for (let i = 1; i < all.length; i += 1) assert.notEqual(all[i].id, all[i - 1].id, `seed ${seed}: card ${i} repeats`);
  }
});

test('the deck follows the pool: ids that left are dropped, ids that joined are dealt in', () => {
  const rng = createRng(11);
  const pool = POOL.slice(0, 5);
  const state = { deck: ['gone', pool[1].id, pool[2].id], known: [...ids(pool.slice(0, 4)), 'gone'], seen: ids(POOL.filter((n) => n.kind === 'feature')), last: pool[0].id };
  const { notes } = draw(state, 3, rng, pool);
  assert.ok(!ids(notes).includes('gone'), 'a stale id is never dealt');
  assert.ok(ids(notes).includes(pool[4].id), 'the id new to the pool joins the current cycle');
  assert.deepEqual(new Set(ids(notes)), new Set([pool[1].id, pool[2].id, pool[4].id]));
});

test('nextNote: junk state is cleaned, and an empty pool gives no card', () => {
  const r = nextNote({ deck: 'x', known: [1, 2], seen: null, last: 5 }, POOL, createRng(1));
  assert.ok(r.note && POOL.some((n) => n.id === r.note.id));
  assert.equal(nextNote(null, [], createRng(1)).note, null);
});

test('createBrowser: back then forward replays the same cards without drawing; only new draws move the deck', () => {
  const b = createBrowser(null, POOL, createRng(5));
  const a1 = b.forward();
  const a2 = b.forward();
  const a3 = b.forward();
  assert.ok(a1.drew && a2.drew && a3.drew);
  assert.deepEqual([a1.index, a2.index, a3.index], [0, 1, 2]);
  const stateAfter3 = a3.state;
  const back1 = b.back();
  const back2 = b.back();
  const back3 = b.back();
  assert.equal(back1.note.id, a2.note.id);
  assert.equal(back2.note.id, a1.note.id);
  assert.equal(back3.index, 0, 'back stops at the first card');
  assert.ok(!back1.drew && !back3.drew);
  const f1 = b.forward();
  const f2 = b.forward();
  assert.deepEqual([f1.note.id, f2.note.id], [a2.note.id, a3.note.id], 'forward replays the history');
  assert.ok(!f1.drew && !f2.drew);
  assert.equal(f2.state, stateAfter3, 'a replay does not touch the deck');
  const f3 = b.forward();
  assert.ok(f3.drew && f3.index === 3 && f3.state !== stateAfter3);
});

test('swipeIntent: left is next, right is prev; short or mostly vertical travel is no swipe', () => {
  const px = T.splash.swipePx;
  assert.equal(swipeIntent(-px, 0), 'next');
  assert.equal(swipeIntent(px + 30, 10), 'prev');
  assert.equal(swipeIntent(px - 1, 0), null, 'too short');
  assert.equal(swipeIntent(-(px + 10), px + 20), null, 'more vertical than horizontal');
  assert.equal(swipeIntent(0, 0), null);
  assert.equal(swipeIntent(Number.NaN, 0), null);
});

test('createSplashStore: round-trips the state; junk and a throwing storage give a fresh deck', () => {
  const storage = memoryStorage();
  const store = createSplashStore(storage);
  const { state } = draw(null, 3, createRng(2));
  store.save(state);
  assert.ok(storage.map.has(T.splash.storageKey));
  assert.deepEqual(store.load(), state);
  storage.map.set(T.splash.storageKey, '{not json');
  assert.deepEqual(store.load(), { deck: [], known: [], seen: [], last: null });
  const blocked = createSplashStore(memoryStorage({ fail: true }));
  assert.deepEqual(blocked.load(), { deck: [], known: [], seen: [], last: null });
  assert.doesNotThrow(() => blocked.save(state));
  assert.ok(nextNote(blocked.load(), POOL, createRng(1)).note, 'still deals a card');
  assert.deepEqual(createSplashStore(null).load(), { deck: [], known: [], seen: [], last: null });
});

test('without a #splash (Node) the DOM part is inert and splashReady starts the game at once', () => {
  assert.equal(startSplash(undefined, undefined), null);
  assert.doesNotThrow(() => setSplashProgress(0.5));
  let started = 0;
  splashReady(() => {
    started += 1;
  });
  assert.equal(started, 1);
});

// --- the cards' sprites ---

const ROOT = new URL('..', import.meta.url);
const BOOT = readFileSync(new URL('src/scenes/Boot.js', ROOT), 'utf8');
const pngWidth = (file) => readFileSync(new URL(`assets/${file}`, ROOT)).readUInt32BE(16);

const PLAY = readFileSync(new URL('src/scenes/Play.js', ROOT), 'utf8');

test("sprites: every card art is a file Boot loads by that exact path, or a seasonal file Play loads from ADVENT_ART.files at the same URL, so the art contract and ?v= cover it", () => {
  const withArt = SPLASH_NOTES.filter((n) => n.art);
  assert.deepEqual(ids(withArt).sort(), ['adventGift', 'bacteria', 'bean', 'coin', 'fart', 'fiber', 'mystery', 'postbiotic', 'probiotic', 'shop', 'superQ']);
  // Play's lazy load of the Christmas files (plan 17): `file + V` with V = `?v=${VERSION}`, as Boot's and splashArtUrl's.
  assert.ok(PLAY.includes('this.load.image(key, file + V)') && PLAY.includes('const V = `?v=${APP_VERSION}`;'), "Play loads ADVENT_ART.files as file + '?v=' + VERSION");
  const seasonal = new Set(Object.values(ADVENT_ART.files));
  for (const n of withArt) {
    assert.ok(existsSync(new URL(`assets/${n.art.file}`, ROOT)), `${n.id}: assets/${n.art.file} exists`);
    const boot = BOOT.includes(`'assets/${n.art.file}' + V`);
    const play = seasonal.has(`assets/${n.art.file}`);
    assert.ok(boot || play, `${n.id}: Boot loads 'assets/${n.art.file}' + V, or it is in ADVENT_ART.files`);
    if (n.id === 'adventGift') assert.ok(!boot && play, "the gift card's art is Play's seasonal sprite, never a Boot load (plan 57, D6)");
  }
  assert.equal(splashArtUrl('fiber.png'), `assets/fiber.png?v=${VERSION}`, "Boot's URL, so one download serves both");
  assert.equal(splashArtUrl('advent/advent.png'), `${ADVENT_ART.files.advent}?v=${VERSION}`, "Play's gift URL, so one download serves both");
});

test("sprites: the coin strip's frame count matches Boot's spritesheet; super fart keeps its emoji", () => {
  const coin = SPLASH_NOTES.find((n) => n.id === 'coin');
  const frameWidth = Number(/load\.spritesheet\('coin'[^)]*frameWidth: (\d+)/.exec(BOOT)?.[1]);
  assert.ok(frameWidth > 0, "Boot's coin frameWidth");
  assert.equal(coin.art.frames, pngWidth('coin.png') / frameWidth);
  assert.deepEqual(SPLASH_NOTES.find((n) => n.id === 'shop').art, coin.art, "the shop card shows the kernel too: it is the shop button's icon");
  assert.equal(SPLASH_NOTES.find((n) => n.id === 'superFart').art, undefined);
});

test('sprites: a crop is a square inside its image', () => {
  for (const n of SPLASH_NOTES.filter((x) => x.art?.crop)) {
    const [x, y, side] = n.art.crop;
    assert.ok(side > 0 && side < 1 && x >= 0 && y >= 0 && x + side <= 1 && y + side <= 1, `${n.id}: crop ${n.art.crop}`);
    assert.equal(n.art.frames, undefined, `${n.id}: a crop or a strip, not both`);
  }
});

// --- the ring ---

const S = T.splash;

test('ringTarget: the download creeps toward waitCap without reaching it; Boot fills the rest; ready is full', () => {
  assert.equal(ringTarget({ elapsedMs: 0 }), 0);
  assert.ok(Math.abs(ringTarget({ elapsedMs: S.waitHalfMs }) - S.waitCap / 2) < 1e-9, 'half of waitCap after waitHalfMs');
  let before = 0;
  for (const e of [100, 1000, 5000, 30000, 600000]) {
    const v = ringTarget({ elapsedMs: e });
    assert.ok(v > before && v < S.waitCap, `still creeping at ${e} ms (${v})`);
    before = v;
  }
  assert.equal(ringTarget({ elapsedMs: 9e9, progress: 0 }), S.waitCap);
  assert.ok(Math.abs(ringTarget({ progress: 0.5 }) - (S.waitCap + (1 - S.waitCap) / 2)) < 1e-9);
  assert.equal(ringTarget({ progress: 1 }), 1);
  assert.equal(ringTarget({ progress: 7 }), 1, 'clamped');
  assert.equal(ringTarget({ progress: 0.1, ready: true }), 1);
});

/** Steps the ring from shown to target at a fixed frame length; returns the frames' values. */
function fill(from, to, frameMs) {
  const out = [from];
  let shown = from;
  for (let i = 0; i < 2000 && shown < to; i += 1) {
    shown = ringStep(shown, to, frameMs);
    out.push(shown);
  }
  return out;
}

test('ringStep: never back, never past the target, never faster than ringMaxPerSec in a frame', () => {
  assert.equal(ringStep(0.5, 0.3, 16), 0.5, 'a lower target does not pull it back');
  assert.equal(ringStep(0.5, 0.5, 16), 0.5);
  assert.equal(ringStep(0.99, 1, 1000), 1, 'never past the target');
  for (const frameMs of [1000 / 120, 1000 / 60, 1000 / 30, 200]) {
    const values = fill(0, 1, frameMs);
    for (let i = 1; i < values.length; i += 1) {
      const dt = Math.min(frameMs, S.ringFrameCapMs) / 1000;
      assert.ok(values[i] >= values[i - 1], 'monotonic');
      assert.ok(values[i] - values[i - 1] <= S.ringMaxPerSec * dt + 1e-12, `frame ${i} at ${frameMs} ms jumps ${values[i] - values[i - 1]}`);
    }
  }
});

test('ringStep: an instant load still takes 0.6–1.1 s to fill, and the floor speed makes it finish', () => {
  for (const frameMs of [1000 / 120, 1000 / 60, 1000 / 30]) {
    const values = fill(0, 1, frameMs);
    assert.equal(values.at(-1), 1, `reaches full at ${frameMs.toFixed(1)} ms frames`);
    const ms = (values.length - 1) * frameMs;
    assert.ok(ms >= 600 && ms <= 1100, `empty to full in ${Math.round(ms)} ms at ${frameMs.toFixed(1)} ms frames`);
  }
  const tail = fill(0.999, 1, 1000 / 60);
  assert.ok(tail.length <= 3, 'a tiny gap closes within a frame or two, not asymptotically');
});

test('ringStep: a long frame (Phaser compiling) moves the ring no more than ringFrameCapMs would', () => {
  assert.equal(ringStep(0, 1, 5000), ringStep(0, 1, S.ringFrameCapMs));
  assert.equal(ringStep(0.2, 1, Number.NaN), 0.2);
  assert.equal(ringStep(0.2, 1, -10), 0.2);
});

test('the 📚 card (plan 28, 2.3) and the ❓ challenge card (plan 34) leave the pool when education is switched off (EDUCATION.enabled false); the 📅🔥 streak card (plan 36) stays', async () => {
  const { splashPool, SPLASH_NOTES } = await import('../src/splash.js');
  const { TUNING } = await import('../src/config.js');
  assert.deepEqual(SPLASH_NOTES.filter((n) => n.kind === 'feature').slice(0, 6).map((n) => n.id), ['trials', 'adventGift', 'online', 'streaksAll', 'superQ', 'education']);
  for (const day of ['2026-12-15', '2027-01-15']) {
    const on = splashPool(SPLASH_NOTES, TUNING, { enabled: true }, day).map((n) => n.id);
    const off = splashPool(SPLASH_NOTES, TUNING, { enabled: false }, day).map((n) => n.id);
    assert.ok(on.includes('education') && on.includes('superQ') && on.includes('streaksAll'), day);
    assert.ok(!off.includes('education') && !off.includes('superQ') && off.includes('streaksAll'), day);
  }
  const on = splashPool(SPLASH_NOTES, TUNING, { enabled: true }).map((n) => n.id);
  const off = splashPool(SPLASH_NOTES, TUNING, { enabled: false }).map((n) => n.id);
  assert.ok(on.includes('education') && on.includes('superQ') && on.includes('streaksAll'));
  assert.ok(!off.includes('education') && !off.includes('superQ') && off.includes('streaksAll'));
});

test('the streak card is NEW again (plan 36, Michael: "show as NEW again"): a device that saw the old card (id streaks) gets streaksAll first, as NEW; the old id leaves its deck', async () => {
  const { splashPool, nextNote } = await import('../src/splash.js');
  const pool = splashPool(SPLASH_NOTES, T, EDUCATION, '2027-01-15'); // outside December: the 🎁 card would come first
  // It has seen 💪 too (plan 33, a newer feature that would otherwise come first in January).
  const old = { deck: ['streaks', 'fiber', 'bean'], known: ['trials', 'online', 'streaks', 'superQ', 'education', 'profile', 'fiber', 'bean'], seen: ['trials', 'online', 'streaks', 'superQ', 'education', 'profile'], last: 'fiber' };
  const { note, state } = nextNote(old, pool, () => 0.5);
  assert.deepEqual([note.id, note.isNew, note.glyph], ['streaksAll', true, '📅🔥']);
  assert.ok(state.seen.includes('streaksAll') && !state.deck.includes('streaks'), 'seen now; the old id is gone from the deck');
  assert.equal(nextNote(state, pool, () => 0.5).note.isNew, false, 'NEW once only');
});

test('the battery tip (plan 28, 4.7): a hint for every device, 🔋, in Michael\'s words; Chinese too', async () => {
  const { t } = await import('../src/i18n.js');
  const n = SPLASH_NOTES.find((x) => x.id === 'lowPower');
  assert.ok(n, 'the tip is in the deck');
  assert.deepEqual([n.kind, n.glyph, n.key], ['hint', '🔋', 'splashLowPower']);
  assert.equal(t('en', 'splashLowPower'), 'Battery saver mode or low power mode can impact game performance.');
  assert.ok(t('zh-Hans', 'splashLowPower') && t('zh-Hans', 'splashLowPower') !== t('en', 'splashLowPower'), 'its own Chinese (not the English fallback)');
});

test('plan 39 (Michael, 24 Nov): the 🌐 online-races card is the newest feature after the 🎁 one, dealt first as NEW outside December on a fresh device and on one that saw every other card; 👤 profile stays out (featureMax 5)', async () => {
  const { splashPool, nextNote, SPLASH_NOTES } = await import('../src/splash.js');
  const { t } = await import('../src/i18n.js');
  const card = SPLASH_NOTES.find((n) => n.id === 'online');
  assert.deepEqual([card.kind, card.glyph, card.key], ['feature', '🌐', 'splashOnline']);
  assert.deepEqual(SPLASH_NOTES.filter((n) => n.kind === 'feature').slice(0, 3).map((n) => n.id), ['trials', 'adventGift', 'online'], 'after 💪 (plan 33) and the 🎁');
  const JAN = '2027-01-15';
  const pool = splashPool(SPLASH_NOTES, T, EDUCATION, JAN).map((n) => n.id);
  assert.ok(pool.includes('online') && !pool.includes('profile'));
  const fresh = nextNote(null, splashPool(SPLASH_NOTES, T, EDUCATION, JAN), () => 0.5);
  assert.deepEqual([fresh.note.id, fresh.note.isNew], ['trials', true], 'in January 2027 the 💪 card comes first (plan 33)');
  assert.deepEqual([nextNote(fresh.state, splashPool(SPLASH_NOTES, T, EDUCATION, JAN), () => 0.5).note.id], ['online'], 'then the 🌐 one, NEW');
  const veteran = { deck: ['fiber'], known: ['trials', 'streaksAll', 'superQ', 'education', 'profile', 'fiber'], seen: ['trials', 'streaksAll', 'superQ', 'education', 'profile'], last: 'fiber' };
  const vPool = splashPool(SPLASH_NOTES, T, EDUCATION, JAN);
  assert.deepEqual([nextNote(veteran, vPool, () => 0.5).note.id, nextNote(veteran, vPool, () => 0.5).note.isNew], ['online', true]);
  for (const loc of ['en', 'zh-Hans']) {
    const text = t(loc, 'splashOnline');
    assert.ok(text.includes('👥') && text.includes('🌐') && [...text].length <= 100, `${loc}: names 👥 and 🌐, at most 100 characters`);
  }
  assert.ok(!t('en', 'splashTwoPlayer').startsWith('On a wide screen'), 'the 👥 tip no longer says wide screens only (👥 shows on phones too)');
});

// Plan 35, 2.5: a cached load (Boot ready within ringCachedMs of the splash starting) fills the ring at
// ringFastPerSec, about 300 ms empty to full instead of 600 to 1100. A slow load keeps the old speed.
test('ringCachedLoad: ready within ringCachedMs of the start counts as a cached load; later, or a bad number, does not', () => {
  assert.equal(ringCachedLoad(0), true);
  assert.equal(ringCachedLoad(S.ringCachedMs), true);
  assert.equal(ringCachedLoad(S.ringCachedMs + 1), false);
  assert.equal(ringCachedLoad(Number.NaN), false);
  assert.equal(ringCachedLoad(-5), true, 'a clock that stepped back is still a quick load');
  assert.ok(S.ringCachedMs >= 800 && S.ringCachedMs <= 3000, 'a warm load finishes Boot in ~0.4 s, a 3 s revalidate on Slow 4G must not count');
});

test('ringStep fast: empty to full in about 300 ms at any frame rate, monotone, never past the target; the default speed is unchanged', () => {
  assert.ok(S.ringFastPerSec > S.ringMaxPerSec, 'faster than the normal top speed');
  for (const frameMs of [1000 / 120, 1000 / 60, 1000 / 30]) {
    let shown = 0;
    let frames = 0;
    while (shown < 1 && frames < 1000) {
      const next = ringStep(shown, 1, frameMs, T, true);
      assert.ok(next >= shown && next <= 1, 'monotone, never past the target');
      assert.ok(next - shown <= S.ringFastPerSec * (Math.min(frameMs, S.ringFrameCapMs) / 1000) + 1e-12, 'never faster than ringFastPerSec');
      shown = next;
      frames += 1;
    }
    assert.equal(shown, 1);
    const ms = frames * frameMs;
    assert.ok(ms >= 250 && ms <= 360, `empty to full in ${Math.round(ms)} ms at ${frameMs.toFixed(1)} ms frames`);
  }
  assert.equal(ringStep(0.5, 0.3, 16, T, true), 0.5, 'a lower target does not pull it back');
  assert.equal(ringStep(0.2, 1, 5000, T, true), ringStep(0.2, 1, S.ringFrameCapMs, T, true), 'a long frame still counts as ringFrameCapMs');
  assert.equal(ringStep(0, 1, 16), ringStep(0, 1, 16, T, false), 'fast is off unless asked for');
});

test('skipWanted (plan 35, 4.2): Settings\' Skip to home when loaded, read from the settings store; off by default, and storage that cannot be read keeps the splash', () => {
  const store = (raw) => {
    const m = new Map(raw === undefined ? [] : [[T.settingsKey, raw]]);
    return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
  };
  assert.equal(skipWanted(store()), false, 'nothing stored: the splash waits for Continue');
  assert.equal(skipWanted(store(JSON.stringify({ skipSplash: true }))), true);
  assert.equal(skipWanted(store(JSON.stringify({ skipSplash: false, sound: false }))), false);
  assert.equal(skipWanted(store(JSON.stringify({ skipSplash: 'yes' }))), false, 'junk is off');
  assert.equal(skipWanted(store('{not json')), false, 'corrupt is off');
  assert.equal(skipWanted({ getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } }), false, 'blocked storage is off');
  assert.equal(skipWanted(null), false, 'no storage is off');
});

test('the skip (plan 35, 4.2): Continue lighting presses itself when skipWanted, so the full ring shows and the failed state (retry) never skips', () => {
  const src = readFileSync(new URL('../src/splash.js', import.meta.url), 'utf8');
  const light = src.slice(src.indexOf('const light = () => {'), src.indexOf('const progress = (p) => {'));
  assert.match(light, /if \(removed \|\| isReady \|\| failedState\) return;/, 'light never runs on a failed splash');
  assert.match(light, /if \(skipWanted\(\)\) press\(\);/, 'light presses Continue itself');
  assert.ok(light.indexOf('isReady = true') < light.indexOf('skipWanted()'), 'after isReady, so press() goes on');
});

test('plan 57, D6 (Michael, 29 Nov): the 🎁 Advent gift card is the newest feature, dealt first as NEW on every device from the push, in the deck every December; featureMax keeps 📚 (6 since plan 33\'s 💪)', () => {
  const n = SPLASH_NOTES.find((x) => x.id === 'adventGift');
  assert.deepEqual([n.id, n.kind, n.glyph, n.key, n.art], ['adventGift', 'feature', '🎁', 'splashAdventGift', { file: 'advent/advent.png' }]);
  assert.equal(T.splash.featureMax, 6);
  for (const day of ['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-15', '2026-12-31', '2027-12-01', '2027-12-15']) {
    assert.equal(splashGiftDealt(day), true, day);
    const pool = splashPool(SPLASH_NOTES, T, EDUCATION, day);
    const features = ids(pool.filter((x) => x.kind === 'feature'));
    const trials = day >= T.trials.from; // December 2027 holds the 💪 card too (plan 33), seen by then on any device that played January
    assert.deepEqual(features, [...(trials ? ['trials'] : []), 'adventGift', 'online', 'streaksAll', 'superQ', 'education'], `${day}: 📚 among them`);
    const fresh = nextNote(null, pool, () => 0.5);
    assert.deepEqual([fresh.note.id, fresh.note.isNew], [trials ? 'trials' : 'adventGift', true], `${day}: a fresh device`);
    // A device that has shown every older feature and dealt part of a deck: the 🎁 card still comes first, as NEW.
    const used = { deck: ['fiber', 'bean'], known: ids(splashPool(SPLASH_NOTES, T, EDUCATION, '2027-01-15')), seen: ['trials', 'online', 'streaksAll', 'superQ', 'education', 'profile', 'daily'], last: 'coin' };
    const r = nextNote(used, pool, () => 0.5);
    assert.deepEqual([r.note.id, r.note.isNew], ['adventGift', true], `${day}: a used device`);
    assert.equal(nextNote(r.state, pool, () => 0.5).note.isNew, false, 'NEW once only');
  }
  for (const day of ['2026-11-28', '2026-01-01', '2027-01-01', '2027-06-30', '2027-11-29', '2027-11-30', 'nope']) {
    assert.equal(splashGiftDealt(day), false, day);
    const pool = splashPool(SPLASH_NOTES, T, EDUCATION, day);
    const features = ids(pool.filter((x) => x.kind === 'feature'));
    const trials = day >= T.trials.from && day !== 'nope'; // from 1 Jan 2027 the 💪 card (plan 33)
    assert.deepEqual(features, [...(trials ? ['trials'] : []), 'online', 'streaksAll', 'superQ', 'education'], `${day}: no 🎁, and 👤 profile does not come back`);
  }
  // A device that saw the card in December: it leaves the deck in January, and comes back as an ordinary card.
  const dec = splashPool(SPLASH_NOTES, T, EDUCATION, '2026-12-20');
  const jan = splashPool(SPLASH_NOTES, T, EDUCATION, '2027-01-02');
  const after = draw(null, dec.length, createRng(11), dec);
  const inJan = draw(after.state, jan.length * 2, createRng(12), jan);
  assert.ok(!ids(inJan.notes).includes('adventGift'), 'not dealt in January');
  const next = draw(inJan.state, dec.length * 2, createRng(13), splashPool(SPLASH_NOTES, T, EDUCATION, '2027-12-05'));
  assert.ok(next.notes.some((x) => x.id === 'adventGift' && !x.isNew), 'back the next December, not NEW');
  for (const loc of LOCALES) assert.ok([...t(loc, 'splashAdventGift')].length <= { en: 100, 'zh-Hans': 50 }[loc], loc);
});

test('the 💪 Trials card (plan 33, 2.3d; Q5): dealt from 1 Jan 2027, first and NEW; before it the deck is what it was; featureMax 6 keeps 📚 in January', () => {
  const card = SPLASH_NOTES.find((n) => n.id === 'trials');
  assert.deepEqual({ kind: card.kind, glyph: card.glyph, key: card.key, from: card.from }, { kind: 'feature', glyph: '\u{1F4AA}', key: 'splashTrials', from: T.trials.from });
  assert.equal(SPLASH_NOTES.filter((n) => n.kind === 'feature')[0].id, 'trials', 'the newest feature, listed first');
  const featureIds = (day) => ids(splashPool(SPLASH_NOTES, T, EDUCATION, day).filter((n) => n.kind === 'feature'));
  assert.deepEqual(featureIds('2026-12-31'), ['adventGift', 'online', 'streaksAll', 'superQ', 'education'], 'December: unchanged');
  assert.deepEqual(featureIds('2027-01-01'), ['trials', 'online', 'streaksAll', 'superQ', 'education'], 'January: 💪 in, 📚 kept, the 🎁 out of its window');
  assert.equal(T.splash.featureMax, 6);
});
