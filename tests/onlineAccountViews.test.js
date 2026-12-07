// The online sign-in screens (plan 39, 1.6a; Preview B, item 37) on the fake DOM: each view built from
// its state, taps turned into src/onlineAccount.js calls, results drawn back (status lines, the
// next view). The account is a fake that records its calls.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { El, installDom } from './support/dom.js';
import { catalogFor, t } from '../src/i18n.js';
import { accountBody, accountCss, accountNotes, createAccountState, devicesButton, enterOnline, keypad, pairCodeLeft, KEY_FLASH_MS } from '../src/ui/onlineAccountViews.js';

installDom();

function harness(answers = {}, st = createAccountState()) {
  const calls = [];
  const account = new Proxy(
    {},
    {
      get: (_, fn) => async (...args) => {
        calls.push([fn, ...args]);
        const a = answers[fn];
        return typeof a === 'function' ? a(...args) : a;
      },
    },
  );
  const root = new El('div');
  const ui = {
    tr: (k) => t('en', k),
    now: () => ui.clock,
    clock: 1000,
    confirmMs: 3000,
    status: { text: '', kind: '' },
    linked: null,
    setStatus: (text, kind = '') => (ui.status = { text, kind }),
    rerender: () => {
      root.children = [];
      root.append(...accountBody(ui, st, account, () => (st.view = 'home')));
    },
    onLinked: (r) => (ui.linked = r),
  };
  ui.rerender();
  return { ui, st, account, calls, root, find: (id) => root.find(id) };
}

const text = (el) => (el ? [el.textContent, ...el.children.map((c) => (c instanceof El ? text(c) : String(c)))].join('') : '');

test('enter: Connecting first, then the home with the link result handed to the panel', async () => {
  let release;
  const gate = new Promise((r) => (release = r));
  const k = harness({ enter: () => gate.then(() => ({ ok: true, view: 'home', name: 'PlopMaster', trusted: true, demoted: false, blocked: false })) });
  const p = enterOnline(k.ui, k.st, k.account);
  assert.equal(k.st.view, 'linking');
  assert.ok(k.find('tour-linking'));
  release();
  await p;
  assert.equal(k.st.view, 'home');
  assert.equal(k.ui.linked.name, 'PlopMaster');
  assert.equal(k.st.trusted, true);
});

test('enter: a refusal shows its message as an error and no home', async () => {
  const k = harness({ enter: { ok: false, errorKey: 'onlineSignInLimited' } });
  await enterOnline(k.ui, k.st, k.account);
  assert.equal(k.st.view, 'failed');
  assert.deepEqual(k.ui.status, { text: t('en', 'onlineSignInLimited'), kind: 'error' });
  assert.equal(k.ui.linked, null);
});

test('enter: no username shows the name field; a taken one also says so', async () => {
  const k = harness({ enter: { ok: true, view: 'noname', errorKey: 'onlineNameTaken', blocked: false } });
  await enterOnline(k.ui, k.st, k.account);
  assert.equal(k.st.view, 'noname');
  assert.ok(k.find('tour-name'));
  assert.equal(k.ui.status.text, t('en', 'onlineNameTaken'));
});

test('the name field: Save claims what was typed; a refusal keeps the field, a link opens the home', async () => {
  const k = harness({ claim: (name) => (name === 'ab' ? { ok: false, errorKey: 'saveNameShort' } : { ok: true, view: 'home', name, trusted: true, demoted: false, blocked: false }) }, { ...createAccountState(), view: 'noname' });
  k.find('tour-name').value = 'ab';
  await k.find('tour-name-save').click();
  assert.deepEqual(k.calls.at(-1), ['claim', 'ab']);
  assert.equal(k.st.view, 'noname');
  assert.deepEqual(k.ui.status, { text: t('en', 'saveNameShort'), kind: 'error' });
  k.ui.rerender();
  assert.equal(k.find('tour-name').value, 'ab'); // the draft survives the redraw
  k.find('tour-name').value = 'FreshPoop';
  await k.find('tour-name-save').click();
  assert.equal(k.st.view, 'home');
  assert.equal(k.ui.linked.name, 'FreshPoop');
});

