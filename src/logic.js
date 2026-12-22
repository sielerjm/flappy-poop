// Pure game logic with no Phaser or DOM dependency, so it can be tested in Node.
// Everything Phaser-specific lives in src/scenes/.
// Player-facing copy lives in i18n.js.

import { isLocale, DEFAULT_LOCALE, t } from './i18n.js';
import { createJsonStore } from './store.js';
import { TUNING, LEADERBOARD, TUTORIALS } from './config.js';

export const VERSION = '0.43.1'; // bumped when art under an existing name changes (Boot's ?v= cache-bust)
/** The version line (About, How to play and Settings only: VERSION_LINE_OVERLAYS): `v{VERSION} beta` in the locale's words (i18n versionLine); What's new passes older versions. */
export function versionText(locale, version = VERSION) {
  return t(locale, 'versionLine').replace('{version}', version);
}

/** Player-facing stamp on the About overlay: the time of the last push (written by `npm run push`). */
export const LAST_UPDATED = '22 Dec 2026, 07:11';

const ISSUE_BASE = 'https://github.com/sielerjm/flappy-poop/issues/new';

/**
 * GitHub new-issue URL for a feedback kind: `bug` or `feature` (the Feedback overlay), or `card`
 * (the 🚩 on an education quiz card; plan 21, E4): the card report form with the card's code in the
 * issue's title ("[Card ST-03] ", always) and prefilled into the form's `card-id` field, and the
 * game version into its `version` field (the ids in .github/ISSUE_TEMPLATE/education.yml, which replaced
 * card.yml in plan 28). 'education': the same form with nothing filled in (the Education data panel's link).
 */
export function issueUrl(kind, { cardId = '', version = VERSION, error = '' } = {}) {
  if (kind === 'bug') {
    // The last error the game caught (plan 35, 1.1), links removed, into the form's `extras` field.
    const caught = errorReportText(error);
    if (!caught) return `${ISSUE_BASE}?template=bug.yml`;
    const extras = `The game's last error (links removed):\n\n\`\`\`\n${caught}\n\`\`\``;
    return `${ISSUE_BASE}?${new URLSearchParams({ template: 'bug.yml', version: `v${version}`, extras })}`;
  }
  if (kind === 'feature') return `${ISSUE_BASE}?template=feature.yml`;
  if (kind === 'education') return `${ISSUE_BASE}?template=education.yml`;
  if (kind === 'card') {
    const id = String(cardId).trim();
    const query = new URLSearchParams({ template: 'education.yml', title: `[Card ${id}] `, 'card-id': id, version: `v${version}` });
    return `${ISSUE_BASE}?${query}`;
  }
  throw new Error(`issueUrl: unknown kind ${kind}`);
}

