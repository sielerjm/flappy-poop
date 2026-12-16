import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LEADERBOARD, TUNING } from '../src/config.js';
import { createSubmitStore, createMergeStore, createRenameStore, createTournamentQueue, nameAction, submitPlan, submitPlans, withOwnRows, boardPage, submitScore, submitTournament, checkNameAvailable, mergePlayers, fetchPlayerName, fetchTop, fetchRank, fetchTournamentBoard, submitDailyScore, fetchDailyBoard, createCareerStore, submitCounters, claimAchievements, fetchPlayerStats, createEduShareStore, shareEducation, renameEducation, unshareEducation, submitEducationGrades, fetchEducationBoard, enrolResearch, submitResearchEvents, deleteResearch, submitTrialScore, createTrialQueue, fetchTrialBoard, fetchTrialBests, createTrialStore } from '../src/leaderboard.js';
import { BLANK_NAMES, KEPT_NAMES } from './support/names.js';

const config = { dataApi: 'https://x.example/rest/v1', publishableKey: 'sb_publishable_test', timeoutMs: 50, limit: 10, maxScore: 200 };

/** A fetch double: records every call and answers with the given status / body. */
function fakeFetch({ status = 200, body = '' } = {}) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, method: init?.method ?? 'GET', headers: init?.headers ?? {}, body: init?.body === undefined ? undefined : JSON.parse(init.body) });
    const text = typeof body === 'string' ? body : JSON.stringify(body);
    return { ok: status >= 200 && status < 300, status, text: async () => text };
  };
  fetch.calls = calls;
  return fetch;
}

function fakeStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), _map: m };
}
const boom = {
  getItem() {
    throw new Error('denied');
  },
  setItem() {
    throw new Error('denied');
  },
};

const ID = 'AAAAAAAAAAAAAAAAAAAAAA';
const named = (top = [{ score: 41, toilet: true }, { score: 30, toilet: false }]) => ({ id: ID, name: 'Alice', top, exportedAt: null });

// ---------------------------------------------------------------------------
// config

test('LEADERBOARD config is complete and points at a Supabase Data API over https', () => {
  assert.match(LEADERBOARD.dataApi, /^https:\/\/[a-z]+\.supabase\.co\/rest\/v1$/);
  assert.match(LEADERBOARD.publishableKey, /^sb_publishable_/);
  assert.ok(LEADERBOARD.timeoutMs > 0 && LEADERBOARD.limit > 0 && LEADERBOARD.maxScore > 0);
  assert.equal(LEADERBOARD.limit, 25, 'a page of the board is 25 places (pages since plan 28, 5.2)');
  assert.equal(LEADERBOARD.visibleRows, 14, 'fourteen rows in the window, the ‹ › row under them (plan 28, 5.2: was fifteen)');
  assert.ok(LEADERBOARD.visibleRows >= 1 && LEADERBOARD.visibleRows <= LEADERBOARD.limit);
  assert.equal(typeof LEADERBOARD.storageKey, 'string');
  assert.equal(typeof LEADERBOARD.mergesKey, 'string');
  assert.notEqual(LEADERBOARD.mergesKey, LEADERBOARD.storageKey);
  assert.equal(typeof LEADERBOARD.renameKey, 'string');
  assert.equal(new Set([LEADERBOARD.storageKey, LEADERBOARD.mergesKey, LEADERBOARD.renameKey, LEADERBOARD.tournamentsKey, LEADERBOARD.dailyKey, LEADERBOARD.dailyQueueKey, LEADERBOARD.careerKey, LEADERBOARD.streaksKey, LEADERBOARD.eduKey, LEADERBOARD.eduShareKey, LEADERBOARD.eduConsentKey, LEADERBOARD.researchQueueKey, LEADERBOARD.adventKey, LEADERBOARD.adventQueueKey]).size, 14);
  assert.ok(Number.isInteger(LEADERBOARD.tournamentQueueMax) && LEADERBOARD.tournamentQueueMax >= 1);
  assert.ok(Number.isInteger(LEADERBOARD.dailyQueueMax) && LEADERBOARD.dailyQueueMax >= 1);
  assert.ok(Number.isInteger(LEADERBOARD.dailyMaxScore) && LEADERBOARD.dailyMaxScore > LEADERBOARD.maxScore, 'an endless run gets more headroom than the 🏆 cap');
});

// ---------------------------------------------------------------------------
// submitScore

test('submitScore posts the plan to submit_score with the apikey header and the exact body', async () => {
  const fetch = fakeFetch({ status: 204 });
  const res = await submitScore({ playerId: ID, name: 'Alice', score: 41, toilet: true }, { fetch, config: { ...config, dataApi: 'https://x.example/rest/v1/' } });
  assert.deepEqual(res, { ok: true });
  assert.equal(fetch.calls.length, 1);
  const [c] = fetch.calls;
  assert.equal(c.url, 'https://x.example/rest/v1/rpc/submit_score', 'trailing slash on dataApi must not double up');
  assert.equal(c.method, 'POST');
  assert.equal(c.headers.apikey, 'sb_publishable_test');
  assert.equal(c.headers['Content-Type'], 'application/json');
  assert.equal(c.headers.Authorization, undefined);
  assert.deepEqual(c.body, { p_player_id: ID, p_name: 'Alice', p_score: 41, p_toilet: true, p_level: 1 });
});

test('submitScore says why it failed: nameTaken for the server\'s "name taken", refused for its "bad …" (never accepted), other for the rest', async () => {
  const plan = { playerId: ID, name: 'Alice', score: 41 };
  assert.deepEqual(await submitScore(plan, { fetch: fakeFetch({ status: 400, body: { message: 'rate limited' } }), config }), { ok: false, reason: 'other' });
  assert.deepEqual(await submitScore(plan, { fetch: fakeFetch({ status: 400, body: { message: 'bad score' } }), config }), { ok: false, reason: 'refused' }, '2.7: a post the server will never take');
  assert.deepEqual(await submitScore(plan, { fetch: fakeFetch({ status: 400, body: { code: 'P0001', message: 'name taken' } }), config }), { ok: false, reason: 'nameTaken' });
  assert.deepEqual(await submitScore(plan, { fetch: fakeFetch({ status: 400, body: 'not json' }), config }), { ok: false, reason: 'other' });
  assert.deepEqual(await submitScore(plan, { fetch: fakeFetch({ status: 500, body: '' }), config }), { ok: false, reason: 'other' });
  const throwing = async () => {
    throw new TypeError('network down');
  };
  assert.deepEqual(await submitScore(plan, { fetch: throwing, config }), { ok: false, reason: 'other' });
  const fetch = fakeFetch({ status: 204 });
  assert.deepEqual(await submitScore({ playerId: ID, name: '', score: 41 }, { fetch, config }), { ok: false, reason: 'other' });
  assert.deepEqual(await submitScore(null, { fetch, config }), { ok: false, reason: 'other' });
  assert.equal(fetch.calls.length, 0, 'a malformed plan never reaches the network');
});

test('checkNameAvailable posts to name_available and answers true / false, or null when the board cannot say', async () => {
  const yes = fakeFetch({ status: 200, body: true });
  assert.equal(await checkNameAvailable('Alice', ID, { fetch: yes, config }), true);
  assert.equal(yes.calls[0].url, 'https://x.example/rest/v1/rpc/name_available');
  assert.deepEqual(yes.calls[0].body, { p_name: 'Alice', p_player_id: ID });
  assert.equal(await checkNameAvailable('Alice', ID, { fetch: fakeFetch({ status: 200, body: false }), config }), false);
  assert.equal(await checkNameAvailable('Alice', ID, { fetch: fakeFetch({ status: 404, body: { message: 'function not found' } }), config }), null, 'not deployed yet');
  assert.equal(await checkNameAvailable('Alice', ID, { fetch: fakeFetch({ status: 200, body: { odd: 1 } }), config }), null, 'junk body');
  const throwing = async () => {
    throw new TypeError('network down');
  };
  assert.equal(await checkNameAvailable('Alice', ID, { fetch: throwing, config }), null);
  assert.equal(await checkNameAvailable('Alice', ID, { fetch: yes, config: { ...config, dataApi: '' } }), null, 'disabled');
  assert.equal(await checkNameAvailable('', ID, { fetch: yes, config }), null);
  assert.equal(await checkNameAvailable('Alice', 'short', { fetch: yes, config }), null);
  assert.equal(yes.calls.length, 1, 'a bad name or id never reaches the network');
});

test('mergePlayers posts both ids to merge_players; true only on a 2xx', async () => {
  const B = 'BBBBBBBBBBBBBBBBBBBBBB';
  const fetch = fakeFetch({ status: 204 });
  assert.equal(await mergePlayers(ID, B, { fetch, config }), true);
  assert.equal(fetch.calls[0].url, 'https://x.example/rest/v1/rpc/merge_players');
  assert.deepEqual(fetch.calls[0].body, { p_keep_id: ID, p_merge_id: B });
  assert.equal(await mergePlayers(ID, B, { fetch: fakeFetch({ status: 400, body: { message: 'bad player id' } }), config }), false);
  assert.equal(await mergePlayers(ID, ID, { fetch, config }), false, 'the same id twice is nothing to merge');
  assert.equal(await mergePlayers(ID, 'short', { fetch, config }), false);
  assert.equal(await mergePlayers(null, B, { fetch, config }), false);
  assert.equal(fetch.calls.length, 1, 'a bad pair never reaches the network');
});

test('fetchPlayerName posts the id to player_name and answers the board name, else null', async () => {
  const ok = fakeFetch({ status: 200, body: '"Alicia"' }) // PostgREST sends a text result as a JSON string;
  assert.equal(await fetchPlayerName(ID, { fetch: ok, config }), 'Alicia');
  assert.equal(ok.calls[0].url, 'https://x.example/rest/v1/rpc/player_name');
  assert.deepEqual(ok.calls[0].body, { p_player_id: ID });
  assert.equal(await fetchPlayerName(ID, { fetch: fakeFetch({ status: 200, body: 'null' }), config }), null, 'no rows');
  assert.equal(await fetchPlayerName(ID, { fetch: fakeFetch({ status: 404, body: { message: 'function not found' } }), config }), null, 'not deployed yet');
  assert.equal(await fetchPlayerName(ID, { fetch: fakeFetch({ status: 200, body: { odd: 1 } }), config }), null, 'junk body');
  assert.equal(await fetchPlayerName(ID, { fetch: fakeFetch({ status: 200, body: JSON.stringify('x'.repeat(17)) }), config }), null, 'not a valid username');
  assert.equal(await fetchPlayerName(ID, { fetch: fakeFetch({ status: 200, body: '" Alicia "' }), config }), null, 'untrimmed');
  const throwing = async () => {
    throw new TypeError('network down');
  };
  assert.equal(await fetchPlayerName(ID, { fetch: throwing, config }), null);
  assert.equal(await fetchPlayerName(ID, { fetch: ok, config: { ...config, dataApi: '' } }), null, 'disabled');
  assert.equal(await fetchPlayerName('short', { fetch: ok, config }), null);
  assert.equal(ok.calls.length, 1, 'a bad id never reaches the network');
});

test('nameAction adopts the board name only when it differs and the local name is not a rename typed here', () => {
  const B = 'BBBBBBBBBBBBBBBBBBBBBB';
  const cases = [
    [{ local: 'Alice', board: null, pending: null, id: ID }, 'keep', 'the board has no name (no rows, offline)'],
    [{ local: 'Alice', board: 'Alice', pending: null, id: ID }, 'keep', 'same name'],
    [{ local: 'Alice', board: 'Alicia', pending: null, id: ID }, 'adopt', 'a stale device (renamed elsewhere) or a loaded code with an older name'],
    [{ local: 'Alicia', board: 'Alice', pending: { id: ID, name: 'Alicia' }, id: ID }, 'keep', 'renamed here: the post carries it to the board'],
    [{ local: 'Alicia', board: 'Alice', pending: { id: B, name: 'Alicia' }, id: ID }, 'adopt', 'a rename noted under another id does not count'],
    [{ local: 'Alicia', board: 'Al', pending: { id: ID, name: 'Ally' }, id: ID }, 'adopt', 'a pending rename to another name does not cover this one'],
    [{ local: 'Alice', board: '', pending: null, id: ID }, 'keep', 'an empty board name is no name'],
  ];
  for (const [input, want, why] of cases) assert.equal(nameAction(input), want, why);
  assert.equal(nameAction(), 'keep');
});

test('createRenameStore remembers one { id, name }, survives junk and blocked storage, and clears', () => {
  const storage = fakeStorage();
  const store = createRenameStore(storage, 'r');
  assert.equal(store.load(), null);
  assert.deepEqual(store.set({ id: ID, name: 'Alicia' }), { id: ID, name: 'Alicia' });
  assert.deepEqual(store.load(), { id: ID, name: 'Alicia' });
  store.set({ id: ID, name: 'Ally' });
  assert.deepEqual(store.load(), { id: ID, name: 'Ally' }, 'the latest rename replaces the last');
  assert.equal(store.set({ id: 'short', name: 'X' }), null);
  assert.equal(store.set({ id: ID, name: '' }), null);
  assert.deepEqual(store.load(), { id: ID, name: 'Ally' }, 'a bad record changes nothing');
  storage.setItem('r', '{"id":5}');
  assert.equal(store.load(), null);
  storage.setItem('r', 'not json');
  assert.equal(store.load(), null);
  store.set({ id: ID, name: 'Ally' });
  store.clear();
  assert.equal(store.load(), null);
  assert.equal(storage.getItem('r'), null);
  const blocked = createRenameStore({ ...boom, removeItem() { throw new Error('denied'); } }, 'r');
  assert.equal(blocked.load(), null);
  assert.deepEqual(blocked.set({ id: ID, name: 'A' }), { id: ID, name: 'A' }, 'still answers; the rename posts this session');
  blocked.clear();
});

