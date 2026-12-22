import '../phaserReady.js'; // first: Phaser exists before this module runs (plan 35, 1.2)
import { EDUCATION, GAME_HEIGHT, TUNING as T } from '../config.js';
import { versionText, chromeIntent, overlayOutsideHit, dailyGlyphNow, dailyDay, adventSeason, openNewTab, tutorialUrl } from '../logic.js';
import { createFocus, pressable } from '../ui/focus.js';
import { isTopOverlay, openChangelog } from '../ui/overlayStack.js';
import { t, howToItems, tutorialItems, metaFontSize } from '../i18n.js';
import { TOILET_EMOJI } from '../save.js';
import { createScrollView } from '../ui/scrollView.js';

const STYLE = { fontFamily: 'sans-serif', fontStyle: 'bold', color: '#ffffff', align: 'center' };
/** Rows drawn as an emoji instead of a texture (see howToItems). */
const EMOJI_ROWS = {
  toilet: TOILET_EMOJI,
  levels: '🏁',
  controls: '🎮',
  twoPlayer: '👥',
  tournament: '🏅',
  education: '📚',
  superQ: '\u2753', // plan 34: the challenge question (the see-through bubble art would lose its black ? on the dark panel)
  info: 'ℹ️',
  language: '🌐',
  feedback: '💬',
  leaderboard: '🏆',
  sound: '🔊',
  settings: '⚙️',
};

/** How to play overlay: title, rules, one row per item, scrollable (see ui/scrollView.js). */
export class HowTo extends Phaser.Scene {
  constructor() {
    super('HowTo');
  }

