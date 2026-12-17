import '../phaserReady.js'; // first: Phaser exists before this module runs (plan 35, 1.2)
import { GAME_HEIGHT, FIELD, TUNING as T } from '../config.js';
import { dailyDay, fieldWidth, overButtonsLayout, overHit, canRestart, versusPauseLayout, quitTap } from '../logic.js';
import { versusLayout, joinButtonsLayout, createMatch, resetMatch, claimDevice, allClaimed, deviceLabel, sameDevice, msToGo, countTapVerdict } from '../versus.js';
import { t, levelLabel, pauseBannerText, versusName } from '../i18n.js';
import { raceOutcome } from '../tournament.js';
import { openTournamentPanel, isTournamentPanelOpen, quitTournamentRace, ROUND_KEYS } from '../ui/tournamentPanel.js';
import { createButton } from '../ui/button.js';
import { createFocus } from '../ui/focus.js';
import { unlock, sfx, stepLoop } from '../sound.js';

const STYLE = { fontFamily: 'sans-serif', fontStyle: 'bold', color: '#ffffff', align: 'center', stroke: '#5a2a44', strokeThickness: 12 };
const PINK = '#f8a0c8';
const GOLD = '#ffd700';

/**
 * The two-player match: owns the join screen, the countdown, the shared pause,
 * the end of the match and the result panel, and sits on top of the two Play
 * halves ('Play' = P1 on the left, 'PlayB' = P2 on the right). Every two-player
 * session is a tournament (2–8 players): Play's start tap with the 👥 toggle on
 * (scene.start('Versus')) brings a plain match, which is the 'lobby' (the tournament
 * panel over it); each race restarts it with { match } (restartWith). Overlays open
 * above it as they do above Play, through P1's chrome.
 */
export class Versus extends Phaser.Scene {
  constructor() {
    super('Versus');
  }

