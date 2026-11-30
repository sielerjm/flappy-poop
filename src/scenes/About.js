import '../phaserReady.js'; // first: Phaser exists before this module runs (plan 35, 1.2)
import { GAME_HEIGHT, TUNING as T } from '../config.js';
import { versionText, LAST_UPDATED, chromeIntent, overlayOutsideHit } from '../logic.js';
import { createFocus, pressable } from '../ui/focus.js';
import { isTopOverlay, openChangelog } from '../ui/overlayStack.js';
import { t, metaFontSize } from '../i18n.js';
import { createScrollView } from '../ui/scrollView.js';

const STYLE = { fontFamily: 'sans-serif', fontStyle: 'bold', color: '#ffffff', align: 'center' };
const MUTED = { ...STYLE, fontStyle: 'normal', color: '#c9b8dc' };

/**
 * About overlay: name and tagline, then the How to play and feedback links, then the credits: the
 * header, Inspired by Flappy Bird, the author line, the thanks and the LLM note (Claude) always, then a one-line intro and a Show / Hide
 * link over the outside credits (engine, sounds, scheduler; plan 60), hidden on every open. The version
 * and Updated lines come last and move down while the list is open. It scrolls like What's new
 * (ui/scrollView.js) once longer than its panel.
 */
export class About extends Phaser.Scene {
  constructor() {
    super('About');
  }

