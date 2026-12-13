// Plan 70: Resume or Quit in a local race's shared pause. Quit takes two taps (D4: locked for
// versus.quitLockMs after the pause opens, armed for saveClearConfirmMs, a second tap inside
// versus.quitHoldMs ignored); every way that resumes today still resumes, an armed Quit is disarmed
// first (D3); a confirmed Quit records nothing and the tournament panel opens on the same match (D1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TUNING as T } from '../src/config.js';
import { t } from '../src/i18n.js';
import { quitTap, versusPauseLayout, createRng } from '../src/logic.js';
import { createTournament, nextMatch } from '../src/tournament.js';
import { registry } from './support/scenes.js';

const { Versus } = await import('../src/scenes/Versus.js');
const { quitTournamentRace } = await import('../src/ui/tournamentPanel.js');

const LOCK = T.versus.quitLockMs;
const HOLD = T.versus.quitHoldMs;
const ARMED = T.saveClearConfirmMs;

test('the D4 numbers: a 700 ms lock and a 700 ms hold, armed for the two-tap buttons\' 4 s', () => {
  assert.deepEqual([LOCK, HOLD, ARMED], [700, 700, 4000]);
});

test('quitTap on Quit: locked after the pause opens, then armed, held, confirmed; an arming that ran out arms again', () => {
  const opened = 1000;
  assert.equal(quitTap({ openedAt: opened, armedAt: null }, opened, T, 'quit'), 'locked');
  assert.equal(quitTap({ openedAt: opened, armedAt: null }, opened + LOCK - 1, T, 'quit'), 'locked', 'a flapping finger cannot arm it');
  assert.equal(quitTap({ openedAt: opened, armedAt: null }, opened + LOCK, T, 'quit'), 'armed');
  const armedAt = opened + LOCK;
  assert.equal(quitTap({ openedAt: opened, armedAt }, armedAt + HOLD - 1, T, 'quit'), 'held', 'a double tap never quits');
  assert.equal(quitTap({ openedAt: opened, armedAt }, armedAt + HOLD, T, 'quit'), 'confirmed');
  assert.equal(quitTap({ openedAt: opened, armedAt }, armedAt + ARMED - 1, T, 'quit'), 'confirmed');
  assert.equal(quitTap({ openedAt: opened, armedAt }, armedAt + ARMED, T, 'quit'), 'armed', 'after 4 s the next tap arms again');
});

test('quitTap elsewhere (D3): Resume always resumes; any other press resumes, or only disarms an armed Quit', () => {
  const s = { openedAt: 0, armedAt: null };
  assert.equal(quitTap(s, 50, T, 'resume'), 'resume');
  assert.equal(quitTap(s, 5000, T, 'other'), 'resume');
  const armed = { openedAt: 0, armedAt: 1000 };
  assert.equal(quitTap(armed, 1500, T, 'other'), 'disarmed', 'a tap elsewhere, the pause key or a flap key disarms first');
  assert.equal(quitTap(armed, 1500, T, 'resume'), 'resume', 'Resume is explicit');
  assert.equal(quitTap(armed, 1000 + ARMED, T, 'other'), 'resume', 'an arming that ran out is no arming');
});

test('versusPauseLayout (D2): Resume and Quit, 216 px each, 12 apart, straddle the split line under PAUSED; the hint below', () => {
  const L = versusPauseLayout(1000, 512, T);
  assert.deepEqual([L.resume.width, L.quit.width, L.resume.height], [216, 216, T.trayHitMin]);
  assert.equal(L.quit.x - L.resume.x, 216 + 12);
  assert.equal((L.resume.x + L.quit.x) / 2, 1000);
  assert.ok(L.resume.y > 512 && L.resume.y === L.quit.y && L.hintY > L.resume.y + L.resume.height / 2);
});

/** A pause button stub (createButton's surface). */
function button() {
  return {
    visible: false,
    text: '',
    alpha: 1,
    setVisible(v) { this.visible = v; return this; },
    setText(v) { this.text = v; return this; },
    getText() { return this.text; },
    setAlpha(a) { this.alpha = a; return this; },
  };
}

function text() {
  return { visible: false, setVisible(v) { this.visible = v; return this; } };
}

/** A Versus mid-race on a stub clock, two playing halves, its pause buttons stubbed. */
function race() {
  const halves = [0, 1].map(() => ({ state: 'playing', levelBreak: false, pausePlay() { this.state = 'paused'; }, resumePlay() { this.state = 'playing'; } }));
  const clock = { now: 0, delayedCall: () => {} };
  const quits = [];
  const vs = Object.assign(Object.create(Versus.prototype), {
    locale: 'en',
    match: { status: 'playing', tournament: { round: 'final', matchId: 'final0' } },
    pausedHalves: new Set(),
    pauseText: text(),
    pauseHint: text(),
    pauseBoxes: versusPauseLayout(1000, 512, T),
    resumeButton: button(),
    quitButton: button(),
    pauseOpenedAt: 0,
    quitArmedAt: null,
    pauseTapFrame: -1,
    time: clock,
    game: { loop: { frame: 1, time: 0 } },
    sys: { isActive: () => true },
    halfScene: (i) => halves[i],
    quitRace() { quits.push(this.match); },
  });
  const tap = (box) => {
    vs.game.loop.frame += 1;
    vs.onPointer({ x: box.x, y: box.y });
  };
  const at = (ms) => { clock.now = ms; };
  return { vs, halves, quits, tap, at };
}

