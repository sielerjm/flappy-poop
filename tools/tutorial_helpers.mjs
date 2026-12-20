// Page-side helpers for the README tutorials' screenshot specs (plan 78). tools/tutorial_shots.mjs
// injects HELPERS_SOURCE into the page once Play is ready, so a spec's `setup` can call
// `tut.<helper>(...)`. Everything here runs in the game page, on a local dev host only: the board is
// off there (src/onlineNet.js devBoardProject) and the browser refuses the live project, so these
// helpers stand in for server answers with made-up data. Never a real player's name or data.
//
// A helper the tracks need and this file lacks is added here by an opus session (plan 78's track
// recipe), never inside a spec.

export const HELPERS_SOURCE = String.raw`(() => {
  const P = () => __flappy.scene.getScene('Play');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  /** Resolves once fn() is truthy (polled every 100 ms), or throws after ms with what it was waiting for. */
  const waitFor = async (fn, ms = 10000, what = String(fn)) => {
    for (let t = 0; t < ms; t += 100) {
      try { const v = await fn(); if (v) return v; } catch {}
      await wait(100);
    }
    throw new Error('tut.waitFor timed out: ' + what);
  };
  /** A made-up player in this page's own save: name, and top (🏆 runs, e.g. [{ score: 60, toilet: false, level: 5 }],
   *  whose highest level is the career level Trials read). Coins are per run only (AGENTS.md): give them in a run with P().takeCoins(n). */
  const seedSave = async ({ name, top } = {}) => {
    const m = await import('./src/save.js');
    const p = P();
    const next = { ...p.getSaveState(), ...(name ? { name } : {}), ...(top ? { top } : {}) };
    p.setSaveState(m.ensureId(m.saveLocal(next)));
    return p.getSaveState().name;
  };
  /** The profile card's server answer, made up (see the smoke's profile section for the shape). */
  const stubProfile = (profile) => {
    globalThis.__profile = profile;
    P().fetchProfile = () => Promise.resolve(globalThis.__profile);
    return true;
  };
  /** Made-up board answers: daily (rows for Play.fetchDailyRows, the 🌞 board; the shape the smoke's daily
   *  section stubs) and bests (Play.fetchBoardBests' [off the toilet, on it] pair). Only what is given is stubbed. */
  const stubBoard = ({ daily, bests } = {}) => {
    const p = P();
    if (daily !== undefined) p.fetchDailyRows = () => Promise.resolve(daily);
    if (bests !== undefined) p.fetchBoardBests = () => Promise.resolve(bests);
    return Object.keys({ ...(daily !== undefined ? { daily } : {}), ...(bests !== undefined ? { bests } : {}) }).join(',') || 'nothing';
  };
  /** The game's DOM button whose text contains label (case-insensitive), clicked. */
  const clickText = async (label, sel = 'button') => {
    const el = await waitFor(() => [...document.querySelectorAll(sel)].find((b) => b.offsetParent !== null && b.textContent.toLowerCase().includes(label.toLowerCase())), 5000, 'a button with ' + label);
    el.click();
    return el.textContent.trim();
  };
  // ---- Recipes (plan 78, 78.3), each lifted from the smoke section named, with made-up names ----

  /** 🌐 the room screen as host (no smoke section creates a room): a stand-in net answers create_room
   *  with code 482913; guest: true queues a knock, so the Let in / Decline screen shows; letIn: true lets them in. */
  const roomLobby = async ({ host = 'Poopy', guest = 'JollyPlunger042', knock = false, letIn = false } = {}) => {
    const q = [];
    const net = { warm: async () => ({ ok: true }), serverNow: () => Date.now(), pump() {}, take: () => q.splice(0), send: () => true,
      peer: () => null, channelState: () => 'joined', close() {}, closeRoom() {}, beacon: () => true,
      async openRoom() { return { ok: true }; }, async openTopic() { return { ok: true }; }, closeTopic() {},
      async rpc(fn) {
        if (fn === 'create_room') return { ok: true, data: { ok: true, code: '482913' } };
        if (fn === 'friend_list') return { ok: true, data: { friends: [], incoming: [], outgoing: [], blocked: [] } };
        if (fn === 'invite_list') return { ok: true, data: { incoming: [], outgoing: [], topic: null } };
        if (fn === 'online_history') return { ok: true, data: { rival: null, recent: [] } };
        return { ok: true, data: { ok: true } };
      } };
    const account = { enter: async () => ({ ok: true, view: 'home', name: host, trusted: true, demoted: false, blocked: false }),
      devices: async () => ({ ok: true, rows: [] }), status: () => ({ linked: true, trusted: true, name: host }) };
    const p = P(); p.onlineNet = net; p.onlineAccount = () => account; p.onlineStatusBeatRef = null;
    globalThis.__tutRoom = { q, net };
    p.openVersusWindow();
    (await waitFor(() => document.getElementById('tour-create'), 10000, '#tour-create')).click();
    await waitFor(() => document.getElementById('tour-code'), 10000, '#tour-code');
    if (knock || letIn) {
      q.push({ kind: 'room', action: { type: 'guest', name: guest } });
      await waitFor(() => document.getElementById('tour-letin'), 10000, '#tour-letin');
    }
    if (letIn) {
      document.getElementById('tour-letin').click();
      await waitFor(() => document.getElementById('tour-ready'), 10000, '#tour-ready');
    }
    return document.getElementById('tour-code')?.textContent ?? 'room';
  };

  /** 🌐 an online race against a scripted guest in the page (the smoke's online-race section), up to GO;
   *  pin: true holds the poop mid-air so it never crashes, with a few coins and a bean in the purse. */
  const onlineRace = async ({ host = 'Poopy', guest = 'JollyPlunger042', pin = true } = {}) => {
    const [R, O, C] = await Promise.all([import('./src/onlineRace.js'), import('./src/online.js'), import('./src/config.js')]);
    const T = C.TUNING; const LAT = 40; const now = () => Date.now();
    const q = [];
    const sendA = O.createSender({ sid: 'host1', now }); const sendB = O.createSender({ sid: 'bot1', now });
    const inboxA = O.createInbox(); const inboxB = O.createInbox();
    const bot = { feed: null, ref: null, h: null, since: 0, beginAt: null };
    const toBot = (event, payload) => setTimeout(() => { if (!inboxB.take(event, payload)) return; const item = { kind: 'peer', event, msg: payload, at: payload.t }; bot.feed?.receive(item); bot.ref?.receive(item); }, LAT);
    const toHost = (event, payload) => setTimeout(() => { if (inboxA.take(event, payload)) q.push({ kind: 'peer', event, msg: payload, at: payload.t }); }, LAT);
    const sendBot = (event, fields) => { const m = sendB(event, fields); if (!m) return false; toHost(event, m.payload); return true; };
    const net = { serverNow: now, pump() {}, take: () => q.splice(0), peer: () => ({ name: guest, width: 720 }), close() {},
      stats: () => ({ sent: 3, received: 9, rttMs: 40.4, rttMinMs: null }),
      async rpc(fn) {
        if (fn === 'friend_list') return { ok: true, data: { friends: [], incoming: [], outgoing: [], blocked: [] } };
        if (fn === 'online_history') return { ok: true, data: { rival: null, recent: [] } };
        return { ok: true, data: { ok: true, status: 'agreed', counted: true } };
      },
      send(event, fields) { const m = sendA(event, fields); if (!m) return false; toBot(event, m.payload); return true; } };
    const room = { phase: 'playing', role: 'host', code: '482913', hostName: host, guestName: guest, seed: 4242, startMs: now() + 3500, round: 1 };
    bot.reset = (since) => {
      bot.since = since; bot.beginAt = null;
      bot.feed = R.createRaceFeed({ now, send: sendBot, since });
      bot.ref = R.createRaceReferee({ seat: 'guest', now, send: sendBot, since });
      bot.h = { state: 'waiting', levelBreak: false, ended: false, won: false, flaps: 0, distance: 0, speed: 0, y: 640, vy: 0, angle: 0, frame: 'poop', alpha: 1, level: 1, pipesPassed: 0, score: 0, deaths: 0, levelWins: 0, finalFirst: false, tapped: false, arrivedAt: 0, t0: 0 };
    };
    const lobby = { state: { room }, calls: [], roomItem() {}, remember() {}, finish() { room.phase = 'finished'; },
      rematch() { setTimeout(() => { Object.assign(room, { phase: 'playing', seed: 777, startMs: now() + 4000, round: room.round + 1 }); bot.reset(room.startMs); }, 60); },
      leave: async () => {} };
    bot.reset(room.startMs);
    bot.timer = setInterval(() => {
      const h = bot.h; const ref = bot.ref; const at = now();
      if (h.state === 'waiting' && at >= bot.since) { h.state = 'playing'; h.t0 = at; h.speed = 300; }
      if (h.state === 'playing') {
        h.distance += h.speed * 0.016; h.pipesPassed = Math.floor(h.distance / 300); h.score = h.pipesPassed + h.levelWins * 25;
        if (h.level === 1 && at - h.t0 >= 6000) { ref.crossed({ level: 1, final: false, distance: h.distance }); h.level = 2; h.state = 'paused'; h.levelBreak = true; h.arrivedAt = at; }
        else if (h.level === T.levels.lastLevel && at - bot.beginAt >= 1000) { ref.crossed({ level: h.level, final: true, distance: h.distance }); h.state = 'dead'; h.ended = true; h.won = true; }
      }
      if (h.levelBreak && !h.tapped && at - h.arrivedAt >= T.versus.levelSyncDelayMs + 1000) h.tapped = ref.setReady(h.level, true);
      ref.tick({ level: h.level, inBreak: h.levelBreak && h.state === 'paused', shopOpen: false });
      for (const e of ref.drain()) {
        if (e.type === 'first' && e.mine && !bot.feed.doneSent()) { h.levelWins += 1; h.score += 25; }
        if (e.type === 'begin' && h.levelBreak) { h.levelBreak = false; h.state = 'playing'; h.level = T.levels.lastLevel; bot.beginAt = now(); }
      }
      bot.feed.tick({ ...h, ended: h.ended && ref.settled(h.level) });
    }, 16);
    const plan = R.raceStartPlan(room, { mine: 720, theirs: 720 });
    globalThis.__tutRace = { net, lobby, bot, room };
    P().scene.start('OnlineRace', { net, lobby, plan });
    const OR = () => __flappy.scene.getScene('OnlineRace');
    await waitFor(() => OR()?.match?.status === 'countdown' && __flappy.scene.isActive('Play') && P().match === OR().match, 15000, 'the race countdown');
    await waitFor(() => OR().match.status === 'playing' && P().state === 'playing', 15000, 'GO');
    if (pin) { const p = P(); p.poop.body.setAllowGravity(false); p.poop.setVelocity(0, 0); p.poop.y = 640; p.graceLeftMs = 1e9; p.takeCoins(3); p.giveBeans(1); }
    return 'racing';
  };

  /** 🏅 the tournament panel with made-up guests: view 'seeding' (default), 'upnext' or 'peek' (the bracket). */
  const tournament = async ({ names = ['Rhubarb', 'Pip', 'Marigold', 'Tuck'], view = null } = {}) => {
    const p = P(); const VS = __flappy.scene.getScene('Versus');
    __flappy.registry.set('padMode', false);
    p.toggleVersus(); p.launch();
    await waitFor(() => __flappy.scene.isActive('Versus') && VS.match.status === 'lobby' && document.getElementById('tour-start'), 15000, 'the 👥 lobby');
    const [t, l, pn] = await Promise.all([import('./src/tournament.js'), import('./src/logic.js'), import('./src/ui/tournamentPanel.js')]);
    let tour = t.createTournament(names.map((name) => ({ name, playerId: null, guest: true })), l.createRng(1));
    if (tour.order[0] !== 0) tour = t.reseed(tour, 0, 1);
    __flappy.registry.set('tournament', { tour, matchId: null });
    pn.openTournamentPanel({ game: __flappy, locale: 'en', play: p, ...(view ? { view } : {}) });
    if (!view) await waitFor(() => document.getElementById('tour-seed-hint'), 10000, '#tour-seed-hint');
    if (view === 'upnext') await waitFor(() => document.getElementById('tour-upnext-play'), 10000, '#tour-upnext-play');
    return view ?? 'seeding';
  };

  /** 🌞 a Daily run (pin the clock to a December day) flown to that day's Advent piece, held just before the catch. */
  const dailyToPiece = async () => {
    const p = P();
    await waitFor(() => __flappy.textures.exists('advent') && !__flappy.registry.get('lazyAudio') && p.state === 'ready', 15000, 'advent art');
    let i = 0; const seq = [0.99, 0];
    p.adventRng = () => seq[i++ % seq.length]; p.startDaily();
    await waitFor(() => p.state === 'playing', 10000, 'the Daily run');
    p.graceLeftMs = 1e9;
    for (let t = 0; t < 30000; t += 100) {
      const it = p.items.getChildren().find((c) => c.getData('kind') === 'advent');
      if (it && it.x < 520) { p.poop.y = it.y - 150; p.poop.body.setAllowGravity(false); p.poop.setVelocity(0, 0); return 'piece in view'; }
      p.poop.y = it ? it.y : 640; p.poop.body.setVelocityY(0);
      await wait(100);
    }
    throw new Error('no Advent piece showed');
  };

  /** 💪 Trials (pin the clock on or after 1 Jan): a save that cleared 🏆 level 1 (trials 1 to 3 open),
   *  a made-up board, the overlay open. */
  const trials = async ({ name = 'Poopy' } = {}) => {
    const p = P(); const m = await import('./src/save.js');
    p.setSaveState(m.ensureId(m.saveLocal({ ...p.getSaveState(), name, top: [{ score: 60, toilet: false, level: 5 }] })));
    const names = ['Rhubarb', 'Pip', 'Marigold', 'Tuck', 'Bramble', 'Clover', 'Sprout', 'Nutmeg', 'Pickle', 'Waffle'];
    globalThis.__trRows = names.map((n, i) => ({ rank: i + 1, name: n, pipes: 90 - i * 7, me: false, total: 40 })).concat([{ rank: 12, name, pipes: 5, me: true, total: 40 }]);
    globalThis.__trStats = { trial: [{ id: 'fast_food', best: 9, place: 3, maxPipes: 9 }] };
    p.fetchTrialRows = () => Promise.resolve(globalThis.__trRows); p.fetchTrialStats = () => Promise.resolve(globalThis.__trStats);
    p.postTrialScore = () => Promise.resolve('keep'); p.postWaits = () => false;
    p.handleChrome('trials');
    await waitFor(() => __flappy.scene.isActive('Trials') && __flappy.scene.getScene('Trials').boardRows?.[0]?.name?.text === 'Rhubarb', 10000, 'the Trials overlay');
    return 'trials';
  };

  globalThis.tut = { P, wait, waitFor, seedSave, stubProfile, stubBoard, clickText, roomLobby, onlineRace, tournament, dailyToPiece, trials };
  return Object.keys(globalThis.tut).join(',');
})()`;