  create(data) {
    const layout = versusLayout(globalThis.innerWidth, globalThis.innerHeight, FIELD);
    this.layout = layout;
    if (this.scale.width !== layout.totalW || this.scale.height !== GAME_HEIGHT) this.scale.setGameSize(layout.totalW, GAME_HEIGHT);
    this.match = data?.match ?? createMatch(Date.now() & 0xffffffff, { day: dailyDay(this.registry) }); // the day decides December's storms (plan 17, T16)
    this.locale = this.scene.get('Play')?.locale ?? 'en';
    this.pausedHalves = new Set(); // which halves the shared pause paused (a half in its level break is never one of them)
    this.blizzard = null; // December's one blizzard loop for both halves (mixBlizzard; plan 17, T16)
    this.blizzardHums = [0, 0]; // each half's storm hum, 0 to 1
    this.resultShown = false;
    this.levelStage = null; // 'count' while the shared 3-2-1-GO to the next level runs (both players ready)
    this.readyHalves = new Set(); // halves (0 = P1, 1 = P2) that tapped ready in their level break
    this.levelArrivals = new Map(); // half → this scene's clock when it reached the line
    this.levelFirst = null; // the half (0 / 1) first over this level's line (claimLevelFinish): it took the +25 and the 🏁
    this.levelBeats = new Set(); // halves whose arrival beat (the levelSyncDelayMs timer) has passed: their taps count, their hint shows
    this.levelCountToken = 0; // bumped to cancel a running level count
    this.goToken = 0; // bumped by each GO: only the latest GO's beat hides countText
    this.countClock = null; // { match, next, timer }: the running count's pending step (runCountdown; countVerdict reads it)
    this.homeTapFrame = -1; // the frame a tap landed on the join screen's Bracket: the halves do not claim that tap
    this.handedOff = false; // the result went to the tournament (Continue / Bracket): a second press does nothing
    this.outcome = null; // raceOutcome, fixed when both runs end (onRunEnded): never the scene's last match's (Phaser reuses the scene object)
    const W = layout.totalW;
    const cx = W / 2;

    // The halves, each on its own strip of the canvas (Play.init); this scene above them.
    this.scene.launch('Play', { player: 1, match: this.match, fieldW: layout.halfW, fieldX: 0 });
    this.scene.launch('PlayB', { player: 2, match: this.match, fieldW: layout.halfW, fieldX: layout.halfW });
    this.scene.bringToTop();

    this.add.rectangle(cx, GAME_HEIGHT / 2, T.versus.dividerPx, GAME_HEIGHT, 0x1a0b14, 1).setDepth(50);

    // Join screen: the title, each half's label with its prompt (then its device badge), a hint, Home.
    const halfCx = (i) => layout.x[i] + layout.halfW / 2;
    // A tournament race's join screen names the round (SEMI-FINAL …) instead of "2 PLAYERS".
    const round = this.match.tournament?.round;
    this.joinTitle = this.add.text(cx, 220, t(this.locale, ROUND_KEYS[round] ?? 'versusTitle'), { ...STYLE, fontSize: '72px' }).setOrigin(0.5).setDepth(52);
    this.joinLabels = [0, 1].map((i) => this.add.text(halfCx(i), 420, versusName(this.locale, this.match, i), { ...STYLE, fontSize: '64px', color: PINK }).setOrigin(0.5).setDepth(52));
    this.joinPrompts = [0, 1].map((i) => this.add.text(halfCx(i), 500, '', { ...STYLE, fontSize: '40px', wordWrap: { width: layout.halfW - 80, useAdvancedWrap: true } }).setOrigin(0.5).setDepth(52));
    this.joinHint = this.add
      .text(cx, 960, t(this.locale, 'versusJoinHint'), { ...STYLE, fontSize: '30px', strokeThickness: 8, wordWrap: { width: Math.min(W - 80, 1100), useAdvancedWrap: true } })
      .setOrigin(0.5)
      .setDepth(52);
    // The join screen's bottom row on the right half (P1's tray owns the left): Bracket at the edge,
    // opaque (joinButtonsLayout). It opens the tournament panel; nothing is recorded.
    const row = joinButtonsLayout(layout, GAME_HEIGHT, T);
    this.homeBox = row.home;
    this.homeButton = createButton(this, this.homeBox, t(this.locale, 'tournamentBracket'), { ...STYLE, fontSize: '40px' }, { depth: 52, fillAlpha: 1 });
    // The countdown, centred on the canvas, and the shared PAUSED banner across both halves:
    // PAUSED, then [Resume] [Quit] on the split line (versusPauseLayout; plan 70), then the hint.
    this.countText = this.add.text(cx, GAME_HEIGHT * 0.45, '', { ...STYLE, fontSize: '160px', strokeThickness: 16 }).setOrigin(0.5).setDepth(55).setVisible(false);
    const [pauseTitle, pauseHint] = pauseBannerText(this.locale).split('\n');
    const pauseY = GAME_HEIGHT * 0.4;
    this.pauseBoxes = versusPauseLayout(cx, pauseY, T);
    this.pauseText = this.add.text(cx, pauseY, pauseTitle, { ...STYLE, fontSize: '52px' }).setOrigin(0.5).setDepth(60).setVisible(false);
    this.pauseHint = this.add.text(cx, this.pauseBoxes.hintY, pauseHint, { ...STYLE, fontSize: '36px', wordWrap: { width: 640, useAdvancedWrap: true } }).setOrigin(0.5).setDepth(60).setVisible(false);
    // Opaque over the divider, as the join screen's Bracket.
    this.resumeButton = createButton(this, this.pauseBoxes.resume, t(this.locale, 'versusResume'), { ...STYLE, fontSize: '40px' }, { depth: 60, fillAlpha: 1 }).setVisible(false);
    this.quitButton = createButton(this, this.pauseBoxes.quit, t(this.locale, 'versusQuit'), { ...STYLE, fontSize: '40px' }, { depth: 60, fillAlpha: 1 }).setVisible(false);
    // An interactive zone over each, on while they show: a tap on a button stops at this scene (Phaser's
    // top-only input, as an overlay's dimmer), so the half under it never hears it (no flap, no shop row).
    this.pauseZones = [this.pauseBoxes.resume, this.pauseBoxes.quit].map((b) => {
      const zone = this.add.zone(b.x, b.y, b.width, b.height).setDepth(60).setInteractive();
      zone.input.enabled = false;
      return zone;
    });
    this.pauseOpenedAt = 0; // this scene's clock when the shared pause last opened: Quit is locked for versus.quitLockMs after it
    this.quitArmedAt = null; // this scene's clock at Quit's first tap, or null
    this.pauseTapFrame = -1; // the frame a pause tap was spent here (Quit, or a disarm): no half resumes on that tap
    this.buttons = null; // the result panel's Continue | Bracket boxes (overButtonsLayout), once it shows
    this.openedAt = 0;

    this.input.on('pointerdown', (pointer) => this.onPointer(pointer));
    this.input.keyboard?.on('keydown-ESC', () => this.onPadBack());
    // Controller: Bracket on the join screen; Continue and Bracket on the result panel (setItems there).
    this.focus = createFocus(this, T, {
      items: [{ id: 'home', box: this.homeBox, visible: () => this.match.status === 'join', activate: () => this.home() }],
    });
    this.events.once('shutdown', () => {
      this.focus?.destroy();
      this.focus = null;
      this.stopBlizzard(); // the sound manager is the game's: the loop would outlive the scene
    });

    if (!this.match.tournament) {
      // The 👥 start (or an abandoned tournament): the lobby. The join screen waits under the
      // tournament panel, which opens next tick (the halves launch first); its ✕ leaves.
      this.match.status = 'lobby';
      this.setJoinVisible(false);
      this.time.delayedCall(0, () => {
        if (this.sys.isActive() && this.match.status === 'lobby') this.openTournament();
      });
    } else if (allClaimed(this.match)) this.startCountdown(); // a rematch (the smoke's): the devices are known
    else this.refreshJoin();
  }

  /** The Play scene of slot i (0 = the left half, P1; 1 = the right, P2). */
  halfScene(i) {
    return this.scene.get(i === 0 ? 'Play' : 'PlayB');
  }

  halves() {
    return [this.halfScene(0), this.halfScene(1)];
  }

