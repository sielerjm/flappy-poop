import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LAST_UPDATED, VERSION, versionText } from '../src/logic.js';
import { t, LOCALES } from '../src/i18n.js';

function aboutText(locale) {
  return [
    t(locale, 'aboutName'),
    t(locale, 'aboutTagline'),
    t(locale, 'aboutBlurb'),
    t(locale, 'aboutLlmNote'),
    t(locale, 'aboutCreditsTitle'),
    t(locale, 'aboutInspired'),
    t(locale, 'aboutThanks'),
    t(locale, 'aboutCreditsIntro'),
    t(locale, 'aboutCredits'),
  ].join('\n');
}

test('ABOUT_TEXT names the author, LLM assistance, engine, language, and sound credit', () => {
  for (const locale of LOCALES) {
    const body = aboutText(locale);
    assert.match(body, /Michael Sieler/);
    assert.match(body, /LLM/);
    assert.match(body, /Phaser/);
    assert.match(body, /JavaScript/);
    assert.match(body, /MacKaffee/);
    assert.match(body, /fart sound effect \(reed\)/);
    assert.match(body, /Shine 11/);
    assert.match(body, /BenKirb/);
    // every file in assets/sfx/ is credited in About too, not only in CREDITS.md (plan 60, Michael 30 Nov)
    for (const author of ['freesound_gamestudio', 'Universfield', 'PhilSavlem', 'FreeSounds-4U', 'Soumages', 'krnash', 'chancelombardo', 'ShidenBeatsMusic', 'Dragon-Studio', 'tanweraman', 'djartmusic']) {
      assert.ok(body.includes(author), `${locale}: About credits ${author}`);
    }
    assert.match(body, /Tori Schummer/);
    assert.match(body, /Niklas Werner/);
    assert.match(body, /Flappy Poop/);
  }
});

test('About keeps Flappy Bird, Michael, the thanks and Claude in view; the outside credits sit behind Show / Hide (plan 60)', () => {
  for (const locale of LOCALES) {
    for (const key of ['aboutInspired', 'aboutThanks', 'aboutCreditsIntro', 'aboutCreditsShow', 'aboutCreditsHide']) {
      assert.ok(t(locale, key) && t(locale, key) !== key, `${locale}: ${key} has text`);
    }
    assert.match(t(locale, 'aboutInspired'), /Flappy Bird/);
    assert.match(t(locale, 'aboutBlurb'), /Michael Sieler/);
    assert.match(t(locale, 'aboutThanks'), /Tori Schummer/);
    assert.match(t(locale, 'aboutThanks'), /Niklas Werner/);
    assert.match(t(locale, 'aboutLlmNote'), /LLM/);
    assert.match(t(locale, 'aboutLlmNote'), /Claude/);
    const list = t(locale, 'aboutCredits');
    assert.doesNotMatch(list, /Tori Schummer|Niklas Werner|Flappy Bird|Michael Sieler/, `${locale}: the always-visible credits are not repeated behind Show`);
    assert.match(list, /DeepL/, `${locale}: the translation line`);
    assert.match(list, /Claude/, `${locale}: translated by Claude`);
  }
});

test('LAST_UPDATED is a player-facing date and time', () => {
  assert.equal(typeof LAST_UPDATED, 'string');
  assert.ok(LAST_UPDATED.length > 0);
  assert.match(LAST_UPDATED, /20\d\d/);
  assert.match(LAST_UPDATED, /\d:\d/);
});

test('every overlay\'s version line carries the version and the beta tag in both locales', () => {
  assert.match(VERSION, /^\d+\.\d+\.\d+$/);
  assert.equal(versionText('en'), `v${VERSION} beta`);
  assert.ok(versionText('zh-Hans').startsWith(`v${VERSION} `) && versionText('zh-Hans') !== versionText('en'));
  assert.equal(versionText('xx'), versionText('en'), 'unknown locale falls back to English');
});
