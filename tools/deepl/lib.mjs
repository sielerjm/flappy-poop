// The pure parts of the DeepL translation check (plan 58): pairing the game's English and Chinese
// strings, masking {placeholders} for DeepL, reading the glossary out of TRANSLATION_NOTES.md,
// scoring and batching, and writing the report. No network and no file writes here (the CLI,
// tools/deepl_check.mjs, does both), so tests/deeplCheck.test.js can run all of it offline.
// Zero dependencies.

import { createHash } from 'node:crypto';

const sha256 = (s) => createHash('sha256').update(s).digest('hex');
const isString = (v) => typeof v === 'string';
const PLACEHOLDER = /\{[^{}]*\}/g;

// --- pairs ---

/**
 * The strings to check, one row each: `{ id, source, en, zh }` (`source` is i18n, cards or changelog).
 * A row whose zh equals its en gets `same: true` (never sent); an English string with no Chinese
 * counterpart gets `zh: null, problem: 'missing'`. Retired cards and cards without a zh block are skipped.
 * `en` / `zh` are the two catalogs, `cards` is CARDS, `changelog` is CHANGELOG.
 */
export function collectPairs({ en, zh, cards, changelog }) {
  const pairs = [];
  const add = (id, source, enText, zhText) => {
    if (!isString(zhText)) pairs.push({ id, source, en: enText, zh: null, problem: 'missing' });
    else if (zhText === enText) pairs.push({ id, source, en: enText, zh: zhText, same: true });
    else pairs.push({ id, source, en: enText, zh: zhText });
  };
  for (const [key, value] of Object.entries(en)) if (isString(value)) add(`i18n:${key}`, 'i18n', value, zh[key]);
  for (const card of cards) {
    if (!card.zh || card.retired) continue;
    const fields = [['q', card.q, card.zh.q], ['answer', card.answer, card.zh.answer], ['explain', card.explain, card.zh.explain]];
    const wrong = [0, 1].map((i) => [`wrong.${i}`, card.wrong?.[i], card.zh.wrong?.[i]]);
    const ordered = [fields[0], fields[1], ...wrong, fields[2]];
    for (const [field, enText, zhText] of ordered) if (isString(enText)) add(`card:${card.id}:${field}`, 'cards', enText, zhText);
  }
  for (const entry of changelog) {
    const enList = entry.notes?.en ?? [];
    const zhList = entry.notes?.['zh-Hans'] ?? [];
    enList.forEach((enText, i) => add(`changelog:${entry.version}:${i}`, 'changelog', enText, zhList[i]));
  }
  return pairs;
}

// --- placeholders and masking ---

/** The `{…}` tokens of a string, sorted. */
export function placeholdersOf(text) {
  return (String(text).match(PLACEHOLDER) ?? []).sort();
}

/** null when the two sides carry the same placeholders, else `{ missing, extra }` (missing from the zh, extra in it). */
export function placeholderMismatch(pair) {
  if (!isString(pair.zh)) return null;
  const left = placeholdersOf(pair.en);
  const right = placeholdersOf(pair.zh);
  const missing = [...left];
  const extra = [];
  for (const token of right) {
    const at = missing.indexOf(token);
    if (at < 0) extra.push(token);
    else missing.splice(at, 1);
  }
  return missing.length || extra.length ? { missing, extra } : null;
}

