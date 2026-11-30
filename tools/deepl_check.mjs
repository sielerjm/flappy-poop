#!/usr/bin/env node
// A second opinion on the game's Chinese from DeepL (plan 58). DeepL flags, it does not judge: it
// catches a drifted meaning, a dropped placeholder or a glossary term used inconsistently, and it
// cannot say whether Chinese reads naturally. Every flag is read by a person before anything changes.
//
// Usage: node tools/deepl_check.mjs [--back | --forward | --both] [--only=i18n,cards,changelog]
//          [--keys=<id>,<id>] [--changed] [--limit=N] [--dry-run] [--no-glossary] [--out=<dir>]
//   --back      (default) our Chinese into English by DeepL, beside our English
//   --forward   our English into Chinese by DeepL (with the glossary), beside our Chinese
//   --keys      exact ids (i18n:shopCoins, card:ST-01:q, changelog:0.38.1:0) or a prefix ending in * (card:ST-*)
//   --changed   only pairs that differ from last-pairs-<branch>.json
//   --dry-run   no key, no network: prints the pairs, the characters and how many are cached
//
// The key comes from DEEPL_AUTH_KEY or ~/.config/deepl/key and is never printed (only its last 3
// characters). Reports, the cache and last-pairs-<branch>.json go to the main checkout's gitignored
// `Claude outputs/translation-checks/`, never into the tracked tree. Exit codes: 0 done, 1 bad
// arguments, 2 no key, 3 quota (or short of characters), 4 DeepL or the network failed.
// Node 20 or later, built-in fetch, zero dependencies.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { catalogFor } from '../src/i18n.js';
import { CARDS } from '../src/questions.js';
import { CHANGELOG } from '../src/changelog.js';
import {
  batches, cacheKey, collectPairs, glossaryHash, glossaryMisses, glossaryTsv, mask, parseGlossary,
  placeholderMismatch, reportMarkdown, selectChanged, similarity, unmask,
} from './deepl/lib.mjs';

const REPO = fileURLToPath(new URL('..', import.meta.url));
const SOURCES = ['i18n', 'cards', 'changelog'];
const DIRECTIONS = {
  back: { source_lang: 'ZH', target_lang: 'EN-US', from: 'zh', label: 'zh -> en' },
  forward: { source_lang: 'EN', target_lang: 'ZH-HANS', from: 'en', label: 'en -> zh' },
};
const GLOSSARY_PREFIX = 'flappy-poop-';
const RETRY_WAITS_MS = [2000, 4000, 8000];

const chars = (s) => [...s].length;
const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** argv → options; throws on an unknown flag or a bad value. */
function parseArgs(argv) {
  const o = { directions: [], only: SOURCES, keys: null, changed: false, limit: null, dryRun: false, glossary: true, out: null };
  for (const arg of argv) {
    const [flag, value] = [arg.split('=')[0], arg.includes('=') ? arg.slice(arg.indexOf('=') + 1) : null];
    if (flag === '--back') o.directions.push('back');
    else if (flag === '--forward') o.directions.push('forward');
    else if (flag === '--both') o.directions.push('back', 'forward');
    else if (flag === '--only' && value) {
      o.only = value.split(',').map((s) => s.trim()).filter(Boolean);
      const bad = o.only.filter((s) => !SOURCES.includes(s));
      if (bad.length || !o.only.length) throw new Error(`--only takes ${SOURCES.join(', ')}; got ${value}`);
    } else if (flag === '--keys' && value) o.keys = value.split(',').map((s) => s.trim()).filter(Boolean);
    else if (flag === '--changed' && value === null) o.changed = true;
    else if (flag === '--limit' && /^\d+$/.test(value ?? '')) o.limit = Number(value);
    else if (flag === '--dry-run' && value === null) o.dryRun = true;
    else if (flag === '--no-glossary' && value === null) o.glossary = false;
    else if (flag === '--out' && value) o.out = value;
    else throw new Error(`unknown or incomplete option ${arg}`);
  }
  o.directions = [...new Set(o.directions.length ? o.directions : ['back'])];
  return o;
}

function git(repoRoot, args) {
  return execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
}