  /** The join screen's labels: the prompt until a half is claimed, then its device badge and "ready!". */
  refreshJoin() {
    this.match.slots.forEach((slot, i) => {
      const label = slot.device ? `${deviceLabel(slot.device)}  ${t(this.locale, 'versusJoinReady')}` : t(this.locale, 'versusJoinPrompt');
      this.joinPrompts[i].setText(label).setColor(slot.device ? GOLD : '#ffffff');
    });
  }

  setJoinVisible(visible) {
    this.joinTitle.setVisible(visible);
    for (const o of [...this.joinLabels, ...this.joinPrompts, this.joinHint]) o.setVisible(visible);
    this.homeButton.setVisible(visible);
    if (!visible) this.focus?.hide();
  }

  /**
   * An input on the join screen from a device (Play.versusInput, or the pad through
   * onPadSelect): claim a slot for it (claimDevice: a touch takes its own half, a key
   * group or a pad the first free slot). Both claimed → the countdown. During that countdown a
   * claimed device's flap is a start call (onCountInput); it never cancels the match start.
   */
  onJoinInput(device, role, { repeat = false } = {}) {
    if (this.match.status === 'countdown') {
      this.onCountInput(device, role, repeat);
      return;
    }
    if (this.match.status !== 'join' || !device) return;
    if (device.kind === 'touch' && this.homeTapFrame === this.game.loop.frame) return; // that tap pressed Home
    const i = claimDevice(this.match, device);
    if (i == null) return;
    sfx.pickup();
    this.refreshJoin();
    if (allClaimed(this.match)) this.startCountdown();
  }

  /**
   * A flap under the match start's count (plan 74, 1.1): from "1" it books or spends that half's start
   * boost (startCall); earlier it does nothing, as before. A power key, an unclaimed device and a held
   * key's auto-repeat do nothing.
   */
  onCountInput(device, role, repeat) {
    if (role !== 'flap' || repeat || !device) return;
    const i = this.match.slots.findIndex((s) => sameDevice(s.device, device));
    const half = i < 0 ? null : this.halves()[i];
    if (half) this.startCall(half, this.countVerdict());
  }

  /** What a press does to the running count now (countTapVerdict on the pending step's timer). */
  countVerdict() {
    const c = this.countClock;
    const ms = c && c.match === this.match ? msToGo(c.next, c.timer?.getRemaining?.(), T.versus.countdownMs) : null;
    return countTapVerdict(ms, { lockMs: T.versus.countLockMs, preMs: T.versus.startBoost.preMs });
  }

  /** A press in the lock window: 'early' spends this half's boost for the coming GO, 'perfect' books it (one verdict per GO). */
  startCall(half, verdict) {
    if (verdict === 'early') half.spendStartBoost?.();
    else if (verdict === 'perfect') half.bookStartBoost?.();
  }

  /** 3, 2, 1, GO, then both halves launch together. */
  startCountdown() {
    this.match.status = 'countdown';
    this.refreshJoin();
    this.joinHint.setVisible(false);
    this.homeButton.setVisible(false);
    this.focus?.hide();
    // The halves slide their poops into place under the "3" and wait there (Play.launch hold); GO starts them.
    this.runCountdown(() => this.go(), { status: 'countdown', onStart: () => this.halves().forEach((half) => half?.launch({ hold: true })) });
  }

  /**
   * 3, 2, 1, GO on countText, one step per versus.countdownMs. GO is the start: it flushes the toilet
   * and runs onGo in the same frame, then stays up one more step (a tap right on it is the start
   * boost, Play.tryStartBoost). `onStart` runs with the first step. It stops if the scene stops or
   * restarts (a new match object) or the match leaves `status`. With `hold`, a step that finds an
   * overlay open (Settings from P1's tray) waits for it to close, then shows the step before it
   * again for a full beat: closing an overlay arms P1's resume lockout, and a GO right after it
   * would swallow P1's first flap. `countClock` keeps the pending step and its timer, so a press can
   * tell how far GO is (countVerdict; plan 74, 1.1); a hold clears both halves' start marks.
   */
  runCountdown(onGo, { status, hold = false, alive = null, onStart = null }) {
    const match = this.match;
    const steps = ['3', '2', '1', t(this.locale, 'versusGo')];
    let i = 0;
    let held = false;
    const pending = (ms, next) => {
      this.countClock = { match, next, timer: this.time.delayedCall(ms, tick) };
    };
    const tick = () => {
      if (!this.sys.isActive() || this.match !== match || match.status !== status || (alive && !alive())) return;
      if (hold && this.overlayOpen()) {
        if (!held) for (const half of this.halves()) half?.clearStartMark?.();
        held = true;
        pending(100, Math.max(0, i - 1));
        return;
      }
      if (held) {
        held = false;
        i = Math.max(0, i - 1);
      }
      if (i === 0) onStart?.();
      this.countText.setText(steps[i]).setVisible(true).setScale(1.3);
      this.tweens.add({ targets: this.countText, scale: 1, duration: T.versus.countdownMs * 0.6, ease: 'Back.easeOut' });
      if (i === steps.length - 1) {
        this.countClock = null; // GO's tick has run: a press now is the after-GO window's (Play.tryStartBoost)
        this.flush();
        const token = ++this.goToken;
        onGo();
        this.time.delayedCall(T.versus.countdownMs, () => {
          if (this.sys.isActive() && this.goToken === token) this.countText.setVisible(false);
        });
        return;
      }
      sfx.score();
      i += 1;
      pending(T.versus.countdownMs, i);
    };
    pending(0, 0); // never synchronously: a rematch starts this inside create(), before the scene is active
  }

