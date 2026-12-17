// The tournament lobby's first rows (plan 39, 1.6e; Michael's ask with Preview A, item 36, accepted in
// Preview C): a player with a username opens the lobby on row 1 as themselves, as if Use my player
// was tapped (an id made for a save that has none, as that button does), with a guest on row 2; with
// no username, two guests as before. Over a running Versus (the local lobby). The panel keeps its
// roster between opens in one page load (by design: the players stay for the next race), so each case
// opens a fresh copy of the module on a fresh fake DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeGame, installPanelDom, textOf } from './support/panelDom.js';
import { t } from '../src/i18n.js';

let body = null;
let closeTournamentPanel = () => {};
let fresh = 0;
const el = (id) => body.find(id);

async function open(save, extra = {}) {
  body = installPanelDom();
  const panel = await import(`../src/ui/tournamentPanel.js?case=${(fresh += 1)}`);
  closeTournamentPanel = panel.closeTournamentPanel;
  const stored = [];
  const play = { getSaveState: () => save, setSaveState: (s) => (stored.push(s), (save = s)), checkNameAvailable: async () => true, ...extra };
  const game = fakeGame({ versus: { leave() {} }, active: true });
  panel.openTournamentPanel({ game, locale: 'en', play, timers: { setInterval: () => 1, clearInterval() {} } });
  return { stored, row: (i) => textOf(el(`tour-slot-${i}`)) };
}

test('a player with a username starts as row 1, tagged (you); row 2 is a guest; Use my player is taken', async () => {
  const k = await open({ name: 'PlopMaster', id: 'p-123' });
  assert.ok(k.row(0).startsWith('PlopMaster') && k.row(0).includes(t('en', 'tournamentHostTag')), k.row(0));
  assert.ok(k.row(1).includes(t('en', 'tournamentGuestTag')), k.row(1));
  assert.deepEqual(k.stored, [], 'an id already there: the save is left alone');
  // Clearing row 1 brings back the empty row, and its Use my player.
  el('tour-clear-0').click();
  assert.equal(el('tour-me-0')?.disabled, false);
  closeTournamentPanel();
});

test('a username with no id yet: the id is made and stored, as Use my player does', async () => {
  const k = await open({ name: 'PlopMaster' });
  assert.ok(k.row(0).startsWith('PlopMaster'));
  assert.equal(k.stored.length, 1);
  assert.match(String(k.stored[0].id ?? ''), /.{8,}/);
  closeTournamentPanel();
});

test('no username: two guests, as before', async () => {
  for (const save of [{ name: '' }, {}, null]) {
    const k = await open(save);
    assert.ok(k.row(0).includes(t('en', 'tournamentGuestTag')) && k.row(1).includes(t('en', 'tournamentGuestTag')), JSON.stringify(save));
    closeTournamentPanel();
  }
});

// ---- plan 74, 1.8: Recent, the guest name field, Up next and the restored roster, in the panel's DOM.
// Synthetic ids only (rule 10). Each case puts its own localStorage on globalThis (browserStorage reads it).
import { fakeStorage } from './support/scenes.js';
import { LEADERBOARD } from '../src/config.js';
import { createTournament } from '../src/tournament.js';
import { createRng } from '../src/logic.js';

const sid = (n) => `Synthetic${String(n).padStart(13, '0')}`;
const MIN = 60000;

function withStorage(seed = {}) {
  const mem = new Map(Object.entries(seed).map(([k, v]) => [k, JSON.stringify(v)]));
  globalThis.localStorage = fakeStorage(mem);
  return mem;
}
const recentOf = (...names) => names.map((name, k) => ({ id: sid(k + 1), name, at: Date.now() - (k + 1) * MIN, first: Date.now() - (k + 1) * MIN }));

