// 💪 Trials (plan 33): seven hand-built, endless, escalating courses, the same for every player and every attempt,
// pure flying, scored by pipes passed. The numbers live in TUNING.trials (src/config.js); this module holds the rules
// over them, pure and Node-safe. A trial's rules are functions of the pair number k (1-based in the run: gap, spacing
// to the next pair, the gap's centre, a moving pair's swing) or of the pipes passed p (scroll speed), plus gravity and
// flap multipliers. Play reads them through this.diff (trialDiff) and the course's hooks (trialCourse).
//
// Every pair is flyable by the closed forms below, never by a search: gapFloor (the smallest gap a perfect flap arc
// clears at a speed) and reachableDy (how far the poop's centre can move in open air). A random gap is drawn inside a
// band no wider than what the reach between its neighbours allows (minus TUNING.trials.marginPx and any swing), so a
// trial that bunches its pairs or speeds up varies its gaps less. tests/trials.test.js walks 500 pairs of each.
// Code says `trial`, never the word plan 34's ❓ Challenge question owns.
import { TUNING } from './config.js';
import { createCourse, fnv1a32, gapBounds, isDayKey, levelGap, levelSpeed, localHost, pipeMoveAmplitude, pipeSpacing, testRunStart } from './logic.js';

/**
 * A ramp's value at step index `i` (0-based): `from`, moved `step` once every `every` steps, held at `to` once it gets
 * there. A plain number is a constant.
 */
export function rampAt(r, i) {
  if (typeof r === 'number') return r;
  const { from, step = 0, every = 1, to = null } = r;
  const v = from + step * Math.floor(Math.max(0, i) / Math.max(1, every));
  if (to == null) return v;
  return step < 0 ? Math.max(to, v) : Math.min(to, v);
}

/**
 * The smallest gap (px) the poop can cross at `speed` px/s under `gravity` px/s² and a `flap` px/s tap: its diameter
 * plus the least its centre must travel over one column crossing (pipeWidth + its diameter): a flap's arc (v²/2g) if a
 * flap falls inside the crossing, or a flapless crossing entered at the right upward speed (g·T²/8), whichever is less.
 * A perfect player's floor; the walk keeps TUNING.trials.slackPx above it.
 */
export function gapFloor(speed, gravity, flap, t = TUNING) {
  const cross = (t.pipeWidth + 2 * t.poopRadius) / speed;
  const v = Math.abs(flap);
  return 2 * t.poopRadius + Math.min((gravity * cross * cross) / 8, (v * v) / (2 * gravity));
}

/**
 * How far (px) the poop's centre can move in `dt` s of open air, either way: up at most |flap| px/s (a flap every
 * frame holds that speed), down at least a fall from rest (gravity·dt²/2). The smaller of the two, so a change of that
 * size is in reach whichever way it goes.
 */
export function reachableDy(dt, gravity, flap) {
  const s = Math.max(0, dt);
  return Math.min(Math.abs(flap) * s, (gravity * s * s) / 2);
}

/**
 * The most two neighbouring gap centres may differ (px) and stay in reach: the reach over the open air between the
 * columns (spacing − pipeWidth − the poop's diameter, at `speed`), plus the room the poop has inside each gap (it may
 * leave one at its top and enter the next at its bottom).
 */
export function stepReach({ spacing, speed, gravityMul = 1, flapMul = 1, gapA, gapB }, t = TUNING) {
  const air = Math.max(0, spacing - t.pipeWidth - 2 * t.poopRadius) / speed;
  return reachableDy(air, t.gravity * gravityMul, t.flapVelocity * flapMul) + (gapA / 2 - t.poopRadius) + (gapB / 2 - t.poopRadius);
}

