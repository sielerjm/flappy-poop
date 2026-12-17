// Guest names for a tournament (🏅) slot without a user code: AdjectiveNoun### (001–999),
// e.g. "JollyPlunger042". Session-only: never saved, never posted. Words stay short so every
// name fits the username limit (NAME_MAX, 16 code points: 6 + 7 + 3), and clean: silly gut and
// toilet nouns, nothing rude (tests/tournamentNames.test.js checks both).

export const GUEST_WORDS = {
  adjectives: [
    'Happy', 'Sunny', 'Brave', 'Speedy', 'Lucky', 'Jolly', 'Zippy', 'Bouncy', 'Fluffy', 'Sleepy',
    'Sneaky', 'Wobbly', 'Mighty', 'Plucky', 'Snappy', 'Rapid', 'Turbo', 'Royal', 'Cosmic', 'Dizzy',
    'Fancy', 'Groovy', 'Peppy', 'Swift', 'Tiny', 'Giant', 'Golden', 'Rusty', 'Breezy', 'Cheery',
  ],
  nouns: [
    'Poop', 'Plop', 'Toot', 'Bean', 'Plunger', 'Flush', 'Nugget', 'Sprout', 'Biscuit', 'Pickle',
    'Bubble', 'Noodle', 'Stinker', 'Burrito', 'Prune', 'Kernel', 'Potty', 'Bidet', 'Tummy', 'Belly',
    'Gurgle', 'Rumble', 'Splash', 'Sploosh', 'Corn', 'Loo', 'Plopper', 'Tooter', 'Wiggle', 'Bloop',
  ],
};

import { NAME_MAX, NAME_BLOCKED } from './save.js';

const pick = (list, rng) => list[Math.min(list.length - 1, Math.floor(rng() * list.length))];

/**
 * A guest name not already in `taken` (any case): an adjective, a noun and a three-digit
 * number from `rng` (0–1). Rerolls on a clash; 27 million names make a second try rare.
 */
export function rollGuestName(rng, taken = []) {
  const used = new Set(taken.map((n) => String(n).toLowerCase()));
  for (let tries = 0; tries < 100; tries += 1) {
    const num = String(1 + Math.min(998, Math.floor(rng() * 999))).padStart(3, '0');
    const name = `${pick(GUEST_WORDS.adjectives, rng)}${pick(GUEST_WORDS.nouns, rng)}${num}`;
    if (!used.has(name.toLowerCase())) return name;
  }
  throw new Error('rollGuestName: no free name');
}

/** Invisible characters a typed name loses: C0 / C1 controls other than whitespace, zero-width marks, the BOM. */
const INVISIBLE = /[\u0000-\u0008\u000e-\u001f\u007f-\u009f\u200b-\u200d\u2060\ufeff]/g;

/**
 * A name typed for a guest (plan 74, 1.4): invisible characters out, whitespace folded and trimmed, at most
 * NAME_MAX (16) code points. { ok: true, name } or { ok: false, error: 'empty' | 'blocked' (a word a new
 * username may not hold, save.js) | 'duplicate' (another row's name, any case) }. The name stays on this
 * device: a guest is posted as { id: null, name: null } whatever it is called (tournamentPayload).
 */
export function cleanGuestName(raw, taken = []) {
  if (typeof raw !== 'string') return { ok: false, error: 'empty' };
  const folded = raw.replace(INVISIBLE, '').replace(/\s+/g, ' ').trim();
  const name = Array.from(folded).slice(0, NAME_MAX).join('').trim();
  if (!name) return { ok: false, error: 'empty' };
  const lower = name.toLowerCase();
  if (NAME_BLOCKED.some((w) => lower.includes(w))) return { ok: false, error: 'blocked' };
  if (taken.some((n) => String(n).toLowerCase() === lower)) return { ok: false, error: 'duplicate' };
  return { ok: true, name };
}