test('Recent: one entry seats at once from an empty row; several open the picker (Add, ✕, Forget all); the host\'s own id is never offered', async () => {
  const mem = withStorage({ [LEADERBOARD.tournamentRecentKey]: [...recentOf('Priya'), { id: 'p-123', name: 'PlopMaster', at: Date.now() - MIN, first: Date.now() - MIN }] });
  const k = await open({ name: 'PlopMaster', id: 'p-123' });
  await el('tour-clear-1').click();
  await el('tour-recent-1').click();
  assert.ok(k.row(1).startsWith('Priya') && !k.row(1).includes(t('en', 'tournamentGuestTag')), k.row(1));
  assert.equal(el('tour-recent-picker') ?? el('tour-recent-note'), null, 'one entry: no picker');
  await el('tour-clear-0').click(); // the host's row empty: its own id (kept by mistake in Recent) is still never offered
  assert.equal(el('tour-recent-0'), null, 'the host\'s id: no Recent button');
  closeTournamentPanel();
  mem.set(LEADERBOARD.tournamentRecentKey, JSON.stringify(recentOf('Priya', 'Ollie', 'Grandma Rose')));
  const k2 = await open({ name: '' });
  await el('tour-clear-0').click();
  await el('tour-recent-0').click();
  assert.ok(el('tour-recent-note') && el('tour-recent-add-2') && !el('tour-recent-add-3'), 'three entries: the picker');
  await el('tour-recent-forget-0').click();
  assert.deepEqual(JSON.parse(mem.get(LEADERBOARD.tournamentRecentKey)).map((e) => e.name), ['Ollie', 'Grandma Rose'], '✕ forgets Priya on the device');
  await el('tour-recent-add-1').click();
  assert.ok(k2.row(0).startsWith('Grandma Rose'), k2.row(0));
  await el('tour-clear-1').click();
  await el('tour-recent-1').click(); // Ollie alone is left: seated at once
  assert.ok(k2.row(1).startsWith('Ollie'), k2.row(1));
  await el('tour-clear-1').click();
  await el('tour-clear-0').click();
  await el('tour-recent-0').click();
  await el('tour-recent-forget-all').click();
  assert.equal(mem.has(LEADERBOARD.tournamentRecentKey), false, 'Forget all');
  assert.equal(el('tour-recent-0'), null, 'nothing left to offer');
  closeTournamentPanel();
  delete globalThis.localStorage;
});

test('a guest\'s name: the field renames the row; a blocked or taken name is refused with a line; the row stays a guest', async () => {
  withStorage();
  const k = await open({ name: 'PlopMaster', id: 'p-123' });
  await el('tour-name-1').click();
  el('tour-name-input-1').value = 'PlopMaster';
  await el('tour-name-ok-1').click();
  assert.equal(textOf(el('tour-status')), t('en', 'tournamentDuplicate'));
  el('tour-name-input-1').value = '  Grandma  ';
  await el('tour-name-ok-1').click();
  assert.ok(k.row(1).startsWith('Grandma') && k.row(1).includes(t('en', 'tournamentGuestTag')), k.row(1));
  assert.equal(el('tour-name-input-1'), null, 'the field closes');
  closeTournamentPanel();
  delete globalThis.localStorage;
});

test('Up next: the bracket\'s Play shows the round, each half\'s player and keys; Back returns to the bracket, Play starts the race', async () => {
  withStorage();
  body = installPanelDom();
  const panel = await import(`../src/ui/tournamentPanel.js?case=${(fresh += 1)}`);
  const races = [];
  const game = fakeGame({ versus: { leave() {}, restartWith: (m) => races.push(m) }, active: true });
  game.registry.set('tournament', { tour: createTournament([{ name: 'Ann', playerId: null, guest: true }, { name: 'Bo', playerId: null, guest: true }], createRng(1)), matchId: null });
  panel.openTournamentPanel({ game, locale: 'en', play: { getSaveState: () => ({ name: '' }) }, timers: { setInterval: () => 1, clearInterval() {} } });
  await el('tour-play').click();
  assert.equal(races.length, 0);
  const left = textOf(el('tour-upnext-left'));
  const right = textOf(el('tour-upnext-right'));
  assert.ok(textOf(el('tour-upnext-round')).length > 0);
  assert.ok(left.includes(t('en', 'tournamentLeftHalf')) && right.includes(t('en', 'tournamentRightHalf')), `${left} | ${right}`);
  assert.ok(/Ann|Bo/.test(left) && /Ann|Bo/.test(right) && left.includes(t('en', 'tournamentKeySpace')) && right.includes(t('en', 'tournamentKeyEnter')), `${left} | ${right}`);
  await el('tour-upnext-back').click();
  assert.ok(el('tour-play') && !el('tour-upnext-play'), 'Back: the bracket again');
  await el('tour-play').click();
  await el('tour-upnext-play').click();
  assert.equal(races.length, 1, 'Play starts the race');
  panel.closeTournamentPanel();
  delete globalThis.localStorage;
});

