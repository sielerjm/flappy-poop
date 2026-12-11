/**
 * smoke_map.mjs: which smoke sections a changed path needs (plan 65, step 2.2).
 *
 * Input:  a list of repo-relative paths (tools/smoke_run.mjs --changed passes the branch's changes).
 * Output: selectSections(paths) -> { mode: 'none' | 'full' | 'subset', sections, why }.
 *
 * Plain data, one entry per line, sorted by path. The rule (plan 65): a scene or ui file gets an array of
 * section names ONLY where a section's `about` text in tools/headless_check.mjs names that scene or panel;
 * every other scene and ui file is 'full'. When unsure, 'full': a missed section costs more than a slow run.
 * Any path outside src/scenes and src/ui (src/logic.js, src/save.js, index.html, tools/, package.json, ...)
 * selects the full run; so do src/main.js and an unmapped scenes/ui path. Paths under tests/ and any .md
 * file never need a run. A subset also runs ALWAYS, and expandOnly() adds each section's `needs`
 * (a section without `needs` continues every section before it).
 *
 * A new SECTIONS entry fails tests/smoke_run.test.js until it is placed here (a MAP array or ALWAYS).
 * Created by Michael Sieler. Last updated: 2026-12-08.
 */
import { SECTIONS, expandOnly } from './headless_check.mjs';

export const MAP = {
  'src/scenes/About.js': 'full',
  'src/scenes/Advent.js': ['advent'],
  'src/scenes/Boot.js': 'full',
  'src/scenes/Changelog.js': 'full',
  'src/scenes/Daily.js': ['advent', 'christmas', 'daily', 'streaks'],
  'src/scenes/Feedback.js': ['education-quiz', 'error-card'], // the bug form; education-quiz opens it
  'src/scenes/HowTo.js': ['christmas', 'howto-seen'],
  'src/scenes/Language.js': 'full',
  'src/scenes/Leaderboard.js': ['advent', 'daily', 'education-share', 'home', 'profile', 'run'],
  'src/scenes/OnlineRace.js': ['online-race', 'online-reload'],
  'src/scenes/Over.js': 'full', // the game-over panel is touched by many sections
  'src/scenes/Play.js': 'full',
  'src/scenes/Quiz.js': ['education-over', 'education-quiz', 'education-revive', 'education-share', 'education-superq', 'education-unlock'], // the quiz card
  'src/scenes/SantaPicker.js': ['christmas'],
  'src/scenes/Settings.js': ['blocked-storage', 'skip-splash', 'testmode', 'versus-match'], // testmode: its start level, Invincible, power-ups; versus-match opens it
  'src/scenes/Stats.js': ['education-over', 'education-share', 'profile', 'streaks', 'trials'], // the profile; education-over and trials open it
  'src/scenes/Trials.js': ['trials'], // the 💪 overlay (plan 33)
  'src/scenes/Versus.js': ['tournament', 'versus-ghost', 'versus-join', 'versus-match'],
  'src/ui/button.js': 'full',
  'src/ui/coinText.js': 'full',
  'src/ui/countLine.js': 'full',
  'src/ui/eduDataPanel.js': ['education-backup', 'education-share', 'invite-link'],
  'src/ui/eduIntroPanel.js': 'full',
  'src/ui/errorCard.js': ['error-card'],
  'src/ui/finish.js': ['daily', 'level1', 'levels'], // the finish-line texture; daily: the endless course has none
  'src/ui/focus.js': 'full',
  'src/ui/glow.js': 'full', // Quiz, Play, Advent and Over draw it
  'src/ui/helpCard.js': ['advent', 'christmas', 'daily'], // the (?) card, in Advent and Daily
  'src/ui/infoCard.js': 'full',
  'src/ui/levelBar.js': ['mystery', 'online-race', 'versus-ghost', 'versus-match'], // the level bar, the rival marker on it
  'src/ui/onlineAccountViews.js': 'full',
  'src/ui/onlineFriendsViews.js': ['online-friends', 'online-invites'],
  'src/ui/onlineLobbyViews.js': 'full',
  'src/ui/overlayStack.js': 'full',
  'src/ui/pager.js': 'full',
  'src/ui/panelFrame.js': 'full',
  'src/ui/perfMeter.js': 'full',
  'src/ui/pipeShade.js': 'full',
  'src/ui/savePanel.js': ['education-share', 'education-unlock', 'home', 'pad', 'profile', 'testmode'], // education-unlock, testmode: the name field's words
  'src/ui/scrollView.js': 'full',
  'src/ui/shareCard.js': 'full', // Over's share and src/share.js
  'src/ui/snowfall.js': ['advent', 'christmas'],
  'src/ui/tabs.js': 'full',
  'src/ui/toggle.js': 'full',
  'src/ui/tournamentPanel.js': ['online-friends', 'online-invites', 'online-join-link', 'online-reload', 'tournament'], // the 🌐 window is in this panel
  'src/ui/tray.js': 'full',
};

/** Sections no scene or ui file is mapped to; they ride along with every subset. */
export const ALWAYS = [
  'death',
  'farts',
  'final',
  'online-client',
  'overlays',
  'pad-overlays',
  'phaser-fallback',
  'pipes-after-over',
  'resync',
  'run-stats',
  'share',
  'skip',
  'wide',
];

function ignored(path) {
  return path.startsWith('tests/') || path.endsWith('.md');
}

/** Why this path needs the full run, or null when a MAP array covers it. */
function fullReason(path, map) {
  if (!path.startsWith('src/scenes/') && !path.startsWith('src/ui/')) return `${path} is outside src/scenes and src/ui`;
  if (path === 'src/main.js' || path === 'src/scenes/Play.js') return `${path} is the whole game`;
  if (!Object.hasOwn(map, path)) return `${path} has no entry in the map`;
  if (!Array.isArray(map[path])) return `${path} is mapped to the full run`;
  return null;
}

export function selectSections(paths, { map = MAP, always = ALWAYS, sections = SECTIONS } = {}) {
  const relevant = paths.filter((p) => !ignored(p));
  if (!relevant.length) {
    return { mode: 'none', sections: [], why: paths.length ? 'every changed path is a test or a .md file' : 'no changed paths' };
  }
  for (const p of relevant) {
    const why = fullReason(p, map);
    if (why) return { mode: 'full', sections: [], why };
  }
  const want = new Set(always);
  for (const p of relevant) for (const n of map[p]) want.add(n);
  return { mode: 'subset', sections: expandOnly([...want], sections), why: `sections for ${relevant.join(', ')}` };
}