test('createMergeStore queues a pair once, drops it when confirmed, survives junk, and clears', () => {
  const B = 'BBBBBBBBBBBBBBBBBBBBBB';
  const storage = fakeStorage();
  const store = createMergeStore(storage, 'k');
  assert.deepEqual(store.load(), []);
  assert.deepEqual(store.add({ keep: ID, merge: B }), { keep: ID, merge: B });
  store.add({ keep: ID, merge: B });
  assert.equal(store.add({ keep: ID, merge: ID }), null, 'not a merge');
  assert.equal(store.add({ keep: ID, merge: 'short' }), null);
  assert.deepEqual(store.load(), [{ keep: ID, merge: B }], 'queued once');
  store.add({ keep: B, merge: ID });
  assert.equal(store.load().length, 2);
  store.remove({ keep: ID, merge: B });
  assert.deepEqual(store.load(), [{ keep: B, merge: ID }]);
  storage.setItem('k', '{"not":"an array"}');
  assert.deepEqual(store.load(), []);
  storage.setItem('k', JSON.stringify([{ keep: ID, merge: B }, { junk: 1 }, null]));
  assert.deepEqual(store.load(), [{ keep: ID, merge: B }], 'junk entries dropped');
  store.clear();
  assert.deepEqual(store.load(), []);
  assert.equal(storage.getItem('k'), null, 'an empty queue leaves no key behind');
  const denied = createMergeStore(boom, 'k');
  assert.deepEqual(denied.load(), []);
  assert.deepEqual(denied.add({ keep: ID, merge: B }), { keep: ID, merge: B }, 'a denied storage never throws');
  denied.clear();
});

test('submitScore gives up after timeoutMs and resolves { ok: false }', async () => {
  const hanging = (url, init) =>
    new Promise((resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(new Error('AbortError')));
    });
  const t0 = Date.now();
  assert.deepEqual(await submitScore({ playerId: ID, name: 'Alice', score: 1 }, { fetch: hanging, config: { ...config, timeoutMs: 5 } }), { ok: false, reason: 'other' });
  assert.ok(Date.now() - t0 < 1000, 'did not wait for the hanging request');
});

test('an empty dataApi or publishableKey disables every request', async () => {
  const fetch = fakeFetch({ status: 200, body: [] });
  assert.deepEqual(await submitScore({ playerId: ID, name: 'Alice', score: 1 }, { fetch, config: { ...config, dataApi: '' } }), { ok: false, reason: 'other' });
  assert.equal(await fetchTop({ fetch, config: { ...config, publishableKey: '' } }), null);
  assert.equal(await fetchRank(ID, { fetch, config: { ...config, dataApi: '' } }), null);
  assert.equal(fetch.calls.length, 0);
});

// ---------------------------------------------------------------------------
// fetchTop

test('fetchTop requests the visible columns in board order and returns sorted rows with the toilet flag', async () => {
  const body = [
    { name: 'Bob', score: 30, toilet: false },
    { name: 'Alice', score: 41, toilet: true },
    { name: 'Cy', score: 30, toilet: null },
  ];
  const fetch = fakeFetch({ status: 200, body });
  const rows = await fetchTop({ fetch, config: { ...config, limit: 2 } });
  assert.equal(fetch.calls[0].url, 'https://x.example/rest/v1/scores?select=name,score,toilet,level&order=score.desc,updated_at.asc&limit=2');
  assert.equal(fetch.calls[0].method, 'GET');
  assert.equal(fetch.calls[0].headers.apikey, 'sb_publishable_test');
  assert.deepEqual(rows, [
    { name: 'Alice', score: 41, toilet: true, level: 1 },
    { name: 'Bob', score: 30, toilet: false, level: 1 },
  ]);
  const withLevels = await fetchTop({ fetch: fakeFetch({ status: 200, body: [{ name: 'Cy', score: 60, toilet: false, level: 4 }, { name: 'Di', score: 59, level: 'x' }] }), config });
  assert.deepEqual(withLevels, [
    { name: 'Cy', score: 60, toilet: false, level: 4 },
    { name: 'Di', score: 59, toilet: false, level: 1 },
  ], 'level carried; a missing or junk level reads as 1 (pre-level rows)');
});

test('fetchTop is null on a non-array body, a malformed row, bad JSON, or a failed status', async () => {
  assert.equal(await fetchTop({ fetch: fakeFetch({ body: { message: 'nope' } }), config }), null);
  assert.equal(await fetchTop({ fetch: fakeFetch({ body: [{ name: 'A', score: 'ten' }] }), config }), null);
  assert.equal(await fetchTop({ fetch: fakeFetch({ body: '{not json' }), config }), null);
  assert.equal(await fetchTop({ fetch: fakeFetch({ status: 500, body: [] }), config }), null);
  assert.deepEqual(await fetchTop({ fetch: fakeFetch({ body: [] }), config }), []);
});

test('fetchTop with the player id asks score_board for the list as that player sees it, and falls back to the table read when it fails (plan 30)', async () => {
  const body = [{ name: 'Ann', score: 40, toilet: false, level: 4 }, { name: 'Holdy', score: 30, toilet: false, level: 3 }];
  const fetch = fakeFetch({ status: 200, body });
  assert.deepEqual(await fetchTop({ playerId: ID, fetch, config: { ...config, limit: 7 } }), body);
  assert.equal(fetch.calls.length, 1);
  assert.equal(fetch.calls[0].url, 'https://x.example/rest/v1/rpc/score_board');
  assert.equal(fetch.calls[0].method, 'POST');
  assert.deepEqual(fetch.calls[0].body, { p_player_id: ID, p_limit: 7 });
  const calls = [];
  const flaky = async (url, init) => {
    calls.push(String(url));
    const rpc = String(url).includes('/rpc/');
    return { ok: !rpc, status: rpc ? 404 : 200, text: async () => JSON.stringify(rpc ? { message: 'no such function' } : body) };
  };
  assert.deepEqual(await fetchTop({ playerId: ID, fetch: flaky, config }), body, 'the table read when score_board is missing');
  assert.deepEqual(calls.map((u) => u.replace('https://x.example/rest/v1', '')), ['/rpc/score_board', '/scores?select=name,score,toilet,level&order=score.desc,updated_at.asc&limit=10']);
  const plain = fakeFetch({ status: 200, body });
  await fetchTop({ fetch: plain, config });
  assert.match(plain.calls[0].url, /\/scores\?select=/, 'no player id: the table read, as before');
});

// ---------------------------------------------------------------------------
// fetchRank

test('fetchRank posts the player id and parses the standing', async () => {
  const fetch = fakeFetch({ body: { rank: 23, total: 150, score: 41, toilet: true, level: 3 } });
  const info = await fetchRank(ID, { fetch, config });
  assert.equal(fetch.calls[0].url, 'https://x.example/rest/v1/rpc/player_rank');
  assert.deepEqual(fetch.calls[0].body, { p_player_id: ID, p_toilet: false });
  assert.deepEqual(info, { rank: 23, total: 150, score: 41, toilet: true, level: 3 });
  assert.deepEqual(await fetchRank(ID, { fetch: fakeFetch({ body: { rank: 1, total: 1, score: 2 } }), config }), { rank: 1, total: 1, score: 2, toilet: false, level: 1 }, 'old schema: level 1');
});

test('fetchRank is null for a server null, a malformed body, a missing id, or a failed status', async () => {
  assert.equal(await fetchRank(ID, { fetch: fakeFetch({ body: 'null' }), config }), null);
  assert.equal(await fetchRank(ID, { fetch: fakeFetch({ body: { rank: 0, total: 1, score: 3 } }), config }), null);
  assert.equal(await fetchRank(ID, { fetch: fakeFetch({ body: { rank: 5, total: 2, score: 3 } }), config }), null);
  assert.equal(await fetchRank(ID, { fetch: fakeFetch({ status: 404, body: {} }), config }), null);
  const fetch = fakeFetch({ body: { rank: 1, total: 1, score: 1 } });
  assert.equal(await fetchRank('', { fetch, config }), null);
  assert.equal(fetch.calls.length, 0);
});

// ---------------------------------------------------------------------------
// submitPlan

test('submitPlan is null without a name, an id, or a positive best, or above maxScore', () => {
  assert.equal(submitPlan({ ...named(), name: '' }, null), null);
  assert.equal(submitPlan({ ...named(), id: null }, null), null);
  assert.equal(submitPlan(named([]), null), null);
  assert.equal(submitPlan(named([{ score: 201, toilet: false }]), null, { maxScore: 200 }), null);
  assert.equal(submitPlan(null, null), null);
});

test('submitPlan posts at most the last level: an old save holding a best above it posts the last level (plan 30)', () => {
  const last = TUNING.levels.lastLevel;
  const plan = submitPlan(named([{ score: 41, toilet: false, level: last + 2 }]), null);
  assert.equal(plan.level, last);
  assert.equal(submitPlan(named([{ score: 41, toilet: false, level: last + 2 }]), plan), null, 'a confirmed capped post is not sent again');
  assert.equal(submitPlan(named([{ score: 41, toilet: false, level: last }]), null).level, last, 'the last level itself is kept');
});

test('submitScore sends at most the last level, and a stored record above it reads as the last level (plan 30)', async () => {
  const last = TUNING.levels.lastLevel;
  const fetch = fakeFetch({ status: 204 });
  assert.deepEqual(await submitScore({ playerId: ID, name: 'Alice', score: 41, toilet: false, level: last + 3 }, { fetch, config }), { ok: true });
  assert.equal(fetch.calls[0].body.p_level, last);
  const store = createSubmitStore(fakeStorage());
  assert.equal(store.save({ playerId: ID, name: 'Alice', score: 41, toilet: false, level: 50 }).level, last);
  assert.equal(store.load().off.level, last);
});

test('submitPlan carries the best entry with its toilet flag, and skips when already confirmed', () => {
  const plan = submitPlan(named(), null);
  assert.deepEqual(plan, { playerId: ID, name: 'Alice', score: 41, toilet: true, level: 1 });
  assert.equal(submitPlan(named(), plan), null, 'same id, name, score, flag and level: nothing to post');
  const lv = submitPlan(named([{ score: 41, toilet: true, level: 3 }]), plan);
  assert.deepEqual(lv, { playerId: ID, name: 'Alice', score: 41, toilet: true, level: 3 }, 'equal score at a higher level re-posts');
});

test('submitPlan resubmits after a higher score, a rename, a toilet-flag change, or an id change (code import)', () => {
  const confirmed = { playerId: ID, name: 'Alice', score: 41, toilet: true, level: 1 };
  assert.deepEqual(submitPlan(named([{ score: 50, toilet: false }]), confirmed), { playerId: ID, name: 'Alice', score: 50, toilet: false, level: 1 });
  assert.deepEqual(submitPlan({ ...named(), name: 'Alicia' }, confirmed), { playerId: ID, name: 'Alicia', score: 41, toilet: true, level: 1 });
  assert.deepEqual(submitPlan(named(), { ...confirmed, toilet: false }), { playerId: ID, name: 'Alice', score: 41, toilet: true, level: 1 });
  const other = 'BBBBBBBBBBBBBBBBBBBBBB';
  assert.deepEqual(submitPlan({ ...named(), id: other }, confirmed), { playerId: other, name: 'Alice', score: 41, toilet: true, level: 1 });
  assert.equal(submitPlan(named([{ score: 30, toilet: false }]), confirmed), null, 'a worse local best after a code merge never downgrades');
});

// ---------------------------------------------------------------------------
// createSubmitStore

test('createSubmitStore.clear forgets both kinds and never throws', () => {
  const storage = fakeStorage();
  const store = createSubmitStore(storage, 'k');
  store.save({ playerId: ID, name: 'Alice', score: 3, toilet: false });
  store.save({ playerId: ID, name: 'Alice', score: 4, toilet: true });
  store.clear();
  assert.deepEqual(store.load(), { off: null, on: null });
  assert.equal(storage.getItem('k'), null);
  createSubmitStore(boom, 'k').clear();
});

test('createSubmitStore keeps the last confirmed submit of each kind and ignores junk', () => {
  const st = fakeStorage();
  const store = createSubmitStore(st, 'lb');
  assert.deepEqual(store.load(), { off: null, on: null });
  const rec = store.save({ playerId: ID, name: 'Alice', score: 41, toilet: 1, level: 2 });
  assert.deepEqual(rec, { playerId: ID, name: 'Alice', score: 41, toilet: true, level: 2 });
  assert.deepEqual(store.load(), { off: null, on: rec });
  const off = store.save({ playerId: ID, name: 'Alice', score: 50, toilet: false, level: 3 });
  assert.deepEqual(store.load(), { off, on: rec }, 'the other kind is kept');
  // A record stored before two rows per player is filed under its own kind.
  st.setItem('lb', JSON.stringify({ playerId: ID, name: 'Old', score: 7, toilet: false, level: 1 }));
  assert.deepEqual(store.load(), { off: { playerId: ID, name: 'Old', score: 7, toilet: false, level: 1 }, on: null });
  assert.equal(st._map.has('lb'), true);
  assert.equal(store.save({ playerId: ID, name: 'Alice', score: -1 }), null);
  st.setItem('lb', 'banana');
  assert.deepEqual(store.load(), { off: null, on: null });
});

test('createSubmitStore survives a throwing or missing storage', () => {
  const s = createSubmitStore(boom, 'lb');
  assert.deepEqual(s.load(), { off: null, on: null });
  assert.deepEqual(s.save({ playerId: ID, name: 'A', score: 1 }), { playerId: ID, name: 'A', score: 1, toilet: false, level: 1 });
  const u = createSubmitStore(undefined, 'lb');
  assert.deepEqual(u.load(), { off: null, on: null });
  assert.ok(u.save({ playerId: ID, name: 'A', score: 1 }));
});

test('submitPlans gives one plan per kind the player has a best for, each against its own confirmed record', () => {
  const both = named([{ score: 41, toilet: false }, { score: 30, toilet: true, level: 2 }]);
  const plans = submitPlans(both, { off: null, on: null });
  assert.deepEqual(plans, [
    { playerId: ID, name: 'Alice', score: 41, toilet: false, level: 1 },
    { playerId: ID, name: 'Alice', score: 30, toilet: true, level: 2 },
  ]);
  assert.deepEqual(submitPlans(both, { off: plans[0], on: null }), [plans[1]], 'the confirmed kind is not re-posted');
  assert.deepEqual(submitPlans(both, { off: plans[0], on: plans[1] }), [], 'nothing new');
  assert.deepEqual(submitPlans(named([{ score: 9, toilet: true }]), null), [{ playerId: ID, name: 'Alice', score: 9, toilet: true, level: 1 }], 'toilet runs only: one plan');
  assert.deepEqual(submitPlans({ ...both, name: '' }, null), [], 'no name: nothing');
  // A better toilet run does not hide the off-toilet best, and vice versa.
  const toiletLeads = named([{ score: 60, toilet: true }, { score: 20, toilet: false }]);
  assert.deepEqual(submitPlans(toiletLeads, null).map((p) => [p.toilet, p.score]), [[false, 20], [true, 60]]);
});

