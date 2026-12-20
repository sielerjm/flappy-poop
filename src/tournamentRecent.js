// Recent players for the tournament (🏅) lobby (plan 74, 1.2; D5 to D7). A pasted player's code is a
// bearer id, so this device keeps only { id, name, at, first } per pasted player, never the code, and
// only for a short while: 24 h after they last played (`at`, sliding; written at Start and refreshed at
// each recorded race, D6), 7 days after they were first kept (`first`), 8 at most, newest first.
// A guest Saved as a player in the lobby (2.1) is kept at Save (D18) with `saved: true`, so its Code
// button can rebuild the code while the entry lives (D17 (d)). Guests and the host are never kept. The list is pruned once at page load (main.js), and ✕, Forget
// all and Sign out remove it. The tournament panel is the only reader; single player never sees it.
// This module and config.js are the only files that name the storage keys (tests/tournamentRecent.test.js).
// Storage goes through store.js (AGENTS.md rule 7): blocked or full storage never throws.

import { LEADERBOARD, TUNING as T } from './config.js';
import { browserStorage, createJsonStore } from './store.js';
import { claimHost } from './tournament.js';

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
 * per id (the newest); newest first; at most cfg.max, Saved players kept before pasted ones. Only the four fields
 * are kept, plus `saved: true` on a guest Saved on this device (2.1, D17 (d): its Code button).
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
    out.push({ id: e.id, name: e.name, at: e.at, first: e.first, ...(e.saved === true ? { saved: true } : {}) });
  }
  if (out.length <= cfg.max) return out;
  // Past the cap, a Saved player outlasts the pasted ones (Stage 2 review: D17 (d)'s Code lives its 24 h); newest first still.
  const keep = new Set([...out.filter((e) => e.saved), ...out.filter((e) => !e.saved)].slice(0, cfg.max));
  return out.filter((e) => keep.has(e));
}

/**
 * `players` (tournament rows: { name, playerId, guest, host? }) played at `now`: each pasted player is kept
 * or refreshed (at = now, first kept, the newest name). A guest, the host's row and the host's own id never.
 * `saved`: these rows were guests Saved just now (2.1, D18 (a)): their entries are marked; a mark, once there, stays.
 */
