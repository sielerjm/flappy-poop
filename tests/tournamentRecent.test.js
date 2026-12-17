// Plan 74, 1.2: Recent players (D5 to D7). A pasted tournament player is kept on this device as
// { id, name, at, first } for 24 h after they last played (sliding), 7 days after they were first
// kept at most, 8 at most, newest first; guests and the host are never kept; written at Start and
// refreshed at each recorded race (D6); pruned once at page load; Sign out clears it. Only
// src/config.js and src/tournamentRecent.js name the storage keys. Synthetic ids only (rule 10).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { LEADERBOARD, TUNING as T } from '../src/config.js';
import { fakeStorage } from './support/scenes.js';
import { claimFromRecent } from '../src/tournament.js';
import { recentList, touchRecent, forgetRecent, recentOffer, recentAge, recentStore, clearRecent, pruneRecentAtLoad } from '../src/tournamentRecent.js';

const R = T.tournament.recent;
const H = 3600 * 1000;
const NOW = Date.UTC(2026, 11, 20, 12);
const id = (n) => `Synthetic${String(n).padStart(13, '0')}`; // 22 characters, like a player id
const entry = (n, at, first = at, name = `Player${n}`) => ({ id: id(n), name, at, first });
const pasted = (n, name = `Player${n}`) => ({ name, playerId: id(n), guest: false });

test('the D5 numbers and the keys: 24 h sliding, 7 days at most, 8 at most', () => {
  assert.deepEqual([R.ttlMs, R.maxAgeMs, R.max], [86400000, 604800000, 8]);
  assert.equal(LEADERBOARD.tournamentRecentKey, 'flappyPoop.tournamentRecent');
  assert.equal(LEADERBOARD.tournamentRosterKey, 'flappyPoop.tournamentRoster');
});

test('recentList keeps an entry under 24 h since it last played and under 7 days since it was first kept; the edges drop', () => {
  const list = recentList([
    entry(1, NOW - R.ttlMs + 1),
    entry(2, NOW - R.ttlMs), // 24 h exactly: gone
    entry(3, NOW - H, NOW - R.maxAgeMs + 1),
    entry(4, NOW - H, NOW - R.maxAgeMs), // first kept 7 days ago: gone however recent
  ], NOW);
  assert.deepEqual(list.map((e) => e.id), [id(3), id(1)], 'newest first');
});

test('recentList drops future dates (over 60 s ahead), malformed entries and duplicates; at most 8', () => {
  const raw = [
    entry(1, NOW + 60000), // a minute ahead: a clock's skew, kept
    entry(2, NOW + 60001),
    entry(3, NOW - H, NOW + 61000),
    entry(4, NOW - H, NOW - 2 * H),
    entry(4, NOW - 3 * H, NOW - 4 * H, 'Older'), // the same id again: the newest stays
    { id: '', name: 'x', at: NOW, first: NOW },
    { id: id(5), name: '', at: NOW, first: NOW },
    { id: id(6), name: 'x', at: 'soon', first: NOW },
    { id: id(7), name: 'x', at: NOW, first: NOW + 1 }, // first after at
    { id: 12, name: 'x', at: NOW, first: NOW },
    null,
    'junk',
  ];
  assert.deepEqual(recentList(raw, NOW).map((e) => [e.id, e.name]), [[id(1), 'Player1'], [id(4), 'Player4']]);
  assert.deepEqual(recentList(null, NOW), []);
  assert.deepEqual(recentList({ not: 'a list' }, NOW), []);
  const many = Array.from({ length: 12 }, (_, i) => entry(i + 10, NOW - i * 1000));
  assert.deepEqual(recentList(many, NOW).map((e) => e.id), many.slice(0, 8).map((e) => e.id));
  const extra = { ...entry(30, NOW), code: 'secret', extra: 1 };
  assert.deepEqual(Object.keys(recentList([extra], NOW)[0]).sort(), ['at', 'first', 'id', 'name'], 'only the four fields are kept');
});