test('Same players as last time: shown on a fresh page with a live roster, restores it (an empty row where Recent lost the player), gone once used; never for an expired roster', async () => {
  const at = Date.now() - 60 * MIN;
  const roster = { at, rows: [{ host: true }, { guest: true, name: 'Grandma' }, { id: sid(1) }, { id: sid(9) }] };
  const mem = withStorage({ [LEADERBOARD.tournamentRecentKey]: recentOf('Priya'), [LEADERBOARD.tournamentRosterKey]: roster });
  const k = await open({ name: 'PlopMaster', id: 'p-123' });
  assert.equal(textOf(el('tour-same-players')), t('en', 'tournamentSamePlayers'));
  await el('tour-same-players').click();
  assert.ok(k.row(0).startsWith('PlopMaster') && k.row(1).startsWith('Grandma') && k.row(2).startsWith('Priya'), [0, 1, 2].map(k.row).join(' | '));
  assert.ok(el('tour-guest-3') && el('tour-paste-btn-3'), 'row 4 comes back empty (its Guest and Paste code buttons)');
  assert.equal(el('tour-start').disabled, true, 'Start waits for the empty row');
  assert.equal(el('tour-same-players'), null, 'used: gone');
  closeTournamentPanel();
  mem.set(LEADERBOARD.tournamentRosterKey, JSON.stringify({ ...roster, at: Date.now() - 25 * 60 * MIN }));
  await open({ name: 'PlopMaster', id: 'p-123' });
  assert.equal(el('tour-same-players'), null, 'expired: not offered');
  closeTournamentPanel();
  delete globalThis.localStorage;
});

// ---- plan 74, 2.1: guest Save (D16 to D21). The host's save is never read or written: a host save with no id is the
// case where ensureId would write (save.js), so a byte check there cannot pass by accident.
import { SAVE_KEY, importCode } from '../src/save.js';

test('guest Save: the field holds the row\'s name (D16); the board check gets the row\'s new id; the row is seated as a player with its code card; Recent keeps it, saved; the host\'s save byte-identical', async () => {
  const mem = withStorage();
  const hostRaw = JSON.stringify({ schema: 3, name: '', top: [], exportedAt: null });
  mem.set(SAVE_KEY, hostRaw);
  const checks = [];
  const k = await open({ name: '' }, { checkNameAvailable: async (name, id) => (checks.push([name, id]), true) });
  const guestName = textOf(el('tour-name-1')).split(' ')[0];
  await el('tour-save-1').click();
  assert.equal(el('tour-save-input-1').value, guestName, 'D16: filled with the row\'s name');
  el('tour-save-input-1').value = 'GrandmaRose';
  await el('tour-save-ok-1').click();
  assert.equal(checks.length, 1);
  const [checkedName, newId] = checks[0];
  assert.equal(checkedName, 'GrandmaRose');
  assert.match(newId, /^[A-Za-z0-9_-]{22}$/);
  assert.ok(k.row(1).startsWith('GrandmaRose') && !k.row(1).includes(t('en', 'tournamentGuestTag')), k.row(1));
  const code = textOf(el('tour-code-text-1'));
  const back = await importCode(code, { storage: { getItem: () => null, setItem() {}, removeItem() {} }, local: { id: null, name: '', top: [], exportedAt: null } });
  assert.equal(back.state.id, newId, 'the code carries the id the board was asked about');
  assert.equal(back.state.name, 'GrandmaRose');
  const kept = JSON.parse(mem.get(LEADERBOARD.tournamentRecentKey));
  assert.deepEqual(kept.map((e) => [e.id, e.name, e.saved]), [[newId, 'GrandmaRose', true]], 'D18: kept at Save, marked saved');
  await el('tour-code-done-1').click();
  assert.equal(el('tour-code-1'), null, 'Done closes the card');
  assert.ok(k.row(1).startsWith('GrandmaRose'), 'the row stays seated');
  await el('tour-code-btn-1').click();
  assert.equal((await importCode(textOf(el('tour-code-text-1')), { storage: { getItem: () => null, setItem() {}, removeItem() {} }, local: { id: null, name: '', top: [], exportedAt: null } })).state.id, newId, 'D17 (d): Code shows it again');
  assert.equal(mem.get(SAVE_KEY), hostRaw, 'the host\'s save: byte-identical');
  assert.deepEqual(k.stored, [], 'and never set through Play');
  closeTournamentPanel();
  delete globalThis.localStorage;
});