/** One trial from its TUNING.trials.list entry: { id, n, tier, rev, goal, gravityMul, flapMul, speed(p), gap(k), spacing(k), gapY(k, bounds, rng), move(k, baseY, bounds, rng) }. */
function makeTrial(e, t) {
  const lv = t.trials.level;
  const cruise = levelSpeed(lv, t);
  const baseGap = levelGap(lv, t);
  const baseSpacing = pipeSpacing(lv, t);
  const gravityMul = e.gravityMul ?? 1;
  const flapMul = e.flapMul ?? 1;
  const moves = Boolean(e.swingAmp);
  /** px/s with `p` pipes passed in the run (0 before the first). */
  const speed = (p) => (e.speed ? rampAt(e.speed, p) : cruise);
  /** px gap of pair k. */
  const gap = (k) => Math.round(e.gap ? rampAt(e.gap, k - 1) : baseGap);
  /** px from pair k to pair k + 1; with pairS, never closer than pairS seconds at the speed the poop flies it (speed(k)). */
  const spacing = (k) => {
    const px = e.spacing ? rampAt(e.spacing, k - 1) : baseSpacing;
    return e.pairS ? Math.max(px, Math.round(speed(k) * e.pairS)) : px;
  };
  const amp = (k) => (moves ? rampAt(e.swingAmp, k - 1) : 0);
  const reach = (k) => stepReach({ spacing: spacing(k), speed: speed(k), gravityMul, flapMul, gapA: gap(k), gapB: gap(k + 1) }, t);
  /** px pair k's centre may spread (in all, around the middle) and keep both of its changes in reach, swings included. */
  const room = (k) => {
    const m = t.trials.marginPx;
    const next = reach(k) - m - amp(k) - amp(k + 1);
    const prev = k > 1 ? reach(k - 1) - m - amp(k - 1) - amp(k) : Infinity;
    return Math.max(0, Math.min(next, prev));
  };
  /** Pair k's gap centre inside `bounds` (gapBounds at its gap): the swing's side for High Road, Low Road, else the pair's own draw inside the band. */
  const gapY = (k, bounds, rng) => {
    const mid = (bounds.minY + bounds.maxY) / 2;
    const span = Math.max(0, bounds.maxY - bounds.minY - 2 * amp(k));
    if (e.swing) {
      const s = Math.min(rampAt(e.swing, k - 1), span, room(k));
      return mid + (k % 2 ? -s / 2 : s / 2); // odd pairs high, even pairs low
    }
    return mid + (rng() - 0.5) * Math.min(span, room(k));
  };
  /** Pair k's motion for gapBobY, or null (only Peristalsis moves, and then every pair). */
  const move = (k, baseY, bounds, rng) => {
    if (!moves) return null;
    return { baseY, amp: pipeMoveAmplitude(baseY, bounds, amp(k)), periodMs: rampAt(e.swingMs, k - 1), phase: rng() * Math.PI * 2, holdMs: t.pipeMove.holdMs ?? 0 };
  };
  return { id: e.id, n: e.n, tier: e.tier, rev: e.rev, goal: e.goal ?? t.trials.goal, gravityMul, flapMul, speed, gap, spacing, gapY, move };
}

/** Every trial in TUNING.trials.list order, its rules built over `t`. */
export function buildTrials(t = TUNING) {
  return t.trials.list.map((e) => makeTrial(e, t));
}

/** The seven trials of push 1 (tiers 1 and 2: data for push 2; 🏆 level 1 cleared opens the first three, each ✓ one more: trialUnlocked), in order. */
export const TRIALS = buildTrials(TUNING);

/** The trial with this id, or null. */
export function trialById(id) {
  return TRIALS.find((tr) => tr.id === id) ?? null;
}

/** A trial's course seed: FNV-1a over its id and rev (like dailySeed), so a retune after launch (a rev bump) draws new gaps. */
export function trialSeed(id, rev) {
  return fnv1a32(`${id}:${rev}:trial`);
}

/**
 * Where a trial run starts: level `trials.level`'s pairs counted (so the course reads like that level), a score of 0.
 * The run never leaves the level (no finish line), like the Daily Dump (dailyRunStart). `t` is Play's level table.
 */
export function trialRunStart(t) {
  return { ...testRunStart(t.trials.level, t), score: 0 };
}

/**
 * The trial's course (createCourse, shared): every pair draws from its own streams, with the trial's gapY and pipeMove
 * as hooks. Pair n of the run is the trial's pair n − trialRunStart(t).pipes.
 */
export function trialCourse(trial, t) {
  const start = trialRunStart(t).pipes;
  return createCourse(trialSeed(trial.id, trial.rev), t, {
    shared: true,
    gapY: (n, cfg, rng) => trial.gapY(n - start, gapBounds(cfg), rng),
    pipeMove: (n, _level, baseY, bounds, _opts, rng) => trial.move(n - start, baseY, bounds, rng),
  });
}