test('home notes: a demotion, blocked storage; a device waiting to pair gets none (3.8: it races and its races are saved)', () => {
  const k = harness();
  const ids = (st) => accountNotes(k.ui, { ...createAccountState(), ...st }).map((e) => e.id);
  assert.deepEqual(ids({ trusted: true }), []);
  assert.deepEqual(ids({ trusted: false }), []);
  assert.equal(catalogFor('en').onlinePendingHome, undefined, 'its string is gone');
  assert.equal(catalogFor('zh-Hans').onlinePendingHome, undefined);
  assert.deepEqual(ids({ trusted: false, demoted: true }), ['tour-demoted']);
  assert.deepEqual(ids({ trusted: true, blocked: true }), ['tour-blocked']);
});

test('📱 Devices on a paired device: one row each, this device first without Remove; days in words', async () => {
  const rows = [{ uid: 'u-me', me: true, trusted: true, days: 0 }, { uid: 'u-2', me: false, trusted: true, days: 3 }, { uid: 'u-3', me: false, trusted: false, days: 0 }];
  const k = harness({ devices: { ok: true, rows } }, { ...createAccountState(), view: 'home', trusted: true });
  const btn = devicesButton(k.ui, k.st, k.account);
  await btn.find('tour-devices').click();
  assert.equal(k.st.view, 'devices');
  assert.equal(k.find('tour-dev-rm-0'), null);
  assert.match(text(k.find('tour-dev-0')), /This device · paired/);
  assert.match(text(k.find('tour-dev-1')), /Device 2 · paired.*last online 3 days ago/);
  assert.match(text(k.find('tour-dev-2')), /Device 3 · waiting to pair.*added today/);
});

test('Remove asks twice, then removes that uid; a slow second tap only re-arms', async () => {
  const rows = [{ uid: 'u-me', me: true, trusted: true, days: 0 }, { uid: 'u-2', me: false, trusted: true, days: 3 }];
  const k = harness({ remove: { ok: true, left: false } }, { ...createAccountState(), view: 'devices', trusted: true, rows });
  k.ui.rerender();
  await k.find('tour-dev-rm-1').click();
  assert.equal(k.calls.length, 0);
  assert.deepEqual(k.ui.status, { text: t('en', 'onlineRemoveConfirm'), kind: 'error' });
  k.ui.clock += 5000; // past confirmMs
  await k.find('tour-dev-rm-1').click();
  assert.equal(k.calls.length, 0);
  await k.find('tour-dev-rm-1').click();
  assert.deepEqual(k.calls.at(-1), ['remove', 'u-2', { me: false }]);
  assert.equal(k.st.rows.length, 1);
  assert.deepEqual(k.ui.status, { text: t('en', 'onlineRemoved'), kind: 'ok' });
});

test('Pair a new device shows the six digits grouped (a leading zero kept) and their countdown', async () => {
  const k = harness({ pairCode: { ok: true, code: '042913', expiresAt: 1000 + 600000 } }, { ...createAccountState(), view: 'devices', trusted: true, rows: [] });
  k.ui.rerender();
  await k.find('tour-pair-new').click();
  assert.equal(k.st.view, 'paircode');
  assert.equal(text(k.find('tour-pair-code')), '042 913');
  assert.equal(pairCodeLeft(k.ui, k.st), t('en', 'onlinePairCodeExpires').replace('{time}', '10:00'));
});

test('a waiting device: the keypad pairs once six digits are in; a wrong code says the tries left', async () => {
  const k = harness(
    { pair: (code) => (code === '305118' ? { ok: true } : { ok: false, errorKey: 'onlinePairWrong', left: 4 }), devices: { ok: true, rows: [{ uid: 'u-me', me: true, trusted: true, days: 0 }] } },
    { ...createAccountState(), view: 'devices', trusted: false },
  );
  k.ui.rerender();
  assert.ok(k.find('tour-remove-me'));
  for (const d of '11111') await k.find(`tour-key-${d}`).click();
  assert.equal(k.find('tour-key-go').disabled, true);
  await k.find('tour-key-1').click();
  assert.equal(k.find('tour-key-go').disabled, false);
  await k.find('tour-key-go').click();
  assert.deepEqual(k.calls.at(-1), ['pair', '111111']);
  assert.deepEqual(k.ui.status, { text: 'Wrong code. 4 tries left.', kind: 'error' });
  assert.equal(k.st.typed, '');
  for (const d of '305118') await k.find(`tour-key-${d}`).click();
  await k.find('tour-key-go').click();
  assert.equal(k.st.trusted, true);
  assert.equal(k.st.view, 'devices');
  assert.deepEqual(k.ui.status, { text: t('en', 'onlinePairedOk'), kind: 'ok' });
});