const LINK_RE = /\b(?:[a-z][a-z0-9+.-]*:\/\/|www\.|blob:|data:)[^\s()'"<>]+/gi;
const SCRIPT_TAIL_RE = /\/([\w.-]+\.m?js)(?:[?#][^:\s]*)?((?::\d+){0,2})$/;

/**
 * An error's text for a bug report (plan 35, 1.1; Michael's call: every URL removed, since an invite
 * link can sit in one). A script's URL in a stack keeps only its file name and line (`Play.js:5613:12`),
 * so the report still says where; every other link becomes `[link]`, and any `invite=` left over goes
 * too. Blank lines dropped, trimmed to `max` characters (the issue URL's length).
 * @param {unknown} text
 * @param {number} [max]
 * @returns {string}
 */
export function errorReportText(text, max = 600) {
  const s = String(text ?? '')
    .replace(LINK_RE, (url) => {
      const m = SCRIPT_TAIL_RE.exec(url);
      return m ? m[1] + m[2] : '[link]';
    })
    .replace(/[?&#]?invite=[^\s&#]*/gi, '')
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => line.trim() !== '')
    .join('\n')
    .trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

/**
 * What the error card says and does (plan 35, 1.1), from the Play scenes that are running
 * (`{ state, daily }` each: Play's state and whether it holds a Daily Dump attempt). A run is on while
 * one is playing, respawning or paused; the card then pauses it, and Reload would end it ('run'), or
 * end today's Daily Dump attempt ('daily', Play.js's reload rule). Otherwise 'menu': the card at once.
 * @param {{ state?: string, daily?: boolean }[]} plays
 * @returns {'daily' | 'run' | 'menu'}
 */
export function errorCardContext(plays = []) {
  const live = plays.filter((p) => p && ['playing', 'respawn', 'paused'].includes(p.state));
  if (live.some((p) => p.daily)) return 'daily';
  return live.length ? 'run' : 'menu';
}

/**
 * Has the game's frame loop stopped? An uncaught error inside a frame ends Phaser's
 * requestAnimationFrame chain (the next frame is asked for after the step), so the game freezes. A
 * hidden page has no frames either, so it never counts as stopped. lastStepAt null: no frame yet.
 * @param {number | null} lastStepAt performance.now() of the last frame
 * @param {number} now
 * @param {{ hidden?: boolean, ms?: number }} [options]
 */
export function loopStalled(lastStepAt, now, { hidden = false, ms = 1000 } = {}) {
  if (hidden || lastStepAt == null) return false;
  return now - lastStepAt > ms;
}

/**
 * The resync (plan 35, 1.4). Queued posts used to wait for the next boot or run; now the browser's
 * `online`, and the page shown again after a hide of `gapMs` or longer (a phone that slept, an app
 * switch), send them again. `send` (Play.syncLeaderboard) runs one at a time: a trigger while a send
 * is out joins it, and once that send settles, sent or failed, the next trigger sends again.
 * online() sends; hidden() notes when the page went hidden (a second hide keeps the first time);
 * shown() sends when the hide behind it was long enough, else returns null. A send's promise never
 * rejects: true when `send` settled, false when it threw or rejected. `now` is the clock, for tests.
 * @param {() => Promise<unknown> | unknown} send
 * @param {{ gapMs?: number, now?: () => number }} [options]
 */
export function createResync(send, { gapMs = LEADERBOARD.resyncHiddenMs, now = () => Date.now() } = {}) {
  let inflight = null;
  let hiddenAt = null;
  const run = () => {
    if (inflight) return inflight;
    let started;
    try {
      started = Promise.resolve(send());
    } catch (err) {
      started = Promise.reject(err);
    }
    const settled = started.then(
      () => true,
      () => false,
    );
    inflight = settled;
    settled.then(() => {
      if (inflight === settled) inflight = null;
    });
    return settled;
  };
  return {
    online: run,
    hidden() {
      if (hiddenAt == null) hiddenAt = now();
    },
    shown() {
      const away = hiddenAt == null ? -1 : now() - hiddenAt;
      hiddenAt = null;
      return away >= gapMs ? run() : null;
    },
  };
}

/**
 * Same page with a fresh cache-busting `r` query (any old one replaced) so a
 * home-screen app can pull a new build instead of a cached page. Hash dropped.
 */
export function reloadUrl(href, now = Date.now()) {
  const url = new URL(href);
  url.searchParams.delete('r');
  url.searchParams.set('r', String(now));
  url.hash = '';
  return url.toString();
}

/**
 * Scale that fits a label of textWidth inside a box of boxWidth with `pad` on
 * each side: 1 when it already fits, smaller otherwise (never 0 or negative).
 * Used by the ready-screen buttons so a long username does not spill out.
 */
export function fitScale(textWidth, boxWidth, pad = 16) {
  const room = boxWidth - 2 * pad;
  if (!(textWidth > 0) || !(room > 0)) return 1;
  return Math.min(1, room / textWidth);
}

/** Navigate to reloadUrl(); returns the URL used (null when there is no location). */
export function reloadGame(api = globalThis) {
  if (!api.location || typeof api.location.replace !== 'function') return null;
  const target = reloadUrl(api.location.href);
  api.location.replace(target);
  return target;
}

/**
 * Same-origin script and page URLs the browser has loaded (Resource Timing API),
 * plus the page itself. Cross-origin files (the pinned Phaser CDN build) and
 * assets (already versioned with ?v=) are skipped.
 */
export function loadedScriptUrls(api = globalThis) {
  const origin = api.location?.origin;
  const entries = api.performance?.getEntriesByType?.('resource') ?? [];
  const urls = new Set();
  if (typeof api.location?.href === 'string') urls.add(api.location.href.split('#')[0]);
  for (const e of entries) {
    if (typeof e?.name !== 'string' || !origin || !e.name.startsWith(origin)) continue;
    if (/\.(m?js|html)(\?|$)/.test(e.name)) urls.add(e.name);
  }
  return [...urls];
}

/**
 * Re-fetch every loaded script with cache: 'reload' so the HTTP cache holds the
 * newest copy (GitHub Pages serves max-age=600, and the ?r= query only busts the
 * page), then navigate to reloadUrl(). A hung fetch cannot block the reload:
 * the refetch races a timeoutMs timer. Returns the URL navigated to (null when
 * there is no location).
 * Under the service worker (plan 35, 3.0 D4): when the page itself answers from the network (sw.js
 * never answers a fetch of the page, only its navigation), this scope's worker and our caches are removed
 * first, so the reload is a clean network load and a player's way out of a bad cache; the worker comes
 * back after Play's lazy sounds. When it does not answer, both stay and the reload runs from the cache,
 * so Reload never strands a player offline. All inside the same timeoutMs.
 */
export async function hardReloadGame(api = globalThis, { timeoutMs = 3000 } = {}) {
  if (!api.location || typeof api.location.replace !== 'function') return null;
  if (typeof api.fetch === 'function') {
    const page = api.location.href.split('#')[0];
    const refetch = loadedScriptUrls(api).map((u) => {
      const got = api.fetch(u, { cache: 'reload' });
      return u === page ? Promise.resolve(got).then((res) => (res?.ok ? removeWorker(api) : false)) : got;
    });
    const timer = new Promise((resolve) => (api.setTimeout ?? setTimeout)(resolve, timeoutMs));
    await Promise.race([Promise.allSettled(refetch), timer]);
  }
  return reloadGame(api);
}

// --- The service worker's page side (plan 35, Stage 3; sw.js, src/swClient.js) ---

/** The prefix of every Cache Storage name sw.js uses (`flappy-poop-<BUILD>`); nothing else is ever deleted. */
export const SW_CACHE_PREFIX = 'flappy-poop-';

/** The page's worker scope: the folder the page is in (`…/flappy-poop/`), whatever its query or file name. */
export function workerScope(href) {
  return new URL('./', href).href;
}

/**
 * 'register' or 'off' for this page (3.0 D3, D5). ?nosw is off anywhere (the player's kill switch); a
 * local host (localHost: npm start, the smoke, plan 44's server, a phone on the Wi-Fi) is off unless ?sw
 * opts in (tools/sw_check.mjs), so a worker never serves a dev tree's stale copies, and one a ?sw left
 * behind is removed. Off means: remove this scope's worker and our caches, and register nothing.
 * @param {{ hostname?: string, search?: string } | undefined} loc
 */
export function swMode(loc) {
  if (!loc) return 'off';
  const q = new URLSearchParams(loc.search ?? '');
  if (q.has('nosw')) return 'off';
  if (localHost(loc.hostname) && !q.has('sw')) return 'off';
  return 'register';
}

/**
 * Unregister this scope's worker (never one at another scope on the shared github.io origin) and delete
 * the flappy-poop-* caches. Never rejects; true when it removed something. A page it controls stays
 * controlled until it navigates; the navigation then goes to the network.
 */
export async function removeWorker(api = globalThis) {
  let removed = false;
  try {
    const sw = api.navigator?.serviceWorker;
    if (typeof sw?.getRegistrations === 'function' && api.location?.href) {
      const scope = workerScope(api.location.href);
      for (const reg of await sw.getRegistrations()) if (reg.scope === scope) removed = (await reg.unregister()) || removed;
    }
  } catch {
    /* no worker API (an http LAN page), or it refused: nothing to remove */
  }
  try {
    if (typeof api.caches?.keys === 'function') {
      for (const name of await api.caches.keys()) if (name.startsWith(SW_CACHE_PREFIX)) removed = (await api.caches.delete(name)) || removed;
    }
  } catch {
    /* Cache Storage refused (a private window): nothing of ours in it */
  }
  return removed;
}

/**
 * Open an external URL from a canvas gesture. Prefer window.open; if that is
 * blocked (common on mobile / PWA), fall back to same-tab location.assign.
 * A synthetic <a> click is not used: browsers often ignore it silently and we
 * cannot detect failure to fall through.
 * @param {string} url
 * @param {object} [api=globalThis] injectable for tests
 * @returns {'window'|'navigate'|'none'}
 */
export function openExternalUrl(url, api = globalThis) {
  if (typeof api.open === 'function') {
    const win = api.open(url, '_blank');
    if (win) {
      try {
        win.opener = null;
      } catch {
        /* ignore */
      }
      return 'window';
    }
  }
  if (api.location && typeof api.location.assign === 'function') {
    api.location.assign(url);
    return 'navigate';
  }
  return 'none';
}

/**
 * openExternalUrl in a new tab or not at all: its same-tab fallback would navigate the game away and lose the run or
 * the lobby. Returns 'window' or 'none'.
 */
export function openNewTab(url, api = globalThis) {
  return openExternalUrl(url, { open: (...args) => api.open?.(...args) });
}

/** A README tutorial's page on GitHub (plan 80); null for a slug that is not in TUTORIALS. */
export function tutorialUrl(slug, { baseUrl, slugs } = TUTORIALS) {
  return slugs.includes(slug) ? `${baseUrl}${slug}.md` : null;
}

/** Deterministic PRNG (mulberry32). Returns a function in [0, 1). */
export function createRng(seed = 1) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Vertical bounds the centre of a pipe gap may occupy: gapMargin below the ceiling strip and above the ground strip. */
export function gapBounds({ gameHeight, ceilingHeight = 0, groundHeight, gapHeight, gapMargin }) {
  const minY = ceilingHeight + gapMargin + gapHeight / 2;
  const maxY = gameHeight - groundHeight - gapMargin - gapHeight / 2;
  if (maxY < minY) throw new Error('gapBounds: playfield too short for this gap');
  return { minY, maxY };
}

/** Centre y of the next pipe gap, drawn uniformly inside gapBounds. */
export function pipeGapY(rng, cfg) {
  const { minY, maxY } = gapBounds(cfg);
  return minY + rng() * (maxY - minY);
}

/**
 * Gap centre for the first pair after the fart power: the height the poop
 * floated at (gameHeight / 2), clamped into gapBounds so it is always legal.
 */
export function centredGapY(cfg) {
  const { minY, maxY } = gapBounds(cfg);
  return Math.min(maxY, Math.max(minY, cfg.gameHeight / 2));
}

// ---------------------------------------------------------------------------
// Field: the height is fixed (FIELD.height); the width follows the window's
// aspect between minWidth (a phone portrait) and maxWidth (2:1). Chrome stays
// in a centred minWidth column; the world spans the full width.

/** Logical field width for a viewport: height × aspect, clamped to [minWidth, maxWidth], even. Bad input → minWidth. */
export function fieldWidth(viewportW, viewportH, field) {
  if (!(viewportW > 0) || !(viewportH > 0)) return field.minWidth;
  const raw = Math.round((field.height * viewportW) / viewportH);
  const even = raw - (raw % 2);
  return Math.min(field.maxWidth, Math.max(field.minWidth, even));
}

/** The centred chrome column of a field: { x, width }, width = min(fieldW, minWidth). */
export function uiColumn(fieldW, field) {
  const width = Math.min(fieldW, field.minWidth);
  return { x: Math.round((fieldW - width) / 2), width };
}

/** The player's fixed x on a field: poopXFrac of its width (180 on a 720 field). */
export function poopX(fieldW, t) {
  return Math.round(fieldW * t.poopXFrac);
}

/**
 * Walk a Phaser group's children when the walk may destroy some (plan 35, 1.3): getChildren() is the
 * group's live array and destroy() splices a child out of it, so a plain for-of skips the child after
 * one it destroys (a pair's mate leaves on the same frame and missed its move). This walks a copy, as
 * skipToFinish does, in order, and passes over a child an earlier turn of the same walk destroyed.
 * @template T
 * @param {readonly T[] | null | undefined} children
 * @param {(child: T) => void} fn
 */
export function eachChild(children, fn) {
  if (!children?.length) return;
  for (const child of [...children]) if (child?.active !== false) fn(child);
}

/** True once the pipe's right edge has moved left of the player's x. */
export function hasPassed(pipeCentreX, pipeWidth, playerX) {
  return pipeCentreX + pipeWidth / 2 < playerX;
}

/** Sprite angle from vertical velocity: nose up when rising, nose down when falling. */
export function angleForVelocity(vy, { maxRiseAngle, maxFallAngle, angleFallRefVy = 1200 }) {
  if (vy < 0) return maxRiseAngle;
  const t = Math.min(vy / angleFallRefVy, 1);
  const deg = maxRiseAngle + (maxFallAngle - maxRiseAngle) * t;
  // Whole degrees so continuous tilt does not re-jag the outline every frame.
  return Math.round(deg);
}

/**
 * Keep a poop that cannot die (the fart, its grace, an Invincible test run) inside the strips:
 * y is clamped to [top, floor], and vy is zeroed only when it pushes further out (falling at the
 * floor, rising at the ceiling). A flap from the floor keeps its upward speed: Arcade writes the
 * step back to the sprite after update(), so on the tap's frame the sprite still reads a hair past
 * the floor, and zeroing every vy there cancelled the flap.
 */
export function clampToPlayArea(y, vy, top, floor) {
  if (y > floor) return { y: floor, vy: vy > 0 ? 0 : vy };
  if (y < top) return { y: top, vy: vy < 0 ? 0 : vy };
  return { y, vy };
}

/** Vertical velocity (px/s, negative = up) the resume tap applies: resumeFlapScale of a flap. */
export function resumeFlapVelocity(t) {
  return t.flapVelocity * t.resumeFlapScale;
}

/**
 * Texture key for the live poop (not farting, dead or on the ready screen):
 * the plain face or the current stink frame while charged, swapped for its
 * falling face once the body falls at fallLookVy px/s or faster. `scared` (a
 * near miss with a pipe, Play.tickScared) wins over both with the near-miss face.
 */
/**
 * A long fall (‼️ on the game-over panel and the career): it starts on the frame the poop's downward
 * speed first reaches fallLookVy (the falling face) and can start again only once the speed dropped
 * back below it (a flap). A near-miss face shown in between does not make it a second fall.
 */
export function fallStarted(wasFalling, vy, { fallLookVy }) {
  const falling = vy >= fallLookVy;
  return { falling, started: falling && !wasFalling };
}

export function poopFrame({ charged, stinkFrame = 0, vy, scared = false }, { fallLookVy }) {
  const falling = vy >= fallLookVy;
  if (!charged) return scared ? 'poop-scared' : falling ? 'poop-falling' : 'poop';
  const n = stinkFrame ? 2 : 1;
  if (scared) return `poop-stink-scared${n}`;
  return falling ? `poop-stink-falling${n}` : `poop-stink${n}`;
}

/**
 * Px between a circle's edge (centre cx, cy, radius r) and an axis-aligned rect
 * { x, y, width, height } (top-left corner): 0 when they touch, negative when they
 * overlap. The near-miss check reads it against each pipe's body.
 */
export function pipeClearance(cx, cy, r, rect) {
  const dx = Math.max(rect.x - cx, 0, cx - (rect.x + rect.width));
  const dy = Math.max(rect.y - cy, 0, cy - (rect.y + rect.height));
  return Math.hypot(dx, dy) - r;
}

/** Retry is allowed once lockoutMs have elapsed since the game-over screen opened. */
export function canRestart(openedAt, now, lockoutMs) {
  return now - openedAt >= lockoutMs;
}

// ---------------------------------------------------------------------------
// Levels: the run is cut into gut segments by pipe pairs passed. Level n is
// levels.pipes[n − 1] long (the last entry repeats); levels.lastLevel is the
// final one, whose finish line wins the run. Speed steps up per level
// (capped); pipe spacing (px) is pipeSpacingPx from levels.spacingRefLevel on and
// wider on the slower levels before it (pipeSpacing).

/** Pipe pairs in level n (n ≥ 1). */
export function levelPipes(n, t) {
  const list = t.levels.pipes;
  return list[Math.min(Math.max(1, n), list.length) - 1];
}

/**
 * `t` with its level lengths swapped for `pipes` (a tournament race's shorter levels), or `t`
 * itself when there is no table. Every level-boundary helper reads levels.pipes from the `t`
 * it is given, so a Play half passes this (Play.tune) to all of them.
 */
export function withLevelPipes(t, pipes) {
  if (!Array.isArray(pipes) || pipes.length === 0) return t;
  return { ...t, levels: { ...t.levels, pipes: pipes.slice() } };
}

/** True for levels.lastLevel (and anything past it): its finish line ends the run as a win. */
export function isFinalLevel(level, t) {
  return level >= t.levels.lastLevel;
}

/** Pipes passed at which level n ends (cumulative): 10, 35, 85, 135, 185, 235, 285. */
export function levelEnd(n, t) {
  let total = 0;
  for (let i = 1; i <= n; i += 1) total += levelPipes(i, t);
  return total;
}

/** The level a pipes-passed count falls in, with its start (inclusive) and end (exclusive) counts. */
export function levelFor(pipesPassed, t) {
  const p = Math.max(0, pipesPassed);
  let level = 1;
  while (p >= levelEnd(level, t)) level += 1;
  return { level, startPipe: level === 1 ? 0 : levelEnd(level - 1, t), endPipe: levelEnd(level, t) };
}

/**
 * What pair `pairIndex` (1-based) of `level` carries when the level is scripted:
 * 'probiotic' | 'fiber' | 'bean' | null (nothing), from the levels.tutorial
 * pair → kind map. Returns undefined for levels that are not scripted (the
 * scene rolls at random instead).
 */
export function tutorialSpawn(level, pairIndex, t) {
  if (level !== 1) return undefined;
  return t.levels.tutorial?.[pairIndex] ?? null;
}

/**
 * True when bad bacteria may be rolled for the pair spawning now (pipesSpawned,
 * 1-based across the run): from pair items.hazardFromPair of level
 * items.hazardFromLevel on. Pipe-based, so fiber bonuses cannot bring it forward.
 */
export function hazardsAllowed(pipesSpawned, t) {
  const { hazardFromLevel, hazardFromPair } = t.items;
  return pipesSpawned >= levelEnd(hazardFromLevel - 1, t) + hazardFromPair;
}

/** Pipe gap (px) for a level: gapHeight × levels.gapScale[level − 1], or gapHeight past the list. */
export function levelGap(level, t) {
  const scale = t.levels.gapScale?.[Math.max(1, level) - 1] ?? 1;
  return Math.round(t.gapHeight * scale);
}

/** Scroll speed (px/s) for a level: pipeSpeed + speedStep per level after the first, capped at maxSpeed. */
export function levelSpeed(level, t) {
  return Math.min(t.levels.maxSpeed, t.pipeSpeed + t.levels.speedStep * (Math.max(1, level) - 1));
}

/**
 * A run's numbers for a level, the one object Play reads them from (this.diff; plan 33, 1.1): scroll speed,
 * gap, spacing to the next pair, and gravity and flap multipliers (1 on every level). A 💪 trial replaces it
 * pair by pair (src/trials.js). Play reads speed, gap, gravity and flap from here; spacing it reads in pairSpacing():
 * a trial's from its diff, every other run's pipeSpacing(level) live (since 1a67e8e: the smoke's versus-ghost writes a
 * level without applyLevel), so this `spacing` is unread, kept for the shape trialDiff shares.
 */
export function levelDiff(level, t) {
  return { pipeSpeed: levelSpeed(level, t), gapHeight: levelGap(level, t), spacing: pipeSpacing(level, t), gravityMul: 1, flapMul: 1 };
}

/**
 * Background colour for a level: the colours cycle, so level 7 wears colour 1
 * again; whiteBlend (0–1) mixes that much white in to soften the palette.
 */
export function levelColor(level, colors, whiteBlend = 0) {
  const raw = colors[(Math.max(1, level) - 1) % colors.length];
  return whiteBlend > 0 ? lerpColor(raw, 0xffffff, whiteBlend) : raw;
}

/** 0–1 share of `level` done after pipesPassed pairs: 0 at its first pipe, 1 once its last pair is passed. */
export function levelProgress(pipesPassed, level, t) {
  const start = level <= 1 ? 0 : levelEnd(level - 1, t);
  const f = (pipesPassed - start) / levelPipes(level, t);
  return Math.min(1, Math.max(0, f));
}

/**
 * Progress-bar geometry along the top of the field: a track from barInset in,
 * leaving room for the 🏁 at its right end; the level label sits on its centre.
 * `x0` shifts the whole bar right (the chrome column's left edge on a wide field).
 */
export function levelBarLayout(t, width, x0 = 0) {
  const l = t.levels;
  const flagRoom = 40;
  const x = x0 + l.barInset;
  const w = width - 2 * l.barInset - flagRoom;
  return { x, y: l.barY, width: w, height: l.barHeight, radius: l.barHeight / 2, labelX: x + w / 2, flagX: x + w + flagRoom / 2 + 4 };
}

/** True once the progress-bar fill has reached the level label, which sits at the track's centre. */
export function levelBarLabelOnFill(progress) {
  return progress >= 0.5;
}

/**
 * A right-aligned "icon ×n" HUD pair: the text's right edge sits `margin` in
 * from the field's right edge and the icon's centre just left of the text.
 */
export function hudRightLayout(width, textWidth, { iconSize, margin = 16, gap = 8 }) {
  const textX = width - margin;
  return { textX, iconX: textX - Math.max(0, textWidth) - gap - iconSize / 2 };
}

/**
 * Left edge (origin 0, 0.5) of the "×2" postbiotic badge beside the score.
 * `scoreWidth` is the score text's width; the badge's glow padding (glowPx) is
 * subtracted so the glyphs, not the padding, start offsetX past the digits.
 */
export function multiplierLayout(scoreX, scoreWidth, t) {
  const b = t.postbiotic;
  return { x: scoreX + scoreWidth / 2 + b.offsetX - b.glowPx, y: t.hudScoreY + b.offsetY };
}

/** Linear blend of two 0xRRGGBB colours, f in [0, 1]. */
export function lerpColor(a, b, f) {
  const k = Math.min(1, Math.max(0, f));
  const ch = (shift) => Math.round(((a >> shift) & 0xff) + (((b >> shift) & 0xff) - ((a >> shift) & 0xff)) * k);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/**
 * Best-score store around a Storage-like object (localStorage). Every call is
 * guarded: private browsing modes and blocked storage throw, and that must not
 * take the game down. Missing or corrupt values read as 0.
 */
export function createBestStore(storage, key = 'flappy-poop:best') {
  return {
    load() {
      try {
        const n = Number.parseInt(storage?.getItem(key) ?? '0', 10);
        return Number.isFinite(n) && n > 0 ? n : 0;
      } catch {
        return 0;
      }
    },
    /** Forget the best (signing this device out); never throws. */
    clear() {
      try {
        storage?.removeItem(key);
      } catch {
        /* storage unavailable */
      }
    },
    /** Saves if score beats the stored best; returns the resulting best. */
    save(score) {
      const best = this.load();
      if (score <= best) return best;
      try {
        storage?.setItem(key, String(score));
      } catch {
        /* storage unavailable: still return the in-memory best */
      }
      return score;
    },
  };
}

/** Which thumb the bean power button sits by on a wide field (Settings' 👈 👉 toggle; carried by the save code). */
export const HANDS = ['left', 'right'];

// education: the 📚 switch (for everyone since plan 28; the old eduUnlocked setting is dropped when read);
// eduInvited: this device's player was invited to share (plan 28, 2.4: a flag for the panel, never the code);
// eduStartLevel: the level the ready screen's stepper starts an education run at (plan 25; Play clamps it
// to the levels unlocked); eduNewOrder: where a quiz puts new cards, 'after' / 'mixed' / 'before' the due
// ones (plan 26; education.js NEW_ORDERS); eduNewPerLevel: the new cards a level break asks a visit, 3, 5
// or 'all' (plan 28, Stage 3b; EDU_NEW_PER_LEVEL). (reviveGiveUpWarned, plan 26's "warned once on this device",
// is gone since plan 26's A2: a revive's Quit warns on every card. A stored value is ignored.)
const SETTINGS_DEFAULTS = { sound: true, music: true, haptics: true, skipSplash: false, locale: DEFAULT_LOCALE, howToSeenAt: '', hand: 'right', education: false, eduInvited: false, eduStartLevel: 1, eduNewOrder: 'after', eduNewPerLevel: TUNING.education.newPerLevelDefault, eduShowHow: false, eduShowChoices: false };
const EDU_NEW_ORDERS = ['after', 'mixed', 'before']; // education.js NEW_ORDERS (logic.js does not import education.js)
/** The 📚 popup's choices for new cards a level break asks a visit (plan 28, Stage 3b): a number, or 'all'. */
export const EDU_NEW_PER_LEVEL = TUNING.education.newPerLevelChoices;

/**
 * The locale the player chose, or null when the settings hold none (a first visit, broken JSON, a
 * throwing storage). createSettingsStore().load() cannot tell "none" from English, and initialLocale
 * needs that to fall back to the browser's language. Play and the loading splash both read it.
 */
export function storedLocale(storage, key) {
  try {
    const raw = storage?.getItem(key);
    if (raw == null) return null;
    const parsed = JSON.parse(raw);
    return isLocale(parsed?.locale) ? parsed.locale : null;
  } catch {
    return null;
  }
}

function normalizeSettings(raw) {
  const out = { ...SETTINGS_DEFAULTS };
  if (!raw || typeof raw !== 'object') return out;
  for (const key of ['sound', 'music', 'haptics', 'skipSplash', 'education', 'eduInvited']) {
    if (typeof raw[key] === 'boolean') out[key] = raw[key];
  }
  // Settings from before plan 28 carry eduUnlocked: a device that was locked (or never unlocked) had no
  // 📚 switch, so a stored education: true from before its lock reads as off. The next write drops the key.
  if ('eduUnlocked' in raw && raw.eduUnlocked !== true) out.education = false;
  out.locale = isLocale(raw.locale) ? raw.locale : SETTINGS_DEFAULTS.locale;
  // The build (LAST_UPDATED) on which the player last opened How to play or finished a run.
  out.howToSeenAt = typeof raw.howToSeenAt === 'string' ? raw.howToSeenAt : '';
  out.hand = HANDS.includes(raw.hand) ? raw.hand : SETTINGS_DEFAULTS.hand;
  out.eduStartLevel = Number.isInteger(raw.eduStartLevel) && raw.eduStartLevel >= 1 && raw.eduStartLevel <= TUNING.levels.lastLevel ? raw.eduStartLevel : 1; // AUD-033: not a copy of the 7
  out.eduNewOrder = EDU_NEW_ORDERS.includes(raw.eduNewOrder) ? raw.eduNewOrder : SETTINGS_DEFAULTS.eduNewOrder;
  out.eduNewPerLevel = EDU_NEW_PER_LEVEL.includes(raw.eduNewPerLevel) ? raw.eduNewPerLevel : SETTINGS_DEFAULTS.eduNewPerLevel;
  // The 📚 popup's "How it works" and "Your choices" shown (plan 28, 4.2's Show / Hide; plan 34: folded by
  // default, under a summary line). The keys were eduHideHow / eduHideChoices until plan 34: every stored
  // record holds them false, so a new default could not reach those players; the next write drops them.
  out.eduShowHow = raw.eduShowHow === true;
  out.eduShowChoices = raw.eduShowChoices === true;
  return out;
}

/**
 * Should the ? button pulse? True until the player acknowledges this build
 * (opens How to play or finishes a run); a new build (new stamp) brings it back.
 */
export function howToPromptDue(settings, stamp) {
  return (settings?.howToSeenAt ?? '') !== stamp;
}

// One settings store per storage object and key for the page load (AUD-030): Play, Settings and
// Language each call createSettingsStore over the same localStorage, so they share one
// createJsonStore, and a set() that storage refused (full, blocked) or could not take (none) reaches
// the others' load() too. Missing storage shares one stand-in owner.
const SETTINGS_BOXES = new WeakMap();
const NO_STORAGE = {};

/**
 * Settings store around a Storage-like object, built on createJsonStore (src/store.js; AGENTS.md's
 * "Storage can throw"): private browsing must not take the game down, storage that can be read is
 * the truth, and a set() it cannot save is kept for this page load until one is saved again. Unknown
 * keys in storage are ignored; missing keys get defaults.
 */
export function createSettingsStore(storage, key = 'flappy-poop:settings') {
  const owner = Object(storage) === storage ? storage : NO_STORAGE;
  if (!SETTINGS_BOXES.has(owner)) SETTINGS_BOXES.set(owner, new Map());
  const boxes = SETTINGS_BOXES.get(owner);
  if (!boxes.has(key)) boxes.set(key, createJsonStore(storage, key, normalizeSettings));
  const box = boxes.get(key);
  return {
    load: () => box.read(),
    /** Merge a patch of known keys, persist, and return the new settings. */
    set(patch) {
      return box.write({ ...box.read(), ...(patch && typeof patch === 'object' ? patch : {}) });
    },
  };
}

/**
 * Call navigatorLike.vibrate(pattern) if the API exists. Returns true when the
 * call was made, false when it no-ops (missing API or a throw).
 */
export const ITEM_KINDS = ['fiber', 'probiotic', 'bacteria'];

/** Pickups that ride in the open between two pairs (yielding to a bean rolled for the same pair); the rest sit in the gap. */
export const BAND_ITEMS = ['fiber', 'mystery', 'coin'];

/**
 * null, an ITEM_KINDS value or 'mystery'. Bacteria weight is 0 unless
 * `hazards` (see hazardsAllowed); the mystery box joins the pick with
 * mystery.weight only when `mystery` (see mysteryRolls). Coins are not in this roll:
 * an extra coin fills an empty band slot instead (createCourse().coin).
 */
export function rollItem(rng, score, t, { hazards = true, mystery = false } = {}) {
  const items = t.items;
  if (score < items.startScore) return null;
  if (rng() >= items.chancePerGap) return null;
  const weights = { ...items.weights, mystery: mystery ? t.mystery.weight : 0 };
  if (!hazards) weights.bacteria = 0;
  const kinds = [...ITEM_KINDS, 'mystery'].filter((k) => (weights[k] ?? 0) > 0);
  const total = kinds.reduce((sum, k) => sum + weights[k], 0);
  if (total <= 0) return null;
  let pick = rng() * total;
  for (const kind of kinds) {
    pick -= weights[kind];
    if (pick < 0) return kind;
  }
  return kinds[kinds.length - 1]; // float edge: the last kind that can appear at all
}

/**
 * True when a mystery box can roll with pair `pipesSpawned` (1-based across the
 * run): on every pair after `firstPair`, the one carrying the guaranteed first
 * box (scriptedMysteryPair). Never before it, so that box is always the first.
 */
export function mysteryRolls(pipesSpawned, firstPair) {
  return firstPair != null && pipesSpawned > firstPair;
}

/** True when mystery boxes bob on `level` (from mystery.moveFromLevel); before it they hold still. */
export function mysteryMoves(level, t) {
  return level >= t.mystery.moveFromLevel;
}

/**
 * Pair (1-based across the run, like pipesSpawned) that carries the run's
 * guaranteed first mystery box: one of level mystery.firstLevel's first
 * mystery.firstBefore − 1 pairs, so the box (which rides after its pair)
 * always comes before that level's pipe firstBefore.
 */
export function scriptedMysteryPair(rng, t) {
  const { firstLevel, firstBefore } = t.mystery;
  return levelEnd(firstLevel - 1, t) + 1 + Math.floor(rng() * (firstBefore - 1));
}

/**
 * What a mystery box can hold besides fiber, in roll order; mystery.draws gives each a 0–1 chance
 * (bands 0.2 / 0.4 / 0.45 / 0.5, then the coins). No 'skip' since plan 28, 4.6: a box never skips the
 * level; test mode still does ('skip' in TEST_POWERS, resolveMystery and mysteryFace keep it).
 */
export const MYSTERY_DRAWS = ['probiotic', 'bean1', 'postbiotic', 'bean3', 'coin5', 'coin10', 'coin15'];

/** Beans each bean draw adds (as many as fit under beans.maxBeans). */
export const MYSTERY_BEANS = { bean1: 1, bean3: 3 };

/** Coins each coin draw pays into the purse. */
export const MYSTERY_COINS = { coin5: 5, coin10: 10, coin15: 15 };

/**
 * Draw a mystery box's reward: a MYSTERY_DRAWS value by its chance, else 'fiber'
 * (the default). `draws` is the chance table (mystery.draws; a versus catch-up
 * passes its own, see versus.js catchUpDraws).
 */
export function rollMystery(rng, t, draws = t.mystery.draws) {
  let pick = rng();
  for (const draw of MYSTERY_DRAWS) {
    pick -= Math.max(0, draws[draw] ?? 0);
    if (pick < 0) return draw;
  }
  return 'fiber';
}

/**
 * A draw that cannot do anything becomes fiber: a bean draw with the bag full
 * (beans.maxBeans), or a skip with no pairs left to skip (the finish line is out).
 */
export function resolveMystery(draw, { beans = 0, pairsLeft = 0 } = {}, t) {
  if ((draw === 'bean1' || draw === 'bean3') && beans >= t.beans.maxBeans) return 'fiber';
  if (draw === 'skip' && pairsLeft <= 0) return 'fiber';
  return draw;
}

/**
 * How a draw is drawn: a texture key and the count shown beside it (×3 beans, ×5 / ×10 / ×15
 * coins), or a skip's 🏁 emoji. Fiber (the default) for anything else. The box reveal and the
 * shop's reel both use it.
 */
export function mysteryFace(draw) {
  if (draw === 'skip') return { emoji: '\u{1F3C1}', count: null };
  const key = { probiotic: 'probiotic', postbiotic: 'postbiotic', bean1: 'bean', bean3: 'bean', coin5: 'coin', coin10: 'coin', coin15: 'coin' }[draw] ?? 'fiber';
  const count = MYSTERY_BEANS[draw] > 1 ? MYSTERY_BEANS[draw] : (MYSTERY_COINS[draw] ?? null);
  return { key, count };
}

/** What the shop's reel shows: every reward a box bought in a level break can give (no box holds a skip since plan 28, 4.6). */
export const REEL_FACES = ['fiber', 'probiotic', 'postbiotic', 'bean1', 'bean3', 'coin5', 'coin10', 'coin15'];

/**
 * The shop reel's strip for a box that drew `result`: shop.reel.items faces, random REEL_FACES
 * with no two neighbours alike, `result` at `stop` (shop.reel.tail faces before the end, so the
 * window still has faces on its right when it stops there).
 */
export function reelStrip(result, rng, t) {
  const r = t.shop.reel;
  const stop = r.items - 1 - r.tail;
  const faces = [];
  for (let i = 0; i < r.items; i += 1) {
    if (i === stop) {
      faces.push(result);
      continue;
    }
    // Neither the face before nor, next to the stop, the result itself.
    const avoid = new Set([faces[i - 1], i === stop - 1 ? result : undefined]);
    const pool = REEL_FACES.filter((f) => !avoid.has(f));
    faces.push(pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))]);
  }
  return { faces, stop };
}

/** The reel's position `elapsed` ms into its spin, 0 → 1 over shop.reel.spinMs on a cubic ease-out (fast, then settling). */
export function reelProgress(elapsed, t) {
  const r = Math.min(1, Math.max(0, (elapsed || 0) / t.shop.reel.spinMs));
  return 1 - (1 - r) ** 3;
}

/** Pairs a skip jumps over on `level`: every one not yet passed up to the level's end. */
export function skipPairs(pipesPassed, level, t) {
  return Math.max(0, levelEnd(level, t) - pipesPassed);
}

/** What the level-break shop sells, in panel order; shop.prices gives each a price in coins. */
export const SHOP_ITEMS = ['fiber', 'bean', 'superBean', 'mystery'];

/**
 * Why `item` cannot be bought now, or null when it can: 'price' (not a shop item),
 * 'coins' (the purse is short of its price), 'full' (a bean with beans.maxBeans
 * held, a super bean with beans.superBeans held). Fiber and a mystery box need coins only.
 * `prices` defaults to shop.prices; an education run passes its level's (eduShopPrices).
 */
export function buyBlocker(item, { coins = 0, beans = 0, prices = null } = {}, t) {
  const price = (prices ?? t.shop.prices)[item];
  if (!SHOP_ITEMS.includes(item) || !(price >= 0)) return 'price';
  if (coins < price) return 'coins';
  if (item === 'bean' && beans >= t.beans.maxBeans) return 'full';
  if (item === 'superBean' && beans >= t.beans.superBeans) return 'full';
  return null;
}

/** True when `item` can be bought with this purse and bag (buyBlocker is null). */
export function canBuy(item, state, t) {
  return buyBlocker(item, state, t) === null;
}

/**
 * The 💰 button in a level break, in the chrome column: a pill under the banner's hint, above
 * the bean button (top ≈ 962, hidden in a break), clear of the poop (x ≤ poopX + poopRadius ≈ 228
 * on a phone) and of the tray. A one-player break's pill sits at y 800, under the poop, which bobs
 * at mid-height there since plan 28, 5.1 (y 640 to 664); a match half's (`match`) stays at y 720,
 * where it always was, under its banner at 40% of the height. `x0` = the column's left edge.
 */
export function shopButtonLayout(width, height, t, x0 = 0, { match = false } = {}) {
  return { id: 'shop', x: x0 + width / 2, y: match ? 720 : 800, width: 240, height: t.trayHitMin };
}

/**
 * The 🏅 Bracket pill of a tournament race's level break: one row under a match half's 💰 pill
 * (the same width, trayHitMin + 16 lower, y 824), above the bean button. Shown once both halves
 * are in the break.
 */
export function bracketButtonLayout(width, height, t, x0 = 0) {
  const shop = shopButtonLayout(width, height, t, x0, { match: true });
  return { id: 'bracket', x: shop.x, y: shop.y + t.trayHitMin + 16, width: shop.width, height: t.trayHitMin };
}

/**
 * A split-screen race's shared pause (plan 70, D2): PAUSED at `titleY` across the split line, then
 * [Resume] [Quit] side by side under it, 216 px each (the level break's pills) and 12 apart, so the
 * pair straddles the divider at `cx`; the hint ("tap anywhere to resume") below the row.
 */
export function versusPauseLayout(cx, titleY, t) {
  const pill = { width: 216, height: t.trayHitMin };
  const gap = 12;
  const rowY = titleY + 96;
  const resume = { id: 'resume', x: cx - (pill.width + gap) / 2, y: rowY, ...pill };
  const quit = { id: 'quit', x: cx + (pill.width + gap) / 2, y: rowY, ...pill };
  return { resume, quit, hintY: rowY + pill.height / 2 + 44 };
}

/**
 * A press in a split-screen race's shared pause (plan 70, D3 and D4). `state` is { openedAt, armedAt }
 * on the Versus clock (armedAt null when Quit is not armed); `target` is 'quit' (a tap on Quit),
 * 'resume' (a tap on Resume) or 'other' (any other way the pause lifts: a tap elsewhere, the pause
 * key, ⏸, a flap key, pad A or B).
 * - 'quit': 'locked' inside versus.quitLockMs of the pause opening (a flapping finger cannot arm it);
 *   then 'armed'; once armed (for saveClearConfirmMs) 'held' inside versus.quitHoldMs of the first
 *   tap (a double tap never quits), else 'confirmed'.
 * - 'resume': always 'resume'.
 * - 'other': 'disarmed' while Quit is armed (the press only takes the prompt down), else 'resume'.
 */
export function quitTap(state, now, t, target) {
  const armed = state.armedAt != null && now - state.armedAt < t.saveClearConfirmMs;
  if (target === 'resume') return 'resume';
  if (target !== 'quit') return armed ? 'disarmed' : 'resume';
  if (armed) return now - state.armedAt < t.versus.quitHoldMs ? 'held' : 'confirmed';
  return now - state.openedAt < t.versus.quitLockMs ? 'locked' : 'armed';
}

/**
 * An education run's level break (plan 26, its A2 to Michael's checklist, then plan 28 1.1 to his
 * 15 Nov note): the banner higher (titleY, hintY); the level choice [◀] LV n [▶] on ⏸'s row
 * (trayLayout's pause.y), centred on the column (`levelDown`, `levelLabel`, `levelUp`; `levelStrip`
 * covers the three, so a tap anywhere on it never continues); right above it, [🌽 Shop] [📚 Review]
 * [Quit] on one row, 216 px each, 12 apart, so the three fit a phone, and under Review, inside its
 * width, the three numbers on a dark rounded chip (`chip`, with the count line's box `counts` inside
 * it), the chip's bottom 12 px over the level choice. The poop bobs at mid-height between the banner
 * and the row (levels.eduBreakPoopY). Play moves the shop pill into `shop` at an education run's start
 * (placeShopPill). `x0` = the column's left edge.
 */
export function eduBreakLayout(width, height, t, x0 = 0) {
  const cx = x0 + width / 2;
  const pill = { width: 216, height: t.trayHitMin };
  const gap = 12;
  const chipH = 52;
  // The level choice on ⏸'s row, centred.
  const levelY = trayLayout(width, height, t, x0).pause.y;
  const step = { width: t.trayHitMin, height: t.trayHitMin };
  const levelLabel = { id: 'levelLabel', x: cx, y: levelY, width: 168, height: t.trayHitMin };
  const levelDown = { id: 'levelDown', x: levelLabel.x - levelLabel.width / 2 - 16 - step.width / 2, y: levelY, ...step };
  const levelUp = { id: 'levelUp', x: levelLabel.x + levelLabel.width / 2 + 16 + step.width / 2, y: levelY, ...step };
  const levelStrip = { id: 'levelStrip', x: levelLabel.x, y: levelY, width: levelUp.x + step.width / 2 - (levelDown.x - step.width / 2), height: t.trayHitMin };
  // The row and the chip under Review, as one group right above the level choice.
  const rowY = levelY - t.trayHitMin / 2 - gap - chipH - 8 - pill.height / 2;
  const at = (id, dx) => ({ id, x: cx + dx * (pill.width + gap), y: rowY, ...pill });
  const shop = at('shop', -1);
  const review = at('quiz', 0);
  const quit = at('quit', 1);
  const chip = { id: 'quizCounts', x: review.x, y: review.y + pill.height / 2 + 8 + chipH / 2, width: pill.width, height: chipH };
  const counts = { id: 'quizCounts', x: chip.x, y: chip.y, width: chip.width - 24, height: 44 };
  const titleY = Math.round(height * 0.4) - 72;
  return { shop, review, quit, chip, counts, levelDown, levelLabel, levelUp, levelStrip, titleY, hintY: titleY + 72 };
}

/** 'shop' when (x, y) is on the 💰 button, else null. */
export function shopButtonHit(x, y, box) {
  if (!box) return null;
  return inBox(x, y, box) ? 'shop' : null;
}

/**
 * The shop panel in the chrome column: panel 600 × 620 centred at y 620 (310–930, clear
 * of the ceiling strip, the bean button and ⏸), the ✕ at Settings' spot, a title and a
 * coins line, then one row per SHOP_ITEMS entry, 104 px apart (trayHitMin + 16), each a
 * 520 × 88 box with the icon, the name and the price laid along it. The 💰 button lies
 * inside the panel, so the open panel covers it. `x0` = the column's left edge.
 */
export function shopLayout(width, height, t, x0 = 0) {
  const cx = x0 + width / 2;
  return {
    panel: { x: cx, y: 620, width: 600, height: 620 },
    close: { id: 'close', x: cx + 256, y: 364, width: 88, height: 88 },
    title: { x: cx, y: 374 },
    coins: { x: cx, y: 440 },
    rows: SHOP_ITEMS.map((id, i) => ({ id, x: cx, y: 540 + i * 104, width: 520, height: t.trayHitMin, iconX: cx - 210, nameX: cx - 150, priceX: cx + 230, icon: 72 })),
    // The reel a bought box spins: a window over the middle of the rows, a dimmer over all four.
    reel: { x: cx, y: 696, width: 520, height: 168, dimHeight: 432 },
  };
}

/** What a tap on the open shop hits: 'close', a SHOP_ITEMS row id, or null (between rows, or outside: overlayOutsideHit on layout.panel). */
export function shopHit(x, y, layout) {
  if (!layout) return null;
  if (inBox(x, y, layout.close)) return 'close';
  for (const row of layout.rows) if (inBox(x, y, row)) return row.id;
  return null;
}

/**
 * Y of an item inside a pipe gap. Fiber and probiotic sit near the centre
 * (±20 %); bacteria sits in the top or bottom third so there is always a path.
 */
export function itemGapY(gapY, gapHeight, rng, kind) {
  if (kind === 'bacteria') {
    const third = gapHeight / 3;
    const top = rng() < 0.5;
    const lo = top ? gapY - gapHeight / 2 : gapY + gapHeight / 2 - third;
    return lo + rng() * third;
  }
  return gapY + (rng() * 2 - 1) * gapHeight * 0.2;
}

/**
 * New score after collecting an item. Probiotic is inventory-only. Floor 0.
 * `mult` is the postbiotic multiplier (1 or items.postbioticMultiplier); it
 * doubles fiber, never the bacteria penalty.
 */
export function scoreAfterItem(score, kind, t, mult = 1) {
  if (kind === 'fiber') return score + t.items.fiberPoints * mult;
  if (kind === 'bacteria') return Math.max(0, score - t.items.bacteriaPenalty);
  return score;
}

/**
 * What a crash costs: `perLevel` × the level number. A two-player match uses
 * versus.scoring.deathPenaltyPerLevel (the default); an education revive (plan 21)
 * passes education.revivePenaltyPerLevel.
 */
export function deathPenalty(level, t, perLevel = t.versus.scoring.deathPenaltyPerLevel) {
  return perLevel * Math.max(1, level | 0);
}

/** The score after a crash: the death penalty (deathPenalty, `perLevel`) off, floored at 0. */
export function scoreAfterDeath(score, level, t, perLevel = t.versus.scoring.deathPenaltyPerLevel) {
  return Math.max(0, score - deathPenalty(level, t, perLevel));
}

/**
 * Rows for the popups showing under the score. `order` lists their keys oldest
 * first ('pipe', 'item'); each gets popup.rowY[i], so the oldest is on top and a
 * new one enters underneath. Returns { [key]: y }.
 */
export function popupSlots(order, t) {
  const rows = t.popup.rowY;
  const out = {};
  order.forEach((key, i) => {
    out[key] = rows[Math.min(i, rows.length - 1)];
  });
  return out;
}

/** Points one pipe pair is worth under multiplier `mult` (1, or items.postbioticMultiplier). */
export function pipePoints(t, mult = 1) {
  return t.pipePoints * mult;
}

/**
 * The popups under the score: 'pipe' is the quick white "+1" (upper row) on
 * every pair passed; fiber and unshielded bacteria are the "+3" / "−3" (lower
 * row); 'skip' is the gold "+N" for the `pairs` a mystery skip jumped over.
 * A match's 'death' (−deathPenalty for `level`, the bacteria colour) and 'levelClear'
 * (+levelClearBonus, gold). Null for anything else. `mult` scales pipe, fiber and skip,
 * never bacteria or the death penalty.
 * Nominal: bacteria and death always read the full loss even when the 0 floor clamps it.
 */
/**
 * The coins a finish line pays: the cleared level's number × coin.perLevel, + coin.cleanLevelBonus
 * in a match (`match`) without a crash in that level. Single player never earns the bonus: a crash
 * there ends the run, so every level cleared is crash-free anyway.
 */
export function levelClearCoins(level, crashes, t, { match = false } = {}) {
  const lv = Math.max(1, Math.floor(level) || 1);
  return lv * t.coin.perLevel + (match && !((crashes ?? 0) > 0) ? t.coin.cleanLevelBonus : 0);
}

/** The coins a two-player crash leaves: versus.crashCoinKeep of them, rounded down (15 → 13, 5 → 4, 1 → 0). */
export function crashCoins(coins, t) {
  return Math.floor(Math.max(0, Math.floor(coins) || 0) * t.versus.crashCoinKeep);
}

/**
 * Where the inventory rows sit (hudInventory): the rows shown stack down from y0 one pitch
 * apart in the order coins, beans, then the Advent gift once caught (plan 54, 2.3), so there is
 * never an empty slot. { coin, bean, gift }: y or null.
 */
export function inventoryRows({ coins = 0, beans = 0, gift = false } = {}, t, y0 = null) {
  const h = t.hudInventory;
  const out = { coin: null, bean: null, gift: null };
  let y = y0 ?? h.y0;
  for (const [key, n] of [['coin', coins], ['bean', beans], ['gift', gift ? 1 : 0]]) {
    if (n > 0) {
      out[key] = y;
      y += h.pitch;
    }
  }
  return out;
}

/**
 * The quiz purse's quick spin (plan 34, Michael: the corn turns while its glow is lit): the frame rate at
 * which `frameCount` frames turn spinTurns times in the glow's fadeMs. `g` is TUNING.education.purseGlow.
 */
export function purseSpinRate(frameCount, g) {
  return (frameCount * g.spinTurns * 1000) / g.fadeMs;
}

/** The challenge question's reward at `level` (plan 34, Michael): education.superQ.rewardBase + rewardPerLevel × level, so 10 on level 1 to 22 on level 7. */
export function superQReward(level, t = TUNING) {
  const q = t.education.superQ;
  return q.rewardBase + q.rewardPerLevel * Math.max(1, Math.floor(level) || 1);
}

/** What a wrong challenge answer costs (plan 34): education.superQ.penalty, or the whole purse when it holds less; never below 0. */
export function superQPenalty(coins, t = TUNING) {
  return Math.max(0, Math.min(t.education.superQ.penalty, Math.floor(coins) || 0));
}

/** The challenge bubble's float (plan 34, Michael: "float up and down like a bubble"): `amp` px either side of baseY, one sine period every `periodMs`. */
export function floatY(elapsed, baseY, amp, periodMs, phase = 0) {
  return baseY + amp * Math.sin((elapsed / periodMs) * Math.PI * 2 + phase);
}

/** A still pickup's pulse: the factor on its display scale `elapsed` ms after it spawned (1 ± items.stillPulse.amount). */
export function stillPulseScale(elapsed, t) {
  const p = t.items.stillPulse;
  return 1 + p.amount * Math.sin((2 * Math.PI * Math.max(0, elapsed || 0)) / p.periodMs);
}

export function scorePopup(kind, t, mult = 1, pairs = 0, level = 1, perLevel = t.versus.scoring.deathPenaltyPerLevel) {
  if (kind === 'pipe') return { text: `+${pipePoints(t, mult)}`, color: t.popup.pipeColor };
  if (kind === 'skip') return { text: `+${pairs * pipePoints(t, mult)}`, color: t.mystery.color };
  if (kind === 'fiber') return { text: `+${t.items.fiberPoints * mult}`, color: t.popup.fiberColor };
  if (kind === 'bacteria') return { text: `\u2212${t.items.bacteriaPenalty}`, color: t.popup.bacteriaColor };
  if (kind === 'death') return { text: `\u2212${deathPenalty(level, t, perLevel)}`, color: t.popup.bacteriaColor };
  if (kind === 'levelClear') return { text: `+${t.versus.scoring.levelClearBonus}`, color: t.mystery.color };
  return null;
}

/**
 * True when a bean should spawn with this pipe pair: never before
 * beans.startScore; if none has spawned this run yet, forced once the score
 * reaches beans.guaranteeScore (so one always shows up in the 5–20 window);
 * otherwise random at chanceInWindow up to windowEndScore and at the lower
 * chanceAfter beyond it.
 */
export function rollBean(rng, score, t, { spawnedThisRun = false, holding = false } = {}) {
  const b = t.beans;
  if (holding) return false; // one bean at a time: none spawn while one is held or the fart runs
  if (score < b.startScore) return false;
  if (!spawnedThisRun && score >= b.guaranteeScore) return true;
  const chance = score <= b.windowEndScore ? b.chanceInWindow : b.chanceAfter;
  return rng() < chance;
}

/**
 * Scroll distance between consecutive pipe pairs (px) on `level`: pipeSpacingPx
 * from levels.spacingRefLevel on; slower levels before it are spaced further
 * apart in proportion to the speed gap (pipeSpacingPx × refSpeed ÷ speed).
 */
export function pipeSpacing(level, t) {
  const ratio = levelSpeed(t.levels.spacingRefLevel, t) / levelSpeed(level, t);
  return Math.round(t.pipeSpacingPx * Math.max(1, ratio));
}

/** Spawn x of a bean: halfway between the pair spawning now and the next one. */
export function beanSpawnX(width, pipeWidth, spacingPx) {
  return width + pipeWidth + spacingPx / 2;
}

/**
 * Vertical travel limits for a bean's centre: the middle `frac` of the playable
 * height (ceiling to ground), so the bean never dips into the top or bottom band.
 */
export function beanBounds({ gameHeight, groundHeight, radius, frac }) {
  const playH = gameHeight - groundHeight;
  const minY = Math.max(radius, playH * (0.5 - frac / 2));
  const maxY = Math.min(playH - radius, playH * (0.5 + frac / 2));
  return { minY, maxY };
}

/** True when fiber and beans bob between the pairs on `level`; before items.bandMoveFromLevel they hold still. */
export function bandItemsMove(level, t) {
  return level >= t.items.bandMoveFromLevel;
}

/**
 * y of a still fiber / bean halfway between a pair whose gap is centred at gapY
 * and the next pair (nextGapY): the midpoint, so the straight line from gap to
 * gap runs through it. Both are legal gap centres, so the midpoint is one too.
 */
export function bandMidY(gapY, nextGapY) {
  return (gapY + nextGapY) / 2;
}

/** Bean centre y at elapsedMs: a full top-to-bottom sine bob with a per-bean phase. */
/** y of something bobbing across a band: a sine between bounds.minY and bounds.maxY with the given period. */
export function bobY(elapsedMs, phase, bounds, periodMs) {
  const centre = (bounds.minY + bounds.maxY) / 2;
  const half = (bounds.maxY - bounds.minY) / 2;
  return centre + half * Math.sin((2 * Math.PI * elapsedMs) / periodMs + phase);
}

export function beanY(elapsedMs, phase, bounds, t) {
  return bobY(elapsedMs, phase, bounds, t.beans.travelPeriodMs);
}

/** How far a moving gap item may swing from the gap's centre and still clear the pipe mouths by `margin`. */
export function gapBobAmplitude(gapHeight, radius, margin) {
  return Math.max(0, gapHeight / 2 - radius - margin);
}

/**
 * y of a gap (or a gap item) sweeping up and down: a sine of periodMs around baseY. With holdMs it
 * rests holdMs at each extreme, added to the cycle (periodMs + 2 · holdMs): real time maps onto the
 * sine's time, frozen at its peaks, so the swing between them is the sine's own, at its speed.
 * holdMs 0 is the plain sine. `phase` (0–2π) places the start anywhere in the cycle.
 */
export function gapBobY(elapsedMs, baseY, amp, periodMs, phase, holdMs = 0) {
  const h = Math.max(0, holdMs || 0);
  if (h === 0) return baseY + amp * Math.sin((2 * Math.PI * elapsedMs) / periodMs + phase);
  const cycle = periodMs + 2 * h;
  const u = (((elapsedMs + (phase / (2 * Math.PI)) * cycle) % cycle) + cycle) % cycle;
  const q = periodMs / 4;
  let s;
  if (u < q) s = u; // rising to the top
  else if (u < q + h) s = q; // resting at the top
  else if (u < 3 * q + h) s = u - h; // down through the middle to the bottom
  else if (u < 3 * q + 2 * h) s = 3 * q; // resting at the bottom
  else s = u - 2 * h; // back up to the middle
  return baseY + amp * Math.sin((2 * Math.PI * s) / periodMs);
}

/**
 * Moving-pipe row for a level: { chance, ampPx, periodMs }, or null before pipeMove.fromLevel; past
 * the table the last row repeats. The period is derived so the gap's average vertical speed
 * (4 × ampPx per period) is speedPx + speedStepPx per level after fromLevel: linear in the level.
 */
export function pipeMoveParams(level, t) {
  const m = t.pipeMove;
  if (!m || !(level >= m.fromLevel)) return null;
  const i = Math.min(level - m.fromLevel, m.chance.length - 1);
  const speed = m.speedPx + m.speedStepPx * i;
  return { chance: m.chance[i], ampPx: m.ampPx[i], periodMs: Math.round((4000 * m.ampPx[i]) / speed) };
}

/** The swing a gap centred at baseY may have and stay inside bounds (gapBounds): ampPx, cut down near either edge, 0 on it. */
export function pipeMoveAmplitude(baseY, bounds, ampPx) {
  return Math.max(0, Math.min(ampPx, baseY - bounds.minY, bounds.maxY - baseY));
}

/**
 * Worst-case px a moving gap shifts while the poop crosses one column (pipeWidth + its diameter) at `speed` px/s,
 * its drift clock running at `driftShare` of real time (a December storm slows it with the scroll: plan 17, 1c.4).
 */
export function pipeMoveShiftPx(ampPx, periodMs, speed, t, driftShare = 1) {
  const peak = ((ampPx * 2 * Math.PI) / (periodMs / 1000)) * driftShare; // px/s at the sine's steepest
  return (peak * (t.pipeWidth + 2 * t.poopRadius)) / speed;
}

/**
 * Whether a pair spawning on `level` with its gap at baseY moves, and how:
 * null before pipeMove.fromLevel, for the centred pair after a fart (it must stay at the
 * float height), or when the chance roll fails; else { baseY, amp, periodMs, phase } for
 * gapBobY. Draws from rng only when a roll can happen, so earlier levels keep their sequence.
 */
export function rollPipeMove(rng, level, baseY, bounds, t, { centred = false } = {}) {
  const p = pipeMoveParams(level, t);
  if (!p || centred) return null;
  if (rng() >= p.chance) return null;
  return { baseY, amp: pipeMoveAmplitude(baseY, bounds, p.ampPx), periodMs: p.periodMs, phase: rng() * Math.PI * 2, holdMs: t.pipeMove.holdMs ?? 0 };
}

// ---------------------------------------------------------------------------
// Course: every random draw a run makes while it spawns, behind one object, so a
// versus match can hand both players the same pipes and pickups (shared) while
// single player keeps its one stream and call order (unchanged behaviour).

/** 32-bit mix of a run seed, a pair number and a purpose salt: the seed of one shared-course draw. */
export function mixSeed(seed, n, salt = 0) {
  let h = (seed >>> 0) ^ Math.imul(n >>> 0, 0x9e3779b1) ^ Math.imul((salt + 1) >>> 0, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return (h ^ (h >>> 16)) >>> 0;
}

const COURSE_SALT = { mystery: 1, gap: 2, item: 3, bean: 4, move: 5, itemY: 6, spin: 7, band: 10, beanPhase: 11, gapPhase: 12, kernel: 13, coin: 14, reward: 15, superQ: 16, storm: 17 };

/**
 * The run's course: the pair the first mystery box rides after, and per pair
 * (1-based, pipesSpawned) the gap centre, the item and bean rolls, the moving-pipe
 * roll, bobbing phases, a gap item's y and a box's start frame. Single player
 * (shared: false) draws all of it from one stream in the order Play calls, exactly
 * as the run did before the course existed. Shared (a versus match) draws each
 * value from its own stream seeded by (seed, pair, purpose), so both players get
 * the same course whatever they do: the pair number stands in for the score in
 * the item and bean gates, and beans spawn into a full bag (a held bean lets the
 * next one float past, collectBean).
 * A 💪 trial (plan 33) passes `gapY` and `pipeMove` hooks: they place each gap and move each pair by the trial's
 * rules, drawing from that pair's own gap and move streams, so every other draw is untouched.
 */
export function createCourse(seed, t, { shared = false, gapY: gapYHook = null, pipeMove: pipeMoveHook = null } = {}) {
  // Single player reads course.rng on every draw, so a test can swap the stream to force a roll.
  const at = shared ? (n, salt) => createRng(mixSeed(seed, n, salt)) : () => course.rng;
  const course = {
    seed,
    shared,
    /** The single stream itself (null when shared): the mystery draw at pickup time reads it, as the run always did. */
    rng: shared ? null : createRng(seed),
    /** scriptedMysteryPair: single player calls it once, at start(), as before. */
    mysteryPair() {
      return scriptedMysteryPair(at(0, COURSE_SALT.mystery), t);
    },
    gapY(n, cfg) {
      return gapYHook ? gapYHook(n, cfg, at(n, COURSE_SALT.gap)) : pipeGapY(at(n, COURSE_SALT.gap), cfg);
    },
    item(n, { score = 0, hazards = true, mystery = false } = {}) {
      return rollItem(at(n, COURSE_SALT.item), shared ? n : score, t, { hazards, mystery });
    },
    bean(n, { score = 0, spawnedThisRun = false, holding = false } = {}) {
      return rollBean(at(n, COURSE_SALT.bean), shared ? n : score, t, { spawnedThisRun, holding: shared ? false : holding });
    },
    pipeMove(n, level, baseY, bounds, { centred = false } = {}) {
      if (pipeMoveHook) return pipeMoveHook(n, level, baseY, bounds, { centred }, at(n, COURSE_SALT.move));
      return rollPipeMove(at(n, COURSE_SALT.move), level, baseY, bounds, t, { centred });
    },
    /** 0–2π start phase of a bob; `slot` is 'band' (fiber / box), 'bean' or 'gap' (probiotic / bacteria). */
    phase(n, slot) {
      const salt = slot === 'bean' ? COURSE_SALT.beanPhase : slot === 'gap' ? COURSE_SALT.gapPhase : COURSE_SALT.band;
      return at(n, salt)() * Math.PI * 2;
    },
    itemY(n, gapY, gapH, kind) {
      return itemGapY(gapY, gapH, at(n, COURSE_SALT.itemY), kind);
    },
    spinFrame(n, frames) {
      return Math.floor(at(n, COURSE_SALT.spin)() * frames);
    },
    /**
     * The stream a box from pair `n` rolls its reward from (rollMystery). Shared: its own per-pair
     * stream, so the same box gives every player the same thing (the Daily Dump); single player:
     * the one stream at pickup time, as before.
     */
    reward(n) {
      return at(n, COURSE_SALT.reward);
    },
    /**
     * The pair (pipesSpawned, 1-based) that carries a level's guaranteed kernel: level 1's last
     * pair (the kernel waits just past it); from level 2 any pair of the level but its last. Drawn
     * from the level's own stream in both modes, so the single stream keeps its order and both
     * halves of a match agree.
     */
    /**
     * Whether pair `n` carries an extra coin (from level 2, coin.chance), placed only in a band slot
     * nothing else took, so coins never cost another pickup its place. Its own stream in both modes.
     */
    coin(n) {
      return createRng(mixSeed(seed, n, COURSE_SALT.coin))() < t.coin.chance;
    },
    /**
     * Pair `n`'s storm draw in [0, 1) (plan 17, 2.7: stormStartsHere compares it with advent.storm.chance), from its
     * own stream, so no other roll moves. A shared course only (the Daily Dump's); null on a single run's.
     */
    storm(n) {
      return shared ? createRng(mixSeed(seed, n, COURSE_SALT.storm))() : null;
    },
    kernelPair(level) {
      const lv = Math.max(1, Math.floor(level) || 1);
      const end = levelEnd(lv, t);
      if (lv === 1) return end;
      const first = levelEnd(lv - 1, t) + 1;
      const span = Math.max(1, end - first); // first .. end − 1
      return first + Math.floor(createRng(mixSeed(seed, lv, COURSE_SALT.kernel))() * span);
    },
    /**
     * The pair the level's challenge question bubble rides after (plan 34), from its own stream in both
     * modes, so no other roll moves: never one of the level's first or last education.superQ.edgePairs
     * pairs, never a pair in `avoid` (the guaranteed first mystery box's), and on level 1 never a scripted
     * pair (levels.tutorial). Null when no pair is left.
     */
    superQPair(level, { avoid = [] } = {}) {
      const lv = Math.max(1, Math.floor(level) || 1);
      const edge = t.education.superQ.edgePairs;
      const first = levelEnd(lv - 1, t) + 1 + edge;
      const last = levelEnd(lv, t) - edge;
      const pairs = [];
      for (let n = first; n <= last; n += 1) if (!avoid.includes(n) && !(lv === 1 && t.levels.tutorial?.[n])) pairs.push(n);
      if (!pairs.length) return null;
      return pairs[Math.floor(createRng(mixSeed(seed, lv, COURSE_SALT.superQ))() * pairs.length) % pairs.length];
    },
  };
  return course;
}

/** Small rotation wiggle (degrees) at elapsedMs. */
export function beanAngle(elapsedMs, t) {
  return t.beans.wiggleDeg * Math.sin((2 * Math.PI * elapsedMs) / t.beans.wigglePeriodMs);
}

/**
 * Scroll distance (px) still to come in a fart that is elapsedMs in: the
 * analytic integral of fartMul from elapsedMs to durationMs times pipeSpeed.
 * Play stops spawning pipes once this drops below pipeClearDistance(), so the
 * screen is empty of pipes when the clip ends.
 */
export function fartRemainingDistance(elapsedMs, durationMs, peak, pipeSpeed) {
  if (!(durationMs > 0)) return 0;
  const e = Math.min(Math.max(elapsedMs, 0), durationMs);
  const base = durationMs - e;
  const bump = ((peak - 1) * durationMs * (Math.cos((Math.PI * e) / durationMs) + 1)) / Math.PI;
  return ((base + bump) / 1000) * pipeSpeed;
}

/**
 * Poop-to-pair distance of a right-edge spawn on the portrait field (720 + 128 − 180 = 668 px):
 * the lead every field gives its first pair, so a wide desktop field never waits longer than a phone.
 */
export function pipeLeadPx(t, field) {
  return field.minWidth + t.pipeWidth - poopX(field.minWidth, t);
}

/**
 * The first pair's lead on a field: the phone's pipeLeadPx plus prefill.leadGrowth of
 * the width beyond a phone's, so a wide field settles its first pipes a little past the
 * middle (a buffer before the poop reaches them). A phone gets exactly pipeLeadPx.
 */
export function pipeLead(fieldW, t, field) {
  return pipeLeadPx(t, field) + Math.round(Math.max(0, fieldW - field.minWidth) * (t.prefill?.leadGrowth ?? 0));
}

/**
 * The pairs that fill a field when play (re)starts (a run start, the end of a level
 * break, the end of a fart): the first pipeLead ahead of the player, then one per
 * spacing out to the field's own spawn edge (fieldW + pipeWidth), plus the
 * distanceSinceSpawn that keeps the cadence going (edge − last x: the next regular
 * spawn lands one spacing after the last pair). On the portrait field this is exactly
 * one pair at the edge and 0.
 */
export function prefillPairs(fieldW, playerX, spacingPx, t, field) {
  const edge = fieldW + t.pipeWidth;
  const xs = [];
  for (let x = playerX + pipeLead(fieldW, t, field); x <= edge; x += spacingPx) xs.push(x);
  if (xs.length === 0) xs.push(edge);
  return { xs, distanceSinceSpawn: edge - xs[xs.length - 1] };
}

/**
 * The sweep that brings a wide field's pre-filled pairs in: at elapsed 0 every object
 * sits `o0` px right of its base (the first pair at the field's edge), then the block
 * comes in on a quadratic ease-out (fastest off the edge, braking steadily so it is
 * moving at the normal scroll speed as it settles on its base at `ms`) while fading
 * in. → { dx, alpha, done }. The extra speed peaks at 2·o0/ms.
 */
export function sweepOffset(elapsedMs, o0, ms) {
  if (!(ms > 0)) return { dx: 0, alpha: 1, done: true };
  const p = Math.min(Math.max(elapsedMs / ms, 0), 1);
  const ease = 1 - (1 - p) * (1 - p);
  return { dx: o0 * (1 - ease), alpha: ease, done: p >= 1 };
}

/** Scroll needed for a pipe spawned at the right edge to be fully behind the player. */
export function pipeClearDistance(width, pipeWidth, playerX) {
  return width + pipeWidth - (playerX - pipeWidth);
}

/** True when (x, y) is within 2 × radius of the poop: a generous thumb target. */
export function poopTapHit(x, y, poop, radius) {
  const r = radius * 2;
  const dx = x - poop.x;
  const dy = y - poop.y;
  return dx * dx + dy * dy <= r * r;
}

/**
 * Peak scroll multiplier of a half-sine envelope over durationMs whose average
 * scrolls exactly `pipes` spacings of spacingPx at base speed pipeSpeed (px/s).
 */
export function fartPeakMul(durationMs, pipes, spacingPx, pipeSpeed) {
  const avg = (pipes * spacingPx) / ((pipeSpeed * durationMs) / 1000);
  return 1 + ((avg - 1) * Math.PI) / 2;
}

/**
 * Alpha of the glow at distFrac (0 = centre, 1 = edge) of its radius: solid up
 * to 1 − fadeFrac, then linear to 0 at the edge, 0 beyond.
 */
export function glowAlphaAt(distFrac, fadeFrac) {
  const fade = Math.min(1, Math.max(0, fadeFrac));
  if (!(distFrac > 0)) return 1;
  if (distFrac >= 1) return 0;
  const solid = 1 - fade;
  if (distFrac <= solid) return 1;
  return fade > 0 ? (1 - distFrac) / fade : 0;
}

/** Radial-gradient stops [position, alpha] that draw glowAlphaAt (linear between stops). */
export function glowStops(fadeFrac) {
  const fade = Math.min(1, Math.max(0, fadeFrac));
  return [
    [0, 1],
    [1 - fade, 1],
    [1, 0],
  ];
}

/** 0xRRGGBB for an HSV colour; h in [0, 1) around the wheel, s and v in [0, 1]. */
export function hsvToRgb(h, s, v) {
  const hue = ((h % 1) + 1) % 1;
  const i = Math.floor(hue * 6);
  const f = hue * 6 - i;
  const p = v * (1 - s);
  const q = v * (1 - s * f);
  const u = v * (1 - s * (1 - f));
  const [r, g, b] = [
    [v, u, p],
    [q, v, p],
    [p, v, u],
    [p, q, v],
    [u, p, v],
    [v, p, q],
  ][i % 6];
  const byte = (x) => Math.round(Math.min(1, Math.max(0, x)) * 255);
  return (byte(r) << 16) | (byte(g) << 8) | byte(b);
}

/** Hue in [0, 1) that cycles once every periodMs. */
export function rainbowHue(elapsedMs, periodMs) {
  if (!(periodMs > 0)) return 0;
  const h = (elapsedMs / periodMs) % 1;
  return h < 0 ? h + 1 : h;
}

/**
 * Where the floating poop is and how it tilts, elapsedMs into the fart: it
 * glides from startY to centreY over centreMs (ease-out), and rides a sine
 * wave of waveAmplitudePx / wavePeriodMs around that line, fading the wave in
 * over the same glide. Screen y grows downward, so the tilt is +waveTiltDeg
 * (nose down) while falling and −waveTiltDeg (nose up) while rising.
 */
export function fartFloat(elapsedMs, startY, centreY, t) {
  const b = t.beans;
  const e = Math.max(0, elapsedMs);
  const r = b.centreMs > 0 ? Math.min(1, e / b.centreMs) : 1;
  const ease = 1 - (1 - r) * (1 - r);
  const phase = (2 * Math.PI * e) / b.wavePeriodMs;
  return {
    y: startY + (centreY - startY) * ease + b.waveAmplitudePx * r * Math.sin(phase),
    angle: b.waveTiltDeg * r * Math.cos(phase),
  };
}

/**
 * The peak scroll multiplier of a start boost: fartMul's sine surge over `durationMs` that carries
 * the half `distancePx` further than plain `pipeSpeed` would (∫(mul − 1)·v dt = distancePx).
 */
export function boostPeakMul(distancePx, durationMs, pipeSpeed) {
  if (!(durationMs > 0) || !(pipeSpeed > 0)) return 1;
  return 1 + (Math.max(0, distancePx) * Math.PI * 1000) / (2 * durationMs * pipeSpeed);
}

/**
 * The level break's tap prompt `elapsed` ms into its pulse (hintPulse): the prompt's scale (1 → 1 + amount
 * and back, a cosine), and its white glow copy's scale and alpha (swelling by glowSpread while it fades
 * from glowAlpha to 0, once per period).
 */
export function hintPulse(elapsed, t) {
  const p = t.hintPulse;
  const phase = (((Math.max(0, elapsed || 0)) % p.periodMs) + p.periodMs) % p.periodMs / p.periodMs;
  return {
    scale: 1 + p.amount * (0.5 - 0.5 * Math.cos(2 * Math.PI * phase)),
    glowScale: 1 + p.glowSpread * phase,
    glowAlpha: p.glowAlpha * (1 - phase),
  };
}

/**
 * How long a fart lasts: a super fart runs the fart_accelerate clip (`clipMs`, or beans.powerMs when
 * it did not load); a normal fart runs beans.normalPowerMs, so its pipes go by quicker.
 */
export function fartDuration(superFart, clipMs, t) {
  if (!superFart) return t.beans.normalPowerMs;
  return clipMs > 0 ? Math.round(clipMs) : t.beans.powerMs;
}

/** The clip's volume share `elapsedMs` into a fart of `durationMs`: 1, then a linear fade to 0 over the last `fadeMs`. */
export function fartVolumeFrac(elapsedMs, durationMs, fadeMs) {
  if (!(durationMs > 0)) return 0;
  const left = durationMs - Math.max(0, elapsedMs || 0);
  if (left <= 0) return 0;
  if (!(fadeMs > 0) || left >= fadeMs) return 1;
  return left / fadeMs;
}

/** Scroll multiplier at elapsedMs: 1 at the ends, `peak` mid-clip, 1 outside the clip. */
export function fartMul(elapsedMs, durationMs, peak) {
  if (!(durationMs > 0) || elapsedMs <= 0 || elapsedMs >= durationMs) return 1;
  return 1 + (peak - 1) * Math.sin((Math.PI * elapsedMs) / durationMs);
}

/**
 * Run-scoped inventory: a one-hit probiotic that lasts probioticPipes scored
 * pipes, plus the bean counter and the timed fart power. The power clock is
 * advanced by tickPower(deltaMs) from the scene's update (so pausing freezes it).
 */
export function createEffects(t) {
  let probioticPipesLeft = 0;
  let postbiotic = false; // fiber eaten while the probiotic was up: ×multiplier until the probiotic runs out
  const max = t.items.probioticPipes;
  let beanCount = 0;
  let coinCount = 0; // the run's purse (coins), spent in the level-break shop
  let powerDuration = 0;
  let powerClock = 0;
  let powerOn = false;
  let powerJustEnded = false;
  let powerSuper = false;
  let powerPipes = t.beans.powerPipes;
  return {
    /** Pickups stack: each adds probioticPipes on top of what is left. */
    applyProbiotic() {
      probioticPipesLeft += max;
    },
    hasProbiotic() {
      return probioticPipesLeft > 0;
    },
    /** A bad bacteria hit: the whole stack goes, and the postbiotic with it. */
    consumeProbiotic() {
      if (probioticPipesLeft <= 0) return false;
      probioticPipesLeft = 0;
      postbiotic = false;
      return true;
    },
    /** A pipe passed: the probiotic counts down, except while farting (nothing can hit you then). */
    onPipePassed() {
      if (powerOn) return probioticPipesLeft;
      if (probioticPipesLeft > 0) probioticPipesLeft -= 1;
      if (probioticPipesLeft === 0) postbiotic = false;
      return probioticPipesLeft;
    },
    /** Fiber eaten: with a probiotic up it becomes a postbiotic. True only when this fiber started one (for the run summary). */
    applyFiber() {
      if (probioticPipesLeft <= 0 || postbiotic) return false;
      postbiotic = true;
      return true;
    },
    /**
     * A mystery box's postbiotic: `pipes` more probiotic pipes with the multiplier
     * already on (stacks onto whatever is running). True only when it started one.
     */
    applyPostbiotic(pipes) {
      const started = !(postbiotic && probioticPipesLeft > 0);
      probioticPipesLeft += pipes;
      postbiotic = true;
      return started;
    },
    hasPostbiotic() {
      return postbiotic && probioticPipesLeft > 0;
    },
    /** Score multiplier for pipes and fiber: items.postbioticMultiplier while a postbiotic runs, else 1. */
    multiplier() {
      return postbiotic && probioticPipesLeft > 0 ? t.items.postbioticMultiplier : 1;
    },
    pipesLeft() {
      return probioticPipesLeft;
    },
    /** Collect a bean; returns the count. Capped at maxBeans, ignored while farting. */
    addBean() {
      if (!powerOn && beanCount < t.beans.maxBeans) beanCount += 1;
      return beanCount;
    },
    /** The bag is full or a fart is running: no more beans can be taken or spawned. */
    holdingBean() {
      return powerOn || beanCount >= t.beans.maxBeans;
    },
    beans() {
      return beanCount;
    },
    /** Coins picked up or paid by a box into the run's purse; returns the purse. */
    addCoins(n) {
      if (n > 0) coinCount += n;
      return coinCount;
    },
    /** Pay `n` from the purse: false, and nothing taken, when it is short. */
    spendCoins(n) {
      if (!(n >= 0) || coinCount < n) return false;
      coinCount -= n;
      return true;
    },
    coins() {
      return coinCount;
    },
    /**
     * Back to a level's start as snapshot() kept it (plan 39, 2.3: a rewound online race), unlike
     * restore(), which gives a revive's back on top: the purse set (never negative), the bag (at
     * most beans.maxBeans), a probiotic with its postbiotic (none without one); a running fart is gone.
     */
    restoreLevel({ coins = 0, beans = 0, probiotic = 0, postbiotic: post = false } = {}) {
      const whole = (n) => (Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0);
      coinCount = whole(coins);
      beanCount = Math.min(whole(beans), t.beans.maxBeans);
      probioticPipesLeft = whole(probiotic);
      postbiotic = Boolean(post) && probioticPipesLeft > 0;
      powerOn = false;
      powerJustEnded = false;
      powerClock = 0;
      powerSuper = false;
    },
    /** Enough beans and no fart running. */
    powerReady() {
      return !powerOn && beanCount >= t.beans.toCharge;
    },
    /** Enough beans for a super fart (rainbow charged look) and no fart running. */
    superReady() {
      return !powerOn && beanCount >= t.beans.superBeans;
    },
    /**
     * Start the fart for durationMs; false unless ready. superBeans or more held
     * make it a super fart (superPipes) and spend every bean; fewer give a
     * normal fart (powerPipes) and spend exactly one, the rest stay in the bag.
     */
    activatePower(durationMs) {
      if (!this.powerReady()) return false;
      powerSuper = beanCount >= t.beans.superBeans;
      powerPipes = powerSuper ? t.beans.superPipes : t.beans.powerPipes;
      beanCount = powerSuper ? 0 : beanCount - 1;
      powerOn = true;
      powerJustEnded = false;
      powerDuration = durationMs;
      powerClock = 0;
      return true;
    },
    /** True while (and after) a super fart, until the next activation. */
    powerIsSuper() {
      return powerSuper;
    },
    /** Pipe pairs the current (or last) fart carries the poop past. */
    powerPipeCount() {
      return powerPipes;
    },
    /** Advance the power clock; call only while the run is playing. */
    tickPower(deltaMs) {
      if (!powerOn) return;
      powerClock += deltaMs;
      if (powerClock >= powerDuration) {
        powerOn = false;
        powerJustEnded = true;
      }
    },
    powerActive() {
      return powerOn;
    },
    powerElapsed() {
      return powerOn ? powerClock : 0;
    },
    /** Stop a running fart at once (a finish line was crossed); endedPower() does not fire. Returns whether one was running. */
    cancelPower() {
      if (!powerOn) return false;
      powerOn = false;
      powerJustEnded = false;
      powerClock = powerDuration;
      return true;
    },
    /** What a crash can take, for an education revive's streak to give back (restore). */
    snapshot() {
      return { beans: beanCount, probiotic: probioticPipesLeft, postbiotic, coins: coinCount };
    },
    /** Give back a snapshot: the beans, the probiotic stack and its postbiotic; its coins are added to the purse. */
    restore(snap) {
      if (!snap) return;
      beanCount = snap.beans;
      probioticPipesLeft = snap.probiotic;
      postbiotic = Boolean(snap.postbiotic) && probioticPipesLeft > 0;
      coinCount += snap.coins;
    },
    /** A death: every power-up goes (the beans, so no fart or super fart ready; the probiotic stack and a postbiotic; a running fart). Coins stay. */
    clearPowerups() {
      powerOn = false;
      powerJustEnded = false;
      powerClock = powerDuration;
      beanCount = 0;
      probioticPipesLeft = 0;
      postbiotic = false;
    },
    /** True once, right after the power ends. */
    endedPower() {
      if (!powerJustEnded) return false;
      powerJustEnded = false;
      return true;
    },
  };
}

/**
 * Tray button centres: leaderboard / mute / settings along the bottom-right,
 * pause directly above the settings cog (reachable mid-run without covering
 * the play area), plus info, language, and feedback at the bottom-left. Hit
 * boxes are trayHitMin square and at least that far apart, all inside the field.
 * `x0` shifts every button right (the chrome column's left edge on a wide field).
 */
export function trayLayout(width, height, t, x0 = 0) {
  const size = t.trayHitMin;
  const spacing = size + 16;
  const y = height - t.trayHeight / 2;
  const ids = ['leaderboard', 'mute', 'settings'];
  const right = x0 + width - size / 2 - 16;
  const buttons = ids.map((id, i) => ({
    id,
    x: right - (ids.length - 1 - i) * spacing,
    y,
    size,
  }));
  const pause = { id: 'pause', x: right, y: y - spacing, size };
  const info = { id: 'info', x: x0 + size / 2 + 16, y, size };
  const lang = { id: 'lang', x: info.x + spacing, y, size };
  const feedback = { id: 'feedback', x: lang.x + spacing, y, size };
  return { buttons, pause, info, lang, feedback, y, height: t.trayHeight };
}

/**
 * Bean power button: bottom centre, floating just above the ground strip in
 * the lower band of the playfield (well clear of the tray), shown only while
 * the fart power is charged. Same size as the tray buttons. On a field wider than the
 * chrome column (colWidth) it moves to the `hand` side's edge unless this is a match half.
 */
export function beanButtonLayout(width, height, t, { colWidth = width, hand = 'right', match = false } = {}) {
  const size = t.trayHitMin;
  const y = height - t.groundHeight - size / 2 - 58;
  // A wide field (landscape: wider than the chrome column) puts it by the thumb of the settings'
  // hand, at the field's edge; portrait has no room beside the tray, and a match half keeps its
  // centre (P1's right edge is the divider, each half is one thumb's zone).
  if (width <= colWidth || match) return { id: 'bean', x: width / 2, y, size };
  const inset = t.beans.buttonEdgeMarginPx + size / 2;
  return { id: 'bean', x: hand === 'left' ? inset : width - inset, y, size };
}

/**
 * True when (x, y) is inside the bean power button's hit circle, which is twice
 * the drawn button (radius = the button's diameter) so it is easy to hit mid-run.
 */
export function beanButtonHit(x, y, layout) {
  if (!layout) return false;
  const r = layout.size;
  const dx = x - layout.x;
  const dy = y - layout.y;
  return dx * dx + dy * dy <= r * r;
}

/**
 * Which tray button contains (x, y), or null. Radius is size/2 around each
 * button centre. Scene pointerdown uses this so taps do not depend on Phaser
 * hit-area origin (which is top-left of the Game Object).
 */
export function trayHit(x, y, layout) {
  const targets = [...(layout.buttons ?? [])];
  if (layout.pause) targets.push(layout.pause);
  if (layout.info) targets.push(layout.info);
  if (layout.lang) targets.push(layout.lang);
  if (layout.feedback) targets.push(layout.feedback);
  for (const b of targets) {
    const r = b.size / 2;
    const dx = x - b.x;
    const dy = y - b.y;
    if (dx * dx + dy * dy <= r * r) return b.id;
  }
  return null;
}

/**
 * Arcade circle body in Phaser source pixels. setCircle() takes unscaled
 * texture units; the world radius is radius * displayScale.
 */
export function scaledCircleBody(frameSize, displayScale, logicalRadius) {
  const radius = logicalRadius / displayScale;
  return { radius, offset: frameSize / 2 - radius };
}

/**
 * Ready-screen layout: a round "?" (How to play) in the top-right corner and a round 🌞
 * (the Daily Dump popup) at the top centre on the same row; then,
 * centred top to bottom, the title, the poop wearing its "TAP TO FLAP!" speech
 * bubble (poop-speech.png; the bubble reaches ~127 px above and ~116 px right
 * of the body at display scale, ×readyPoopScale) and the toilet toggle; then
 * the user button ("Load user", then "name · best"; it opens the save panel)
 * just above the ground strip and the tray band. Any tap that is not on a box
 * starts the run. With `education`, the 📚 switch's glyph (and the gold due count on it) is a box
 * of its own inside the switch's, `educationInfo`: a tap there explains the cards (Play's "Your
 * cards" card) and the rest of the switch still toggles.
 * Buttons are at least trayHitMin tall. `x0` shifts everything right (the
 * chrome column's left edge on a wide field). With `versus` the 👥 two-player
 * toggle sits under the toilet toggle (only offered when two halves fit the
 * window, versusAvailable).
 */
export function readyLayout(width, height, t, x0 = 0, { versus = false, education = false } = {}) {
  const cx = x0 + width / 2;
  const boxH = Math.max(88, t.trayHitMin);
  const title = { id: 'title', x: cx, y: 380 };
  // Speech-bubble extents at display scale (poop-speech.png ink relative to the
  // body centre, ×readyPoopScale); the poop bobs ±24 on top of that.
  const s = t.readyPoopScale ?? 1;
  const poop = { id: 'poop', x: cx, y: 672, bubble: { left: -48 * s, right: 116 * s, top: -127 * s, bottom: 46 * s } };
  // The switches under the poop: the 🚽 toilet toggle always, then the 👥 two-player one and the 📚
  // education one (plan 21) when offered, in that order. Each is a 120x56 track left of centre with
  // its glyph to the right, the hit box spanning both. One or two switches keep 72 px boxes at y 812
  // and 886 (the 🚽 bottom at 848); all three pack into 64 px boxes 66 px apart (808, 874, 940), so
  // the last ends at 972: 51 px above the user button (top 1023), clear of its 40 px prompt halo.
  // The bobbing bubble above leaves no other room.
  const extra = [versus && 'versus', education && 'education'].filter(Boolean);
  const three = extra.length === 2;
  const switchBox = (id, y) => ({ id, x: cx, y, width: 240, height: three ? 64 : 72, track: { x: cx - 50, y, width: 120, height: 56 }, emojiX: cx + 80 });
  const ys = three ? [808, 874, 940] : [812, 886];
  const toilet = switchBox('toilet', ys[0]);
  const switches = Object.fromEntries(extra.map((id, i) => [id, switchBox(id, ys[i + 1])]));
  // The 📚 glyph's box (plan 21, E3): the glyph at emojiX and the gold count on its corner, as tall
  // as the switch, 18 px clear of the track's right edge (cx + 10). readyHit looks here first.
  if (switches.education) switches.educationInfo = { id: 'educationInfo', x: cx + 84, y: switches.education.y, width: 112, height: switches.education.height };
  // (Plan 25's start stepper, once in this row, is in the 📚 popup since plan 26: ui/eduIntroPanel.js.)
  // "?" button: a boxH circle in the top-right corner, inset so its pulsing halo
  // (readyPromptGlowPx past the rim) stays inside the field, and low enough to clear the progress
  // bar by readyTopRowGapPx: it also shows in a pause and a level break (plan 28, 4.3; Michael, 16 Nov).
  const haloR = boxH / 2 + (t.readyPromptGlowPx ?? 0);
  const bar = levelBarLayout(t, width, x0);
  const belowBar = bar.y + bar.height / 2 + (t.readyTopRowGapPx ?? 0) + boxH / 2;
  const howto = { id: 'howto', x: x0 + width - 16 - haloR, y: Math.max(16 + haloR, belowBar), width: boxH, height: boxH, round: true };
  // 🌞 Daily Dump: the same round button at the top centre, on the ? row (its halo clears the ?'s).
  const daily = { id: 'daily', x: cx, y: howto.y, width: boxH, height: boxH, round: true };
  // The user button, its bottom at 1111: above the ground strip (1152) and the tray band (1168).
  // It does not move when the block above shifts.
  const profile = { id: 'profile', x: cx, y: 1111 - boxH / 2, width: 360, height: boxH };
  // December's countdown line (plan 17, 1.12): in the gap between the title's ink (to y 414) and the bubble's top
  // at its highest (481.5), as Gate A's sheet 7 placed it. Drawn only, never hit.
  const countdown = { id: 'countdown', x: cx, y: 448, width: 460, height: 56 };
  // The Bowelidays image (plan 17, 1.14; D16 (b)): above the title, under the top row's halos. Drawn only.
  const bw = width * t.advent.bowelidays.widthFrac;
  const bowelidays = { id: 'bowelidays', x: cx, y: t.advent.bowelidays.y, width: bw, height: bw * t.advent.bowelidays.aspect };
  // The Advent button (plan 17, 2.15a; S14, Gate A sheet 5): the same round button in the top-left corner, on the ? row,
  // mirroring the ? (its halo inside the field), with "N/24" on its lower right. It replaced 2.6's chip under the 🎅.
  const advent = { id: 'advent', x: x0 + 16 + haloR, y: howto.y, width: boxH, height: boxH, round: true };
  // 💪 Trials (plan 33, 2.3a): the Advent button's slot from trialsOpen; Play shows one or the other, never both.
  const trials = { ...advent, id: 'trials' };
  return { title, poop, toilet, howto, daily, profile, countdown, bowelidays, advent, trials, ...switches };
}

function inBox(x, y, box) {
  return Math.abs(x - box.x) <= box.width / 2 && Math.abs(y - box.y) <= box.height / 2;
}

/**
 * What Over's Play again hands Play (the one-shot registry `playAgain`, read by Play.startAgain): after a 💪 trial
 * 'trial:<id>' (Retry: the same trial), or 'trials' for its 💪 Trials button (home with the overlay open; plan 33);
 * 'daily' for a Daily Dump that is still open (freeDaily); else true (a new run).
 */
export function overAgainKind({ trial = null, freeDaily = false, trials = false } = {}) {
  if (trials) return 'trials';
  if (trial?.id) return `trial:${trial.id}`;
  return freeDaily ? 'daily' : true;
}

/**
 * Game-over buttons on one row at cy + over.buttonOffsetY: Share (left) and Home
 * (right), centred as a pair with over.buttonGap between. With share: false (a
 * test run) there is no share box and Home sits alone at cx. With score: true (a
 * Daily Dump) the score line at cy + over.scoreOffsetY and the rank's cell
 * (over.rankBox) are boxes too (both open the 🌞 board); otherwise both are null.
 * With again: true (a normal or test run) Play again sits centred under them at
 * cy + over.againOffsetY; otherwise again is null.
 * With pair: true (an education panel; plan 21, E5) the row is Home | Play again instead, side by
 * side at cy + over.againOffsetY (over.pairWidth each, over.pairGap apart; Play again on the right,
 * where its glow, over.pairGlowPx, stays clear of Home and inside the panel), and nothing to share.
 * With bonus: true as well (a won run) the 📚 bonus button sits centred one row above the pair, at
 * cy + over.buttonOffsetY; otherwise bonus is null.
 */
export function overButtonsLayout(cx, cy, t, { share = true, score = false, again = false, pair = false, bonus = false } = {}) {
  const o = t.over;
  if (pair) {
    const rowY = cy + o.againOffsetY;
    const dx = (o.pairWidth + o.pairGap) / 2;
    const side = (id, x) => ({ id, x, y: rowY, width: o.pairWidth, height: o.buttonHeight });
    const bonusBox = bonus ? { id: 'bonus', x: cx, y: cy + o.buttonOffsetY, width: o.buttonWidth, height: o.buttonHeight } : null;
    return { share: null, home: side('home', cx - dx), score: null, rank: null, again: side('again', cx + dx), bonus: bonusBox };
  }
  const y = cy + o.buttonOffsetY;
  const box = (id, x) => ({ id, x, y, width: o.buttonWidth, height: o.buttonHeight });
  const scoreBox = score ? { id: 'score', x: cx, y: cy + o.scoreOffsetY, width: o.scoreBoxWidth, height: o.buttonHeight } : null;
  const rankBox = score ? { id: 'rank', x: cx + o.rankBox.dx, y: cy + o.rankBox.dy, width: o.rankBox.width, height: o.buttonHeight } : null;
  const againBox = again ? { id: 'again', x: cx, y: cy + o.againOffsetY, width: o.buttonWidth, height: o.buttonHeight } : null;
  if (!share) return { share: null, home: box('home', cx), score: scoreBox, rank: rankBox, again: againBox };
  const offset = (o.buttonWidth + o.buttonGap) / 2;
  return { share: box('share', cx - offset), home: box('home', cx + offset), score: scoreBox, rank: rankBox, again: againBox };
}

/**
 * The game-over panel's summary band (plan 22): everything between the score line and the buttons
 * (the cells, and the lines under them) sits in a scroll area, so a panel with more lines than fit
 * scrolls there while the headline, the score and the buttons stay put. { top, bottom, left, right }
 * are the band's visible edges; `panel` is the rect createScrollView takes (it insets 8 px a side,
 * which lands on those edges). `tall` (an education panel with no bonus button; plan 21, E5): the
 * buttons are one row, Home | Play again, so the band runs down to over.eduBandBottom, just above
 * that row's glow.
 */
export function overBandLayout(cx, cy, t, { tall = false } = {}) {
  const o = t.over;
  const top = cy + o.band.top;
  const bottom = cy + (tall ? o.eduBandBottom : o.band.bottom);
  const inset = 8; // createScrollView's margin, and the panel's border
  return { top, bottom, left: cx - o.panelWidth / 2 + inset, right: cx + o.panelWidth / 2 - inset, panel: { x: cx, y: (top + bottom) / 2, width: o.panelWidth, height: bottom - top + 2 * inset } };
}

/**
 * 'share' | 'home' | 'score' | 'rank' | 'again' | 'bonus' for a tap at (x, y) on
 * overButtonsLayout's boxes, else 'cell:<id>' on one of layout.cells (overCellsLayout), else null.
 */
export function overHit(x, y, layout) {
  if (!layout) return null;
  for (const box of [layout.share, layout.home, layout.score, layout.rank, layout.again, layout.bonus]) {
    if (box && inBox(x, y, box)) return box.id;
  }
  for (const cell of layout.cells ?? []) {
    if (inBox(x, y, cell)) return `cell:${cell.id}`;
  }
  return null;
}

/**
 * The game-over panel's summary cells, each an icon then ×n, and each a tap target that explains
 * itself: fiber / probiotic / postbiotic, bacteria / bean / mystery, ‼️ long falls / 😢 close calls,
 * then pipes / coins (no coin cell in a Daily Dump: that spot is the rank link, over.rankBox).
 * Each cell: { id, x (where its icon sits + 30), y, width, height } around the icon and count.
 * An education panel (plan 21, E5; plan 26, Michael's image 9): the run's quiz tally, ❔ answered /
 * ✅ right / ❌ wrong (eduAnswered, eduRight, eduWrong), is the bottom row, under the coins row and the
 * ‼️ / 😢 row: in the badge line's place, or with `badge` (the run earned one) a row under it; `won`
 * sets it for a won run's shorter band (overEduLines).
 */
export function overCellsLayout(cx, cy, t, { daily = false, education = false, badge = false, won = false, trial = false } = {}) {
  const o = t.over;
  // A 💪 trial (plan 33, 2.3c) picks nothing up: ‼️ and 😢 a row under the score, then pipes beside the place cell.
  const rows = trial ? [[o.cellRowsY[1], ['falls', 'closeCalls']], [o.rankBox.dy, ['pipes']]] : [
    [o.cellRowsY[0], ['fiber', 'probiotic', 'postbiotic']],
    [o.cellRowsY[1], ['bacteria', 'bean', 'mystery']],
    [o.cellRowsY[2], ['falls', 'closeCalls']],
    [o.rankBox.dy, daily ? ['pipes'] : ['pipes', 'coin']],
    ...(education ? [[overEduLines(t, { badge, won }).tally, ['eduAnswered', 'eduRight', 'eduWrong']]] : []),
  ];
  const columnX = { 2: [-120, 120], 3: [-170, 0, 170] };
  const cells = [];
  for (const [dy, ids] of rows) {
    const xs = columnX[ids.length === 1 ? 2 : ids.length];
    ids.forEach((id, i) => cells.push({ id, x: cx + xs[i], y: cy + dy, box: { x: cx + xs[i] + 10, y: cy + dy, width: o.cellW, height: o.cellH } }));
  }
  return cells.map((c) => ({ id: c.id, x: c.box.x, y: c.box.y, width: c.box.width, height: c.box.height, iconX: c.x - 30, textX: c.x + 2 }));
}

/**
 * An education panel's rows under the coins row, as px from the panel centre (over.eduLinesY; plan
 * 21, E5): { badge (the "🏆 New: …" line; null without one), tally (the ❔ ✅ ❌ row, plan 26: in the
 * badge line's place, or a row under it), note (why the run is on no board: a row under that) }. A lost
 * run's tall band holds them all. A won run's band ends at the bonus button: the ❔ ✅ ❌ row is the row
 * in view, and the badge line (wonBadge; plan 28, 3.2: it used to push the row behind the button) and
 * the note start below the band's bottom, whole, where it scrolls to.
 */
export function overEduLines(t, { badge = false, won = false } = {}) {
  const y = t.over.eduLinesY;
  if (won) return badge ? { badge: y.wonBadge, tally: y.wonTallyUnderBadge, note: y.wonNoteUnderBadge } : { badge: null, tally: y.wonTally, note: y.wonNote };
  return badge ? { badge: y.badge, tally: y.tallyUnderBadge, note: y.noteUnderBadge } : { badge: null, tally: y.tally, note: y.note };
}

/**
 * Where everything sits on the share card (TUNING.shareCard), centred on the
 * card: headline, the tan poop box and the poop in it, the score line, the two
 * pickup rows (icon left of its ×n, as on the game-over panel), the pipes row,
 * and the footer. innerWidth is the widest any text may be (the fillText cap).
 */
export function shareCardLayout(t) {
  const c = t.shareCard;
  const cx = c.width / 2;
  const kinds = [
    ['fiber', 'probiotic', 'postbiotic'],
    ['bacteria', 'bean', 'mystery'],
  ];
  const iconGap = Math.round(c.iconPx * 0.62); // icon centre left of the column, as Over's 30 px for a 48 px icon
  const rows = kinds.map((row, r) =>
    row.map((kind, i) => {
      const x = cx + (i - 1) * c.columnX;
      return { kind, iconX: x - iconGap, textX: x + 4, y: c.rowY[r], iconPx: c.iconPx, px: c.countPx };
    }),
  );
  const capW = Math.round((c.pipeIconPx * 128) / 160);
  return {
    width: c.width,
    height: c.height,
    border: c.border,
    cx,
    innerWidth: c.width - 2 * (c.border + c.margin),
    headline: { x: cx, y: c.headlineY, px: c.headlinePx, winPx: c.winHeadlinePx },
    poopBox: { x: cx, y: c.poopBox.y, width: c.poopBox.width, height: c.poopBox.height, radius: c.poopBox.radius, stroke: c.poopBox.stroke },
    poop: { x: cx, y: c.poopBox.y, size: c.poopPx },
    score: { x: cx, y: c.scoreY, px: c.scorePx },
    rows,
    pipe: { iconX: cx - capW, textX: cx - capW / 2 + 12, y: c.pipeY, width: capW, height: c.pipeIconPx, px: c.pipePx },
    footer: { x: cx, y: c.footerY, px: c.footerPx },
  };
}

/**
 * Which ready-screen box contains (x, y): 'toilet' | 'versus' | 'educationInfo' | 'education' |
 * 'howto' | 'daily' | 'trials' | 'advent' | 'profile' | null ('trials' shares the Advent button's box and comes first: Play
 * reads it as 'advent' while the 💪 is hidden, before 1 Jan; null = start the run; Play starts it too on 'advent' while the
 * Advent button is hidden: off season with no piece owned). A switch not offered has no box, so it is never hit. The profile (user) button is always
 * there: it reads "Load user" until a name is set; either way it opens the save panel. The 📚
 * glyph's box (educationInfo) lies inside the 📚 switch's, so it is looked at first.
 */
export function readyHit(x, y, layout) {
  if (!layout) return null;
  for (const box of [layout.toilet, layout.versus, layout.educationInfo, layout.education, layout.howto, layout.daily, layout.trials, layout.advent, layout.profile]) {
    if (box && inBox(x, y, box)) return box.id;
  }
  return null;
}

/** Canvas size for a rounded-rect halo that reaches `pad` px past a width × height box. */
export function rectGlowSize(width, height, pad) {
  const p = Math.max(0, pad);
  return { width: Math.ceil(width + 2 * p), height: Math.ceil(height + 2 * p) };
}

/**
 * Scroll offset for a panel whose content may be taller than its view:
 * clamped to [-(contentHeight - viewHeight), 0]; always 0 when it fits.
 */
export function clampScroll(offset, contentHeight, viewHeight) {
  const maxScroll = Math.max(0, contentHeight - viewHeight);
  if (!Number.isFinite(offset)) return 0;
  const v = Math.min(0, Math.max(-maxScroll, offset));
  return v === 0 ? 0 : v; // normalise -0
}

/**
 * True when (x, y) is outside a centred overlay panel. Dimmer taps use this
 * so a press on the box itself does not close (the panel is not interactive).
 */
export function overlayOutsideHit(x, y, panel) {
  if (!panel) return true;
  const hw = panel.width / 2;
  const hh = panel.height / 2;
  return Math.abs(x - panel.x) > hw || Math.abs(y - panel.y) > hh;
}

/**
 * Which chrome shows (plan 28, 4.3; Michael, 16 Nov at 4.R). The bottom tray row (🏆 🔊 ⚙ ⓘ 🌐 💬) shows on the
 * home screen, in a pause, in a level break and at game over (one player: Over's own tray, so Play's stays down;
 * a match's end: Play's), and slides off while flying (the launch, a respawn,
 * a match's countdown and its race included); ⏸ and the bean button are not part of it and stay. The "?" (How to
 * play) keeps its home-screen place and shows on the home screen, in a pause and in a level break, never under a
 * quiz or the level break's open shop and never at game over; in a two-player match it stays off, as today. In a match the chrome follows the
 * match (Play.chromeState): a finished half waits with it hidden while the other still flies.
 * @param {{ state: string, launching?: boolean, quizOpen?: boolean, shopOpen?: boolean, match?: string | null }} s state:
 *   the chrome state (Play.chromeState); match: the match's status, or null for one player.
 * @returns {{ tray: boolean, help: boolean }}
 */
export function chromeShown({ state, launching = false, quizOpen = false, shopOpen = false, match = null }) {
  if (match === 'countdown') return { tray: false, help: false };
  const home = state === 'ready' && !launching;
  return { tray: home || state === 'paused' || (state === 'dead' && Boolean(match)), help: !match && !quizOpen && !shopOpen && (home || state === 'paused') };
}

/**
 * The overlays that draw the version line (it opens What's new): About (the ⓘ), How to play (home's ?) and Settings
 * (plan 17, 1c.7, T15, Michael 27 Nov: "the other windows don't need it because it's redundant").
 */
export const VERSION_LINE_OVERLAYS = Object.freeze(['about', 'howto', 'settings']);

/**
 * Decide what a tray / keyboard / overlay event should do. Scenes execute the
 * result; this function is Phaser-free so the matrix can be tested in Node.
 *
 * @param {'ready'|'playing'|'paused'|'respawn'|'dead'} state ('respawn': a match half between a crash and its restart; pauses like 'playing', ignores taps)
 * @param {null|'settings'|'about'|'howto'|'changelog'|'language'|'feedback'|'leaderboard'|'daily'|'stats'|'advent'|'santapick'|'trials'} overlay topmost overlay (pause is a state)
 * @param {boolean} stackedSettings true when About sits on top of Settings
 * @param {boolean} stackedAbout true when HowTo or Changelog (What's new) sits on top of About
 * @param {boolean} stackedUnder true when Feedback, What's new or a profile sits on top of another overlay
 * @param {'pause'|'mute'|'settings'|'info'|'howto'|'changelog'|'lang'|'feedback'|'leaderboard'|'daily'|'stats'|'advent'|'santapick'|'trials'|'shop'|'quiz'|'tap'|'esc'|'close'} input ('trials': the 💪, ready screen only (plan 33); 'advent': the Advent book, ready screen or over the 🌞 popup; 'santapick': the 🎅 picker, over the 🌞 popup only; 'shop': the 💰 button in a level break; 'quiz': the 📚 pill in an education run's level break; 'daily': the 🌞, ready screen only; 'stats': a profile, from the save panel or a board name)
 * @param {boolean} resumeLocked true during pauseResumeLockoutMs after overlay close
 * @param {boolean} shop true while this half's level-break shop panel is open
 * @param {boolean} breaking true while this half is in its own level break (the only place the shop opens)
 * @param {boolean} education true in an education run (plan 21): its level break also opens the 📚 quiz
 * @returns {{ do: string, pause?: boolean, armResumeLockout?: boolean, closeAbout?: boolean }}
 */
export function chromeIntent({
  state,
  overlay = null,
  stackedSettings = false,
  stackedAbout = false,
  stackedUnder = false,
  input,
  resumeLocked = false,
  shop = false,
  breaking = false,
  education = false,
}) {
  if (input === 'mute') return { do: 'toggleMute' };

  if (overlay) {
    if (input === 'close') {
      if (overlay === 'howto' && stackedAbout) {
        return { do: 'closeTop', closeAbout: true, armResumeLockout: true };
      }
      if (overlay === 'feedback') {
        return { do: 'closeTop', armResumeLockout: !stackedUnder };
      }
      if (overlay === 'changelog') {
        return { do: 'closeTop', armResumeLockout: !(stackedAbout || stackedUnder) }; // back to the overlay underneath
      }
      if (overlay === 'stats') {
        return { do: 'closeTop', armResumeLockout: !stackedUnder }; // back to the board or the 🌞 popup underneath
      }
      if (overlay === 'advent') {
        return { do: 'closeTop', armResumeLockout: !stackedUnder }; // back to the 🌞 popup when it opened from its 🧩 line
      }
      if (overlay === 'santapick') {
        return { do: 'closeTop', armResumeLockout: !stackedUnder }; // back to the 🌞 popup it opened from
      }
      return { do: 'closeTop', armResumeLockout: !(overlay === 'about' && stackedSettings) };
    }
    if (input === 'feedback') return { do: 'openFeedback', pause: false };
    if (input === 'info' && overlay === 'settings') return { do: 'openAbout', pause: false };
    if (input === 'howto' && overlay === 'about') return { do: 'openHowTo', pause: false };
    // A profile (plan 08) opens over the board (a tapped name) or the 🌞 popup (the save panel over it).
    if (input === 'stats' && (overlay === 'leaderboard' || overlay === 'daily')) return { do: 'openStats', pause: false };
    // The Advent book (plan 17, 2.15) opens over the 🌞 popup from its 🧩 line.
    if (input === 'advent' && overlay === 'daily') return { do: 'openAdvent', pause: false };
    // The 🎅 picker (plan 17, 1b.2e) opens over the 🌞 popup from its title 🎅, and only there.
    if (input === 'santapick' && overlay === 'daily') return { do: 'openSantaPicker', pause: false };
    // A version line: What's new opens over About, How to play and Settings, the three that have one (T15).
    if (input === 'changelog' && VERSION_LINE_OVERLAYS.includes(overlay)) return { do: 'openChangelog', pause: false };
    return { do: 'ignore' };
  }

  // The level-break shop: the 💰 opens it in a break; while it is open a tap (outside the panel,
  // or with no pointer), Esc or the pause key close it and never continue the level. Overlays
  // still open over it (the rows below, pause false since the state is 'paused').
  if (input === 'shop') {
    return state === 'paused' && breaking && !shop ? { do: 'openShop' } : { do: 'ignore' };
  }
  // The 📚 quiz (plan 21): only in an education run's level break, never over the open shop.
  if (input === 'quiz') {
    return state === 'paused' && breaking && education && !shop ? { do: 'openQuiz' } : { do: 'ignore' };
  }
  if (shop && state === 'paused' && (input === 'tap' || input === 'esc' || input === 'pause')) {
    return { do: 'closeShop', armResumeLockout: true };
  }

  const live = state === 'playing' || state === 'respawn'; // a respawning half pauses like a playing one
  if (input === 'pause' || input === 'esc') {
    if (live) return { do: 'pause' };
    if (state === 'paused') return { do: 'resume' };
    return { do: 'ignore' };
  }
  if (input === 'settings') return { do: 'openSettings', pause: live };
  if (input === 'info') return { do: 'openAbout', pause: live };
  if (input === 'howto') return { do: 'openHowTo', pause: live };
  // The 🌞 popup starts a run, so it opens from the ready screen only.
  if (input === 'daily') return state === 'ready' ? { do: 'openDaily', pause: false } : { do: 'ignore' };
  // The Advent book (plan 17, 2.15): from the home screen's Advent button (or the save panel), never mid-run.
  if (input === 'advent') return state === 'ready' ? { do: 'openAdvent', pause: false } : { do: 'ignore' };
  // 💪 Trials (plan 33): from the home screen's 💪, ready screen only (its Play starts a run).
  if (input === 'trials') return state === 'ready' ? { do: 'openTrials', pause: false } : { do: 'ignore' };
  if (input === 'changelog') return { do: 'openChangelog', pause: live };
  if (input === 'lang') return { do: 'openLanguage', pause: live };
  if (input === 'feedback') return { do: 'openFeedback', pause: live };
  if (input === 'leaderboard') return { do: 'openLeaderboard', pause: live };
  if (input === 'stats') return { do: 'openStats', pause: live };
  if (input === 'tap') {
    if (state === 'playing') return { do: 'flap' };
    if (state === 'paused') return resumeLocked ? { do: 'ignore' } : { do: 'resume' };
    if (state === 'ready') return { do: 'start' };
    if (state === 'dead') return { do: 'retry' };
  }
  return { do: 'ignore' };
}

/**
 * Map a gamepad button index to a pad action through the configured layout
 * (TUNING.gamepad). Unmapped buttons are null.
 *
 * @returns {'select'|'back'|'mute'|'power'|'pause'|'nav:up'|'nav:down'|'nav:left'|'nav:right'|null}
 */
export function padAction(index, t) {
  const g = t.gamepad;
  if (index === g.select) return 'select';
  if (index === g.back) return 'back';
  if (index === g.mute) return 'mute';
  if (index === g.power) return 'power';
  if (index === g.pause) return 'pause';
  if (index === g.up) return 'nav:up';
  if (index === g.down) return 'nav:down';
  if (index === g.left) return 'nav:left';
  if (index === g.right) return 'nav:right';
  return null;
}

/**
 * A stick deflection (x, y in −1..1, y positive = down) as a nav action: null
 * inside the deadzone, else the larger axis wins.
 */
export function stickNav(x, y, t) {
  const dz = t.gamepad.stickDeadzone;
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  if (ax < dz && ay < dz) return null;
  if (ax >= ay) return x < 0 ? 'nav:left' : 'nav:right';
  return y < 0 ? 'nav:up' : 'nav:down';
}

/**
 * Next focus index in a one-dimensional list: up / left step back, down / right
 * step forward, wrapping. −1 when there is nothing to focus; from −1 (nothing
 * focused) forward lands on 0 and back on the last item.
 */
export function focusStep(index, count, dir) {
  if (count <= 0) return -1;
  const back = dir === 'up' || dir === 'left';
  const from = index < 0 || index >= count ? (back ? 0 : -1) : index;
  return (from + (back ? -1 : 1) + count) % count;
}

/**
 * Spatial step for the focus ring: among `candidates` ([{ index, rect }], rect = { x, y,
 * width, height }, top-left origin) the one whose centre lies in direction `dir` from
 * `from` (a rect) with the lowest score = distance along the direction + 2 × distance
 * across it, so an item straight ahead beats a nearer diagonal one. A candidate must be
 * at least 1 px beyond the current centre along `dir`. −1 when nothing lies that way
 * (the ring then falls back to the list order, focusStep).
 */
export function focusNearest(from, candidates, dir) {
  if (!from || !Array.isArray(candidates)) return -1;
  const cx = from.x + from.width / 2;
  const cy = from.y + from.height / 2;
  const axis = dir === 'up' || dir === 'down' ? 'y' : 'x';
  const sign = dir === 'up' || dir === 'left' ? -1 : 1;
  let best = -1;
  let bestScore = Infinity;
  for (const c of candidates) {
    const r = c?.rect;
    if (!r) continue;
    const dx = r.x + r.width / 2 - cx;
    const dy = r.y + r.height / 2 - cy;
    const along = (axis === 'y' ? dy : dx) * sign;
    const across = Math.abs(axis === 'y' ? dx : dy);
    if (along < 1) continue;
    const score = along + 2 * across;
    if (score < bestScore) {
      bestScore = score;
      best = c.index;
    }
  }
  return best;
}

/** The focus ring rectangle: the button's bounds grown by ringPad on every side. */
export function focusRingLayout(bounds, t) {
  const pad = t.focus.ringPad;
  return {
    x: bounds.x - pad,
    y: bounds.y - pad,
    width: bounds.width + 2 * pad,
    height: bounds.height + 2 * pad,
    radius: t.focus.ringRadius,
  };
}

/**
 * Decide what a gamepad action does, given which scene is on top. The pad
 * never invents a new game action: 'tap' / 'pause' / 'resume' / 'mute' hand
 * over to chromeIntent through Play.handleChrome, 'retry' is Over's tap, and
 * 'activate' presses whatever the focus ring is on. Phaser-free, like
 * chromeIntent. The level-break shop needs no rows here: A (tap / activate),
 * B (resume) and Menu (pause) reach chromeIntent's shop rows through Play, and
 * RT (power) toggles the shop in a break (Play.activatePower).
 *
 * @param {string|null} action from padAction / stickNav
 * @param {'ready'|'playing'|'paused'|'respawn'|'dead'} state Play's state ('respawn' pauses like 'playing')
 * @param {'play'|'over'|'overlay'} top the scene the ring belongs to
 * @param {boolean} ringShown the top scene's focus ring is visible
 * @param {boolean} savePanelOpen the DOM save panel is up (the pad cannot type)
 * @param {boolean} tournamentPanelOpen the DOM tournament panel is up: it walks its own
 *   buttons, so nav, A and B go to it ({ do: 'panel', action }), Y still mutes, the rest waits
 * @returns {{ do: string, dir?: string, action?: string }}
 */
export function padIntent({ action, state, top = 'play', ringShown = false, savePanelOpen = false, tournamentPanelOpen = false }) {
  if (savePanelOpen || !action) return { do: 'ignore' };
  if (action === 'mute') return { do: 'mute' };
  if (tournamentPanelOpen) return action === 'select' || action === 'back' || action.startsWith('nav:') ? { do: 'panel', action } : { do: 'ignore' };
  if (action.startsWith('nav:')) {
    const dir = action.slice(4);
    if (top === 'play' && (state === 'playing' || state === 'respawn')) return { do: 'pauseAndFocus', dir };
    return { do: 'move', dir };
  }
  if (top === 'versus') {
    // The join or result screen of a two-player match: A claims a slot / presses Continue
    // (or the ringed button), B backs out (or hides the ring); the run buttons do nothing.
    if (action === 'select') return { do: ringShown ? 'activate' : 'versusSelect' };
    if (action === 'back') return { do: ringShown ? 'hideRing' : 'versusBack' };
    return { do: 'ignore' };
  }
  if (action === 'select') {
    if (ringShown) return { do: 'activate' };
    if (top === 'over') return { do: 'retry' };
    if (top === 'play') return { do: 'tap' };
    return { do: 'ignore' };
  }
  if (action === 'back') {
    if (top === 'overlay') return { do: 'closeTop' };
    if (top === 'play' && state === 'paused') return { do: 'resume' };
    if (ringShown) return { do: 'hideRing' };
    return { do: 'ignore' };
  }
  if (action === 'pause') return { do: top === 'play' ? 'pause' : 'ignore' };
  if (action === 'power') return { do: top === 'play' ? 'power' : 'ignore' };
  return { do: 'ignore' };
}

export function vibrate(navigatorLike, pattern) {
  if (typeof navigatorLike?.vibrate !== 'function') return false;
  try {
    navigatorLike.vibrate(pattern);
    return true;
  } catch {
    return false;
  }
}

// --- Test mode (session-only sandbox; its runs never save) ---------------------

/**
 * True when `raw` is a test-mode trigger: `words` is one word or a list of them
 * (TEST_MODE.words), compared trimmed and case-insensitively. Empty or
 * non-string entries never match.
 */
export function isTestWord(raw, words) {
  if (typeof raw !== 'string') return false;
  const typed = raw.trim().toLowerCase();
  if (typed === '') return false;
  const list = Array.isArray(words) ? words : [words];
  return list.some((w) => typeof w === 'string' && w.trim() !== '' && typed === w.trim().toLowerCase());
}

/**
 * Where a test run starting on `level` begins: the level clamped to
 * 1..levels.lastLevel (non-numbers → 1), the pairs before it as already spawned
 * and passed, and a "par" score of one point per such pair, so the score-gated
 * pickups (items.startScore) and beans (beans.startScore) behave as they would
 * in a real run that got this far. beanSpawned is true once that score is past
 * beans.guaranteeScore, so the first-bean guarantee does not fire on pair 1.
 */
export function testRunStart(level, t) {
  const n = Number.isFinite(level) ? Math.min(Math.max(1, Math.round(level)), t.levels.lastLevel) : 1;
  const pipes = levelEnd(n - 1, t);
  return { level: n, pipes, score: pipes, beanSpawned: pipes >= t.beans.guaranteeScore };
}

// ---------------------------------------------------------------------------
// Daily Dump (🌞): the day, its course seed and its level. The day is the UTC date, so every
// player shares it; db/schema.sql repeats fnv1a32 and dailyLevel in SQL to check a posted level.

/** The UTC day of `date` as 'YYYY-MM-DD' (the Daily Dump's day: one course, one attempt). */
export function utcDayKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

/** True for a 'YYYY-MM-DD' string that names a real calendar day. */
export function isDayKey(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && utcDayKey(d) === s;
}

/** `day` ('YYYY-MM-DD') moved by `step` whole days. */
export function shiftDayKey(day, step) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + step);
  return utcDayKey(d);
}

/**
 * The decorations' clock (plan 17, 1.6): the real time, or in test mode the Pretend date at the real
 * time of day. `reg` is the game registry (anything with get), shared by every scene, so every scene
 * reads the same day; 'testPretendDay' lives there for the session and counts only while 'testMode' is on.
 * Only decorations read it in Stage 1: the Daily Dump's day, course, level and posts keep utcDayKey().
 */
export function dailyNow(reg, now = new Date()) {
  const pretend = reg?.get?.('testMode') ? reg.get('testPretendDay') : null;
  if (!isDayKey(pretend)) return now;
  return new Date(now.getTime() + Date.parse(`${pretend}T00:00:00Z`) - Date.parse(`${utcDayKey(now)}T00:00:00Z`));
}

/** The day of dailyNow as 'YYYY-MM-DD'. */
export function dailyDay(reg, now = new Date()) {
  return utcDayKey(dailyNow(reg, now));
}

/** The Pretend date after a ◀ / ▶ step from the day shown: null (the real date again) when it lands on today. */
export function nextPretendDay(reg, step, now = new Date()) {
  const next = shiftDayKey(dailyDay(reg, now), step);
  return next === utcDayKey(now) ? null : next;
}

/** The Daily Dump's glyph outside the season. */
export const SUN = '\u{1F31E}';

/** Christmas (plan 17): does `day` ('YYYY-MM-DD', from dailyDay) fall in the season (all of December by default)? */
export function adventSeason(day, t) {
  if (!isDayKey(day)) return false;
  const month = Number(day.slice(5, 7));
  const date = Number(day.slice(8, 10));
  return month === t.advent.seasonMonth && date <= t.advent.seasonLastDay;
}

/**
 * Christmas skins (plan 17, 1.10) in force on `day`: `art`'s twin map, fart frames and files (src/advent.js ADVENT_ART)
 * while the season holds, nothing off season. Decoration only: it changes textures, never a hitbox or a rule.
 */
export function seasonalSkin(day, t, art) {
  if (!adventSeason(day, t)) return { twins: {}, fartFrames: [], snowCap: null, files: {} };
  return { twins: art.twins, fartFrames: art.fartFrames, snowCap: art.snowCap, files: art.files };
}

/**
 * The texture to show for a stock key under `skin`: its twin once `has(twin)` (the file has loaded), else the
 * stock key itself. 'poop-fart' shows fartFrames[fartFrame] in turn (the hat in the wind).
 */
export function twinKey(stock, skin, fartFrame = 0, has = () => true) {
  const frames = skin.fartFrames;
  const twin = stock === 'poop-fart' && frames.length ? frames[fartFrame % frames.length] : skin.twins[stock];
  return twin && has(twin) ? twin : stock;
}

/**
 * A stock icon's texture under `skin` (Stage 1c, T12: the December art at the HUD, the bean button, Over and the share
 * card, How to play, the shop): `key` its twin once loaded, else the stock; `mul` the twin's frame width over the
 * stock's, so a box sized for the stock draws the item itself at its usual size (the holly bean's leaves stick out).
 */
export function seasonIcon(stock, skin, has, width) {
  const key = twinKey(stock, skin, 0, has);
  return { key, mul: key === stock ? 1 : width(key) / width(stock) };
}

// Advent pieces (plan 17, 2.6). `found` is the found-day store's map { piece: 'YYYY-MM-DD' } (createAdventStore).

/** The highest piece out on `day` (piece k on k Dec): 0 off season, else the date, at most advent.piece.count. */
export function adventReleased(day, t) {
  if (!adventSeason(day, t)) return 0;
  return Math.min(Number(day.slice(8, 10)), t.advent.piece.count);
}

/** The pieces out on `day` that `found` lacks, in order (the backlog a run's piece is rolled from). */
export function adventBacklog(found, day, t) {
  const out = [];
  for (let k = 1; k <= adventReleased(day, t); k += 1) if (!found?.[k]) out.push(k);
  return out;
}

/**
 * A run's piece from `backlog`, drawn with `rng` (per attempt, never the shared course): the day's own piece
 * (piece k on k Dec) weighs advent.piece.todayWeight, every other piece 1. Null for an empty backlog.
 */
export function rollAdventTarget(backlog, day, rng, t) {
  if (!backlog?.length) return null;
  const today = Number(String(day).slice(8, 10));
  const weights = backlog.map((k) => (k === today ? t.advent.piece.todayWeight : 1));
  let r = rng() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < backlog.length; i += 1) {
    r -= weights[i];
    if (r < 0) return backlog[i];
  }
  return backlog[backlog.length - 1];
}

/**
 * The chance the run's piece is offered at pair `pair` (counted from the run's first) if it has not been yet
 * (Michael, 27 Nov): none before minPair (the slot after pipe 5), then startChance there, stepChance more for each
 * later pair and missChance more for each of the day's runs that ended without it; capped at 1. No guarantee pair.
 */
export function adventPairChance(pair, misses, t) {
  const p = t.advent.piece;
  if (pair < p.minPair) return 0;
  return Math.min(1, p.startChance + Math.max(0, misses) * p.missChance + (pair - p.minPair) * p.stepChance);
}

/**
 * The chance a Daily run holds a gift at all (plan 57, D4; Michael, 29 Nov): runChance, plus runMissChance for each
 * of the day's runs that ended without it (a run past missMinPipes pipes), capped at 1. A run that holds one shows it
 * from adventPairChance's pipe odds.
 */
export function adventRunChance(misses, t) {
  const p = t.advent.piece;
  return Math.min(1, p.runChance + Math.max(0, misses) * p.runMissChance);
}

/**
 * The sure 1 December roll (plan 57, D5; Michael, 29 Nov): on 1 Dec of any season the run's piece shows from pair
 * advent.piece.firstDayPair, past the run gate and the pipe odds, at the plainest Quality ({ pair, keep: 1, sure: true },
 * so a sure run that ends without it leaves the clock's s alone, adventClockHidden). Null on any other day, where the
 * run rolls adventSpawnRoll. Play skips the pair draw's rng() call on a sure day (the piece draw stays).
 */
export function adventSureRoll(day, t) {
  if (!adventSeason(day, t) || day.slice(8, 10) !== '01') return null;
  return { pair: t.advent.piece.firstDayPair, keep: 1, sure: true };
}

/**
 * The pair from which a run's piece may show: one draw at the run's start from the run gate and adventPairChance's
 * rising odds (the first pair whose running chance of an offer passes the draw), so a run makes one rng() call.
 * Infinity when the run holds no gift (adventSpawnHere never fires). The chance reaches 1 within
 * (1 - startChance) / stepChance pairs, so the walk always ends.
 */
export function adventSpawnPair(misses, rng, t) {
  return adventSpawnRoll(misses, rng, t).pair;
}

/**
 * adventSpawnPair's draw with its rest kept (1c.Q, plan 54): { pair, keep: 1 − u }. The run gate g is folded into
 * the one draw (plan 57, D4): u ≥ g holds no gift (pair Infinity, keep ≤ 1 − g); else the piece shows from the first
 * pair k with u < g × (1 − none_k), none_k the pipe odds' chance of no offer through k. `keep` lies between the
 * chance the piece stays hidden through `pair` and through the pair before (adventHidden), so it is the piece's
 * Quality factor for its run: scored from the roll, never from the pair it showed at, a busy slot or a storm cannot move it.
 */
export function adventSpawnRoll(misses, rng, t) {
  const u = rng();
  const g = adventRunChance(misses, t);
  if (u >= g) return { pair: Infinity, keep: 1 - u };
  let none = 1;
  for (let pair = t.advent.piece.minPair; ; pair += 1) {
    const c = adventPairChance(pair, misses, t);
    none *= 1 - c;
    if (u < g * (1 - none) || c >= 1) return { pair, keep: 1 - u };
  }
}

/**
 * The chance a run's piece stays hidden through pair `reach` (from the run's first) at `misses`: 1 − g × (1 − none),
 * with the run gate g and none the pipe odds' chance of no offer through `reach`. 1 before minPair; the walk stops
 * where the odds reach 1, so an Infinity reach ends (at 1 − g).
 */
export function adventHidden(reach, misses, t) {
  let none = 1;
  for (let pair = t.advent.piece.minPair; pair <= reach; pair += 1) {
    const c = adventPairChance(pair, misses, t);
    none *= 1 - c;
    if (c >= 1) break;
  }
  return 1 - adventRunChance(misses, t) * (1 - none);
}

// Piece Quality, recording only (plan 17, 1c.Q; plan 54 draws it; Michael's Q1: pure odds, no per-run cap). Per device
// and UTC day a clock: s, the chance the run's piece would still be hidden after the day's runs so far; held, the score
// frozen the first time a piece shows ({ q, run, pipes, today }), so skipping a piece never improves it; runs and pipes,
// the hidden runs and the pairs they spawned (for plan 54's card). Lower is rarer. Private: made on the device, unchecked.

/** A fresh clock (a day's first run, or after a catch). */
export function adventClock() {
  return { s: 1, held: null, runs: 0, pipes: 0 };
}

/** A share (0 to 1) as the stored Quality score, an integer 0 to 10000; anything but a number reads as the plainest. */
export function adventQualityScore(x) {
  const v = typeof x === 'number' && !Number.isNaN(x) ? x : 1;
  return Math.round(Math.min(1, Math.max(0, v)) * 10000);
}

/**
 * The star an owned piece wears in the Advent book (plan 54; Michael's Q3, Q4, Q7): 'poor' for a piece found after its
 * day (whatever it holds), 'gold' for an on-day piece with no valid score on this device ({ q } an integer 0 to 10000),
 * else a Quality tier 0 (Common) to 4 (Legendary): the number of TUNING.advent.quality.cuts the score is at or under.
 */
export function adventQualityLook(entry, onDay, t) {
  if (!onDay) return 'poor';
  const q = entry?.q;
  if (!Number.isInteger(q) || q < 0 || q > 10000) return 'gold';
  return t.advent.quality.cuts.filter((c) => q <= c).length;
}

/** The Advent tiers as player_stats.advent names them (plan 73): Poor, then Common (tier 0) to Legendary (tier 4). */
export const ADVENT_TIERS = ['poor', 'common', 'uncommon', 'rare', 'epic', 'legendary'];

/**
 * A piece's points on the 🧩 board (plan 73, D1) from its look (adventQualityLook): TUNING.advent.quality.points, Poor's
 * for 'poor', Common's for 'gold' (an on-day piece with no score), else its tier's; 0 for anything else. The server's
 * mirror is advent_points(advent_tier(...)) in db/schema.sql.
 */
export function adventPiecePoints(look, t) {
  const p = t.advent.quality.points;
  if (look === 'poor') return p.poor;
  if (look === 'gold') return p.tiers[0];
  return Number.isInteger(look) && look >= 0 && look < p.tiers.length ? p.tiers[look] : 0;
}

/**
 * A book's pieces (adventBookPieces) counted by tier (plan 73, D7): { pieces, points, tiers: { poor, common, uncommon,
 * rare, epic, legendary } }, gold as Common, as player_stats.advent counts them. Junk looks are skipped.
 */
export function adventTierCounts(pieces, t) {
  const tiers = Object.fromEntries(ADVENT_TIERS.map((k) => [k, 0]));
  let n = 0;
  let points = 0;
  for (const p of Array.isArray(pieces) ? pieces : []) {
    const look = p?.look;
    const key = look === 'poor' ? 'poor' : look === 'gold' ? 'common' : Number.isInteger(look) && look >= 0 ? ADVENT_TIERS[look + 1] : undefined;
    if (!key) continue;
    tiers[key] += 1;
    n += 1;
    points += adventPiecePoints(look, t);
  }
  return { pieces: n, points, tiers };
}

/**
 * How a look draws (plan 54, 2.2): { color, discR, rings } with rings the radii of its rings in its color (ring k at the
 * disc's rim, less half the ring's width, plus (k - 1) x ring.step) and discR grown to hold the outermost.
 */
export function adventStarLook(look, t) {
  const Q = t.advent.quality;
  const base = t.advent.book.starR + Q.disc.pad;
  const tier = Number.isInteger(look) ? look : null;
  const color = look === 'poor' ? Q.poor : tier === null ? Q.gold : Q.colors[tier];
  const n = tier === null ? 0 : Q.rings[tier];
  const rings = Array.from({ length: n }, (_, k) => base - Q.ring.width / 2 + k * Q.ring.step);
  return { color, discR: base + Math.max(0, n - 1) * Q.ring.step, rings };
}

/**
 * The tap-a-piece card (plan 54, Stage 4; Michael's Q6, Q14 b): piece `piece` with its `look` (adventQualityLook), its
 * store `entry` ({ q, run, pipes } or none), the day it was `found` and `share` (fetchAdventShare's { atOrRarer, of }
 * or null), in `locale`: { title (the tier's WoW name, Poor or Gold), color (its star's), lines }: the day found (a
 * Poor piece's later day, with its own), then for a tier its run and pipes that day (when whole) and the share line
 * (when at least quality.shareMin scored finds; never below 1 %), for gold that its wait was not recorded here.
 * zh-Hans lines carry their own breaks (Phaser wraps Chinese anywhere). Null for a junk piece or day.
 */
export function adventPieceCard(piece, look, entry, found, share, tune, locale) {
  if (!Number.isInteger(piece) || piece < 1 || piece > tune.advent.piece.count || !isDayKey(found)) return null;
  const Q = tune.advent.quality;
  const tier = Number.isInteger(look) ? look : null;
  const key = look === 'poor' ? 'adventTierPoor' : tier === null ? 'adventTierGold' : `adventTier${tier}`;
  const lines = [];
  const date = Number(found.slice(8, 10));
  if (look === 'poor') lines.push(t(locale, 'adventCardLate').replace('{f}', String(date)).replace('{d}', String(piece)));
  else lines.push(t(locale, 'adventCardOnDay').replace('{d}', String(date)));
  if (look === 'gold' || tier === null) {
    if (look !== 'poor') lines.push(t(locale, 'adventCardGold'));
  } else {
    const { run, pipes } = entry ?? {};
    if (Number.isInteger(run) && run >= 1 && Number.isInteger(pipes) && pipes >= 0) {
      lines.push(t(locale, pipes === 1 ? 'adventCardRunOne' : 'adventCardRun').replace('{run}', String(run)).replace('{pipes}', String(pipes)));
    }
    const { atOrRarer: a, of } = share ?? {};
    if (Number.isInteger(a) && Number.isInteger(of) && a >= 1 && a <= of && of >= Q.shareMin) {
      lines.push(t(locale, 'adventCardShare').replace('{n}', String(Math.max(1, Math.round((100 * a) / of)))));
    }
  }
  return { title: t(locale, key), color: adventStarLook(look, tune).color, lines };
}

/**
 * A run's piece showed at `pair` (from the run's first), its roll's `keep` (adventSpawnRoll); `today`: the day's own
 * piece. The clock's first showing freezes held = s × keep, with this run's number on the clock and the pairs spawned
 * before the one it showed at; a later showing only marks today's piece as shown (adventClockCaught).
 */
export function adventClockShown(clock, { keep, pair, today }) {
  const h = clock.held;
  if (h) return today && !h.today ? { ...clock, held: { ...h, today: true } } : clock;
  return { ...clock, held: { q: adventQualityScore(clock.s * keep), run: clock.runs + 1, pipes: clock.pipes + Math.max(0, pair - 1), today: Boolean(today) } };
}

/**
 * A run ended and its piece never showed: s times the chance it stays hidden through `reach` (the last pair the run
 * spawned, from its first) at `misses` (the day's, at the run's start). A `sure` run (1 Dec, adventSureRoll) leaves s
 * as it is, since its piece was certain; its run and pipes count as any other's. Nothing once a score is held. A run
 * whose piece showed and was not caught calls nothing (plan 54's step 4).
 */
export function adventClockHidden(clock, { reach, misses, sure = false }, t) {
  if (clock.held) return clock;
  return { ...clock, s: sure ? clock.s : clock.s * adventHidden(reach, misses, t), runs: clock.runs + 1, pipes: clock.pipes + Math.max(0, reach) };
}

/**
 * A piece caught: { quality, clock }. The day's own piece (`today`) takes held's { q, run, pipes } and the clock
 * restarts. A catch-up piece takes none (it is late) and restarts the clock too, so today's piece gets a fresh roll;
 * but once today's piece has shown on it the clock is kept, else skipping it and catching a catch-up piece would re-roll it.
 */
export function adventClockCaught(clock, { today }) {
  const h = clock.held;
  if (today) return { quality: h ? { q: h.q, run: h.run, pipes: h.pipes } : null, clock: adventClock() };
  return { quality: null, clock: h?.today ? clock : adventClock() };
}

/**
 * Does the run's piece `advent` ({ startN, pair, spawned, found }) show at pair `n`? Once a run, from its
 * pair on, only in a band slot nothing else took (`slotTaken`), and only once its texture has loaded (`ready`).
 */
export function adventSpawnHere(advent, n, slotTaken, ready) {
  return Boolean(advent && !advent.spawned && !advent.found && ready && !slotTaken && n - advent.startN >= advent.pair);
}

// Snow storms (plan 17, 2.7): December Daily runs and, since T16, every match (runStorms). The pairs are the shared
// course's (pipesSpawned), so every run of a day, both halves of a match and both devices of a race meet the same
// storms; Play walks them in spawn order (stormStartsHere) and keeps the starts.

/**
 * Does a run storm? (plan 17, 2.7; T16, Michael 27 Nov) A Daily on a December day; a match (Versus, a tournament race,
 * an online race) whose day, fixed when it was made (createMatch), is in December, while advent.storm.matches is on.
 * Singleplayer (until 2027), education runs, test mode's plain runs and off season stay calm.
 */
export function runStorms({ dailyDay = null, matchDay = null } = {}, t) {
  if (dailyDay != null) return adventSeason(dailyDay, t);
  return matchDay != null && Boolean(t.advent.storm.matches) && adventSeason(matchDay, t);
}

/**
 * Does pair `n` start a storm? Its course draw under advent.storm.chance, firstPair pairs or more into the run (from
 * `startN`), pairs + gapPairs or more after the last start. In a match (`levels`: its level table, Play.tune; a Daily
 * never leaves its level and passes none) firstPair counts from level fromLevel's start, so levels 1 and 2 stay calm
 * (1c.S1 (3)), and the storm, its banner included, stays inside one level: not on a level's first pair (the banner
 * would show before the line) nor in its last linePairs pairs (it would blow across the line, 1c.S1 (5)).
 */
export function stormStartsHere(draw, n, lastStart, startN, t, levels = null) {
  const s = t.advent.storm;
  if (typeof draw !== 'number' || draw >= s.chance) return false;
  if (lastStart !== null && n - lastStart < s.pairs + s.gapPairs) return false;
  if (!levels) return n - startN >= s.firstPair;
  if (n - Math.max(startN, levelEnd(s.fromLevel - 1, levels)) < s.firstPair) return false;
  const { startPipe, endPipe } = levelFor(n - 1, levels); // pair n is flown at n − 1 pairs passed
  return n >= startPipe + 2 && n <= endPipe - s.linePairs;
}

/**
 * The storm at `passed` pairs flown (Play.pipesPassed) for storm `starts`: { phase: 'banner' (one pair before the
 * storm's first pair: passed = start − 2), 'storm' (while its pairs come: passed in [start − 1, start − 1 + pairs)),
 * or null, start }.
 */
export function stormPhase(passed, starts, t) {
  const p = t.advent.storm.pairs;
  for (const n of starts) {
    if (passed >= n - 1 && passed < n - 1 + p) return { phase: 'storm', start: n };
    if (passed === n - 2) return { phase: 'banner', start: n };
  }
  return { phase: null, start: null };
}

/**
 * Is pair `n`'s band slot flown inside a storm? (No Advent piece shows there.) A band item rides half a spacing after
 * its pair, so pair n's slot is flown at n pairs passed: inside storm s for n in [s − 1, s − 1 + pairs), as stormPhase.
 */
export function stormCovers(starts, n, t) {
  return starts.some((s) => n >= s - 1 && n < s - 1 + t.advent.storm.pairs);
}

/** The flap's share at storm level 0 (calm) to 1 (full): 1 down to advent.storm.flapMul, linearly. */
export function stormFlapMul(level, t) {
  return 1 + (t.advent.storm.flapMul - 1) * level;
}

/** The scroll's share at storm level 0 to 1: 1 up to advent.storm.scrollMul, linearly. */
export function stormScrollMul(level, t) {
  return 1 + (t.advent.storm.scrollMul - 1) * level;
}

/**
 * px/s of wind on the snow at storm level 0 to 1, `tSec` into the storm: a headwind, right to left (negative), at the
 * storm flakes' mean fall over tan(angleDeg) (about 20° below the horizontal, 1c.6), times 1 + gust × a wobble of two
 * sines in [−1, 1], so the gusts never turn it back.
 */
export function stormWind(level, tSec, t) {
  if (!level) return 0;
  const s = t.advent.storm;
  const mean = (((t.advent.snow.minSpeed + t.advent.snow.maxSpeed) / 2) * s.fallMul) / Math.tan((s.angleDeg * Math.PI) / 180);
  const wobble = s.gustWaves.reduce((sum, w) => sum + w.share * Math.sin((2 * Math.PI * tSec) / w.periodS + w.phase), 0);
  return -level * mean * (1 + s.gust * wobble);
}

/**
 * px/s of wind on the snow `elapsedMs` into a fart of `durationMs` (null: none): right to left at advent.storm.fartWind
 * (a super fart's superWind, 1c.6), eased in and out over fartRampMs.
 */
export function fartWind(elapsedMs, durationMs, t, superFart = false) {
  if (typeof elapsedMs !== 'number' || !(durationMs > 0) || elapsedMs <= 0 || elapsedMs >= durationMs) return 0;
  const s = t.advent.storm;
  return -(superFart ? s.superWind : s.fartWind) * Math.min(1, elapsedMs / s.fartRampMs, (durationMs - elapsedMs) / s.fartRampMs);
}

/**
 * advent.storm.swirls whirl centres in `area` from `rng` (decoration: Math.random in the game), each at least
 * 2 × swirlR from the others (two that overlap, one turning each way, cancel out: Gate A, 26 Nov), turning
 * counter-clockwise (dir 1) and clockwise (dir −1) in turn, with swirlPull (0 since plan 57: no sink): [{ x, y, R, S, pull, dir }].
 */
export function swirlCentres(rng, area, t) {
  const s = t.advent.storm;
  const m = s.swirlMargin;
  const box = { x0: area.x + m.x, x1: area.x + area.width - m.x, y0: area.y + m.top, y1: area.y + area.height - m.bottom };
  const out = [];
  for (let tries = 0; out.length < s.swirls && tries < 400; tries += 1) {
    const c = { x: box.x0 + rng() * (box.x1 - box.x0), y: box.y0 + rng() * (box.y1 - box.y0) };
    if (out.every((o) => Math.hypot(o.x - c.x, o.y - c.y) >= 2 * s.swirlR) || tries >= 399) out.push({ ...c, R: s.swirlR, S: s.swirlS, pull: s.swirlPull, dir: out.length % 2 ? -1 : 1 });
  }
  return out;
}

/**
 * A season's tree from its pieces (S1, Michael 26 Nov; db/schema.sql advent_award's mirror): 'decorated' (🎄) for
 * all `count` pieces with the last found by Christmas Eve (late finds count), 'plain' (🌲) with the last after,
 * else null. Only the season's own days count. The 🎄 / 🌲 badges read it (Play.adventTrees, 2.6b).
 */
export function adventAward(found, season, t) {
  const count = t.advent.piece.count;
  const days = [];
  for (let k = 1; k <= count; k += 1) if (isDayKey(found?.[k]) && found[k].startsWith(`${season}-`)) days.push(found[k]);
  if (days.length < count) return null;
  const eve = `${season}-${String(t.advent.seasonMonth).padStart(2, '0')}-${String(count).padStart(2, '0')}`;
  return days.sort().at(-1) <= eve ? 'decorated' : 'plain';
}

/**
 * The 🧩 line's state on `day`: { n (pieces found), tree }. tree (S1, Michael 26 Nov: 🎄 for all 24 by the end of
 * 24 Dec, late finds included, else 🌲 for all 24 by 31 Dec): 'decorated' / 'plain' once all are found, by the
 * last one's day; before that, through 24 Dec, 'onTrack' with nothing left to catch up, else null; 'plainOpen' after.
 */
export function adventStatus(found, day, t) {
  const count = t.advent.piece.count;
  const days = [];
  for (let k = 1; k <= count; k += 1) if (isDayKey(found?.[k])) days.push(found[k]);
  const n = days.length;
  const eve = `${String(day).slice(0, 4)}-${String(t.advent.seasonMonth).padStart(2, '0')}-${String(count).padStart(2, '0')}`;
  if (n === count) return { n, tree: adventAward(found, Number(String(day).slice(0, 4)), t) ?? (days.sort().at(-1) <= eve ? 'decorated' : 'plain') };
  if (!adventSeason(day, t)) return { n, tree: null };
  if (day <= eve) return { n, tree: adventBacklog(found, day, t).length === 0 ? 'onTrack' : null };
  return { n, tree: 'plainOpen' };
}

/** A season's tree as its glyph (2.16: the 🧩 board's rows, the save panel's Advent button): 🎄 decorated, 🌲 plain, else ''. */
export function adventTreeGlyph(award) {
  return award === 'decorated' ? '\u{1F384}' : award === 'plain' ? '\u{1F332}' : '';
}

/**
 * The Advent book's layout (plan 17, 2.15; Gate A sheet 5) on a `width` x `height` field: the panel centred, the ✕ in its
 * top-right corner, "N of 24 found" above the grid, and the 24 slots (top-left corners, reading order) of `slot` px
 * (a cell at spriteDisplayScale) with no gaps, so the full set reads as one picture; `centre` is the grid's. `frame` is
 * a piece's drawn frame (plan 56: the cell plus padPx on every side, where its jigsaw tabs reach), centred on its slot.
 */
export function adventBookLayout(width, height, t) {
  const b = t.advent.book;
  const p = t.advent.puzzle;
  const cx = width / 2;
  const cy = height / 2;
  const slot = p.cellPx * t.spriteDisplayScale;
  const frame = (p.cellPx + 2 * p.padPx) * t.spriteDisplayScale;
  const left = cx - (p.cols * slot) / 2;
  const top = cy + b.gridDy;
  const slots = Array.from({ length: p.cols * p.rows }, (_, c) => ({ x: left + slot * (c % p.cols), y: top + slot * Math.floor(c / p.cols) }));
  return {
    panel: { x: cx, y: cy, width: b.width, height: b.height },
    close: { x: cx + b.width / 2 - 44, y: cy - b.height / 2 + 44 },
    help: { x: cx - b.width / 2 + 44, y: cy - b.height / 2 + 44 }, // the (?) mirrors the ✕ (1c.7, T8)
    count: { x: cx, y: cy + b.countDy },
    toggle: starsToggle(cx + b.width / 2 - 44, cy - b.height / 2 + 44, cx + b.countHalfW, b),
    slot,
    frame,
    slots,
    centre: { x: cx, y: top + (p.rows * slot) / 2 },
  };
}

/**
 * The stars' toggle (plan 54; a pill since Preview C): on the ✕'s row at y, its track toggle.dx left of the ✕ at closeX
 * (never left of what keeps its hit zone right of `minLeft`, the count's allowance), the star toggle.gap left of the
 * track: { x, y, width, height } the hit zone over both, track { x, y, width, height }, emojiX (the star's centre).
 */
function starsToggle(closeX, y, minLeft, b) {
  const g = b.toggle;
  const lead = g.pad + 2 * g.starR + g.gap; // the zone's left edge to the track's
  const tx = Math.max(closeX - g.dx, minLeft + lead + g.trackW / 2);
  const left = tx - g.trackW / 2 - lead;
  const right = tx + g.trackW / 2 + g.pad;
  return { x: (left + right) / 2, y, width: right - left, height: b.toggleHit, track: { x: tx, y, width: g.trackW, height: g.trackH }, emojiX: tx - g.trackW / 2 - g.gap - g.starR };
}

/**
 * The shade of the locked slot `cell` (plan 56, D6 a, Michael 28 Nov): lockFill and lockFillB in a checkerboard, so two
 * locked neighbours never share a shade and each silhouette reads apart without a stroke (a fill tint cannot draw one).
 */
export function adventLockShade(cell, t) {
  const { cols } = t.advent.puzzle;
  const b = t.advent.book;
  return ((cell % cols) + Math.floor(cell / cols)) % 2 ? b.lockFillB : b.lockFill;
}

/**
 * December's fairy lights (plan 17, 1c.9, T14): the tile sprite's top y, height, one tile's width on screen and its
 * tile scale, from TUNING.advent.lights (the wire's top at wireTop).
 */
export function fairyLightsLayout(fieldW, t) {
  const L = t.advent.lights;
  return { y: L.wireTop - L.wireDy * L.scale, height: L.texH * L.scale, tileW: L.texW * L.scale, tileScale: L.scale };
}

/**
 * December's floor snow (plan 59): where its two tile sprites sit on a field `gameHeight` tall: the tile's top `above`
 * px over the ground strip, its height and repeat in display px, the tile scale, and the blanket's and the puffs' depths.
 */
export function groundSnowLayout(gameHeight, t) {
  const G = t.advent.groundSnow;
  return {
    y: gameHeight - t.groundHeight - G.above,
    height: G.texH * G.scale,
    tileW: G.texW * G.scale,
    tileScale: G.scale,
    backDepth: G.backDepth,
    frontDepth: G.frontDepth,
  };
}

/**
 * The bulbs on screen with the strip scrolled `scrollPx` (display px, as the ceiling): [{ x, y, color, i }], every
 * tile's bulbs that reach the field (within glowPx of it). i names a bulb along the whole strip (its tile counted from
 * the strip's start), so a bulb keeps its twinkle as it scrolls.
 */
export function lightsBulbs(scrollPx, fieldW, t) {
  const L = t.advent.lights;
  const lay = fairyLightsLayout(fieldW, t);
  const base = Math.floor(scrollPx / lay.tileW);
  const off = scrollPx - base * lay.tileW;
  const out = [];
  for (let k = -1; k * lay.tileW - off <= fieldW + L.glowPx; k += 1) {
    L.bulbs.forEach(([bx, by, color], j) => {
      const x = k * lay.tileW + bx * L.scale - off;
      if (x >= -L.glowPx && x <= fieldW + L.glowPx) out.push({ x, y: lay.y + by * L.scale, color, i: (base + k) * L.bulbs.length + j });
    });
  }
  return out;
}

/** Bulb i's glow at `nowMs`, 0 to twinkle.maxAlpha: dark most of the time, brightening on its own clock (period and phase from i). */
export function twinkleAlpha(i, nowMs, t) {
  const tw = t.advent.lights.twinkle;
  const frac = (v) => v - Math.floor(v);
  const period = tw.minMs + frac(Math.abs(i) * 0.6180339887) * (tw.maxMs - tw.minMs);
  const phase = frac(Math.abs(i) * 0.7548776662) * Math.PI * 2;
  const s = Math.max(0, Math.sin((2 * Math.PI * nowMs) / period + phase));
  return tw.maxAlpha * s * s;
}

/**
 * The book's "to go" line after a piece lands (plan 17, 1c.7, T7; Gate A 11e): with `shown` pieces in the book,
 * { key: 'adventToGo', n (left), total, tree: '' }, or at all of them { key: 'adventAllFound', n: 0, total, tree },
 * the tree the set earns (adventAward: 🎄 with the last found by 24 Dec, else 🌲).
 */
export function adventToGo(shown, found, season, t) {
  const total = t.advent.piece.count;
  if (shown < total) return { key: 'adventToGo', n: total - shown, total, tree: '' };
  return { key: 'adventAllFound', n: 0, total, tree: adventAward(found, season, t) === 'plain' ? '\u{1F332}' : '\u{1F384}' };
}

/**
 * The pieces the book draws for `season` from a found-day record ({ piece: day }): [{ piece, cell (order[piece − 1]),
 * onDay (found on its own release day), look (adventQualityLook, from `quality`: the store's { piece: { q, run, pipes } }) }]
 * by piece. Days of other seasons and junk are left out.
 */
export function adventBookPieces(found, season, t, quality = {}) {
  const out = [];
  const month = String(t.advent.seasonMonth).padStart(2, '0');
  for (let k = 1; k <= t.advent.piece.count; k += 1) {
    const day = found?.[k];
    if (!isDayKey(day) || !day.startsWith(`${season}-`)) continue;
    const onDay = day === `${season}-${month}-${String(k).padStart(2, '0')}`;
    out.push({ piece: k, cell: t.advent.puzzle.order[k - 1], onDay, look: adventQualityLook(quality?.[k], onDay, t) });
  }
  return out;
}

/**
 * The season the book shows on `day`: December's own; after it (January to November), last December's while
 * `hasPieces(year)` says this device holds a piece of it (read-only for owners, 2.16); else null (no book).
 */
export function adventBookSeason(day, t, hasPieces) {
  if (adventSeason(day, t)) return Number(day.slice(0, 4));
  const last = Number(String(day).slice(0, 4)) - 1;
  return isDayKey(day) && hasPieces(last) ? last : null;
}

/**
 * December's home lines (plan 17, 1.12 and 1.14): the Happy Bowelidays! image above the title every December day
 * (Michael, 26 Nov; English for every player, since the pun has no Chinese), and under the title "N sleeps till
 * Christmas" on 1–24 Dec and "Merry Christmas!" on the 25th, no line after. { text (or null), image (a texture
 * key) } in season, null off season.
 */
export function countdownLine(day, locale, tune) {
  if (!adventSeason(day, tune)) return null;
  const image = 'bowelidays';
  const date = Number(day.slice(8, 10));
  if (date > 25) return { text: null, image };
  const sleeps = 25 - date;
  if (sleeps === 0) return { text: t(locale, 'countdownChristmas'), image };
  return { text: sleeps === 1 ? t(locale, 'countdownSleep') : t(locale, 'countdownSleeps').replace('{n}', String(sleeps)), image };
}

/** The Daily Dump's glyph on `day`: this visit's 🎅 in the season (the first variant if none is picked yet), else the 🌞. */
export function dailyGlyph(day, santa, t) {
  if (!adventSeason(day, t)) return SUN;
  return santa || t.advent.santas[0];
}

/** dailyGlyph for now: the decorations' day and this visit's pick, both from the game registry ('santa'). */
export function dailyGlyphNow(reg, t, now = new Date()) {
  return dailyGlyph(dailyDay(reg, now), reg?.get?.('santa'), t);
}

/** A 🎅 from `santas`, never `last` (unless it is the only one). `rng` returns [0, 1) (Math.random, never the course RNG). */
export function pickSanta(rng, last, santas) {
  const pool = santas.length > 1 ? santas.filter((s) => s !== last) : santas;
  return pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))];
}