export function touchRecent(list, players, now, { hostId = null, saved = false, cfg = T.tournament.recent } = {}) {
  const live = recentList(list, now, cfg);
  const byId = new Map(live.map((e) => [e.id, e]));
  for (const p of players ?? []) {
    if (!p || p.guest || p.host || !p.playerId || (hostId && p.playerId === hostId)) continue;
    const had = byId.get(p.playerId);
    const mark = saved === true || had?.saved === true ? { saved: true } : {};
    byId.set(p.playerId, { id: p.playerId, name: p.name, at: now, first: had?.first ?? now, ...mark });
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

/** The Recent list on `storage`: list(now), touch(players, now, hostId, { saved }), forget(id, now). Never throws. */
export function recentStore(storage = browserStorage()) {
  const store = createJsonStore(storage, LEADERBOARD.tournamentRecentKey, (raw) => (Array.isArray(raw) ? raw : []));
  return {
    list: (now) => recentList(store.read(), now),
    touch: (players, now, hostId, { saved = false } = {}) => store.write(touchRecent(store.read(), players, now, { hostId, saved })),
    forget: (id, now) => {
      store.write(forgetRecent(recentList(store.read(), now), id));
      dropKey(storage, LEADERBOARD.tournamentRosterKey); // ✕ forgets the last roster too (1.6)
    },
  };
}

/** Forget all, and Sign out (savePanel): Recent and the last roster both go. Never throws. */
export function clearRecent(storage = browserStorage()) {
  for (const key of [LEADERBOARD.tournamentRecentKey, LEADERBOARD.tournamentRosterKey]) dropKey(storage, key);
}

function dropKey(storage, key) {
  try {
    storage?.removeItem(key);
  } catch {
    // blocked storage: nothing was kept beyond this page load
  }
}

const parseJson = (raw) => {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

/**
 * Once at page load (main.js): write the pruned list back, or remove a key with nothing live left; then
 * the roster: removed once expired, and a pasted player's id whose Recent entry is gone is dropped from
 * its row (an empty row on restore), so no id outlives Recent (D5; stage review 1). No write when nothing changed.
 */
export function pruneRecentAtLoad(now = Date.now(), storage = browserStorage()) {
  let live = null; // the ids still in Recent; null when storage could not be read
  try {
    const key = LEADERBOARD.tournamentRecentKey;
    const raw = storage?.getItem(key);
    const list = raw == null ? [] : recentList(parseJson(raw), now);
    live = new Set(list.map((e) => e.id));
    if (raw != null) {
      if (!list.length) storage.removeItem(key);
      else if (JSON.stringify(list) !== raw) storage.setItem(key, JSON.stringify(list));
    }
  } catch {
    // blocked or full storage: the next load prunes it
  }
  try {
    const raw = storage?.getItem(LEADERBOARD.tournamentRosterKey);
    if (raw == null) return;
    const parsed = parseJson(raw);
    const rows = rosterRows(parsed, now);
    if (!rows) {
      storage.removeItem(LEADERBOARD.tournamentRosterKey);
      return;
    }
    if (!live) return;
    const kept = rows.map((r) => (r && typeof r === 'object' && 'id' in r && !(typeof r.id === 'string' && live.has(r.id)) ? {} : r));
    const next = JSON.stringify({ ...parsed, rows: kept });
    if (next !== raw) storage.setItem(LEADERBOARD.tournamentRosterKey, next);
  } catch {
    // blocked or full storage
  }
}

// ---------------------------------------------------------------------------
// The last roster (plan 74, 1.6): "Same players as last time" after a reload. Written at Start, live for
// 24 h after it. No id outside Recent (D5): a guest keeps its name, the host is a flag resolved from this
// device's save, a pasted player is a reference to its Recent entry (gone from Recent: an empty row).

const rosterRow = (r) =>
  r && typeof r === 'object' &&
  ((r.host === true && Object.keys(r).length === 1) ||
    (r.guest === true && typeof r.name === 'string' && r.name.length > 0 && r.name.length <= NAME_MAX) ||
    (typeof r.id === 'string' && ID.test(r.id)));

/** The stored rows if the roster is live at `now` (24 h after Start, not future-dated), else null. */
function rosterRows(raw, now, cfg = T.tournament.recent) {
  if (!raw || typeof raw !== 'object' || !Number.isFinite(raw.at) || !Array.isArray(raw.rows)) return null;
  if (raw.at > now + SKEW_MS || now - raw.at >= cfg.ttlMs) return null;
  return raw.rows;
}

/** The last roster on `storage`: save(players, now) at Start; load(now, save) the lobby rows (null for a row that cannot come back), or null. Never throws. */
export function rosterStore(storage = browserStorage()) {
  const store = createJsonStore(storage, LEADERBOARD.tournamentRosterKey, (raw) => raw ?? null);
  return {
    save: (players, now) =>
      store.write({
        at: now,
        rows: (players ?? []).map((p) => (p?.host ? { host: true } : p?.guest ? { guest: true, name: p.name } : { id: p?.playerId ?? null })),
      }),
    load: (now, save) => {
      const rows = rosterRows(store.read(), now);
      if (!rows) return null;
      const recent = new Map(recentStore(storage).list(now).map((e) => [e.id, e]));
      const out = [];
      for (const r of rows) {
        if (!rosterRow(r)) out.push(null);
        else if (r.host) {
          const host = claimHost(save, out.filter(Boolean));
          out.push(host.ok ? host.player : null);
        } else if (r.guest) out.push(out.some((q) => q?.name === r.name) ? null : { name: r.name, playerId: null, guest: true, named: true });
        else {
          const e = recent.get(r.id);
          out.push(e && !out.some((q) => q?.playerId === e.id) ? { name: e.name, playerId: e.id, guest: false } : null);
        }
      }
      return out;
    },
  };
}