/** The run's numbers at pair k with p pipes passed, in levelDiff's shape (Play's this.diff). */
export function trialDiff(trial, k, p) {
  return { pipeSpeed: trial.speed(p), gapHeight: trial.gap(k), spacing: trial.spacing(k), gravityMul: trial.gravityMul, flapMul: trial.flapMul };
}

/** Are Trials open on `day` ('YYYY-MM-DD', UTC; the test-mode Pretend date when the caller passes it)? From TUNING.trials.from on. */
export function trialsOpen(day, t = TUNING) {
  return isDayKey(day) && day >= t.trials.from;
}

/**
 * This player's places from their own player_stats.trial ([{ id, best, place, maxPipes }]; plan 33, 4.3): { id: place } for
 * the trials this build knows that have one (a rev not yet flown has none). {} for anything else.
 */
export function trialPlacesFrom(list) {
  const out = {};
  if (!Array.isArray(list)) return out;
  for (const e of list) if (e && trialById(e.id) && Number.isInteger(e.place) && e.place >= 1) out[e.id] = e.place;
  return out;
}

/** A board place as the Trials lists show it (plan 33): 🥇 🥈 🥉 for the top three, "#n" after; null for none. */
export function placeGlyph(place) {
  if (!Number.isInteger(place) || place < 1) return null;
  return place <= 3 ? ['\u{1F947}', '\u{1F948}', '\u{1F949}'][place - 1] : `#${place}`;
}

/**
 * The rows the Trials overlay and the profile draw (plan 33, 2.3b): every trial in order with { id, n, tier, goal,
 * locked, needs, cleared, best, place }. `progress` is the player's 🏆 record ({ maxLevel, wins, winBadge }: plan 72,
 * levelsCleared); a locked row's `needs` is what it waits for ({ level: 1 }, or { more: k } ✓ once level 1 is cleared:
 * the unlock chain, 0.41.2), null once open. `cleared` is { id: day } (✓: each opens the next trial; this, never
 * progress.cleared, is what counts), `best(id, rev)` the best on a rev (0 with none), `places`
 * { id: place } from the board (4.3). Test mode opens all seven and shows nothing stored (practice saves nothing).
 * Also { cleared: ✓ count, open: trials open, total }.
 */
export function trialRows({ progress = null, cleared = {}, best = () => 0, places = {}, test = false } = {}, t = TUNING) {
  const done = test ? {} : (cleared ?? {});
  const locks = { ...(progress ?? {}), cleared: done };
  const rows = TRIALS.map((tr) => ({
    id: tr.id,
    n: tr.n,
    tier: tr.tier,
    goal: tr.goal,
    locked: !trialUnlocked(tr.id, locks, { test }, t),
    needs: trialUnlocked(tr.id, locks, { test }, t) ? null : trialNeeds(tr, locks, t),
    cleared: Boolean(done[tr.id]),
    best: test ? 0 : best(tr.id, tr.rev) || 0,
    place: test ? null : (Number.isInteger(places?.[tr.id]) ? places[tr.id] : null),
  }));
  return { rows, cleared: clearedCount(done), open: rows.filter((r) => !r.locked).length, total: TRIALS.length };
}

/**
 * The row the Trials overlay opens on (plan 72, D5): the newest open trial when the 💪 was glowing (`fresh`) and this is
 * not the player's first visit (`firstVisit`: nothing seen yet, so trial 1 rather than the third; the unlock chain), else the
 * row chosen earlier this page load (`remembered`, while it exists; never on a first visit's glow, which may follow a locked row
 * tapped before level 1 was cleared), else the first open one without a ✓, else trial 1
 * (whose hint then names the level to clear).
 */
export function trialsFirstRow(rows, { fresh = false, firstVisit = false, remembered = null } = {}) {
  const newest = rows.reduce((m, r, i) => (r.locked ? m : i), -1);
  if (fresh && !firstVisit && newest >= 0) return newest;
  if (Number.isInteger(remembered) && rows[remembered] && !(fresh && firstVisit)) return remembered;
  return Math.max(0, rows.findIndex((r) => !r.locked && !r.cleared));
}

/**
 * The profile's 💪 section (plan 33, 2.3d): { cleared, total, rows } from the own sheet's trialRows view (as it is), or
 * from another player's player_stats.trial ([{ id, best, place, maxPipes }], from 3.5): ✓ where maxPipes (across revs)
 * reached the goal, best and place on the current rev, locked by that player's own 🏆 `progress` (their profile's
 * single { maxLevel, wins }; plan 72, D7: none known locks all) and those ✓ (the unlock chain); ids this build does not
 * know are left out. Null when
 * there is nothing to show (an older server sends no trial key).
 */