test('touchRecent keeps pasted players at `now`, slides at, keeps first; never a guest, the host or the host\'s own id', () => {
  const host = { name: 'Me', playerId: id(99), guest: false, host: true };
  const guest = { name: 'JollyPlunger042', playerId: null, guest: true };
  let list = touchRecent([], [pasted(1), guest, host, pasted(99, 'MeAgain'), null], NOW, { hostId: id(99) });
  assert.deepEqual(list, [entry(1, NOW)]);
  list = touchRecent(list, [pasted(1, 'Renamed'), pasted(2)], NOW + 5 * H, { hostId: id(99) });
  assert.deepEqual(list, [entry(1, NOW + 5 * H, NOW, 'Renamed'), entry(2, NOW + 5 * H)], 'slid, first kept, the newest name');
  list = touchRecent(list, [pasted(2)], NOW + 6 * 24 * H, {});
  assert.deepEqual(list.map((e) => e.id), [id(2)], 'player 1 expired');
  list = touchRecent(list, [pasted(2)], NOW + 5 * H + R.maxAgeMs, {});
  assert.deepEqual(list, [entry(2, NOW + 5 * H + R.maxAgeMs)], 'a new first once the 7 days ran out');
});

test('forgetRecent, recentOffer (never a seated id or the host\'s), recentAge', () => {
  const list = [entry(1, NOW), entry(2, NOW - H), entry(3, NOW - 2 * H)];
  assert.deepEqual(forgetRecent(list, id(2)).map((e) => e.id), [id(1), id(3)]);
  assert.deepEqual(forgetRecent(list, 'nobody'), list);
  const seated = [pasted(1), null, { name: 'G', playerId: null, guest: true }];
  assert.deepEqual(recentOffer(list, seated, id(3)).map((e) => e.id), [id(2)]);
  assert.deepEqual(recentOffer(list, [], null).length, 3);
  assert.deepEqual(recentAge(NOW, NOW), { unit: 'min', n: 1 }, 'never "0 min"');
  assert.deepEqual(recentAge(NOW - 59 * 60000, NOW), { unit: 'min', n: 59 });
  assert.deepEqual(recentAge(NOW - H, NOW), { unit: 'h', n: 1 });
  assert.deepEqual(recentAge(NOW - 23.9 * H, NOW), { unit: 'h', n: 23 });
});

test('claimFromRecent seats an entry by the paste\'s duplicate rule', () => {
  assert.deepEqual(claimFromRecent(entry(1, NOW), []), { ok: true, player: { name: 'Player1', playerId: id(1), guest: false } });
  assert.deepEqual(claimFromRecent(entry(1, NOW), [pasted(1)]), { ok: false, error: 'duplicate' });
  assert.deepEqual(claimFromRecent(null, []), { ok: false, error: 'unrecognised' });
});

test('recentStore reads, touches, forgets and clears through storage; a second store (another page) sees it', () => {
  const mem = new Map();
  const a = recentStore(fakeStorage(mem));
  assert.deepEqual(a.list(NOW), []);
  a.touch([pasted(1), pasted(2)], NOW, null);
  assert.deepEqual(recentStore(fakeStorage(mem)).list(NOW + H).map((e) => e.id), [id(1), id(2)]);
  a.forget(id(1), NOW + H);
  assert.deepEqual(recentStore(fakeStorage(mem)).list(NOW + H).map((e) => e.id), [id(2)]);
  assert.equal(recentStore(fakeStorage(mem)).list(NOW + R.ttlMs).length, 0, 'read after 24 h: nothing offered');
  a.touch([pasted(3)], NOW, null);
  mem.set(LEADERBOARD.tournamentRosterKey, '{"x":1}');
  clearRecent(fakeStorage(mem));
  assert.deepEqual([mem.has(LEADERBOARD.tournamentRecentKey), mem.has(LEADERBOARD.tournamentRosterKey)], [false, false], 'Forget all and Sign out drop both keys');
});

test('blocked or full storage never throws: the page load keeps what it was told', () => {
  const blocked = fakeStorage(new Map(), { getThrows: true, setThrows: true });
  const s = recentStore(blocked);
  assert.doesNotThrow(() => s.touch([pasted(1)], NOW, null));
  assert.deepEqual(s.list(NOW).map((e) => e.id), [id(1)]);
  assert.doesNotThrow(() => clearRecent(blocked));
  assert.doesNotThrow(() => pruneRecentAtLoad(NOW, blocked));
  assert.doesNotThrow(() => recentStore(null).list(NOW));
});