test('fetchRank asks for the toilet row when told to', async () => {
  const fetch = fakeFetch({ body: { rank: 2, total: 9, score: 30, toilet: true, level: 2 } });
  assert.deepEqual(await fetchRank(ID, true, { fetch, config }), { rank: 2, total: 9, score: 30, toilet: true, level: 2 });
  assert.deepEqual(fetch.calls[0].body, { p_player_id: ID, p_toilet: true });
});

test('LEADERBOARD.maxScore matches the score cap in db/schema.sql (column CHECK and submit_score)', async () => {
  const { readFileSync } = await import('node:fs');
  const sql = readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8');
  const check = sql.match(/score\s+int\s+not null check \(score between 0 and (\d+)\)/);
  const guard = sql.match(/p_score > (\d+) then/);
  assert.ok(check && guard, 'both caps found in schema.sql');
  assert.equal(Number(check[1]), LEADERBOARD.maxScore);
  assert.equal(Number(guard[1]), LEADERBOARD.maxScore);
});

test('TUNING.levels.lastLevel matches the 🏆 level cap in db/schema.sql (every column CHECK and submit_score) (plan 30)', async () => {
  const { readFileSync } = await import('node:fs');
  const sql = readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8');
  const checks = [...sql.matchAll(/level\s+int not null default 1 check \(level between 1 and (\d+)\)/g)].map((m) => Number(m[1]));
  const constraint = sql.match(/add constraint scores_level_check check \(level between 1 and (\d+)\)/);
  const guard = sql.match(/p_level < 1 or p_level > (\d+) then/);
  assert.ok(checks.length >= 2 && constraint && guard, 'the column CHECKs, the re-applied constraint and the guard found in schema.sql');
  for (const n of [...checks, Number(constraint[1]), Number(guard[1])]) assert.equal(n, TUNING.levels.lastLevel);
});

// ---------------------------------------------------------------------------
// withOwnRows (plan 30): the player's own rows at their ranks, when the top list left them out

const r = (name, score, toilet = false, level = 3) => ({ name, score, toilet, level });
const at = (rank, score, toilet = false, level = 3) => ({ rank, total: 9, score, toilet, level });

test('withOwnRows leaves the list as it is when each own rank already holds the own row (a visible player)', () => {
  const rows = [r('Alice', 90), r('Bob', 80, true), r('Me', 70), r('Cy', 60)];
  assert.deepEqual(withOwnRows(rows, [at(3, 70), null], 'Me', 10), rows);
  assert.deepEqual(withOwnRows(rows, [at(3, 70), at(12, 5, true)], 'Me', 10), rows, 'a rank below the window is the footer\'s, as before');
  assert.deepEqual(withOwnRows(rows, [at(3, 70)], 'Typed rename', 10), rows, 'matched on score and 🚽, never the name: a rename mid-sync splices nothing');
  assert.equal(withOwnRows(null, [at(1, 70)], 'Me', 10), null, 'an unreachable board stays unreachable');
});

test('withOwnRows splices the own row in at its rank when the list holds another row there, and keeps the limit', () => {
  const rows = [r('Alice', 90), r('Bob', 80), r('Cy', 60)];
  assert.deepEqual(withOwnRows(rows, [at(1, 95, false, 6), null], 'Me', 10), [r('Me', 95, false, 6), ...rows], 'at rank 1');
  assert.deepEqual(withOwnRows(rows, [at(2, 85)], 'Me', 10), [rows[0], r('Me', 85), rows[1], rows[2]], 'mid-list');
  assert.deepEqual(withOwnRows(rows, [at(4, 50)], 'Me', 10), [...rows, r('Me', 50)], 'just after the last row');
  assert.deepEqual(withOwnRows(rows, [at(2, 80, true)], 'Me', 10), [rows[0], r('Me', 80, true), rows[1], rows[2]], 'the same score on the toilet is another row');
  assert.deepEqual(withOwnRows(rows, [at(1, 95), at(3, 70, true)], 'Me', 10), [r('Me', 95), rows[0], r('Me', 70, true), rows[1], rows[2]], 'both rows, in rank order');
  assert.deepEqual(withOwnRows(rows, [at(3, 70, true), at(1, 95)], 'Me', 10), [r('Me', 95), rows[0], r('Me', 70, true), rows[1], rows[2]], 'whichever order the ranks come in');
  assert.deepEqual(withOwnRows(rows, [at(1, 95)], 'Me', 3), [r('Me', 95), rows[0], rows[1]], 'the list stays at the limit');
  assert.deepEqual(withOwnRows(rows, [at(6, 10)], 'Me', 10), rows, 'a rank past the end of a short list: nothing to splice');
  assert.deepEqual(rows, [r('Alice', 90), r('Bob', 80), r('Cy', 60)], 'the input list is not changed');
});

// ---------------------------------------------------------------------------
// Tournaments (🏅): submitTournament, fetchTournamentBoard, the queue

const TID = 'TTTTTTTTTTTTTTTTTTTTTT';
const HOST = 'HHHHHHHHHHHHHHHHHHHHHH';
const payload = (id = TID) => ({ id, levelPipes: [10, 25], players: [{ id: ID, name: 'Alice' }, { id: null, name: null }, { id: null, name: null }], matches: [] });

test('submitTournament posts the payload and host id to submit_tournament', async () => {
  const fetch = fakeFetch({ body: '"ok"' });
  assert.equal(await submitTournament(payload(), HOST, { fetch, config }), 'ok');
  assert.equal(fetch.calls.length, 1);
  assert.equal(fetch.calls[0].url, 'https://x.example/rest/v1/rpc/submit_tournament');
  assert.equal(fetch.calls[0].method, 'POST');
  assert.deepEqual(fetch.calls[0].body, { p_host_id: HOST, p_tournament: payload() });
});

test('submitTournament: ok / duplicate / empty → ok; a refused bracket → rejected; anything else → keep', async () => {
  const at = (status, body) => submitTournament(payload(), HOST, { fetch: fakeFetch({ status, body }), config });
  assert.equal(await at(200, '"ok"'), 'ok');
  assert.equal(await at(200, '"duplicate"'), 'ok', 'the server already had it');
  assert.equal(await at(204, ''), 'ok');
  assert.equal(await at(400, { message: 'bad tournament: final side 0' }), 'rejected');
  assert.equal(await at(400, { message: 'bad host id' }), 'rejected');
  assert.equal(await at(400, { message: 'rate limited' }), 'keep', 'paced: next sync');
  assert.equal(await at(404, { message: 'Could not find the function public.submit_tournament' }), 'keep', 'schema not applied yet: wait');
  assert.equal(await at(500, 'oops'), 'keep');
  const never = (url, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))));
  assert.equal(await submitTournament(payload(), HOST, { fetch: never, config }), 'keep', 'a timeout');
  assert.equal(await submitTournament(payload(), HOST, { fetch: fakeFetch(), config: { ...config, dataApi: '' } }), 'keep', 'board disabled');
  assert.equal(await submitTournament(payload('short'), HOST, { fetch: fakeFetch(), config }), 'rejected', 'a malformed entry is never sent');
  assert.equal(await submitTournament(payload(), 'nope', { fetch: fakeFetch(), config }), 'rejected');
});

test('fetchTournamentBoard: the rows in rank order with me, or null on junk / failure', async () => {
  const rows = [
    { rank: 2, name: 'Bob', best_score: 40, gold: 1, silver: 0, bronze: 0, events: 2, me: false },
    { rank: 1, name: 'Alice', best_score: 30, gold: 2, silver: 1, bronze: 0, events: 3, me: true },
  ];
  const fetch = fakeFetch({ body: rows });
  const out = await fetchTournamentBoard(ID, { fetch, config });
  assert.deepEqual(out, [
    { rank: 1, name: 'Alice', best: 30, gold: 2, silver: 1, bronze: 0, events: 3, me: true },
    { rank: 2, name: 'Bob', best: 40, gold: 1, silver: 0, bronze: 0, events: 2, me: false },
  ]);
  assert.equal(fetch.calls[0].url, 'https://x.example/rest/v1/rpc/tournament_board');
  assert.deepEqual(fetch.calls[0].body, { p_player_id: ID, p_limit: config.limit });
  const anon = fakeFetch({ body: [] });
  assert.deepEqual(await fetchTournamentBoard(null, { fetch: anon, config }), []);
  assert.deepEqual(anon.calls[0].body, { p_player_id: null, p_limit: config.limit }, 'no id: no caller row');
  assert.equal(await fetchTournamentBoard(ID, { fetch: fakeFetch({ body: [{ ...rows[0], gold: -1 }] }), config }), null);
  assert.deepEqual(await fetchTournamentBoard(ID, { fetch: fakeFetch({ body: [{ ...rows[0], name: '' }] }), config }), [], 'a row with no name to show is left out (plan 71, D2)');
  assert.equal(await fetchTournamentBoard(ID, { fetch: fakeFetch({ status: 500 }), config }), null);
});

test('tournament queue: once per id, oldest first, capped, junk dropped, survives throwing storage', () => {
  const storage = fakeStorage();
  const q = createTournamentQueue(storage, { key: 'k', max: 3 });
  assert.deepEqual(q.load(), []);
  assert.equal(q.add(payload('a'.repeat(22)), 'nope'), null, 'a bad host id is not queued');
  for (const c of 'abcd') q.add(payload(c.repeat(22)), HOST);
  q.add(payload('b'.repeat(22)), HOST);
  assert.deepEqual(q.load().map((e) => e.payload.id[0]), ['b', 'c', 'd'], 'the oldest went; no repeats');
  assert.equal(q.outcome('c'.repeat(22)), 'queued');
  assert.equal(q.outcome('z'.repeat(22)), null);
  storage.setItem('k', JSON.stringify([{ payload: payload('e'.repeat(22)), hostId: HOST }, { junk: true }, 'x']));
  assert.equal(q.load().length, 1);
  storage.setItem('k', '{not json');
  assert.deepEqual(q.load(), []);
  const broken = createTournamentQueue(boom, { key: 'k' });
  assert.deepEqual(broken.load(), []);
  assert.ok(broken.add(payload(), HOST), 'add does not throw');
});

test('tournament queue drain: in order, stops at the first keep, records outcomes, one drain at a time', async () => {
  const storage = fakeStorage();
  const q = createTournamentQueue(storage, { key: 'k' });
  for (const c of 'abc') q.add(payload(c.repeat(22)), HOST);
  const answers = { a: 'ok', b: 'rejected', c: 'keep' };
  const seen = [];
  const submit = async (p) => {
    seen.push(p.id[0]);
    await new Promise((r) => setTimeout(r, 5));
    return answers[p.id[0]];
  };
  const [first, second] = [q.drain(submit), createTournamentQueue(storage, { key: 'k' }).drain(submit)];
  assert.equal(first, second, 'a second drain on the same storage joins the first');
  assert.equal(await first, 2);
  assert.deepEqual(seen, ['a', 'b', 'c'], 'each posted once, in order');
  assert.equal(q.outcome('a'.repeat(22)), 'sent');
  assert.equal(q.outcome('b'.repeat(22)), 'rejected');
  assert.equal(q.outcome('c'.repeat(22)), 'queued', 'kept for the next sync');
  answers.c = 'ok';
  q.add(payload('d'.repeat(22)), HOST);
  answers.d = 'keep';
  assert.equal(await q.drain(async (p) => (p.id[0] === 'c' ? 'ok' : (() => { throw new Error('boom'); })())), 1, 'a throwing submit counts as keep');
  assert.deepEqual(q.load().map((e) => e.payload.id[0]), ['d']);
});

// ---------------------------------------------------------------------------
// Daily Dump (🌞): submitDailyScore, fetchDailyBoard

const DPID = 'PPPPPPPPPPPPPPPPPPPPPP';
const dentry = (over = {}) => ({ day: '2026-11-10', playerId: DPID, score: 87, level: 5, pipes: 60, name: 'Alice', ...over });

test('submitDailyScore posts the entry to submit_daily_score as p_* arguments', async () => {
  const fetch = fakeFetch({ body: '"ok"' });
  assert.equal(await submitDailyScore(dentry(), { fetch, config }), 'ok');
  assert.equal(fetch.calls.length, 1);
  assert.equal(fetch.calls[0].url, 'https://x.example/rest/v1/rpc/submit_daily_score');
  assert.equal(fetch.calls[0].method, 'POST');
  assert.deepEqual(fetch.calls[0].body, { p_player_id: DPID, p_name: 'Alice', p_day: '2026-11-10', p_score: 87, p_level: 5, p_pipes: 60 });
});

test('submitDailyScore: ok / duplicate / empty → ok; name taken → nameTaken; a refusal → rejected; anything else → keep', async () => {
  const at = (status, body) => submitDailyScore(dentry(), { fetch: fakeFetch({ status, body }), config });
  assert.equal(await at(200, '"ok"'), 'ok');
  assert.equal(await at(200, '"duplicate"'), 'ok', 'the first post of the day is already there');
  assert.equal(await at(204, ''), 'ok');
  assert.equal(await at(400, { message: 'name taken' }), 'nameTaken');
  for (const m of ['bad day', 'bad level', 'bad score', 'bad pipes', 'bad player id', 'bad name']) assert.equal(await at(400, { message: m }), 'rejected', m);
  assert.equal(await at(404, { message: 'Could not find the function public.submit_daily_score' }), 'keep', 'schema not applied yet: wait');
  assert.equal(await at(500, 'oops'), 'keep');
  const never = (url, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))));
  assert.equal(await submitDailyScore(dentry(), { fetch: never, config }), 'keep', 'a timeout');
  assert.equal(await submitDailyScore(dentry(), { fetch: fakeFetch(), config: { ...config, dataApi: '' } }), 'keep', 'board disabled');
  for (const bad of [{ name: null }, { name: '' }, { day: 'today' }, { playerId: 'short' }, { score: -1 }, { score: LEADERBOARD.dailyMaxScore + 1 }]) {
    const fetch = fakeFetch();
    assert.equal(await submitDailyScore(dentry(bad), { fetch, config }), 'rejected', JSON.stringify(bad));
    assert.equal(fetch.calls.length, 0, 'a malformed entry is never sent');
  }
});

