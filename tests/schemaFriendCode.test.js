// db/schema.sql's friend codes (plan 74, D8 (a)) run in PGlite. A trusted device mints a six-digit code
// for its player (15 minutes, 5 uses, one live per player, 10 mints an hour); another player's trusted
// device redeems it, which files a friend request (no race needed) that the owner accepts with one tap
// through respond_friend_request. The code is stored only as a hash with the server's pepper. Every
// refusal a guess could learn from is the same 'no code'; failed redeems are capped per device, per IP
// and in all, in their own table (friend_code_attempts), so they never hold back a room join and room
// joins never hold back a redeem. Helpers as in tests/schemaOnline.test.js and tests/schemaFriends.test.js.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { SUPABASE_PREAMBLE } from '../tools/supabase_stubs.mjs';
import { ONLINE_RPCS } from '../src/onlineNet.js';

let PGlite;
try {
  ({ PGlite } = await import('@electric-sql/pglite'));
} catch {
  throw new Error('tests/schemaFriendCode.test.js needs PGlite (a devDependency): run npm install');
}

const SQL = readFileSync(fileURLToPath(new URL('../db/schema.sql', import.meta.url)), 'utf8');

async function freshDb() {
  const db = new PGlite();
  await db.exec(SUPABASE_PREAMBLE);
  await db.exec(SQL);
  await db.exec(SQL);
  db.codes = new Set(); // every code minted or room made in this database, so a guess can miss them all
  return db;
}

/** A valid 22-character player id from a short tag ('_' padding keeps 'T1' and 'T10' apart). */
const id = (tag) => String(tag).padEnd(22, '_');
const sha = (s) => createHash('sha256').update(s).digest('hex');

let uidSeq = 0;
async function addUser(db) {
  uidSeq += 1;
  const uid = `00000000-0000-4000-a000-${String(uidSeq).padStart(12, '0')}`;
  await db.query('insert into auth.users (id, is_anonymous) values ($1, true)', [uid]);
  return uid;
}

/** One statement as a signed-in device (uid; null: no session), with the request's headers if given. */
async function as(db, uid, sql, params = [], { headers = null } = {}) {
  const claims = uid ? JSON.stringify({ sub: uid, role: 'authenticated', is_anonymous: true, aal: 'aal1' }) : '';
  await db.query("select set_config('request.jwt.claims', $1, false), set_config('request.headers', $2, false)",
    [claims, headers ? JSON.stringify(headers) : '']);
  await db.exec('set role authenticated');
  try {
    return await db.query(sql, params);
  } finally {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claims', '', false), set_config('request.headers', '', false)");
  }
}
const one = (db, uid, sql, params, opts) => as(db, uid, sql, params, opts).then((r) => r.rows[0]?.r);
const link = (db, uid, player, name) => one(db, uid, 'select public.link_online_player($1, $2) as r', [player, name]);
const anonCall = async (db, sql, params = []) => {
  await db.exec('set role anon');
  try {
    return await db.query(sql, params);
  } finally {
    await db.exec('reset role');
  }
};

/** A signed-in, linked device (trusted when it is its player's first): its uid, its player id and its name. */
async function device(db, tag) {
  const uid = await addUser(db);
  const player = id(tag);
  await link(db, uid, player, tag);
  return { uid, player, name: tag };
}
const call = (db, d, fn, args = [], opts) => {
  const ph = args.map((_, i) => `$${i + 1}`).join(', ');
  return one(db, d?.uid ?? d, `select public.${fn}(${ph}) as r`, args, opts);
};
const IP = (ip) => ({ 'cf-connecting-ip': ip });

async function mint(db, d, opts) {
  const r = await call(db, d, 'mint_friend_code', [], opts);
  if (r?.code) db.codes.add(r.code);
  return r;
}
const redeem = (db, d, code, opts) => call(db, d, 'redeem_friend_code', [code], opts);
/** A six-digit code that is no code minted and no room made in this database: a guess that misses. */
const miss = (db) => {
  for (let n = 100000; ; n += 1) if (!db.codes.has(String(n))) return String(n);
};
const friends = (db, d) => call(db, d, 'friend_list');
const peerOf = (db, viewer, other) => db.query('select public.online_peer($1, $2) as p', [viewer.player ?? viewer, other.player ?? other]).then((r) => r.rows[0].p);
const hide = (db, p, on) => db.query(`insert into public.player_meta (player_id, joined_at, exact, hidden_at) values ($1, now(), false, $2)
  on conflict (player_id) do update set hidden_at = $2`, [p.player, on ? new Date() : null]);
