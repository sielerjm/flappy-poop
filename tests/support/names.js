// Names a board cannot show (plan 71, D1). The game's validateName (src/save.js) trims a name with JavaScript's
// String.prototype.trim(), which removes ECMAScript's WhiteSpace and LineTerminator characters, so a name made only of
// these is empty to the game. The server's name_ok (db/schema.sql) refuses the same set, spelled out code point by
// code point; tests/schema.test.js checks this list against trim() itself.
export const TRIM_CODE_POINTS = [
  0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x20, 0xa0, 0x1680,
  0x2000, 0x2001, 0x2002, 0x2003, 0x2004, 0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200a,
  0x2028, 0x2029, 0x202f, 0x205f, 0x3000, 0xfeff,
];

/** One name per code point above, made of that character alone, labeled for an assertion message. */
export const BLANK_NAMES = TRIM_CODE_POINTS.map((c) => ({ name: String.fromCodePoint(c), label: `U+${c.toString(16).toUpperCase().padStart(4, '0')}` }));

/** Names the game keeps (validateName ok) that sit next to the set: padded, a zero-width space, U+180E (not trimmed). */
export const KEPT_NAMES = ['  x  ', '​', '᠎'];