test('fetchDailyBoard: the rows in rank order with me and the total, or null on junk / failure', async () => {
  const row = (rank, over = {}) => ({ rank, name: `N${rank}`, score: 100 - rank, level: 5, pipes: 50, me: false, total: 30, ...over });
  const fetch = fakeFetch({ body: [row(2), row(1), row(30, { me: true })] });
  const rows = await fetchDailyBoard(DPID, '2026-11-10', { fetch, config });
  assert.deepEqual(rows.map((r) => [r.rank, r.me, r.total]), [[1, false, 30], [2, false, 30], [30, true, 30]]);
  assert.equal(fetch.calls[0].url, 'https://x.example/rest/v1/rpc/daily_board');
  assert.deepEqual(fetch.calls[0].body, { p_player_id: DPID, p_day: '2026-11-10', p_limit: config.limit });
  const loose = fakeFetch({ body: [] });
  assert.deepEqual(await fetchDailyBoard('nope', 'garbage', { fetch: loose, config }), []);
  assert.deepEqual(loose.calls[0].body, { p_player_id: null, p_day: null, p_limit: config.limit }, 'a bad id or day is sent as null (the server picks today)');
  assert.deepEqual(await fetchDailyBoard(DPID, null, { fetch: fakeFetch({ body: [row(1, { name: '' })] }), config }), [], 'a row with no name to show is left out (plan 71, D2)');
  assert.equal(await fetchDailyBoard(DPID, null, { fetch: fakeFetch({ body: [row(1, { name: 7 })] }), config }), null, 'one junk row → null');
  assert.equal(await fetchDailyBoard(DPID, null, { fetch: fakeFetch({ body: [row(1, { score: 'x' })] }), config }), null);
  assert.equal(await fetchDailyBoard(DPID, null, { fetch: fakeFetch({ status: 500, body: 'x' }), config }), null);
  assert.equal(await fetchDailyBoard(DPID, null, { fetch: fakeFetch(), config: { ...config, dataApi: '' } }), null);
});

// ---------------------------------------------------------------------------
// Player profiles (plan 08): the career store, submitCounters, claimAchievements, fetchPlayerStats

const BATCH1 = 'BBBBBBBBBBBBBBBBBBBBB1';
const BATCH2 = 'BBBBBBBBBBBBBBBBBBBBB2';

test('career store: runs add up as pending; one batch goes out and is resent unchanged until confirmed', () => {
  const storage = fakeStorage();
  const c = createCareerStore(storage, 'k');
  assert.equal(c.beginBatch(() => BATCH1), null, 'nothing to send');
  c.addRun({ games: 1, sumScore: 40, maxLevel: 2 });
  c.addRun({ games: 1, sumScore: 10, maxLevel: 3, fiber: 2 });
  assert.deepEqual(c.totals(), { games: 2, sumScore: 50, maxLevel: 3, fiber: 2 });
  const b = c.beginBatch(() => BATCH1);
  assert.deepEqual(b, { batch: BATCH1, counters: { games: 2, sumScore: 50, maxLevel: 3, fiber: 2 } });
  c.addRun({ games: 1, deaths: 1 });
  assert.deepEqual(c.beginBatch(() => BATCH2), b, 'a lost reply: the same batch again, later runs wait');
  assert.deepEqual(c.totals(ID), { games: 3, sumScore: 50, maxLevel: 3, fiber: 2, deaths: 1 }, 'in flight + pending, before any server totals');
  c.confirmBatch('CCCCCCCCCCCCCCCCCCCCCC', { games: 99 }, ID);
  assert.deepEqual(c.load().inflight, b, 'another batch id confirms nothing');
  c.confirmBatch(BATCH1, { games: 12, sumScore: 500, maxLevel: 6, fiber: 2 }, ID);
  assert.equal(c.load().inflight, null);
  assert.deepEqual(c.totals(ID), { games: 13, sumScore: 500, maxLevel: 6, fiber: 2, deaths: 1 }, "the server's totals (every device) + what waits here");
  assert.deepEqual(c.totals('OTHERxxxxxxxxxxxxxxxxx'), { games: 1, deaths: 1 }, "another player's view ignores this player's server totals");
  assert.deepEqual(c.beginBatch(() => BATCH2), { batch: BATCH2, counters: { games: 1, deaths: 1 } });
  c.dropBatch(BATCH2);
  assert.equal(c.load().inflight, null, 'a refused batch is dropped');
  c.clearBase();
  assert.deepEqual(c.totals(ID), {}, 'a Load forgets the server totals');
  c.setBase(ID, { games: 5 });
  assert.deepEqual(c.totals(ID), { games: 5 });
  assert.deepEqual(createCareerStore(storage, 'k').load().base, { id: ID, counters: { games: 5 } }, 'stored');
  assert.equal(c.beginBatch(() => 'not an id'), null, 'a bad batch id makes no batch');
});

test('career store: unlocks queue claims; the server settles them, closes quests, and teaches its own', () => {
  const c = createCareerStore(fakeStorage(), 'k');
  assert.deepEqual(c.unlock(['win_game', 'score_10', 'Bad Id'], '2026-11-11'), ['win_game', 'score_10']);
  assert.deepEqual(c.unlock(['win_game'], '2026-11-12'), [], 'already unlocked');
  assert.deepEqual(c.unlock(['level_2'], 'not a day'), []);
  assert.deepEqual(c.unlocked(), { win_game: '2026-11-11', score_10: '2026-11-11' });
  assert.deepEqual(c.claims(), ['win_game', 'score_10']);
  c.unlock(['quest_x'], '2026-11-11');
  c.settleClaims(['win_game'], ['quest_x']);
  assert.deepEqual(c.claims(), ['score_10']);
  assert.equal('quest_x' in c.unlocked(), false, 'a closed quest is forgotten');
  c.mergeUnlocked([{ id: 'score_10', at: '2026-11-01' }, { id: 'fart_100', at: '2026-11-05' }, { id: 'junk', at: 'x' }]);
  assert.deepEqual(c.unlocked(), { win_game: '2026-11-11', score_10: '2026-11-01', fart_100: '2026-11-05' }, 'the earlier day kept; a badge from another device learned');
  assert.deepEqual(c.claims(), [], 'the server already has score_10');
  c.unlock(['level_3'], '2026-11-11');
  c.dropClaims(['level_3']);
  assert.deepEqual(c.claims(), []);
  assert.equal(c.unlocked().level_3, '2026-11-11', 'a dropped claim keeps the badge on the device');
  c.clear();
  assert.deepEqual(c.load(), { v: 1, base: null, pending: {}, inflight: null, unlocked: {}, claims: [], lastRunAt: null, winTimes: [] });
});

test('career store: junk in storage and storage that throws never break it', () => {
  const storage = fakeStorage();
  storage.setItem('k', '{not json');
  assert.deepEqual(createCareerStore(storage, 'k').load().pending, {});
  storage.setItem('k', JSON.stringify({ pending: { games: 'x', fiber: 2 }, inflight: { batch: 'short', counters: { games: 1 } }, unlocked: { ok_id: '2026-11-11', BAD: '2026-11-11' }, claims: ['ok_id', 'not_unlocked'] }));
  assert.deepEqual(createCareerStore(storage, 'k').load(), { v: 1, base: null, pending: { fiber: 2 }, inflight: null, unlocked: { ok_id: '2026-11-11' }, claims: ['ok_id'], lastRunAt: null, winTimes: [] });
  const c = createCareerStore(boom, 'k');
  c.addRun({ games: 1 });
  assert.deepEqual(c.totals(), {});
  assert.doesNotThrow(() => c.clear());
});

test('submitCounters posts the batch and reads the totals; a refusal drops it, anything else keeps it', async () => {
  const fetch = fakeFetch({ status: 200, body: { games: 7, fiber: 3, bad: -1 } });
  assert.deepEqual(await submitCounters(ID, BATCH1, { games: 2, fiber: 3 }, { fetch, config }), { status: 'ok', totals: { games: 7, fiber: 3 } });
  assert.equal(fetch.calls[0].url, 'https://x.example/rest/v1/rpc/submit_counters');
  assert.deepEqual(fetch.calls[0].body, { p_player_id: ID, p_batch: BATCH1, p_counters: { games: 2, fiber: 3 } });
  const answer = (status, message) => submitCounters(ID, BATCH1, { games: 1 }, { fetch: fakeFetch({ status, body: { message } }), config });
  assert.deepEqual(await answer(400, 'bad counters: totals'), { status: 'rejected' });
  assert.deepEqual(await answer(400, 'bad batch'), { status: 'rejected' });
  assert.deepEqual(await answer(400, 'rate limited'), { status: 'keep' });
  assert.deepEqual(await answer(404, 'function not found'), { status: 'keep' }, 'not deployed yet');
  assert.deepEqual(await submitCounters(ID, BATCH1, { games: 1 }, { fetch: async () => { throw new Error('offline'); }, config }), { status: 'keep' });
  assert.deepEqual(await submitCounters(ID, BATCH1, {}, { fetch, config }), { status: 'rejected' }, 'nothing to send');
  assert.deepEqual(await submitCounters('short', BATCH1, { games: 1 }, { fetch, config }), { status: 'rejected' });
});

test('claimAchievements: stored and closed lists; a refusal is rejected; offline is null', async () => {
  const fetch = fakeFetch({ status: 200, body: { stored: ['win_game', 'BAD'], closed: ['quest_x'] } });
  assert.deepEqual(await claimAchievements(ID, ['win_game', 'win_game', 'quest_x', 'Nope'], { fetch, config }), { stored: ['win_game'], closed: ['quest_x'] });
  assert.deepEqual(fetch.calls[0].body, { p_player_id: ID, p_ids: ['win_game', 'quest_x'] });
  assert.equal(await claimAchievements(ID, ['a'], { fetch: fakeFetch({ status: 400, body: { message: 'bad ids: too many achievements' } }), config }), 'rejected');
  assert.equal(await claimAchievements(ID, ['a'], { fetch: fakeFetch({ status: 500, body: '' }), config }), null);
  assert.equal(await claimAchievements(ID, [], { fetch, config }), 'rejected');
});

test('fetchPlayerStats asks by id or by name, and cleans the answer', async () => {
  const body = {
    found: true,
    name: 'Alice',
    single: { games: 4, bestScore: 260, wins: 1, maxLevel: 4, avgLevel: 2.5, avgScore: 50, extra: 1 },
    daily: { dumps: 3, gold: 1, silver: 1, bronze: 0 },
    tournament: { events: 3, gold: 1, silver: 0, bronze: 2, rival: { name: 'Bob', meetings: 3, losses: 2 } },
    counters: { games: 4, fiber: 9, bad: 'x' },
    achievements: [{ id: 'win_game', at: '2026-11-09' }, { id: 'BAD', at: '2026-11-09' }],
    tags: ['new', 'admin', 'dev'],
    education: { grade: 92.5, runs: 4, badges: { edu_grade_a: '2026-11-12', score_10: '2026-11-12', edu_perfect: 'soon' }, right: 99 },
  };
  const fetch = fakeFetch({ status: 200, body });
  const p = await fetchPlayerStats({ name: 'Alice' }, { fetch, config });
  assert.deepEqual(fetch.calls[0].body, { p_player_id: null, p_name: 'Alice' });
  assert.deepEqual(p, {
    found: true,
    name: 'Alice',
    single: { games: 4, bestScore: 260, wins: 1, maxLevel: 4, avgLevel: 2.5, avgScore: 50 },
    daily: { dumps: 3, gold: 1, silver: 1, bronze: 0 },
    tournament: { events: 3, gold: 1, silver: 0, bronze: 2, rival: { name: 'Bob', meetings: 3, losses: 2 } },
    counters: { games: 4, fiber: 9 },
    achievements: [{ id: 'win_game', at: '2026-11-09' }],
    tags: ['dev', 'new'],
    education: { grade: 92.5, runs: 4, badges: { edu_grade_a: '2026-11-12' } },
    streaks: null,
    trial: null,
    advent: null,
  });
  // streaks (plan 34, 34.14): whole days, now never above best; null from a server before 34.14.
  const streaksOf = async (streaks) => (await fetchPlayerStats({ name: 'Alice' }, { fetch: fakeFetch({ status: 200, body: { ...body, streaks } }), config })).streaks;
  assert.deepEqual(await streaksOf({ single: { now: 2, best: 9 }, daily: { now: 7, best: 7 } }), { single: { now: 2, best: 9 }, daily: { now: 7, best: 7 } });
  assert.deepEqual(await streaksOf({ single: { now: 5, best: 3 }, daily: { now: -1, best: 'x' } }), { single: { now: 3, best: 3 }, daily: { now: 0, best: 0 } });
  assert.equal(await streaksOf('x'), null);
  // education: null for a player who does not share (or junk); a grade out of range reads as none.
  const eduOf = async (education) => (await fetchPlayerStats({ name: 'Alice' }, { fetch: fakeFetch({ status: 200, body: { ...body, education } }), config })).education;
  assert.equal(await eduOf(null), null);
  assert.equal(await eduOf(undefined), null);
  assert.equal(await eduOf('yes'), null);
  assert.equal(await eduOf([1]), null);
  assert.deepEqual(await eduOf({ grade: null, runs: 0, badges: {} }), { grade: null, runs: 0, badges: {} }, 'shared, nothing graded yet');
  assert.deepEqual(await eduOf({ grade: 140, runs: -2, badges: 'x' }), { grade: null, runs: 0, badges: {} });
  await fetchPlayerStats({ id: ID, name: 'Alice' }, { fetch, config });
  assert.deepEqual(fetch.calls[1].body, { p_player_id: ID, p_name: null }, 'the id wins');
  assert.deepEqual(await fetchPlayerStats({ name: 'Nobody' }, { fetch: fakeFetch({ status: 200, body: { found: false } }), config }), { found: false });
  assert.equal(await fetchPlayerStats({ name: 'X' }, { fetch: fakeFetch({ status: 500 }), config }), null, 'offline');
  assert.equal(await fetchPlayerStats({ name: 'X' }, { fetch: fakeFetch({ status: 200, body: [1] }), config }), null, 'junk');
  assert.equal(await fetchPlayerStats({}, { fetch, config }), null, 'nobody asked for');
  const bare = await fetchPlayerStats({ id: ID }, { fetch: fakeFetch({ status: 200, body: { found: true, name: null } }), config });
  assert.deepEqual(bare.single, { games: 0, bestScore: 0, wins: 0, maxLevel: 0, avgLevel: null, avgScore: null }, 'an older server without bestScore reads 0');
  assert.equal(bare.tournament.rival, null);
});

