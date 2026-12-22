// Plan 80: the README tutorials linked from the help pages (How to play, the (?) cards, the tournament panel's ?).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { TUTORIALS } from '../src/config.js';
import { openNewTab, tutorialUrl } from '../src/logic.js';
import { LOCALES, tutorialItems } from '../src/i18n.js';

const root = new URL('../', import.meta.url);

test('every linked tutorial is a listed page in this tree (a page that is not on main yet must not be linked)', () => {
  const listed = JSON.parse(readFileSync(new URL('docs/tutorials/index.json', root), 'utf8')).tutorials;
  for (const slug of TUTORIALS.slugs) {
    assert.ok(listed.includes(slug), `${slug} is in docs/tutorials/index.json`);
    assert.ok(existsSync(new URL(`docs/tutorials/${slug}.md`, root)), `${slug}.md exists`);
    assert.equal(tutorialUrl(slug), `https://github.com/sielerjm/flappy-poop/blob/main/docs/tutorials/${slug}.md`);
  }
  assert.equal(tutorialUrl('nope'), null);
});

test('How to play lists each tutorial once, in order, with a label in every locale; the daily wears the given glyph', () => {
  for (const locale of LOCALES) {
    const items = tutorialItems(locale, { daily: '\u{1F385}' });
    assert.deepEqual(items.map((i) => i.slug), TUTORIALS.slugs, locale);
    for (const { slug, label } of items) assert.ok(label.length > 3 && !label.includes('undefined'), `${locale} ${slug}: ${label}`);
    assert.ok(items.at(-1).label.startsWith('\u{1F385} '), locale);
  }
});

test('openNewTab never navigates the game away: a blocked popup is just "none"', () => {
  const calls = [];
  const location = { assign: (u) => calls.push(['assign', u]) };
  assert.equal(openNewTab('https://x.test/', { open: () => null, location }), 'none');
  assert.deepEqual(calls, []);
  assert.equal(openNewTab('https://x.test/', { open: (...a) => (calls.push(a), {}), location }), 'window');
  assert.deepEqual(calls, [['https://x.test/', '_blank']]);
});

/** A Phaser-like scene whose texts remember their handlers. */
function fakeScene() {
  const texts = [];
  const obj = (kind, text = '') => {
    const o = { kind, text, on: (type, fn) => ((o.handlers[type] = fn), o), handlers: {}, height: 40, y: 0, setY: (y) => ((o.y = y), o) };
    for (const m of ['setOrigin', 'setInteractive', 'setStrokeStyle', 'setDepth']) o[m] = () => o;
    return o;
  };
  const add = {
    text: (_x, _y, s) => (texts.push(obj('text', s)), texts.at(-1)),
    rectangle: () => obj('rect'),
    container: (_x, _y, list) => Object.assign(obj('container'), { list }),
  };
  return { texts, scale: { width: 720 }, add };
}

test("the (?) card's tutorial link opens the page on release, under the text; a card without one has no link", async () => {
  const { helpCard } = await import('../src/ui/helpCard.js');
  const opened = [];
  const realOpen = globalThis.open;
  globalThis.open = (url) => (opened.push(url), {});
  try {
    const s = fakeScene();
    const card = helpCard(s, 'body', () => {}, { tutorial: { locale: 'en', slug: 'daily-dump' } });
    const link = s.texts.find((o) => o.text.includes('Step-by-step'));
    assert.ok(link && card.list.includes(link));
    assert.equal(link.handlers.pointerdown, undefined, 'a touch only grants a new tab on release');
    link.handlers.pointerup();
    assert.deepEqual(opened, [tutorialUrl('daily-dump')]);
    assert.ok(link.y > s.texts.find((o) => o.text === 'body').y);
    const plain = fakeScene();
    helpCard(plain, 'body', () => {});
    assert.equal(plain.texts.some((o) => o.text.includes('Step-by-step')), false);
  } finally {
    globalThis.open = realOpen;
  }
});
