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
  /** A made-up player in this page's own save (name only; the save module's own rules apply). */
  const seedSave = async ({ name } = {}) => {
    const m = await import('./src/save.js');
    const p = P();
    const next = { ...p.getSaveState(), ...(name ? { name } : {}) };
    p.setSaveState(m.saveLocal(next));
    return p.getSaveState().name;
  };
  /** The profile card's server answer, made up (see the smoke's profile section for the shape). */
  const stubProfile = (profile) => {
    globalThis.__profile = profile;
    P().fetchProfile = () => Promise.resolve(globalThis.__profile);
    return true;
  };
  /** Rows a board shot shows, made up; the wiring per board is added by plan 78's probe (78.3). */
  const stubBoard = (rows) => {
    globalThis.__tutBoard = rows;
    return rows.length;
  };
  /** The game's DOM button whose text contains label (case-insensitive), clicked. */
  const clickText = async (label, sel = 'button') => {
    const el = await waitFor(() => [...document.querySelectorAll(sel)].find((b) => b.offsetParent !== null && b.textContent.toLowerCase().includes(label.toLowerCase())), 5000, 'a button with ' + label);
    el.click();
    return el.textContent.trim();
  };
  globalThis.tut = { P, wait, waitFor, seedSave, stubProfile, stubBoard, clickText };
  return Object.keys(globalThis.tut).join(',');
})()`;