  /** GO's toilet flush (ToiletFlush_Win.mp3), or the step blip when it did not load. */
  flush() {
    if (this.cache.audio.exists('flush')) this.sound.play('flush', { volume: T.flushVolume });
    else sfx.score();
  }

  /** An overlay (Settings, About, …) or the tournament panel is up over the match: the level countdown holds under it. */
  overlayOpen() {
    return Boolean(this.scene.get('Play')?.chromeArgs?.('tap')?.overlay) || isTournamentPanelOpen();
  }

  /**
   * A half reached a level's finish line (Play.onFinishCrossed; the last level ends the run
   * instead). Its hint stays hidden for levelSyncDelayMs (the arrival flap must not count as a
   * ready tap), then reads "Tap when ready". The next level starts once both are ready.
   * The beat is the timer itself (levelBeats), not time.now against the arrival stamp: Phaser's
   * timers advance by the smoothed frame delta while time.now is raw loop time, so after a frame
   * hitch a timer runs up to ~100 ms ahead of the clock and would fire with the stamp still "inside"
   * the beat, leaving the hint hidden for good.
   */
  onLevelReached(half) {
    if (this.match.status !== 'playing') return;
    const i = this.halves().indexOf(half);
    if (i < 0) return;
    this.readyHalves.delete(i);
    this.levelBeats.delete(i);
    this.levelArrivals.set(i, this.time.now);
    half.refreshLevelBanner();
    half.setLevelHintVisible(false);
    half.refreshShopButton?.();
    for (const other of this.halves()) other?.refreshBracketButton?.(); // both in the break: the 🏅 pills show
    const match = this.match;
    this.time.delayedCall(T.versus.levelSyncDelayMs, () => {
      if (!this.sys.isActive() || this.match !== match || match.status !== 'playing' || !half.levelBreak) return;
      this.levelBeats.add(i);
      this.refreshReady();
    });
  }

  /**
   * A half crossed this level's finish line (Play.onFinishCrossed, the rectum's too): true for the
   * first of the two since the level began, who wins the level (slot.levelWins, 🏁) and takes
   * versus.scoring.levelClearBonus; false for the second. Levels start together (beginLevel clears
   * levelFirst), so "this level" is the same for both halves. `line` is the line Play crossed
   * ({ level, final }): Play has already stepped half.level on to the next level when it asks, so
   * finalFirst comes from the line, not from half.level (plan 39, 1.7c).
   */
  claimLevelFinish(half, line = {}) {
    if (this.match.status !== 'playing') return false;
    const i = this.halves().indexOf(half);
    if (i < 0 || this.levelFirst != null) return false;
    this.levelFirst = i;
    const slot = this.match.slots[i];
    slot.levelWins = (slot.levelWins ?? 0) + 1;
    if (line.final) slot.finalFirst = true; // first out of the rectum: a tournament race's last tiebreak
    return true;
  }

  /** This half's arrival beat has passed (its timer fired): its taps count as ready toggles and its hint shows. */
  beatPassed(i) {
    return this.levelBeats.has(i);
  }

  /**
   * A tap on a half in its level break (Play.applyChrome 'resume': a touch, a flap key, a pad's A
   * or B, never while a shared pause is on). After the half's arrival beat it toggles that player's
   * ready; both ready starts the shared 3-2-1-GO, and a tap during the count takes that player's
   * ready back and cancels it (to shop again or take a break). From "1" the count is locked (plan 74,
   * D1): the tap is a start call instead (startCall: "Too early!" or the booked boost), and a held key's
   * auto-repeat (`repeat`) there does nothing.
   */
  onLevelTap(half, { repeat = false } = {}) {
    if (this.match.status !== 'playing') return;
    const i = this.halves().indexOf(half);
    if (i < 0 || !half.levelBreak || half.state !== 'paused' || half.shopOpen || !this.beatPassed(i)) return;
    if (this.readyHalves.has(i)) {
      if (this.levelStage === 'count') {
        const verdict = this.countVerdict();
        if (verdict !== 'cancel') {
          if (!repeat) this.startCall(half, verdict);
          return;
        }
      }
      this.readyHalves.delete(i);
      if (this.levelStage === 'count') this.cancelLevelCount();
    } else {
      this.readyHalves.add(i);
    }
    this.refreshReady();
    if (this.readyHalves.size === 2 && this.levelStage !== 'count' && this.halves().every((h) => h?.levelBreak && h.state === 'paused') && !this.anyShopOpen()) this.startLevelCount();
  }

  /** True when this half has tapped ready in its level break. */
  isReady(half) {
    return this.readyHalves.has(this.halves().indexOf(half));
  }

  /** Both ready: the 3-2-1-GO (holding under an overlay); a later tap cancels it through the token. */
  startLevelCount() {
    this.levelStage = 'count';
    this.refreshReady();
    for (const half of this.halves()) half?.refreshBracketButton?.();
    const token = ++this.levelCountToken;
    this.runCountdown(() => this.beginLevel(), { status: 'playing', hold: true, alive: () => this.levelCountToken === token && this.levelStage === 'count' });
  }