const n = (db, sql, params = []) => db.query(sql, params).then((r) => Number(r.rows[0].n));
const codesOf = (db, p) => db.query('select * from public.friend_codes where player_id = $1 order by made_at', [p.player]).then((r) => r.rows);
const pair = (db, a, b) => db.query(`select * from public.friendships where a_player = least($1::text, $2::text) and b_player = greatest($1::text, $2::text)`,
  [a.player, b.player]).then((r) => r.rows[0] ?? null);
/** A race row as finish_match leaves it (agreed, both seats paired), written as the owner: eligibility for an ask. */
const raceRow = (db, a, b) => db.query(`insert into public.matches
  (room_code, round, seed, started_at, host_player, guest_player, status, host_report, guest_report, finished_at, host_trusted, guest_trusted)
  values ('123456', 1, 1, now() - interval '10 minutes', $1, $2, 'agreed', '[{"score":1},{"score":2}]', '[{"score":1},{"score":2}]', now(), true, true)`,
  [a.player, b.player]);
const NO_CODE = { ok: false, error: 'no code' };
const LIMITED = { ok: false, error: 'rate limited' };
const FNS = [['mint_friend_code', []], ['redeem_friend_code', ['123456']]];

// ---------------------------------------------------------------------------
// Who may call what, and what is stored.

test('the friend-code tables are readable and writable by no role, and only a trusted device mints or redeems', async () => {
  const db = await freshDb();
  for (const t of ['friend_codes', 'friend_code_attempts']) {
    for (const role of ['anon', 'authenticated']) {
      const any = (await db.query(`select has_table_privilege($1, 'public.${t}', 'select') or has_table_privilege($1, 'public.${t}', 'insert')
        or has_table_privilege($1, 'public.${t}', 'update') or has_table_privilege($1, 'public.${t}', 'delete') as any`, [role])).rows[0].any;
      assert.equal(any, false, `${role} has nothing on ${t}`);
    }
  }
  const nobody = await addUser(db);
  const owner = await device(db, 'Own');
  const pending = await addUser(db);
  await link(db, pending, owner.player, 'Own');
  for (const [fn, args] of FNS) {
    const ph = args.map((_, i) => `$${i + 1}`).join(', ');
    await assert.rejects(as(db, null, `select public.${fn}(${ph})`, args), /not signed in/, `${fn}: no session`);
    await assert.rejects(as(db, nobody, `select public.${fn}(${ph})`, args), /not linked/, `${fn}: not linked`);
    await assert.rejects(as(db, pending, `select public.${fn}(${ph})`, args), /not trusted/, `${fn}: a pending device (M1 rule 2)`);
    await assert.rejects(anonCall(db, `select public.${fn}(${ph})`, args), /permission denied/, `${fn}: anon`);
  }
  const rows = (await db.query(`select p.proname as name, pg_get_function_identity_arguments(p.oid) as args, p.prosecdef, p.proconfig,
      has_function_privilege('anon', p.oid, 'execute') as anon, has_function_privilege('authenticated', p.oid, 'execute') as auth
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('mint_friend_code', 'redeem_friend_code') order by 1`)).rows;
  assert.deepEqual(rows.map((r) => [r.name, r.args, r.anon, r.auth]),
    [['mint_friend_code', '', false, true], ['redeem_friend_code', 'p_code text', false, true]], 'one signature each, for authenticated only');
  for (const r of rows) {
    assert.equal(r.prosecdef, true, `${r.name} is security definer`);
    assert.ok((r.proconfig ?? []).includes('search_path=""'), `${r.name}: ${JSON.stringify(r.proconfig)}`);
  }
});