test('career store: markRun keeps the last run time and the wins of the last 7 days (🧱 / 🏃)', () => {
  const c = createCareerStore(fakeStorage(), 'k');
  const day = 86400000;
  const t0 = Date.parse('2026-11-01T10:00:00Z');
  assert.deepEqual(c.markRun(t0, true), { prevRunAt: null, winTimes: [t0] }, 'the first run: no earlier one');
  assert.deepEqual(c.markRun(t0 + day, false), { prevRunAt: t0, winTimes: [t0] }, 'a loss adds no win');
  const r = c.markRun(t0 + 8 * day, true);
  assert.equal(r.prevRunAt, t0 + day);
  assert.deepEqual(r.winTimes, [t0 + 8 * day], 'wins older than 7 days are dropped');
  for (let i = 0; i < 40; i += 1) c.markRun(t0 + 8 * day + i * 1000, true);
  assert.equal(c.load().winTimes.length, 30, 'at most 30 kept');
});

// ---------------------------------------------------------------------------
// The 📚 education board (plan 21, step B2): the share record and its calls.

const ROUND = '2026-11-13T10:11:12.123+00:00';
const ROUND2 = '2026-11-14T08:00:00.5+00:00';
const record = (gradedRuns, gradeSum, badges = {}) => ({ counters: { gradedRuns, gradeSum }, badges });
const ids = (...names) => {
  const list = names.map((n) => n.padEnd(22, '_'));
  let i = 0;
  return () => list[i++] ?? `Z${String(i).padStart(21, '0')}`;
};

test('createEduShareStore: off until turned on; a round starts from zero and sends the whole record', () => {
  const storage = fakeStorage();
  const s = createEduShareStore(storage, 'k');
  const off = { v: 1, on: false, sharedAt: null, name: null, sent: { runs: 0, gradeSum: 0 }, sentBadges: [], inflight: null };
  assert.deepEqual(s.load(), off);
  assert.equal(s.beginBatch(record(4, 36000), ids('B1')), null, 'off: nothing to send');
  s.turnOn(ROUND, 'Alice');
  assert.deepEqual(s.load(), { ...off, on: true, sharedAt: ROUND, name: 'Alice' });
  const b1 = s.beginBatch(record(4, 36000, { edu_grade_a: '2026-11-12', score_10: '2026-11-12' }), ids('B1'));
  assert.deepEqual(b1, { batch: 'B1'.padEnd(22, '_'), runs: 4, gradeSum: 36000, badges: { edu_grade_a: '2026-11-12' } }, 'the whole record, edu_ badges only');
  assert.deepEqual(s.beginBatch(record(9, 80000), ids('B2')), b1, 'a batch in flight is resent unchanged, whatever was played since');
  assert.deepEqual(createEduShareStore(storage, 'k').load().inflight, b1, 'stored');
  s.confirmBatch('other'.padEnd(22, '_'));
  assert.deepEqual(s.load().inflight, b1, 'another id confirms nothing');
  s.confirmBatch(b1.batch);
  assert.deepEqual(s.load(), { ...off, on: true, sharedAt: ROUND, name: 'Alice', sent: { runs: 4, gradeSum: 36000 }, sentBadges: ['edu_grade_a'] });
  assert.equal(s.beginBatch(record(4, 36000, { edu_grade_a: '2026-11-12' }), ids('B2')), null, 'nothing new');
  // Two more graded runs and a badge: only what is new.
  assert.deepEqual(s.beginBatch(record(6, 53500, { edu_grade_a: '2026-11-12', edu_perfect: '2026-11-13' }), ids('B2')), { batch: 'B2'.padEnd(22, '_'), runs: 2, gradeSum: 17500, badges: { edu_perfect: '2026-11-13' } });
  s.confirmBatch('B2'.padEnd(22, '_'));
  // A badge with no graded run (🏳️) is a batch too.
  assert.deepEqual(s.beginBatch(record(6, 53500, { edu_grade_a: 'x', edu_perfect: '2026-11-13', edu_drop_out: '2026-11-14' }), ids('B3')), { batch: 'B3'.padEnd(22, '_'), runs: 0, gradeSum: 0, badges: { edu_drop_out: '2026-11-14' } });
  // The server will never take it: counted as sent, not built again.
  s.dropBatch('B3'.padEnd(22, '_'));
  assert.equal(s.beginBatch(record(6, 53500, { edu_drop_out: '2026-11-14' }), ids('B4')), null);
  // Restart (another round): from zero under it, the name kept.
  s.restart(ROUND2);
  assert.deepEqual(s.load(), { ...off, on: true, sharedAt: ROUND2, name: 'Alice' });
  assert.equal(s.beginBatch(record(6, 53500), ids('B5')).runs, 6, 'the whole record again');
  s.turnOff();
  assert.deepEqual(s.load(), off);
  s.clear();
  assert.equal(storage._map.has('k'), false);
});

test('createEduShareStore: a long record goes 50 runs a batch, the grade sum split in whole numbers and exact in total; a shrunken record sends nothing', () => {
  const s = createEduShareStore(fakeStorage(), 'k');
  s.turnOn(ROUND, 'Alice');
  const rec = record(120, 987654, { edu_phoenix: '2026-11-13' });
  const sent = [];
  for (let i = 0; i < 5; i += 1) {
    const b = s.beginBatch(rec, ids(`C${i}`));
    if (!b) break;
    assert.ok(b.runs <= 50 && Number.isInteger(b.gradeSum) && b.gradeSum >= 0 && b.gradeSum <= b.runs * 10000, `batch ${i}: ${b.runs} runs, sum ${b.gradeSum}`);
    sent.push(b);
    s.confirmBatch(b.batch);
  }
  assert.deepEqual(sent.map((b) => b.runs), [50, 50, 20]);
  assert.equal(sent.reduce((n, b) => n + b.gradeSum, 0), 987654, 'the batches add up to the record');
  assert.deepEqual(sent.map((b) => Object.keys(b.badges)), [['edu_phoenix'], [], []], 'badges go with the first batch');
  // Every run perfect: each batch is exactly its runs × 10000 (the server's cap).
  const p = createEduShareStore(fakeStorage(), 'k');
  p.turnOn(ROUND);
  const first = p.beginBatch(record(75, 750000), ids('P1'));
  assert.deepEqual([first.runs, first.gradeSum], [50, 500000]);
  p.confirmBatch(first.batch);
  assert.deepEqual([p.beginBatch(record(75, 750000), ids('P2')).runs, p.load().inflight.gradeSum], [25, 250000]);
  // A sum the runs cannot hold (a damaged record) is capped; a record below what was sent sends nothing.
  const d = createEduShareStore(fakeStorage(), 'k');
  d.turnOn(ROUND);
  assert.deepEqual([d.beginBatch(record(2, 99999), ids('D1')).gradeSum], [20000]);
  d.confirmBatch('D1'.padEnd(22, '_'));
  assert.equal(d.beginBatch(record(1, 5000), ids('D2')), null, 'the cards were wiped here: the board keeps what it has');
  assert.equal(d.beginBatch(record(3, 30000), () => 'short'), null, 'a bad batch id makes no batch');
  assert.equal(d.load().inflight, null);
});

test('createEduShareStore: noteShared follows the server; junk in storage reads as off; storage errors never throw', () => {
  const storage = fakeStorage();
  const s = createEduShareStore(storage, 'k');
  s.noteShared(true);
  assert.deepEqual(s.load(), { v: 1, on: true, sharedAt: null, name: null, sent: { runs: 0, gradeSum: 0 }, sentBadges: [], inflight: null }, 'shares, says the server: on, with no round yet');
  s.turnOn(ROUND, 'Alice');
  s.noteShared(true);
  assert.equal(s.load().sharedAt, ROUND, 'already on: unchanged');
  s.setName('Alicia');
  assert.equal(s.load().name, 'Alicia');
  s.noteShared(false);
  assert.equal(s.load().on, false, 'stopped on another device');
  s.setName('Ghost');
  assert.equal(s.load().name, null, 'no name while off');
  storage.setItem('k', '{not json');
  assert.equal(s.load().on, false);
  storage.setItem('k', JSON.stringify({ on: true, sharedAt: 'never', name: 'x'.repeat(17), sent: { runs: -3, gradeSum: 2.5 }, sentBadges: ['edu_a', 'score_10', 7], inflight: { batch: ID, runs: 60, gradeSum: 1, badges: {} } }));
  assert.deepEqual(s.load(), { v: 1, on: true, sharedAt: null, name: null, sent: { runs: 0, gradeSum: 0 }, sentBadges: ['edu_a'], inflight: null }, 'each field cleaned; an impossible batch dropped');
  storage.setItem('k', JSON.stringify({ on: 'yes', sharedAt: ROUND }));
  assert.equal(s.load().on, false, 'only true is on');
  const broken = createEduShareStore(boom, 'k');
  assert.equal(broken.load().on, false);
  assert.doesNotThrow(() => broken.turnOn(ROUND, 'Alice'));
  assert.doesNotThrow(() => broken.clear());
});

test('shareEducation posts the name and the adult box; each refusal has its own status', async () => {
  const ok = fakeFetch({ status: 200, body: JSON.stringify(ROUND) });
  assert.deepEqual(await shareEducation(ID, 'Alice', true, { fetch: ok, config }), { status: 'ok', sharedAt: ROUND });
  assert.equal(ok.calls[0].url, 'https://x.example/rest/v1/rpc/share_education');
  assert.deepEqual(ok.calls[0].body, { p_player_id: ID, p_name: 'Alice', p_adult: true });
  const none = fakeFetch({ status: 200, body: JSON.stringify(ROUND) });
  assert.deepEqual(await shareEducation(ID, 'Alice', false, { fetch: none, config }), { status: 'notAdult' });
  assert.deepEqual(await shareEducation(ID, 'Alice', 'yes', { fetch: none, config }), { status: 'notAdult' }, 'only true is a yes');
  assert.deepEqual(await shareEducation('short', 'Alice', true, { fetch: none, config }), { status: 'rejected' });
  assert.deepEqual(await shareEducation(ID, 'x'.repeat(17), true, { fetch: none, config }), { status: 'rejected' }, 'too long for a username');
  assert.deepEqual(await shareEducation(ID, '  ', true, { fetch: none, config }), { status: 'rejected' }, 'no name');
  assert.equal(none.calls.length, 0, 'none of those is sent');
  const refused = (message, status = 400) => shareEducation(ID, 'Alice', true, { fetch: fakeFetch({ status, body: { message } }), config });
  assert.deepEqual(await refused('closed'), { status: 'closed' });
  assert.deepEqual(await refused('not adult'), { status: 'notAdult' });
  assert.deepEqual(await refused('name taken'), { status: 'nameTaken' });
  assert.deepEqual(await refused('bad name'), { status: 'rejected' });
  assert.deepEqual(await refused('Could not find the function', 404), { status: 'offline' }, 'not deployed yet');
  assert.deepEqual(await refused('something else'), { status: 'offline' });
  assert.deepEqual(await refused('too soon'), { status: 'offline' }, "the server's 5 s pace (plan 25, A4): try again later");
  assert.deepEqual(await shareEducation(ID, 'Alice', true, { fetch: async () => { throw new Error('down'); }, config }), { status: 'offline' });
  assert.deepEqual(await shareEducation(ID, 'Alice', true, { fetch: fakeFetch({ status: 200, body: JSON.stringify('soon') }), config }), { status: 'offline' }, 'an answer that is no round');
});

test('shareEducation and the invitation (plan 28, 2.4): a code goes as p_invite, trimmed, only when given; "needs invite" has its own status', async () => {
  const ok = fakeFetch({ status: 200, body: JSON.stringify(ROUND) });
  assert.deepEqual(await shareEducation(ID, 'Alice', true, { fetch: ok, config, invite: '  the-invite-code-2026 ' }), { status: 'ok', sharedAt: ROUND });
  assert.deepEqual(ok.calls[0].body, { p_player_id: ID, p_name: 'Alice', p_adult: true, p_invite: 'the-invite-code-2026' });
  const blank = fakeFetch({ status: 200, body: JSON.stringify(ROUND) });
  await shareEducation(ID, 'Alice', true, { fetch: blank, config, invite: '   ' });
  assert.deepEqual(blank.calls[0].body, { p_player_id: ID, p_name: 'Alice', p_adult: true }, 'a blank code is no code');
  assert.deepEqual(await shareEducation(ID, 'Alice', true, { fetch: fakeFetch({ status: 400, body: { message: 'needs invite' } }), config }), { status: 'needsInvite' });
  const long = fakeFetch({ status: 200, body: JSON.stringify(ROUND) });
  assert.deepEqual(await shareEducation(ID, 'Alice', true, { fetch: long, config, invite: 'x'.repeat(201) }), { status: 'needsInvite' }, 'a code too long is no invitation');
  assert.equal(long.calls.length, 0, 'and is not sent');
});

test('renameEducation and unshareEducation report what the server did', async () => {
  const yes = fakeFetch({ status: 200, body: 'true' });
  assert.equal(await renameEducation(ID, 'Alicia', { fetch: yes, config }), true);
  assert.deepEqual(yes.calls[0].body, { p_player_id: ID, p_name: 'Alicia' });
  assert.equal(await renameEducation(ID, 'Alicia', { fetch: fakeFetch({ status: 200, body: 'false' }), config }), false, 'the player does not share');
  assert.equal(await renameEducation(ID, 'Alicia', { fetch: fakeFetch({ status: 400, body: { message: 'name taken' } }), config }), 'nameTaken');
  assert.equal(await renameEducation(ID, 'Alicia', { fetch: fakeFetch({ status: 400, body: { message: 'bad name' } }), config }), 'rejected');
  assert.equal(await renameEducation(ID, 'Alicia', { fetch: fakeFetch({ status: 404, body: { message: 'no function' } }), config }), null);
  assert.equal(await renameEducation(ID, 'Alicia', { fetch: fakeFetch({ status: 400, body: { message: 'too soon' } }), config }), null, "the 5 s pace is \"try again\", never false (false turns sharing off)");
  assert.equal(await renameEducation(ID, 'Alicia', { fetch: fakeFetch({ status: 200, body: '"maybe"' }), config }), null);
  assert.equal(await renameEducation(ID, '', { fetch: yes, config }), 'rejected');
  const gone = fakeFetch({ status: 200, body: 'true' });
  assert.equal(await unshareEducation(ID, { fetch: gone, config }), true);
  assert.deepEqual(gone.calls[0].body, { p_player_id: ID });
  assert.equal(await unshareEducation(ID, { fetch: fakeFetch({ status: 200, body: 'false' }), config }), true, 'no row was there: the server has none now either way');
  assert.equal(await unshareEducation(ID, { fetch: fakeFetch({ status: 500, body: { message: 'x' } }), config }), null, 'unreachable: the row may still be there');
  assert.equal(await unshareEducation(ID, { fetch: async () => { throw new Error('down'); }, config }), null);
  assert.equal(await unshareEducation('short', { fetch: gone, config }), null);
});