  /** A player took their ready back during the count: it stops, and the prompts come back. */
  cancelLevelCount() {
    this.levelStage = null;
    this.levelCountToken += 1;
    this.goToken += 1;
    this.countClock = null;
    for (const half of this.halves()) half?.clearStartMark?.();
    this.countText.setVisible(false);
  }

  /** Re-label both halves' level-break hints and 💰 / 🏅 pills for the ready state (hidden during the count or a half's arrival beat). */
  refreshReady() {
    this.halves().forEach((half, i) => {
      if (!half?.levelBreak) return;
      half.refreshLevelBanner();
      half.setLevelHintVisible(this.levelStage !== 'count' && this.beatPassed(i));
      half.refreshShopButton?.();
    });
  }

  /**
   * Both halves wait at the same finish line with no count running and no shop open: a tournament
   * race's 🏅 pill shows (Play.bracketButtonShown), and the bracket can open over the match, since
   * nobody is flying under it.
   */
  bothInBreak() {
    if (this.match.status !== 'playing' || this.levelStage === 'count' || this.anyShopOpen()) return false;
    return this.halves().every((half) => half?.levelBreak && half.state === 'paused');
  }

  /** The 🏅 pill: the bracket read-only over the match (the panel's peek view). */
  openPeek() {
    if (!this.match.tournament || !this.bothInBreak()) return;
    this.openTournament('peek');
  }

  /** Some half has its level-break shop open (a shopper is never ready, so the count cannot start under it). */
  anyShopOpen() {
    return this.halves().some((half) => half?.shopOpen);
  }

  /** A half opened or closed its shop: refresh the ready prompts. */
  onShopChanged() {
    if (this.match?.status !== 'playing') return;
    this.refreshReady();
  }

  /** GO: both halves leave their break in the same frame (Play.beginLevel), side by side on the course; GO stays up one beat. */
  beginLevel() {
    this.levelStage = null;
    this.readyHalves.clear();
    this.levelArrivals.clear();
    this.levelBeats.clear();
    this.levelFirst = null;
    for (const half of this.halves()) half?.beginLevel();
    if (globalThis.document?.hidden) this.setPaused(true); // GO on a hidden tab: nothing was live to auto-pause during the count
  }

  /** GO: the race starts, both halves running in the same frame from where the count slid them (Play.startRace). */
  go() {
    this.match.status = 'playing';
    this.setJoinVisible(false);
    for (const half of this.halves()) half?.startRace();
  }

  /**
   * The shared pause. On: every half that is playing pauses and is remembered; a half in
   * its own level break is left alone. Off: only the remembered halves resume, so a level
   * break never ends because the other player tapped. Idempotent: both halves' blur and
   * visibility handlers call it for one event.
   */
  setPaused(on) {
    if (this.match.status !== 'playing') return;
    if (!on && this.isPaused()) {
      // Plan 70 (D3): a tap on Quit reaches the half under it too (this scene's pointerdown runs first),
      // and that half's resume lands here in the same frame: ignore it. Any other press while Quit is
      // armed only disarms it; the next one resumes as before.
      if (this.pauseTapFrame === this.game.loop.frame) return;
      if (quitTap({ openedAt: this.pauseOpenedAt, armedAt: this.quitArmedAt }, this.time.now, T, 'other') === 'disarmed') {
        this.quitArmedAt = null;
        this.refreshPauseButtons();
        return;
      }
    }
    if (on) {
      this.halves().forEach((half, i) => {
        if (half?.state === 'playing' || half?.state === 'respawn') {
          half.pausePlay(); // a respawning half's clock stops; resumePlay returns it to the respawn
          this.pausedHalves.add(i);
        }
      });
    } else {
      for (const i of this.pausedHalves) {
        const half = this.halfScene(i);
        if (half?.state === 'paused' && !half.levelBreak) half.resumePlay();
      }
      this.pausedHalves.clear();
    }
    const shown = this.pausedHalves.size > 0;
    if (shown) this.blizzard?.pause(); // the shared pause holds December's storm sound (plan 17, T16)
    else this.blizzard?.resume();
    if (shown && !this.pauseText.visible) {
      // The pause opens: Quit starts locked and disarmed, and lights up once the lock is over.
      this.pauseOpenedAt = this.time.now;
      this.quitArmedAt = null;
      this.refreshPauseButtonsAt(this.pauseOpenedAt + T.versus.quitLockMs);
    }
    this.pauseText.setVisible(shown);
    this.pauseHint.setVisible(shown);
    this.refreshPauseButtons();
  }

  /**
   * Redraw the pause buttons once this scene's clock reaches `at` (a lock, hold or arming ends). A
   * timer can fire up to ~100 ms before time.now gets there (timers run on the smoothed delta, see
   * onLevelReached), so it tries again until the clock has passed.
   */
  refreshPauseButtonsAt(at) {
    const opened = this.pauseOpenedAt;
    const tick = () => {
      if (!this.sys.isActive() || this.pauseOpenedAt !== opened) return;
      if (this.time.now < at) this.time.delayedCall(Math.max(16, at - this.time.now), tick);
      else this.refreshPauseButtons();
    };
    this.time.delayedCall(Math.max(16, at - this.time.now), tick);
  }

