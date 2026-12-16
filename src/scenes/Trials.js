import '../phaserReady.js'; // first: Phaser exists before this module runs (plan 35, 1.2)
import { GAME_HEIGHT, TUNING as T } from '../config.js';
import { chromeIntent, overlayOutsideHit, fitScale, trialsLayout } from '../logic.js';
import { placeGlyph, trialsFirstRow } from '../trials.js';
import { createFocus, pressable } from '../ui/focus.js';
import { isTopOverlay } from '../ui/overlayStack.js';
import { createButton } from '../ui/button.js';
import { t } from '../i18n.js';

const STYLE = { fontFamily: 'sans-serif', fontStyle: 'bold', color: '#ffffff', align: 'center' };
const MUTED = '#c9b8dc';
const PINK = '#f8a0c8';
const GOLD = '#ffd700';
const CLEARED = '#9be89b';

/**
 * The 💪 Trials overlay (plan 33, 2.3b; Preview A: list over detail, the board inside it, Q2 / Q3), from the home
 * screen's 💪 or Over's 💪 Trials. "Completed x/7" under the title; seven numbered rows (name; ✓ and your place, or
 * 🔒 Locked until 🏆 level 1 is cleared, then until enough ✓: the unlock chain, 0.41.2; its hint says which); the chosen trial's rule, what is off, the goal, your best and place, its top 10
 * (Play.trialBoard, which also refreshes the place: plan 33, 4.3), and Play (Practice in test mode). The note under Play: test mode's, or that a
 * best stays on the device until a username is saved. ✕ / Esc / a tap outside / B: the home screen. No text input.
 */
export class Trials extends Phaser.Scene {
  constructor() {
    super('Trials');
  }