test('a mint is a six-digit code for 15 minutes, stored only as a hash with the server\'s pepper', async () => {
  const db = await freshDb();
  const own = await device(db, 'Own');
  const m = await mint(db, own);
  assert.equal(m.ok, true);
  assert.match(m.code, /^[1-9][0-9]{5}$/, 'six digits, never a leading zero (as a room code)');
  assert.ok(Math.abs(m.expires_ms - m.server_ms - 15 * 60 * 1000) < 5000, `expires 15 minutes on (${m.expires_ms - m.server_ms} ms)`);
  assert.deepEqual(Object.keys(m).sort(), ['code', 'expires_ms', 'ok', 'server_ms']);
  const [row] = await codesOf(db, own);
  assert.equal(row.uses, 0);
  assert.match(row.code_hash, /^[0-9a-f]{64}$/);
  for (const plain of [sha(m.code), sha(`${own.player}:${m.code}`), sha(`${own.player}|${m.code}`)]) {
    assert.notEqual(row.code_hash, plain, 'not a hash anyone without the pepper can rebuild');
  }
  for (const [k, v] of Object.entries(row)) assert.notEqual(String(v), m.code, `${k} is not the code`);
  assert.equal(await n(db, 'select count(*) n from public.friend_codes'), 1);
});

test('one live code per player: a new mint ends the last one', async () => {
  const db = await freshDb();
  const own = await device(db, 'Own');
  const fri = await device(db, 'Fri');
  const a = await mint(db, own);
  const b = await mint(db, own);
  assert.notEqual(a.code, b.code, 'a new code');
  assert.deepEqual(await redeem(db, fri, a.code), NO_CODE, 'the last code is over');
  assert.equal((await redeem(db, fri, b.code)).status, 'pending');
  assert.equal(await n(db, 'select count(*) n from public.friend_codes where player_id = $1 and expires_at > now()', [own.player]), 1);
});

test('at most 10 mints an hour per player, whichever of its trusted devices asks', async () => {
  const db = await freshDb();
  const own = await device(db, 'Own');
  for (let i = 1; i <= 10; i += 1) assert.equal((await mint(db, own)).ok, true, `mint ${i}`);
  assert.deepEqual(await mint(db, own), LIMITED, 'the 11th within the hour');
  // A second paired device of the same player shares the cap.
  const second = await addUser(db);
  await link(db, second, own.player, 'Own');
  const pairCode = await call(db, own, 'online_pair_code');
  assert.equal((await call(db, second, 'online_pair', [pairCode])).trusted, true);
  assert.deepEqual(await mint(db, second), LIMITED);
  assert.equal((await mint(db, await device(db, 'Else'))).ok, true, 'another player is not held back');
  await db.query("update public.friend_codes set made_at = made_at - interval '61 minutes', expires_at = expires_at - interval '61 minutes'");
  assert.equal((await mint(db, own)).ok, true, 'an hour on, it mints again');
});

// ---------------------------------------------------------------------------
// Redeeming: a request the owner answers.

test('a redeem files a friend request, with no race needed, that the owner accepts with one tap or declines', async () => {
  const db = await freshDb();
  const own = await device(db, 'Own');
  const fri = await device(db, 'Fri');
  const fra = await device(db, 'Fra');
  const { code } = await mint(db, own);
  const r = await redeem(db, fri, code);
  assert.deepEqual(r, { ok: true, status: 'pending', name: 'Own' });
  assert.ok(!JSON.stringify(r).includes(own.player), 'no id in the answer');
  assert.equal(await n(db, 'select count(*) n from public.matches'), 0, 'they never raced');
  assert.equal((await pair(db, own, fri)).asker, fri.player, 'the redeemer asked');
  let list = await friends(db, own);
  assert.deepEqual(list.incoming.map((x) => [x.name, x.peer]), [['Fri', await peerOf(db, own, fri)]], 'the owner sees the request');
  assert.deepEqual((await friends(db, fri)).outgoing.map((x) => x.name), ['Own'], 'the redeemer sees it sent');
  assert.deepEqual(await call(db, own, 'respond_friend_request', [list.incoming[0].peer, true]), { ok: true, status: 'accepted' });
  assert.deepEqual((await friends(db, own)).friends.map((x) => x.name), ['Fri']);
  assert.deepEqual((await friends(db, fri)).friends.map((x) => x.name), ['Own']);
  // A decline deletes the request, as any decline does.
  assert.equal((await redeem(db, fra, code)).status, 'pending');
  list = await friends(db, own);
  assert.deepEqual(await call(db, own, 'respond_friend_request', [list.incoming[0].peer, false]), { ok: true, status: 'declined' });
  assert.equal(await pair(db, own, fra), null);
  assert.deepEqual((await friends(db, fra)).outgoing, []);
  assert.equal((await codesOf(db, own))[0].uses, 2, 'each request filed used the code once');
});