test('submitEducationGrades: ok, restart with the round to adopt, not shared, rejected, keep', async () => {
  const batch = 'B'.repeat(22);
  const body = { sharedAt: ROUND, runs: 2, gradeSum: 17500, badges: { edu_grade_b: '2026-11-12', score_10: '2026-11-12' } };
  const ok = fakeFetch({ status: 200, body: { status: 'ok', shared_at: ROUND, runs: 2, grade_sum: 17500 } });
  assert.deepEqual(await submitEducationGrades(ID, batch, body, { fetch: ok, config }), { status: 'ok' });
  assert.equal(ok.calls[0].url, 'https://x.example/rest/v1/rpc/submit_education_grades');
  assert.deepEqual(ok.calls[0].body, { p_player_id: ID, p_batch: batch, p_shared_at: ROUND, p_runs: 2, p_grade_sum: 17500, p_badges: { edu_grade_b: '2026-11-12' } });
  const restart = fakeFetch({ status: 200, body: { status: 'restart', shared_at: ROUND2 } });
  assert.deepEqual(await submitEducationGrades(ID, batch, { ...body, sharedAt: null }, { fetch: restart, config }), { status: 'restart', sharedAt: ROUND2 });
  assert.equal(restart.calls[0].body.p_shared_at, null, 'a device with no round yet says so');
  const answer = (status, message) => submitEducationGrades(ID, batch, body, { fetch: fakeFetch({ status, body: { message } }), config });
  assert.deepEqual(await answer(400, 'not shared'), { status: 'notShared' });
  assert.deepEqual(await answer(400, 'bad grade sum'), { status: 'rejected' });
  assert.deepEqual(await answer(400, 'bad badges: edu_x'), { status: 'rejected' });
  assert.deepEqual(await answer(400, 'rate limited'), { status: 'keep' });
  assert.deepEqual(await answer(404, 'no function'), { status: 'keep' }, 'not deployed yet');
  assert.deepEqual(await submitEducationGrades(ID, batch, body, { fetch: async () => { throw new Error('down'); }, config }), { status: 'keep' });
  assert.deepEqual(await submitEducationGrades(ID, batch, body, { fetch: fakeFetch({ status: 200, body: { status: 'restart', shared_at: 'never' } }), config }), { status: 'keep' }, 'a restart with no round is no answer');
  // Batches the server would refuse are not sent.
  const none = fakeFetch({ status: 200, body: { status: 'ok' } });
  for (const [why, b] of [['51 runs', { ...body, runs: 51 }], ['more grade than the runs allow', { ...body, gradeSum: 20001 }], ['a fraction', { ...body, runs: 1.5 }]]) {
    assert.deepEqual(await submitEducationGrades(ID, batch, b, { fetch: none, config }), { status: 'rejected' }, why);
  }
  assert.deepEqual(await submitEducationGrades(ID, 'short', body, { fetch: none, config }), { status: 'rejected' });
  assert.equal(none.calls.length, 0);
  assert.deepEqual(await submitEducationGrades(ID, batch, { sharedAt: ROUND, runs: 0, gradeSum: 0, badges: { edu_drop_out: '2026-11-13' } }, { fetch: ok, config }), { status: 'ok' }, 'a badge alone is a batch');
  const probe = fakeFetch({ status: 200, body: { status: 'restart', shared_at: ROUND2 } });
  assert.deepEqual(await submitEducationGrades(ID, batch, { sharedAt: ROUND, runs: 0, gradeSum: 0, badges: {} }, { fetch: probe, config }), { status: 'restart', sharedAt: ROUND2 }, 'no runs and no badges is a probe (plan 24): sent, and it can learn of a new round');
  assert.deepEqual([probe.calls[0].body.p_runs, probe.calls[0].body.p_badges], [0, {}]);
});

test('fetchEducationBoard asks for the limit with the caller, and cleans the rows', async () => {
  const rows = [
    { rank: 1, name: 'Ace', grade: 100, runs: 4, me: false, total: 3 },
    { rank: 2, name: 'Bee', grade: '92.5', runs: 10, me: true, total: 3 },
    { rank: 3, name: '', grade: 80, runs: 5, me: false, total: 3 },
    { rank: 0, name: 'Zero', grade: 80, runs: 5, me: false, total: 3 },
    { rank: 4, name: 'Over', grade: 120, runs: 5, me: false, total: 3 },
    { rank: 5, name: 'NoRuns', grade: 50, runs: 0, me: false, total: 3 },
    null,
  ];
  const fetch = fakeFetch({ status: 200, body: rows });
  const got = await fetchEducationBoard(ID, { fetch, config });
  assert.equal(fetch.calls[0].url, 'https://x.example/rest/v1/rpc/education_board');
  assert.deepEqual(fetch.calls[0].body, { p_player_id: ID, p_limit: 10 });
  assert.deepEqual(got, [
    { rank: 1, name: 'Ace', grade: 100, runs: 4, me: false, total: 3 },
    { rank: 2, name: 'Bee', grade: 92.5, runs: 10, me: true, total: 3 },
  ]);
  await fetchEducationBoard('garbage', { fetch, config });
  assert.equal(fetch.calls[1].body.p_player_id, null, 'no id: the board without a caller');
  assert.deepEqual(await fetchEducationBoard(ID, { fetch: fakeFetch({ status: 200, body: [] }), config }), [], 'an empty board');
  assert.equal(await fetchEducationBoard(ID, { fetch: fakeFetch({ status: 404, body: { message: 'x' } }), config }), null, 'not deployed yet');
  assert.equal(await fetchEducationBoard(ID, { fetch: fakeFetch({ status: 200, body: { rows: [] } }), config }), null, 'not a list');
});

// ---------------------------------------------------------------------------
// The education tester pilot (plan 21, step R2): joining, sending events, withdrawing.

test('enrolResearch sends the code once with the adult box and the consent version; each refusal has its own status', async () => {
  const ok = fakeFetch({ status: 200, body: { status: 'ok', phase: 'pilot', since: '2026-11-13T10:00:00.123+00:00' } });
  assert.deepEqual(await enrolResearch(ID, '  the-invite-code-2026  ', true, 'pilot-1', { fetch: ok, config }), { status: 'ok', phase: 'pilot', since: '2026-11-13T10:00:00.123+00:00' }, 'the participation token comes back with it');
  assert.equal(ok.calls[0].url, 'https://x.example/rest/v1/rpc/enrol_research');
  assert.deepEqual(ok.calls[0].body, { p_player_id: ID, p_invite: 'the-invite-code-2026', p_adult: true, p_consent_version: 'pilot-1' });
  const none = fakeFetch({ status: 200, body: { status: 'ok', phase: 'pilot' } });
  assert.deepEqual(await enrolResearch(ID, 'the-invite-code-2026', false, 'pilot-1', { fetch: none, config }), { status: 'notAdult' });
  assert.deepEqual(await enrolResearch(ID, 'x'.repeat(201), true, 'pilot-1', { fetch: none, config }), { status: 'badInvite' }, 'a code too long');
  assert.deepEqual(await enrolResearch('short', 'the-invite-code-2026', true, 'pilot-1', { fetch: none, config }), { status: 'rejected' });
  assert.deepEqual(await enrolResearch(ID, 'the-invite-code-2026', true, '', { fetch: none, config }), { status: 'rejected' });
  assert.equal(none.calls.length, 0, 'none of those is sent');
  // No code (plan 28, 2.4): sent as null, for the server to judge (an invited player joins without one).
  const noCode = fakeFetch({ status: 200, body: { status: 'ok', phase: 'pilot', since: '2026-11-13T10:00:00.123+00:00' } });
  assert.equal((await enrolResearch(ID, '   ', true, 'pilot-1', { fetch: noCode, config })).status, 'ok');
  assert.deepEqual(noCode.calls[0].body, { p_player_id: ID, p_invite: null, p_adult: true, p_consent_version: 'pilot-1' });
  assert.equal((await enrolResearch(ID, null, true, 'pilot-1', { fetch: noCode, config })).status, 'ok', 'null is no code too');
  const refused = (message, status = 400) => enrolResearch(ID, 'the-invite-code-2026', true, 'pilot-1', { fetch: fakeFetch({ status, body: { message } }), config });
  assert.deepEqual(await refused('bad invite'), { status: 'badInvite' });
  assert.deepEqual(await refused('closed'), { status: 'closed' });
  assert.deepEqual(await refused('not adult'), { status: 'notAdult' });
  assert.deepEqual(await refused('bad consent'), { status: 'rejected' });
  assert.deepEqual(await refused('no function', 404), { status: 'offline' }, 'not deployed yet');
  assert.deepEqual(await enrolResearch(ID, 'the-invite-code-2026', true, 'pilot-1', { fetch: fakeFetch({ status: 200, body: { status: 'ok', phase: 'exam' } }), config }), { status: 'offline' }, 'a phase the game does not know is no answer');
  assert.deepEqual(await enrolResearch(ID, 'the-invite-code-2026', true, 'pilot-1', { fetch: async () => { throw new Error('down'); }, config }), { status: 'offline' });
});

test('submitResearchEvents and deleteResearch report what the server did', async () => {
  const batch = 'B'.repeat(22);
  const SINCE = '2026-11-13T10:00:00.123+00:00';
  const events = [{ event_id: 'E'.repeat(22), card_id: 'ST-03', context: 'break', correct: true, client_at: 1763035200000 }];
  const ok = fakeFetch({ status: 200, body: { status: 'ok', stored: 1 } });
  assert.deepEqual(await submitResearchEvents(ID, batch, events, SINCE, { fetch: ok, config }), { status: 'ok' });
  assert.equal(ok.calls[0].url, 'https://x.example/rest/v1/rpc/submit_research_events');
  assert.deepEqual(ok.calls[0].body, { p_player_id: ID, p_batch: batch, p_events: events, p_since: SINCE }, 'the batch carries the participation token');
  const answer = (status, message) => submitResearchEvents(ID, batch, events, SINCE, { fetch: fakeFetch({ status, body: { message } }), config });
  assert.deepEqual(await answer(400, 'not enrolled'), { status: 'notEnrolled' });
  assert.deepEqual(await answer(400, 'bad events: card'), { status: 'rejected' });
  assert.deepEqual(await answer(400, 'rate limited'), { status: 'keep' });
  assert.deepEqual(await answer(404, 'no function'), { status: 'keep' });
  assert.deepEqual(await submitResearchEvents(ID, batch, events, SINCE, { fetch: async () => { throw new Error('down'); }, config }), { status: 'keep' });
  const none = fakeFetch({ status: 200, body: { status: 'ok' } });
  assert.deepEqual(await submitResearchEvents(ID, batch, [], SINCE, { fetch: none, config }), { status: 'rejected' }, 'no events');
  assert.deepEqual(await submitResearchEvents(ID, batch, Array.from({ length: 201 }, () => events[0]), SINCE, { fetch: none, config }), { status: 'rejected' }, 'more than the server takes');
  assert.deepEqual(await submitResearchEvents(ID, 'short', events, SINCE, { fetch: none, config }), { status: 'rejected' });
  assert.equal(none.calls.length, 0);
  const gone = fakeFetch({ status: 200, body: 'true' });
  assert.equal(await deleteResearch(ID, { fetch: gone, config }), true);
  assert.deepEqual(gone.calls[0].body, { p_player_id: ID });
  assert.equal(await deleteResearch(ID, { fetch: fakeFetch({ status: 200, body: 'false' }), config }), true, 'nothing was there: the server has none of it either way');
  assert.equal(await deleteResearch(ID, { fetch: fakeFetch({ status: 500, body: { message: 'x' } }), config }), null, 'unreachable: the answers may still be there');
  assert.equal(await deleteResearch('short', { fetch: gone, config }), null);
});

// ---------------------------------------------------------------------------
// Board pages (plan 28, 5.2): opts.offset on the four fetchers, withOwnRows per page, boardPage

test('the four board fetchers send p_offset only past page 1 (page 1 sends exactly the request it did before pages); the 🏆 table read pages with offset=', async () => {
  const ok = () => fakeFetch({ body: [] });
  const bodies = async (offset) => {
    const f = { top: ok(), plain: ok(), daily: ok(), medals: ok(), edu: ok() };
    await fetchTop({ playerId: ID, fetch: f.top, config, ...(offset === undefined ? {} : { offset }) });
    await fetchTop({ fetch: f.plain, config, ...(offset === undefined ? {} : { offset }) });
    await fetchDailyBoard(DPID, '2026-11-10', { fetch: f.daily, config, ...(offset === undefined ? {} : { offset }) });
    await fetchTournamentBoard(ID, { fetch: f.medals, config, ...(offset === undefined ? {} : { offset }) });
    await fetchEducationBoard(ID, { fetch: f.edu, config, ...(offset === undefined ? {} : { offset }) });
    return { top: f.top.calls[0].body, plain: f.plain.calls[0].url.replace(config.dataApi, ''), daily: f.daily.calls[0].body, medals: f.medals.calls[0].body, edu: f.edu.calls[0].body };
  };
  const page1 = {
    top: { p_player_id: ID, p_limit: 10 },
    plain: '/scores?select=name,score,toilet,level&order=score.desc,updated_at.asc&limit=10',
    daily: { p_player_id: DPID, p_day: '2026-11-10', p_limit: 10 },
    medals: { p_player_id: ID, p_limit: 10 },
    edu: { p_player_id: ID, p_limit: 10 },
  };
  for (const offset of [undefined, 0, -10, 2.5, 'x', null]) assert.deepEqual(await bodies(offset), page1, `offset ${offset}: page 1, as before`);
  assert.deepEqual(await bodies(10), {
    top: { p_player_id: ID, p_limit: 10, p_offset: 10 },
    plain: '/scores?select=name,score,toilet,level&order=score.desc,updated_at.asc&limit=10&offset=10',
    daily: { p_player_id: DPID, p_day: '2026-11-10', p_limit: 10, p_offset: 10 },
    medals: { p_player_id: ID, p_limit: 10, p_offset: 10 },
    edu: { p_player_id: ID, p_limit: 10, p_offset: 10 },
  });
});