  /**
   * The shared pause's [Resume] [Quit] (plan 70): shown with PAUSED; Quit reads "Quit? Tap again"
   * while armed, and is dimmed while it ignores taps (the lock after the pause opens, the hold
   * after the first tap).
   */
  refreshPauseButtons() {
    const shown = this.pausedHalves.size > 0;
    const now = this.time.now;
    const armed = this.quitArmedAt != null && now - this.quitArmedAt < T.saveClearConfirmMs;
    const dim = now - this.pauseOpenedAt < T.versus.quitLockMs || (armed && now - this.quitArmedAt < T.versus.quitHoldMs);
    this.resumeButton?.setVisible(shown);
    this.quitButton?.setVisible(shown);
    for (const zone of this.pauseZones ?? []) zone.input.enabled = shown;
    this.quitButton?.setText(t(this.locale, armed ? 'versusQuitSure' : 'versusQuit')).setAlpha(dim ? 0.4 : 1);
  }

  /**
   * December's blizzard for both halves (plan 17, T16; Michael's 1c.S1 (6)): one loop at the louder half's level. A
   * half's hum fades in from its banner and out after its storm, so a storm that follows the other's never dips it;
   * it starts once the level rises above 0 and stops when both halves are at 0 (calm air: a storm over, a level break,
   * the run's end). A respawning half keeps its hum (its world halts, the storm is still there); the shared pause holds
   * the loop (setPaused). True: the halves add no loop of their own (Play.setBlizzard).
   */
  mixBlizzard(half, level) {
    this.blizzardHums ??= [0, 0];
    this.blizzardHums[half === 1 ? 1 : 0] = level > 0 ? level : 0;
    this.blizzard = stepLoop(this, this.blizzard ?? null, 'advent-blizzard', T.advent.sound.blizzardVolume * Math.max(...this.blizzardHums));
    return true;
  }

  /** The match's blizzard off at once (the scene's end). */
  stopBlizzard() {
    this.blizzardHums = [0, 0];
    this.blizzard = stepLoop(this, this.blizzard ?? null, 'advent-blizzard', 0);
  }

  isPaused() {
    return this.pausedHalves.size > 0;
  }

  /** The online race's pause overlay over a break hides the shop (OnlineRace.pauseOverBreak); split screen has none (item 70, N3). */
  pauseOverBreak() {
    return false;
  }

  /** A half is still in its run: playing or respawning (not paused, not in a level break, not finished). */
  anyLive() {
    return this.halves().some((half) => half?.state === 'playing' || half?.state === 'respawn');
  }

  /** The pause key / ⏸ / Menu from either half: lift the shared pause if it is on, else pause every half that plays. */
  togglePause() {
    if (this.match.status !== 'playing') return;
    this.setPaused(!this.isPaused());
  }

  /**
   * A half's run ended (Play.endRun: the rectum's finish line; a crash is a respawn, never
   * the end). The first one out waits under its own banner while the other plays on; once
   * both have reported the match is over, the shared banner goes, and the result panel
   * follows after a beat.
   */
  onRunEnded(player) {
    if (this.match.status !== 'playing') return;
    if (!this.match.slots.every((s) => s.ended)) return;
    this.match.status = 'over';
    this.outcome = raceOutcome(this.match.slots); // this race's, before anything can hand it on
    this.pausedHalves.clear();
    this.pauseText.setVisible(false);
    this.pauseHint.setVisible(false);
    this.refreshPauseButtons();
    for (const half of this.halves()) half?.showEscapedBanner?.(); // no "Waiting for P1…" once both are out (plan 35, 4.3)
    this.time.delayedCall(T.deathToOverMs, () => this.showResult());
  }