/**
 * The variants this device draws as one glyph: `measure(s)` is the drawn width; a missing skin tone or ZWJ join
 * draws as two glyphs, wider than the plain first variant. Keeps the first variant when nothing passes.
 */
export function supportedSantas(santas, measure) {
  const base = measure(santas[0]);
  if (!(base > 0)) return santas.slice();
  const ok = santas.filter((s) => measure(s) <= base * 1.25);
  return ok.length ? ok : [santas[0]];
}

/**
 * The changing 🎅's pool (plan 17, 1b.2e; Michael 26 Nov): the variants with no skin-tone modifier (U+1F3FB to U+1F3FF),
 * the plain 🎅 🤶 🧑‍🎄 where the device draws them, in order; the first variant when none is plain. The picker offers
 * the whole list (registry 'santas'); this is only what a visit picks from when nothing is saved.
 */
export function plainSantas(santas) {
  const plain = santas.filter((s) => !/[\u{1F3FB}-\u{1F3FF}]/u.test(s));
  return plain.length ? plain : santas.slice(0, 1);
}

/** Milliseconds from `date` to the next 00:00 UTC (the next Daily Dump). */
export function msUntilUtcMidnight(date = new Date()) {
  const next = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1);
  return next - date.getTime();
}

/** A countdown as hh:mm:ss (negative counts as 0). */
export function countdownText(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const two = (n) => String(n).padStart(2, '0');
  return `${two(Math.floor(total / 3600))}:${two(Math.floor(total / 60) % 60)}:${two(total % 60)}`;
}

