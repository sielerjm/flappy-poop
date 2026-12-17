// Recent players for the tournament (🏅) lobby (plan 74, 1.2; D5 to D7). A pasted player's code is a
// bearer id, so this device keeps only { id, name, at, first } per pasted player, never the code, and
// only for a short while: 24 h after they last played (`at`, sliding; written at Start and refreshed at
// each recorded race, D6), 7 days after they were first kept (`first`), 8 at most, newest first.
// Guests and the host are never kept. The list is pruned once at page load (main.js), and ✕, Forget
// all and Sign out remove it. The tournament panel is the only reader; single player never sees it.
// This module and config.js are the only files that name the storage keys (tests/tournamentRecent.test.js).
// Storage goes through store.js (AGENTS.md rule 7): blocked or full storage never throws.

import { LEADERBOARD, TUNING as T } from './config.js';
import { browserStorage, createJsonStore } from './store.js';

/** How far ahead of this device's clock a stored time may sit (another device's skew) before it reads as bad data. */
const SKEW_MS = 60000;
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const NAME_MAX = 64;

const valid = (e) =>
  e && typeof e === 'object' && typeof e.id === 'string' && ID.test(e.id) && typeof e.name === 'string' && e.name.length > 0 && e.name.length <= NAME_MAX &&
  Number.isFinite(e.at) && Number.isFinite(e.first) && e.first <= e.at;

/**
 * The list as the lobby may use it at `now`: malformed entries, future dates (over SKEW_MS ahead), an
 * entry 24 h or more since it last played or 7 days or more since it was first kept dropped; one entry
 * per id (the newest); newest first; at most cfg.max. Only the four fields are kept.
 */
export function recentList(raw, now, cfg = T.tournament.recent) {
  if (!Array.isArray(raw)) return [];
  const live = raw
    .filter(valid)
    .filter((e) => e.at <= now + SKEW_MS && e.first <= now + SKEW_MS && now - e.at < cfg.ttlMs && now - e.first < cfg.maxAgeMs)
    .sort((a, b) => b.at - a.at);
  const seen = new Set();
  const out = [];
  for (const e of live) {
    if (seen.has(e.id)) continue;
    seen.add(e.id);
    out.push({ id: e.id, name: e.name, at: e.at, first: e.first });
  }
  return out.slice(0, cfg.max);
}

/**
 * `players` (tournament rows: { name, playerId, guest, host? }) played at `now`: each pasted player is kept
 * or refreshed (at = now, first kept, the newest name). A guest, the host's row and the host's own id never.
 */
export function touchRecent(list, players, now, { hostId = null, cfg = T.tournament.recent } = {}) {
  const live = recentList(list, now, cfg);
  const byId = new Map(live.map((e) => [e.id, e]));
  for (const p of players ?? []) {
    if (!p || p.guest || p.host || !p.playerId || (hostId && p.playerId === hostId)) continue;
    const had = byId.get(p.playerId);
    byId.set(p.playerId, { id: p.playerId, name: p.name, at: now, first: had?.first ?? now });
  }
  return recentList([...byId.values()], now, cfg);
}

/** The list without `id` (the picker's ✕). */
export function forgetRecent(list, id) {
  return (list ?? []).filter((e) => e.id !== id);
}

/** What the lobby's Recent button offers: every entry not already seated and not the host's own id. */
export function recentOffer(list, seated, hostId) {
  const taken = new Set((seated ?? []).map((p) => p?.playerId).filter(Boolean));
  return (list ?? []).filter((e) => e.id !== hostId && !taken.has(e.id));
}

/** How long ago `at` was, for the picker: whole minutes under an hour (at least 1), else whole hours. */
export function recentAge(at, now) {
  const min = Math.floor(Math.max(0, now - at) / 60000);
  return min < 60 ? { unit: 'min', n: Math.max(1, min) } : { unit: 'h', n: Math.floor(min / 60) };
}

/** The Recent list on `storage`: list(now), touch(players, now, hostId), forget(id, now). Never throws. */
export function recentStore(storage = browserStorage()) {
  const store = createJsonStore(storage, LEADERBOARD.tournamentRecentKey, (raw) => (Array.isArray(raw) ? raw : []));
  return {
    list: (now) => recentList(store.read(), now),
    touch: (players, now, hostId) => store.write(touchRecent(store.read(), players, now, { hostId })),
    forget: (id, now) => store.write(forgetRecent(recentList(store.read(), now), id)),
  };
}

/** Forget all, and Sign out (savePanel): Recent and the last roster both go. Never throws. */
export function clearRecent(storage = browserStorage()) {
  for (const key of [LEADERBOARD.tournamentRecentKey, LEADERBOARD.tournamentRosterKey]) {
    try {
      storage?.removeItem(key);
    } catch {
      // blocked storage: nothing was kept beyond this page load
    }
  }
}

/** Once at page load (main.js): write the pruned list back, or remove a key with nothing live left. No write when nothing changed. */
export function pruneRecentAtLoad(now = Date.now(), storage = browserStorage()) {
  try {
    const key = LEADERBOARD.tournamentRecentKey;
    const raw = storage?.getItem(key);
    if (raw == null) return;
    let parsed = null;
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = null;
    }
    const list = recentList(parsed, now);
    if (!list.length) storage.removeItem(key);
    else if (JSON.stringify(list) !== raw) storage.setItem(key, JSON.stringify(list));
  } catch {
    // blocked or full storage: the next load prunes it
  }
}
