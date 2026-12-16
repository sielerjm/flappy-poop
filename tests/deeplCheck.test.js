// tools/deepl/lib.mjs and tools/deepl_check.mjs (plan 58, 1.1): the DeepL translation check, offline.
// The pure parts run on fixtures and on the real catalog; the CLI runs through run() with a stub fetch and a fake
// key, so no network is touched and `npm test` stays offline. The fake key must never reach a log line or a file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { catalogFor } from '../src/i18n.js';
import { CARDS } from '../src/questions.js';
import { CHANGELOG } from '../src/changelog.js';
import {
  batches, cacheKey, collectPairs, glossaryHash, glossaryMisses, glossaryTsv, mask, parseGlossary,
  placeholderMismatch, placeholdersOf, reportMarkdown, selectChanged, similarity, unmask,
} from '../tools/deepl/lib.mjs';
import { run } from '../tools/deepl_check.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const NOTES = readFileSync(join(ROOT, 'TRANSLATION_NOTES.md'), 'utf8');
const EN = catalogFor('en');
const ZH = catalogFor('zh-Hans');
const FAKE_KEY = '00000000-0000-0000-0000-000000000000:fx';
const strings = (o) => Object.entries(o).filter(([, v]) => typeof v === 'string');

// --- collectPairs ---

test('collectPairs: a tiny fixture gives the expected ids, same and missing rows', () => {
  const card = { id: 'X-01', q: 'Q?', answer: 'A', wrong: ['W1', 'W2'], explain: 'E', zh: { q: '问？', answer: '答', wrong: ['错一', '错二'], explain: '解' } };
  const pairs = collectPairs({
    en: { a: 'Hello {n}', b: 'Same', c: 5 },
    zh: { a: '你好 {n}', b: 'Same', c: 5 },
    cards: [card, { ...card, id: 'X-02', retired: true }, { ...card, id: 'X-03', zh: undefined }],
    changelog: [{ version: '1.0.0', date: 'x', notes: { en: ['one', 'two', 'three'], 'zh-Hans': ['甲', '乙'] } }],
  });
  assert.deepEqual(pairs.map((p) => p.id), [
    'i18n:a', 'i18n:b',
    'card:X-01:q', 'card:X-01:answer', 'card:X-01:wrong.0', 'card:X-01:wrong.1', 'card:X-01:explain',
    'changelog:1.0.0:0', 'changelog:1.0.0:1', 'changelog:1.0.0:2',
  ]);
  const byId = Object.fromEntries(pairs.map((p) => [p.id, p]));
  assert.equal(byId['i18n:a'].same, undefined);
  assert.equal(byId['i18n:b'].same, true);
  assert.equal(byId['card:X-01:wrong.1'].zh, '错二');
  assert.equal(byId['changelog:1.0.0:1'].zh, '乙');
  assert.equal(byId['changelog:1.0.0:2'].zh, null);
  assert.equal(byId['changelog:1.0.0:2'].problem, 'missing');
  assert.equal(byId['changelog:1.0.0:2'].en, 'three');
  assert.deepEqual(pairs.filter((p) => p.source === 'cards').length, 5);
});

test('collectPairs: the real catalog gives one pair per string key and 5 per live card', () => {
  const pairs = collectPairs({ en: EN, zh: ZH, cards: CARDS, changelog: CHANGELOG });
  assert.equal(pairs.filter((p) => p.source === 'i18n').length, strings(EN).length);
  const live = CARDS.filter((c) => c.zh && !c.retired).length;
  assert.ok(live > 0);
  assert.equal(pairs.filter((p) => p.source === 'cards').length, live * 5);
  const bullets = CHANGELOG.reduce((n, e) => n + e.notes.en.length, 0);
  assert.equal(pairs.filter((p) => p.source === 'changelog').length, bullets);
  assert.equal(new Set(pairs.map((p) => p.id)).size, pairs.length, 'ids are unique');
});

// --- placeholders and masking ---