/**
 * 32-bit FNV-1a over a string's UTF-16 code units (day keys are ASCII). Chosen because it is a few
 * lines in both JS and PL/pgSQL, so the server can recompute a day's level (daily_level).
 */
export function fnv1a32(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** The day's course seed (createCourse with shared: true draws every pair from it). */
export function dailySeed(day) {
  return fnv1a32(`${day}:course`);
}

/**
 * The day's level, daily.minLevel–daily.maxLevel, fixed for the whole run: every 1 December daily.firstAdventLevel (plan
 * 57, D7: the Advent season's first day, the sure gift), else from the day's hash. db/schema.sql's daily_level agrees.
 */
export function dailyLevel(day, t) {
  const { minLevel, maxLevel, firstAdventLevel } = t.daily;
  if (firstAdventLevel != null && String(day).slice(5) === '12-01') return firstAdventLevel;
  return minLevel + (fnv1a32(`${day}:level`) % (maxLevel - minLevel + 1));
}

/**
 * Where a Daily Dump run starts: testRunStart's level and pairs (so the course and its gates read
 * like that level), but a score of 0. The run never leaves this level.
 */
export function dailyRunStart(level, t) {
  return { ...testRunStart(level, t), score: 0 };
}

/** An education run's start level one `step` (±1) from `level`, wrapping within the levels unlocked (1..unlocked; plan 25). */
export function nextEduStartLevel(level, step, unlocked) {
  const top = Math.max(1, Math.floor(unlocked) || 1);
  const cur = Math.min(Math.max(1, Math.round(level) || 1), top);
  return ((((cur - 1 + step) % top) + top) % top) + 1;
}

/**
 * The 📚 popup's keys (plan 26, A2; here since AUD-032, so Node can test them): what one keydown
 * (`down`) or keyup does while ui/eduIntroPanel.js is open. Esc closes on its press. Enter and Space:
 * a held key's repeats, and the release of a key not pressed since the popup opened (the Space that
 * started a run), are swallowed, on a focused button too; otherwise a focused button keeps its own
 * Enter / Space ('native': its choice), and with the card focused Enter presses Play once the click
 * lockout is over (`locked`: !canRestart) while Space does nothing. Every other key passes. `held`:
 * the Enter / Space keys (by code) pressed since the popup opened; a new set comes back. Pure.
 * @returns {{ act: 'close' | 'pass' | 'swallow' | 'native' | 'play', held: Set<string> }}
 */
export function eduIntroKey({ key, code = '', repeat = false, down, held = new Set(), onButton = false, locked = false }) {
  const keys = new Set(held);
  if (key === 'Escape') return { act: down ? 'close' : 'pass', held: keys };
  const enter = key === 'Enter';
  if (!enter && key !== ' ' && code !== 'Space') return { act: 'pass', held: keys };
  const id = code || key;
  if (down) {
    if (repeat) return { act: 'swallow', held: keys };
    keys.add(id);
  } else if (!keys.delete(id)) {
    return { act: 'swallow', held: keys };
  }
  if (onButton) return { act: 'native', held: keys };
  return { act: enter && down && !locked ? 'play' : 'swallow', held: keys };
}

/** The test start level one `step` (±1) from `level`, wrapping within 1..levels.lastLevel. */
export function nextTestLevel(level, step, t) {
  const last = t.levels.lastLevel;
  const cur = testRunStart(level, t).level;
  return ((((cur - 1 + step) % last) + last) % last) + 1;
}

/** Test-mode power-up buttons, left to right: Play.grantTest() draws (mystery-box rewards plus fiber). */
export const TEST_POWERS = ['probiotic', 'fiber', 'postbiotic', 'bean1', 'bean3', 'skip'];

/**
 * Leaderboard overlay geometry around its centre (cx, cy): a 560 × 800 panel; the
 * title and the ✕ along the top; under them the 🏆 · 🌞 · 🏅 tabs (createTabs' box: a
 * track with a glyph at each of `xs` and a pill behind the chosen one, the whole row
 * tappable). `tabs` is how many boards there are: three, or four on a device with
 * education mode unlocked (the 📚 board); the glyphs stay 96 px apart and the track
 * grows with them. Then the column header; the
 * rows (LEADERBOARD.visibleRows at `pitch`, from `firstY`); the footer and the
 * version line. Column x's for both boards: rank, name, 🚽, LV, the right-hand
 * number (score or best race), and the right edge of the 🥇 🥈 🥉 text.
 */
export function leaderboardLayout(cx, cy, { tabs = 3 } = {}) {
  // 640 × 1120, the profile's size (statsLayout): 40 px clear of a phone field's sides, 80 px of its top and bottom.
  const tabY = cy - 432;
  const n = Math.max(1, Math.floor(tabs) || 3);
  const step = 96; // px between glyphs: wider than the pill behind one
  const xs = Array.from({ length: n }, (_, i) => cx + (i - (n - 1) / 2) * step);
  return {
    panel: { x: cx, y: cy, width: 640, height: 1120 },
    title: { x: cx, y: cy - 500 },
    close: { x: cx + 282, y: cy - 510 },
    tab: { y: tabY, xs, track: { x: cx, y: tabY, width: n * step, height: 56 }, pill: { width: 88, height: 46 }, width: n * step + 32, height: 72 },
    headerY: cy - 380,
    firstY: cy - 344,
    pitch: 52,
    // The page switch ‹ 26-50 › (plan 28, 5.2): pinned under the window's 14 rows (LEADERBOARD.visibleRows),
    // the arrows gap px either side of the label; the footer's first line starts under it (its top, so a
    // second line grows down, clear of the arrows and the version line).
    pager: { y: cy + 398, gap: 116, width: 104, height: 56 },
    footerTop: cy + 434,
    versionY: cy + 522,
    // gradeRight: the 📚 board's "92.5 %", left of its run count at `right`; advPiecesRight (plan 73): the 🧩 board's
    // small "17 🧩", left of its points at `right`.
    cols: { rank: cx - 264, name: cx - 196, toilet: cx + 64, level: cx + 152, right: cx + 264, medalsRight: cx + 192, gradeRight: cx + 184, advPiecesRight: cx + 184 },
    titleMaxW: 480, // a longer title (MEDAL BOARD) shrinks to stay clear of the ✕
  };
}

/**
 * The Profile overlay's geometry (scenes/Stats.js, plan 08): a 640 × 1120 panel; the player's
 * name as the title, the ✕, the scrolled band for the sections, a fixed detail strip under it
 * (a note or the hint), the version line, and the explanation card a tapped emoji or badge opens. left / right are the rows' label and
 * value edges; badgeCols badges per row in the achievements grid.
 */
/**
 * The 💪 Trials overlay (plan 33, 2.3b; Preview A, Q2 / Q3): one panel, list over detail. Title and "Completed x/7",
 * seven 48 px rows, the chosen trial's name, rule (two lines at most), Off and Goal lines, your best and place, its top
 * 10 (27 px rows), Play, and a note (test mode, or no username). The panel's top at 30, its bottom at 1170: above the
 * ground strip. Wide: the same column, centred on cx.
 */
export function trialsLayout(cx) {
  const panel = { x: cx, y: 600, width: 640, height: 1140 };
  const rowH = 48;
  const rows = Array.from({ length: 7 }, (_, i) => ({ x: cx, y: 150 + rowH * i + rowH / 2, width: panel.width - 40, height: rowH }));
  return {
    panel,
    left: cx - panel.width / 2 + 36,
    right: cx + panel.width / 2 - 36,
    title: { x: cx, y: 75 },
    completed: { x: cx, y: 118 },
    close: { x: cx + panel.width / 2 - 32, y: 70 },
    rows,
    name: { x: cx, y: 520 },
    ruleTop: 546,
    off: { x: cx, y: 634 },
    goal: { x: cx, y: 664 },
    mine: { x: cx, y: 700 },
    boardHead: { y: 736 },
    board: Array.from({ length: 10 }, (_, i) => ({ y: 764 + i * 27 })),
    empty: { x: cx, y: 830 },
    play: { x: cx, y: 1080, width: 340, height: 80 },
    note: { x: cx, y: 1146 },
  };
}

export function statsLayout(cx, cy) {
  return {
    panel: { x: cx, y: cy, width: 640, height: 1120 },
    title: { x: cx, y: cy - 505 },
    titleMaxW: 500,
    close: { x: cx + 282, y: cy - 515 },
    band: { x: cx, y: cy - 40, width: 640, height: 840 },
    detailY: cy + 432,
    detailW: 560,
    versionY: cy + 522,
    left: cx - 272,
    right: cx + 272,
    card: { x: cx, y: cy - 40, width: 520 }, // the explanation card over the band (its height follows its text)
    // The sign-in gate (no username): a smaller panel, its title, body, Create user button and version line.
    gate: {
      panel: { x: cx, y: cy, width: 600, height: 640 },
      title: { x: cx, y: cy - 236 },
      close: { x: cx + 256, y: cy - 276 },
      bodyY: cy - 70,
      bodyW: 500,
      button: { x: cx, y: cy + 130, width: 380, height: 96 },
      versionY: cy + 272,
    },
    careerCols: 5,
    badgeCols: 4,
    // The 🧩 section (plan 73, D6): its found line's height, then the six tier cells, `cols` to a row, rowH apart; each
    // cell's tap zone cellH tall (a ★ and its count, the tier's name under them).
    advent: { foundGap: 50, cols: 3, rowH: 92, cellH: 86 }, // the career grid's cell size
  };
}

/**
 * Settings overlay geometry: the panel rect, the ✕, each row's centre y and the
 * hand row's box (👈 pill 👉, the whole row tappable). Without test mode it is a
 * 600 × 1010 panel (860 until plan 35, 4.2 added Skip to home when loaded and its hint); with it the panel grows to 1240 px (20 px clear of the field's
 * top and bottom) and adds the test section: title, start level (◀ / ▶ hit
 * boxes), Invincible, a row of TEST_POWERS icon buttons, and Exit. Hit boxes are
 * at least trayHitMin.
 */
export function settingsLayout(width, height, t, { test = false } = {}) {
  const cx = width / 2;
  const cy = height / 2;
  const panel = { x: cx, y: cy, width: 600, height: test ? 1240 : 1010 };
  const top = cy - panel.height / 2;
  const bottom = cy + panel.height / 2;
  const close = { x: cx + 256, y: top + 54 };
  // The 👈 👉 hand row: a toilet-style pill between the two glyphs, its hit box the whole row.
  const handRow = (y) => ({ track: { x: cx, y, width: 120, height: 56 }, emojiX: cx + 110, leftX: cx - 110, y, width: 360, height: 88 });
  if (!test) {
    const rows = { title: top + 70, sound: top + 210, haptics: top + 330, hint: top + 386, hand: top + 470, handHint: top + 526, splash: top + 620, splashHint: top + 676, reload: top + 770, about: top + 860, version: bottom - 60 };
    return { panel, close, rows, hand: handRow(rows.hand), test: null };
  }
  // Plan 17, 1.6 added the Pretend date row under Start at; the rows above it close up so the panel stays 1240 px.
  // Tappable rows keep 80 px; Start at and Pretend date are 90 apart so their ◀ / ▶ boxes do not touch.
  const rows = {
    title: top + 70,
    sound: top + 150,
    haptics: top + 230,
    hint: top + 282,
    hand: top + 340,
    handHint: top + 388,
    splash: top + 440,
    splashHint: top + 486,
    reload: top + 540,
    about: top + 620,
    testTitle: top + 702,
    startLevel: top + 782,
    pretendDate: top + 872,
    invincible: top + 952,
    powers: top + 1032,
    exit: top + 1112,
    version: bottom - 48,
  };
  const hit = Math.max(88, t.trayHitMin);
  const arrow = (dx, y = rows.startLevel) => ({ x: cx + dx, y, width: hit, height: hit });
  const powers = TEST_POWERS.map((draw, i) => ({ id: draw, x: cx + (i - (TEST_POWERS.length - 1) / 2) * 96, y: rows.powers, width: hit, height: hit, icon: 72 }));
  return {
    panel,
    close,
    rows,
    hand: handRow(rows.hand),
    test: { divider: top + 662, levelDown: arrow(-230), levelUp: arrow(230), dayDown: arrow(-230, rows.pretendDate), dayUp: arrow(230, rows.pretendDate), powers },
  };
}

// --- The debug / automation handle (globalThis.__flappy; src/main.js) ---

/**
 * A host on this machine (localhost, a *.localhost name, 127.x, ::1), a *.local name, or a private-network
 * address (10/8, 172.16/12, 192.168/16: a phone on the same Wi-Fi as tools/serve.py). The debug handle
 * (plan 30) and the service worker (plan 35, 3.0 D3: never registered here) share this rule.
 */
export function localHost(hostname) {
  const h = String(hostname ?? '').toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h.endsWith('.localhost') || h === '::1' || /^[a-z0-9-]+(\.[a-z0-9-]+)*\.local$/.test(h)) return true;
  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const [a, b, c, d] = m.slice(1).map(Number);
  if ([a, b, c, d].some((x) => x > 255)) return false;
  return a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

/**
 * Whether the page sets globalThis.__flappy (plan 30): on a local host (localHost), or when a driver set
 * globalThis.__flappyDebug = true before the page's scripts ran (optIn; the smoke does, so it runs
 * against any URL). Not on a public host.
 */
export function debugHandleAllowed(hostname, optIn = false) {
  return optIn === true || localHost(hostname);
}

// --- Frame meter (?perf; src/ui/perfMeter.js) ---

/** `?perf` → 'meter'; `?perf=var` → 'var' (the meter with a variable physics step, for an A/B); else null. */
export function perfMode(search) {
  const v = new URLSearchParams(search ?? '').get('perf');
  if (v == null) return null;
  return v === 'var' ? 'var' : 'meter';
}

/** What a frame did, as bits (perfMark): a long frame blames the frame before it. */
export const PERF_TAGS = { pipe: 1, spawn: 2, pickup: 4, daily: 8 };

/**
 * Frame statistics for the meter, allocation-free per frame. record() takes the frame's raw
 * delta (ms between animation frames, not Phaser's smoothed delta), its script ms, its physics
 * steps, its PERF_TAGS bits and whether a run was in flight. The display period is the median raw
 * delta of the last periodFrames (refreshPeriod()); during a run, a frame of longFactor × that
 * or more is long and is blamed on the previous frame's tags (its work delayed this frame).
 * steps ≠ 1 counts frames where the fixed physics step froze (0) or jumped (2+) the world.
 */
export function createFrameStats({ periodFrames = 120, longFactor = 1.5 } = {}) {
  const recent = new Float32Array(periodFrames);
  const scratch = new Float32Array(periodFrames);
  const tagNames = Object.keys(PERF_TAGS);
  let filled = 0;
  let head = 0;
  let periodMs = 1000 / 60;
  let prevTags = 0;
  let run;
  const resetRun = () => {
    run = { frames: 0, ms: 0, cpuMs: 0, cpuMaxMs: 0, long: 0, worstMs: 0, stepsOff: 0, longTags: Object.fromEntries(tagNames.map((k) => [k, 0])) };
  };
  resetRun();
  return {
    record(rawMs, cpuMs, steps, tags, playing) {
      recent[head] = rawMs;
      head = (head + 1) % periodFrames;
      if (filled < periodFrames) filled += 1;
      const blame = prevTags;
      prevTags = tags;
      if (!playing) return;
      run.frames += 1;
      run.ms += rawMs;
      run.cpuMs += cpuMs;
      if (cpuMs > run.cpuMaxMs) run.cpuMaxMs = cpuMs;
      if (rawMs > run.worstMs) run.worstMs = rawMs;
      if (steps !== 1) run.stepsOff += 1;
      if (rawMs >= longFactor * periodMs) {
        run.long += 1;
        for (const k of tagNames) if (blame & PERF_TAGS[k]) run.longTags[k] += 1;
      }
    },
    refreshPeriod() {
      if (!filled) return periodMs;
      const view = scratch.subarray(0, filled);
      view.set(recent.subarray(0, filled));
      view.sort();
      periodMs = view[filled >> 1];
      return periodMs;
    },
    resetRun,
    summary() {
      const f = run.frames;
      return {
        periodMs,
        fps: periodMs > 0 ? 1000 / periodMs : 0,
        frames: f,
        long: run.long,
        longTags: { ...run.longTags },
        worstMs: run.worstMs,
        stepsOffPct: f ? (100 * run.stepsOff) / f : 0,
        cpuMs: f ? run.cpuMs / f : 0,
        cpuMaxMs: run.cpuMaxMs,
      };
    },
  };
}

/** The meter's two lines: the display now, then the run so far (frames counted only in flight). */
export function perfLines(s, mode) {
  const step = mode === 'var' ? 'var step' : 'fixed step';
  const tags = Object.entries(s.longTags).map(([k, n]) => `${k} ${n}`).join(' ');
  return [
    `${step} · ${Math.round(s.fps)} Hz (${s.periodMs.toFixed(1)} ms) · cpu ${s.cpuMs.toFixed(1)} ms, max ${s.cpuMaxMs.toFixed(1)}`,
    `run ${s.frames} f · long ${s.long} (${tags}) · worst ${Math.round(s.worstMs)} ms · steps≠1 ${s.stepsOffPct.toFixed(1)} %`,
  ].join('\n');
}

// ---------------------------------------------------------------------------
// Chinese line breaking (plan 28, 2.1). Phaser's advanced wrap breaks only at spaces and moves a long
// run whole to the next line, so a Chinese card ("2014 年的一项研究…") left the number alone on a line.
// The quiz card wraps its Chinese text with these first (Quiz.cjk); English is left to Phaser.

const CJK_CHAR = /[\p{Script=Han}\u3000-\u303f\uff00-\uffef“”‘’…·—]/u;
const NO_LINE_START = new Set([...'，。、；：？！）」』》】〉〕”’…％～%,.;:?!)]}']); // the full-width ％ 】 〉 〕 ～ too (AUD-045)
const NO_LINE_END = new Set([...'（「『《【〈〔“‘([{']); // 【 〈 〔 too (AUD-045)
const GLUE = new Set([...'·—']); // never a break beside these: a name's dot (巴里·马歇尔), the dash ——

/**
 * The units a line may break between: each Chinese character or full-width mark alone, a run of other
 * characters (a Latin word, a number) whole, a space on its own (a break point, dropped at a line's
 * edge). A closing mark joins the unit before it (a space between them too), an opening mark the unit
 * after it, and a glue mark (·, —) both, so no line starts with "，" or ends with "“", and neither a
 * name's dot nor a dash is split from its neighbours. The units joined give the text back unchanged.
 */
export function cjkUnits(text) {
  const raw = [];
  let run = '';
  const flush = () => {
    if (run) raw.push(run);
    run = '';
  };
  for (const ch of String(text)) {
    if (ch === ' ') {
      flush();
      raw.push(' ');
    } else if (CJK_CHAR.test(ch)) {
      flush();
      raw.push(ch);
    } else {
      run += ch;
    }
  }
  flush();
  const units = [];
  let open = ''; // opening marks (and spaces after them) waiting for the next unit
  let glued = false; // the last unit ended with a glue mark: the next one joins it
  const last = () => units[units.length - 1];
  for (const u of raw) {
    if (open) {
      if (u === ' ' || [...u].every((ch) => NO_LINE_END.has(ch))) open += u;
      else {
        units.push(open + u);
        open = '';
      }
      continue;
    }
    if (u === ' ') {
      units.push(' ');
      glued = false;
    } else if ([...u].every((ch) => NO_LINE_END.has(ch))) {
      if (glued && units.length) {
        units[units.length - 1] += u;
        glued = false;
      } else open = u;
    } else if (GLUE.has(u) && units.length) {
      if (last() === ' ' && units.length > 1) units.splice(-2, 2, units[units.length - 2] + ' ' + u);
      else units[units.length - 1] += u;
      glued = true;
    } else if ((glued || NO_LINE_START.has([...u][0])) && units.length) {
      if (last() === ' ' && units.length > 1) units.splice(-2, 2, units[units.length - 2] + ' ' + u);
      else units[units.length - 1] += u;
      glued = GLUE.has([...u].pop());
    } else {
      units.push(u);
      glued = GLUE.has(u);
    }
  }
  if (open) units.push(open);
  return units;
}

/**
 * The text broken into lines no wider than maxWidth (measure(s) gives px), breaking between cjkUnits; a
 * unit wider than the line stands alone. Explicit line breaks are kept. Pure: the quiz passes a measure
 * on its Text's canvas.
 */
export function wrapCjk(text, maxWidth, measure) {
  const out = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    let space = false;
    for (const u of cjkUnits(para)) {
      if (u === ' ') {
        space = line !== '';
        continue;
      }
      const next = line + (space ? ' ' : '') + u;
      if (line === '' || measure(next) <= maxWidth) {
        line = next;
      } else {
        out.push(line);
        line = u;
      }
      space = false;
    }
    out.push(line);
  }
  return out;
}