test('the shared pause shows Resume and Quit; Quit is dimmed through the lock, then lit; the run\'s end hides them', () => {
  const { vs, at } = race();
  at(100);
  vs.setPaused(true);
  assert.deepEqual([vs.resumeButton.visible, vs.quitButton.visible, vs.quitButton.text, vs.quitButton.alpha], [true, true, t('en', 'versusQuit'), 0.4]);
  at(100 + LOCK);
  vs.refreshPauseButtons();
  assert.equal(vs.quitButton.alpha, 1);
  vs.match.slots = [{ ended: true }, { ended: true }];
  vs.halves = () => [];
  vs.onRunEnded(1);
  assert.deepEqual([vs.resumeButton.visible, vs.quitButton.visible], [false, false]);
});

test('two taps on Quit end the race: locked, armed ("Quit? Tap again"), held, confirmed; the halves never resume', () => {
  const { vs, halves, quits, tap, at } = race();
  at(100);
  vs.setPaused(true);
  tap(vs.pauseBoxes.quit);
  assert.equal(vs.quitArmedAt, null, 'inside the lock: nothing');
  at(100 + LOCK);
  tap(vs.pauseBoxes.quit);
  assert.equal(vs.quitButton.text, t('en', 'versusQuitSure'));
  // The same tap reaches the half under it (Play's resume → host.setPaused(false)) in the same frame: it does not resume.
  vs.setPaused(false);
  assert.deepEqual(halves.map((h) => h.state), ['paused', 'paused'], 'a tap on Quit is not a resume');
  at(100 + LOCK + HOLD - 1);
  tap(vs.pauseBoxes.quit);
  assert.deepEqual(quits, [], 'a double tap is held');
  at(100 + LOCK + HOLD);
  tap(vs.pauseBoxes.quit);
  assert.equal(quits.length, 1, 'the second tap after the hold quits');
});

test('D3: every resume still resumes; an armed Quit is disarmed first by a tap elsewhere or the pause key; Resume always resumes', () => {
  const { vs, halves, tap, at } = race();
  at(100);
  vs.setPaused(true);
  vs.setPaused(false); // a tap anywhere, ⏸, a flap key, pad A or B: Play calls host.setPaused(false)
  assert.deepEqual(halves.map((h) => h.state), ['playing', 'playing']);
  at(2000);
  vs.togglePause(); // the pause key
  at(2000 + LOCK);
  tap(vs.pauseBoxes.quit);
  vs.game.loop.frame += 1;
  vs.setPaused(false); // a later tap elsewhere
  assert.deepEqual([halves.map((h) => h.state), vs.quitArmedAt, vs.quitButton.text], [['paused', 'paused'], null, t('en', 'versusQuit')], 'disarmed, still paused');
  vs.setPaused(false);
  assert.deepEqual(halves.map((h) => h.state), ['playing', 'playing'], 'the next press resumes as before');
  at(5000);
  vs.togglePause();
  at(5000 + LOCK);
  tap(vs.pauseBoxes.quit);
  vs.game.loop.frame += 1;
  vs.togglePause();
  assert.deepEqual([halves.map((h) => h.state), vs.quitArmedAt], [['paused', 'paused'], null], 'the pause key disarms first');
  tap(vs.pauseBoxes.quit); // armed again
  tap(vs.pauseBoxes.resume);
  vs.setPaused(false); // the half under the Resume tap, same frame
  assert.deepEqual([halves.map((h) => h.state), vs.quitArmedAt], [['playing', 'playing'], null], 'Resume resumes, armed or not');
});

test('quitTournamentRace (D1): nothing recorded, matchId cleared, Versus restarts as the lobby with the tournament kept, the same match next', () => {
  const tour = createTournament(['A', 'B', 'C'].map((name) => ({ name, playerId: null, guest: true })), createRng(1));
  const m = nextMatch(tour);
  const reg = registry({ tournament: { tour, matchId: m.id } });
  const before = JSON.stringify(tour);
  const restarts = [];
  const vs = { restartWith: (match) => restarts.push(match) };
  const game = { registry: reg, scene: { isActive: (k) => k === 'Versus', getScene: (k) => (k === 'Versus' ? vs : null) } };
  quitTournamentRace(game);
  assert.equal(JSON.stringify(reg.get('tournament').tour), before, 'no result, no score');
  assert.equal(reg.get('tournament').matchId, null);
  assert.equal(nextMatch(reg.get('tournament').tour).id, m.id, 'the same match is still to play');
  assert.equal(restarts.length, 1);
  assert.equal(restarts[0].tournament, false, 'a plain match: Versus opens the panel over it (its lobby branch), which shows the bracket');
  assert.equal(restarts[0].status, 'join');
});

test('end review: Resume lifts the pause itself (its zone keeps the tap from the half under it); a tap elsewhere while armed only disarms, even one a half takes for itself', () => {
  const { vs, halves, tap, at } = race();
  at(100);
  vs.setPaused(true);
  tap(vs.pauseBoxes.resume);
  assert.deepEqual(halves.map((h) => h.state), ['playing', 'playing'], 'no half needs to hear the Resume tap');
  at(2000);
  vs.setPaused(true);
  at(2000 + LOCK);
  tap(vs.pauseBoxes.quit);
  tap({ x: vs.pauseBoxes.quit.x + 400, y: 900 }); // elsewhere (a half's 🏅 pill or open shop may take it)
  assert.equal(vs.quitArmedAt, null, 'disarmed by the tap itself');
  vs.setPaused(false); // that half's resume, same frame
  assert.deepEqual(halves.map((h) => h.state), ['paused', 'paused'], 'the disarming tap does not resume');
  vs.game.loop.frame += 1;
  vs.setPaused(false);
  assert.deepEqual(halves.map((h) => h.state), ['playing', 'playing'], 'the next press resumes as before');
});