test('a code lives 15 minutes and 5 uses', async () => {
  const db = await freshDb();
  const own = await device(db, 'Own');
  const { code } = await mint(db, own);
  for (let i = 1; i <= 5; i += 1) assert.equal((await redeem(db, await device(db, `Use${i}`), code)).status, 'pending', `use ${i}`);
  assert.deepEqual(await redeem(db, await device(db, 'Use6'), code), NO_CODE, 'a sixth');
  const late = await device(db, 'Late');
  const next = await mint(db, own);
  await db.query("update public.friend_codes set made_at = made_at - interval '14 minutes', expires_at = expires_at - interval '14 minutes' where expires_at > now()");
  assert.equal((await redeem(db, late, next.code)).status, 'pending', 'at 14 minutes it still works');
  await db.query("update public.friend_codes set made_at = made_at - interval '2 minutes', expires_at = expires_at - interval '2 minutes' where player_id = $1", [own.player]);
  assert.deepEqual(await redeem(db, await device(db, 'Later'), next.code), NO_CODE, 'at 16 minutes it is over');
});

test('self, blocked either way, hidden either side, expired and unknown all answer the same "no code", filing nothing and spending no use', async () => {
  const db = await freshDb();
  const own = await device(db, 'Own');
  const { code } = await mint(db, own);
  const fri = await device(db, 'Fri');
  const cases = [];
  cases.push(['its own code', await redeem(db, own, code)]);
  cases.push(['a code nobody holds', await redeem(db, fri, miss(db))]);
  const blockedByOwner = await device(db, 'Bbo');
  await db.query('insert into public.blocks (blocker, blocked) values ($1, $2)', [own.player, blockedByOwner.player]);
  cases.push(['the owner blocked them', await redeem(db, blockedByOwner, code)]);
  const blockedOwner = await device(db, 'Bow');
  await db.query('insert into public.blocks (blocker, blocked) values ($1, $2)', [blockedOwner.player, own.player]);
  cases.push(['they blocked the owner', await redeem(db, blockedOwner, code)]);
  const hidden = await device(db, 'Hid');
  await hide(db, hidden, true);
  cases.push(['the redeemer is hidden', await redeem(db, hidden, code)]);
  await hide(db, own, true);
  cases.push(['the owner is hidden', await redeem(db, fri, code)]);
  await hide(db, own, false);
  const old = await device(db, 'Old');
  const gone = await mint(db, old);
  await db.query("update public.friend_codes set made_at = made_at - interval '16 minutes', expires_at = expires_at - interval '16 minutes' where player_id = $1", [old.player]);
  cases.push(['an expired code', await redeem(db, fri, gone.code)]);
  for (const [why, r] of cases) assert.deepEqual(r, NO_CODE, why);
  assert.equal(await n(db, 'select count(*) n from public.friendships'), 0, 'no request filed');
  assert.equal(await n(db, 'select count(*) n from public.friend_asks'), 0, 'no ask counted');
  assert.equal((await codesOf(db, own))[0].uses, 0, 'no use spent');
  assert.equal(await n(db, 'select count(*) n from public.friend_code_attempts where not ok'), cases.length, 'each one is a failed try');
  assert.equal((await redeem(db, fri, code)).status, 'pending', 'the code itself was live all along');
});