test('Remove this device (twice) leaves online play', async () => {
  const k = harness({ remove: { ok: true, left: true } }, { ...createAccountState(), view: 'devices', trusted: false });
  k.ui.rerender();
  await k.find('tour-remove-me').click();
  await k.find('tour-remove-me').click();
  assert.deepEqual(k.calls.at(-1), ['remove', null, { me: true }]);
  assert.equal(k.st.view, 'left');
  assert.deepEqual(k.ui.status, { text: t('en', 'onlineRemovedThis'), kind: 'ok' });
});

test('the keypad: ⌫ takes the last digit, a seventh is ignored', async () => {
  const st = { ...createAccountState(), typed: '' };
  const root = new El('div');
  const ui = { setStatus() {}, rerender: () => ((root.children = []), root.append(...keypad(ui, st, 'Go', () => {}))) };
  ui.rerender();
  for (const d of '1234567') await root.find(`tour-key-${d}`).click();
  assert.equal(st.typed, '123456');
  await root.find('tour-key-back').click();
  assert.equal(st.typed, '12345');
});

test('🏁 Recent races (2.5, Preview F3): beside 📱 Devices on the home; the rival row, one row per race, a private note, Back', async () => {
  const history = {
    ok: true,
    rival: { name: 'JollyPlunger042', meetings: 7, losses: 4 },
    recent: [
      { name: 'JollyPlunger042', result: 'won', mine: 412, theirs: 377, days: 0 },
      { name: 'SirFlushALot', result: 'draw', mine: 260, theirs: 260, days: 1 },
      { name: 'BeanCounter', result: 'lost', mine: 120, theirs: 351, days: 9 },
    ],
  };
  const k = harness({ races: history }, { ...createAccountState(), view: 'home', trusted: true });
  const row = devicesButton(k.ui, k.st, k.account);
  assert.ok(row.find('tour-devices'), '📱 Devices stays');
  await row.find('tour-races').click();
  assert.deepEqual(k.calls.map((c) => c[0]), ['races']);
  assert.equal(k.st.view, 'races');
  assert.match(text(k.find('tour-rival')), /Biggest online rival.*JollyPlunger042 · lost 4 of 7/);
  assert.match(text(k.find('tour-race-0')), /JollyPlunger042.*today.*Won 412–377/);
  assert.match(text(k.find('tour-race-1')), /SirFlushALot.*yesterday.*Draw 260–260/);
  assert.match(text(k.find('tour-race-2')), /BeanCounter.*9 days ago.*Lost 120–351/);
  assert.match(text(k.root), /Only you can see this list/);
  await k.find('tour-races-back').click();
  assert.equal(k.st.view, 'home');
});

test('🏁 Recent races: none yet says so; a waiting device is asked to pair; an error stays on the home with its line', async () => {
  const none = harness({ races: { ok: true, rival: null, recent: [] } }, { ...createAccountState(), view: 'home', trusted: true });
  await devicesButton(none.ui, none.st, none.account).find('tour-races').click();
  assert.ok(none.find('tour-races-none'));
  assert.match(text(none.find('tour-rival')), /—/);
  const waiting = harness({ races: { ok: false, pending: true } }, { ...createAccountState(), view: 'home', trusted: true });
  await devicesButton(waiting.ui, waiting.st, waiting.account).find('tour-races').click();
  assert.equal(waiting.st.view, 'races');
  assert.equal(waiting.st.trusted, false);
  assert.match(text(waiting.find('tour-races-pending')), /Pair this device to see your races/);
  const off = harness({ races: { ok: false, errorKey: 'onlineErrOffline' } }, { ...createAccountState(), view: 'home', trusted: true });
  await devicesButton(off.ui, off.st, off.account).find('tour-races').click();
  assert.equal(off.st.view, 'home');
  assert.deepEqual(off.ui.status, { text: t('en', 'onlineErrOffline'), kind: 'error' });
});