test('pruneRecentAtLoad writes the pruned list back, removes an emptied key and leaves a clean one alone', () => {
  const mem = new Map();
  mem.set(LEADERBOARD.tournamentRecentKey, JSON.stringify([entry(1, NOW - H), entry(2, NOW - R.ttlMs - 1), { junk: true }]));
  pruneRecentAtLoad(NOW, fakeStorage(mem));
  assert.deepEqual(JSON.parse(mem.get(LEADERBOARD.tournamentRecentKey)), [entry(1, NOW - H)]);
  const writes = [];
  const watched = fakeStorage(mem);
  const set = watched.setItem;
  watched.setItem = (k, v) => { writes.push(k); set(k, v); };
  pruneRecentAtLoad(NOW, watched);
  assert.deepEqual(writes, [], 'nothing to prune: no write');
  pruneRecentAtLoad(NOW + R.ttlMs, fakeStorage(mem));
  assert.equal(mem.has(LEADERBOARD.tournamentRecentKey), false, 'all expired: the key is gone');
  mem.set(LEADERBOARD.tournamentRecentKey, 'not json');
  pruneRecentAtLoad(NOW, fakeStorage(mem));
  assert.equal(mem.has(LEADERBOARD.tournamentRecentKey), false);
});

test('main.js prunes Recent once at boot', () => {
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(main, /import \{ pruneRecentAtLoad \} from '\.\/tournamentRecent\.js';/);
  assert.equal(main.match(/pruneRecentAtLoad\(/g)?.length, 1);
});

test('only src/config.js and src/tournamentRecent.js name the Recent and roster keys (D5: no id outside Recent)', () => {
  const root = new URL('../src/', import.meta.url).pathname;
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (name.endsWith('.js')) files.push(path);
    }
  };
  walk(root);
  const naming = files
    .filter((f) => /tournamentRecentKey|tournamentRosterKey|flappyPoop\.tournamentRecent|flappyPoop\.tournamentRoster/.test(readFileSync(f, 'utf8')))
    .map((f) => relative(root, f))
    .sort();
  assert.deepEqual(naming, ['config.js', 'tournamentRecent.js']);
});