test('already friends answers "already", a request already sent answers "pending", and one the owner had sent becomes a friendship', async () => {
  const db = await freshDb();
  const amy = await device(db, 'Amy');
  const ben = await device(db, 'Ben');
  const a1 = await mint(db, amy);
  assert.deepEqual(await redeem(db, ben, a1.code), { ok: true, status: 'pending', name: 'Amy' });
  assert.deepEqual(await redeem(db, ben, a1.code), { ok: true, status: 'pending', name: 'Amy' }, 'asked already');
  assert.equal((await codesOf(db, amy))[0].uses, 1, 'asking again spends no use');
  assert.equal(await n(db, 'select count(*) n from public.friend_asks where player_id = $1', [ben.player]), 1, 'nor an ask');
  // Ben had asked Amy; Amy redeems Ben's code: both want it.
  const b1 = await mint(db, ben);
  assert.deepEqual(await redeem(db, amy, b1.code), { ok: true, status: 'accepted', name: 'Ben' });
  assert.equal((await pair(db, amy, ben)).status, 'accepted');
  assert.equal(await n(db, 'select count(*) n from public.friend_asks where player_id = $1', [amy.player]), 0, 'answering an ask is no new ask');
  const a2 = await mint(db, amy);
  assert.deepEqual(await redeem(db, ben, a2.code), { ok: true, status: 'already', name: 'Amy' });
  assert.equal((await codesOf(db, amy)).at(-1).uses, 0, 'already friends spends no use');
});

test('input that is not six digits (a leading zero included) costs no try; spaces are ignored', async () => {
  const db = await freshDb();
  const own = await device(db, 'Own');
  const g = await device(db, 'Gue');
  const { code } = await mint(db, own);
  for (const bad of [null, '', '12345', '1234567', 'abcdef', '12a456', '012345', '-12345', '１２３４５６', `${code}0`]) {
    assert.deepEqual(await redeem(db, g, bad), { ok: false, error: 'bad code' }, JSON.stringify(bad));
  }
  assert.equal(await n(db, 'select count(*) n from public.friend_code_attempts'), 0, 'none counted');
  for (let i = 0; i < 4; i += 1) assert.deepEqual(await redeem(db, g, miss(db)), NO_CODE);
  const spaced = `${code.slice(0, 3)} ${code.slice(3)} `;
  assert.equal((await redeem(db, g, spaced)).status, 'pending', 'four misses and ten bad inputs leave the fifth try');
});

// ---------------------------------------------------------------------------
// The caps on guessing.

test('failed redeems are capped: 5 per device and 20 per IP in 10 minutes, 200 a minute in all, before the code is looked at', async () => {
  const db = await freshDb();
  const own = await device(db, 'Own');
  const { code } = await mint(db, own);
  const g = await device(db, 'Gue');
  for (let i = 0; i < 5; i += 1) assert.deepEqual(await redeem(db, g, miss(db)), NO_CODE);
  assert.deepEqual(await redeem(db, g, code), LIMITED, 'the device: even the right code waits');
  assert.equal(await pair(db, own, g), null);
  await db.query("update public.friend_code_attempts set at = at - interval '10 minutes 1 second'");
  assert.equal((await redeem(db, g, code)).status, 'pending', '10 minutes on, it may try again');
  // One IP across fresh devices.
  const ip = '198.51.100.7';
  for (let d = 0; d < 4; d += 1) {
    const dev = await device(db, `Ip${d}`);
    for (let i = 0; i < 5; i += 1) assert.deepEqual(await redeem(db, dev, miss(db), { headers: IP(ip) }), NO_CODE);
  }
  assert.deepEqual(await redeem(db, await device(db, 'IpLate'), code, { headers: IP(ip) }), LIMITED, 'the IP');
  assert.equal((await redeem(db, await device(db, 'IpElse'), code, { headers: IP('203.0.113.8') })).status, 'pending', 'another IP is not held back');
  // The whole game.
  await db.query("insert into public.friend_code_attempts (uid, ip_hash, ok, at) select null, null, false, now() from generate_series(1, 200)");
  assert.deepEqual(await redeem(db, await device(db, 'All'), code), { ok: false, error: 'busy' });
});