const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&#39;': "'" };
const escapeXml = (s) => s.replace(/[&<>]/g, (c) => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : '&gt;'));
const unescapeXml = (s) => s.replace(/&(?:amp|lt|gt|quot|apos|#39);/g, (e) => ENTITIES[e]);

/** `&`, `<`, `>` escaped, each `{token}` replaced by `<ph i="N"/>`: the text DeepL gets with tag_handling xml. */
export function mask(text) {
  const slots = [];
  let masked = '';
  let last = 0;
  for (const m of text.matchAll(PLACEHOLDER)) {
    masked += escapeXml(text.slice(last, m.index)) + `<ph i="${slots.length}"/>`;
    slots.push(m[0]);
    last = m.index + m[0].length;
  }
  return { masked: masked + escapeXml(text.slice(last)), slots };
}

/** The inverse of mask(); tolerates DeepL re-spelling a tag (`<ph i="0" />`, `<ph i="0"></ph>`). */
export function unmask(masked, slots) {
  const parts = masked.split(/<ph\s+i=["'](\d+)["']\s*(?:\/>|><\/ph>)/);
  let out = '';
  for (let i = 0; i < parts.length; i += 1) {
    out += i % 2 === 0 ? unescapeXml(parts[i]) : (slots[Number(parts[i])] ?? '');
  }
  return out;
}

// --- glossary ---

/** One table cell: bold and code marks off, parentheticals (ASCII and full-width) off with their contents, trimmed. */
function cleanCell(cell) {
  return cell.replace(/\*\*/g, '').replace(/`/g, '').replace(/\([^()]*\)|（[^（）]*）/g, '').trim();
}

// A part with alternatives (`微生物群落 / 菌群`) keeps its first: DeepL would print the slash literally.
const splitParts = (cell) => cleanCell(cell).split(/[;；]/).map((s) => s.split(/\s+\/\s+/)[0].trim());

// A comma list (`acetate, propionate, butyrate` / `乙酸、丙酸、丁酸`) pairs item by item when both sides
// have the same count; otherwise it stays one entry.
function splitList(enTerm, zhTerm) {
  const left = enTerm.split(/\s*,\s*/);
  const right = zhTerm.split(/\s*[、，,]\s*/);
  return left.length > 1 && left.length === right.length ? left.map((e, i) => [e, right[i]]) : [[enTerm, zhTerm]];
}

/**
 * `[[en, zh], …]` from the two-column tables under `## Glossary (items)` and
 * `## Card glossary (quiz cards, plan 28)` in TRANSLATION_NOTES.md. A cell holding several terms
 * (`a; b`) pairs them by position; a row whose two cells give different counts is skipped and counted.
 * Returns `{ entries, skipped }`.
 */
export function parseGlossary(markdown) {
  const entries = [];
  const seen = new Set();
  let skipped = 0;
  let inSection = false;
  let headerSeen = false;
  for (const line of markdown.split('\n')) {
    if (/^## /.test(line)) {
      inSection = /^## (?:Glossary \(items\)|Card glossary \(quiz cards, plan 28\))/.test(line);
      headerSeen = false;
      continue;
    }
    if (!inSection || !line.trim().startsWith('|')) continue;
    const cells = line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|');
    if (cells.length < 2) continue;
    if (cells.every((c) => /^\s*:?-{3,}:?\s*$/.test(c))) continue;
    if (!headerSeen) {
      headerSeen = true;
      continue;
    }
    const left = splitParts(cells[0]);
    const right = splitParts(cells[1]);
    if (left.length !== right.length) {
      skipped += 1;
      continue;
    }
    left.forEach((part, i) => {
      for (const [enTerm, zhTerm] of splitList(part, right[i])) {
        if (!enTerm || !zhTerm || /[\t\n]/.test(enTerm + zhTerm) || seen.has(enTerm)) continue;
        seen.add(enTerm);
        entries.push([enTerm, zhTerm]);
      }
    });
  }
  return { entries, skipped };
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The glossary entries whose English term is in the pair's English (case-insensitive, word-bounded,
 * a plural s or es allowed) while its Chinese term is not in our Chinese.
 */
export function glossaryMisses(pair, entries) {
  if (!isString(pair.zh)) return [];
  return entries.filter(([enTerm, zhTerm]) => {
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(enTerm)}(?:e?s)?(?![\\p{L}\\p{N}])`, 'iu');
    return re.test(pair.en) && !pair.zh.includes(zhTerm);
  });
}

/** The `en\tzh` lines DeepL takes as a TSV glossary. */
export function glossaryTsv(entries) {
  return entries.map(([enTerm, zhTerm]) => `${enTerm}\t${zhTerm}`).join('\n');
}

/** First 8 hex characters of the TSV's sha256: names the glossary and keys the cache. */
export function glossaryHash(entries) {
  return sha256(glossaryTsv(entries)).slice(0, 8);
}

// --- cache, scoring, batching ---

/** The cache key of one answer: direction, glossary and the text sent. */
export function cacheKey(direction, text, glossaryId) {
  return sha256(`${direction}\u0000${glossaryId}\u0000${text}`);
}

const HAN = /\p{Script=Han}/gu;
const LATIN = /\p{Script=Latin}/gu;

/**
 * Jaccard overlap, 0 to 1: of lower-cased words when both sides are mostly Latin, of Han characters
 * when both are mostly Chinese (Chinese has no spaces, so word tokens would score near 0). A Latin
 * side against a Chinese side scores 0. Placeholders and emoji are ignored; two sides with nothing
 * to compare score 1.
 */
export function similarity(a, b) {
  const plain = (s) => String(s).replace(PLACEHOLDER, ' ');
  const kind = (s) => ((s.match(HAN) ?? []).length > (s.match(LATIN) ?? []).length ? 'zh' : 'en');
  const left = plain(a);
  const right = plain(b);
  const kinds = [kind(left), kind(right)];
  const tokens = (s, k) => new Set(k === 'zh' ? (s.match(HAN) ?? []) : (s.toLowerCase().replace(HAN, ' ').match(/[\p{L}\p{N}]+/gu) ?? []));
  if (kinds[0] !== kinds[1]) {
    return tokens(left, kinds[0]).size === 0 && tokens(right, kinds[1]).size === 0 ? 1 : 0;
  }
  const x = tokens(left, kinds[0]);
  const y = tokens(right, kinds[1]);
  if (x.size === 0 && y.size === 0) return 1;
  let both = 0;
  for (const t of x) if (y.has(t)) both += 1;
  return both / (x.size + y.size - both);
}

/**
 * `items` (strings, or objects with a `masked` string) in order, cut into arrays of at most
 * `maxItems` and `maxBytes` (UTF-8 bytes): DeepL's 50-texts and 128 KiB request limits.
 * An item over the byte limit on its own gets its own batch.
 */
export function batches(items, { maxItems = 50, maxBytes = 120000 } = {}) {
  const out = [];
  let current = [];
  let bytes = 0;
  for (const item of items) {
    const size = Buffer.byteLength(typeof item === 'string' ? item : item.masked);
    if (current.length && (current.length >= maxItems || bytes + size > maxBytes)) {
      out.push(current);
      current = [];
      bytes = 0;
    }
    current.push(item);
    bytes += size;
  }
  if (current.length) out.push(current);
  return out;
}

/** The pairs whose en or zh differs from the same id in `previous` (an id-keyed object), plus ids not in it. */
export function selectChanged(pairs, previous) {
  const before = previous ?? {};
  return pairs.filter((p) => {
    const old = before[p.id];
    return !old || old.en !== p.en || old.zh !== p.zh;
  });
}

// --- report ---

const cell = (value) => String(value ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');

/**
 * A Markdown report of one direction. `rows`: `{ id, en, zh, deepl, score, mismatch, misses, same?, problem? }`;
 * the table is sorted by ascending score, and rows with `same` or `problem` (never sent) get their own section.
 * `meta`: `{ date, direction, pairs, sentChars, cachedChars, keyTail, glossaryEntries, glossarySkipped }`.
 */
export function reportMarkdown(rows, meta) {
  const unsent = rows.filter((r) => r.same || r.problem || !isString(r.zh));
  const sent = rows.filter((r) => !unsent.includes(r)).sort((a, b) => (a.score ?? 0) - (b.score ?? 0));
  const mismatches = rows.filter((r) => r.mismatch);
  const out = [
    `# DeepL check, ${meta.direction}`,
    '',
    `- Date: ${meta.date}`,
    `- Direction: ${meta.direction}`,
    `- Pairs: ${meta.pairs} (${sent.length} compared, ${unsent.length} not sent)`,
    `- Characters sent: ${meta.sentChars}; from the cache: ${meta.cachedChars}`,
    `- Key: …${meta.keyTail ?? ''}`,
    `- Glossary: ${meta.glossaryEntries ?? 0} entries (${meta.glossarySkipped ?? 0} rows skipped by the parser)`,
    '',
  ];
  if (mismatches.length) {
    out.push('## Placeholder mismatches', '');
    for (const r of mismatches) {
      out.push(`- \`${r.id}\`: ${describeMismatch(r.mismatch)}`);
    }
    out.push('');
  }
  out.push('## Compared', '', '| id | en | zh | DeepL | score | placeholders | glossary misses |', '|---|---|---|---|---|---|---|');
  for (const r of sent) {
    out.push(`| ${[r.id, r.en, r.zh, r.deepl, r.score == null ? '' : r.score.toFixed(2), r.mismatch ? describeMismatch(r.mismatch) : '', (r.misses ?? []).map(([e, z]) => `${e} → ${z}`).join('; ')].map(cell).join(' | ')} |`);
  }
  if (unsent.length) {
    out.push('', '## Not sent (identical in both languages, or missing a Chinese string)', '', '| id | en | zh | why |', '|---|---|---|---|');
    for (const r of unsent) out.push(`| ${[r.id, r.en, r.zh ?? '', r.problem ?? (r.same ? 'same' : '')].map(cell).join(' | ')} |`);
  }
  return `${out.join('\n')}\n`;
}

function describeMismatch(m) {
  return [m.missing.length ? `missing ${m.missing.join(' ')}` : '', m.extra.length ? `extra ${m.extra.join(' ')}` : ''].filter(Boolean).join('; ');
}