test('📱 Devices: one day ago reads "yesterday", not "1 days ago" (2.5)', async () => {
  const rows = [{ uid: 'u-me', me: true, trusted: true, days: 0 }, { uid: 'u-2', me: false, trusted: true, days: 1 }];
  const k = harness({ devices: { ok: true, rows } }, { ...createAccountState(), view: 'home', trusted: true });
  await devicesButton(k.ui, k.st, k.account).find('tour-devices').click();
  assert.match(text(k.find('tour-dev-1')), /last online yesterday/);
});

test('item 70, N10: a pressed key is light pink after the redraw that replaced it (hit), only that key, and not once KEY_FLASH_MS has passed', async () => {
  const st = { ...createAccountState(), typed: '' };
  const root = new El('div');
  const ui = { setStatus() {}, rerender: () => ((root.children = []), root.append(...keypad(ui, st, 'Go', () => {}))) };
  ui.rerender();
  assert.ok(!/\bhit\b/.test(root.find('tour-key-1').className), 'nothing pressed yet');
  await root.find('tour-key-1').click();
  assert.match(root.find('tour-key-1').className, /\bhit\b/, 'the redrawn 1 carries hit');
  assert.ok(!/\bhit\b/.test(root.find('tour-key-2').className), 'only the key pressed');
  await root.find('tour-key-back').click();
  assert.match(root.find('tour-key-back').className, /\bhit\b/, '⌫ too');
  st.hit.at -= KEY_FLASH_MS + 1;
  ui.rerender();
  assert.ok(!/\bhit\b/.test(root.find('tour-key-back').className), 'past KEY_FLASH_MS a redraw shows no press');
  assert.ok(!/\bhit\b/.test(root.find('tour-key-go').className ?? ''), 'the go key never carries it');
});

test('item 70, N9 and N10: the code boxes keep one height empty or typed; the outline keys\' pressed look beats their transparent background', () => {
  const css = accountCss('p');
  assert.match(css, /#p \.boxes span \{[^}]*\bheight: 1\.2em;[^}]*line-height: 1\.2em;/, 'an empty box is as tall as a typed one, so the keys do not move');
  assert.match(css, /#p \.keys button\.outline:active, #p \.keys button\.outline\.hit \{ background: rgba\(248, 160, 200, 0\.3\); \}/, 'two classes and an id: above button.outline\'s transparent');
});

// --- plan 64, D4: a device another of the player's devices removed -------------------------------

test('plan 64: a removed device that came back waiting gets the removed line in place of the demotion, on the home and the waiting Devices view', () => {
  const k = harness();
  const notes = accountNotes(k.ui, { ...createAccountState(), trusted: false, demoted: true, removed: true });
  assert.deepEqual(notes.map((e) => e.id), ['tour-removed']);
  assert.equal(text(notes[0]), t('en', 'onlineRemovedNote'));
  assert.notEqual(t('en', 'onlineRemovedNote'), t('en', 'onlineRemoved'), 'its own key, not "Device removed"');
  const w = harness({}, { ...createAccountState(), view: 'devices', trusted: false, demoted: true, removed: true });
  w.ui.rerender();
  assert.equal(text(w.find('tour-removed')), t('en', 'onlineRemovedNote'));
  assert.equal(w.find('tour-demoted'), null);
});

test('plan 64: enter hands the removed flag to the state; pairing clears it', async () => {
  const k = harness({ enter: { ok: true, view: 'home', name: 'PlopMaster', trusted: false, demoted: false, removed: true, blocked: false }, pair: { ok: true }, devices: { ok: true, rows: [] } });
  await enterOnline(k.ui, k.st, k.account);
  assert.equal(k.st.removed, true);
  k.st.view = 'devices';
  k.ui.rerender();
  for (const d of '305118') await k.find(`tour-key-${d}`).click();
  await k.find('tour-key-go').click();
  assert.equal(k.st.trusted, true);
  assert.equal(k.st.removed, false);
  const plain = harness({ enter: { ok: true, view: 'home', name: 'PlopMaster', trusted: false, demoted: true, blocked: false } });
  await enterOnline(plain.ui, plain.st, plain.account);
  assert.equal(plain.st.removed, false, 'no flag, no line');
});