test('friend-code failures never hold back a room join, and failed room joins never hold back a redeem', async () => {
  const db = await freshDb();
  const host = await device(db, 'Hst');
  const room = await call(db, host, 'create_room');
  db.codes.add(room.code);
  const own = await device(db, 'Own');
  const { code } = await mint(db, own);
  const g = await device(db, 'Gue');
  for (let i = 0; i < 5; i += 1) assert.deepEqual(await redeem(db, g, miss(db)), NO_CODE);
  assert.deepEqual(await redeem(db, g, miss(db)), LIMITED, 'the device is held back from redeeming');
  assert.deepEqual(await call(db, g, 'join_room', [miss(db)]), { ok: false, error: 'no room' }, 'a room miss is a miss, not a cap');
  assert.equal((await call(db, g, 'join_room', [room.code])).ok, true, 'and it joins a room');
  const h = await device(db, 'Hop');
  for (let i = 0; i < 5; i += 1) assert.deepEqual(await call(db, h, 'join_room', [miss(db)]), { ok: false, error: 'no room' });
  assert.deepEqual(await call(db, h, 'join_room', [miss(db)]), { ok: false, error: 'rate limited' }, 'held back from joining');
  assert.equal((await redeem(db, h, code)).status, 'pending', 'but it redeems');
  assert.equal(await n(db, 'select count(*) n from public.join_attempts where uid = $1', [g.uid]), 2, 'room joins count in join_attempts');
  assert.equal(await n(db, 'select count(*) n from public.friend_code_attempts where uid = $1', [h.uid]), 1, 'redeems in friend_code_attempts');
});

test('a redeem is an ask: it counts toward the 20 asks a day and the 3 to one player a week, and is refused past them', async () => {
  const db = await freshDb();
  const own = await device(db, 'Own');
  const { code } = await mint(db, own);
  const busy = await device(db, 'Bsy');
  await db.query("insert into public.friend_asks (player_id, other_id, at) select $1, $2, now() - interval '1 hour' from generate_series(1, 20)", [busy.player, id('Else')]);
  assert.deepEqual(await redeem(db, busy, code), LIMITED, '20 asks today');
  assert.equal(await pair(db, own, busy), null);
  const keen = await device(db, 'Ken');
  await db.query("insert into public.friend_asks (player_id, other_id, at) select $1, $2, now() - interval '2 days' from generate_series(1, 3)", [keen.player, own.player]);
  assert.deepEqual(await redeem(db, keen, code), LIMITED, '3 asks to the owner this week');
  assert.equal((await codesOf(db, own))[0].uses, 0, 'a refused request spends no use');
  const snd = await device(db, 'Snd');
  const tgt = await device(db, 'Tgt');
  await raceRow(db, snd, tgt);
  await db.query("insert into public.friend_asks (player_id, other_id, at) select $1, $2, now() - interval '1 hour' from generate_series(1, 19)", [snd.player, id('Else')]);
  assert.equal((await redeem(db, snd, code)).status, 'pending', 'the 20th ask today');
  assert.equal(await n(db, 'select count(*) n from public.friend_asks where player_id = $1 and other_id = $2', [snd.player, own.player]), 1, 'logged as an ask');
  assert.deepEqual(await call(db, snd, 'send_friend_request', [await peerOf(db, snd, tgt)]), LIMITED, 'so a 21st ask by race is refused');
});

// ---------------------------------------------------------------------------
// Housekeeping and merges.

test('online_cleanup purges codes and failed tries over an hour old (the hour keeps the mint cap\'s count)', async () => {
  const db = await freshDb();
  const own = await device(db, 'Own');
  await mint(db, own);
  await mint(db, own); // both minted first, so the explicit call below is what purges
  const [first, second] = await codesOf(db, own);
  await db.query("update public.friend_codes set made_at = made_at - interval '61 minutes', expires_at = expires_at - interval '61 minutes' where id = $1", [first.id]);
  await db.query("update public.friend_codes set made_at = made_at - interval '20 minutes', expires_at = expires_at - interval '20 minutes' where id = $1", [second.id]);
  await db.query("insert into public.friend_code_attempts (uid, ip_hash, ok, at) values (null, null, false, now() - interval '61 minutes'), (null, null, false, now() - interval '5 minutes')");
  await db.query('select public.online_cleanup()');
  const left = await codesOf(db, own);
  assert.equal(left.length, 1, 'the code made over an hour ago is gone; the one expired 5 minutes ago stays for the cap');
  assert.ok(new Date(left[0].made_at) > new Date(Date.now() - 30 * 60 * 1000));
  assert.equal(await n(db, 'select count(*) n from public.friend_code_attempts'), 1, 'the old try is gone, the recent one stays');
});