  create() {
    this.scene.bringToTop();
    const play = this.scene.get('Play');
    const locale = play?.getLocale?.() ?? 'en';
    this.locale = locale;
    const W = this.scale.width; // the live field; the panel stays centred
    const L = trialsLayout(W / 2);
    this.L = L;
    const { panel, left, right } = L;
    const dimmer = this.add.rectangle(W / 2, GAME_HEIGHT / 2, W, GAME_HEIGHT, 0x000000, 0.55).setInteractive();
    dimmer.on('pointerdown', (pointer) => {
      if (overlayOutsideHit(pointer.x, pointer.y, panel)) this.close();
    });
    this.add.rectangle(panel.x, panel.y, panel.width, panel.height, 0x1a0b14, 0.95).setStrokeStyle(8, 0xe85e96);

    this.view = play?.trialsView?.() ?? { test: false, named: false, cleared: 0, total: 0, rows: [] };
    const v = this.view;
    this.add.text(L.title.x, L.title.y, t(locale, 'trialsTitle'), { ...STYLE, fontSize: '52px', color: PINK }).setOrigin(0.5);
    this.add.text(L.completed.x, L.completed.y, t(locale, 'trialsCompleted').replace('{n}', String(v.cleared)).replace('{total}', String(v.total)), { ...STYLE, fontSize: '26px', color: GOLD }).setOrigin(0.5);

    // The rows: number, name, and on the right ✓ and the place, or 🔒 Locked (text beside the glyphs, for screen readers of the sheet).
    this.rowObjs = v.rows.map((r, i) => {
      const box = L.rows[i];
      const bg = this.add.rectangle(box.x, box.y, box.width, box.height - 6, 0x3a1a2c, 0);
      const dim = r.locked ? 0.55 : 1;
      this.add.text(left, box.y, String(r.n), { ...STYLE, fontSize: '28px', color: GOLD }).setOrigin(0, 0.5).setAlpha(dim);
      const name = this.add.text(left + 44, box.y, t(locale, `trialName_${r.id}`), { ...STYLE, fontSize: '28px', align: 'left' }).setOrigin(0, 0.5).setAlpha(dim);
      const tailText = this.add.text(right, box.y, this.rowTail(r), { ...STYLE, fontSize: r.locked ? '24px' : '28px', color: r.locked ? MUTED : r.cleared ? CLEARED : '#ffffff' }).setOrigin(1, 0.5);
      name.setScale(fitScale(name.width, right - (left + 44) - tailText.width - 16, 0));
      const zone = this.add.zone(box.x, box.y, box.width, box.height).setInteractive({ useHandCursor: true }).on('pointerdown', () => this.tapRow(i));
      return { bg, zone, name, tailText };
    });

    // The chosen trial's detail.
    const wrap = { width: right - left, useAdvancedWrap: true };
    this.dName = this.add.text(L.name.x, L.name.y, '', { ...STYLE, fontSize: '34px', color: PINK }).setOrigin(0.5);
    this.dRule = this.add.text(L.name.x, L.ruleTop, '', { ...STYLE, fontSize: '26px', fontStyle: 'normal', wordWrap: wrap, lineSpacing: 4 }).setOrigin(0.5, 0);
    this.add.text(L.off.x, L.off.y, t(locale, 'trialsOff'), { ...STYLE, fontSize: '24px', color: MUTED, fontStyle: 'normal' }).setOrigin(0.5);
    this.dGoal = this.add.text(L.goal.x, L.goal.y, '', { ...STYLE, fontSize: '24px', color: MUTED, fontStyle: 'normal' }).setOrigin(0.5);
    this.dMine = this.add.text(L.mine.x, L.mine.y, '', { ...STYLE, fontSize: '28px', color: GOLD }).setOrigin(0.5);
    this.add.text(left, L.boardHead.y, t(locale, 'trialsTop'), { ...STYLE, fontSize: '26px', color: PINK, align: 'left' }).setOrigin(0, 0.5);
    this.boardRows = L.board.map(({ y }) => ({
      rank: this.add.text(left + 34, y, '', { ...STYLE, fontSize: '22px', color: GOLD }).setOrigin(1, 0.5),
      name: this.add.text(left + 50, y, '', { ...STYLE, fontSize: '22px', fontStyle: 'normal', align: 'left' }).setOrigin(0, 0.5),
      pipes: this.add.text(right, y, '', { ...STYLE, fontSize: '22px' }).setOrigin(1, 0.5),
    }));
    this.boardEmpty = this.add.text(L.empty.x, L.empty.y, t(locale, 'trialsBoardEmpty'), { ...STYLE, fontSize: '24px', color: MUTED, fontStyle: 'normal' }).setOrigin(0.5).setVisible(false);

    const box = L.play;
    this.button = createButton(this, box, '', { ...STYLE, fontSize: '38px', color: PINK }, { depth: 2, fillAlpha: 1 });
    this.buttonZone = this.add.zone(box.x, box.y, box.width, box.height).setInteractive({ useHandCursor: true }).on('pointerdown', () => this.press());
    this.lockText = this.add.text(box.x, box.y, '', { ...STYLE, fontSize: '26px', color: MUTED, fontStyle: 'normal', wordWrap: wrap }).setOrigin(0.5).setVisible(false);
    const note = v.test ? t(locale, 'trialsTestNote') : v.named ? '' : t(locale, 'trialsNoName');
    this.add.text(L.note.x, L.note.y, note, { ...STYLE, fontSize: '22px', color: MUTED, fontStyle: 'normal', wordWrap: wrap }).setOrigin(0.5);

    const close = this.add.text(L.close.x, L.close.y, '✕', { ...STYLE, fontSize: '48px' }).setOrigin(0.5).setInteractive({ useHandCursor: true });
    close.on('pointerdown', () => this.close());
    this.input.keyboard?.on('keydown-ESC', () => this.close());
    const items = [pressable('close', close), ...this.rowObjs.map((o, i) => pressable(`row:${i}`, o.zone)), pressable('play', this.buttonZone)];
    this.focus = createFocus(this, T, { items });

    // The first row per plan 72, D5 (trialsFirstRow; a first visit opens on trial 1, the unlock chain's D5). Opening marks the open trials seen.
    this.boardGen = 0;
    this.select(this.firstRow(v));
    play?.markTrialsSeen?.();
    this.focus.show(); // only under a controller (registry padMode)
  }

  /** A row's tap (or A on it): choose it, while this overlay is on top. */
  tapRow(i) {
    if (isTopOverlay(this)) this.select(i);
  }

  /** Choose row i: its highlight, the detail, the board (asked of Play; a later choice wins) and the button. */
  select(i) {
    const r = this.view.rows[i];
    if (!r) return;
    this.sel = i;
    this.registry.set('trialsSel', i);
    this.rowObjs.forEach((o, j) => o.bg.setFillStyle(0x3a1a2c, j === i ? 1 : 0).setStrokeStyle(j === i ? 3 : 0, 0xe85e96));
    const loc = this.locale;
    this.dName.setText(`${r.n} · ${t(loc, `trialName_${r.id}`)}`);
    this.dRule.setText(t(loc, `trialRule_${r.id}`));
    this.dGoal.setText(t(loc, 'trialsGoal').replace('{n}', String(r.goal)));
    this.showMine(r);
    this.showBoard(null);
    const gen = ++this.boardGen;
    Promise.resolve(this.scene.get('Play')?.trialBoard?.(r.id))
      .catch(() => null)
      .then((board) => {
        if (gen === this.boardGen && this.sys.isActive()) {
          this.showBoard(board, board === null);
          this.showPlace(i, board);
        }
      });
    this.button.setText(t(loc, this.view.test ? 'trialsPractice' : 'trialsPlay')).setVisible(!r.locked);
    this.buttonZone.setVisible(!r.locked);
    this.lockText.setText(r.locked ? this.unlockHint(r) : '').setVisible(r.locked);
  }