test('withOwnRows with an offset: only an own rank on this page goes in, at its place on the page; a rank on another page is left to the footer', () => {
  const rows = [r('Kay', 50), r('Lou', 45), r('Mo', 40)]; // places 11 to 13 (offset 10)
  assert.deepEqual(withOwnRows(rows, [at(12, 47)], 'Me', 10, 10), [rows[0], r('Me', 47), rows[1], rows[2]], 'rank 12 is the page\'s second place');
  assert.deepEqual(withOwnRows(rows, [at(11, 52)], 'Me', 10, 10), [r('Me', 52), ...rows], 'rank 11 spliced in at the page\'s top');
  assert.deepEqual(withOwnRows(rows, [at(13, 40)], 'Me', 10, 10), rows, 'rank 13 already holds the own row (same score and 🚽)');
  assert.deepEqual(withOwnRows(rows, [at(3, 95)], 'Me', 10, 10), rows, 'a rank on page 1: not on this page');
  assert.deepEqual(withOwnRows(rows, [at(21, 5)], 'Me', 10, 10), rows, 'a rank on page 3: not on this page');
  assert.deepEqual(withOwnRows(rows, [at(10, 60)], 'Me', 10, 10), rows, 'the place just before the page');
  assert.deepEqual(withOwnRows(rows, [at(3, 95)], 'Me', 10, 0), withOwnRows(rows, [at(3, 95)], 'Me', 10), 'offset 0 is page 1, as before');
  assert.deepEqual(withOwnRows(rows, [at(3, 95)], 'Me', 10, -4), withOwnRows(rows, [at(3, 95)], 'Me', 10), 'a bad offset is page 1');
});

test('boardPage: the page\'s rows (the caller\'s only on its own page), the caller\'s row wherever it is (the footer), and whether no page follows', () => {
  const row = (rank, over = {}) => ({ rank, name: `N${rank}`, me: false, total: 60, ...over });
  const page = (from, to) => Array.from({ length: to - from + 1 }, (_, k) => row(from + k));
  const me41 = row(41, { me: true });
  // Page 1 of 60 (asked with one row past the page, plan 35, 4.5), the caller (41) appended by the
  // server: left off the page, kept for the footer; the 26th row says a page follows and is not shown.
  let got = boardPage([...page(1, 26), me41], { offset: 0, limit: 25 });
  assert.deepEqual([got.rows.length, got.rows.at(-1).rank, got.mine, got.last], [25, 25, me41, false]);
  // Page 2: the caller's row is on it, at its place.
  const p2 = [...page(26, 40), me41, ...page(42, 50)];
  got = boardPage([...p2, row(51)], { offset: 25, limit: 25 });
  assert.deepEqual([got.rows, got.mine, got.last], [p2, me41, false]);
  // Page 3, short (51 to 60): the last; the appended caller off it.
  got = boardPage([me41, ...page(51, 60)], { offset: 50, limit: 25 });
  assert.deepEqual([got.rows.map((x) => x.rank), got.mine, got.last], [[...Array(10).keys()].map((k) => k + 51), me41, true]);
  // A full last page: the total says so (🌞, 📚); 🏅 gives no total, and since plan 35, 4.5 the missing
  // row past the page says so (it offered an empty next page before).
  assert.equal(boardPage(page(26, 50).map((x) => ({ ...x, total: 50 })), { offset: 25, limit: 25 }).last, true, 'the total reached');
  assert.equal(boardPage(page(26, 50).map(({ total, ...x }) => x), { offset: 25, limit: 25 }).last, true, 'no total, no row past the page: the last');
  assert.equal(boardPage(page(26, 51).map(({ total, ...x }) => x), { offset: 25, limit: 25 }).last, false, 'no total, a row past the page: a next');
  // Nothing on a page past the end; no caller; offline.
  assert.deepEqual(boardPage([], { offset: 25, limit: 25 }), { rows: [], mine: null, last: true });
  assert.deepEqual(boardPage(page(1, 3), { offset: 0, limit: 25 }), { rows: page(1, 3), mine: null, last: true });
  assert.deepEqual(boardPage(null, { offset: 25, limit: 25 }), { rows: null, mine: null, last: true }, 'offline stays offline');
  assert.deepEqual(boardPage([...page(1, 25), me41], { offset: -3, limit: 25 }).rows.length, 25, 'a bad offset is page 1');
});

test('empty pages (plan 35, 4.5): a board of exactly 25 or 50 rows offers no empty next page; the fetchers ask one row past the page with opts.peek, and boardPage drops it', async () => {
  const row = (rank, over = {}) => ({ rank, name: `N${rank}`, me: false, ...over }); // 🏅: no total
  const page = (from, to) => Array.from({ length: to - from + 1 }, (_, k) => row(from + k));
  // Exactly 25: page 1 asked for 26, got 25: the last page. Exactly 50: page 2 the same; page 1 got its 26th.
  assert.deepEqual(boardPage(page(1, 25), { offset: 0, limit: 25 }), { rows: page(1, 25), mine: null, last: true }, '25 rows: one page');
  let got = boardPage(page(1, 26), { offset: 0, limit: 25 });
  assert.deepEqual([got.rows, got.last], [page(1, 25), false], '50 rows, page 1: the 26th says a page follows and is not shown');
  assert.equal(boardPage(page(26, 50), { offset: 25, limit: 25 }).last, true, '50 rows, page 2: the last');
  // The caller as the 26th: a real row past the page, so a page follows; off this page, on the footer.
  const me26 = row(26, { me: true });
  got = boardPage([...page(1, 25), me26], { offset: 0, limit: 25 });
  assert.deepEqual([got.rows.length, got.mine, got.last], [25, me26, false]);
  // The caller further down (appended) is not the row past the page: only place 26 counts.
  assert.equal(boardPage([...page(1, 24), row(40, { me: true })], { offset: 0, limit: 25 }).last, true, 'an appended caller alone never makes a next page');
  // The fetchers: opts.peek asks limit + 1 (config.limit 10 here), page 1 and later pages alike; without it, as before.
  const ok = (body = []) => fakeFetch({ body });
  const f = { top: ok(), plain: ok(), daily: ok(), medals: ok(), edu: ok() };
  await fetchTop({ playerId: ID, fetch: f.top, config, peek: true });
  await fetchTop({ fetch: f.plain, config, peek: true, offset: 10 });
  await fetchDailyBoard(DPID, '2026-11-10', { fetch: f.daily, config, peek: true });
  await fetchTournamentBoard(ID, { fetch: f.medals, config, peek: true, offset: 10 });
  await fetchEducationBoard(ID, { fetch: f.edu, config, peek: true });
  assert.deepEqual(
    { top: f.top.calls[0].body, plain: f.plain.calls[0].url.replace(config.dataApi, ''), daily: f.daily.calls[0].body, medals: f.medals.calls[0].body, edu: f.edu.calls[0].body },
    {
      top: { p_player_id: ID, p_limit: 11 },
      plain: '/scores?select=name,score,toilet,level&order=score.desc,updated_at.asc&limit=11&offset=10',
      daily: { p_player_id: DPID, p_day: '2026-11-10', p_limit: 11 },
      medals: { p_player_id: ID, p_limit: 11, p_offset: 10 },
      edu: { p_player_id: ID, p_limit: 11 },
    },
  );
  // 🏆 (no ranks): fetchTop with peek keeps the row past the page for the scene to read (Leaderboard.showBoard: last when no more than a page came).
  const eleven = Array.from({ length: 11 }, (_, k) => ({ name: `N${k}`, score: 100 - k, toilet: false, level: 1 }));
  assert.equal((await fetchTop({ playerId: ID, fetch: ok(eleven), config, peek: true })).length, 11, 'peek: the 11th kept');
  assert.equal((await fetchTop({ playerId: ID, fetch: ok(eleven), config })).length, 10, 'no peek: a page, as before');
  assert.equal(withOwnRows(await fetchTop({ playerId: ID, fetch: ok(eleven), config, peek: true }), [], 'Me', 10).length, 10, 'withOwnRows shows a page');
});

test('the board scene asks one row past the page on every tab and calls 🏆\'s page last only when no more than a page came back (plan 35, 4.5)', async () => {
  const { readFileSync } = await import('node:fs');
  const lb = readFileSync(new URL('../src/scenes/Leaderboard.js', import.meta.url), 'utf8');
  const play = readFileSync(new URL('../src/scenes/Play.js', import.meta.url), 'utf8');
  assert.match(lb, /fetchTournamentBoard\([^)]*peek: true/);
  assert.match(lb, /fetchDailyBoard\([^)]*peek: true/);
  assert.equal((lb.match(/fetchTop\(named \? \{ playerId: state\.id, offset, peek: true \} : \{ offset, peek: true \}\)/g) ?? []).length, 1, '🏆 peeks, named or not');
  assert.match(lb, /rawRows\.length <= limit/);
  assert.match(play, /fetchEducationBoard\(id, \{ offset, peek: true \}\)/, '📚 too (Play.fetchEduBoard)');
});


// ---------------------------------------------------------------------------
// 💪 Trials (plan 33, 4.1): submit_trial_score, the trial queue, trial_board, trial_bests, player_stats.trial and the
// store's merge of the board's bests. The same calls against db/schema.sql are in tests/trialSync.test.js.

const TRIAL_E = { playerId: ID, trial: 'squeeze', rev: 1, pipes: 30, name: 'Alice' };
const said = (word) => fakeFetch({ status: 200, body: JSON.stringify(word) });

test('submitTrialScore posts the entry to submit_trial_score as p_* arguments and reads its answer (plan 33, 4.1)', async () => {
  const ok = said('ok');
  assert.equal(await submitTrialScore(TRIAL_E, { fetch: ok, config }), 'ok');
  assert.equal(ok.calls[0].url, 'https://x.example/rest/v1/rpc/submit_trial_score');
  assert.deepEqual(ok.calls[0].body, { p_player_id: ID, p_name: 'Alice', p_trial: 'squeeze', p_rev: 1, p_pipes: 30 });
  assert.equal(await submitTrialScore(TRIAL_E, { fetch: said('kept'), config }), 'kept', 'raises nothing, or held');
  assert.equal(await submitTrialScore(TRIAL_E, { fetch: said('not_open'), config }), 'notOpen', 'before TUNING.trials.from');
  assert.equal(await submitTrialScore(TRIAL_E, { fetch: said('later'), config }), 'keep', 'an answer it does not know');
  const err = (message, status = 400) => submitTrialScore(TRIAL_E, { fetch: fakeFetch({ status, body: { message } }), config });
  assert.equal(await err('name taken'), 'nameTaken');
  for (const m of ['bad player id', 'bad name', 'bad trial', 'bad rev', 'bad pipes']) assert.equal(await err(m), 'rejected', m);
  assert.equal(await err('too soon'), 'keep', 'paced: sent again by a later sync');
  assert.equal(await err('Could not find the function public.submit_trial_score', 404), 'keep', 'a server without it');
  assert.equal(await submitTrialScore(TRIAL_E, { fetch: async () => { throw new Error('offline'); }, config }), 'keep');
  const none = fakeFetch({ status: 200, body: '"ok"' });
  for (const bad of [{ ...TRIAL_E, name: null }, { ...TRIAL_E, name: '' }, { ...TRIAL_E, pipes: 0 }, { ...TRIAL_E, pipes: 10001 }, { ...TRIAL_E, rev: 0 }, { ...TRIAL_E, trial: 'Squeeze!' }, { ...TRIAL_E, playerId: 'short' }, null]) {
    assert.equal(await submitTrialScore(bad, { fetch: none, config }), 'rejected', JSON.stringify(bad));
  }
  assert.equal(none.calls.length, 0, 'a malformed entry is never sent');
});

test('the trial queue: one entry per player, trial and rev, a better score in its place; drain drops on ok and kept, keeps and stops on notOpen, too soon or offline (plan 33, 4.1)', async () => {
  const q = createTrialQueue(fakeStorage());
  q.addBetter(TRIAL_E);
  assert.equal(q.addBetter({ ...TRIAL_E, pipes: 18 }).pipes, 30, 'a lower score leaves the queued one');
  q.addBetter({ ...TRIAL_E, pipes: 31, name: 'Al' });
  q.addBetter({ ...TRIAL_E, trial: 'tailgate', pipes: 12 });
  q.addBetter({ ...TRIAL_E, rev: 2, pipes: 5 });
  q.addBetter({ ...TRIAL_E, trial: 'colonoscopy', pipes: 9 }); // a newer build's trial (push 2): kept, so it still posts
  assert.deepEqual(q.load().map((e) => [e.trial, e.rev, e.pipes, e.name]), [['squeeze', 1, 31, 'Al'], ['tailgate', 1, 12, 'Alice'], ['squeeze', 2, 5, 'Alice'], ['colonoscopy', 1, 9, 'Alice']]);
  for (const bad of [{ ...TRIAL_E, pipes: 0 }, { ...TRIAL_E, rev: 0 }, { ...TRIAL_E, trial: 'Bad' }, { ...TRIAL_E, playerId: 'x' }, { ...TRIAL_E, pipes: 10001 }]) assert.equal(q.add(bad), null);
  assert.equal(q.add({ ...TRIAL_E, trial: 'fast_food', name: 'x'.repeat(40) }).name, null, 'a junk name is dropped, not the score');
  const answers = ['kept', 'notOpen'];
  const sent = [];
  assert.equal(await q.drain((e) => (sent.push(e.trial), answers.shift())), 1);
  assert.deepEqual(sent, ['squeeze', 'tailgate'], 'stops at the first it keeps');
  assert.equal(q.outcome(`${ID}:squeeze:1`), 'sent', "'kept' drops the entry: the board has a best at least as high");
  assert.equal(q.outcome(`${ID}:tailgate:1`), 'queued', "'notOpen' keeps it");
  assert.equal(await q.drain(() => 'keep'), 0, "'too soon' or offline keeps it");
  assert.equal(await q.drain(() => 'nameTaken'), 0);
  assert.equal(q.outcome(`${ID}:tailgate:1`), 'nameTaken');
  assert.equal(await q.drain(() => 'rejected'), 4, 'a refusal drops each');
  assert.deepEqual(q.load(), []);
  assert.equal(q.outcome(`${ID}:tailgate:1`), 'rejected');
  const small = createTrialQueue(fakeStorage(), { max: 2 });
  for (const trial of ['high_low', 'fast_food', 'squeeze']) small.addBetter({ ...TRIAL_E, trial });
  assert.deepEqual(small.load().map((e) => e.trial), ['fast_food', 'squeeze'], 'the oldest goes when full');
  assert.equal(LEADERBOARD.trialQueueMax >= 2 * 7, true, 'room for every trial of two players on one device');
  assert.deepEqual(createTrialQueue(boom).load(), []);
  assert.equal(createTrialQueue(boom).addBetter(TRIAL_E).pipes, 30, 'blocked storage never throws');
});