test('the panel seats from Recent, touches it at Start and at each recorded race, and Sign out clears it', () => {
  const panel = readFileSync(new URL('../src/ui/tournamentPanel.js', import.meta.url), 'utf8');
  const save = readFileSync(new URL('../src/ui/savePanel.js', import.meta.url), 'utf8');
  const fn = (src, name) => src.slice(src.indexOf(`function ${name}(`), src.indexOf('\n}\n', src.indexOf(`function ${name}(`)));
  assert.match(fn(panel, 'onStart'), /recentStore\(\)\.touch\(/);
  assert.match(fn(panel, 'onRace'), /recentStore\(\)\.touch\(/);
  assert.match(panel, /claimFromRecent\(/);
  assert.match(fn(save, 'onLogOut'), /clearRecent\(\)/);
});

// ---- plan 74, 1.6: the same players after a reload
import { rosterStore } from '../src/tournamentRecent.js';

const hostSave = { name: 'Me', id: id(99) };
const lineup = () => [
  { name: 'Me', playerId: id(99), guest: false, host: true },
  { name: 'Grandma', playerId: null, guest: true, named: true },
  pasted(1),
  { name: 'JollyPlunger042', playerId: null, guest: true },
];

test('the roster keeps names only for guests, the host as a flag, pasted players as Recent ids; a reload brings the same lineup back', () => {
  const mem = new Map();
  recentStore(fakeStorage(mem)).touch(lineup(), NOW, id(99));
  rosterStore(fakeStorage(mem)).save(lineup(), NOW);
  const stored = JSON.parse(mem.get(LEADERBOARD.tournamentRosterKey));
  assert.deepEqual(stored, { at: NOW, rows: [{ host: true }, { guest: true, name: 'Grandma' }, { id: id(1) }, { guest: true, name: 'JollyPlunger042' }] });
  assert.ok(!JSON.stringify(stored).includes(id(99)), 'no host id in it (D5: no id outside Recent)');
  const back = rosterStore(fakeStorage(mem)).load(NOW + H, hostSave);
  assert.deepEqual(back, [
    { name: 'Me', playerId: id(99), guest: false, host: true },
    { name: 'Grandma', playerId: null, guest: true, named: true },
    { name: 'Player1', playerId: id(1), guest: false },
    { name: 'JollyPlunger042', playerId: null, guest: true, named: true },
  ]);
});

test('an expired roster (24 h after Start) or a broken one restores nothing; a dropped Recent entry comes back as an empty row; no username, no host row', () => {
  const mem = new Map();
  recentStore(fakeStorage(mem)).touch(lineup(), NOW, id(99));
  rosterStore(fakeStorage(mem)).save(lineup(), NOW);
  assert.equal(rosterStore(fakeStorage(mem)).load(NOW + R.ttlMs, hostSave), null, '24 h after Start: gone');
  recentStore(fakeStorage(mem)).forget(id(1), NOW + H);
  rosterStore(fakeStorage(mem)).save(lineup(), NOW + H); // a new Start, then the entry is forgotten again below
  mem.set(LEADERBOARD.tournamentRecentKey, '[]');
  const back = rosterStore(fakeStorage(mem)).load(NOW + 2 * H, { name: '' });
  assert.deepEqual(back.map((p) => p?.name ?? null), [null, 'Grandma', null, 'JollyPlunger042']);
  for (const raw of ['junk', '{"at":"x","rows":[]}', JSON.stringify({ at: NOW + 3 * 60000, rows: [{ host: true }] }), JSON.stringify({ at: NOW, rows: [{ guest: true, name: '' }, 7] })]) {
    mem.set(LEADERBOARD.tournamentRosterKey, raw);
    const r = rosterStore(fakeStorage(mem)).load(NOW, hostSave);
    assert.ok(r === null || r.every((p) => p === null), raw);
  }
});

test('the roster is pruned at load with Recent; forgetting a Recent entry (✕) and Forget all clear it', () => {
  const mem = new Map();
  recentStore(fakeStorage(mem)).touch(lineup(), NOW, id(99));
  rosterStore(fakeStorage(mem)).save(lineup(), NOW);
  pruneRecentAtLoad(NOW + H, fakeStorage(mem));
  assert.ok(mem.has(LEADERBOARD.tournamentRosterKey), 'still live');
  pruneRecentAtLoad(NOW + R.ttlMs, fakeStorage(mem));
  assert.equal(mem.has(LEADERBOARD.tournamentRosterKey), false, 'expired: gone at load');
  recentStore(fakeStorage(mem)).touch(lineup(), NOW, id(99));
  rosterStore(fakeStorage(mem)).save(lineup(), NOW);
  recentStore(fakeStorage(mem)).forget(id(1), NOW + H);
  assert.equal(mem.has(LEADERBOARD.tournamentRosterKey), false, '✕ clears the roster too');
  rosterStore(fakeStorage(mem)).save(lineup(), NOW);
  clearRecent(fakeStorage(mem));
  assert.equal(mem.has(LEADERBOARD.tournamentRosterKey), false);
});

test('the load-time prune strips a roster id whose Recent entry is gone (D5: no id outside Recent); a live one stays', () => {
  const mem = new Map();
  const first = NOW - 7 * 24 * H + H; // first kept 1 h short of the 7-day limit
  mem.set(LEADERBOARD.tournamentRecentKey, JSON.stringify([entry(1, NOW, first)]));
  rosterStore(fakeStorage(mem)).save(lineup(), NOW);
  pruneRecentAtLoad(NOW + H / 2, fakeStorage(mem));
  assert.ok(mem.get(LEADERBOARD.tournamentRosterKey).includes(id(1)), 'its Recent entry still lives: the reference stays');
  pruneRecentAtLoad(NOW + 2 * H, fakeStorage(mem));
  assert.equal(mem.has(LEADERBOARD.tournamentRecentKey), false, 'Recent is gone at the 7-day limit');
  const raw = mem.get(LEADERBOARD.tournamentRosterKey);
  assert.ok(raw, 'the roster itself is still live (24 h after Start)');
  assert.ok(!raw.includes(id(1)), `no id outside Recent: ${raw}`);
  const back = rosterStore(fakeStorage(mem)).load(NOW + 2 * H, hostSave);
  assert.deepEqual(back.map((p) => p?.name ?? null), ['Me', 'Grandma', null, 'JollyPlunger042'], 'the pasted seat comes back empty');
});

test('the panel writes the roster at Start and offers "Same players as last time" on a fresh page', () => {
  const panel = readFileSync(new URL('../src/ui/tournamentPanel.js', import.meta.url), 'utf8');
  const fn = (name) => panel.slice(panel.indexOf(`function ${name}(`), panel.indexOf('\n}\n', panel.indexOf(`function ${name}(`)));
  assert.match(fn('onStart'), /rosterStore\(\)\.save\(/);
  assert.match(panel, /tournamentSamePlayers/);
});

// ---- plan 74, 2.1: a Saved guest (D18 (a), D17 (d)): kept from Save as any pasted player, with a `saved` mark (the
// Code button rebuilds its code while the entry lives). A guest is still never kept.
test('touchRecent with saved: the entry carries saved: true, later touches keep it; only true is kept; a guest never', () => {
  let list = touchRecent([], [pasted(5, 'GrandmaRose')], NOW, { saved: true });
  assert.deepEqual(list, [{ ...entry(5, NOW, NOW, 'GrandmaRose'), saved: true }]);
  list = touchRecent(list, [pasted(5, 'GrandmaRose'), pasted(6)], NOW + H, {});
  assert.deepEqual(list, [{ ...entry(5, NOW + H, NOW, 'GrandmaRose'), saved: true }, entry(6, NOW + H)], 'the mark stays; a pasted player has none');
  assert.deepEqual(touchRecent([], [{ name: 'JollyPlunger042', playerId: null, guest: true }], NOW, { saved: true }), [], 'a guest is never kept');
  assert.deepEqual(recentList([{ ...entry(7, NOW), saved: 'yes' }], NOW), [entry(7, NOW)], 'only saved: true survives a read');
});

test('recentStore.touch(players, now, hostId, { saved }) writes the mark; a second store (another page) sees it', () => {
  const storage = fakeStorage();
  recentStore(storage).touch([pasted(8, 'Saved8')], NOW, null, { saved: true });
  assert.deepEqual(recentStore(storage).list(NOW), [{ ...entry(8, NOW, NOW, 'Saved8'), saved: true }]);
});

test('stage 2 review: the cap of 8 keeps a Saved player (D17 (d), Code while it lives): older pasted players go first; the list stays newest first and its mark survives Start', () => {
  const saved = { ...entry(1, NOW - 5 * H), saved: true };
  const list = [saved, ...[2, 3, 4, 5, 6, 7, 8].map((n) => entry(n, NOW - H + n))];
  const after = touchRecent(list, [pasted(9)], NOW); // a ninth player: one must go
  assert.equal(after.length, R.max);
  assert.ok(after.some((e) => e.id === id(1) && e.saved === true), 'the Saved player stays, marked');
  assert.ok(!after.some((e) => e.id === id(2)), 'the oldest pasted player goes instead');
  assert.deepEqual(after.map((e) => e.at), [...after.map((e) => e.at)].sort((a, b) => b - a), 'newest first');
  const started = touchRecent(after, [{ name: 'Player1', playerId: id(1), guest: false }, pasted(9)], NOW + 1);
  assert.ok(started.find((e) => e.id === id(1))?.saved, 'Start\'s touch keeps the mark');
  const allSaved = [...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => ({ ...entry(n, NOW - n), saved: true }))];
  assert.deepEqual(recentList(allSaved, NOW).map((e) => e.id), [1, 2, 3, 4, 5, 6, 7, 8].map(id), 'nine Saved: the newest eight');
});