  /** The row the overlay opens on (plan 72, D5; the unlock chain: a first visit opens on trial 1): trialsFirstRow over the view. */
  firstRow(v) {
    return trialsFirstRow(v.rows, { fresh: v.fresh, firstVisit: v.firstVisit, remembered: this.registry.get('trialsSel') });
  }

  /** A locked row's hint where Play would be (plan 72, D4; the unlock chain, D1): 🏆 level 1 until it is cleared, then how many more ✓ it needs. */
  unlockHint(r) {
    if (r.needs?.level) return t(this.locale, 'trialsUnlockLevel').replace('{n}', String(r.needs.level));
    return r.needs?.more === 1 ? t(this.locale, 'trialsUnlockNext') : t(this.locale, 'trialsUnlockMore').replace('{k}', String(r.needs?.more));
  }

  /** A row's right-hand text: ✓ and the place, or 🔒 Locked. */
  rowTail(r) {
    return r.locked ? `\u{1F512} ${t(this.locale, 'trialsLocked')}` : [r.cleared ? '✓' : null, placeGlyph(r.place)].filter(Boolean).join('  ');
  }

  /** The detail's "Best n · Place" line for row r. */
  showMine(r) {
    const loc = this.locale;
    const mine = [t(loc, 'trialsBest').replace('{n}', r.best > 0 ? String(r.best) : '–')];
    if (placeGlyph(r.place)) mine.push(t(loc, 'trialsPlace').replace('{place}', placeGlyph(r.place)));
    this.dMine.setScale(1).setText(mine.join('  ·  '));
    this.dMine.setScale(fitScale(this.dMine.width, this.L.panel.width - 60, 0));
  }

  /**
   * Row i's place from its board's answer (plan 33, 4.3): the player's own row's rank, or none without one; the row's
   * text and the detail line are redrawn when it changed. No answer (null) changes nothing; practice shows no place.
   */
  showPlace(i, board) {
    const r = this.view.rows[i];
    if (!r || !board || this.view.test) return;
    const place = Number.isInteger(board.me?.rank) ? board.me.rank : null;
    if (place === r.place) return;
    r.place = place;
    const o = this.rowObjs[i];
    if (o?.tailText) {
      o.tailText.setText(this.rowTail(r));
      o.name.setScale(1);
      o.name.setScale(fitScale(o.name.width, this.L.right - (this.L.left + 44) - o.tailText.width - 16, 0));
    }
    if (this.sel === i) this.showMine(r);
  }

  /**
   * The top 10 rows; the empty line when there are none; the offline line when the read failed (`failed`: no answer,
   * plan 71, D3); no line while it is still loading (board null, not failed).
   */
  showBoard(board, failed = false) {
    const rows = Array.isArray(board?.rows) ? board.rows.slice(0, this.boardRows.length) : [];
    this.boardRows.forEach((row, j) => {
      const e = rows[j];
      row.rank.setText(e ? (placeGlyph(e.rank) ?? '') : '');
      row.name.setText(e ? String(e.name ?? '') : '');
      row.pipes.setText(e ? String(e.pipes ?? '') : '');
      row.name.setScale(1);
      if (e) row.name.setScale(fitScale(row.name.width, this.L.right - this.L.left - 140, 0));
    });
    this.boardEmpty.setText(t(this.locale, failed ? 'leaderboardOffline' : 'trialsBoardEmpty'));
    this.boardEmpty.setVisible(failed || (board !== null && rows.length === 0));
  }

  press() {
    if (!isTopOverlay(this)) return;
    const r = this.view.rows[this.sel];
    if (!r || r.locked) return;
    const play = this.scene.get('Play');
    this.scene.stop();
    play?.startTrial?.({ id: r.id });
  }

  close() {
    if (!isTopOverlay(this)) return;
    const play = this.scene.get('Play');
    const result = chromeIntent({ state: play?.state ?? 'ready', overlay: 'trials', input: 'close' });
    if (result.do !== 'closeTop') return;
    this.scene.stop();
    if (result.armResumeLockout) play?.armResumeLockout?.();
  }
}