/** The branch's name for last-pairs-<branch>.json (`detached` when git gives none), safe as a file name. */
function branchName(repoRoot) {
  let name = '';
  try {
    name = git(repoRoot, ['branch', '--show-current']);
  } catch {
    name = '';
  }
  return (name || 'detached').replace(/[^\w.-]+/g, '-');
}

/** `<main checkout>/Claude outputs/translation-checks`, the main checkout being the parent of the git common dir. */
function defaultOutDir(repoRoot) {
  return join(dirname(git(repoRoot, ['rev-parse', '--path-format=absolute', '--git-common-dir'])), 'Claude outputs', 'translation-checks');
}

/** The first paragraph under "## Product context" in the notes: what DeepL gets as `context`. */
function productContext(markdown) {
  const lines = markdown.split('\n');
  const at = lines.findIndex((l) => l.startsWith('## Product context'));
  if (at < 0) return '';
  const body = [];
  for (const line of lines.slice(at + 1)) {
    if (!line.trim()) {
      if (body.length) break;
      continue;
    }
    if (line.startsWith('#')) break;
    body.push(line.trim());
  }
  return body.join(' ');
}

function matchesKey(id, keys) {
  return keys.some((k) => (k.endsWith('*') ? id.startsWith(k.slice(0, -1)) : id === k));
}

function readJson(path, fallback) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return fallback;
  }
}

/** The key: DEEPL_AUTH_KEY, else the trimmed contents of ~/.config/deepl/key; null when neither. */
function readKey(env, home) {
  const fromEnv = (env.DEEPL_AUTH_KEY ?? '').trim();
  if (fromEnv) return fromEnv;
  try {
    return readFileSync(join(home, '.config', 'deepl', 'key'), 'utf8').trim() || null;
  } catch {
    return null;
  }
}

class Quota extends Error {}
class Failure extends Error {}

/**
 * Run the check. `argv` is the flags; the second argument is for tests: `fetch`, `env`, `home`, `outDir`,
 * `log`, `sleep`, and `branch` / `repoRoot` (where git is asked) so no real repo is needed.
 * Returns the exit code (0, 1, 2, 3 or 4).
 */