// ---------------------------------------------------------------------------
// The invite link (plan 28, 2.4): ?invite=<code> opens the 📚 Education data panel with the code
// filled in. main.js reads it once at boot and takes it out of the address bar at once.

// An invite parameter as both helpers read it: "invite=" after a "?" or "&" anywhere in the query, a "?"
// inside another parameter's value included (a link pasted onto an address that had a query), up to the
// next "&" or the hash. One pattern for both, so a code read is always a code taken out (AUD-038).
const INVITE_PARAM = /[?&]invite=([^&#]*)/g;

/**
 * The code in a location.search's invite parameter (trimmed, 1 to 200 characters), else null: the first
 * such parameter that holds one. Decoded literally (decodeURIComponent), so a "+" in a code stays a "+".
 */
export function inviteFromSearch(search) {
  if (typeof search !== 'string' || !search) return null;
  for (const m of search.matchAll(INVITE_PARAM)) {
    let code;
    try {
      code = decodeURIComponent(m[1]).trim();
    } catch {
      continue;
    }
    if (code && code.length <= 200) return code;
  }
  return null;
}

/**
 * The address without any invite parameter, for history.replaceState: every one inviteFromSearch could
 * read is taken out, the rest of the query kept as written (no re-encoding) and the hash kept.
 */
export function withoutInvite(href) {
  if (typeof href !== 'string') return href;
  const hashAt = href.indexOf('#');
  const head = hashAt < 0 ? href : href.slice(0, hashAt);
  const hash = hashAt < 0 ? '' : href.slice(hashAt);
  const q = head.indexOf('?');
  if (q < 0) return href;
  const search = head.slice(q);
  const kept = search.replace(INVITE_PARAM, '');
  if (kept === search) return href;
  const rest = kept.replace(/^[?&]+/, '');
  return `${head.slice(0, q)}${rest ? `?${rest}` : ''}${hash}`;
}