test('placeholdersOf and placeholderMismatch: a dropped {n} is found, the real adventToGo misses {total}', () => {
  assert.deepEqual(placeholdersOf('{n} of {total} to go, {n}'), ['{n}', '{n}', '{total}']);
  assert.deepEqual(placeholdersOf('none'), []);
  assert.equal(placeholderMismatch({ en: 'Level {n}', zh: '第 {n} 关' }), null);
  assert.deepEqual(placeholderMismatch({ en: 'Level {n}', zh: '关卡' }), { missing: ['{n}'], extra: [] });
  assert.deepEqual(placeholderMismatch({ en: 'Level', zh: '第 {n} 关' }), { missing: [], extra: ['{n}'] });
  assert.equal(placeholderMismatch({ en: 'x', zh: null }), null);
  const real = placeholderMismatch({ en: EN.adventToGo, zh: ZH.adventToGo });
  assert.deepEqual(real, { missing: ['{total}'], extra: [] });
});

test('mask turns {n} of {total} into two <ph/> tags and unmask restores it', () => {
  const m = mask('{n} of {total}');
  assert.equal(m.masked, '<ph i="0"/> of <ph i="1"/>');
  assert.deepEqual(m.slots, ['{n}', '{total}']);
  assert.equal(unmask(m.masked, m.slots), '{n} of {total}');
  const e = mask('a & b < c > d {x}');
  assert.equal(e.masked, 'a &amp; b &lt; c &gt; d <ph i="0"/>');
  assert.equal(unmask(e.masked, e.slots), 'a & b < c > d {x}');
  assert.equal(unmask('<ph i="0" /> and <ph i="1"></ph>', ['{a}', '{b}']), '{a} and {b}', 'tolerates DeepL re-spelling a tag');
});

test('mask/unmask round-trips every catalog string, card field and changelog bullet', () => {
  const all = [
    ...strings(EN).map(([, v]) => v), ...strings(ZH).map(([, v]) => v),
    ...collectPairs({ en: EN, zh: ZH, cards: CARDS, changelog: CHANGELOG }).flatMap((p) => [p.en, p.zh]).filter((s) => typeof s === 'string'),
    'literal &lt; and &amp; stay as they were',
  ];
  assert.ok(all.length > 1500);
  for (const s of all) {
    const m = mask(s);
    assert.ok(!/[{}]/.test(m.masked), `a placeholder survived masking in ${JSON.stringify(s)}`);
    assert.equal(unmask(m.masked, m.slots), s);
  }
});

// --- glossary ---