  create() {
    this.scene.bringToTop();
    const locale = this.scene.get('Play')?.getLocale?.() ?? 'en';
    const W = this.scale.width; // the live field (wider than 720 on desktop); the panel stays centred
    const cx = W / 2;
    const cy = GAME_HEIGHT / 2;
    const panel = { x: cx, y: cy, width: 600, height: 1000 };
    const wrap = { width: 520, useAdvancedWrap: true };
    const dimmer = this.add.rectangle(W / 2, GAME_HEIGHT / 2, W, GAME_HEIGHT, 0x000000, 0.55).setInteractive();
    dimmer.on('pointerdown', (pointer) => {
      if (overlayOutsideHit(pointer.x, pointer.y, panel)) this.close();
    });
    const panelRect = this.add.rectangle(cx, cy, panel.width, panel.height, 0x1a0b14, 0.95).setStrokeStyle(8, 0xe85e96);
    const close = this.add.text(cx + 256, cy - 456, '✕', { ...STYLE, fontSize: '48px' }).setOrigin(0.5).setInteractive({ useHandCursor: true });
    close.on('pointerdown', () => this.close());

    const sv = createScrollView(this, panel, { fixed: [dimmer, panelRect, close] });

    sv.add(this.add.text(cx, cy - 440, t(locale, 'aboutTitle'), { ...STYLE, fontSize: '52px', color: '#f8a0c8' }).setOrigin(0.5));

    // Top-origin stack so multi-line blurb/credits grow downward and never overlap titles.
    let y = cy - 360;
    const stack = (key, style, gapAfter) => {
      const text = sv.add(this.add.text(cx, y, t(locale, key), style).setOrigin(0.5, 0));
      y += text.height + gapAfter;
      return text;
    };

    stack('aboutName', { ...STYLE, fontSize: '40px' }, 12);
    stack('aboutTagline', { ...MUTED, fontSize: '26px', wordWrap: wrap, lineSpacing: 4 }, 48);

    // The links first, in reach without scrolling.
    const howToLink = sv.link(sv.add(this.add.text(cx, y, t(locale, 'howToPlay'), { ...STYLE, fontSize: '40px', color: '#f8a0c8' }).setOrigin(0.5, 0)), () =>
      this.scene.get('Play')?.handleChrome('howto'),
    );
    y += 72;
    const feedbackLink = sv.link(sv.add(this.add.text(cx, y, t(locale, 'feedbackLink'), { ...STYLE, fontSize: '36px', color: '#f8a0c8' }).setOrigin(0.5, 0)), () =>
      this.scene.get('Play')?.handleChrome('feedback'),
    );
    y += feedbackLink.height + 64;

    // Then the credits (plan 60, Michael 30 Nov, his order): the header; Inspired by Flappy Bird; Michael, then the thanks to Tori and
    // Niklas, then the coding credit to Claude, always; the intro and the Show / Hide link; the outside credits
    // behind it, hidden on every open.
    stack('aboutCreditsTitle', { ...STYLE, fontSize: '28px', color: '#f8a0c8' }, 14);
    stack('aboutInspired', { ...MUTED, fontSize: '22px', wordWrap: wrap, lineSpacing: 4 }, 12);
    stack('aboutBlurb', { ...MUTED, fontSize: '22px', wordWrap: wrap, lineSpacing: 4 }, 12);
    stack('aboutThanks', { ...MUTED, fontSize: '22px', wordWrap: wrap, lineSpacing: 4 }, 12);
    stack('aboutLlmNote', { ...MUTED, fontSize: '22px', wordWrap: wrap, lineSpacing: 4 }, 20);
    stack('aboutCreditsIntro', { ...MUTED, fontSize: '22px', wordWrap: wrap, lineSpacing: 4 }, 16);
    const creditsLink = sv.link(sv.add(this.add.text(cx, y, t(locale, 'aboutCreditsShow'), { ...STYLE, fontSize: '30px', color: '#f8a0c8' }).setOrigin(0.5, 0)), () =>
      this.toggleCredits(),
    );
    y += creditsLink.height + 24;
    const creditsList = sv.add(this.add.text(cx, y, t(locale, 'aboutCredits'), { ...MUTED, fontSize: '24px', wordWrap: wrap, lineSpacing: 8 }).setOrigin(0.5, 0).setVisible(false));
    y = creditsLink.y + creditsLink.height + 24; // closed: the version lines sit under the link (closed, About fits its panel)

    // The version lines at the very bottom.
    const metaSize = metaFontSize(locale);
    const versionLink = sv.link(sv.add(this.add.text(cx, y, versionText(locale), { ...STYLE, fontSize: metaSize, color: '#f8a0c8', fontStyle: 'normal' }).setOrigin(0.5, 0)), () =>
      openChangelog(this),
    );
    y += 48;
    // The version and "Updated <stamp>" both link to What's new (the Changelog overlay).
    const updated = sv.link(
      sv.add(
        this.add
          .text(cx, y, `${t(locale, 'updatedPrefix')} ${LAST_UPDATED}`, {
            ...STYLE,
            fontSize: metaSize,
            color: '#f8a0c8',
            fontStyle: 'normal',
          })
          .setOrigin(0.5, 0),
      ),
      () => this.scene.get('Play')?.handleChrome('changelog'),
    );
    sv.finish(updated.y + updated.height);
    this.credits = { open: false, locale, link: creditsLink, list: creditsList, version: versionLink, updated, closedTop: versionLink.y, sv };
    // Under a controller the list starts open: a pad scrolls About with up / down and cannot always land the ring on the link (plan 60 audit).
    if (this.registry.get('padMode')) this.toggleCredits({ reveal: false });

    this.input.keyboard?.on('keydown-ESC', () => this.close());
    // Controller: left / right walk ✕ and the links (scrolled into view), up / down scroll the text.
    this.scroll = sv;
    this.focus = createFocus(this, T, {
      items: [
        pressable('close', close),
        pressable('howto', howToLink, { event: 'pointerup', scrolled: true }),
        pressable('feedback', feedbackLink, { event: 'pointerup', scrolled: true }),
        pressable('credits', creditsLink, { event: 'pointerup', scrolled: true }),
        pressable('version', versionLink, { event: 'pointerup', scrolled: true }),
        pressable('changelog', updated, { event: 'pointerup', scrolled: true }),
      ],
      scrolled: sv,
      onVertical: (dir) => sv.scrollBy(dir === 'up' ? T.focus.scrollStepPx : -T.focus.scrollStepPx),
    });
    this.focus.show(); // only under a controller (registry padMode)
  }

  /** Show or hide the outside credits (plan 60): the list, the link's words, the version lines below it, the scroll range; opening brings the list's first lines into view. */
  toggleCredits({ reveal = true } = {}) {
    const c = this.credits;
    if (!c) return;
    c.open = !c.open;
    c.list.setVisible(c.open);
    c.link.setText(t(c.locale, c.open ? 'aboutCreditsHide' : 'aboutCreditsShow'));
    const top = c.open ? c.list.y + c.list.height + 56 : c.closedTop;
    c.version.setY(top);
    c.updated.setY(top + 48);
    c.sv.setContentBottom(c.updated.y + c.updated.height);
    if (c.open && reveal) c.sv.scrollTo(c.link.y, c.list.y + Math.min(c.list.height, 240));
  }

  close() {
    if (!isTopOverlay(this)) return; // How to play, What's new or Feedback is over it
    const play = this.scene.get('Play');
    const result = chromeIntent({
      state: play?.state ?? 'ready',
      overlay: 'about',
      stackedSettings: this.scene.isActive('Settings'),
      input: 'close',
    });
    if (result.do !== 'closeTop') return;
    this.scene.stop();
    if (result.armResumeLockout) play?.armResumeLockout?.();
  }
}