test('a merge drops the merged player\'s code, and the kept player\'s when the kept side lost trust, as it drops pairing codes', async () => {
  const db = await freshDb();
  const older = (p) => Promise.all([
    db.query("update public.online_players set linked_at = now() - interval '30 days' where player_id = $1", [p.player]),
    db.query("update public.online_trust set since = now() - interval '30 days' where player_id = $1", [p.player]),
  ]);
  // The kept player is the older one online: the merged side loses trust; only its code goes.
  const keep = await device(db, 'Kep');
  const merge = await device(db, 'Mrg');
  await older(keep);
  const kc = await mint(db, keep);
  const mc = await mint(db, merge);
  await db.query('select public.fold_player($1, $2)', [keep.player, merge.player]);
  assert.equal((await codesOf(db, merge)).length, 0, 'the merged player\'s code is gone');
  assert.deepEqual(await redeem(db, await device(db, 'Tr1'), mc.code), NO_CODE);
  assert.equal((await redeem(db, await device(db, 'Tr2'), kc.code)).status, 'pending', 'the kept player\'s still works');
  // The merged player is the older one: the kept side loses trust, so both codes go.
  const young = await device(db, 'Yng');
  const old = await device(db, 'Ond');
  await older(old);
  const yc = await mint(db, young);
  const oc = await mint(db, old);
  await db.query('select public.fold_player($1, $2)', [young.player, old.player]);
  assert.equal(await n(db, 'select count(*) n from public.friend_codes where player_id in ($1, $2)', [young.player, old.player]), 0);
  assert.deepEqual(await redeem(db, await device(db, 'Tr3'), yc.code), NO_CODE);
  assert.deepEqual(await redeem(db, await device(db, 'Tr4'), oc.code), NO_CODE);
});

test('the owner\'s reset (admin_reset_online) drops the player\'s codes with its devices, and no one else\'s', async () => {
  const db = await freshDb();
  const gone = await device(db, 'Rst');
  const other = await device(db, 'Oth');
  const gc = await mint(db, gone);
  const oc = await mint(db, other);
  assert.equal((await db.query('select public.admin_reset_online($1) as r', ['Rst'])).rows[0].r, 1);
  assert.equal((await codesOf(db, gone)).length, 0, 'the reset player\'s code is gone');
  assert.deepEqual(await redeem(db, await device(db, 'Tr1'), gc.code), NO_CODE, 'so it files no request');
  assert.equal((await codesOf(db, other)).length, 1, 'another player\'s code stays');
  assert.equal((await redeem(db, await device(db, 'Tr2'), oc.code)).status, 'pending', 'and still works');
  // The next device to link is trusted at once and mints a fresh code.
  const again = await addUser(db);
  assert.equal((await link(db, again, gone.player, 'Rst')).trusted, true);
  assert.equal(typeof (await mint(db, again)).code, 'string');
});

test('the header lists both functions as online and says how to undo them; ONLINE_RPCS carries them', () => {
  const listed = [...SQL.matchAll(/^--\s+\* online ([a-z_]+)\(/gm)].map((m) => m[1]);
  for (const fn of ['mint_friend_code', 'redeem_friend_code']) {
    assert.ok(listed.includes(fn), `the header's online list names ${fn}`);
    assert.ok(ONLINE_RPCS.includes(fn), `ONLINE_RPCS has ${fn}`);
  }
  assert.match(SQL, /undo friend codes \(plan 74\)[\s\S]*?online_cleanup[\s\S]*?online_fold_friends[\s\S]*?admin_reset_online[\s\S]*?drop table public\.friend_codes, public\.friend_code_attempts/,
    'the undo restores the three functions that use the tables before it drops them');
});