test('parseGlossary reads the item terms and the card glossary list rows from the real notes', () => {
  const { entries, skipped } = parseGlossary(NOTES);
  const map = new Map(entries);
  assert.ok(entries.length >= 9);
  for (const t of ['Pipe', 'Beans', 'Fiber', 'Probiotic', 'Postbiotic', 'Bad bacteria', 'Mystery box', 'Coin', 'Shop']) assert.ok(map.has(t), `item term ${t}`);
  assert.equal(map.get('Postbiotic'), '后生元');
  assert.equal(map.get('Mystery box'), '神秘盒子');
  assert.equal(map.get('probiotic'), '益生菌');
  assert.equal(map.get('bile acids'), '胆汁酸');
  assert.equal(map.get('microbial community'), '微生物群落', 'a slash alternative keeps its first (1.2)');
  assert.equal(map.get('butyrate'), '丁酸', 'a comma list pairs item by item (1.2)');
  assert.equal(typeof skipped, 'number');
  for (const [en, zh] of entries) {
    assert.ok(en && zh, 'no empty side');
    assert.ok(!/[;；()（）\t\n*`/,、]/.test(en + zh), `clean entry ${en} / ${zh}`);
  }
  assert.equal(new Set(entries.map(([en]) => en)).size, entries.length, 'each English term once');
});

test('parseGlossary on a small table: markup, parentheticals, uneven rows, repeats', () => {
  const md = [
    '## Glossary (items)', '', '| English | Simplified Chinese |', '|---|---|',
    '| **Pipe** | `管道` |', '| Pipe | 另一个 |', '| a; b | 甲 |', '| fibre (dietary) | 膳食纤维（游戏里的道具仍是“纤维”） |',
    '| x; y (z) | 一；二（三；四） |', '| empty | |', '| p / q | 丙 / 丁 |', '| u, v | 戊、己 |', '| r, s | 庚 |', '',
    '## Other', '', '| Ignored | 忽略 |', '',
  ].join('\n');
  const { entries, skipped } = parseGlossary(md);
  assert.deepEqual(entries, [['Pipe', '管道'], ['fibre', '膳食纤维'], ['x', '一'], ['y', '二'], ['p', '丙'], ['u', '戊'], ['v', '己'], ['r, s', '庚']]);
  assert.equal(skipped, 1, 'only the a; b row had uneven parts');
});

test('glossaryMisses flags a term whose Chinese is absent and passes one that is there', () => {
  const entries = [['coins', '金币'], ['Shop', '商店']];
  assert.deepEqual(glossaryMisses({ en: 'Your coins', zh: '你的钱' }, entries), [['coins', '金币']]);
  assert.deepEqual(glossaryMisses({ en: 'Your coins', zh: '你的金币' }, entries), []);
  assert.deepEqual(glossaryMisses({ en: 'Workshop', zh: '工坊' }, entries), [], 'word-bounded');
  assert.deepEqual(glossaryMisses({ en: 'The SHOP', zh: '店' }, entries), [['Shop', '商店']], 'case-insensitive');
  assert.deepEqual(glossaryMisses({ en: 'Your coins', zh: null }, entries), []);
});

test('glossaryTsv and glossaryHash are stable', () => {
  const e = [['a', '甲'], ['b', '乙']];
  assert.equal(glossaryTsv(e), 'a\t甲\nb\t乙');
  assert.match(glossaryHash(e), /^[0-9a-f]{8}$/);
  assert.equal(glossaryHash(e), glossaryHash([['a', '甲'], ['b', '乙']]));
  assert.notEqual(glossaryHash(e), glossaryHash([['a', '甲']]));
});

// --- the small pure helpers ---

test('similarity: equal is 1, disjoint is 0, shared Chinese characters score above 0.5', () => {
  assert.equal(similarity('', ''), 1);
  assert.equal(similarity('same words', 'same words'), 1);
  assert.equal(similarity('alpha beta', 'gamma delta'), 0);
  assert.equal(similarity('你好吗', '天空蓝'), 0);
  assert.ok(similarity('今天是个好日子', '今天是个坏日子') > 0.5);
  assert.ok(similarity('The Quick fox', 'the quick dog') > 0 && similarity('The Quick fox', 'the quick dog') < 1);
  assert.equal(similarity('🌞', '🌞'), 1, 'emoji only: nothing to compare');
});

test('cacheKey depends on direction, glossary and text', () => {
  const k = cacheKey('back', 'hi', '');
  assert.match(k, /^[0-9a-f]{64}$/);
  assert.equal(k, cacheKey('back', 'hi', ''));
  for (const other of [cacheKey('forward', 'hi', ''), cacheKey('back', 'hi', 'g'), cacheKey('back', 'ho', '')]) assert.notEqual(k, other);
});

test('batches never exceed 50 items or the byte limit, and keep every item in order', () => {
  const many = Array.from({ length: 120 }, (_, i) => `t${i}`);
  const a = batches(many);
  assert.ok(a.every((b) => b.length <= 50));
  assert.deepEqual(a.flat(), many);
  const heavy = Array.from({ length: 10 }, () => '汉'.repeat(7000));
  const b = batches(heavy, { maxBytes: 50000 });
  assert.ok(b.every((x) => x.reduce((n, s) => n + Buffer.byteLength(s), 0) <= 50000));
  assert.deepEqual(b.flat(), heavy);
  assert.deepEqual(batches(['x'.repeat(100), 'y'], { maxBytes: 10 }), [['x'.repeat(100)], ['y']], 'an oversize item goes alone');
  assert.deepEqual(batches([]), []);
  assert.deepEqual(batches([{ masked: 'a' }, { masked: 'b' }], { maxItems: 1 }), [[{ masked: 'a' }], [{ masked: 'b' }]]);
});

test('selectChanged returns changed and new ids only', () => {
  const pairs = [{ id: 'a', en: '1', zh: '一' }, { id: 'b', en: '2', zh: '二' }, { id: 'c', en: '3', zh: '三' }, { id: 'd', en: '4', zh: '四' }];
  const previous = { a: { en: '1', zh: '一' }, b: { en: '2', zh: '改' }, d: { en: '改', zh: '四' } };
  assert.deepEqual(selectChanged(pairs, previous).map((p) => p.id), ['b', 'c', 'd']);
  assert.equal(selectChanged(pairs, {}).length, 4);
  assert.equal(selectChanged(pairs, null).length, 4);
});

test('reportMarkdown: header, rows by ascending score, escaped cells, a section for unsent rows', () => {
  const md = reportMarkdown([
    { id: 'i18n:hi', en: 'a|b\nc', zh: '你好', deepl: 'hello', score: 0.9, mismatch: null, misses: [] },
    { id: 'i18n:lo', en: 'x', zh: '{n}', deepl: 'y', score: 0.1, mismatch: { missing: ['{n}'], extra: [] }, misses: [['coin', '金币']] },
    { id: 'i18n:same', en: 'ok', zh: 'ok', same: true },
    { id: 'changelog:1:2', en: 'lonely', zh: null, problem: 'missing' },
  ], { date: '2026-11-30 12:00', direction: 'back', pairs: 4, sentChars: 10, cachedChars: 5, keyTail: ':fx', glossaryEntries: 7, glossarySkipped: 1 });
  assert.match(md, /back/);
  assert.match(md, /…:fx/);
  assert.match(md, /\| id \| en \| zh \| DeepL \| score \| placeholders \| glossary misses \|/);
  assert.ok(md.indexOf('i18n:lo') < md.indexOf('i18n:hi'), 'ascending score');
  assert.ok(md.includes('a\\|b c'), 'pipe escaped and newline flattened');
  assert.match(md, /missing \{n\}/);
  assert.match(md, /coin/);
  assert.match(md, /i18n:same/);
  assert.match(md, /changelog:1:2/);
  assert.match(md, /7 entries/);
});

// --- the CLI through run(), offline ---

/** A stub of DeepL: records every call, answers usage, glossaries and translate. */
function stubApi({ used = 0, limit = 500000, glossaries = [], translateFail = [] } = {}) {
  const calls = [];
  const failures = [...translateFail];
  const fetch = async (url, init = {}) => {
    const method = init.method ?? 'GET';
    const path = new URL(url).pathname;
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ method, path, url: String(url), body, headers: init.headers });
    const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
    if (path === '/v2/usage') return json({ character_count: used, character_limit: limit });
    if (path === '/v3/glossaries' && method === 'GET') return json({ glossaries });
    if (path === '/v3/glossaries' && method === 'POST') return json({ glossary_id: 'new-glossary' });
    if (path.startsWith('/v3/glossaries/') && method === 'DELETE') return new Response(null, { status: 204 });
    if (path === '/v2/translate') {
      const fail = failures.shift();
      if (fail) return json({ message: 'no' }, fail);
      return json({ translations: body.text.map((t) => ({ text: t })) });
    }
    return json({}, 404);
  };
  return { fetch, calls, translates: () => calls.filter((c) => c.path === '/v2/translate') };
}

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'deepl-test-'));
  const home = join(dir, 'home');
  mkdirSync(home);
  const lines = [];
  const sleeps = [];
  return { dir, home, outDir: join(dir, 'out'), lines, sleeps, log: (s = '') => lines.push(String(s)), sleep: async (ms) => { sleeps.push(ms); } };
}

const opts = (s, api, env = { DEEPL_AUTH_KEY: FAKE_KEY }) => ({ fetch: api.fetch, env, home: s.home, outDir: s.outDir, log: s.log, sleep: s.sleep, branch: 'test-branch' });

function allFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? allFiles(p) : [p];
  });
}

test('run: the fake key is in no log line and no written file', async () => {
  const s = setup();
  const api = stubApi();
  const code = await run(['--both', '--only=cards,i18n', '--limit=8'], opts(s, api));
  assert.equal(code, 0);
  assert.ok(api.translates().length >= 2, 'both directions were sent');
  assert.ok(api.calls.every((c) => c.headers?.Authorization === `DeepL-Auth-Key ${FAKE_KEY}`), 'the key goes only in the header');
  assert.ok(api.calls.every((c) => c.url.startsWith('https://api-free.deepl.com/')), ':fx keys use the free host');
  assert.ok(!s.lines.join('\n').includes(FAKE_KEY), 'no log line holds the key');
  assert.ok(s.lines.join('\n').includes('…:fx'), 'the key shows only as its last 3 characters');
  const files = allFiles(s.outDir);
  assert.ok(files.some((f) => f.endsWith('cache.json')));
  assert.ok(files.some((f) => f.endsWith('report.md')));
  assert.ok(files.some((f) => f.endsWith('results.json')));
  for (const f of files) assert.ok(!readFileSync(f, 'utf8').includes(FAKE_KEY), `${f} holds the key`);
});

test('run: a paid key (no :fx) uses the paid host', async () => {
  const s = setup();
  const api = stubApi();
  const key = '11111111-1111-1111-1111-111111111111';
  const code = await run(['--back', '--only=cards', '--limit=2'], opts(s, api, { DEEPL_AUTH_KEY: key }));
  assert.equal(code, 0);
  assert.ok(api.calls.every((c) => c.url.startsWith('https://api.deepl.com/')));
});

test('run: usage short of the uncached total exits 3 with no translate call', async () => {
  const s = setup();
  const api = stubApi({ used: 499990, limit: 500000 });
  const code = await run(['--back', '--only=cards', '--limit=5'], opts(s, api));
  assert.equal(code, 3);
  assert.equal(api.translates().length, 0);
  assert.ok(!s.lines.join('\n').includes(FAKE_KEY));
});

test('run: a quota answer (456) exits 3', async () => {
  const s = setup();
  const api = stubApi({ translateFail: [456] });
  const code = await run(['--back', '--only=cards', '--limit=2'], opts(s, api));
  assert.equal(code, 3);
  assert.ok(s.lines.some((l) => l.includes('POST /v2/translate')), 'the 456 message names the call (1.2: a glossary cap also answers 456)');
});

test('run: one 429 then success is one retry after 2 s and exit 0; endless 5xx exits 4', async () => {
  const s = setup();
  const api = stubApi({ translateFail: [429] });
  const code = await run(['--back', '--only=cards', '--limit=3'], opts(s, api));
  assert.equal(code, 0);
  assert.equal(api.translates().length, 2, 'one failed call, one retry');
  assert.deepEqual(s.sleeps, [2000]);

  const s2 = setup();
  const api2 = stubApi({ translateFail: [503, 503, 503, 503, 503] });
  assert.equal(await run(['--back', '--only=cards', '--limit=3'], opts(s2, api2)), 4);
  assert.deepEqual(s2.sleeps, [2000, 4000, 8000]);
});

test('run: a second identical run makes zero translate calls (all cached)', async () => {
  const s = setup();
  const first = stubApi();
  assert.equal(await run(['--both', '--only=cards', '--limit=6'], opts(s, first)), 0);
  assert.ok(first.translates().length > 0);
  const second = stubApi();
  assert.equal(await run(['--both', '--only=cards', '--limit=6'], opts(s, second)), 0);
  assert.equal(second.translates().length, 0);
  assert.ok(s.lines.join('\n').includes('all cached'));
});

test('two strings with the same masked text share one cache entry and each get their own placeholder names back (stage review)', () => {
  // Plan 73 reworded adventBoardYou, so no two catalog strings mask alike now; the rule is checked on two such texts.
  const a = mask('你：第{rank}名 / 共{total}人 · {pieces}');
  const b = mask('你：第{rank}名 / 共{total}人 · {score}');
  assert.equal(a.masked, b.masked, 'the same masked text');
  assert.equal(cacheKey('back', a.masked, ''), cacheKey('back', b.masked, ''), 'so one cache entry, one DeepL answer');
  const answer = a.masked.replace('你：第', 'You: #').replace('名 / 共', ' of ').replace('人 · ', ' · ');
  assert.match(unmask(answer, a.slots), /\{pieces\}$/);
  assert.match(unmask(answer, b.slots), /\{score\}$/);
});

test('run: a cached masked answer is unmasked per string, with that string\'s own placeholder names (stage review)', async () => {
  const s = setup();
  mkdirSync(s.outDir, { recursive: true });
  const slotted = mask(ZH.dailyBoardYou);
  const answer = slotted.masked.replace(/[^<]*(<ph[^>]*\/?>)/, 'You: #$1');
  writeFileSync(join(s.outDir, 'cache.json'), JSON.stringify({ [cacheKey('back', slotted.masked, '')]: { m: answer } }));
  const api = stubApi();
  assert.equal(await run(['--back', '--keys=i18n:dailyBoardYou'], opts(s, api)), 0);
  assert.equal(api.translates().length, 0, 'nothing sent: the shared answer is cached');
  const dir = readdirSync(s.outDir).find((n) => n.endsWith('-back'));
  const rows = JSON.parse(readFileSync(join(s.outDir, dir, 'results.json'), 'utf8')).rows;
  assert.match(rows.find((r) => r.id === 'i18n:dailyBoardYou').deepl, /\{score\}$/);
});

test('run: an old-format cache entry (unmasked text) is reused only for a string without placeholders', async () => {
  const s = setup();
  mkdirSync(s.outDir, { recursive: true });
  const plain = mask(ZH.shopCoins);
  const slotted = mask(ZH.dailyBoardYou);
  writeFileSync(join(s.outDir, 'cache.json'), JSON.stringify({
    [cacheKey('back', plain.masked, '')]: 'Your coins (old cache)',
    [cacheKey('back', slotted.masked, '')]: 'You: {rank} of {total} · {pieces}',
  }));
  const api = stubApi();
  assert.equal(await run(['--back', '--keys=i18n:shopCoins,i18n:dailyBoardYou'], opts(s, api)), 0);
  const sent = api.translates().flatMap((c) => c.body.text);
  assert.deepEqual(sent, [slotted.masked], 'only the slotted string is sent again');
});

test('run: only a glossary named flappy-poop-* is deleted, and the new one is used to translate', async () => {
  const s = setup();
  const api = stubApi({ glossaries: [{ glossary_id: 'old1', name: 'flappy-poop-old' }, { glossary_id: 'else1', name: 'someone-else' }] });
  assert.equal(await run(['--forward', '--only=cards', '--limit=3'], opts(s, api)), 0);
  const deletes = api.calls.filter((c) => c.method === 'DELETE');
  assert.deepEqual(deletes.map((c) => c.path), ['/v3/glossaries/old1']);
  const create = api.calls.find((c) => c.method === 'POST' && c.path === '/v3/glossaries');
  assert.ok(api.calls.indexOf(deletes[0]) < api.calls.indexOf(create), 'the old glossary goes first: DeepL Free caps how many an account holds (1.2)');
  assert.match(create.body.name, /^flappy-poop-[0-9a-f]{8}$/);
  assert.equal(create.body.dictionaries[0].source_lang, 'en');
  assert.equal(create.body.dictionaries[0].target_lang, 'zh');
  assert.equal(create.body.dictionaries[0].entries_format, 'tsv');
  assert.ok(create.body.dictionaries[0].entries.includes('Postbiotic\t后生元'));
  const t = api.translates()[0].body;
  assert.equal(t.glossary_id, 'new-glossary');
  assert.equal(t.source_lang, 'EN');
  assert.equal(t.target_lang, 'ZH-HANS');
  assert.equal(t.tag_handling, 'xml');
  assert.deepEqual(t.ignore_tags, ['ph']);
  assert.match(t.context, /Flappy Poop/);
});

test('run: a glossary already on the account is reused; --no-glossary and back skip it', async () => {
  const s = setup();
  const hash = glossaryHash(parseGlossary(NOTES).entries);
  const api = stubApi({ glossaries: [{ glossary_id: 'have', name: `flappy-poop-${hash}` }] });
  assert.equal(await run(['--forward', '--only=cards', '--limit=3'], opts(s, api)), 0);
  assert.ok(!api.calls.some((c) => c.method === 'POST' && c.path === '/v3/glossaries'));
  assert.ok(!api.calls.some((c) => c.method === 'DELETE'));
  assert.equal(api.translates()[0].body.glossary_id, 'have');

  const s2 = setup();
  const api2 = stubApi();
  assert.equal(await run(['--forward', '--no-glossary', '--only=cards', '--limit=3'], opts(s2, api2)), 0);
  assert.ok(!api2.calls.some((c) => c.path.startsWith('/v3/')));
  assert.equal(api2.translates()[0].body.glossary_id, undefined);

  const s3 = setup();
  const api3 = stubApi();
  assert.equal(await run(['--back', '--only=cards', '--limit=3'], opts(s3, api3)), 0);
  assert.ok(!api3.calls.some((c) => c.path.startsWith('/v3/')));
  const body = api3.translates()[0].body;
  assert.equal(body.source_lang, 'ZH');
  assert.equal(body.target_lang, 'EN-US');
});

test('run: no key (empty env, empty home) exits 2 naming the key file, with no call', async () => {
  const s = setup();
  const api = stubApi();
  const code = await run(['--back', '--limit=1'], { ...opts(s, api, {}) });
  assert.equal(code, 2);
  assert.equal(api.calls.length, 0);
  assert.ok(s.lines.join('\n').includes('.config/deepl/key'));
  assert.ok(!existsSync(s.outDir), 'nothing written');
});

test('run --dry-run: no key, no network, no file; prints counts and a cached count', async () => {
  const s = setup();
  const api = stubApi();
  const code = await run(['--dry-run', '--both'], opts(s, api, {}));
  assert.equal(code, 0);
  assert.equal(api.calls.length, 0, 'the stub fetch is never called');
  assert.ok(!existsSync(s.outDir), 'nothing written');
  const out = s.lines.join('\n');
  assert.match(out, /0 cached/);
  assert.match(out, /back/);
  assert.match(out, /forward/);
  const pairs = collectPairs({ en: EN, zh: ZH, cards: CARDS, changelog: CHANGELOG });
  assert.ok(out.includes(String(pairs.length)), 'the pair total is printed');
});

test('run --dry-run: --only, --keys (exact and prefix) and --limit narrow the pairs', async () => {
  const count = async (args) => {
    const s = setup();
    assert.equal(await run(['--dry-run', '--back', ...args], opts(s, stubApi(), {})), 0);
    const m = /pairs: (\d+) selected/.exec(s.lines.join('\n'));
    assert.ok(m, `no "pairs: N selected" line for ${args}`);
    return Number(m[1]);
  };
  assert.equal(await count(['--only=cards', '--keys=card:ST-01:q']), 1);
  assert.equal(await count(['--keys=card:ST-*']), CARDS.filter((c) => c.id.startsWith('ST-') && c.zh && !c.retired).length * 5);
  assert.equal(await count(['--keys=i18n:shopCoins,i18n:adventToGo']), 2);
  assert.equal(await count(['--only=cards', '--limit=7']), 7);
  assert.equal(await count(['--only=changelog', '--limit=3']), 3);
});

test('run: a full run writes last-pairs-<branch>.json and --changed then selects nothing', async () => {
  const s = setup();
  const api = stubApi();
  assert.equal(await run(['--back'], opts(s, api)), 0);
  const last = join(s.outDir, 'last-pairs-test-branch.json');
  assert.ok(existsSync(last));
  const saved = JSON.parse(readFileSync(last, 'utf8'));
  assert.deepEqual(saved['i18n:shopCoins'], { en: EN.shopCoins, zh: ZH.shopCoins });

  const s2 = { ...setup(), outDir: s.outDir };
  const o = opts(s2, stubApi(), {});
  assert.equal(await run(['--dry-run', '--back', '--changed'], o), 0);
  assert.match(s2.lines.join('\n'), /pairs: 0 selected/);
});

test('run: a filtered run does not write last-pairs', async () => {
  const s = setup();
  assert.equal(await run(['--back', '--only=cards', '--limit=2'], opts(s, stubApi())), 0);
  assert.ok(!allFiles(s.outDir).some((f) => f.includes('last-pairs')));
});

test('run: an unknown flag is refused with exit 1', async () => {
  const s = setup();
  assert.equal(await run(['--nope'], opts(s, stubApi())), 1);
});

test('the report for a run flags the real adventToGo placeholder mismatch locally', async () => {
  const s = setup();
  assert.equal(await run(['--back', '--keys=i18n:adventToGo'], opts(s, stubApi())), 0);
  const report = allFiles(s.outDir).find((f) => f.endsWith('report.md'));
  assert.match(readFileSync(report, 'utf8'), /missing \{total\}/);
});

// --- guards on the tool's own source ---

test('guard: neither tool file holds a key-shaped string, and lib.mjs has no fetch( and no writeFile', () => {
  const keyShape = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(:fx)?/;
  const lib = readFileSync(join(ROOT, 'tools/deepl/lib.mjs'), 'utf8');
  const cli = readFileSync(join(ROOT, 'tools/deepl_check.mjs'), 'utf8');
  assert.ok(!keyShape.test(lib), 'lib.mjs holds a key-shaped string');
  assert.ok(!keyShape.test(cli), 'deepl_check.mjs holds a key-shaped string');
  assert.ok(!/fetch\(/.test(lib), 'lib.mjs calls fetch');
  assert.ok(!/writeFile/.test(lib), 'lib.mjs writes files');
});