  /**
   * The result panel: who won (raceOutcome: points, then fewer crashes, more 🏁, then first across
   * the final line), each player's score, level, pipes, level wins (🏁) and crashes, then Continue
   * (straight into the next race, or the podium) | Bracket (the bracket first). Both record the race.
   */
  showResult() {
    if (this.resultShown || !this.sys.isActive()) return;
    this.resultShown = true;
    const W = this.layout.totalW;
    const cx = W / 2;
    const cy = GAME_HEIGHT / 2;
    const slots = this.match.slots;
    const res = this.outcome ?? raceOutcome(slots);
    this.outcome = res;
    const panel = this.add.rectangle(cx, cy, T.versus.resultPanelW, 760, 0x1a0b14, 0.9).setStrokeStyle(8, 0xe85e96).setDepth(70);
    const headline = res.winner == null ? t(this.locale, 'versusDraw') : t(this.locale, 'versusWins').replace('{name}', versusName(this.locale, this.match, res.winner));
    this.add.text(cx, cy - 290, headline, { ...STYLE, fontSize: '60px', color: GOLD, wordWrap: { width: T.versus.resultPanelW - 60, useAdvancedWrap: true } }).setOrigin(0.5).setDepth(71);
    // A race decided past the score says how.
    const tiebreak = { deaths: 'tournamentByDeaths', levelWins: 'tournamentByLevelWins', finalFirst: 'tournamentByFinalFirst' }[res.by];
    if (tiebreak) this.add.text(cx, cy - 238, t(this.locale, tiebreak), { ...STYLE, fontSize: '28px', color: '#c9b8dc', strokeThickness: 6 }).setOrigin(0.5).setDepth(71);
    slots.forEach((slot, i) => {
      const x = cx + (i === 0 ? -1 : 1) * (T.versus.resultPanelW / 4);
      this.add.text(x, cy - 190, versusName(this.locale, this.match, i), { ...STYLE, fontSize: '44px', color: PINK }).setOrigin(0.5).setDepth(71);
      this.add.text(x, cy - 110, String(slot.score), { ...STYLE, fontSize: '72px' }).setOrigin(0.5).setDepth(71);
      this.add.text(x, cy - 40, levelLabel(this.locale, slot.level), { ...STYLE, fontSize: '32px', color: '#c9b8dc', strokeThickness: 8 }).setOrigin(0.5).setDepth(71);
      // Pipes passed: the pipe sprite's cap as the icon, ×n beside it, as the game-over panel shows them.
      this.add.image(x - 46, cy + 20, 'pipe').setOrigin(0.5, 80 / 1280).setCrop(0, 0, 128, 160).setScale(40 / 128).setDepth(71);
      this.add.text(x - 14, cy + 20, `×${slot.pipesPassed}`, { ...STYLE, fontSize: '36px', color: '#c9b8dc', strokeThickness: 8 }).setOrigin(0, 0.5).setDepth(71);
      // Level wins (first over each line) beside the crashes (the tiebreak). Symbols only, no string to translate.
      this.add.text(x - 80, cy + 90, `🏁 ×${slot.levelWins ?? 0}`, { ...STYLE, fontSize: '36px', color: '#c9b8dc', strokeThickness: 8 }).setOrigin(0.5).setDepth(71);
      this.add.text(x + 80, cy + 90, `💀 ×${slot.deaths ?? 0}`, { ...STYLE, fontSize: '36px', color: '#c9b8dc', strokeThickness: 8 }).setOrigin(0.5).setDepth(71);
    });
    this.add.text(cx, cy + 160, t(this.locale, 'versusBoardLine'), { ...STYLE, fontSize: '26px', color: GOLD, strokeThickness: 6, wordWrap: { width: 560, useAdvancedWrap: true } }).setOrigin(0.5).setDepth(71);
    // Continue on the left | Bracket on the right, on the game-over panel's row.
    this.buttons = overButtonsLayout(cx, cy, T, { share: true });
    this.rematchButton = createButton(this, this.buttons.share, t(this.locale, 'tournamentContinue'), { ...STYLE, fontSize: '40px' }, { depth: 71 });
    this.resultHome = createButton(this, this.buttons.home, t(this.locale, 'tournamentBracket'), { ...STYLE, fontSize: '40px' }, { depth: 71 });
    this.openedAt = this.game.loop.time;
    this.tweens.add({ targets: panel, scale: { from: 0.8, to: 1 }, duration: T.over.panelInMs, ease: 'Back.easeOut' });
    this.focus?.setItems([
      { id: 'rematch', box: this.buttons.share, activate: () => this.primary() },
      { id: 'home', box: this.buttons.home, activate: () => this.home() },
    ]);
    this.focus?.show(); // only under a controller
  }

  /**
   * A tap on this scene: Bracket on the join screen; Resume / Quit in the shared pause; Continue /
   * Bracket on the result panel (after the lockout).
   */
  onPointer(pointer) {
    unlock();
    const s = this.match.status;
    if (s === 'playing' && this.isPaused()) {
      this.onPauseTap(pointer);
      return;
    }
    if (s === 'join') {
      const b = this.homeBox;
      if (Math.abs(pointer.x - b.x) <= b.width / 2 && Math.abs(pointer.y - b.y) <= b.height / 2) {
        this.homeTapFrame = this.game.loop.frame; // the halves do not claim this tap
        this.home();
      }
      return;
    }
    if (s === 'over' && this.buttons) {
      if (!canRestart(this.openedAt, this.game.loop.time, T.retryLockoutMs)) return;
      const hit = overHit(pointer.x, pointer.y, this.buttons);
      if (hit === 'share') this.primary();
      else if (hit === 'home') this.home();
    }
  }

  /**
   * A tap in the shared pause (plan 70). The two buttons' zones keep their taps from the halves. Quit:
   * quitTap decides (locked, armed, held, confirmed). Resume: lifts the pause, armed or not (both halves
   * get the resume bounce). Anywhere else while Quit is armed: only disarms it, even when a half takes
   * the tap for itself (its pill, its open shop); the halves' own resume path then ignores that tap.
   * Anywhere else otherwise: the halves' own resume path, as before.
   */
  onPauseTap(pointer) {
    const inBox = (b) => Math.abs(pointer.x - b.x) <= b.width / 2 && Math.abs(pointer.y - b.y) <= b.height / 2;
    const now = this.time.now;
    const state = { openedAt: this.pauseOpenedAt, armedAt: this.quitArmedAt };
    if (inBox(this.pauseBoxes.quit)) {
      this.pauseTapFrame = this.game.loop.frame;
      const r = quitTap(state, now, T, 'quit');
      if (r === 'armed') {
        this.quitArmedAt = now;
        this.refreshPauseButtons();
        this.refreshPauseButtonsAt(now + T.versus.quitHoldMs); // lit again once a second tap counts
        this.refreshPauseButtonsAt(now + T.saveClearConfirmMs); // back to "Quit" when the arming runs out
        sfx.pickup();
      } else if (r === 'confirmed') this.quitRace();
      return;
    }
    if (inBox(this.pauseBoxes.resume)) {
      this.quitArmedAt = null;
      this.setPaused(false);
      return;
    }
    if (quitTap(state, now, T, 'other') === 'disarmed') {
      this.pauseTapFrame = this.game.loop.frame;
      this.quitArmedAt = null;
      this.refreshPauseButtons();
    }
  }