  create() {
    this.scene.bringToTop();
    const locale = this.scene.get('Play')?.getLocale?.() ?? 'en';
    const W = this.scale.width; // the live field (wider than 720 on desktop); the panel stays centred
    const cx = W / 2;
    const cy = GAME_HEIGHT / 2;
    const panel = { x: cx, y: cy, width: 600, height: 1000 };
    const dimmer = this.add.rectangle(W / 2, GAME_HEIGHT / 2, W, GAME_HEIGHT, 0x000000, 0.55).setInteractive();
    dimmer.on('pointerdown', (pointer) => {
      if (overlayOutsideHit(pointer.x, pointer.y, panel)) this.close();
    });
    const panelRect = this.add.rectangle(cx, cy, panel.width, panel.height, 0x1a0b14, 0.95).setStrokeStyle(8, 0xe85e96);
    const close = this.add.text(cx + 256, cy - 456, '✕', { ...STYLE, fontSize: '48px' }).setOrigin(0.5).setInteractive({ useHandCursor: true });
    close.on('pointerdown', () => this.close());

    const sv = createScrollView(this, panel, { fixed: [dimmer, panelRect, close] });

    sv.add(this.add.text(cx, cy - 440, t(locale, 'howToTitle'), { ...STYLE, fontSize: '52px', color: '#f8a0c8' }).setOrigin(0.5));
    sv.add(
      this.add
        .text(cx, cy - 330, t(locale, 'howToBody'), {
          ...STYLE,
          fontSize: '28px',
          color: '#c9b8dc',
          fontStyle: 'normal',
          wordWrap: { width: 520, useAdvancedWrap: true },
          lineSpacing: 6,
        })
        .setOrigin(0.5),
    );

    // Rows (pipe first, the tray buttons last): icon at the left, name + wrapped detail at
    // the right. Rows flow from each detail's real height (min pitch 136 px).
    const ROW_PITCH = 136;
    let nextY = cy - 190;
    let lastBottom = nextY;
    // The off switch (plan 28) hides the 📚 row: asked of Play, as the 📚 tab, Stats and the save panel ask (AUD-044).
    howToItems(locale, { education: this.scene.get('Play')?.educationAvailable?.() ?? EDUCATION.enabled !== false, daily: dailyGlyphNow(this.registry, T), dailyReplay: adventSeason(dailyDay(this.registry), T) }).forEach((item) => {
      const y = nextY;
      if (item.key === 'pipe') {
        // pipe.png is 128x1280 with the cap at the top: show a 64x80 cap slice.
        sv.add(this.add.image(cx - 220, y - 40, 'pipe').setOrigin(0.5, 0).setScale(0.5).setCrop(0, 0, 128, 160));
      } else if (item.key === 'daily' || EMOJI_ROWS[item.key]) {
        const glyph = item.key === 'daily' ? dailyGlyphNow(this.registry, T) : EMOJI_ROWS[item.key]; // the 🌞, or December's 🎅 (plan 17)
        sv.add(this.add.text(cx - 220, y, glyph, { fontFamily: 'sans-serif', fontSize: '56px' }).setOrigin(0.5));
      } else {
        const ic = this.seasonIcon(item.key); // December's twin (T12)
        sv.add(this.add.image(cx - 220, y, ic.key).setDisplaySize(80 * ic.mul, 80 * ic.mul));
      }
      sv.add(this.add.text(cx - 160, y - 34, item.name, { ...STYLE, fontSize: '32px', color: '#f8a0c8' }).setOrigin(0, 0.5));
      // Top-aligned under the name so a three-line detail grows downward.
      const detail = sv.add(
        this.add
          .text(cx - 160, y - 14, item.detail, {
            ...STYLE,
            fontSize: '26px',
            color: '#c9b8dc',
            fontStyle: 'normal',
            align: 'left',
            wordWrap: { width: 400, useAdvancedWrap: true },
          })
          .setOrigin(0, 0),
      );
      const bottom = Math.max(y + 44, detail.y + detail.height);
      lastBottom = Math.max(lastBottom, bottom);
      nextY = Math.max(y + ROW_PITCH, bottom + 60);
    });

    // The README tutorials (plan 80): one link each, in a new tab, so a paused run stays.
    const tutorialsY = lastBottom + 80;
    sv.add(this.add.text(cx, tutorialsY, t(locale, 'tutorialsTitle'), { ...STYLE, fontSize: '36px' }).setOrigin(0.5));
    const tutorials = tutorialItems(locale, { daily: dailyGlyphNow(this.registry, T) }).map(({ slug, label }, i) => ({
      slug,
      link: sv.link(
        sv.add(this.add.text(cx, tutorialsY + 80 + i * 84, label, { ...STYLE, fontSize: '32px', color: '#f8a0c8', padding: { x: 16, y: 20 } }).setOrigin(0.5)),
        () => openNewTab(tutorialUrl(slug)),
      ),
    }));

    const feedbackY = tutorials.at(-1).link.y + 110;
    const feedbackLink = sv.link(sv.add(this.add.text(cx, feedbackY, t(locale, 'feedbackLink'), { ...STYLE, fontSize: '36px', color: '#f8a0c8' }).setOrigin(0.5)), () =>
      this.scene.get('Play')?.handleChrome('feedback'),
    );

    const versionY = feedbackY + 80;
    // The version line opens What's new over this panel (as every overlay's does).
    const versionLink = sv.link(
      sv.add(
        this.add
          .text(cx, versionY, versionText(locale), {
            ...STYLE,
            fontSize: metaFontSize(locale),
            color: '#f8a0c8',
            fontStyle: 'normal',
          })
          .setOrigin(0.5),
      ),
      () => openChangelog(this),
    );
    sv.finish(versionY);

    this.input.keyboard?.on('keydown-ESC', () => this.close());
    // Controller: left / right walk ✕, the tutorial links, the feedback link and the version line (scrolled into view), up / down scroll the rows.
    this.scroll = sv;
    this.focus = createFocus(this, T, {
      items: [pressable('close', close), ...tutorials.map(({ slug, link }) => pressable(`tutorial:${slug}`, link, { event: 'pointerup', scrolled: true })), pressable('feedback', feedbackLink, { event: 'pointerup', scrolled: true }), pressable('changelog', versionLink, { event: 'pointerup', scrolled: true })],
      scrolled: sv,
      onVertical: (dir) => sv.scrollBy(dir === 'up' ? T.focus.scrollStepPx : -T.focus.scrollStepPx),
    });
    this.focus.show(); // only under a controller (registry padMode)
  }

  /** A stock icon's December twin and size factor from Play's skin (plan 17, T12); the stock when there is no Play. */
  seasonIcon(stock) {
    return this.scene.get('Play')?.seasonIcon?.(stock) ?? { key: stock, mul: 1 };
  }

  close() {
    if (!isTopOverlay(this)) return; // What's new or Feedback is over it
    const play = this.scene.get('Play');
    const stackedAbout = this.scene.isActive('About');
    const result = chromeIntent({
      state: play?.state ?? 'ready',
      overlay: 'howto',
      stackedAbout,
      input: 'close',
    });
    if (result.do !== 'closeTop') return;
    this.scene.stop();
    if (result.closeAbout) this.scene.stop('About');
    if (result.armResumeLockout) play?.armResumeLockout?.();
  }
}