test('fetchTrialBoard: trial_board for the trial with the caller, the top LEADERBOARD.trialLimit in rank order with me and the total, or null (plan 33, 4.1)', async () => {
  const rows = [
    { rank: 12, name: 'Alice', pipes: 3, me: true, total: 12 },
    { rank: 1, name: 'Bob', pipes: 41, me: false, total: 12 },
  ];
  const fetch = fakeFetch({ status: 200, body: rows });
  assert.deepEqual(await fetchTrialBoard(ID, 'squeeze', { fetch, config }), [rows[1], rows[0]]);
  assert.equal(fetch.calls[0].url, 'https://x.example/rest/v1/rpc/trial_board');
  assert.deepEqual(fetch.calls[0].body, { p_player_id: ID, p_trial: 'squeeze', p_limit: LEADERBOARD.trialLimit });
  assert.equal(LEADERBOARD.trialLimit, 10, 'the Trials overlay shows a top 10');
  await fetchTrialBoard(null, 'squeeze', { fetch, config, offset: 10 });
  assert.deepEqual(fetch.calls[1].body, { p_player_id: null, p_trial: 'squeeze', p_limit: 10, p_offset: 10 }, 'no player: the visible rows; a later page sends p_offset');
  assert.equal(await fetchTrialBoard(ID, 'Bad!', { fetch, config }), null);
  assert.equal(fetch.calls.length, 2, 'a junk trial id is never asked for');
  assert.deepEqual(await fetchTrialBoard(ID, 'squeeze', { fetch: fakeFetch({ status: 200, body: [] }), config }), [], 'nobody yet');
  assert.equal(await fetchTrialBoard(ID, 'squeeze', { fetch: fakeFetch({ status: 200, body: [{ ...rows[0], pipes: -1 }] }), config }), null, 'a junk row');
  assert.equal(await fetchTrialBoard(ID, 'squeeze', { fetch: fakeFetch({ status: 200, body: { rows } }), config }), null);
  assert.equal(await fetchTrialBoard(ID, 'squeeze', { fetch: fakeFetch({ status: 500 }), config }), null, 'offline');
});

// Plan 71 (D2, AUD-200): a board page keeps its other rows when one name cannot be shown. The server leaves such rows
// out once its schema is pasted; this is the game's safety net against a server without it (a rank gap is acceptable).
test('board readers: a row whose name the game cannot show is dropped and the rest of the page stands; other junk still nulls the page (plan 71)', async () => {
  const { fetchAdventBoard } = await import('../src/leaderboard.js');
  const boards = [
    { name: '🌞', read: (fetch) => fetchDailyBoard(DPID, '2026-11-10', { fetch, config }), row: (rank, name) => ({ rank, name, score: 100 - rank, level: 5, pipes: 50, me: false, total: 3 }), junk: { score: 'x' } },
    { name: '🧩', read: (fetch) => fetchAdventBoard(DPID, 2026, { fetch, config }), row: (rank, name) => ({ rank, name, pieces: 20 - rank, on_day: 5, award: null, me: false, total: 3 }), junk: { pieces: 30 } },
    { name: '🏅', read: (fetch) => fetchTournamentBoard(ID, { fetch, config }), row: (rank, name) => ({ rank, name, best_score: 40, gold: 3 - rank, silver: 0, bronze: 0, events: 2, me: false }), junk: { gold: -1 } },
    { name: '💪', read: (fetch) => fetchTrialBoard(ID, 'squeeze', { fetch, config }), row: (rank, name) => ({ rank, name, pipes: 40 - rank, me: false, total: 3 }), junk: { pipes: -1 } },
  ];
  for (const b of boards) {
    for (const { name: blank, label } of [{ name: '', label: 'empty' }, ...BLANK_NAMES]) {
      const page = await b.read(fakeFetch({ body: [b.row(1, 'Alice'), b.row(2, blank), b.row(3, 'Carol')] }));
      assert.deepEqual(page?.map((r) => [r.rank, r.name]), [[1, 'Alice'], [3, 'Carol']], `${b.name} ${label}: the other rows stay`);
    }
    for (const kept of KEPT_NAMES) {
      const page = await b.read(fakeFetch({ body: [b.row(1, kept)] }));
      assert.deepEqual(page?.map((r) => r.name), [kept], `${b.name}: a name the game keeps stays (${JSON.stringify(kept)})`);
    }
    assert.equal(await b.read(fakeFetch({ body: [b.row(1, 'Alice'), { ...b.row(2, 'Bob'), ...b.junk }] })), null, `${b.name}: a junk row still nulls the page`);
    assert.equal(await b.read(fakeFetch({ body: [b.row(1, 'Alice'), { ...b.row(2, 'Bob'), name: null }] })), null, `${b.name}: a name that is not text is junk`);
  }
});

test('fetchTrialBests: trial_bests for the player, [{ id, rev, best, stored }] cleaned, or null (plan 33, 4.1; stored: plan 71)', async () => {
  const fetch = fakeFetch({ status: 200, body: [{ id: 'squeeze', rev: 1, best: 30, stored: 30 }, { id: 'colonoscopy', rev: 2, best: 4, stored: null }, { id: 'Bad', rev: 1, best: 3 }, { id: 'tailgate', rev: 0, best: 3 }, { id: 'high_low', rev: 1, best: 10001 }, 'x'] });
  assert.deepEqual(await fetchTrialBests(ID, { fetch, config }), [{ id: 'squeeze', rev: 1, best: 30, stored: 30 }, { id: 'colonoscopy', rev: 2, best: 4, stored: null }], "junk dropped; a newer build's trial kept (the store records only known ones)");
  // stored: the server's stored row's pipes (0 to 10000), else null (a held-only best, or a server from before plan 71).
  const storedOf = async (stored) => (await fetchTrialBests(ID, { fetch: fakeFetch({ status: 200, body: [{ id: 'squeeze', rev: 1, best: 30, ...(stored === undefined ? {} : { stored }) }] }), config }))[0].stored;
  assert.equal(await storedOf(0), 0, 'a stored row of 0 is kept');
  assert.equal(await storedOf(12), 12, 'a stored row below the best (a held post above it) is kept as it is');
  for (const junk of [undefined, null, -1, 10001, 2.5, '30', true]) assert.equal(await storedOf(junk), null, `stored ${JSON.stringify(junk)} reads null: no carry`);
  assert.deepEqual(fetch.calls[0].body, { p_player_id: ID });
  assert.equal(fetch.calls[0].url, 'https://x.example/rest/v1/rpc/trial_bests');
  assert.equal(await fetchTrialBests('short', { fetch, config }), null);
  assert.equal(fetch.calls.length, 1, 'a junk id is never sent');
  assert.equal(await fetchTrialBests(ID, { fetch: fakeFetch({ status: 200, body: 'null' }), config }), null);
  assert.equal(await fetchTrialBests(ID, { fetch: fakeFetch({ status: 500 }), config }), null);
});

test("fetchPlayerStats passes player_stats.trial (plan 33, 4.1): [{ id, best, place, maxPipes }] cleaned, best and place null on a rev not flown; null from an older server", async () => {
  const of = async (trial) => (await fetchPlayerStats({ name: 'Alice' }, { fetch: fakeFetch({ status: 200, body: { found: true, name: 'Alice', trial } }), config })).trial;
  assert.deepEqual(
    await of([{ id: 'squeeze', best: 30, place: 2, maxPipes: 31 }, { id: 'tailgate', best: null, place: null, maxPipes: null }, { id: 'Bad!', best: 3, place: 1, maxPipes: 3 }, 'x', { id: 'high_low', best: -1, place: 0, maxPipes: 'x', extra: 1 }]),
    [{ id: 'squeeze', best: 30, place: 2, maxPipes: 31 }, { id: 'tailgate', best: null, place: null, maxPipes: 0 }, { id: 'high_low', best: null, place: null, maxPipes: 0 }],
  );
  assert.equal(await of(undefined), null, 'an older server sends no trial key: no section');
  assert.equal(await of('x'), null);
  assert.deepEqual(await of([]), []);
});

test("the trial store merges the board's bests (trial_bests): larger only, per player, a ✓ for a best at the goal on any rev, its first day kept; only trials this build knows (plan 33, 4.1)", () => {
  const s = createTrialStore(fakeStorage());
  const Q = 'BBBBBBBBBBBBBBBBBBBBBB';
  s.record(ID, { id: 'squeeze', rev: 1, pipes: 12, goal: 25, day: '2027-01-02' });
  s.record(ID, { id: 'high_low', rev: 1, pipes: 26, goal: 25, day: '2027-01-02' });
  const list = [{ id: 'squeeze', rev: 1, best: 30 }, { id: 'tailgate', rev: 1, best: 10 }, { id: 'high_low', rev: 1, best: 40 }, { id: 'fast_food', rev: 3, best: 25 }, { id: 'colonoscopy', rev: 1, best: 40 }, { id: 'rush_hour', rev: 1, best: 0 }, null];
  assert.equal(s.mergeBests(ID, list, '2027-01-03'), true);
  assert.deepEqual([s.best(ID, 'squeeze', 1), s.best(ID, 'tailgate', 1), s.best(ID, 'high_low', 1), s.best(ID, 'fast_food', 3), s.best(ID, 'rush_hour', 1)], [30, 10, 40, 25, 0]);
  assert.deepEqual(s.cleared(ID), { high_low: '2027-01-02', squeeze: '2027-01-03', fast_food: '2027-01-03' }, "the ✓ already here keeps its day; another rev's best at the goal is a ✓ too");
  assert.equal(s.best(ID, 'colonoscopy', 1), 0, 'a trial this build does not know is not recorded');
  assert.equal(s.mergeBests(ID, [{ id: 'squeeze', rev: 1, best: 20 }], '2027-01-04'), false, 'a lower best changes nothing');
  assert.equal(s.best(ID, 'squeeze', 1), 30);
  assert.deepEqual([s.best(Q, 'squeeze', 1), s.cleared(Q)], [0, {}], 'another player on this device is untouched');
  assert.equal(s.mergeBests(null, list, '2027-01-03'), false);
  assert.equal(s.mergeBests(ID, 'x', '2027-01-03'), false);
  assert.equal(s.mergeBests(ID, list, 'soon'), false, 'a junk day records nothing');
});

// Plan 73 (D3, D7): the 🧩 board's points and the profile's Advent counts, cleaned.
test('fetchAdventBoard keeps points (plan 73) when whole and at least the pieces; an older server\'s row without points reads null and stays', async () => {
  const { fetchAdventBoard } = await import('../src/leaderboard.js');
  const row = (rank, over = {}) => ({ rank, name: `N${rank}`, pieces: 10 - rank, points: 30 - rank, on_day: 5, award: null, me: false, total: 3, ...over });
  const rows = await fetchAdventBoard(DPID, 2026, { fetch: fakeFetch({ body: [row(1), row(2, { points: undefined }), row(3, { points: 7 })] }), config });
  assert.deepEqual(rows.map((r) => [r.rank, r.pieces, r.points]), [[1, 9, 29], [2, 8, null], [3, 7, 7]], 'points equal to the pieces (all Poor) are kept');
  for (const junk of [6, -1, 2.5, '20', null, true]) {
    const page = await fetchAdventBoard(DPID, 2026, { fetch: fakeFetch({ body: [row(3, { points: junk })] }), config });
    assert.deepEqual(page?.map((r) => [r.rank, r.points]), [[3, null]], `points ${JSON.stringify(junk)}: null, the row still shown`);
  }
});

test('fetchPlayerStats passes player_stats.advent (plan 73, D7): a whole block kept, else null (an older server, or junk)', async () => {
  const base = { found: true, name: 'Alice', single: {}, daily: {}, tournament: {}, counters: {}, achievements: [], tags: [] };
  const tiers = { poor: 1, common: 2, uncommon: 1, rare: 1, epic: 1, legendary: 1 };
  const good = { season: 2026, pieces: 7, points: 23, tiers };
  const adventOf = async (advent) => (await fetchPlayerStats({ name: 'Alice' }, { fetch: fakeFetch({ status: 200, body: { ...base, ...(advent === undefined ? {} : { advent }) } }), config })).advent;
  assert.deepEqual(await adventOf(good), good);
  assert.deepEqual(await adventOf({ ...good, extra: 1, tiers: { ...tiers, mythic: 9 } }), good, 'only the known keys');
  assert.deepEqual(await adventOf({ season: 2026, pieces: 0, points: 0, tiers: { poor: 0, common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0 } }), { season: 2026, pieces: 0, points: 0, tiers: { poor: 0, common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0 } }, 'zeros');
  for (const [junk, why] of [[undefined, 'an older server'], [null, 'null'], ['x', 'text'], [{ ...good, season: '2026' }, 'season'], [{ ...good, pieces: -1 }, 'pieces'], [{ ...good, points: 2.5 }, 'points'],
    [{ ...good, tiers: { ...tiers, rare: 'x' } }, 'a tier'], [{ ...good, tiers: null }, 'no tiers'], [{ ...good, pieces: 8 }, 'tiers that do not add up to the pieces']]) {
    assert.equal(await adventOf(junk), null, why);
  }
});