export async function run(argv, {
  fetch: doFetch = globalThis.fetch, env = process.env, home = homedir(), outDir = null,
  log = console.log, sleep = defaultSleep, branch = null, repoRoot = REPO, now = new Date(),
} = {}) {
  let o;
  try {
    o = parseArgs(argv);
  } catch (err) {
    log(`deepl_check: ${err.message}`);
    return 1;
  }

  // The pairs, narrowed.
  const notes = readFileSync(join(REPO, 'TRANSLATION_NOTES.md'), 'utf8');
  const all = collectPairs({ en: catalogFor('en'), zh: catalogFor('zh-Hans'), cards: CARDS, changelog: CHANGELOG });
  const branchFile = `last-pairs-${branch ?? branchName(repoRoot)}.json`;
  let out = o.out ?? outDir;
  if (!out) {
    try {
      out = defaultOutDir(repoRoot);
    } catch {
      out = null;
    }
  }
  if (!out && !o.dryRun) {
    log('deepl_check: could not find the main checkout for the reports; pass --out=<dir>');
    return 1;
  }
  let pairs = all.filter((p) => o.only.includes(p.source));
  if (o.keys) pairs = pairs.filter((p) => matchesKey(p.id, o.keys));
  if (o.changed) pairs = selectChanged(pairs, out ? readJson(join(out, branchFile), null) : null);
  if (o.limit !== null) pairs = pairs.slice(0, o.limit);
  const unfiltered = o.only.length === SOURCES.length && !o.keys && o.limit === null;

  // The glossary (forward only) names the cache entries by its content hash, so the cache outlives the DeepL glossary id.
  const glossary = parseGlossary(notes);
  const useGlossary = o.glossary && glossary.entries.length > 0;
  const glossaryName = `${GLOSSARY_PREFIX}${glossaryHash(glossary.entries)}`;
  const cachePath = out ? join(out, 'cache.json') : null;
  const cache = (cachePath && readJson(cachePath, null)) || {};
  // A cache entry is DeepL's masked answer, `{ m }`, unmasked per string: two strings that mask to the same text
  // (adventBoardYou / dailyBoardYou) share one answer but keep their own placeholder names. An older entry is
  // plain unmasked text, so it is reused only for a string without placeholders (stage review, 30 Nov).
  const cachedText = (item) => {
    const hit = cache[item.key];
    if (hit && typeof hit === 'object' && typeof hit.m === 'string') return unmask(hit.m, item.slots);
    return typeof hit === 'string' && item.slots.length === 0 ? hit : undefined;
  };

  // What each direction would send.
  const plans = o.directions.map((direction) => {
    const spec = DIRECTIONS[direction];
    const gid = direction === 'forward' && useGlossary ? glossaryName : '';
    const items = pairs.filter((p) => !p.same && !p.problem && typeof p.zh === 'string').map((p) => {
      const { masked, slots } = mask(p[spec.from]);
      return { pair: p, masked, slots, key: cacheKey(direction, masked, gid), chars: chars(masked) };
    });
    const pending = [];
    const seen = new Set();
    for (const item of items) {
      if (cachedText(item) === undefined && !seen.has(item.key)) {
        seen.add(item.key);
        pending.push(item);
      }
    }
    const total = items.reduce((n, i) => n + i.chars, 0);
    const toSend = pending.reduce((n, i) => n + i.chars, 0);
    const cachedItems = items.filter((i) => cachedText(i) !== undefined);
    return { direction, spec, gid, items, pending, total, toSend, cachedItems, cachedChars: cachedItems.reduce((n, i) => n + i.chars, 0) };
  });

  const counts = SOURCES.map((s) => `${pairs.filter((p) => p.source === s).length} ${s}`).join(' + ');
  const notSent = pairs.filter((p) => p.same || p.problem || typeof p.zh !== 'string');
  log(`pairs: ${pairs.length} selected (${counts}); not sent: ${notSent.filter((p) => p.same).length} identical, ${notSent.filter((p) => p.problem).length} missing`);
  for (const plan of plans) {
    log(`${plan.direction} (${plan.spec.label}): ${plan.items.length} texts, ${plan.total} characters; ${plan.cachedItems.length} cached (${plan.cachedChars} characters); would send ${plan.pending.length} texts, ${plan.toSend} characters`);
  }
  const wouldSend = plans.reduce((n, p) => n + p.toSend, 0);
  log(`total: ${plans.reduce((n, p) => n + p.total, 0)} characters, ${wouldSend} to send`);
  if (o.dryRun) {
    log('dry run: no key read, no call made, nothing written');
    return 0;
  }

  // The key and the host.
  const key = readKey(env, home);
  if (!key) {
    log(`deepl_check: no DeepL key. Set DEEPL_AUTH_KEY, or put the key in ${join(home, '.config', 'deepl', 'key')}`);
    return 2;
  }
  const keyTail = key.slice(-3);
  const host = key.endsWith(':fx') ? 'https://api-free.deepl.com' : 'https://api.deepl.com';
  log(`key: …${keyTail}; host: ${host}`);

  /** One DeepL call, retried on 429, 5xx and a dropped connection; 456 is the quota. Returns the response. */
  async function call(method, path, body) {
    for (let attempt = 0; ; attempt += 1) {
      let res = null;
      try {
        res = await doFetch(`${host}${path}`, {
          method,
          headers: { Authorization: `DeepL-Auth-Key ${key}`, 'Content-Type': 'application/json' },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
      } catch (err) {
        if (attempt >= RETRY_WAITS_MS.length) throw new Failure(`${method} ${path} failed: ${err.name}`);
      }
      if (res) {
        // 456 is a quota: characters on /v2/translate, the account's glossary cap on POST /v3/glossaries.
        if (res.status === 456) throw new Quota(`${method} ${path} answered 456: a DeepL quota is used up (characters, or on DeepL Free the glossary count)`);
        if (res.ok) return res;
        const retryable = res.status === 429 || res.status >= 500;
        if (!retryable || attempt >= RETRY_WAITS_MS.length) throw new Failure(`${method} ${path} answered ${res.status}`);
      }
      await sleep(RETRY_WAITS_MS[attempt]);
    }
  }

  try {
    // Quota first: never start what the account cannot finish.
    const usage = await (await call('GET', '/v2/usage')).json();
    const left = usage.character_limit - usage.character_count;
    if (wouldSend > left) {
      log(`deepl_check: this run needs ${wouldSend} characters but the account has ${left} left (${usage.character_count} of ${usage.character_limit} used); nothing sent`);
      return 3;
    }
    log(`usage: ${usage.character_count} of ${usage.character_limit} characters used; this run sends ${wouldSend}`);

    // The glossary, only when some forward text has to be sent.
    let glossaryId = null;
    const forward = plans.find((p) => p.direction === 'forward');
    if (forward && useGlossary && forward.pending.length) {
      const listed = (await (await call('GET', '/v3/glossaries')).json()).glossaries ?? [];
      const have = listed.find((g) => g.name === glossaryName);
      if (have) glossaryId = have.glossary_id;
      else {
        // Old flappy-poop-* glossaries go first: DeepL Free caps how many glossaries an account holds (1.2).
        for (const old of listed.filter((g) => typeof g.name === 'string' && g.name.startsWith(GLOSSARY_PREFIX))) {
          await call('DELETE', `/v3/glossaries/${old.glossary_id}`);
        }
        const made = await (await call('POST', '/v3/glossaries', {
          name: glossaryName,
          dictionaries: [{ source_lang: 'en', target_lang: 'zh', entries: glossaryTsv(glossary.entries), entries_format: 'tsv' }],
        })).json();
        glossaryId = made.glossary_id;
        log(`glossary: made ${glossaryName} (${glossary.entries.length} entries)`);
      }
    }

    // Translate; the cache is saved after every batch so an interrupted run resumes free.
    const context = productContext(notes);
    if (out) mkdirSync(out, { recursive: true });
    let sent = 0;
    for (const plan of plans) {
      const groups = batches(plan.pending);
      for (const [i, group] of groups.entries()) {
        const body = {
          text: group.map((g) => g.masked),
          source_lang: plan.spec.source_lang,
          target_lang: plan.spec.target_lang,
          tag_handling: 'xml',
          ignore_tags: ['ph'],
          context,
        };
        if (plan.direction === 'forward' && glossaryId) body.glossary_id = glossaryId;
        const answer = await (await call('POST', '/v2/translate', body)).json();
        const texts = (answer.translations ?? []).map((t) => t.text);
        if (texts.length !== group.length) throw new Failure(`translate answered ${texts.length} texts for ${group.length}`);
        group.forEach((g, at) => {
          cache[g.key] = { m: texts[at] };
          sent += g.chars;
        });
        writeFileSync(cachePath, `${JSON.stringify(cache)}\n`);
        log(`${plan.direction}: batch ${i + 1} of ${groups.length} done`);
      }
    }
    if (!sent) log('all cached: nothing sent');

    // Reports.
    const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
    for (const plan of plans) {
      const byId = new Map(plan.items.map((it) => [it.pair.id, it]));
      const rows = pairs.map((p) => {
        const mismatch = placeholderMismatch(p);
        const it = byId.get(p.id);
        if (!it) return { ...p, mismatch };
        const deepl = cachedText(it);
        return {
          ...p, deepl, mismatch, misses: glossaryMisses(p, glossary.entries),
          score: similarity(plan.direction === 'back' ? p.en : p.zh, deepl),
        };
      });
      const dir = join(out, `${stamp}-${plan.direction}`);
      mkdirSync(dir, { recursive: true });
      const meta = {
        date: now.toISOString(), direction: `${plan.direction} (${plan.spec.label})`, pairs: pairs.length,
        sentChars: plan.toSend, cachedChars: plan.cachedChars, keyTail,
        glossaryEntries: plan.direction === 'forward' && useGlossary ? glossary.entries.length : 0, glossarySkipped: glossary.skipped,
      };
      writeFileSync(join(dir, 'report.md'), reportMarkdown(rows, meta));
      writeFileSync(join(dir, 'results.json'), `${JSON.stringify({ meta, rows }, null, 2)}\n`);
      log(`${plan.direction}: report in ${dir}`);
    }

    // The next --changed run compares against this one, but only when no --only, --keys or --limit left pairs unlooked-at.
    if (unfiltered) {
      writeFileSync(join(out, branchFile), `${JSON.stringify(Object.fromEntries(all.map((p) => [p.id, { en: p.en, zh: p.zh }])))}\n`);
    }
    return 0;
  } catch (err) {
    log(`deepl_check: ${err.message}`);
    return err instanceof Quota ? 3 : 4;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await run(process.argv.slice(2));
}