  /**
   * Quit, confirmed (plan 70, D1): the race ends with no result and the tournament panel opens on the
   * same match (quitTournamentRace: the lobby restart, as Abandon's). A tick later, once the tap has
   * passed through both halves.
   */
  quitRace() {
    const match = this.match;
    this.time.delayedCall(0, () => {
      if (this.sys.isActive() && this.match === match && match.status === 'playing') quitTournamentRace(this.game);
    });
  }

  /** The pad's A with no ring (Play.onPadAction → padIntent 'versusSelect'): a claim on the join screen, Continue on the panel. */
  onPadSelect(padIndex = 0) {
    if (this.match.status === 'join' || this.match.status === 'countdown') this.onJoinInput({ kind: 'pad', index: padIndex }, 'flap'); // under the count: a start call (plan 74, 1.1)
    else if (this.match.status === 'over' && this.buttons && canRestart(this.openedAt, this.game.loop.time, T.retryLockoutMs)) this.primary();
  }

  /** The pad's B or Esc: the bracket from the join screen or the result panel; nothing mid-match. */
  onPadBack() {
    if (this.scene.get('Play')?.chromeArgs?.('tap').overlay || isTournamentPanelOpen()) return; // an overlay or the panel is up: its own Esc / B closes it
    if (this.match.status === 'join' || this.match.status === 'over') this.home();
    else if (this.match.status === 'lobby') this.openTournament();
  }

  /**
   * Bracket on the join screen (the race not started: nothing recorded) or on the result panel
   * (the race recorded first, then the bracket); the lobby's way back is the panel itself.
   */
  home() {
    if (this.match.status === 'over') this.continueTournament('bracket');
    else this.openTournament();
  }

  /** The tournament panel over this scene: the lobby, or the running tournament's bracket; `view` 'help' / 'peek'. */
  openTournament(view = null) {
    openTournamentPanel({ game: this.game, locale: this.locale, play: this.halfScene(0), view });
  }

  /** Start over on `match` (a tournament race, or a plain match after an abandoned tournament): both halves relaunch. */
  restartWith(match) {
    this.match.status = 'left';
    this.scene.stop('PlayB');
    this.scene.stop('Play');
    this.scene.restart({ match });
  }

  /** The result panel's left button: Continue (the next race, or the podium after the Final). */
  primary() {
    this.continueTournament('next');
  }

  /**
   * After a race (Continue: `then` 'next'; Bracket: 'bracket'): hands the outcome and both slots
   * to the tournament ('tournament-race' on game.events: the panel records it once, then starts
   * the next race or shows the bracket / podium). Once per race: a second press does nothing.
   * Nobody listening (a stale tournament match): back to single player.
   */
  continueTournament(then = 'next') {
    // Only from the shown result panel, past its lockout: Esc / B / A in the beat before it (or a
    // flap mashed into it) must not hand the race on unseen.
    if (this.handedOff || this.match.status !== 'over' || !this.buttons || !canRestart(this.openedAt, this.game.loop.time, T.retryLockoutMs)) return;
    this.handedOff = true;
    // level: the level each racer reached (T2-review), kept on the race's result.
    const detail = { then, outcome: this.outcome, slots: this.match.slots.map((s) => ({ score: s.score, deaths: s.deaths, levelWins: s.levelWins, finalFirst: s.finalFirst, level: s.level })) };
    if (this.game.events.listenerCount('tournament-race') > 0) this.game.events.emit('tournament-race', detail);
    else this.leave();
  }

  /**
   * The same players again on a fresh course: both halves relaunch, straight into the countdown.
   * No button offers it since every match became a tournament race; the smoke (tools/headless_check.mjs)
   * restarts a match through it with the devices kept.
   */
  rematch() {
    const next = resetMatch(this.match, Date.now() & 0xffffffff);
    this.match.status = 'left';
    this.scene.stop('PlayB');
    this.scene.stop('Play');
    this.scene.restart({ match: next });
  }

  /** Back to single player: both halves stop, the canvas re-fits the window, Play starts plain. */
  leave() {
    this.match.status = 'left';
    this.scene.stop('PlayB');
    this.scene.stop('Play');
    const W = fieldWidth(globalThis.innerWidth, globalThis.innerHeight, FIELD);
    this.scale.setGameSize(W, GAME_HEIGHT);
    this.scene.start('Play', { player: 1, match: null }); // explicit: a start without data keeps the last launch data
  }
}