export function trialProfileRows(source, progress = null, t = TUNING) {
  if (source && Array.isArray(source.rows)) return { cleared: source.cleared, total: source.total, rows: source.rows };
  if (!Array.isArray(source)) return null;
  const by = {};
  for (const e of source) if (e && typeof e === 'object' && trialById(e.id)) by[e.id] = e;
  const int = (v) => (Number.isInteger(v) && v > 0 ? v : null);
  const cleared = Object.fromEntries(TRIALS.filter((tr) => (int(by[tr.id]?.maxPipes) ?? 0) >= tr.goal).map((tr) => [tr.id, true]));
  return trialRows({ progress, cleared, best: (id) => int(by[id]?.best) ?? 0, places: Object.fromEntries(Object.entries(by).map(([id, e]) => [id, int(e.place)])) }, t);
}

/**
 * The dev-host switch (plan 33, Q8): `?trials=open` opens Trials before the date, for a real (non-test) run in a tuning
 * session, only where localHost(hostname) holds (this machine, the LAN address), where the board is off anyway
 * (src/main.js applyDevBoard). Never on the public site, and not debugHandleAllowed's opt-in, which opens any host.
 */
export function trialsDevSwitch(search, hostname) {
  let v = null;
  try {
    v = new URLSearchParams(search ?? '').get('trials');
  } catch {
    v = null;
  }
  return v === 'open' && localHost(hostname);
}

/** How many current trials carry a ✓ in `cleared` ({ id: day }; ids of trials not in push 1 never count). */
export function clearedCount(cleared) {
  if (!cleared || typeof cleared !== 'object') return 0;
  return TRIALS.filter((tr) => Boolean(cleared[tr.id])).length;
}

/**
 * How many 🏆 levels this player has cleared (plan 72, D2), from `progress` { maxLevel, wins, winBadge }: every level
 * (lastLevel) once they have made it out (a win, or the win badge), else the level their best run reached minus one
 * (a run that ended in level n cleared n − 1), never past lastLevel − 1. Junk reads as 0.
 */
export function levelsCleared(progress, t = TUNING) {
  const last = t.levels.lastLevel;
  const wins = Number(progress?.wins);
  if (progress?.winBadge === true || (Number.isFinite(wins) && wins > 0)) return last;
  const reached = Math.floor(Number(progress?.maxLevel));
  return Number.isFinite(reached) && reached > 1 ? Math.min(last - 1, reached - 1) : 0;
}

/**
 * How many trials are open (the unlock chain, 0.41.2): none until 🏆 level 1 is cleared (levelsCleared over `progress`
 * { maxLevel, wins, winBadge }), then `firstOpen` (3) plus one for each ✓ in `progress.cleared` ({ id: day }; only
 * current trials count: clearedCount), never past the seven. Trials open in order: trial n is open when n ≤ this.
 * Making it out opens nothing more than level 1 does.
 */
export function trialsOpenCount(progress, t = TUNING) {
  if (levelsCleared(progress, t) < 1) return 0;
  return Math.min(TRIALS.length, t.trials.firstOpen + clearedCount(progress?.cleared));
}

/** What a locked trial waits for (its hint): { level: 1 } until 🏆 level 1 is cleared, then { more: k }, the ✓ still needed. */
function trialNeeds(tr, progress, t = TUNING) {
  if (levelsCleared(progress, t) < 1) return { level: 1 };
  return { more: tr.n - trialsOpenCount(progress, t) };
}

/** Can this trial be flown now? Its place in the chain is open (trialsOpenCount), or test mode opens every one (practice: nothing saved or posted). */
export function trialUnlocked(id, progress, { test = false } = {}, t = TUNING) {
  const tr = trialById(id);
  if (!tr) return false;
  if (test) return true;
  return tr.n <= trialsOpenCount(progress, t);
}

/** How many current trials are open for `progress` with its `cleared` (the 💪 button's glow compares it with the count last seen; plan 72, D3). */
export function trialsUnlockedCount(progress, { test = false } = {}, t = TUNING) {
  return TRIALS.filter((tr) => trialUnlocked(tr.id, progress, { test }, t)).length;
}
