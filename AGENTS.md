# AGENTS.md — project context for humans and AI agents

Read this first. It says what Flappy Poop is, where things live, which rules the
code depends on, and how to check your work. `README.md` is the player/maintainer
guide; this file is the map for anyone changing the code.

## What this is

Flappy Poop is a Flappy Bird clone for phone browsers: a poop emoji flaps through
the gut dodging pink intestinal-fold pipes. One point per pipe pair passed; fiber
is +3 (it sits between pipe pairs like a bean), bad bacteria is −3 (floor 0; never before level 2, pair 5), and a probiotic blocks one bacteria hit for
5 pipes (pickups stack; a hit clears the stack). Fiber eaten while a probiotic is up makes a
**postbiotic** (`effects.applyFiber`): pipes and fiber score × `items.postbioticMultiplier` (2) until
the probiotic countdown ends, fart pipes included; another probiotic extends it, a hit ends it. A
**mystery box** (`TUNING.mystery`, spinning spritesheet) opens into one reward: probiotic 20 %, one bean 20 %,
a 5-pipe postbiotic 5 % (×2 already on), three beans 5 %, 5 coins 10 %, 10 coins 5 %, 15 coins 1 %, else
fiber (34 %, `rollMystery`; no box holds the 🏁 skip since plan 28, 4.6, its 1 % went to fiber); a draw that cannot
do anything (bean with a full bag) becomes fiber (`resolveMystery`). Test mode keeps the 🏁 (Settings' power-up
row, `grantTest('skip')`; greyed in a level break): it scores every pair left in the level at the current multiplier (countdown
paused, like a fart), clears what is ahead and brings the finish line in from the right edge. The first
box is guaranteed after one of level 3's first four pairs (`scriptedMysteryPair`, so before pipe 5); on every
later pair boxes roll at half fiber's weight (`mysteryRolls`). On level 3 they hold still midway between two
gaps; from level 4 they bob at half fiber's speed (`mysteryMoves`). **Coins** (`coin.png`, a golden corn
kernel: 12 spin frames of 106 px drawn at `coin.displayPx` 53 with a `coin.radius` hitbox, spinning in the
field at `coin.frameMs` 100 ('coin-spin'), frame 0 wherever it is shown still) are not in the item roll:
from level 2 an extra coin fills a band slot nothing else took (`course.coin(n)` at `coin.chance`, its own
stream in both modes), and every level carries **one guaranteed kernel**
(`Play.armKernel` from `course.kernelPair(level)`: level 1's waits `coin.firstAfterPipePx` past its last pair
at that pair's gap, still; from level 2 it takes its pair's band slot, or the next pair's without a box or
bean, or past the last pipe; `clearFieldAhead` re-arms it when a respawn clears it untaken). A coin or a
box's coin draw goes into the purse (`effects.addCoins`, `Coin_Pickup.mp3`), shown in the top-left
inventory over the beans (`inventoryRows`, `TUNING.hudInventory`: the rows shown stack from the top; in an online race they start at `TUNING.online.inventoryY0`, below the opponent's pill; the rows are coins, beans, then the caught Advent gift: a December Daily run's gift from the catch to the next run's start, made at the catch, `hudInventory.giftPopMs` pops it in, lifted in a level break, and the lights' soft white copy covers it via `hudShadowCopy` / `addHudShadow`). Coins
last **one run**: `start()` empties the purse, nothing is saved, a single-player death empties it and clears
every power-up (`effects.clearPowerups`), and a two-player crash keeps `crashCoins` (90 %, rounded down) and
clears the power-ups. Pickups with no motion data pulse (`pulseStill` / `pulseScale`, `stillPulseScale`,
`items.stillPulse`), their circle body re-fitted each frame so the hitbox holds. The **shop** (`TUNING.shop`): in a level break a
pill under the banner (`shopButtonLayout`: y 800 in a one-player break, under the poop at mid-height, plan 28 5.1; a
match half's, `{ match }`, at y 720, with the 🏅 Bracket pill a row under it; it reads "Shop" beside the corn kernel with no number since
plan 26's A2 (`shopPill`; the HUD shows the purse), `createButton`'s `icon`, and these notes and the
code's comments still call it the 💰 pill; dimmed at 0 coins; the break's hint never names it) opens a
panel of rows (`shopLayout`, `SHOP_ITEMS`) in the chrome column: fiber 1, one bean 6,
a super bean 16 (fills the bag to `superBeans`), a mystery box 5 (the plain draw table, `pairsLeft` 0 so a
skip becomes fiber). `buyBlocker` / `canBuy` grey a row the purse or the bag refuses; `Play.buyItem` spends
and applies it, and the reward animates in the paused break. A box bought from the panel (`shopBuy` passes
`reel`) spins the **slot machine** first (`spinReel` / `finishReel`, `TUNING.shop.reel`, `reelStrip` /
`reelProgress` / `REEL_FACES` / `mysteryFace`): the draw is resolved and paid at once, a window over the rows
scrolls the strip right to left on a cubic ease-out (`sfx.tick` per face, `sfx.reelStop` and a pop on landing),
holds `pauseMs`, then `openMystery(draw, …, { reveal: false })`; `shopBuy` refuses while it spins and
`closeShop` (so the level start too) finishes it early with the rising reveal. A postbiotic doubles a kernel
picked up (`collectItem` pays `effects.multiplier()`), never a box's coins or a level's. In a test run
(`testCoins`, single player) the purse is endless (`purseCoins` → Infinity, `countText` reads ∞,
`buyItem` spends nothing) and `setTestMode(false)` empties it. ✕, a tap outside the panel, Esc / P / B and
the power input (B key, RT, a versus power key) close it (`chromeIntent` `closeShop`, arming the resume
lockout); closing never continues the level. The game-over panel shows `collected.coin` beside the pipes
(the share card does not). Level 1 is
scripted (probiotic at pair 3, fiber after 4 and 7, a bean after 9) and its fiber and bean hold still midway
between the two gaps; from level 2 they bob and a bean rolls per pair
(15 % per pair to pipe 20 with one guaranteed by guaranteeScore, 6 % after);
beans stack to maxBeans (3); one charges a fart power (stink lines + glow; tap the poop
or the bean button) that plays `fart_accelerate.mp3`, ramps the scroll speed up and
down so five pipes pass in `beans.normalPowerMs` (2.5 s; the clip fades out over `normalFadeMs` and is
cut, `fartDuration` / `fartVolumeFrac`), or superPipes = 20 over the whole clip with superBeans = 3 held,
under a rainbow glow, floats the poop on a ±15° undulating wave, and cannot die; items pass
through it and the probiotic countdown pauses. A normal fart spends one bean (the rest stay in the bag, up to maxBeans); a super fart spends all three. Hit a pipe, the ceiling, or the floor and the run ends (dead-poop
face). Best score and settings are kept in `localStorage`. The run is cut into
**levels** by pipe pairs passed (`pipesPassed`, fart pipes included; score never):
level n is `levels.pipes[n − 1]` (10, 25, then 50 each); ends at 10, 35, 85, 135,
185, 235, 285. Level 7 (rectum, `levels.lastLevel`) is the last: crossing its finish
line wins the run (`win()`, Over headline "YOU MADE IT OUT!", score saved at level 7).
Pipe spacing is `pipeSpacing(level)`: `pipeSpacingPx` (412) from
`levels.spacingRefLevel` (3) on, scaled by the speed ratio on the slower levels
before it (487 px on level 1, 446 on level 2); speed is
`levelSpeed()` (275 + 25 per level, capped at `levels.maxSpeed` 325 = level 3's speed, so
levels 3+ share one cruise and later difficulty is content), applied when the break ends; the gap
is `levelGap()` (`gapHeight` × `levels.gapScale[level − 1]`: 1.1, 1.05, then 1). **Moving pipes:** from
`pipeMove.fromLevel` (4) a share of the pairs (`pipeMove.chance` and `ampPx` per level) bob their gap
centre on a sine whose average vertical speed rises linearly (`speedPx` 20 px/s on L4, + `speedStepPx`
20 per level; `pipeMoveParams` derives each row's period: 6 / 4 / 4 / 4 s), resting `pipeMove.holdMs`
(300) at each end: `gapBobY`'s `holdMs` freezes the sine's time at its peaks, added to the cycle, so the
swing's speed (and `pipeMoveShiftPx`) is unchanged. A moving pair wears a
lighter pink (`pipe-moving`, painted once by `createLightTexture` in `ui/pipeShade.js` at
`pipeMove.lightenFrac`): `rollPipeMove` at spawn (after the item and bean
draws; never for the centred pair after a fart; amplitude clamped into `gapBounds`), `gapBobY` in
`update()` moving both columns, a probiotic / bacteria in that pair riding the gap centre (`bob: 'pair'`).
`pipeMoveShiftPx` is the gap's shift during one column crossing (its `driftShare`: a December storm slows the
drift with the scroll, `Play.stepPipeMove`); `tests/tuning.test.js` keeps every
row, in calm air and at every storm level, under three quarters of the poop's clearance (and every period ≥ 4 s) so the motion alone can
never clip a centred poop. One spacing after a level's last pair a checkered finish
line (generated texture, plain Image) scrolls in and no pair follows it outside a
fart; crossing it (any level but the last) bumps `level`, plays `NewLevel.mp3` (`sfx.levelUp` blip if the
sample is missing), and pauses the run as the
level break (`levelBreak`, the normal `'paused'` state with its own banner "LEVEL n
· segment / Tap to continue", the poop gliding to mid-height in every break: `levels.breakPoopY` in a normal
one-player run (plan 28, 5.1: Michael, 16 Nov; the banner sits higher, at `eduBreakLayout`'s `titleY`, as an education
run's, and the 💰 pill under the poop at y 800; a match half's stays at y 720), `levels.eduBreakPoopY` in an education run (plan 28, 1.1), and
`GAME_HEIGHT / 2` in a match half (its banner at 40% of the height, as before), and bobbing; the bean
button hides while it lasts, and the purse, the beans and the 📚 / 🧪 badge draw above the pause
shade at full brightness (`breakHud`); the
background crossfading to `levelColor(n, LEVEL_COLORS)`, Set2 colours cycling). A fart never carries the poop past
the line: crossing it cancels the power (`effects.cancelPower()`, `endPower()`),
so only the pairs actually passed have scored, and the break starts at once. A progress bar (`ui/levelBar.js`) fills one
step per pair. Each top score remembers its level. A signed
**user code** (`fp1.<payload>.<sig>`, the save code) carries a player's username
and best 6 scores between browsers via copy/paste (the save panel, opened by the
ready screen's user button); spec in `docs/save-code-spec.md`. The code's
random `id` is also the leaderboard identity. **One player across devices** (2026-11-08):
a username belongs to the player holding it on the board (`submit_score` raises
'name taken'; the panel asks `name_available` first through `Play.checkNameAvailable`
and refuses the name with the Sign in steps; the board cannot say → saved locally,
`saveNameOffline`; a refused sync sets `Play.boardNameTaken`, shown by the panel and
the 🏆 footer). **The name rule** (plan 71): the server's internal `name_ok(text)` refuses a name that is blank once trimmed with
JavaScript's `trim()` set (spelled as explicit code points, matching `validateName`), besides the old 1 to 16 characters and no control
character; every function that takes a name uses it (the post functions, `name_available`, `player_stats`' lookup by name,
`link_online_player`); the table CHECKs are unchanged. The board functions (🏅, 🌞, 🧩 and
`trial_rows` for 💪) and `board_tags` leave out a row whose shown name (the 🏆 name if any, else its own) fails `name_ok`, before ranks are
counted, for everyone including its own player. The game's readers (`src/leaderboard.js` `boardRows`) for 🌞, 🧩, 🏅 and 💪 drop a row
whose name is a string failing `validateName` and keep the rest of the page; any other junk row still makes the page null. `fetchTop`
(🏆) is unchanged. **Sign in, Sign out, Merge players…** (plan 44, 0.29.0; the save panel's words, replacing Load and Clear).
Signed out, the panel shows only **Sign in** and **Create user**, each with its own screen and ‹ Back. Sign in
pastes a code: a preview card from the code alone (no server call), a line for a guest's progress, then one
tap. A guest's progress joins the code's player: the code's state wins, `queueMerge(code id, guest id)`
(`createMergeStore`, drained first by `syncLeaderboard`). The board folds the rows and keeps the guest id as
an alias (`player_aliases`), so every id resolves to one player. Create user saves the username and shows the
code popup (`save-explain`) before the dashboard. Signed in, **Sign out** opens an inline confirm (the code
with its own Copy, then Clear's notes: cards, 📚 sharing, pilot, 🌐) and then `Play.signOut`, which forgets
what Clear forgot and leaves online play as Clear did (`unlink_online_player`, only on a device that holds
a session). **Merge players…** pastes a second code and shows both cards; a tap picks the one whose name
stays, this device's by default. This device kept: `merge_players(device id, code id)`, the id and name of
the device with the scores unioned, `noteRename(device name)` so the next post carries the name even when the
kept id has no board row yet, and `Play.forgetBoardCache` so the folded player's bests, totals and days are
pulled on this page. The code kept: exactly the old Load (`merge(before, pasted)`, `forgetRename`,
`queueMerge(code id, device id)`). This player's own code in Merge says "That's already you." and writes
nothing. **Online play follows seniority, not the pick:** `fold_player` gives trust to
the player whose trusted device went online first; the online name is the board name every kept row carries
when either side has board rows (plan 63, D2), else the trust side's. With this device kept, the id does not change, so the
session stays (no `onlineLeave`) and the next 🌐 open reads the trust, which the fold may have set to
pending (pair again). When the code's player is senior, the kept player's devices become pending and the
friends swap to the senior side. The client sees only this device's session, so the Merge confirm's
🌐 line (`saveMergeOnline`) shows only while this device holds an online session. The schema comments in
`db/schema.sql` (about 107 and 1379-1381) still say the pasted code is kept; they stay as they are, since an
edit means a restamp. **The board's name wins** (2026-11-09): `syncLeaderboard` asks
`player_name` (`Play.fetchPlayerName`) and adopts it (`nameAction`, `Play.adoptBoardName`,
`showAdoptedName` in an open panel) unless the name is a rename typed on this device
(`createRenameStore`, flappyPoop.rename, set by the panel's store, cleared once a post
carries it, by Sign in and by Sign out); the first `Play.create` of a page load syncs. **Scores flow down
too** (2026-11-11): after the name step `syncLeaderboard` runs `Play.pullBoardBests`, which reads the
player's two board rows (`Play.fetchBoardBests` → `fetchRank` off / on the toilet, aliases resolved) once
per page and id (Sign in, Sign out and a Merge keeping this device ask again: `Play.forgetBoardCache`) and folds them into `save.top` (`mergeBoardBests`), so a
code or device that never played them catches up (the home button, the code and, via `showBoardScores`,
the Sign in's welcome line follow); a pulled row that is now the device's best of its kind is filed in
`submitStore`, so it is not posted back. **Sign out** forgets the player on the device only (the confirm
replaced Clear's two taps; `saveClearConfirmMs` now serves three two-tap buttons: the tournament's Abandon, the level break's Quit and a local race's Quit in its pause).
**Test mode** is a session-only sandbox: typing either of `TEST_MODE.words` (`pooptest` or `testpoop`, any
case) as the username and pressing Save toggles it (a trigger word is never stored as a name, so it can
never relabel the player's leaderboard row). Settings then grows a test section:
start level for the next run (`testRunStart`: the pairs before it passed, a par score), Invincible (on by
default; pipes, ceiling and floor cannot kill), power-up buttons (`grantTest` → `openMystery`) and Exit.
A test run (`runIsTest`, latched for the whole run) records nothing: no legacy best, top list or
leaderboard sync, and Over says so. A 🧪 badge shows while it is on. Settings' **Date** row (plan 17, 1.6;
`registry.testPretendDay`, session-only, counted only while `testMode` is on) steps the *decorations'* clock a day at a time
(`nextPretendDay`; back on today it is the real date again), so December can be seen in November. It moves only the *practice* Daily's day (plan 17, 2.2: `dailyDay`; see the Daily Dump's December exception); every stored or posted day stays on `utcDayKey()`.

It is a side project by Michael Sieler (gut-microbiome researcher), hence the
theme. The logical field is 1280 px tall and as wide as the window's aspect asks,
from a phone portrait (720, `GAME_WIDTH`) to 2:1 (`FIELD`, `fieldWidth()`), so a
desktop window fills sideways; the world (background, pipes, items, dimmers) spans
the whole width, the chrome (tray, level bar, HUD, ready buttons) keeps its phone
layout in a centred 720 px column (`uiColumn()`), and the poop sits at
`poopXFrac` (25 %) of the width (`poopX()`). The width is fitted on every Play
(re)start (`applyFieldSize`); a window resize or a phone rotation re-fits at once on
the ready screen and otherwise after Home (`onFieldResize` → `update()`), never
mid-run: a running run auto-pauses at that moment. While an online race runs, a resize
goes to `OnlineRace.onFieldResize` instead, which re-fits the canvas around the same field with no
pause (a guest turning to landscape keeps its field by design; commit 11321ac). Android home-screen installs are
portrait-locked by the manifest (iOS ignores that), by choice. A run start,
the end of a level break and the end of a fart pre-fill the field (`prefillPipes`,
`prefillPairs`): the first pair `pipeLead` ahead (the phone's `pipeLeadPx`, 668 px, plus
`prefill.leadGrowth` of the width beyond a phone's, so on a wide field the first pipes
settle a little past the middle: a buffer before the poop reaches them), then one per
spacing to the edge (a phone keeps its one edge spawn); a skip's finish line gets the
same lead. On a wide field
the pre-filled stretch does not pop in: it sweeps in from the right edge over
`prefill.sweepMs` (`sweepOffset`: quadratic ease-out, fastest off the edge and braking
to the level's scroll speed by about the field's middle, fading from transparent),
settling exactly where the pre-fill put it.
**Two players** (`src/versus.js`, `scenes/Versus.js`): a 👥 toggle under the toilet toggle, offered
on phones too (plan 39 D2; never in test mode, never inside a match), turns the start tap into a tournament (every
two-player session is one: the **Tournament** paragraph below; its races are the matches here). The toggle
shows through `Play.versusOffered()` (outside a match, not test mode; no longer gated on `splitFits`);
`launch()` with 👥 starts Versus where `Play.splitFits()` (= `versusAvailable`: landscape, at least
`versus.minViewportH` css px tall), else opens the 🌐 window over Play (`Play.openVersusWindow`, no
Versus behind it, 🌐 locked on). Over a running Versus the local lobby gets a 🌐 row, off. A match half reaches its host only through `Play.versusHost()`, which looks up
`matchHostKey(match)` (`match.hostKey`, else `'Versus'`); `createMatch` stores no key, so every split-screen
match and tournament race is Versus's. Each split-screen half shows its player's name on a pink-edged pill at the
bottom of the half, above the tray, for the whole match (`Play.nameLabel` on `Play.nameBox`, shrunk to clear P1's
pause button; only when the match has no `hostKey`, as the online race names its opponent in its own HUD). The Versus
scene sets the canvas to two half-window fields (`versusLayout`, capped at `FIELD.maxWidth / 2` each),
launches `Play` as P1 on the left strip and `PlayB` (a second Play instance) as P2 on the right (each
`Play.init` gets `{ player, match, fieldW, fieldX }` and a camera viewport), and sits above both. The
join screen claims a slot per device (`claimDevice`: a tap takes its own half, a keyboard group
(`versus.keys`: W / Space + E / Left Shift, ↑ / Enter + Right Shift / Numpad 0) or a pad the first free
slot), then counts 3-2-1-GO: the halves slide their poops into place under the "3" (`Play.launch({ hold
})`) and **GO starts the race** in that frame (`Versus.go` → `Play.startRace`) with a toilet flush
(`Versus.flush`, `ToiletFlush_Win.mp3`); GO stays up one beat. A player's flap within
`versus.startBoost.windowMs` of GO (`armStartBoost` / `tryStartBoost`, only from the chrome 'flap' action,
never the launch's own flap) scrolls that half `distancePx` (two poops) further over `durationMs`
(`boostPeakMul` on `fartMul`'s surge) with the fart face; a fart, a respawn or the run's end cancel it.
**The count's last second (plan 74, 1.1):** from "1" (`versus.countLockMs` 900 before GO, read from the pending
step's timer, `Versus.countClock` → `msToGo` / `countTapVerdict` in `src/versus.js`, never `time.now`) a
player's press is a start call, not a cancel: within `startBoost.preMs` (150) of GO it books the boost
(`Play.bookStartBoost`), which `armStartBoost` starts at GO with "Perfect start!" and no after-GO window
(one boost per GO); earlier it is "Too early!" (`spendStartBoost`): no boost at that GO, the count runs on,
no slowdown. One call per GO per half (`Play.startMark`); a count held under an overlay or cancelled clears
both (`clearStartMark`); a held key's auto-repeat (`PRESS_REPEAT`, set by `withInput`) never calls. The match
start's count never cancels and books the same way (`Versus.onJoinInput` → `onCountInput`). The online race
keeps the after-GO window only (D4; `tests/versusStart.test.js`). Both halves run one **shared course**
(`createCourse(seed, this.tune, { shared: true })`: every draw per pair and purpose, the pair number standing
in for the score gates, beans spawning into a full bag), while each player's mystery **draws** come
from their own stream (`rngDraw`) on the **catch-up** table (`catchUpTier` / `catchUpDraws`: 10–24
pipes behind doubles the bean draws, 25+ forces bean3 = a super fart ready). Each half publishes its
slot every frame (`publishSlot`: score, pipes, level, distance, y, angle, frame, alpha; the distance is
the half's place on the course: the scroll, re-anchored at the end of every re-fill and after a skip by
`rebaseDistance` on `courseDistance`, since a fart, a respawn, a skip or a re-fill's fixed lead would
otherwise drift it from the pipes) and shows the other as a faded **ghost** in its lumen at the
distance gap (`ghostPlacement`) and as a
**marker** on its level bar (`rivalMarker`). In a match the bar holds the crossed level, full, from the line to
the next level's GO (`barShown`, `Play.barDoneLevel`; plan 46): the other player's marker keeps moving along it, and a rival
over the same line sits at the 🏁 untinted (`'same'`). Single player and the education break keep the old bar
(`tests/matchBar.test.js`). A crash never ends a match run: it is a **respawn**
(`startRespawn` / `tickRespawn` / `endRespawn` on `respawnPose`, state `'respawn'`): the half's world
halts, the score loses `versus.scoring.deathPenaltyPerLevel` × level (floored at 0, the −N popup), the
slot counts the crash, the poop tumbles, everything not yet credited is cleared, it glides back to
mid-screen, blinks, and plays on with the next pair at mid-height. The **first** over each finish line
(the rectum's too) earns `versus.scoring.levelClearBonus` and its popup; the second gets neither. Every finish line also pays `levelClearCoins` (the level's number, + 3
without a crash in it in a match only: `Play.crashesThisLevel`; single player gets the number alone). One
claimer decides both: `Versus.claimLevelFinish(half)` (from `Play.onFinishCrossed`) is true for the first
half over the current level's line (`levelFirst`, cleared by `beginLevel`), which also wins the level:
`slot.levelWins`, 🏁 on the result panel. Levels start together through a **ready check**: each
half's taps (once its own arrival beat's timer has fired, `Versus.onLevelReached(half)` → `levelBeats`;
never `time.now` against the arrival stamp, since Phaser's smoothed delta lets a timer run ahead of the
raw clock after a frame hitch) toggle that
player's ready (`Versus.onLevelTap(half)`, `readyHalves`; hints "Tap when ready" / "Ready! Waiting for
P2…" with "Tap again to un-ready" under it, the 💰 hidden while ready); both ready runs the match-start
3-2-1-GO (`startLevelCount` → `runCountdown`, holding while an overlay is open), a tap during its "3" or "2"
un-readies that player and cancels it (`cancelLevelCount`, a token; from "1" it is a start call, above), and GO's `beginLevel` ends both breaks in the same
frame (the flush and the start boost again). The break's tap prompt, single player's too, breathes under a
white glow copy (`Play.syncLevelHint` each frame on `hintPulse`, `TUNING.hintPulse`); `levelSubHint` is the
smaller line under it: a match's un-ready line, or in one player the education gate's line after a refused
tap (`levelGateTap`, plan 26 A2; `refreshLevelBanner` sets its text, `syncLevelHint` its visibility; it
wraps). A tap while the
shared pause is on only lifts it. Each half shops in its own break (the panel is Play's, in its strip;
the other half plays on); a shopper is never ready, so the count cannot start under an open shop. The pause key / ⏸ / Menu toggle the
**shared pause** (`Versus.setPaused`, remembering which halves it paused so a break is never ended by
the other player; a respawning half's clock stops with it). Under PAUSED on the split line sit **[Resume] [Quit]**
(plan 70, 0.40.1; `versusPauseLayout`, strings `versusResume` / `versusQuit` / `versusQuitSure`), the hint below.
`quitTap(state, now, t, target)` in `src/logic.js` decides each press: Quit ignores taps for `TUNING.versus.quitLockMs`
(700) after the pause opens (drawn dimmed, so a flapping finger cannot arm it); the first tap arms it ("Quit? Tap
again") for `saveClearConfirmMs` (4 s); a second tap within `versus.quitHoldMs` (700) of the first is held (a double
tap never quits); after that it confirms. Every old resume path still resumes (a tap anywhere, the pause key, ⏸,
the flap keys incl. P2's Enter, pad A ringless, pad B); while Quit is armed any of them only disarms it first (a tap
a half takes for itself, its pill or open shop, too). Both buttons have an interactive zone, on while they show, so
a tap on them stops at Versus (Phaser's top-only input, as an overlay's dimmer): the half under it never hears it,
so no flap and no shop row bought under it. Resume lifts the pause itself, armed or not (the resume bounce, no flap);
`Versus.pauseTapFrame` keeps a disarming tap from also resuming. A confirmed Quit calls `Versus.quitRace`
(a tick later) → `quitTournamentRace(game)` in `src/ui/tournamentPanel.js`: no result, no score, `matchId` cleared,
Versus restarts on a plain match whose lobby branch opens the tournament panel on the same match (the seeding view
with Shuffle if it was race 1). A pad cannot reach Quit (no pad focus ring there; D5 rule, decision D0040):
touch and mouse do, and the keys keep resuming. No Play.js change, no new host method (the host contract in
tests/matchHost.test.js is unchanged; tests/versusQuit.test.js). Chrome decisions in a match read
`chromeState()` (the match's state, not the half's), so a finished or respawning half still pauses and
resumes the match. The match ends once **both** have cleared the rectum (the first one out waits under
"Made it out!" / "Waiting for P2…", `showEscapedBanner`; once the match is over the second finisher's half drops the waiting line, and `Versus.onRunEnded` redraws both halves, so both read only "Made it out!"; plan 35, 4.3, tests/versusEnd.test.js); the result panel names the higher score
(`raceOutcome`, below) on a `versus.resultPanelW` (820 px) panel with each player's 🏁 level wins and 💀
count, and offers Continue | Bracket (the Tournament paragraph). A race adds nothing to a best, the
save-code score or the career, but a tournament of two or more posts to 🏅 (the Tournament
paragraph). A race score never reaches 🏆 (plan 61, below). `Versus.rematch()` (same devices, new seed) has no button any more:
the smoke restarts a match through it.

**Tournament** (🏅, `src/tournament.js`, `src/tournamentNames.js`, `ui/tournamentPanel.js`; 2026-11-09,
Release A; one mode with two players since 0.13.0, 2026-11-10): **every two-player session is a
tournament** of `TUNING.tournament.minPlayers`–`maxPlayers` (2–8). The 👥 start brings Versus a plain match,
which is the **lobby** (`match.status` `'lobby'`: the join screen hidden, `openTournament()` the next
tick, no claims); the panel is plain DOM over Versus, and the race's join screen keeps only **Bracket**
(`joinButtonsLayout`: one box at the right half's edge, P1's tray owning the left half). **Lobby**: the
count (− / +, new rows rolled as Guests, so Start is one tap) and a row per player: a pasted user code
(`claimFromCode`: `importCode` with a storage that keeps nothing and an empty local player, so the host's
save is never read or written; one row per player id), a **Guest** (`rollGuestName`: AdjectiveNoun###,
≤ 16 code points, clean words), **Use my player** (`claimHost`, once, needs a username) or **Recent** (plan 74, 1.2, D5
to D7: shown only when a pasted player of the last 24 h is not seated and is not the host; one entry seats at once,
more open the picker, `picking`, with each name and age, Add, ✕ to forget and Forget all; seating goes through
`claimFromRecent`, the paste's duplicate rule). Recent lives in `src/tournamentRecent.js` alone (it and `config.js`
are the only files naming `LEADERBOARD.tournamentRecentKey` / `tournamentRosterKey`, a scan in
`tests/tournamentRecent.test.js`): `{ id, name, at, first }` per pasted player (plus `saved: true` for a guest Saved here, 2.1), never a code, a guest or
the host; written at Start and slid at each recorded race (`onRace`, D6), and for a Saved guest at Save (D18); dropped 24 h after `at`, 7 days after `first`,
past 8 (`TUNING.tournament.recent`; a Saved player outlasts pasted ones at the cap, Stage 2 review); pruned once at boot (`main.js` → `pruneRecentAtLoad`); Forget all and the save
panel's Sign out remove it (`clearRecent`). A guest's name is a button (plan 74, 1.4): it opens a text field
(`naming`; `nameGuest` → `cleanGuestName` in `tournamentNames.js`: invisible characters out, whitespace folded,
16 code points, no clash with another row, none of save.js's `NAME_BLOCKED`); the row stays a guest (`named: true`),
so the name never leaves the device (`tournamentPayload` posts `{ id: null, name: null }`). A guest row also has
**Save** (plan 74, 2.1, D16 to D21; never in test mode): a username field filled with the row's name (`enrolling`),
`saveGuestName` (Create user's `checkNewName`, never with the guest's own name as `current`; no other row's name in any
case; never the test-mode or education word), then `Play.checkNameAvailable(name, id)` under a new id minted when the
field opens (taken asks again; no answer goes on with a note, D20; nothing reserves the name, D19). `saveGuest` builds
the code with `exportCode` on a no-op storage, so the host's save is never read or written. The row becomes a pasted
player (`{ name, playerId, guest: false }`: it posts its `{ id, name }` and the tournament is linked), Recent keeps it
at once with `saved: true`, and its code card shows (the code, Copy through `copyValue`, Got it, which only closes it);
while the entry lives, the row and its picker entry have **Code** (`codeFor` rebuilds the code, D17 (d)). Before each race (the
bracket's Play, and a result panel's Continue) the panel shows **Up next** (plan 74, 1.5; `view: 'upnext'`): the round,
"Left half: name" and "Right half: name", each with how it flaps here (`upNextCard` in `tournament.js`: the side's
`versus.keys` flap keys, "a controller" when a pad is connected, "tap your half" on a touch screen); ‹ Back to the
bracket, Play starts the race. On a fresh page the lobby offers **Same players as last time** (plan 74, 1.6;
`rosterStore` in `tournamentRecent.js`, key `tournamentRosterKey`): the lineup written at Start, live 24 h after it,
holding no id that Recent does not (a guest's name, the host as `{ host: true }` resolved from this device's save, a
pasted player as its Recent entry's id, an empty row once that entry is gone); pruned at boot after Recent, which also
drops a row's id once its Recent entry is gone (stage review 1), and ✕, Forget all and Sign out clear it; once this page starts a tournament or takes the roster the button is gone. A player with a username opens the lobby already
as row 1 (`tournamentPanel.js` makes it as that button does), else two Guests; the card's **?**
opens the help card (`view: 'help'`, Got it back to the lobby; with 🌐 on it reads `onlineHowTitle` / `onlineHowBody`, how to invite and join first, then a line on tournaments, else `tournamentHowTitle` / `tournamentHowBody`; the online home shows **?** too, a room screen does not, since the help view holds the poll's re-render), its ✕ / Esc / the pad's B leaves for
single player (a paste field closes first). The lobby rows outlive the panel (module state), so the next
👥 session starts with the last players. **Start** draws a seeded World Cup bracket (`createTournament`
→ `buildBracket(players, order)`: 2, 4 or 8 slots, byes at most one per first-round pair on a fixed
pattern, settled at once; queue order round one, semis, bronze, Final; 3 players race a semi and the
Final, the semi loser third; 2 players race the Final alone, no bronze, `placings().bronze` null) into the
game registry (`'tournament'`: `{ tour, matchId }`), so it survives the Versus restarts between races.
**Seeding** (`tour.order`: the players filling the non-bye first-round slots in order; `seedSlots` lays
them out with null byes): while `canReseed` (no race recorded) the bracket view is the seeding view, a
card per first-round pair, every player with a ⠿ handle and ↑ / ↓; `reseed(tour, from, to)` swaps two
seeds and rebuilds (pure; the bye pattern holds, so the server's bracket check still passes), a drag
(pointer events followed on the window, `setPointerCapture` in a try, the row under the pointer marked
`.drop`) swaps the dragged seed with the one it lands on, 🎲 is `reshuffle`. After the first race the
view is the match list with the next match. **Play** restarts Versus (`restartWith`) on
`createMatch(seed, { day: dailyDay(registry), levelPipes: tournament.levelPipes, names, tournament: { round, matchId } })`: the
halves run on the shorter table (`Play.tune` = `withLevelPipes(T, match.levelPipes)`, 10 / 25 / 35 / 35 /
35 / 35 / 50 = 225 pairs, two players too; every level-length helper in Play takes `this.tune`, never bare
`T`, guarded by `tests/scenes.test.js`), the join title is the round, `versusName` puts the competitors'
names where "P1 / P2" go, and Bracket there opens the bracket (nothing recorded: the race has not run).
**Mid-race**: once both halves wait at the same line with no count and no shop (`Versus.bothInBreak`),
each half shows a **🏅 Bracket** pill one row under its 💰 (`bracketButtonLayout`; `Play.bracketButtonShown`
/ `refreshBracketButton`, refreshed with the 💰 and by Versus on each arrival and the count; on P1's ring
after the 💰: while P1's ring shows, a pad's A presses the ringed button instead of going to the half as a
flap or ready tap, `Play.onPadAction`'s `ringPress`); its tap opens the panel's **peek** view
(`Versus.openPeek` → `view: 'peek'`: the match list without a "next" line, since that is the race being run;
Back to the race, ✕) and is never a ready tap; `Versus.overlayOpen` counts the panel, so a count holds
under it. The result panel decides by `raceOutcome` (score, fewer crashes, more 🏁, then
`slot.finalFirst`, set by `claimLevelFinish` on the final level; never a draw once both finish), shows
how, and offers **Continue** | **Bracket**: both `Versus.continueTournament(then)` (once per race,
`handedOff`, and only from the shown panel past `retryLockoutMs`: Esc / B / A in the `deathToOverMs`
beat before it do nothing) emit `'tournament-race'` on `game.events` with `{ then, outcome, slots }` (the
outcome fixed in `onRunEnded`, reset in `create()`: the scene object outlives restarts); the panel's
`onRace` records it with `recordResult` only while `matchId` is set (a second press records nothing),
then `then` `'next'` starts the next race at once (`startRace(game)`: the panel is closed, so it takes the
game, not `ctx`) and anything else, or the Final, opens the bracket or the **podium** (`placings`: 🥇 🥈,
🥉 from 3 players; New tournament with the same players, Home). Before 0.13.0 only Continue recorded:
Bracket on the result panel left the race open and Play raced it again. **Abandon** (two taps) clears the
registry and restarts Versus on a plain match, i.e. the lobby, with the same players; nothing is saved.
**Quit** in a race's shared pause (above) ends only that race: `quitTournamentRace(game)` records nothing and
reopens the panel on the same match, so Abandon alone ends the tournament.
**Controller**: while the panel is open `padIntent` (`tournamentPanelOpen`) sends nav, A and B to it
(`{ do: 'panel', action }` → `tournamentPadAction`; Y still mutes, the run buttons wait), ahead of a
match's own A / RT routing: the d-pad moves a gold ring (`button.pad`) over the visible, enabled buttons
by `focusNearest` on their rects (else `focusStep`), the first press lands it on the view's primary
button (`data-primary`: Start, Play, Back, Home, Got it), A clicks it, B is Esc; a pointer press hides it;
after ↑ / ↓ it follows the moved player; Start moves it to Play. A paste field needs a keyboard (Guest and
Use my player cover a pad-only setup). The card takes focus when nothing inside has it (`holdFocus`), so
Esc reaches the panel after a mouse open. With every session a tournament, `versusTitle` ("2 PLAYERS"),
`versusDraw` and the `versusPlayer` fallback are reachable only in principle (a race always has a round,
names and a `finalFirst` half); they stay as safe fallbacks. **The 🏅 medal board** (Release B, 2026-11-09): "Use my player"
gives the host's player its id (`hostSave` → `ensureId`). When `onRace` records the Final, a tournament
of `tournament.minPostPlayers` (2 since plan 39, 2.5; submit_tournament's floor) or more with any linked player (`postable`)
is queued once (`queueFinished`: `tournamentPayload(tour, newId())` with the host device's id into
`Play.tournamentQueue`, registry `posted` / `tournamentId`) and synced; an all-guest one (a Saved guest is no guest) is `posted: 'none'`.
**Two players** (plan 39, 2.4b, 2.5): `submit_tournament` accepts 2 players, who race a lone final, gold and
silver (a draw earns none); the client's `minPostPlayers` is 2, so they post like any other tournament
(`posted: 'two'` and `tournamentSaveTwo` are gone). **Race scores stay off 🏆** (plan 61, 1 Dec 2026; it reversed plan 39's 42(c), which posted every split-screen racer's score to 🏆). A race respawns a racer after a crash, so its score is no singleplayer run: 🏅 keeps BEST RACE and a race queues no 🏆 post. `racePosts`, `createRacePostQueue`, `fetchBoardName` and `Play.queueRacePosts` / `queueRaceRun` / `postRace` / `racePostQueue` are gone. `clearRacePosts` (src/leaderboard.js:419) drops an older client's `LEADERBOARD.racePostsKey` queue unsent on every load (Play.js:329). The result panel's `versusBoardLine` says 🏅. tests/racePosts.test.js, tests/raceScoresOffBoard.test.js.
**Online reports** (2.5): at `checkOver` both devices send the race to `finish_match`
(`raceReport` in src/onlineRace.js: seat order host, guest, whole numbers, telemetry =
`raceNetStats(net.stats(), netBase)` + `pause.stats()` under finish_match's 13 keys (2.7, AUD-110: each
transport counter less its value at the round's start, kept through a re-fit or rewind restart, taken again
in a rematch's round; the RTT keys as measured, an unmeasured key left out); `createRaceReporter`: one call
at a time, asks again every `TUNING.online.report.pollMs` while the answer is 'playing', `polls` times, then
every `slowPollMs`, until `waitMs` (the other device's whole resend window, tied by a test, AUD-109), then 'late'; a lost answer is
resent after each `retryMs`; 'no match' once; no 'pending' phase (3.8: the server no longer raises 'not trusted', 3.7, so a waiting device races by code and its races are saved and counted on the boards; an old 'not trusted' answer fails like any refusal; friends, 🏁 Recent races, 📱 Devices, history and status stay for paired devices); `reportLine` maps the state to the
results panel's line). `OnlineRace.startReport` / `refreshResult` drive it; a race left mid-way
(abandoned) is never reported. The 🌐 window's **🏁 Recent races** (beside 📱 Devices; paired devices only,
not on the Profile) comes from `onlineAccount.races()` (`online_history`, `historyRows`; the
`onlineAccountViews` 'races' view; "yesterday" for one day ago). 'online closed' is `onlineClosed` in the
lobby's `ERROR_KEYS`. tests/onlineReport.test.js.
**A counted online race** (`finish_match`, see the online schema) adds 🏅 gold / silver / event / best and
no 🏆 post (plan 61: `online_count_race` posts nothing to 🏆), only the server-made `run_log` row of mode `race`; no tournament receipt and no matchup, so online pairings stay
off the public rival line. The podium's line (`#tour-saved`,
`savedText`) follows the queue's outcome. Guests travel as `{ id: null, name: null }`.
`Play.syncLeaderboard` drains the queue after the merges and before the no-username return. Every queue
(runs, Daily, career, 📚 board, pilot answers, tournaments) also goes again when the browser fires `online`
and when the page is shown after a hide of `LEADERBOARD.resyncHiddenMs` (30 s) or longer, not only at boot
and game over (plan 35, 1.4): `createResync` (`src/logic.js`) lets one `syncLeaderboard` run at a time,
a trigger during a send joins it, and it never rejects. `Play.resyncOnline` and `resyncVisibility` wire it
(`this.resync ??=`, one guard per scene object so a restart keeps a send in flight; the `online`
listener leaves with the scene); a half of a match neither times a hide nor sends. The server
(`submit_tournament`) re-checks the bracket round by round, derives the medals, keeps a receipt per
tournament id (a resend is 'duplicate') and paces one per host per 60 s; stats feed `tournament_board`,
the 🏅 tab of the Leaderboard overlay; races between two linked players become `tournament_matchups`
rows for the owner's head-to-head analysis (no role can read them; a profile shows only each
player's biggest rival, by name, through `player_stats`).

**Daily Dump** (🌞, 2026-11-10, plan `.claude/plans/Archive/2026-11-10-daily-dump.md`): once per UTC
day every player flies the same endless course. The ready screen's 🌞 (`readyLayout.daily`, top
centre on the ?'s row; it breathes under a halo until today is played, `Play.refreshDailyPrompt`)
opens the `Daily` overlay, whose one button follows the player: Create user (the save panel opens
over it; `Play.setSaveState` redraws it), Play (`Play.startDaily`), See today's result
(`Play.showDailyResult`), or Practice in test mode (a test run: never claimed or posted). One play
per player, not per device (off season; in December the Daily is open all day, see below): before offering Play (and once per page load and day for the glow),
`Play.checkDailyOnServer` reads the caller's own row off `daily_board`; a score posted from another
device becomes this device's final attempt ("Checking…" meanwhile; offline it falls back to Play,
and the server still keeps only the first post). A daily
run (`runIsDaily`, latched in `start()` like `runIsTest`) builds `createCourse(dailySeed(day),
tune, { shared: true })` at `dailyLevel(day)` (3–7, `TUNING.daily`; 1 Dec of every year is `firstAdventLevel` 4, plan 57 D7, so the sure Advent gift is in reach) with `dailyRunStart` (that
level's pairs, score 0) and never leaves the level: no finish line (the spawn branch and the
pre-fill stop), a box's skip and coin draws open as fiber (`dailyDraw`), no kernel or rolled coin,
`takeCoins` refuses, "🌞 LV n" (`dailyHud`) in place of the level bar. A box's reward comes from
its pair's own stream (`course.reward(pair)`), so it is the same for everyone. The attempt is
claimed at the start (`claimDailyAttempt`, split out of `start`; `dailyStore`, `flappyPoop.daily`) and
rewritten from `update()` as the score moves; `endRun` makes it final and queues it (`dailyQueue`,
`flappyPoop.dailyQueue`) without touching the 🏆 list or best; `syncLeaderboard` finalises an
*unfinished* record left by a reload (never the run in flight) and `drainDaily` posts under the current
name. A run that crosses no pipe is no attempt (plan 48, calls D and G): `endRun` releases the record
before its sync (`dailyStore.release(day, playerId)`: only that player's unfinished record for the day
with 0 pipes), posts no 🌞 score and counts no career; `finishAbandonedDaily` releases an unfinished
0-pipe record (a reload before the first pipe) instead of finalizing, posting and stubbing it, and never
finalizes one. `dailyStore.spent(day, playerId)` (final, or pipes above 0) backs `dailyPlayedToday` and
"See today's result". Over shows the daily result: date headline, the score as a link to the board's 🌞 tab, the rank read off
`daily_board` once the post settles, the countdown to 00:00 UTC, Share (the card, and the link as its message).
A Daily Dump that crossed no pipe (plan 48, call H, option a) instead offers Play again, which starts
today's Daily Dump again (Over sets the registry flag `playAgain` to 'daily'; `Play.startAgain(kind)`
starts it only while the popup would offer it: a username and the day not used), leaves the rank cell
blank (no board lookup) and shows `dailyNotCounted` in the countdown's place.
The server (`submit_daily_score`) takes today or yesterday (UTC), checks the day's level with its
own FNV-1a (`daily_level` = the client's `dailyLevel`, including the `12-01` case, whose else branch keeps the hash), keeps the first post per player and day
('duplicate' after), and follows the score board's name claim.
**December exception** (plan 17, Stage 2a, v0.36.0): when `adventSeason` holds for the run's own day, the Daily stays open
all day, every final is posted and the board keeps each player's best of the day (`submit_daily_score`'s December branch
raises the row; `dailyQueue.addBetter` replaces a queued entry only with a higher score; `dailyStore.best(day, playerId)`
is the best on this device, an optional `best` on the one `flappyPoop.daily` record that old builds ignore). Off season it
is one attempt as before. `dailyPlayedToday` keeps its meaning (flown today: the halo, the board footer);
`Play.dailyOpen()` is what lets the popup and Over start another December Daily. The practice Daily follows Pretend date
(`dailyDay`: course, level, the popup's day); a test run still posts and stores nothing.

**💪 Trials** (plan 33, `.claude/plans/33-challenge-mode.plan.md`; open from 2027-01-01, `TUNING.trials.from`): seven hand-built,
endless, escalating courses, the same for every player and every attempt, scored by pipes flown. Push 1 holds tiers 1 and 2: High Road, Low Road
(`high_low`: gaps alternate high and low, the swing widens every 5 pipes), Fast Food (`fast_food`: 420 px/s from pipe 1), Squeeze (`squeeze`:
gaps shrink 10 px every 5 pairs, 340 to 230), Rush Hour (`rush_hour`: +15 px/s every 10 pipes, 300 to 520) in tier 1; Tailgate (`tailgate`:
spacing 412 to 300 px), Peristalsis (`peristalsis`: every pair moves) and Heavy Load (`heavy_load`: gravity x1.3, flap x1.15, gaps shrink
slowly) in tier 2. The numbers are `TUNING.trials` (ramps `{ from, step, every, to }`, one `rev` per trial; a retune after launch bumps that
trial's `rev`, so its board starts again); the rules are `src/trials.js` (pure): `trialById`, `trialSeed(id, rev)` (FNV-1a, as `dailySeed`),
`trialCourse` (the `createCourse` hooks: a gap's centre and a pair's swing), `trialDiff(trial, k, p)` (gap, spacing, speed, `gravityMul`,
`flapMul` at pair k and pipes passed p), `trialRunStart`, `gapFloor` and `reachableDy` / `stepReach` (closed forms: the smallest gap a perfect
flap arc clears, how far the poop can move between two pairs; a gap is drawn inside the band that reach allows, so a harder trial varies its
gaps less; `tests/trials.test.js` walks 500 pairs of each for gap >= floor + `slackPx` and a change <= reach - `marginPx`; never a solver),
`levelsCleared`, `trialsOpenCount`, `trialUnlocked`, `trialsUnlockedCount`, `trialRows`, `trialsFirstRow`, `trialProfileRows`, `trialPlacesFrom`, `trialsOpen(day)` and `trialsDevSwitch`. The date gate is
`trialsOpen` on the game's day (`dailyDay`, so test mode's Pretend date can show it early) and the server's `trials_from()`; the dev-host-only
`?trials=open` switch (`trialsDevSwitch`, honored on `localHost` only) lets one real run happen before the date. `Play.trialsOpenNow()` is what the home 💪 and `startTrial` both ask, so the switch opens both.
Push 2 (tier 3, the 💪 medal table, 🏋️ Heavyweight Champion) is not built.
**A run** (`Play.startTrial({ id })`, then `start()` latches `runIsTrial` and `this.trial = { id, rev, goal, startPipes, playerId, reached }`):
level 3's numbers, `createCourse(trialSeed(id, rev), tune, { shared: true })` with `trialRunStart` (its pairs counted as passed, score 0),
never leaves level 3, endless: no finish line, no skip. Spacing, gravity, both flaps and speed ride `this.diff` (`Play.pairSpacing()`: a trial's own
spacing, every other run's `pipeSpacing` live). Score = pipes flown (`runPipes`, from `startPipes`). A run that flies no pipe counts as nothing
(the zero-run rule, plan 48: `runNotCounted` comes first in `endRun`). Off in a trial: items, beans, boxes, coins and kernels, the shop, the
toilet, 📚, storms, Advent piece rolls, the Share button. The background color steps every 25 pipes (a cue; the HUD carries the count). At
the goal (25) the trial gets its **✓** (a "✓ Cleared!" popup and `NewLevel.mp3`; the run keeps going). A ✓ is kept per trial id, never per
`rev`, and is permanent; it is stored with the run's best at the crash (a tab killed first loses it, and another device learns it at its next
page load: accepted, the unlock chain's D6). **The unlock rule** (the unlock chain, 0.41.2, replacing plan 72's one trial per 🏆 level): nothing
opens until 🏆 level 1 is cleared; then `TUNING.trials.firstOpen` (3) trials, plus one for each ✓ on any current trial, in order, never past the
seven (`trialsOpenCount(progress)`, with `progress.cleared` the ✓; making it out opens nothing more). `levelsCleared(progress)` (plan 72) is every
level once the player has made it out (a win or the win badge), else the best level reached minus one, never past level 6; only `≥ 1` matters
now. `trialUnlocked` opens trial n when n ≤ that count; `trialsUnlockedCount` counts the open ones. Test mode opens all seven as practice and
stores and posts nothing.
`Play.trialProgress()` is the 🏆 record, the largest of three sources: the career totals, the `player_stats` single kept by `pullTrialPlaces`
(`trialSingle`, this id only, so another device's runs count) and the top list's best level, plus the win badge; `Play.trialLocks()` adds the
✓ (`trialCleared`) and is what `startTrial` (it refuses a locked trial), `trialsGlowing` and `markTrialsSeen` read.
**The device** (`createTrialStore`, `flappyPoop.trial`, keyed by player id as the daily store is: ✓ per trial, a best per `id:rev`; a second
player on the device starts clean, a sign-in with another player's code leaves this device's unposted records under the earlier id) and the
post queue (`createTrialQueue`, `flappyPoop.trialQueue`, `trialQueueMax` 20, entry `player:trial:rev`, a better score replacing a queued one).
The run row (`runStats`: `mode` 'trial', `trial` and `trial_rev` as row fields beside `mode`, score = `data.pipes`) is queued first and its
queue entry pinned until the trial's post goes (`waitsForRun` learns 'trial'; `Play.runBehindUnposted`), as the single and daily rows are.
`syncLeaderboard` runs `drainTrial` after `drainDaily` and its answers, then `pullTrialBests` and `pullTrialPlaces` once a page load.
**The rename carry** (plan 71, `Play.carryTrialRename`, after `pullTrialPlaces` and before the 🏆 posts): while a rename typed here is pending
and not yet carried (`trialCarryStore`, localStorage `flappyPoop.trialCarry`, cleared by `signOut` and `forgetRename`) and Trials are open, it
re-pulls `trial_bests` and posts one entry with a stored row at its stored pipes under the new name through `submitTrialCarry` (0 allowed;
`submitTrialScore` keeps 1 or more); 'ok' or 'kept' marks it. The trial post never clears the rename store (only a 🏆 post that answers ok
does). A held-only best is never sent.
`Play.trialBoard(id)` (the top 10 and the player's own row, also refreshing the place), `fetchTrialRows`, `fetchTrialStats` and `postTrialScore`
are the methods the smoke stubs; `Play.trialPlaceAfter(sync, trial)` gives Over's place cell once the post settles (null when the board has
no row of the player's, undefined when it could not be read). Career: `trialGames` joins the counters (`runDeltas`, `countsAsRun`: no run badge,
no streak day; the 🎮 Games 1000 badge still counts `games` + `dailyGames` only).
**The screens.** From the date, 💪 (with "x/7") takes the Advent button's slot on the ready screen and the Advent button is hidden
(`refreshAdventButton`); the Advent book stays reachable from the save panel's 🧩 Advent. A TEST badge sits under the 💪 in test mode.
**The 💪 halo** pulses (the Advent button's glow) while more trials are open than the player last saw (`Play.trialsGlowing`; never in test mode).
`createTrialsSeenStore` (`flappyPoop.trialsSeen`, `LEADERBOARD.trialsSeenKey`) keeps that count per player id ('' with none); `signOut` clears it.
`src/scenes/Trials.js` (overlay `'trials'`): seven numbered rows over the chosen trial's detail (rule, "Off: items, farts, shop", the goal, your
best and place, the top 10 and your own place, no pages yet; `showBoard(board, failed)`: a failed board read shows the `leaderboardOffline` line in the empty line's place, nothing while loading), a locked row shown 🔒 "Locked" with a hint where Play would be (each row's `needs`: `{ level: 1 }` → `trialsUnlockLevel` "Clear level 1 to unlock this trial" before 🏆 level 1 is cleared, then `{ more: k }` → `trialsUnlockNext` "Clear 1 more trial ..." or `trialsUnlockMore` "Clear {k} more trials ..."), a footer "Completed x/7", Play (Practice
in test mode). The HUD line "💪 3 · Squeeze · Best 41" takes the level bar's place. Over shows the trial's name as its headline, pipes, best,
✓ and the place cell, with Retry | 💪 Trials | Home (`Play.startAgain('trial:<id>')`) and no Share. The profile has a 💪 section between
Tournament and Career ("Completed x/7", one row per trial from `trialProfileRows`; another player's from `player_stats.trial`, locked by their own `single` and their ✓ from `maxPipes`: none known locks all).
The overlay marks the trials seen on open (`Play.markTrialsSeen`, never in test mode; the mark never goes down, so a ✓ not yet synced from another device does not glow again) and, while the 💪 was glowing and this is not the first visit (`firstVisit`: nothing seen yet opens on trial 1), opens on the newest open trial (`trialsFirstRow`, D5).
**The server** (`db/schema.sql`): `trial_scores (player_id, trial, rev, name, pipes, posted_at, updated_at)` (primary key `(player_id, trial,
rev)`, owner-only like the other score tables); `trial_catalog()` (the `(id, rev)` list, pinned to `TRIALS` by a test);
`submit_trial_score` (the run's row must exist first and its hold must pass; keeps the larger: 'ok' or 'kept', both drop the queued entry;
'not_open' before 2027-01-01; raises 'too soon' within 5 s of the player's last trial post on any trial, 'name taken', and 'bad ...' on bad
input; a post that raises nothing still renames the player's trial rows, all trials and revs, when they carry another name, paced by the same 5 s check from the latest trial `posted_at`, `updated_at` or held post); `trial_board(p_player_id, p_trial, p_limit 10, p_offset 0)` (the current `rev`, hidden players left out, the caller's own row kept
and flagged `me`); `trial_bests` (every rev, held bests included; entries `{ id, rev, best, stored }`: best = the higher of the stored row and an unreleased held post, stored = the stored row's own pipes or null for a held-only best); `player_stats.trial` (`id`, `best`, `place`, `maxPipes`);
`run_row_problem`'s trial branch (the catalog id, level 3, score = `data.pipes`) and `run_limits`' `trial_pair_ms` and `trial_level`;
`hold_run` / `release_run` trial branches (a held run takes the player's row off that trial's board and stays off until a release or a
higher run; a trial post held only because its run had not arrived goes onto the board when the run does, plan 77); `fold_player` (keeps the larger per `(trial, rev)` and leaves the kept player's trial rows under one name) and `player_by_name` (reaches a player who only flew trials). Every
trial branch is explicit; a trial row never falls into a Daily `else`. Tests: `levelDiff`, `trials`, `playTrial`, `trialProfile`, `trialSchema`, `trialSync`, `trialWire`,
and the smoke's `trials` section.

**Christmas** (December, plan 17, Stage 1, v0.32.0): decoration only. No SQL, no new server call, no change to a hitbox,
a rule or a score. (Stage 2a and 2b, v0.36.0, add the Advent pieces, the trees, the open December Daily and the storms,
below; storms change a run's feel, on the Daily and, since T16, in every match.) The season is all of December UTC (`TUNING.advent`: `seasonMonth` 12, `seasonLastDay` 31;
`adventSeason(day, T)`). **The clock** is `dailyNow(reg)` / `dailyDay(reg)` (`src/logic.js`): the real time, or in test mode the
Pretend date at the real time of day. Decorations and the practice Daily read it; the Daily Dump's store, queue and posts keep
`utcDayKey()`, so a test run on a pretend date posts nothing and the real course never moves. Every scene reads the same
day through the game registry.
- **🎅 for the 🌞.** `Play.pickVisitSanta` picks a new 🎅 each time the home screen is built, never the last one
  (`pickSanta(Math.random, last, plainSantas(santas))`, never the course RNG). The changing 🎅 draws only from the plain pool `plainSantas`
  (`src/logic.js`: 🎅 🤶 🧑‍🎄). `TUNING.advent.santas` has 18 variants (Santa, Mrs. Claus, Mx Claus, plain and five skin tones);
  `supportedSantas` drops, once per page, any variant this device draws as two glyphs (`registry.santas`, which keeps every supported
  variant: the picker's list, and what makes a saved choice valid). The last pick lives in `flappyPoop.santa` (`LEADERBOARD.santaKey`; the
  registry when storage is blocked). Old builds never read that key; the new build treats a missing or unknown value as no last pick.
  **Choose your 🎅** (`src/scenes/SantaPicker.js`, overlay id `santapick`): it opens only over the Daily popup, from the title 🎅, which is
  tappable only when this device draws 2 or more variants. A saved choice (`flappyPoop.santaChoice`, `LEADERBOARD.santaChoiceKey`) shows on
  every visit; there is no way back to the changing 🎅 once one is saved. A red dot (`TUNING.advent.santaDot`; seen flag
  `flappyPoop.santaDot`, `LEADERBOARD.santaDotKey`) sits on the home 🎅 and the Daily title's 🎅 until the picker is first opened. Both keys
  survive Clear user and Sign out; `Play` owns both stores. `Play.applySanta()` redraws the home button and `Daily.setGlyph()` (title,
  body, pictures line, note) with no restart. In December the Daily popup has a (?) at its top left that opens a help card (i18n
  `dailyHelp`; not an overlay; `Daily.close()` takes the card down first). The glyph is `dailyGlyph(day, santa, T)` / `dailyGlyphNow`. The seven strings that
  named the 🌞 (`itemDailyDetail`, `itemLeaderboardDetail`, `dailyTitle`, `dailyBody`, `dailyNeedName`, `dailyBoardJoin`, `statsDaily`)
  carry `{daily}`, filled by `fillDaily(text, glyph)` (`src/i18n.js`; `howToItems(locale, { daily })`); the loading splash keeps its literal 🌞. The splash's bouncing poop wears its Santa hat in December: `index.html` holds a second, hidden `img.splash-poop-xmas` (`assets/advent/poop-santa.png`) and its own small guarded script swaps which image shows when the real UTC month is 12 or the URL has `?xmas=1` (a December class on the box; `tests/html.test.js`).
- **Twins** (`src/advent.js`, `ADVENT_ART`: `twins`, `fartFrames`, `snowCap`, `groundSnow`, `files`). The map is data in its own module, not in
  `config.js`, because `tests/push.test.js` stamps a copy of `config.js` alone and `config.js` names no asset file. `seasonalSkin(day, T, art)`
  gives the twins in season and nothing off season; `twinKey(stock, skin, fartFrame, has)` gives the twin once it has loaded, else the stock key.
  **The stock key stays the state:** `Play.poopStockKey` (set by `setPoopTexture`) is what the race snapshot, the match slot and the ghost
  send, and each side maps it through its own skin, so a December player and an off-season rival see each other correctly.
  The twins are cut on the stock body's centre and scale (`tools/process_art.py`, same-body-scale mode), so the hitbox circle is the stock one.
  The fart (and a start boost) alternates `fartFrames` on one loop clock (`Play.ensureFartClock`, the stink frames' rate, paused with the run).
  The crash shows `poop-dead-santa` too (the stock key `poop-dead` stays the state). Pickups swap on the world only (`itemTexture`, `skinItem`: candy cane, gingerbread
  drawn 5 % taller than the probiotic at 185 px ink height, hatted bacterium, and the bean with holly: a 294 px canvas on the stock bean's centre, drawn 15 % under the stock bean's size (Michael, 30 Nov, plan 60: `scale` 0.85 on its `process_art.py` entry), set with `kind: 'bean'` in the bean's data, so
  the 48 px hitbox circle is unchanged and the leaves add nothing). Since T12 (1c.8, Michael, 27 Nov: December art everywhere) the twins also show at the HUD's probiotic and bean icons and the bean button
  (`skinHud`), the shop's rows, mystery reel and reveal, Over's cells and card, the share card and How to play (the postbiotic's twin `ornaments`, Michael's ornament cluster, plan 59, shows at these sites too; it is never a field pickup): `seasonIcon(stock, skin, has, width)` in `src/logic.js`
  gives the twin's key and `mul` (its frame width over the stock's, so a box sized for the stock draws the item at its usual size), and `Play.seasonIcon` / `Play.setSeasonIcon(img, stock, px)`
  serve the scenes. The emoji sites, Settings' test powers and the loading cards stay stock. Each bottom pipe
  gets a snow layer on its cap (`addSnowCap`, `placeSnowCaps` on `postupdate`; offset `TUNING.advent.snowCap`).
- **Loading.** In season the twins join `loadLazyAudio`'s one flight (never Boot; art under new names needs no `?v=` bump). When it lands, the game
  emits `advent-art` and every Play instance re-applies its skin (`reapplySkin`), so the stock frame shows until then. The new PNG
  literals reach `sw.js`'s `FILES` through the push's stamp.
- **Home and every mode.** `refreshSeasonHome`: the Happy Bowelidays! image above the title on every December day, English for every locale
  (`countdownLine(day, locale, T)` returns `{ text, image }`; text "N sleeps till Christmas" 1 to 24 Dec, "Merry Christmas!" on the 25th, none
  after; `readyLayout`'s `countdown` and `bowelidays` boxes, drawn only), and the snowfall. The line and the image stay on the home screen
  (never a match half's); the snow falls in every mode: runs, the Daily, both match halves, the online race and 📚 runs
  (`src/ui/snowfall.js`: `createSnowfall`, `makeFlakes`, `stepFlakes(flakes, dtMs, nowMs, area, snow, air = null, rng = null)`, one renderer for later storms; with an `rng` a flake that comes back in at the top (past the bottom, or lifted past the top) takes a fresh x and drift phase and keeps its fall speed and size, plan 57; nothing under `prefers-reduced-motion`).
- **Smoke.** `tools/headless_check.mjs` pins the page's and its own clock (`SMOKE_PIN_DAY` 2026-11-15, `pinOffset`, `clockStubSource`; `--date=YYYY-MM-DD`
  overrides every pin), because every older check expects stock art and the 🌞; the `christmas` section runs on a 5 Dec pin and back (it also checks the holly bean: world `bean-holly`, the stock hitbox circle, the HUD bean wearing its twin; the plain-pool rotation; and the 🎅 choice: both red dots and their reload, the (?) card, the picker by a real tap and the pad, Save, B keeping the saved one, both keys removed at the end),
  and the `advent` section runs each of its parts on its own pin (5 Dec a real Daily, 7 Dec a storm, test mode on a Pretend 5 Dec). Its
  book checks (plan 17, 2.18): the glowing button opens the book, the piece flies into its cell, the flight asks for its chimes and
  the landing for its click, the glow is off after closing, a book closed mid-flight does not land the piece twice on the next open,
  the Daily window's 🧩 line opens the book and closing goes back to the Daily window, and the 🧩 board tab reads a stubbed
  `advent_board` with the trees beside the names. Stage 1c's checks (1c.11): the stored Quality score (a catch of the day's own piece keeps it, a catch-up piece none),
  the odds (no piece before pipe 5; its second, lower run holds no gift past the run gate and adds no miss under `missMinPipes`), the day's clock, the December twins at Over, the share card and How to play, and the fairy lights in both halves of a race. Plan 59's checks: the floor snow (both layers at their depths in December, scrolled with the ground, in both race halves; none on the 15 Nov pin) and the postbiotic's ornaments in the HUD. Plan 54's checks (0.39.0): the HUD gift row after the catch and none in the no-gift run, the caught piece's star look, the stars' toggle by a real tap and by the pad, held across a reopen and gone after a reload, an on-day piece with no score in gold, and the (?) card inside y 40 to 1240 in en and zh-Hans. Stage 3's checks: the first catch's queue entry carries its score, and the page load's pull on a stubbed `advent_progress` restores piece 3's score (its gold star takes that score's look) and sends piece 5's score in one `fill_advent_quality`.
  Checked by `tests/advent.test.js`, `tests/adventScene.test.js`, `tests/assets.test.js` and `tests/tools.test.js`.
- **Advent pieces** (Stage 2b, v0.36.0; `TUNING.advent.piece`: `count` 24, `minPair` 5, `startChance` 0.03, `stepChance` 0.006,
  `missChance` 0.005, `runChance` 0.25, `runMissChance` 0.05, `missMinPipes` 5, `todayWeight` 3, `firstDayPair` 9; odds lowered and the run gate added in plan 57, v0.38.1). Piece k comes out on k Dec. A December Daily run (`runIsDaily` and `adventSeason`) offers one: `rollAdvent` in
  `start()` picks the target from the backlog (`adventBacklog`, `rollAdventTarget`; today's piece weighs `todayWeight`) and the spawn pair
  with a per-attempt RNG, never `course.*`. Odds model (1c.5, Michael, 27 Nov): from pipe 5 on (`minPair`, the slot after pipe 5) a free band slot offers
  the piece with a chance of `startChance` at that pair, rising `stepChance` a pair and `missChance` for each of the day's runs that ended without it
  (`adventPairChance`, capped at 1); one draw at the run's start (`adventSpawnRoll`, one `rng()` call) fixes the first pair it may show, so no pair is
  guaranteed. **Run gate** (plan 57, D4, Michael 29 Nov: about 5 Daily runs a piece): a run holds a gift at all with chance `adventRunChance(misses, t)`, `runChance` 0.25 plus `runMissChance` 0.05 for each of the day's misses (capped at 1, so certain from the 15th miss). The gate is folded into `adventSpawnRoll`'s one draw (a run past it gets pair `Infinity`: no gift) and into `adventHidden`, which stops where the odds reach 1, so the Quality clock stays pure. A miss counts only once the run passed `missMinPipes` 5 pipes (a shorter run adds none; no player text says so). **The sure 1 Dec gift** (D5): on 1 Dec of every year `adventSureRoll(day, t)` makes every run that rolls a piece show it from pair `firstDayPair` 9 (keep 1, `sure: true` on the roll), past the gate and the pipe odds, until piece 1 is caught; `adventClockHidden(…, { sure })` leaves s alone on such a run. 1 Dec is also Daily level 4 (see the Daily rule above). Tests: `tests/adventGate.test.js`. The piece is caught even mid-fart (`takeAdvent`) and never sits in a
  storm's band slots (`stormCovers`). No piece when nothing is left to find. **Found-day store** `flappyPoop.advent.<season>`
  (`createAdventStore`, `{ found: { piece: day }, miss, seen, quality }`, `miss` holding the day's misses and its Quality clock; the device's own record, so a test run or a Pretend date uses a
  session sandbox, and Sign out clears it, `clearAdventStores`). **Piece Quality clock** (1c.Q): drawn in the book since plan 54 Stage 2 (0.39.0, see **The Advent book**), saved with the player since plan 54 Stage 3 (see **Queue** and **Server**); the score itself is on no board (its tier is, since plan 73: see **The 🧩 board**): `adventClock*` and `adventHidden` in `src/logic.js` keep the day's chance of still being hidden, `Play.adventPairHere` records a showing and `adventQualityScore` stores the score (an integer 0 to 10000) of a day's own piece (`tests/adventQuality.test.js`). **Queue** `flappyPoop.adventQueue` (`createAdventQueue`, max 48): one
  batch a player a sync, drained after `drainDaily` and before `drainCareer`, each piece waiting for its run's post (`waitsForDailyRun`);
  `submit_advent_piece` answers `{ stored, kept, refused }` (`kept` stays in the queue while its day is today or yesterday, `refused`
  leaves it and stays in the book, `too soon` keeps the batch). An on-day piece's entry (`normalizeAdventEntry`) also carries `q`, `run`, `pipes`
  (plan 54, Stage 3, Q16), taken by `takeAdvent` from the store's kept score; the drain's batch and `submitAdventPiece` send a whole score, never a junk one.
  `advent_progress` is merged once a page load (a union, the earlier day
  per piece); `fetchAdventProgress` returns `quality: { q, run, pipes }` on a scored on-day row, and the store's `merge()` takes the board's score for a
  same-day on-day piece, the device's own included (first stored wins everywhere, so every device, the tap card and the share agree; Q17 b, step 3.7; never "rarer wins"; a board row without one leaves the device's, which the back-fill sends; an earlier board day brings its own score or none; a score alone counts no change).
  `pullAdventProgress(day = utcDayKey())` then sends one `fill_advent_quality` with `adventQualityToFill(store.quality(), list)` (the device's on-day scores for
  pieces the board holds on that day without one; a piece still queued is left out), before the home refreshes; it heals itself and marks nothing sent.
  Storage: `flappyPoop.adventQueue` entries may now hold `q`, `run`, `pipes`. An older build (0.36.0 to 0.38.1) keeps piece and day and sends them without the score;
  the server stores the row with no score and a 0.39.0 page load back-fills it while the device still holds the score. A 0.39.0 build reading an older entry sends piece
  and day, and the back-fill covers it the same way. The found-day store keeps its shape (its `quality` map is from 0.36.0); older builds ignore `advent_progress`' new keys.
  A 0.39.0 client against a database without the paste still works (the extra keys are ignored; `fill_advent_quality` fails quietly and is asked again next page load). The look: the home Advent button (S14, 0.36.0; see **The Advent book** below; it replaced the home chip), the Daily window's two lines
  ("🧩 N of 24 found · M left", today's piece found or not), Over's found line, a 🎁 after the name on 🌞 rows
  (`normalizeDailyRow`'s `gift`). Old builds ignore both new keys and the new `best` field.
  Tests: `tests/adventPieces.test.js` (the score on the entry, the merge rule, the fill), `tests/adventDaily.test.js`.
- **The Advent book** (Stage 2c, v0.36.0; jigsaw pieces since plan 56, v0.38.0; `src/scenes/Advent.js`, overlay id `advent`). A 4 x 6 picture that assembles as pieces are found
  (`TUNING.advent.puzzle`: `cols`, `rows`, `cellPx` 332, `padPx` 92, `order`, one shuffle shared by every player: piece k fills cell `order[k - 1]`).
  The 24 pieces are interlocking jigsaw pieces: each sits in a frame of `cellPx + 2 x padPx` = 516 texture px (258 logical px, `adventBookLayout.frame`)
  drawn centred on its 166 px slot (depth 2; the tabs overlap the neighbors' locks at depth 1). **Locked pieces** are the piece's own frame under a
  FILL tint (`fillTintMode()`, null without `TintModes.FILL` or without WebGL) in a two-shade checkerboard (`adventLockShade(cell, T)` in `src/logic.js`;
  `TUNING.advent.book`: panel size, `lockFill`, `lockFillB` 0x371d2a); with no fill tint or no sheet (offline) the lock is a flat square. Every owned piece wears a **Quality star**
  near the slot's top-right corner (`TUNING.advent.quality`: cuts B 7000 / 4500 / 2500 / 1000 on the 0 to 10000 score; WoW's names and colors: Common white, Uncommon green, Rare blue,
  Epic purple with one ring, Legendary orange with two; Poor gray for a piece found after its day; the old gold for an on-day piece with no score on this device) on a dark disc, `starR` 15 at `starInset` 24, so disc and rings stay inside
  the cell's solid corner (`tools/advent_puzzle.py` `STAR_INSET` 48, `--star-r 47`). Pure helpers in `src/logic.js`: `adventQualityLook`, `adventStarLook`, `adventBookPieces`' fourth argument `quality` and the `look` it returns,
  `adventBookLayout.toggle` (`{ x, y, width, height, track, emojiX }` from `TUNING.advent.book.toggle` `{ trackW, trackH, starR, gap, pad, dx }`, plus `countHalfW` 128 and `toggleHit`, the zone's height). The **stars' toggle** is the game's pill switch (`createToggle`, `src/ui/toggle.js`, its `icon` option) on the ✕'s row, the gold star left of the track, dimmed to `toiletOffAlpha` while off; it sits in the focus ring after ✕ and (?); its state is the registry flag `adventStarsHidden`
  (kept across opens for the page's life, a reload shows the stars again, no storage key). A flown piece's star pops after the lock click (`quality.popMs`, none under reduced motion). `Play.adventBook` returns `quality`. **The flight's glow** is an outline glow made from the frame's alpha (texture
  `advent-glow-<cell>`, removed after its fade; at most one alive, also cleared on shutdown). An instant landing (beyond the latest 3) gets a white
  FILL-tinted copy (`bookAnim.tintGrow` 1.06, `tintAlpha` 0.8; no new texture); without a fill tint or the sheet the old rounded-square `advent-glow` is used. Its
  only text is "N of 24 found" (`adventBookCount`) and, after a piece lands, "N of 24 to go!" (`adventToGo`, `bookAnim.toGo`; T7). A (?) at the top left (`adventBookLayout.help`, mirroring the ✕) opens the book's card (`adventBookHelp`, `src/ui/helpCard.js`, shared with the Daily window's; its short added paragraph names the star colors, gray, gold, the switch and the tap: "Use the switch at the top to hide them. Tap a piece to read its story."; the long form overflowed). The book shows no version line. The pure parts are in `src/logic.js`: `adventBookLayout` (the panel, the ✕, the 24
  slots), `adventBookPieces(found, season, t)` (which pieces fill which cells) and `adventBookSeason(day, t, hasPieces)` (December's own
  season; after December, last season **read-only** while this device owns a piece, else no book). The sheet
  `assets/advent/advent-puzzle.png` (2064 x 3096: 4 x 6 frames of 516 px, 256 colours, 473,351 bytes after oxipng; cut by `tools/advent_puzzle.py --shape jigsaw --seed 20261201 --tab 0.26`) loads in the Advent scene's
  own `preload`, never in Boot, so the picture costs nothing until the book opens.
  **Doors:** the home **Advent button** (top left, "N/24" on its corner, `TUNING.advent.button`; `chromeIntent`'s `advent` input, ready
  screen or over the Daily window; it glows while a piece is unseen), the **Daily window's 🧩 line** (closing the book goes back to the
  Daily window), and the **save panel's "🧩 Advent" button** (wears 🎄 or 🌲 once this device's pieces earn it, `adventTreeGlyph`; closing
  goes back to the panel). **Seen flag:** the found-day store keeps `seen` (`unseen()` lists pieces the book has not shown, by day found;
  `markSeen(pieces)` records them; a piece merged from another device arrives unseen), and that drives the glow.
  **Add-piece animation** (`TUNING.advent.bookAnim`: `appearMs`, `flyMs`, `fadeMs`, `flights` 3): on open, the latest `flights` unseen
  pieces fly from the grid's centre to their cell (chimes, then the lock click on landing, `lockDelayMs` 120 after it); older ones land at once; under reduced motion
  none flies; a tap inside the book skips the flight. A book closed mid-flight leaves nothing for its next open (the flight and its timer
  reset in `create` and on shutdown). **Sounds** `Advent_PieceAdd.mp3` and `Advent_PieceLock.mp3` (`TUNING.advent.sound`: `addVolume`,
  `lockVolume`), lazy-loaded in December like the other two. **The 🧩 board** is the Leaderboard's fifth tab (after 📚), shown while the
  book has a season: `fetchAdventBoard` (RPC `advent_board`; rows `{ rank, name, pieces, points, onDay, award, me, total }`, null on junk; `points` is null from a server before plan 73, and that row still shows, by pieces) and
  `Leaderboard.showAdvent` (plan 73, D3: rank, name with the server's tree, pieces found small and muted ("17 🧩", column `advPiecesRight`), then points as the rank key; the footer is your rank, points and pieces, or how to join).
  **Points** (plan 73, D1; `TUNING.advent.quality.points`, `adventPiecePoints(look, t)` in `src/logic.js`): Poor (found after its day) 1, then Common 2, Uncommon 3, Rare 4, Epic 5, Legendary 6; an on-day piece with no score (gold) counts as Common, so a found piece always outscores a missing one. The board ranks by points, then pieces, then pieces on their own day, then the earlier last find (D2).
  **Privacy** (plan 73, D4, Michael 16 Dec): a piece's tier is public through the board's points and the profile's counts; the Quality score stays private to its owner. D4 replaces plan 54's line that no board, profile or badge reads the score (plan 54 itself is archived and stays as it was).
  **The tap-a-piece card** (plan 54, Stage 4, 0.39.0): a tap on a drawn piece (`Advent.bookTap`, or A on its focus-ring item `piece-<cell>`, after ✕, (?) and the toggle) opens a card through `helpCard`
  (`{ title, titleColor, icon }`: the tier's name in its star's color beside the star). `adventPieceCard(piece, look, entry, found, share, tune, locale)` in `src/logic.js` gives `{ title` (the WoW tier name, Poor or Gold)`, color, lines }`:
  the day found, the run and pipes, and the share line only at `TUNING.advent.quality.shareMin` 5 or more scored finds, never below 1 %. `fetchAdventShare(playerId, season, piece)` in `src/leaderboard.js`
  (RPC `advent_quality_share`, `{ atOrRarer, of }` or null) runs once a piece per book open, only for a scored piece, signed in, never in practice; the card opens at once and is redrawn with the share.
  A tap during a flight only skips it; the tap that closes a card opens no other (only a tap whose topmost object is the book's dimmer counts).
  Tests: `tests/adventBook.test.js`, `tests/adventQuality.test.js`, `tests/adventPieces.test.js`, `tests/adventRarity.test.js`, `tests/adventProfile.test.js` (plan 73: the board's two row layouts, the profile section's December gate, the own counts), plus the smoke's `advent` section (a real tap on the caught piece opens its card with a stubbed `advent_quality_share`; a tap on the dim closes it; plan 73: the 🧩 board ranked by points, and on a pinned 15 Dec the profile's 🧩 section, own and another player's, a cell's card by a real tap, none on a pinned 1 Jan).
- **Fairy lights** (Stage 1c, 1c.9, T14; the HUD shadow T14b). `assets/advent/fairy-lights.png` (`ADVENT_ART.lights`, `TUNING.advent.lights`) tiles along the ceiling villi all
  December: `Play.refreshLights` makes a tile sprite (`fairyLightsLayout`) and a glow per bulb (`lightsBulbs`, `twinkleAlpha`), `syncLights` scrolls them with the ceiling each frame.
  Decoration only, no body; under reduced motion the strip stays and the bulbs neither glow nor twinkle; every mode with a ceiling has them (runs, the Daily, both
  match halves, the online race, education, home). While they show, `setHudShadow` gives the HUD texts a faint white shadow and its icons a soft white copy.
  `tests/fairyLights.test.js` (with `tests/support/png.js`: the strip's seam), plus the smoke's lights checks.
- **Floor snow** (plan 59, Michael 30 Nov, his layering A). `Play.refreshGroundSnow` (called beside `refreshLights` from `refreshSeasonHome`) makes two tile sprites the field's width at `groundSnowLayout(gameHeight, t)` once both files are in, in December only, gone off season: the blanket `ground-snow-back` (his grey fill lifted to white by `process_art.py`'s `lift` 1.0, his pick C, 1.10) at `TUNING.advent.groundSnow.backDepth` 4.5 (over the pipes and their snow caps at 0.5, under the ground strip `ground.png` at depth 5, so it shows only between the arch tips) and the white puffs `ground-snow-front` at `frontDepth` 5.5 (over the strip, under the fairy lights at 6). `syncGroundSnow` scrolls both with the ground each frame. Every mode with a floor has them, like the lights; decoration only, no body. Knobs `TUNING.advent.groundSnow` { `texW` 1440, `texH` 256, `scale` 0.5, `above` 32, `backDepth` 4.5, `frontDepth` 5.5 }. `tests/groundSnow.test.js`, plus the smoke's christmas checks.
- **The trees** (v0.36.0). `advent_tree_2026` (🎄, all 24 by 24 Dec) and `advent_pine_2026` (🌲, by 31 Dec) are `seasonal`
  `ACHIEVEMENTS`, quest rows in `achievement_defs` (1 to 31 Dec, claims close 2 Jan), claimed by the game from the found-day store
  (`adventAward`, mirrored by the server's `advent_award`; `claim_achievements` has no award check) and judged on a Daily run's own
  day. The Profile's quests drop the other tree once one is earned (`hiddenBy`). `tests/adventTrees.test.js`.
- **Storms.** `course.storm(n)` (salt 17) on the shared course, so every run of a day meets the same storms
  (`TUNING.advent.storm`; `stormStartsHere`, `stormPhase`). **Where** (`runStorms`; T16, Michael 27 Nov): a December Daily,
  and every match (Versus, a tournament race, the online race) whose `match.day` is in December while `storm.matches` is on;
  Singleplayer waits for 2027, education and test mode's plain runs stay calm. A match's day is fixed when it is made
  (`createMatch(seed, { day })`, kept by `resetMatch`): Versus's lobby and the tournament's races take `dailyDay(registry)`,
  the online race the UTC day of the server GO (`plan.startAt`), the same on both devices and after a reload.
  `Play.stormRunFor` walks a Daily from its level's start; a match walks its level table (`Play.tune`) from the match's start
  (a rewound race pre-walks the pairs before its level, `walkStorm`), from level `fromLevel` 3 (`firstPair` counted from its
  start; levels 1 and 2 stay calm), each storm and its banner inside one level (none on a level's first pair, none in its last
  `linePairs` 3), and `startLevelBreak` calls `calmAir`. Each split-screen half is its own Play, so the banner, the pull and
  the drift are per half; both halves meet the storms at the same pairs. The switch, the schedule and pull knobs, the season and
  the course's storm draws are in `protocolVersion` while the switch is on (off, it is the pre-T16 `82aaad2b`). The banner "Snowstorm ahead!" shows one pair ahead; while it blows
  `stormFlapMul` (`flapMul` 0.92) and `stormScrollMul` (`scrollMul` 0.7, a drag of 30 % on every level: Michael, 27 Nov, plan 17 1c.4)
  pull on the flap and the scroll (`doFlap`, `scrollSpeed`), and the moving pairs' drift clock runs at the same share
  (`stepPipeMove`), so a gap shifts no more during a crossing than in calm air; eased in and out over `rampMs`, lifted
  during a fart and back after it (the 700 ms grace after a fart that ends in a storm still clears a column).
  The snow gets one wind input (`setAir`, `setStorm` in `src/ui/snowfall.js`; `tickAir` in Play). The storm's look (H2, 1c.6) is a headwind right to left
  at about 20 degrees (`angleDeg`), 200 extra flakes (`extra`) and 4 swirls that only turn the flakes (`swirlPull` 0 since plan 57, v0.38.1: any pull toward a centre gathers the snow in clumps; `tests/snowfall.test.js`); in every December run a fart blows the snow
  right to left (`fartWind`, a super fart `superWind`) and draws each fast flake as a streak (`fartTau`, `superTau`, `snow.streak`; a super fart's softly).
  The look (`st.air`, by the storm's pairs alone) is split from the pull on the flap and scroll (`st.level`, lifted during a fart). `tests/adventStorm.test.js`.
- **Sounds.** `Advent_PieceFound.mp3` (a piece caught, `foundVolume` 0.54) and `Advent_Blizzard.mp3` (`blizzardVolume` 0.7; a loop faded in from the banner and out as the storm
  ends; `setBlizzard` on `stepLoop` in `src/sound.js`, stopped in `calmAir`, paused in `pauseEffects`; in split screen one loop
  for both halves on the Versus host, `mixBlizzard`, at the louder half's hum, held by the shared pause, stopped when both are
  calm; the online race's host answers false, so its one half keeps its own), both in `loadLazyAudio`, in season only
  (`TUNING.advent.sound`); credits in CREDITS.md.
- **Server** (`db/schema.sql`, one migration with 2b's trees): `utc_today()` and `advent_season(date)` (internal), the table
  `advent_pieces`, the anon `submit_advent_piece(text, jsonb)`, `advent_progress(text, int)`, `advent_board(text, int, int, int)` and the
  internal `advent_award(text, int)`; `submit_daily_score` (December branch), `daily_board` (now with `gift`), `release_run` and
  `fold_player` (the December max; the pieces' union) changed; `claim_achievements` reads today from `utc_today()`.
  Plan 54, Stage 3 (schema stamp `9581a4cbd0c7934f`): `advent_pieces` gains `quality` (smallint 0 to 10000), `quality_run` (smallint, 1 or more) and `quality_pipes` (int, 0 or more),
  all three or none and only on a row found on the piece's own day (check `advent_pieces_quality_whole`). `submit_advent_piece` keeps an entry's optional `{ q, run, pipes }`
  on a new on-day row (junk is stored as no score, never raised; a late find keeps none; an existing row stays as it was, first stored wins). `advent_progress` adds the three
  columns to a scored row only. New anon `fill_advent_quality(text, int, jsonb)` (the back-fill: fills a score once on the player's on-day row with none, never moves `day` or
  `submitted_at`, answers how many, never raises; 1 to 24 entries) and `advent_quality_share(text, int, int)` (player id, season, piece; `{ at_or_rarer, of }`: the piece's on-day
  scores at or under the caller's own stored one, of all of them; hidden players out except the caller's own row; null without a stored score or for junk; it takes no score
  to compare, so nobody can probe another's (Michael's Q17 (b), step 3.7); Stage 4's card reads it); internal `advent_quality_parts(jsonb)`. `fold_player` takes the earlier day's row with its score; on the same day the
  kept player's score, else the merged one's. The score stays private to its owner: `advent_progress` returns it to that player only, `advent_quality_share` returns two counts
  and nothing per player. Since plan 73 (D4) its tier is public: internal `advent_tier(date, int, int)` (the server's copy of `adventQualityLook`: -1 Poor for a piece found after its day, 0 Common for an on-day piece with no score, else 0 Common to 4 Legendary by the cuts 7000, 4500, 2500, 1000) and `advent_points(int)` (Poor 1, Common 2 to Legendary 6) feed `advent_board` and `player_stats`; neither returns a score. `advent_board` is dropped and made again, now `(rank, name, pieces, points, on_day, award, me, total)` ranked by points first (D2). `player_stats` gains `advent`: `{ season, pieces, points, tiers { poor, common, uncommon, rare, epic, legendary } }` for the season of `utc_today()`, zeros with none (D7). `advent_quality_share` is unchanged. The undo for plan 73 is in the schema header.
  `tests/adventSchema.test.js` (PGlite; also keeps `advent_tier` and `advent_points` equal to `TUNING.advent.quality` in `src/config.js`).

**Player profiles and achievements** (👤, 2026-11-11, v0.14.0, plan `.claude/plans/Archive/08-user-stats.plan.md`):
every player has a **public** profile (`scenes/Stats.js`, chromeIntent `'stats'`), opened by the save
panel's 👤 Profile (own; disabled until a username is stored) or a name on any board
(`Leaderboard.linkName` → `Play.openStats({ name })`). A player with no username gets a **gate**
instead (`buildGate`: Create user opens the save panel; `Stats.refresh`, from `Play.setSaveState`,
turns it into the profile once a name is saved, and back on Sign out).
**Counting:** `Play.endRun`'s single-player and Daily branches call `recordCareer`: `runDeltas`
(`src/achievements.js`) turns the run into counters (games / wins / sumScore / sumLevel / maxLevel
for single player, dailyGames for a Daily Dump, deaths / pipes / falls / closeCalls / farts / superFarts / the pickups
for both, pipes being the pairs flown that day in a Daily Dump;
`runFarts` / `runSuperFarts` from `activatePower`; `runFalls` once per drop past `fallLookVy` (`fallStarted`) and `runCloseCalls` when the near-miss clock starts in `tickScared`, both outside a fart, its grace and Invincible; `runCeilingHits` (☀️, set before `die()` when the poop ended on the ceiling) and `runBoxesBought` (🎰, `buyItem('mystery')`). Run facts for v0.16.0 badges: `closeCallsByLevel` → `closeShave` (💈, `levelCloseShave` on `levelPipes`), the same-draw streak in `openMystery` → `fourOfAKind` (🃏, `nextDrawStreak`), and from `careerStore.markRun` this device's `daysSinceLastRun` (🧱) and `winsLast7Days` (🏃). that wait in the career store (`createCareerStore`,
`flappyPoop.career`); test runs and match halves return before it. **No pipe, no count** (plan 48, call A:
pipes, not score; a Daily Dump's pipes are the pairs flown that day): `countsAsRun` (`src/achievements.js`)
is false for a single-player or Daily run that crossed no pipe, and `Play.recordCareer` then returns before
`markRun`, `addRun`, the Singleplayer streak and the badges; `Play.endRun` sets `runNotCounted` and, for single
player, skips the best, the top list and the career. `runDeltas` is unchanged. Over shows `runNotCounted`
under the cells (tests/zeroRun.test.js). **Badges:** `evaluate` judges the
`ACHIEVEMENTS` catalog (run feats from a normal single-player run only; lifetime milestones on the
totals; time-boxed quests by UTC day) and `careerStore.unlock` records them with a claim; Over names
the run's (`runBadges`, "🏆 New: …"). `creditCareer` quietly credits the score and level badges the
saved top list already reaches (at boot and after `pullBoardBests`) and lifetime badges on the
totals. **Sync:** `drainCareer`, in `syncLeaderboard`'s named path after `drainDaily`, sends one batch
(`submit_counters`: the batch id is the receipt, so a lost reply resends the same batch; the answer is
the player's totals across every device, kept as `base` for that id), then the claims
(`claim_achievements`). `postCounters` / `claimBadges` / `fetchProfile` are Play methods so the smoke
stubs them. Sign out empties the store; a Sign in forgets only `base`. **Server:** `player_counters` (one
jsonb of counters, `merge_counters`: sum, or the larger value for `max*` keys), `achievement_defs`
(windows of time-boxed quests only), `player_achievements`; `player_stats(id or board name)` is the
profile (no ids): single-player numbers (bestScore = the best score-board row), daily podiums ranked as `daily_board` ranks, medals, the
biggest rival (self-races ignored), counters, achievements. The game claims, the server checks the
id format and a quest's window (+2 days' grace): accepted risk ACC-001 like scores.

**Run summaries** (plan 30): every single-player and Daily run (never a test run or an education run) keeps a summary, as numbers, in `src/runStats.js` (`createRunStats`: preallocated, no
allocation per frame, flap or press). Play feeds it through `statCall` (the first error switches it
off for the rest of the run): `start` (begin), `update` (frame), `doFlap` (each flap, with what stood
behind it: the module-private press stamp set by the input listeners through `withInput`, read with
`pressFacts`: a real browser event marked isTrusted, recent, once per press; the launch and GO flaps
pass `internal`), the listeners (press, release), pipes, falls, close calls, the death, levels and a
level picked at a break (skip), the break, the shop, pauses. `endRun` queues the row
(`queueRunSummary` → `createRunQueue`, `flappyPoop.runQueue`, 50, never dropping the run behind a best
not yet posted); `finishAbandonedDaily` queues a short stub row (`stubRow`) for a record with a pipe crossed, none for a 0-pipe one (plan 48: a run that is not counted still sends its summary, call E, and the sync still runs). **Sync:** `drainRuns` runs
before `drainDaily` in both of `syncLeaderboard`'s paths (`submitRuns`, up to 20 per player id); a 🏆
or 🌞 post whose run is still queued after a paced send waits (`postWaits`, `waitsForRun`, at most
`runWaitSyncs` syncs). The row's fields are `RUN_DATA_KEYS`, equal to `run_data_keys()` in
`db/schema.sql` (tests/runStats.test.js). **Server:** `run_log` (owner-only, 90 days), `submit_runs`
(void; a row it cannot store is counted in `run_rejects`), and the moderation calls below. **Mode
`race`** (plan 39, 2.4b) joins `single` and `daily`: a device may send one, and the server writes one
per racer of a counted online race (`online_count_race`, from the agreed numbers; it replaces a row a
device wrote first under that run id). `post_is_race`, `post_must_hold`, `post_run`, `hold_run` and `release_run`
match mode `single` only (plan 61): a race run never explains, holds or releases a 🏆 row, and `hold_run`'s fallback skips race-backed steps. `board_post` refuses a raise that a race run explains (held or not, any level) or that equals a `score_retractions` row, unless an unheld single run backs it: no hold, no step, whatever `require_run` says. `streak_days` still counts `single` only.
**A held post is released when its run arrives** (plan 77, AUD-270): with `require_run` on, a post that reaches the server before its run is held with no `run_id`. After its insert loop `submit_runs` calls `release_runless_holds(v_id)` (internal, revoked from the API roles; inside its own exception block, so a failed release never loses the runs), which puts each of the player's unreleased holds that an unheld stored run now backs (`post_run`'s match), or whose named run is no longer held, onto its board through `apply_held_post`, the per-board body `release_run` shares. The row takes the name the player shows on that board now, else their latest held name there; if another player shows under it, the post stays held. Each hold is applied in its own block, so one that fails stays held and the rest still go. 👑 `dethroned` is not counted for a released post. Nothing on the client changed. tests/heldRelease.test.js.
**Race halves** (plan 61 removed plan 39's 2.8 summary): a split-screen race's half keeps no run summary. `Play.runSummaryMode` returns null for any match half, so no `race` run leaves a device; only the server writes mode `race` rows, for counted online races. Each press flaps the half it belongs to (and would count in its summary, were one kept): `onPointerDown` / `onPointerUp` (`localPointer`, the pointer's `downX`), `onFlapKey` / `onFlapKeyUp` (single player only), `versusInput` (a key group's flap key, a pad's A or RT), `onVersusKeyUp`, `onPadPress`.

**Retractions** (plan 61): `score_retractions` (owner-only; `fold_player` moves it) holds the race bests `db/plan61-repair.sql` took off a player's 🏆 rows: every race-backed raise of each repaired player (a player raised by two races had both pulled onto their devices), and each held race post it set aside. The anon `own_retractions(p_player_id)` (jsonb) lists them. `Play.dropRetractions` (Play.js:2500; `fetchRetractions` in src/leaderboard.js:1102, `dropRetracted` in src/save.js:228, the submit store's forget) runs before `pullBoardBests`, once per page load and id and again after a Load (`forgetBoardCache`): a top entry with a retraction's score, level and 🚽 leaves, and a last confirmed submit of that kind holding that score is forgotten, so the real best below it posts. `board_post` refuses a post equal to a retraction unless an unheld single run backs it. tests/retractions.test.js.

**Loading splash** (2026-11-12, v0.15.0, plan `.claude/plans/Archive/01-loading-screen.plan.md`): the page's front
door on every load, phone and desktop. `index.html`'s `#splash` (cream, the bobbing `poop.png` inside a
brown ring's track) paints at once; an inline `import('./src/splash.js')` placed **before** the Phaser
tag starts `startSplash` while Phaser is still downloading, so the note cards show during that wait
too. The ring **only fills**, every frame chasing `ringTarget` (a creep toward `splash.waitCap` during
the download, then Boot's progress, then full) at `ringStep`'s capped speed, so a slow load never jumps. A
cached load (Boot ready within `TUNING.splash.ringCachedMs`, 1500, of the splash starting:
`ringCachedLoad`) fills at `ringStep(..., fast)`'s flat `ringFastPerSec` (3.4 ring / s), empty to full in
about 300 ms (plan 35, 2.5). A card (‹ card › in one row, Continue on the row below; every card's text
stacked in one grid cell, so the card is as tall as the tallest and never jumps) is a hint or a major
feature (`SPLASH_NOTES`: TIP or NEW, a picture, one line). The picture is the game's own sprite where
there is one (`art`: Boot's exact URL via `splashArtUrl`, all preloaded at start; a strip's frame 0 or a
square `crop`; the emoji if it fails), else the emoji; a note about something the profile counts wears
that badge's glyph via `achievementById` (the hints include 🔋 battery saver / low power mode, for every
device: plan 28, 4.7). Cards are dealt from a shuffled deck kept in `flappyPoop.splash`
(`nextNote`: a feature this device never showed comes first; every card once per cycle; a reshuffle
never repeats the last card; `splashPool(notes, t, education, day)` keeps the newest `splash.featureMax` (6 since plan 33, so 📚 stays when the 💪 card joins) features, then drops the dated cards outside their windows: 🎁 (`splashGiftDealt`: any December, and this year `TUNING.splash.giftFrom` '2026-11-29' to that month's end) and 💪 (from `TUNING.trials.from`, 2027-01-01; plan 33, 2.3d); both after the slice, so no older card returns. The newest are 💪 Trials (plan 33, `trials`: dealt first as NEW from 1 Jan), 🎁 the Advent gift (plan 57, D6, `adventGift`: dealt first as NEW on every device; its art is Play's `ADVENT_ART.files.advent`, not a Boot file), 🌐 online races (plan 39, `online`, 24 Nov: dealt first as NEW; it aged 👤 profile out), 📅🔥 day streaks (plan 36: reworded for streaks on every profile and dealt as NEW again under the id `streaksAll`, it was `streaks`), ❓ challenge questions, plan 34, then 📚 education, plan 28; the ❓ card leaves the pool with education). The player
browses at any time (swipe or mouse drag, ‹ ›, ← →, the d-pad by its own `getGamepads` poll, since
Phaser's pad plugin is bound only in Play); the first browse stops the `hintMs` auto-advance. Boot
drives the ring (`load.on('progress', setSplashProgress)`) and its `create()` hands
`splashReady(() => scene.start('Play'))`: once the ring is full (or after a timer backstop, since rAF
stops in a hidden tab) Continue lights up and glows, and **Play starts only on its
release** (click, Enter / Space up, the pad's A up), since Play's keydown-SPACE flap repeats while held
and the pad plugin reports a held button. With the **`skipSplash` setting** on (Settings "Skip to home when loaded"; off by
default; plan 35, 4.2) Continue presses itself the moment it lights (`skipWanted(storage)`, read from the settings
store then, so a change counts from the next load; the full ring still shows, and the failed splash never skips). The
splash's tap never unlocked iOS sound (`Play.flap` does), so skipping loses nothing. Plan 01's rule that Continue
stays on every load holds unless the player turned that on. Any error in the splash removes it and starts the game.
Held-key flaps stay in split screen and single player; an **online race drops a key's auto-repeat** (flap, Ready, P
and Esc: Play's `onlineRepeat(event)`, plan 39 5.2b, AUD-149 / AUD-144), tests/raceRun.test.js, tests/runStamp.test.js.

**Service worker** (plan 35, Stage 3, 0.29.0): `sw.js` at the root, scope the game's folder
(`registration.scope`). It gives an offline launch, and a launch more than 10 minutes after the last
(GitHub Pages' `max-age=600`) no longer revalidates every module and asset one by one; only index.html
goes to the network. About 6.56 MB per build in Cache Storage (154 files, 6,561,081 bytes in 0.41.2, 39 KB under the then cap of 6.6 MB; December's 0.47 MB jigsaw picture, the 57 KB fairy lights, plan 59's three files (about 118 KB: the ornaments and the two floor-snow tiles) and sounds are in it, and `tests/swStamp.test.js` caps a build at 7.0 MB: raised from 6.6 MB for plan 74's Recent, guest names, Up next and roster (D14, Michael's pick, once for plan 33 and plan 74), which had been raised from 6.5 MB for 💪 Trials' scene, strings and rules (plan 33, step 2.3c; Claude's call then, settled by D14's 7.0 MB, which Michael confirmed for 💪 Trials on 17 Dec), and from 6 MB in 0.36.0). Its page side is `src/swClient.js`.
- **Stamp.** `npm run push` writes `BUILD` and `FILES` into `sw.js` (`tools/sw_stamp.mjs`): `FILES` pairs
  every URL exactly as the page asks for it with the SHA-256 of its bytes: index.html, every module
  (`?h=<content hash>`, through the import map `index.html` also gets), art and sounds (`?v=<VERSION>`),
  the vendored Phaser (`?v=4.2.1`) and supabase-js. Icons and the manifest stay out. An unstamped
  `sw.js` (the committed one) answers nothing and clears its caches. A `?h=` URL's bytes never change,
  so a cached copy is right for any build, and an unchanged module keeps its URL across pushes.
- **Cache.** One build per `BUILD` in Cache Storage as `flappy-poop-<BUILD>`. Install stores every file
  hash-checked, copying an identical entry from the previous build's cache instead of downloading it;
  a mismatch (a stale HTTP or CDN copy) is retried once past the HTTP cache (`cache: 'reload'`), and a
  second one fails the install: the old worker stays, the console logs "build … not installed", and the
  next launch tries again. Activate keeps the previous build's cache (a page still running that build
  gets its own files), deletes older ones and never deletes a cache it did not name (`flappy-poop-`
  prefix only), then claims the open pages.
- **What it answers.** index.html: network first (`cache: 'no-cache'`, 3 s), else this build's cached copy,
  so a push shows on the next launch. A listed file: this build's cache, then the previous build's, then the
  network; nothing is written at fetch time. A `cache: 'reload'`, `'no-cache'` or `'no-store'` request
  (Reload) goes to the network first. It does **not** answer, and the browser fetches as if there were no
  worker: anything cross-origin (Supabase REST and auth, the realtime `wss:`, the Phaser CDN), a non-GET, a
  Range request, a path outside the scope, a `?nosw` navigation and any URL not in `FILES`. A cache fault
  falls back to `fetch(request)`. Offline, the CDN tag fails at once and the trap loads the cached vendored
  Phaser (on a stalled connection, after its 6 s wait, as before).
- **Registration** (`registerWorker`, `swMode` in `src/logic.js`). Play registers it once per page load,
  when its lazy sounds are in (`Play.loadLazyAudio`), so the install never competes with the cold load,
  then calls `registration.update()` once: `register()` with an unchanged script checks nothing, Chrome
  skipped its own navigation check in `tools/sw_check.mjs`, and Safari checks at each launch. An update
  installs in the background and takes over at once, but the running page keeps its build; the next launch
  runs the new one. There is no update prompt (Michael's call). Never on a local host (`localHost`,
  shared with the debug handle: localhost, `*.localhost`, `*.local`, 127.x, `::1`, private ranges) unless
  the URL has `?sw`; `main.js` (`stopWorkerIfAsked`) removes this scope's worker and our caches for `?nosw`
  anywhere and on a local host without `?sw`.
- **Reload** (`hardReloadGame`, Settings, the error card, the failed splash). When the page answers from the
  network, it unregisters this scope's worker and deletes our caches, then navigates, so Reload is a clean
  network load and a player's way out of a bad cache; the worker returns after Play's lazy sounds. When
  the page does not answer, it keeps both and reloads through the cache, so Reload never strands a player
  offline. All inside the existing 3 s budget.
- **Kill switch.** Copy `tools/sw-off.js` over `sw.js` and push; the stamp leaves it alone (the
  `FLAPPY_SW_OFF` marker). Browsers fetch `sw.js` past the old worker, so it reaches each online player at
  their next launch even if the old fetch handler is broken. It never claims a page, so there is no reload
  loop. Players can add `?nosw` themselves.
- **Known behaviors.** Between pushes the committed `sw.js` and `index.html` are unstamped or carry the
  last push's stamp; harmless locally, since `tools/serve.py` ignores queries and no worker runs on a local
  host, but not on a deploy (new module bytes behind old `?h=` URLs), so `tools/git-hooks/pre-push`
  refuses a plain push of main with a stale stamp (see "Before a push").
  Chrome holds an update check started offline for about a minute, and jobs behind it wait; harmless, since
  an online launch runs the newest build from the network. Art changed under the same name still needs a
  `VERSION` bump (art URLs carry `?v=`, not a hash). A browser without import maps (Safari before 16.4)
  loads the bare modules from the network: nothing breaks, the module speed-up is lost.
- Checked by `tests/sw.test.js`, `tests/swStamp.test.js`, `tests/swClient.test.js`, and in a real browser
  by `node tools/sw_check.mjs`.

**Education mode** (📚, 2026-11-13, v0.16.1, plan `.claude/plans/Archive/21-education.plan.md`: the tester
build, its playtest polish and Stage 3, "tester-complete"; the old plans 22 and 23 are merged into
it). **For everyone since plan 28 (0.19.0):** no unlock word; every device has the 📚 switch while
`EDUCATION.enabled` (the off switch: false hides 📚, its tab, its profile sections and Education data for
everyone, one change and a push, except that a device holding a pilot consent or sharing still opens
Education data, so Withdraw and Stop sharing stay reachable: `Play.eduDataReachable`, AUD-037; `Play.educationAvailable()`, read each time, `eduAvailable` standing in
for it in tests). The old word (`EDUCATION.words`, `poopschool`) typed as a username is still never stored
as a name: the save panel says 📚 is on the home screen for everyone (`eduWordRetired`). Turning 📚 on asks
the browser to keep the site's storage (`navigator.storage.persist`), once a page load (the registry's
`storagePersistAsked`). The settings keep `eduInvited` (the device's invitation flag, above) and drop the
old `eduUnlocked`: a stored `eduUnlocked` other than true turns a stored `education: true` off once, as a
locked device's hidden 📚 was (`normalizeSettings`). The ready screen offers the
📚 switch (settings `education`, remembered, off by default) under 🚽, in the 👥 slot on a phone; on a wide window the
three switches pack into 64 px boxes (`readyLayout({ versus, education })`, y 808 / 874 / 940); 👥 and
📚 switch each other off. `refreshReadySwitches` re-lays them in place when test mode
changes (stable `switchBoxes` for the focus ring); a gold count on the 📚 is the cards due (`dueCount`).
The 📚 glyph and that count are a box of their own inside the switch's (`readyLayout`'s
`educationInfo`, which `readyHit` looks at first): a tap there, or A on its ring item, opens **"Your cards"**
(`Play.toggleEduCard` on the `eduCard` info card; plan 21's card, back on the glyph in plan 26's A2 at Michael's
word): the three count lines (`countLines`, his wording), the cards seen of all and "🔥 Current streak = n" (the
learning streak, `Play.streakNow('study')`; plan 34, round 2: the line on what the gold number counts went at
Michael's word, Preview H); the 📚 popup's own "Your cards" list ends the same way; any tap, key or pad press closes it and no run starts. A tap, Space, Esc, P (or ⏸, the pad's Menu)
and the pad's A press nothing under it; another chrome key (S, I, L…) closes it and then does its own thing
(`handleChrome`; P since AUD-027). It never opens under the 📚 popup: `openEduIntro` drops a press still down
on the glyph (`eduCardPress`), and `toggleEduCard` refuses while the popup is open (AUD-034). Turning the switch
on opens nothing since that step. **The 📚 popup** (plan 26: `ui/eduIntroPanel.js`, `Play.openEduIntro`) is a
DOM panel with the beta note, a line that the cards are not medical advice (`eduIntroNotMedical`, plan 28), how the mode works, the player's cards (the cards not
seen yet, the missed ones due, the reviews due over every deck: `cardCounts`; how many have been seen:
`masteryByDeck`; then "🔥 Current streak = n", the learning streak, since plan 34's round 2, which also took out
the line on what the gold number counts: `Play.eduIntroInfo`), the start
level (◀ LV n ▶ while a later level is unlocked; no start-level row at all in test mode, whose run starts at
its own level: `eduIntroInfo().testMode`, plan 26 A2), where new cards go
(`setEduNewOrder`; under the three buttons a line says what the pressed one does, `ORDERS` in the
panel, plan 26 A2), **new cards per level** (plan 28, Stage 3b: 3 / 5 / All, 5 pressed by default, how
many new cards a level break asks a visit: `setEduNewPerLevel`, settings `eduNewPerLevel`, `PER_LEVEL`
in the panel, with a line under the buttons: "Each level break asks up to n new cards."), **Show / Hide**
(plan 28, 4.2, Michael's ask: one button under "How it works" and one under "Your choices", its word with an
arrow and a line beside it saying what a press does, "Hide ▴ Press to hide information" / "Show ▾ Press to show
more information"; the section's body hidden, the choice remembered on this device: `setEduIntroHidden`,
settings `eduShowHow` / `eduShowChoices` since plan 34 (false = folded, the default: each section has a summary line that
always shows, `eduIntroHowSummary` / `eduIntroChoicesSummary`, Michael at Preview F; the keys were `eduHideHow` /
`eduHideChoices`, held false in every stored record, so a new default could not reach those players), not in the backup;
the device line and its link always show), the daily cap
while it is a number (held off since Stage 3b), a line that the data stays in this browser, not on the game's
servers, unless the player chooses to share it, with a link to 📚 Education data, and Close | Play
(`startFromEduIntro`: 📚 on, the audio unlocked, then `launch({ intro: false })`; not a tap, which would open the
popup again). **It opens at every start from the ready screen with 📚 on** (plan 26, A2: Michael asked): a tap,
Space, ↑ and the pad's A all reach `launch()` with no options, and `launch` opens the popup instead of starting
(`openEduIntro` says whether it opened; one that cannot open never blocks the run). Play again (`solo`), a Daily
Dump and a match half go straight in. The game's keyboard is off under it; the popup's own keys (`onKey`, acting
on logic.js's pure `eduIntroKey`, tested in Node: AUD-032): Esc closes, and with the card focused Enter presses
Play and Space does nothing; a held key's repeats and the release of a key pressed before it opened (the Space
that started it) are swallowed, on a focused button too, so it never flashes past. A focused button keeps its own
Enter / Space, and keeps the focus when its choice redraws the popup (`render`), so a second Enter on ▶ steps
again instead of pressing Play (AUD-026).
A click in its first `retryLockoutMs` is dropped (one capture listener on the panel: the second tap of a quick
double tap must not land on Close or Play; the pad's A presses with `click()` too). Focus starts on the card; in
pad mode the ring is drawn on Play but only a d-pad move focuses a button. A controller walks its buttons with a
gold ring (`eduIntroPadAction` through padIntent's `'panel'`), Esc, ✕, Close and B close it, and a restart of
Play takes it down (a click on its Play after that does nothing). From the glyph it opens on the release of the
pointer that pressed it (one press is armed at a time, so a second thumb or a cancelled touch does not open it
twice: plan 25); that is "Your cards" since plan 26's A2, and nothing under it is pressed. The rest of the
switch still toggles.
A run with 📚 on latches `runIsEducation` (never a Daily Dump), shows 📚 in the HUD, and at its end
records nothing on a board or in the career (`endRun`: no best, top list, career counters or career
badges; the sync that follows sends only what was already queued, such as a tester's answers and the
📚 board's grades: plan 25); its own badges and average grade are kept on the device
(`recordEducation`, below) and leave it only when the player shares them on the 📚 board (below).
With test mode on as well it is a test run too: no card progress, badge or revive is saved, and
nothing is saved while test mode is on even when it was turned on after the run started (the
game-over screen's profile, then the save panel; `setTestMode` also latches a one-player revive).
**Cards** (`src/questions.js`, 70 placeholder cards in the level and general decks plus 21 challenge cards (plan 34, deck `super`), audits in `src/questionAudits.js`, the audit tool
`tools/audit_questions.mjs`) are scheduled per device by **FSRS-6** (plan 26: `src/fsrs.js`, the
formulas ported from py-fsrs (MIT) with its default weights, `TUNING.education.fsrs`; `src/education.js`;
store `flappyPoop.eduSrs`, wiped by Clear), as in Anki but with no learning steps: a card with no
record is **new**; a right answer puts it in **review**, due when its recall chance falls to
`fsrs.retention` (whole days, at least 1, at most `maxDays`; right on first sight is always good:
2 days); a wrong one makes it **missed**, due at once until answered right. A **practice** card (a
review not due yet, offered once nothing is counted) answered right leaves the schedule alone. An
SM-2 record from before plan 26 is converted as it is read (`fromSm2`). **The daily cap is held off**
(plan 28, Stage 3b): `education.newPerDay` is `null`, so `newAllowance` gives Infinity and the 📚
popup leaves out its "Up to n new cards a day" line; a number turns it back on (new cards a local
day, breaks and revives together: the cards first seen since local midnight, plus the new ones a quiz
showed unsaved; past it a revive asks a due card, else practice). **A break's new cards** are its
own (`breakDecks`, `breakDeckOf`): the cleared segment's deck and one general card, the live general
cards going one to a break in gut order (the segment their id names, then id: ST-10 stomach, JE-06
duodenum, JE-08 jejunum, JE-09 ileum, IL-10 caecum, CO-02 colon; the seventh, RE-09, to the rectum,
which has no break, so the bonus quiz and revives ask it), derived from the cards so `questions.js`
needs no field. A revive still offers every general card, at `generalShare`. The day's skipped ids
(`skipped`: `quizNext` and `quizCounts` both pass `buriedIdsOn`) keep a new card among them out of the
counts and the picks, as they keep a practice card out of practice. A break's tie-breaks (`near`) put
its own cards first. With a cap turned back on, the caught-up line says it (`caughtUpText`). Settings' **`eduNewOrder`** puts new cards after the due ones (the
default), mixed in by their share, or before them, in a break's own quiz and a revive (`pickCard`'s
`order`; the bonus quiz keeps new first). A **test run** saves no answers, so what is due would never
clear: its quizzes walk the level's deck in id order instead (`pickCard` context `'browse'`; the cards
shown are kept for the page load in the registry's `testQuizShown`), so skipping to a level shows that
level's cards. **The quiz card** (`scenes/Quiz.js`, overlay id `quiz`): Play owns the cards (`quizNext`
→ `pickCard`, `quizAnswer` → `gradeFor` / `schedule` / `eduStore`), the scene only shows them: three
options (every wrapped Text on the card wraps through `cjkWrap`, its wordWrap.callback: text with Chinese by `wrapCjk`, the rest by Phaser's advanced wrap, which breaks only at spaces; plan 28, 2.1; tap, keys 1–3, the ring: for `retryLockoutMs` after the quiz moves the ring itself, on a card, an answer or
"caught up", an A does nothing, `ringLocked` / `padItem`, so a quick double A never lands on what the ring jumped to;
plan 28, 1.4), ✓ / ✗, the verdict, under it when the card comes back ("Next review: in 2
days", "Next review: again soon" after a miss: `nextWaitText`, `Quiz.showNextWait`, from `quizAnswer`'s
`dueAt`; none in a test run), the explanation (at once after a wrong answer,
which holds Next `explainMinMs`; behind "Why?" after a right one; its source only once audited), the
card's id in a corner. **The explanation's links** (plan 26): 1–3 words of each card's English
explanation link to English Wikipedia (`CARD_LINKS`, `cardLinks`, `wikiUrl`): drawn word by word
(`renderExplain`, richText's `layoutRich`), underlined in blue with a tap box each; "📄 Learn more 🔗"
under it opens the card's first reference with a DOI (`REFERENCE_DOIS`, `cardLearnMoreUrl`). They open
in a new tab only (`openLink` → `openUrl`), are not ring items (as the 🚩), and are drafted for
Michael's review. **The id ends in 🚩 and is a link** (`openReport`): on its release it opens
GitHub's card report form in a new tab with the card's code in the title and the form's fields
(`issueUrl('card')`, `.github/ISSUE_TEMPLATE/education.yml`: plan 28 replaced card.yml with one education form, its kinds a wrong card, an unclear explanation, a broken link, an idea, something else, label `education`; the Education data panel links it too, `issueUrl('education')`); never a same-tab navigation, which would lose
the run, and not on the controller ring (a pad press cannot open a tab). **Its rows**, as Michael drew
them (plan 26): a full-width Why on top, then two buttons whose right one is the way forward (Next
Card, Fly on, Go for it, End run) and whose left one is the way out (End Review in a break; Quit or
the choice's Fly on in a revive), then the numbers on the card's bottom row. **Caught up**: with
nothing counted left, a break's or the bonus quiz stops at the first practice card: "You're all
caught up!" with End Review and **Keep practicing** (`Quiz.practicing`: practice cards from then on,
leaving the schedule alone, and paying as any card does: once a day); with nothing at all, End Review alone.
A break's quiz stops the same way at the first due card past its gate (`pickCard`'s `beyond`; plan 28,
Stage 3b): the line then says how many more are due (`Play.quizMoreDue`, `caughtUpText`'s `more`:
"That's all this break asks! n more cards are due…"), and Keep practicing asks them, as due cards
(scheduled, and underlined as none of the three counts), before any practice card. **The purse**
(plan 26): in a break, "🌽 n" under the ✕ (`refreshPurse`), popping as right answers pay, with a soft glow behind it that lights at
each payment and fades out (`glowPurse`, `TUNING.education.purseGlow`; plan 28, 1.2: never for a purse that stays or shrinks),
its kernel (a sprite since plan 34) spinning `purseGlow.spinTurns` quick turns inside the fade ('coin-spin-quick' from Boot,
`purseSpinRate`), then resting on frame 0. Enter /
Space press only the way forward (and End Review on "All caught up" when it is alone), never Quit,
and nothing on an open card (so never Skip): Space is the flap key. **Its sounds**: a book opens with the
quiz (`book-open`), a page turns for each next card (`book-flip`), the book shuts when it is left
(`book-close`); a wrong answer plays `sfx.hazard`; a right one that pays nothing (a revive, the bonus
quiz, a card that paid today) plays `sfx.score`, and one that pays (a break's) makes the coin's sound alone (`takeCoins`); the
answer that wins everything back plays `sparkle` in the ding's place. **Level break** (plan 25 laid it
out, plan 26 to Michael's sketch, its A2 to his checklist, plan 28 1.1 to his 15 Nov note: `eduBreakLayout` in
logic.js): the banner higher (`titleY`); the level choice (below) on ⏸'s row, centred; right above it, **[🌽 Shop]
[📚 Review] [Quit] on one row**, 216 px each, 12 apart (the level Skip ▸ is gone); the three numbers under Review, inside its width, on a dark rounded chip (`chip`,
`Play.quizCountChip`: their tap box and ring item). The shop pill is drawn once at its box
(`createButton`), so `Play.placeShopPill` moves that same box object in place at a run's start (into the
row for an education run, centred otherwise: the ring and the tap test hold it) and draws the pill again.
The poop bobs at mid-height (`levels.eduBreakPoopY`), between the banner and the row; UI may cover it. A language change mid-break
(`applyLocale`) redraws the row and the level choice's label with the banner (AUD-031). The **📚 Review** pill
(`quizButtonShown`; chromeIntent's `'quiz'` input, only in an education run's break) opens the break's
quiz, which asks missed cards, then due reviews (the least remembered first), then the cards missed
in this break (`Play.breakMissed`, asked again as missed until answered right; the one just shown
waits), then new cards of the segment just cleared (and its general card), then practice (`pickCard`'s
`dueFirst`; the bonus quiz keeps new first). A counted card always comes before practice, whatever the
recent gap holds. A right answer in a break pays `education.breakCoins` by why the card was asked
(plan 28, Stage 3b: a new card 3, a due review 2, a card practiced early 1, a missed card answered
right 1; `takeCoins`), **once per card a
local day**, practice included (plan 26, A2: the store's `paid` { day, ids }, written through
`eduStore.answer(id, record, { paidDay })`, read with `paidOn`; a test run keeps no record, so every right
answer pays there). A card already paid today pays nothing more, even missed on purpose and then answered
right; `quizAnswer` returns `paidToday`, and the card shows "🌽 already earned today" (`quizPaidToday`,
`Quiz.paidNote`) small and muted beside "Right!", on the verdict's row, so the card grows no taller. A
wrong answer never costs corn or points. The shop's prices are `eduShopPrices(level)` (`Play.shopPrices`; `buyBlocker` takes
`prices`), at the highest level the run has reached (`runTopLevel`, plan 26 A2, Michael's choice; a Skip's
`buryPrice` too), so going back to an easy level never makes them cheaper. **What is waiting**, as in Anki (`cardCounts`: new, missed (a miss of this break
included) and review cards a quiz can still ask now; `Play.quizCounts`): three numbers in blue, red
and green on the chip under Review (`ui/countLine.js`; none in a test run; a tap, or A on
their ring item, opens "Waiting in this quiz": `toggleBreakCounts`, `countLines`, on the same card, closed the
same way: a tap, Esc or P never continues the break under it, AUD-027), and on the card
`5 + 2 + 8` on its bottom row, under its buttons, the card on show counted and its kind
underlined (`refreshCounts`; no line in a test run); a tap on the card's numbers opens the same lines
(`Quiz.toggleCountsCard`). **The gate** (`breakGated`, `gateHolds`): every level break of an education run
(plan 26; before it, only a break into a level not yet unlocked) holds while any of its three numbers
is above 0: `resumePlay` keeps the break. Since plan 28's Stage 3b **every break asks its cards**, within
two limits (`Play.breakLimits`, passed to `pickCard` and `cardCounts` by `quizNext` and `quizCounts`
for a break's own quiz): **new cards**, up to the N the player chose for a visit (settings
`eduNewPerLevel`: 3, 5 or 'all', 5 by default; `breakNewAsked` counts the new cards asked or skipped),
the level's other new cards waiting for the next visit; and **due cards** from any level, up to
`education.duePerBreak` (10; `breakDueAsked` counts the stored ones asked or skipped), the most
urgent first, the rest asked under Keep practicing. A card missed in the break (`breakMissed`) holds
the gate whatever the limits, and its retry takes neither. `startLevelBreak` zeroes both counts. A
revive and the bonus quiz keep no limit. The hint still reads "Tap to continue" (plan 26, A2:
every break's, as Michael asked) but holds still while the gate holds, since a tap there only explains:
a refused continue (a tap, Space, ↑, Esc, P, ⏸ or the pad) sets `gateTapped`, and the smaller line
under it says "Tap 📚 to answer this break's cards before continuing." until the gate opens or the break ends.
`refreshGate` reads the gate into `breakGate` once per break event (`breakGated` reads the store, so
never per frame); `refreshLevelBanner` and `refreshQuizButton` both call it, so the level choice never
reads a gate from before the quiz closed (AUD-025). Review pulses. **Skip** (plan 26, A2; it replaced Bury and the
level Skip ▸): an open card in a break's quiz shows "Skip · n 🌽" in its right slot (`Quiz.offerSkip`;
"Skip" alone and free in a test run, which saves nothing); after an answer that slot is Next Card. Every
Skip costs `buryPrice()` (`education.buryCoinsPerLevel` × the level just cleared) and moves on
(`Play.skipCard`); a due card (missed in this break, or a stored record due now: `cardDue`) also goes to
tomorrow (`eduStore.bury` until `skipUntil`: `buryMs`, 24 h, or the next local midnight when that is later,
so a skip in the first hour of a 25-hour day is not due again that date; AUD-029), leaves `breakMissed` and so
the gate, and counts toward
`buryPerDay` (3) a local day; a practice card's schedule is left as it was, but it joins the day's
skipped ids (`eduStore.skipPractice`, uncounted; AUD-028), and a new card joins them too
(`eduStore.skipNew`, uncounted; plan 28, Stage 3b), so no quiz offers it that day, and takes one of the
break's N, only when the store took the Skip (AUD-089); `Play.breakSkipped` (reset with `breakNewAsked`)
keeps the break's skipped new cards, and `breakQuizOptions({ limits, skipped })` adds them to `skipped`, so
a local midnight inside the break cannot free one to take a second of the N and a second Skip (AUD-088,
on AUD-058's one set); neither has a daily limit. A stored due card's Skip takes one of the gate's `duePerBreak`.
`skipBlocker` says what stops it ('none': not an education break, a match; 'cap'; 'coins'): a blocked
Skip shows dimmed (`button.dim`) and a press says why in the verdict's place. The first paid Skip in a
break warns there and holds Skip for `explainMinMs` (`Play.quizSkipWarned`, cleared when a break
starts); later ones skip at once. Skip ignores every press for `retryLockoutMs` after its card appears
(`Quiz.cardShownAt`), since it sits where Next Card was, and Enter / Space never press it (`primary`
does nothing on an open card). The day's skipped cards, due, practice and new, are kept by id (`buried.ids`;
`buriedIdsOn`; `buried.n` counts only the due ones), and `pickCard`'s `skipped` leaves them out of
practice that day, and out of the new cards (`cardCounts` takes the same ids). A skip is no answer: no tally, no pilot
event. A revive and the bonus quiz have none. **Quit**: Quit takes two taps and ends the run, graded as a normal end
when the gate is open and something was answered; while the gate holds (new cards included since plan
28's Stage 3b, Michael's call), or with nothing answered, it counts as
quitting the run (`breakGaveUp`: ungraded, and 🏳️ with nothing answered; plan 26, A2). It reads Quit
either way; armed it reads "Quit? Tap again", or "Quit ungraded? Tap again" while the gate holds
(`breakQuitDueSure`), and an armed Quit ends with its break (`startLevelBreak` and `endLevelBreak` clear
`breakQuitArmedAt`; plan 27), so a level cleared within the confirm time never opens a break armed. The armed Quit is dimmed and ignores a second tap for
`education.explainMinMs` (`Play.breakQuitHeld()`, as the revive's Quit; the 4 s confirm time is unchanged; plan 35, 4.6), so a
double tap never passes the warning. **The level choice** (plan 26, A2: Michael's image 12): once the gate is open
(`breakGate`: nothing left that the break asks), never in a test run (or with test mode on) or a match, **[◀] LV n [▶]** shows on ⏸'s row, centred
(`eduBreakLayout`'s `levelDown` / `levelLabel` / `levelUp`, `levelStrip` swallowing the tap; ring items `levelDown`,
`levelUp`). ◀ ▶ cycle 1 … the higher of the next level and `unlockedLevel`, wrapping (`stepBreakLevel` →
`nextEduStartLevel`; `breakLevelPick`, null for the next level). During the break only the preview follows it
(`breakShownLevel`: the banner's title, the bar's label with an empty fill, `fadeBackground(level)`); the quiz,
the tally, the shop and Skip keep reading the run's level. It is dropped, the preview going back, when it
stops being offered (the gate back after a miss, test mode on: `refreshQuizButton` → `dropLevelPick`). On
continue, `endLevelBreak` unlocks the next level as always, then `applyLevelPick`: the run goes on from the
chosen level's first pair (`testRunStart(pick, this.tune)`), forward or back, both pipe counters reset
together (the finish line needs `pipesSpawned` to equal the level's end), pipes still on the field counted
as passed; the score and the bean guarantee are left alone, `runSkipped` makes the run not full, and a
replayed level plays and pays as that level always does. **Start level**: with a later level
unlocked, the 📚 popup's ◀ LV n ▶ sets it (settings `eduStartLevel`; on the ready screen's 📚 row
until plan 26); the run starts there through `testRunStart`. 💯 and the 🤓 streak
count only **full** runs (`eduRunFacts`' `full`: from level 1, nothing skipped, won). **The run's
tally** (`runQuiz`, built by `tallyAnswer` with one row per level) sits in the card's top row
(`✅ right ❌ wrong`, once the run has an answer); a tap on it, or A on the ring, opens "This run", one
line per level (`tallyLines`), as an info card over the quiz (`toggleRunCard`): any tap, Esc or B closes
it, the quiz's keys do nothing under it, and a question left waiting is marked interrupted, as it is
under any other overlay (F, What's new: `Quiz.update` checks the card is the top overlay) and when the
page is hidden or the window loses focus. The bonus
quiz's answers are tallied too, in the last level's row (plan 26; see "A won run waits"). **Crash**
(`die` → `startEduRevive`): the coins and power-ups go (`effects.snapshot`, kept in `reviveLost`), the
world halts as in a match respawn (`startRespawn` / `endRespawn` keep their match parts behind
`if (this.match)`), and `respawnHold` (`'quiz'`) stops `tickRespawn` at the end of the tumble while the
**revive quiz** runs (`reviveStep` through `Play.reviveEvent`): ❤️ × `education.strikes` misses end the
run (`reviveDone` → `endRun`, the field untouched); the first right answer revives, and when the crash
took something the player may go for ⭐ × `restoreStreak` in a row to get it all back
(`effects.restore`; the choice shows Why on top, as any right answer does, and says how on its own
line under the verdict and the wait, `Quiz.choiceLine`, with the explanation opening under it: plan
26 A2, Michael's image 8); **Quit** ends it ("Give up" until plan 26's A2; the method `Quiz.giveUp`, the
`'giveUp'` event and `gaveUp` keep the name), and only before a right answer (`reviveStep` takes it in
`'strikes'` alone). On every card its first press only warns, in the verdict's place, that the run
and its progress would be lost (`reviveQuitWarn`), arms the button ("Quit? Tap again", `quitArmed`)
and holds it for `education.explainMinMs`, as Next is held after a miss; the next press on that card
quits, and the next card starts unarmed, so no single press ends a run. Esc / B do
nothing. Once Quit or Return has started closing the quiz
(`finishing`), no key or second thumb answers. A revive's card ignores pointer taps for
`retryLockoutMs` after it opens (`tapLocked`: a flap tap landing as it appears must not answer or give
up; the keys are not locked, and the ring waits after each of its jumps, as on every card). The quiz is the pause: `autoPause` does
nothing under it, and a revive already decided is settled, never asked again (`reviveSettled`). **The
field refills under the card** at the first right answer, the moment the revive is certain
(`prepareRevive` → `clearFieldAhead` + `refillAfterRespawn`; a game over comes before any right answer
and so still shows the crash); `scrollSpeed()` is 0 through a respawn, so the refilled pairs stand
still, and a wide field's pairs sweep in (`tickSweep`). At a level's end (every pair passed) a finish
line no farther than the first-pair lead stays, else it is placed at that lead (`reviveFinishKept`,
`finishLeadShift`). A revive costs `education.revivePenaltyPerLevel` × level (`scoreAfterDeath` /
`scorePopup` take the per-level amount); **Fly on goes straight on**: the poop stands at mid-height and
blinks for `education.reviveBlinkMs` (`standRevived`, `respawnBlinkStart`), with no glide and no "Tap
when ready". A revive's way forward glows. **Badges and the average grade** (`EDU_ACHIEVEMENTS` in
`src/achievements.js`, their own list: never in `ACHIEVEMENTS`, never claimed on the server): 🤓 Nerd
Alert (plan 34, Michael: one won, graded run with no wrong answer that ends caught up, nothing due: `eduRunFacts`'
`won` and `caughtUp`, `Play.eduCaughtUp`, judged at the win and after each bonus answer, kept in `pending`; a card
missed in this run's challenge question never blocks it; until plan 34 it was 10 perfect full runs in a row, and
`perfectStreak` is still counted but no badge reads it), 💯 Full Marks, 🅰️ / 🅱️ / 📜 (90 %, 80 to under 90, 70 to
under 80), 🏳️ Drop Out (a Quit with nothing answered: a revive's, or the break's), 👼 / 🐦‍🔥 (100 / 1000 revives). A run is
graded from `education.badgeMinAnswers` answers and only when it did not end on a Quit that counts
(`gaveUp`; `eduRunFacts`: a quit run earns no grade badge, adds nothing to the average and leaves the 🤓
streak alone, so 💯 needs a won run); the education store keeps the counters
(`revives`, `perfectStreak`, `gradedRuns`, `gradeSum`) and the badges with the cards, and the average
grade is the mean of the graded runs' grades (`averageGrade`). **Over**, on an education panel (the
other panels are untouched): ‼️ 😢 are the grid's third row, as everywhere; the tally is the bottom
row (plan 26, Michael's image 9), three cells (❔ answered, ✅ right, ❌ wrong; a tap on one opens "This
run") under the coins with `eduNotSaved` under it, a row apart, and the run's education badges on a
line between the coins and that row on a lost run, or under the tally on a won one (plan 28, 3.2)
(`overCellsLayout({ education, badge, won })`, `overEduLines`); no Share. Its buttons are one row,
Home | Play again side by side where Play again sits on other panels (`overButtonsLayout({ pair })`;
Play again glows `over.pairGlowPx`, clear of Home), so a lost run's band is the tall one
(`overBandLayout({ tall })`) and nothing scrolls. A won run offers 📚 Quiz centred a row above the pair
(`bonus`; `openBonus` → `Quiz('bonus')`, the rectum's questions, no coins); its band is the short one,
so the tally row stays in view (with a badge too: plan 28, 3.2) and the badge line and the note start
below the band's bottom, whole, where it scrolls (by drag, wheel, or the controller's 'lines' stop:
AUD-049). **A won run waits** (plan 26): its bonus answers are part of it (the tally's last
level row, the grade), so `endRun` keeps it in the education store as `pending` ({ tally, full, caughtUp, at }: caughtUp since plan 34;
`setPending`, updated by each bonus answer) and shows the badges it would earn so far
(`eduPreviewBadges`, `countersAfterRun`); closing the bonus quiz draws the panel again
(`refreshOverEducation`). It is recorded once, from its final tally, when the panel is left (Home and
Play again restart Play: `finishPendingEducation` in `create`, then a sync) or at the next page load;
nothing reaches the 📚 board before. A lost run is recorded at once. Under test mode a bonus answer
counts nowhere. Your own **profile** (while education is available) ends with a 📚 Education section: the
average grade, the graded runs, and (plan 26 A2, Michael's checklist; your own profile only, never shared)
🔥 Learning streak, ❤️‍🔥 Longest streak and Highest level unlocked (`eduProfileRows`, `Stats.eduView`), then the
eight badges. **Learning streaks**: a local day on which at least one card was answered and saved in an
education run (any quiz; never a test run or under test mode) is a study day; `quizAnswer`'s one write
(`eduStore.answer(id, record, { studyDay })`) moves the store's `study` { day, streak, best } by
`nextStudyStreak` (the same day or the day before changes nothing and the stored day stays, the next day
adds one, a gap starts over and keeps the best; a stored day more than a day ahead is a clock error, so the
streak starts again at 1 on the real day, the best kept: plan 27, Michael's call, so a clock once set ahead
no longer freezes it until that date), and `studyStreakNow` reads it (0 once a day is missed, or while the
stored day is more than a day ahead). Day
gaps come from the date keys (`localDayKey`), never from milliseconds. Since plan 34 the rules live in
`src/streak.js` (`nextDayStreak`, `dayStreakNow`, `cleanDayStreak`; `nextStudyStreak` / `studyStreakNow` are
education's names for them), shared with the day streaks below.
**Day streaks** (plan 34, Michael): `createStreakStore` (`flappyPoop.streaks`, src/leaderboard.js) keeps a
Singleplayer and a Daily Dump streak on the device: never sent, not in the backup, cleared by Sign out and by a Sign in
(`forgetRename`, finish plan F2: the device may now be another player; the sync the Sign in starts refills them for
the loaded code). They count the days played on any device with the save code (34.13, Michael:
"Daily and Singleplayer", "any device"): once per page load, a named device's sync (`pullPlayDays`, after
`drainDaily`; the registry's `playDaysFor`) asks the server's `play_days` with this device's IANA time zone and folds
the days in (`streakStore.merge`, `mergeDayStreak`: the run of days in a row ending on the latest day, the best
never lowered, a day more than one ahead of today left out; the server's `singleBest` is the floor of the
Singleplayer best, so a Sign in or a new device shows the Longest everyone sees). The server counts by its own clock
(`streak_days`, 34.14 and Checkpoint 34c): Daily Dump course days from `daily_scores` alone (since 10 Nov 2026,
kept; it takes a day only on that day or the next), and a Singleplayer day as the local day of the run's
`ended_at + clock_offset_ms`, for a row that arrived within 48 hours of it and has `data.pipes` above 0 or no `pipes`
key (plan 48, call S; schema stamp df6e05322d54da82; a row that came later, one with no end
time and a held run count for no day; the log starts with 0.19.1, 15 Nov 2026, and keeps 90 days). So the streaks
of players from before 0.24.0 come back too. Offline, nothing changes and the next sync asks again; a merge that
lands on a later sync forgets `playDaysFor`, so the next sync asks again too. Every profile shows them (34.14, Michael: "Users should be
able to see everyone's streaks", "Store time zone"): your own from the device store (`Stats.streakView`), another
player's from `player_stats`' `streaks` (`cleanStreaks`; `day_streak` over `streak_days`, Singleplayer in the time
zone `play_days` keeps in `player_meta.tz`, its best never below `player_meta.single_best`, which `play_days` keeps past
the run log's 90 days and raises only in a zone that has stood for a week, `player_meta.tz_at`; `known_tz` takes
IANA Area/Location names and UTC only; `play_days` writes the row only when something changed). A one-player run that is neither education nor test counts the local day it
ends on (`recordCareer('single')`, at the game over) only once it crossed a pipe (plan 48); a Daily Dump
counts its course's UTC day at the run's first pipe (`saveDailyAttempt`, once a run, `this.daily.counted`; no longer at the claim; a practice Daily counts nothing). Every
profile shows 🔥 Current streak and ❤️‍🔥 Longest streak under Singleplayer and under Daily Dump
(`streakProfileRows`; yours from `Stats.streakView`, another player's from the server, above); the ready screen shows a small orange number at the 🌞's bottom right
(the Daily Dump streak) and at the 📚's (the learning streak, under the gold due count), while the streak is alive
and nothing at 0 (`refreshStreakMarks`, `TUNING.streakMarkPx`; both inside their buttons' hit boxes). The 🌞 card
says "🔥 Current streak = n" (0 included) in its note's place, under the four pictures, while its button reads Play,
Checking… or See today's result; with no username or in test mode the note keeps that place (plan 34, round 2).
The subscripts, the 🌞 card's line and both "Your cards" lists read `Play.streakNow(kind)`; the profile's rows
(`Stats.streakView`, `Stats.eduView`) read the same stores with the same day keys and `studyStreakNow`.
**Challenge questions** (plan 34, Michael; code names `superQ` / deck `super` / item `question`, since plan 33's
💪 Challenge mode holds `challenge`): once a level in a 📚 run, while an unmet challenge card is left
(`pickSuperCard`), a ❓ bubble (`assets/question.png`, a see-through placeholder, drawn at
`education.superQ.displayPx` with a `radiusPx` hitbox) rides the band slot after the pair `course.superQPair`
picks (its own stream, `COURSE_SALT.superQ`; never a level's first or last `edgePairs`, level 1's scripted pairs
or the guaranteed box's pair: `armSuperQ` at the start and each level). Its pair and the next open at the same
height and hold still (the next pair's gap and both pairs' moves are still rolled, then dropped, so the course
dropped; `superQStill`: the bubble's pair re-orders its own draws, `gapY(n + 1)` first, which nobody can see, since a
one-player course is random per run and the Daily and matches never arm a bubble; with no bubble armed every pair draws
as before plan 34, tests/superQuestionSpawn.test.js), and it floats `bobPx` on a sine (`floatY`, bob 'float'). It takes the slot
before a box, bean, rolled item or kernel (the kernel moves on). Taken, flown past (`update`'s backstop opens it
when it reaches the poop's x, unless a fart flies through) or farted through, it is gone for the level; a
revive that clears it brings it back on the next pair that can carry it (`clearFieldAhead`). Touched,
`offerSuperQ` holds the run (state paused, physics and effects paused; `superQHold`: `chromeState` reports
playing, so no PAUSED banner, tray row or "?"; `resumePlay` and `autoPause` do nothing) and opens the Quiz in mode
'super', and the bubble pops (`Bubble_Pop.mp3`, Michael's sound; the offer plays no book opening over it,
`Quiz.openingSound`). The offer (plan 34, round 2, Michael) is a 640 × 640 card of its own (`offerRect`, its
`offerTitle` and `offerText`; the full card's header, question and run tally wait for the card, and `placeCorner`
moves the ✕ and the purse): the bubble on a disc of the level's colour, "Challenge question", his sentence ("You
popped a challenge question. Answering the challenge question earns you {reward} corn kernels, but answering it
incorrectly costs up to {penalty} corn kernels. Do you wish to try?", with `superQReward` = rewardBase +
rewardPerLevel × level, 10 to 22, and `education.superQ.penalty`; what a wrong answer takes is `superQPenalty`,
the whole purse if less), then a red Decline | a green Try it (`declineBtn` / `tryBtn`, the answers' own fills).
✕ and Esc decline; no tap or key for retryLockoutMs (`offerLocked`); after it Enter / Space press Try it, but a
held key's repeats do not, and the controller's ring starts on Try it (AUD-068: `try` and `decline` lead the
ring's list). Try puts the full card back (`hideOffer`). After Try the card can only be answered (`closable` false: no ✕, Skip or End Review).
`superQAnswer` saves it as a first sight (right: review later; wrong: missed, due now, so it holds the next
gate) with a study day, pays or charges the purse, and stays out of `runQuiz`, the grade, 💯, 🤓 and the pilot's
events (the server takes break, revive and bonus contexts only; RESEARCH.md says so: once a challenge card is in the bank,
its answers in a level break, after a crash or in the bonus quiz are sent like any card's); a test run saves nothing.
Fly on (held after a miss) closes it and `endSuperQ` resumes with half a flap and at least `beans.graceMs`. The 21
challenge cards (`SQ-01`…, deck `super`; Michael reviews them, `.claude/plans/Archive/34-super-cards-review.md`) are never
a quiz's new card (`inScope`, `chooseCard`'s fresh pool, `browseCard`, `breakDecks`), count in `masteryByDeck`
once met, and come back at any level once in the bank.
**Backup and restore** (plan 28, 3.1b): the cards live in this browser only, so the top of 📚 Education
data, for everyone, is **💾 Back up your cards**. Back up my cards hands a file
`flappy-poop-cards-YYYY-MM-DD.json` (`educationBackup`: the cards, counters, badges, the unlocked level,
the learning streak, the new-card order, start level and new cards per level; never an id, code, sharing state, invitation or
consent) to the share sheet inside the tap on a touch screen (`shareFile`; no text beside it, which can
hide "Save to Files" on iOS), else downloads it; Copy as text puts the same JSON on the clipboard.
Restore takes a file or pasted text (`EDUCATION.backupMaxBytes`, 1 MB, at most) and merges it
(`readEducationBackup`, `mergeEducation`): only on the home screen (`Play.canRestoreEducation`); when it
changed something, the backup's new-card order, start level and new cards per level (plan 28, Stage 3b)
where this device still has the defaults (`restoredSettings`); the 📚 switch never carried, nothing sent;
restored runs never reach the 📚 board: a restore adds nothing to the counters the board and the badges
read, and a longer history goes into `history`, for display only (`shownCounters`; under the share
paragraph below). A
restore into a browser that is not saving says it lasts for this visit only. Clear's warning adds that
the cards go too (`saveClearNoteCards`, where 📚 Education data opens; its notes join without a space in
zh-Hans: AUD-052), and the 📚 popup says the browser can erase them
(`eduIntroKeep`). With the off switch set, the part is reachable only where the panel is (a device that
joined or shares).
**What leaves the device, and only by choice** (plan 21, Stage 3b): the **📚 Education data** panel
(`src/ui/eduDataPanel.js`, a DOM panel like the user panel; from a button in the user panel shown
while the mode is available, the 📚 board's footer and the profile's row; `Play.openEduData`). **Both
parts are by invitation** (plan 28, 2.4): one "Invite code" field at the top serves them; a player not
yet invited sees a note and the field, and the parts show once a code is typed or the player is invited
(the device's settings flag `eduInvited`, set by a share the server took, never by a join; never the code),
shares, or has joined. **An invite link** `…/?invite=<code>` is read once by `main.js`
(`inviteFromSearch`), taken out of the address bar at once (`withoutInvite`, `history.replaceState`) and
handed through the registry (`pendingInvite`) to the first ready screen, which opens the panel with the
code filled in (`Play.openPendingInvite`). The code then waits in the registry (`inviteLink`: this page
load's memory, never storage) and `Play.openEduData` fills it into every opening of the panel until
`startEduShare` or `joinResearch` succeeds (AUD-090: a nameless invitee closes the panel to save a name);
a code typed by hand still goes with the close (AUD-046). On the server, `share_education`'s fourth argument `p_invite`
must hash to `education_settings.invite_hash` (the pilot's code) for a player who is not a 🔧 dev, not
invited (`player_meta.edu_invited`), not a pilot participant and not already on the board ('needs
invite', its own line); every share the server takes marks the player invited, and an invited player
joins the pilot without it. Joining writes nothing outside the pilot's own tables (no `player_meta` row,
no mark: AUD-040), so Withdraw and the purge leave only what RESEARCH.md names. An "I
am 18 or older" box is asked every time and never remembered. **Share my grades** puts the player's
name, average grade, graded-run count and education badges on the **📚 board**
(`Play.startEduShare` / `stopEduShare`; `share_education` / `unshare_education` in `db/schema.sql`,
closed to all but 🔧 devs until the owner runs `admin_set_education_open(true)`). The device's
record stays the education store's; `createEduShareStore` (`flappyPoop.eduShare`) remembers the
round of sharing the server named (`shared_at`) and what the board already has, and
`Play.drainEduShare` (after the career in `syncLeaderboard`) sends what is new, at most 50 runs a
batch, of the record as `boardRecord` gives it: its counters, the graded runs played on this device
(plan 28, 3.1a; the Checkpoint 3 audit, AUD-047). A restore never adds runs to them: another device's
longer history goes into the record's `history`, which only what the player sees reads
(`shownCounters`: the profile's average and runs; the backup file). So restored runs never reach the
board, also from a tab still running an older version or after a rollback (an older client drops
`history` and keeps and sends the counters), while restored badges do (the server joins them and keeps
the earlier day). The 📚 tab's "runs still needed" line reads the same count. `'restart'` (another round: sharing was stopped and started elsewhere) takes the server's
round and sends the whole record again; `'not shared'` turns sharing off here; a rename goes through
`rename_education`, which never adds a player. Stop sharing deletes the row and stays on until the
server has done so. A batch resent after a lost reply is never counted twice: the server keeps each
row's newest 64 batch ids (`recent_batches`, on `player_counters` too), so a resend is answered with
the totals even after another device sent in between. With nothing new to send, a device sends one
empty batch per page load (a probe; the registry's `eduRoundProbed`, set once the server answered),
so it learns of a round started on another device. The share store remembers the last round it sent
into, even after sharing is turned off, so turning it off and on, or two syncs both told to restart,
never send a round's runs twice. A badge day the server finds out of range (a device with a wrong
clock) is stored as today. A 📚 name belongs to one player: `name_blocked` counts the 📚 board's
rows, and sharing or a rename refuses a name another player holds on any board (since plan 25 a
🌞-only or 🏅-only name is likewise one player's on every board). Share and rename wait 5 s per
player (`'too soon'`, read as offline), and a fold takes both players' 📚 locks. The board is a fourth leaderboard tab while education is available
(`leaderboardLayout({ tabs })`, `Leaderboard.showEducation`, `education_board`: from
`education.boardMinRuns` graded runs, by average grade); a sharing player's profile carries
`education` for anyone (`player_stats`), drawn while education is available. **🔬 Tester data** (the
pilot; the notice is `RESEARCH.md`, its version `EDUCATION.consentVersion`): an invited adult joins
with the invite code (`Play.joinResearch`; `enrol_research` checks its SHA-256 and the code is kept
nowhere), after which `quizAnswer` records each answer as an event (`src/research.js`:
`answerEvent`, whose fields are exactly the server's list; `createConsentStore`
`flappyPoop.eduConsent`; `createResearchQueue` `flappyPoop.researchQueue`), never in a test run and
only under the current notice; `Play.drainResearch` sends them early in the sync, username or not
(`submit_research_events`, under a random research id, never the player id). The consent keeps the
player id it joined with (`Play.researchConsent()`, `researchPlayerId()`), so its answers and a
Withdraw still find the participant after a Sign in merges that id away, and the participation's start
(`since`: the server's `joined_at`, set once when the participant is made): a device whose `since`
is not the participant's (a withdrawal and a new join elsewhere) is told `'not enrolled'` and stops.
A join empties the queue, so nothing recorded under an older notice goes out; a re-join keeps the
participant's phase, so `admin_purge_phase` still removes them. Under an older notice the panel
offers Join and Withdraw both (`eduPilotStale`). Withdraw
(`leaveResearch`, `delete_research`) deletes the participant and their answers. 🔬 shows beside 📚
in the HUD while answers are recorded. The pilot tests the tools: its answers are never analysed
and are purged before any later phase (`admin_purge_phase`). Clear forgets the sharing and the
consent on the device and warns that what was sent stays until Stop sharing / Withdraw. The
education, consent, queue and share stores are each one JSON value through `createJsonStore`
(`src/store.js`): another tab's Clear holds at once, and storage that is full or throws keeps this
page load's answers in memory; while its last write is behind, a store still reads storage, and
storage that moved on since the failure (another tab wrote, or Cleared) is taken, this load's unsaved
value dropped, never written over it (AUD-087).
Still to come (plan 21): the privacy foundation (delete account, export, the age question, a
privacy notice), the public release (audited cards only), the research beta and the study.

It is deliberately small: plain ES modules, no bundler, no runtime npm
dependencies (one devDependency for the schema tests), Phaser 4 loaded from a CDN (with a vendored fallback), the Supabase client vendored and loaded only for online play (plan 39), deployed to GitHub Pages straight from
`main`. Keep it that way unless the game clearly outgrows it.

- Repo: `github.com/sielerjm/flappy-poop` (the pre-2026 "joke version" that used
  to live there was replaced wholesale; nothing from it survives).
- Engine: Phaser **4.2.1**, pinned by exact version in `index.html` and in `assets/vendor/phaser.min.js`.
- Runtime: any modern mobile/desktop browser. Tests need Node 22+ (built-in
  `node --test`). `tools/` needs Python 3 + Pillow for art scripts
  (`uv run --with pillow python3 tools/process_art.py` works without installing it).

## Repo map

```
index.html                  Entry page. Viewport/touch CSS; the loading splash's
                            markup (#splash: ring, poop, #splash-note card, ‹ ›,
                            #splash-continue; no words, they come from i18n.js) and
                            CSS (colour tokens on #splash, data-theme for a themed
                            skin, the ‹ card › row, the .texts grid stack, the
                            48 px .art box, bob / slide / Continue's glow, a
                            landscape row, reduced motion; the poop's box is
                            measured against the ring by tests/html.test.js); first of all an
                            inline trap (window.__flappyBoot: the last uncaught error, the
                            Phaser loader, an inline import() of src/splash.js; plan 35,
                            1.1 and 1.2; run in Node by tests/support/bootTrap.js; a script
                            marked data-own-error, the online client's, reports its own load
                            failure, so the trap shows no card for it), then an
                            async <script> for Phaser from jsDelivr (after 6 s or on error
                            the trap loads assets/vendor/phaser.min.js instead; neither:
                            the splash says it could not load), then
                            <script type=module src=src/main.js>. Six
                            <link rel=modulepreload> tags (main, config, logic, i18n,
                            Boot, Play) start those downloads at once (plan 35, 2.4). The
                            main tag and the hrefs are bare in the tree; `npm run push`
                            writes an import map (every module at its ?h= content hash)
                            and the same ?h= into them (plan 35, 3.1; tools/sw_stamp.mjs),
                            and a preload only helps when its href is exactly the URL
                            the import uses. tests/html.test.js checks they agree with the map.
sw.js                       The service worker, a classic script at the root (plan 35, 3.1;
                            "Service worker"). BUILD and FILES are stamped by npm run push;
                            committed unstamped. tests/sw.test.js.
manifest.webmanifest        PWA "Add to Home Screen" metadata (fullscreen, portrait).
package.json                `npm test`, `npm start`, `npm run push`; "license" is the SPDX id
                            PolyForm-Noncommercial-1.0.0 (MIT until plan 28); one devDependency,
                            @electric-sql/pglite (pinned; tests/schema.test.js), so
                            `npm install` once per checkout. The game loads none.
CREDITS.md                  Phaser + every assets/sfx/ file with a URL.
LICENSE                     The code's license: PolyForm Noncommercial 1.0.0, fetched from
                            the PolyForm project (byte-identical to its 1.0.0 tag) under a
                            Required Notice line and a pointer to LICENSE-CONTENT.md (plan 28,
                            1.6). Never edit the license text itself.
LICENSE-CONTENT.md          What else is under which terms: the quiz cards (src/questions.js)
                            CC BY-NC-SA 4.0; art, characters, name, logo all rights reserved;
                            third-party parts under their own (CREDITS.md).
CONTRIBUTING.md             Reports welcome; outside code, art or card changes need a
                            contributor agreement first (so the author can relicense).

assets/vendor/
  phaser.min.js             The vendored copy of Phaser 4.2.1, the same build as the CDN tag;
                            loaded only when the CDN fails or stalls. Bump it with the tag.
  supabase.js               @supabase/supabase-js 2.119.0's official UMD browser bundle
                            (dist/umd/supabase.js, byte for byte; 219,856 bytes, 56 KB
                            gzipped; sets the global `supabase`). Loaded only by
                            src/supabaseLoader.js, on entering online play (🌐); never at
                            boot, no CDN copy. Plan 39, 0.2.
  supabase.LICENSE.txt      Its MIT notice, from the same package.

src/
  phaserReady.js            `await globalThis.__flappyBoot?.phaser`: main.js and every scene
                            import it first, so no `extends Phaser.Scene` or `new Phaser.Game`
                            runs before Phaser exists (a module waits on its imports' top-level
                            await). In Node it resolves at once. tests/phaserFallback.test.js.
  swClient.js               The worker's page side (plan 35, 3.1): registerWorker (Play, once
                            per page load, after the lazy sounds) and stopWorkerIfAsked (main.js,
                            first thing). The decisions are in logic.js (swMode, localHost,
                            workerScope, removeWorker). tests/swClient.test.js.
  supabaseLoader.js         loadSupabase(): appends one <script data-own-error> for
                            assets/vendor/supabase.js?v=<SUPABASE_JS_VERSION> on the first
                            call and resolves with window.supabase; an error, a stall (15 s)
                            or a file with no createClient rejects with messageKey
                            onlineLoadFailed, removes the tag and lets the next call retry.
                            Only src/onlineNet.js (plan 39, 1.4) may call it.
                            tests/supabaseLoader.test.js pins the version and the file's hash.
  main.js                   new Phaser.Game(...): fieldWidth(window) x 1280 logical
                            field (720 on a phone, wider on desktop), Scale.FIT,
                            a debounced window resize (a phone rotation too) →
                            Play.onFieldResize() when the width would change (while a
                            race runs, OnlineRace.onFieldResize: it re-fits the canvas
                            around the same field, no pause),
                            ?join=<code> (plan 39, 4.3) the same way (joinCodeFromSearch,
                            withoutJoin) into the registry's pendingJoin, which
                            Play.openPendingJoin opens in the 🌐 window on the first
                            ready screen with no match;
                            ?invite=<code> read once (inviteFromSearch), taken out
                            of the address bar at once (withoutInvite,
                            history.replaceState) and handed to Play through the
                            registry's pendingInvite (plan 28, 2.4; Play then
                            keeps it as inviteLink until a share or join, AUD-090),
                            roundPixels,
                            arcade physics (fixed 60 Hz step; ?perf=var steps by
                            each frame's delta for a phone A/B), ?perf attaches
                            ui/perfMeter.js, activePointers 2 (two thumbs in a
                            match), input.gamepad on (bound once, in
                            Play), scene order
                            [Boot, Play, new Play('PlayB'), Over, Versus, Settings,
                            About, HowTo, Changelog, Language, Feedback,
                            Leaderboard, Daily, Stats, Quiz] ('PlayB' is the right half of a match,
                            launched only by Versus).
  config.js                 LEADERBOARD.resyncHiddenMs (30000; plan 35, 1.4), GAME_WIDTH / GAME_HEIGHT (the portrait field = the
                            chrome column), FIELD (height, minWidth, maxWidth,
                            resizeDebounceMs), the TUNING object (every
                            feel-related number lives here; poopXFrac = the
                            player's share of the width; prefill.leadGrowth /
                            sweepMs = the pre-fill's lead and sweep-in on a wide
                            field), and LEADERBOARD
                            (Supabase Data API URL + publishable key, both public
                            by design; timeout, limit = a page of 25 places (pages
                            since plan 28, 5.2), visibleRows = the fourteen in the
                            board's window (the ‹ › row under them), storage keys incl.
                            careerKey = flappyPoop.career, streaksKey =
                            flappyPoop.streaks (plan 34), onlineSessionKey =
                            flappyPoop.onlineSession (plan 39; a bearer secret, never
                            exported or sent elsewhere), onlineTrustKey =
                            flappyPoop.onlineTrust (plan 39, 1.6a), onlineRaceKey =
                            flappyPoop.onlineRace (plan 39, 1.8: the room code of the
                            race this device is in, '.test' added on the test project),
                            onlineResumeKey = flappyPoop.onlineResume (2.3: the
                            resume record, localStorage since 2.3b, '.test' likewise),
                            onlineTabKey = flappyPoop.onlineTab (2.3b: this page's
                            tab id, sessionStorage, one key for both projects),
                            tournamentRecentKey = flappyPoop.tournamentRecent and
                            tournamentRosterKey = flappyPoop.tournamentRoster (plan 74:
                            Recent players and the last roster, localStorage; only
                            tournamentRecent.js names them),
                            score cap),
                            LEVELS (gut segment name keys, in order), LEVEL_COLORS
                            (Set2 backgrounds, cycling) and BACKGROUND (overlay
                            layers: key + parallax), TEST_MODE (trigger words,
                            default Invincible). TUNING.hudProbioticPulse = the
                            HUD icon's breath; resumeFlapScale = the resume
                            bounce's share of a flap; beans.buttonEdgeMarginPx =
                            the bean button's inset by a thumb on a wide field.
                            TUNING.tournament.recent = Recent's ttlMs (24 h),
                            maxAgeMs (7 days) and max (8; plan 74). TUNING.pipeMove = moving pairs
                            (fromLevel, per-level chance / ampPx / periodMs rows). TUNING.gamepad = the pad's
                            standard-mapping button indices (A / B / Y / RT /
                            Menu / d-pad), RT threshold, stick deadzone + repeat;
                            TUNING.focus = the focus ring's geometry, fill alpha,
                            pulse and the overlay scroll step. TUNING.education = Education
                            mode (plans 21, 22): grade thresholds, fsrs (FSRS-6's 21
                            weights, retention, maxDays; plan 26), minGap, generalShare, strikes, restoreStreak,
                            reviveBlinkMs (the blink after Fly on), badgeMinAnswers
                            (answers a run needs to be graded),
                            priceScale, masteredDays, explainMinMs, breakCoins
                            (by kind: new, review, practice, missed; plan 28, Stage 3b),
                            newPerDay (new cards a local day; null: held off, plan 28,
                            Stage 3b), buryCoinsPerLevel,
                            buryPerDay and buryMs (Skip's price, its daily cap for
                            due cards, its least wait: skipUntil), duePerBreak (the
                            stored due cards one break's gate asks; plan 28, Stage
                            3b), newPerLevelChoices and newPerLevelDefault (the 📚
                            popup's 3 / 5 / All and the one pressed until the
                            player chooses; settings eduNewPerLevel), boardMinRuns
                            (graded runs before the 📚 board lists a player),
                            revivePenaltyPerLevel. EDUCATION.enabled = the off switch
                            (plan 28); EDUCATION.words = the old unlock word (poopschool),
                            still refused as a name; EDUCATION.backupMaxBytes = the
                            largest backup a restore reads (plan 28, 3.1b). TUNING.trials = 💪 Trials (plan 33: from 2027-01-01, level 3, goal 25, tiers,
                            slackPx / marginPx, clearedY / clearedHoldMs, list = the seven's ramps and revs);
                            LEADERBOARD.trialKey / trialQueueKey / trialQueueMax; TUNING.splash = the
                            loading splash (hintMs, slideMs, fadeMs, swipePx,
                            featureMax, storageKey; the ring: ringEaseMs,
                            ringMaxPerSec, ringMinPerSec, ringFrameCapMs, waitCap,
                            waitHalfMs; ringFastPerSec 3.4 and ringCachedMs 1500, the
                            cached-load fill, plan 35, 2.5). TUNING.versus = the
                            two-player knobs: minViewportH (the gate), keys (the
                            two keyboard groups), countdownMs, countLockMs (900: from "1" a press is a start call,
                            plan 74), startBoost (windowMs, distancePx, durationMs, preMs 150: the
                            perfect window before GO), ghostRangePx /
                            ghostAlpha / ghostFadeMs, barRivalPx / barRivalAlpha,
                            dividerPx, catchUp (superBehind, beanBehindMin,
                            beanOddsMul), scoring (deathPenaltyPerLevel,
                            levelClearBonus: the first over a line only),
                            levelSyncDelayMs (the beat after both
                            reach a line before a tap can start the next level),
                            respawn (crashMs, glideMs,
                            blinkMs, blinkCycles, blinkAlpha). TUNING.advent = Christmas (plan 17):
                            seasonMonth / seasonLastDay, bowelidays (widthFrac, y, aspect),
                            countdownPx, snow, snowCap, santas; LEADERBOARD.santaKey
                            ('flappyPoop.santa', the last 🎅 shown).
                            Pure data, Node-safe.
  logic.js                  Pure functions, NO Phaser/DOM (plan 73: ADVENT_TIERS, adventPiecePoints, adventTierCounts, leaderboardLayout's advPiecesRight, statsLayout.advent; plan 54, Stage 4: adventPieceCard; the stars' pill in adventBookLayout.toggle): createResync (plan 35, 1.4: send(),
                            one at a time; online() sends, hidden() / shown() send after a hide
                            of LEADERBOARD.resyncHiddenMs; never rejects; tests/resync.test.js),
                            eachChild (plan 35, 1.3: walk a
                            Phaser group's children on a copy, since destroy() splices the live
                            array and a plain for-of skips the next child; Play walks its
                            pipes, items and beans through it; tests/eachChild.test.js),
                            errorReportText, errorCardContext, loopStalled (the error card), Chinese line breaking
                            (cjkUnits, wrapCjk; plan 28, 2.1), the invite link
                            (inviteFromSearch, withoutInvite: one pattern for both,
                            AUD-038), field (fieldWidth,
                            uiColumn, poopX, pipeLeadPx, pipeLead, prefillPairs,
                            sweepOffset;
                            trayLayout /
                            levelBarLayout / readyLayout take a
                            trailing x0 = the column's left edge; readyLayout takes
                            { versus } for the 👥 box; it also returns the 🌞 daily
                            box), rng, createCourse / mixSeed (course.reward(n): a
                            box's reward stream, per pair when shared), the Daily
                            Dump's utcDayKey / msUntilUtcMidnight / countdownText /
                            fnv1a32 / dailySeed / dailyLevel / dailyRunStart
                            (every random draw a run makes behind one object: one
                            stream in single player, exposed as course.rng for the
                            pickup-time mystery draw and the smoke's forced rolls;
                            per pair and purpose in a match's shared course;
                            tests/course.test.js), gap placement,
                            scoring (pipePoints, scorePopup, multiplierLayout),
                            items (rollItem, hazardsAllowed, bandItemsMove,
                            bandMidY, tutorialSpawn), beans (rollBean, beanSpawnX, beanY,
                            beanAngle, bobY, gapBobAmplitude, gapBobY,
                            poopTapHit; beanButtonLayout(width, height, t, {
                            colWidth, hand, match }): centred, or by the hand's
                            thumb at beans.buttonEdgeMarginPx from the edge of a
                            field wider than the column outside a match;
                            beanButtonHit's circle is twice the
                            drawn button), poopFrame (the live poop's texture
                            key: plain / stink frame, or the falling faces at
                            fallLookVy px/s down; `scared` wins with the near-miss
                            face, poop-scared or poop-stink-scared1/2), pipeClearance
                            (px from the poop's circle to a pipe's rect), fart envelope (pipeSpacing,
                            fartPeakMul, fartMul, fartRemainingDistance), fartFloat
                            (wave + tilt), moving pipes (pipeMoveParams,
                            pipeMoveAmplitude, pipeMoveShiftPx, rollPipeMove), hsvToRgb / rainbowHue, glowAlphaAt /
                            glowStops, sprite angle, VERSION (bump it when art
                            under an existing file name changes: Boot's ?v=; every
                            bump needs a CHANGELOG entry), versionText(locale,
                            version) = the "v0.5.16 beta" line About, How to play and Settings show (`VERSION_LINE_OVERLAYS`), retry
                            lockout, levels (levelPipes, levelEnd, levelFor, isFinalLevel,
                            levelSpeed, levelColor, levelProgress,
                            levelBarLayout, lerpColor),
                            best-score store, settings store (incl. locale,
                            howToSeenAt, skipSplash (plan 35, 4.2; off by default) and hand: HANDS 'left' | 'right', the
                            bean button's side; eduStartLevel 1 … levels.lastLevel,
                            plan 25;
                            eduNewOrder after / mixed / before, plan 26;
                            eduNewPerLevel 3 / 5 / 'all', EDU_NEW_PER_LEVEL, plan 28
                            Stage 3b; eduShowHow / eduShowChoices, only true
                            shows (the 📚 popup's Show / Hide, plan 28, 4.2; folded
                            by default since plan 34);
                            reviveGiveUpWarned is gone since plan 26's A2) +
                            howToPromptDue, vibrate helper, trayLayout, trayHit,
                            readyLayout (plan 25's ◀ level ▶ stepper boxes went to
                            the 📚 popup in plan 26), readyHit, nextEduStartLevel (wraps within
                            the levels unlocked), eduIntroKey (the 📚 popup's
                            keys; AUD-032),
                            eduBreakLayout (an education
                            break, plan 26 and its A2: the banner's titleY, Shop |
                            Review | Quit on one row, the numbers' chip under
                            Review, the level choice's ◀ LV n ▶ on ⏸'s row; plan 28),
                            LAST_UPDATED, issueUrl, openExternalUrl, chromeIntent
                            (inputs incl. 'changelog'; a Changelog over About closes
                            back to About without the lockout),
                            overlayOutsideHit, clampScroll, scaledCircleBody; gamepad:
                            padAction (button index → action), stickNav, focusNearest
                            (spatial: the nearest item in a direction, straight
                            ahead beating a diagonal), focusStep (list order,
                            wrapping: the fallback), focusRingLayout, padIntent
                            (the pad's state matrix beside chromeIntent: what A / B /
                            RT / Menu / Y / nav do on Play, Over, an overlay or the
                            versus join / result screen: versusSelect / versusBack;
                            the tournament panel open: 'panel');
                            rollMystery(rng, t, draws) takes an optional draw table
                            (the versus catch-up); coins and the shop: BAND_ITEMS,
                            MYSTERY_COINS, createEffects restoreLevel (2.3: back to a
                            level's start as snapshot() kept it, the purse set where a
                            revive's restore() adds; bag capped, no postbiotic without a
                            probiotic, a running fart gone), addCoins / spendCoins /
                            coins, SHOP_ITEMS, buyBlocker / canBuy, shopButtonLayout
                            / shopButtonHit, bracketButtonLayout (the 🏅 pill under
                            the 💰 in a race's shared level break), shopLayout / shopHit, chromeIntent's
                            shop / breaking args and 'shop' input; test mode:
                            isTestWord, testRunStart, nextTestLevel, TEST_POWERS,
                            settingsLayout (Settings panel 1010 px + rows, taller with the
                            test section, 1240; its Pretend date row, plan 17: dayDown / dayUp),
                            Christmas (plan 17): isDayKey, shiftDayKey, dailyNow / dailyDay / nextPretendDay
                            (the decorations' clock), SUN, adventSeason, seasonalSkin / twinKey,
                            countdownLine, dailyGlyph / dailyGlyphNow, pickSanta, supportedSantas,
                            readyLayout's countdown and bowelidays boxes; Stage 1c: seasonIcon, adventToGo,
                            VERSION_LINE_OVERLAYS, the odds (adventPairChance, adventSpawnRoll), the Quality clock
                            (adventClock*, adventHidden, adventQualityScore), the stars (adventQualityLook,
                            adventStarLook; plan 54), the lights (fairyLightsLayout,
                            lightsBulbs, twinkleAlpha), the floor snow (groundSnowLayout; plan 59); plan 56:
                            adventLockShade. Fully unit-tested.
  changelog.js              What's new data, NO Phaser/DOM: CHANGELOG (one entry per
                            version, newest first: version, date like LAST_UPDATED's
                            day, notes per locale), changelogEntry, changelogNotes
                            (bulleted block for a locale, English fallback).
  advent.js                 Christmas art data (plan 17), NO Phaser/DOM: ADVENT_ART (`twins`: stock key →
                            December key for the poop poses, fiber, probiotic and bacteria; `fartFrames`;
                            `snowCap`; `groundSnow`; the postbiotic's twin `ornaments`; `files`: every key's full 'assets/advent/….png' literal, so the service
                            worker precaches it, plus the Bowelidays image). Outside config.js on purpose:
                            tests/push.test.js stamps a copy of config.js alone. tests/advent.test.js.
                            (Stage 2 adds the piece, storm and sound logic to logic.js, TUNING.advent.piece /
                            storm / sound / puzzle / book / bookAnim / button, and LEADERBOARD.adventKey / adventQueueKey; see "Christmas".)
  achievements.js           Achievements and lifetime counters (plan 08), NO
                            Phaser/DOM: ACHIEVEMENTS (id, kind 'run' / 'lifetime' /
                            'seasonal', glyph, title / desc i18n keys, n, counters,
                            from / to, check), countsAsRun (plan 48: a run that
                            crossed no pipe is not counted), runDeltas (one run's counters, capped
                            as submit_counters checks), addCounters (= the SQL's
                            merge_counters), cleanCounters, evaluate (newly earned
                            ids), windowOpen, progressOf, bestFacts (veteran
                            credit), openQuests, achievementById, isAchievementId;
                            EDU_ACHIEVEMENTS (plan 22: the eight education badges,
                            their own list with edu_ ids, kept on the device and
                            never claimed), eduRunFacts (a run's tally → answered,
                            right, graded, grade, perfect, gaveUp, full, and since
                            plan 34 won and caughtUp; GRADE_MAX, 10000 = 100 %, the
                            one scale the stores and the share store use),
                            nextPerfectStreak (the perfect-run streak, still counted,
                            no longer 🤓's: 🤓 is one won, caught-up perfect run since
                            plan 34), averageGrade (the mean of the graded runs);
                            v0.16.0: a run entry's `modes` (default single player),
                            IBS_WINS / WINDOW_DAYS / BREAK_DAYS / FOUR_OF_A_KIND,
                            levelCloseShave, winsInWindow, daysBetween,
                            nextDrawStreak. Fully unit-tested (tests/achievements.test.js).
  fsrs.js                   FSRS-6's maths (plan 26), NO imports: FSRS_W (the 21
                            default weights), GRADE_NUM, retrievability,
                            initStability / initDifficulty, nextDifficulty,
                            shortTermStability (a second answer the same day),
                            nextStability (recall or lapse), nextIntervalDays. Ported
                            from py-fsrs (MIT, its notice in the header); checked
                            against py-fsrs's own test results (tests/fsrs.test.js).
  education.js              Education mode's scheduler and local store (plan 21), NO
                            Phaser/DOM: gradeFor (wrong = again; right on first sight
                            = good; later easy / good / hard by response time,
                            TUNING.education.grade), schedule (FSRS-6, no learning
                            steps: new → review or missed; a practice right answer
                            leaves the schedule alone), cardRetrievability, pickCard
                            (break: the cleared segment's new cards and its one
                            general card (breakDecks / breakDeckOf: gut order, plan
                            28, Stage 3b), then missed, then due reviews (least
                            remembered first), then practice; revive: missed, due
                            reviews, new from the decks up to the level, practice;
                            a buried missed card is never picked; never a card of
                            the session or a retired one; the last minGap wait;
                            a break's two limits, plan 28 Stage 3b: newLeft caps
                            its new cards, dueLeft the stored due cards its gate
                            asks, the most urgent first, this break's misses on
                            top; past dueLeft the other due cards come marked
                            beyond, before practice; cardCounts counts the same),
                            a test run's 'browse' pick walks the level's deck in id
                            order, then general, then the other decks, cards not yet
                            shown first),
                            shuffleOptions, reviveStart / reviveStep (strikes →
                            choice → streak → revived / restored / over; giveUp marks
                            gaveUp), reviveSettled, newTally / tallyAnswer (the
                            run's answers in all and per level),
                            cardCounts (what a quiz can still ask now: new, missed
                            and review, by pickCard's filters; context 'break',
                            'revive' or 'all'; the pill's and the card's numbers;
                            a break's own quiz passes dueFirst with its misses and
                            limits, Play.breakQuizOptions, the same set pickCard
                            gets: without dueFirst neither `missed` nor dueLeft
                            applies; a limit is floored, never below 0; AUD-058),
                            eduShopPrices (base × priceScale per level), masteryByDeck
                            (per deck: seen, mastered, total; "Your cards" sums it),
                            plan 25: pickCard's dueFirst and missed (a level break's
                            own order; counted cards before practice), cardCounts'
                            missed, unlockLevel / unlockedLevel, bury / buriedOn
                            (plan 26 A2: buried keeps the day's ids, buriedIdsOn,
                            pickCard's skipped; skipPractice adds a practice card's
                            uncounted, AUD-028; skipNew a new card's, plan 28
                            Stage 3b),
                            localDayKey, skipUntil (a due Skip's wait; AUD-029);
                            plan 26: NEW_ORDERS and pickCard's order,
                            newAllowance and localDayStart (the daily new-card cap,
                            which cardCounts' new respects too; held off since plan
                            28, Stage 3b: Infinity while newPerDay is null);
                            createEduStore (LEADERBOARD.eduKey = flappyPoop.eduSrs:
                            each card's record and the last cards shown, and (plan
                            22) the education counters and badges: addRevive,
                            endRun(facts), unlock(ids, day); plan 26 A2: answer's
                            paidDay and the paid { day, ids } record, paidOn;
                            studyDay and the study { day, streak, best } record,
                            nextStudyStreak / studyStreakNow; plan 28, 3.1a: the
                            history { gradedRuns, gradeSum } record, a restore's longer
                            history, display only (kept while longer than the counters,
                            grown by endRun; AUD-047), and restore(backup,
                            { today }): one merge and write, { added, updated, badges,
                            changed, saved }); the backup (plan 28, 3.1a):
                            educationBackup (a fixed list of fields: cards, counters,
                            badges, unlockedLevel, study, and the eduNewOrder,
                            eduStartLevel and eduNewPerLevel settings (the last since
                            plan 28, Stage 3b; a 0.20 file reads as 5); never an id, code, sharing state,
                            invitation, consent, recent, paid, buried or pending; its
                            counters are shownCounters), readEducationBackup (the text around the
                            outermost { … } ignored; cleaned as the store cleans; only
                            the game's education badges, AUD-051; 'unrecognised' /
                            'newer' / 'tooBig'), mergeEducation (a
                            card's later schedule wins, reviewedAt then lastAt, a record
                            dated over a day ahead never (AUD-048), a card skipped here today keeping
                            its wait; the counters this device's, revives the larger,
                            the longer history's grade pair into history; badges at
                            the earlier day, the higher level,
                            learning streaks joined as spans; twice changes nothing),
                            boardRecord (what the 📚 board is sent: the counters'
                            runs, never a history, and every badge), shownCounters
                            (what the player sees: a longer history's runs and grades),
                            restoredSettings (plan 28, 3.1b: the backup's order,
                            start level and, since Stage 3b, new cards per level
                            where this device has the defaults), NEW_PER_LEVEL
                            (TUNING.education.newPerLevelChoices, as logic.js's
                            EDU_NEW_PER_LEVEL), dueCount
                            (the 📚 switch's count), cardText (zh-Hans when a card has
                            it) / optionText, cardSource (short citations: "Martinsen
                            et al. 2005"), EDUCATION_EMOJI. Fully unit-tested
                            (tests/education.test.js).
  runStats.js               One run's summary as numbers (plan 30), NO Phaser/DOM:
                            createRunStats (begin, frame, level, pipe, skip, fall,
                            closeCall, death, flap, press, release, breakStart /
                            breakEnd, shopOpen / shopBuy, pause / resume, end → the
                            row submit_runs takes), stubRow, RUN_DATA_KEYS (=
                            run_data_keys() in db/schema.sql). Preallocated: nothing
                            called while a run flies allocates (tests/runStats.test.js).
  research.js               The education tester pilot's client (plan 21), NO
                            Phaser/DOM: answerEvent (one quiz answer as a flat
                            record; EVENT_FIELDS is the server's list of known
                            fields, pinned by tests/research.test.js), cleanEvent,
                            tuningVersion (a fingerprint of TUNING.education),
                            createConsentStore (flappyPoop.eduConsent: version,
                            phase, at, the player id it joined with and since, the
                            participation's start; never the invite code), createResearchQueue
                            (flappyPoop.researchQueue: pending events and one batch
                            in flight). Nothing here runs unless a tester joined.
  questions.js              Education mode's question bank (plan 21), NO
                            Phaser/DOM: LEVEL_DECKS (the LEVELS keys) and DECKS
                            (those, then 'general', then 'super': plan 34's 21
                            challenge questions, SQ-01…),
                            CARDS ({ id, deck, q, answer, wrong: [w1, w2], explain,
                            refs, retired?, zh }; every live card has its zh
                            { q, answer, wrong, explain } since plan 28 (2.1; terms in
                            TRANSLATION_NOTES' card glossary; zh is outside the audit
                            hash); ids permanent, a wrong card is
                            retired, never deleted), REFERENCES (numbered sources);
                            plan 26: CARD_LINKS (card id → 1–3 { term, title }: the
                            explanation's Wikipedia words) and REFERENCE_DOIS (number
                            → DOI, Crossref-matched), outside a card's audit hash.
                            The source of truth for the cards since 12 Nov; 70
                            placeholder cards and 21 challenge cards (plan 34), all
                            unaudited. tests/questions.test.js.
  richText.js               Text with links in it (plan 26), NO Phaser/DOM: linkSpans
                            (the first whole-word occurrence of each term) and
                            layoutRich (greedy word wrap into centred lines of parts,
                            from a measure the scene passes), so the quiz can draw
                            each link underlined with a tap box. tests/richText.test.js.
  questionAudits.js         Who checked which card, and when: QUESTION_AUDITS
                            ({ id: { by, on, hash, note? } }, written by
                            tools/audit_questions.mjs between its BEGIN / END lines),
                            cardHash (FNV-1a over the English facts: q, options,
                            explain, refs; not deck, retired or zh), auditState
                            ('audited' while the hash matches, 'stale' after an
                            edit, 'unaudited'). A stale audit fails the tests.
  tournament.js             Tournament (🏅) logic, NO Phaser/DOM: createTournament
                            (seeded 2-, 4- or 8-slot bracket, byes; buildBracket
                            from tour.order), seedSlots / canReseed / reseed (swap
                            two seeds, pure) / reshuffle, matchPlayers, nextMatch,
                            recordResult, isDone, placings (bronze null for two),
                            raceOutcome (score, crashes, 🏁, first across the final
                            line), linkedCount / postable (3+ players and someone
                            linked) / tournamentPayload, and the lobby claims
                            claimFromCode (in memory only) / claimHost, and guest
                            Save (plan 74, 2.1): saveGuestName / saveGuest / codeFor
                            (a user code built in memory, never the host's save).
                            Fully unit-tested.
  tournamentNames.js        Guest names: GUEST_WORDS (clean, short),
                            rollGuestName (AdjectiveNoun###, rerolled on a clash) and
                            cleanGuestName (a typed name, plan 74, 1.4).
  tournamentRecent.js       Recent players and the last roster (plan 74, 1.2 / 1.6), NO
                            Phaser/DOM: the store over LEADERBOARD.tournamentRecentKey
                            (record at Start or a guest's Save with a `saved` mark,
                            slide at each race, 24 h / 7 days / 8,
                            pruneRecentAtLoad, clearRecent) and rosterStore over
                            tournamentRosterKey. The only file that reads either key.
  versus.js                 Two-player match logic, NO Phaser/DOM: versusAvailable
                            (landscape + minViewportH), versusLayout (two half-window
                            fields, capped at maxWidth / 2), joinButtonsLayout (the
                            join screen's Bracket box), createMatch / resetMatch
                            (the smoke's rematch) / slotTemplate, keyGroup / sameDevice / claimDevice /
                            allClaimed / deviceLabel (the join screen), ghostPlacement
                            (scaled by the other's alpha, 0 once ended), barShown (the bar's level and
                            fill; `done` = a match's crossed level, full), rivalMarker
                            (me.done: a rival over the same line is 'same' at the flag),
                            catchUpTier / catchUpDraws, matchResult (score, fewer
                            deaths, draw), respawnPose (the crash →
                            glide → blink → done timeline, pure in elapsed ms),
                            respawnBlinkStart (the clock with only so much blinking
                            left: an education revive skips the glide),
                            coursePairStart / courseDistance (a pair's place on the
                            course; what a half's distance reads with a pair a given
                            lead ahead), matchHostKey (the scene key that hosts a
                            match: match.hostKey, else 'Versus'), VERSUS_EMOJI;
                            createMatch's options (levelPipes, names, tournament, day)
                            ride a rematch. Fully unit-tested
                            (tests/versus.test.js).
  online.js                 Online race (🌐, plan 39) pure parts, NO Phaser/DOM/network:
                            ONLINE_EVENTS (the client events on room:<code>, never the
                            server's guest / answer / left / status) with createSender
                            (seq, server time t, session sid), parseMessage (every field
                            typed and bounded, extras dropped) and createInbox (state
                            only newer, other events once in any order, a reload's new
                            sid retires the old); protocolVersion (fnv1a32 of the
                            events, the race tuning and a shared-course probe, and
                            December's storm knobs, season and draws while
                            advent.storm.matches is on; derived)
                            and compareVersions (the older app updates);
                            presencePayload / parsePresence (join-time only);
                            agreedWidth (the smaller field, item 14); formatCode /
                            parseCode ('482 913', full-width digits, no leading zero);
                            createClock (lowest round trip of TUNING.online.clock.samples,
                            re-sync each resyncMs); createGhostTrack (a slot for
                            ghostPlacement / rivalMarker / raceOutcome, extrapolated
                            under gravity, a flap replayed exactly, corrections
                            smoothed or snapped) and shouldSendPos (keyframes mid-run);
                            roomInit / roomStep / codeExpiresAt / racePhase (the lobby's
                            room over RPC results and server events); createNetSim and
                            NETSIM_PROFILES (latency, jitter, loss, reorder; the fake
                            transport and ?netsim); SERVER_EVENTS, verifiedRoomAction
                            (a server event name is a hint, confirmed with room_state)
                            and netsimProfile (?netsim, dev hosts only). Knobs in
                            TUNING.online (clock, net, ...). 2.3: the `rewind` event
                            { round, level, at } and the pause reason `rewind`; roomStep's
                            `rejoin` action (room_state's answer for the race this device
                            still sits in: only a playing race, this device's seat).
                            4.2: roomStep's `invited` (accept_invite's answer: this device is the
                            guest and the room is 'ready' at once, no code, no Let in) and
                            `renew` (a Resend kept the host's open room: its changedAt moves).
                            4.3: joinLink(code) (SHARE.url + ?join=<code>), joinCodeFromSearch
                            (the first join parameter that holds a room code) and withoutJoin
                            (the address without it, the rest of the query and the hash kept).
                            tests/online.test.js.
  onlineInvites.js          Online race (🌐, plan 39, 4.2) invites on the client, NO Phaser/DOM:
                            inviteRow (a row taken only whole), inviteLeftMs, ringShare (the
                            share of the span left) and mmss, each from the server's `sent_at`
                            and `expires_at` alone: there is no client INVITE_TTL, so nothing
                            drifts from what the server checks. incomingRows (invite_list's live
                            incoming, one per friend), topicEvent (the topic's two events,
                            `invite` and `invite_update`, parsed or dropped), inviteErrorKey
                            (the error words) and createInvites({ rpc, now }): load() (the
                            topic comes only from invite_list, never built from the save's id),
                            onEvent, prune (expiry), count, accept and decline. Shown, read and
                            subscribed only in online mode (the beat's rule).
                            tests/onlineInvites.test.js.
  onlineNet.js              Online race (🌐, plan 39) transport for one page:
                            createOnlineNet(deps) and ONLINE_RPCS. Nothing loads until
                            signIn() / warm(); the only caller of loadSupabase(). Anonymous
                            sign-in (no user data), a stored session reused under
                            LEADERBOARD.onlineSessionKey (pageStorage() when storage
                            throws), autoRefreshToken off and its own token ticker.
                            rpc(fn, args) for ONLINE_RPCS only, with a timeout, as
                            { ok, data } or { ok: false, error }. syncClock / pump /
                            serverNow feed createClock. openRoom(code, ...) joins one
                            private channel room:<code> after a refresh; send() only
                            while joined; take() returns what arrived (peer, room,
                            presence, channel); error, cap and rejoin rules follow the
                            0.3 spike. close() keeps the session, signOut() is local. close() counts
                            calls: a first load or sign-in still out at a close starts no ticker,
                            socket or clock (AUD-145). signIn({ create: false }) reuses a
                            stored session only (Sign out and Sign in; AUD-146).
                            ?netsim delays and drops received messages. Per-frame calls
                            are synchronous. Knobs in TUNING.online.net. Callers: the
                            sign-in side, src/onlineAccount.js, and the lobby,
                            src/onlineLobby.js. onlineProjectConfig({ search, hostname,
                            optIn, storage }) picks the project (returns { config, test,
                            param, dev }): the live one, or on a
                            dev host (debugHandleAllowed) the test project `?onlinetest=
                            <code>` stored in this browser (encodeDevProject /
                            devProjectFrom; `=off` forgets it) under its own session and
                            trust keys (DEV_PROJECT_KEY). devBoardProject / applyDevBoard
                            (src/main.js, before the boot): on a dev host the page has no
                            board at all (LEADERBOARD.dataApi emptied; the public key stays,
                            so the board, the posts, career, 📚 sharing and online play
                            send nothing), unless this browser holds a test project (the
                            board uses it too) or the address says `?board=live` (kept for
                            the tab in sessionStorage, BOARD_LIVE_KEY; `?board=off`
                            forgets it; stripped from the address); globalThis.__flappyBoard
                            says 'off' / 'test' / 'live'. A public host keeps the live board.
                            ONLINE_RPCS includes finish_match
                            and online_history, plus friend_list, send_friend_request,
                            respond_friend_request, remove_friend, block_user and
                            unblock_user (3.1), online_beat and friend_statuses (3.2), send_invite, invite_list,
                            accept_invite, decline_invite and cancel_invite (4.1); the server's plain messages include
                            'online closed', 'no match', 'bad result' and 'bad peer'.
                            beacon(fn, args) (3.3): an online function as a keepalive POST to the Data API with
                            the session's token, never awaited, false when nothing can send it; ONLINE_RPCS
                            functions only. The token guard test's one exception (pagehide's online_beat(false)).
                            It sends the token the client refreshed to (`session` follows TOKEN_REFRESHED) and
                            nothing on an expired one (T3-review AUD-112).
                            4.2: openTopic(topic) joins the player's own topic that invite_list names
                            (private, no presence, no self; only 'user:' and 32 hex), queues
                            { kind: 'user', event: 'invite' | 'invite_update' | 'joined' | 'closed' }
                            (every join, a rejoin too, queues 'joined': the panel reads invite_list
                            again); closeTopic() and topicState() ('none' / 'joining' / 'joined').
                            close() closes it, and so does the race's hand-off.
                            T4-review AUD-127: lease() (each 🌐 window at startOnline, each race at
                            initRace takes one) returns a release that closes the transport only if no
                            later lease was taken, so a window opened while leave_room answers keeps it.
                            tests/onlineNet.test.js, tests/onlineDevProject.test.js.
  onlineAccount.js          Online race (🌐, plan 39, 1.6a) the sign-in side on top of
                            createOnlineNet, NO Phaser/DOM: enter (sign in, link the
                            device), claim (a new name under the board's rules), devices,
                            remove, pairCode, pair and leave (unlink, then signOut()),
                            each as { ok, … } or { ok: false, errorKey } (an i18n key
                            the screens show; item 35's sign-in errors incl. rate
                            limited); races() (2.5: online_history → historyRows, the
                            🏁 Recent races). leave() signs in with create: false, so a
                            dead stored session is not replaced by a new user only to sign out.
                            Plan 64: on 'device removed', or a 401 'signed out' whose
                            session Auth dropped (net.sessionGone(), D6), enter() clears
                            the trust, signs out locally, signs in anew and links once more.
                            tests/onlineAccount.test.js.
  onlineLobby.js            Online race (🌐, plan 39, 1.6c) the lobby controller, NO
                            Phaser/DOM: createOnlineLobby({ net, name, width, onBothReady })
                            runs one room from Create / Join to both Ready over roomStep,
                            fed only RPC results and { kind: 'room' } items. A guest
                            leaving or the code running out makes a new code; Decline
                            moves the channel to the answer's new code; `ready` at
                            LOBBY_LEVEL 1, newest wins; the peer's presence is version
                            checked (who must reload). Messages are i18n keys; the panel
                            polls poll(). roomItem(item) feeds a room item in; finish() and
                            rematch() are host only (set_room_status 'finished', then
                            'playing' again with a new seed, round + 1); start() shares
                            its code with rematch. A refused Start reads onlineErrTooSoon
                            (the server's race-a-minute pacing), a paced link onlineLinkLimited.
                            The join keypad (ui/tournamentPanel.js keypadKey) drops a repeated Enter (one join, AUD-142);
                            digits and Backspace still repeat. Item 46: createOnlineLobby({ memory })
                            (get / set / clear of the race's room code, the panel's
                            raceMemory over LEADERBOARD.onlineRaceKey): remember() at the
                            hand-off, and a code still there at creation, or before a
                            Create / Join, is left first (leave_room; they wait for it);
                            the code is cleared only once a leave_room returns ok or
                            'no room', so an offline leave keeps it (AUD-096),
                            since a reload mid-race leaves the room 'playing' and the
                            server refuses a seated device a new room ('in a race', up to
                            6 h; message onlineErrInRace). 2.3: createOnlineLobby({
                            resume }) skips that leave on entry (the resume record
                            is the race to rejoin; 2.3b: the panel's raceMemory hides the
                            code while another page's record is live) and
                            notice(key) puts one status line on the lobby (2.3b:
                            `onlineRaceElsewhere`); rejoin(record) asks room_state:
                            playing → the channel opens as this seat first
                            (net.openRoom(code, { seat })) and only then roomStep's
                            `rejoin` makes the room this seat's (the panel's poll never
                            hands off a race whose join can still fail), then handOffRace's
                            hand-off with a resume plan; a failed open leaves the lobby
                            idle, removes the channel, keeps the record, leaves nothing
                            (2.7, AUD-108); no room, finished or abandoned → { over }
                            (code and record forgotten, "That race is over."); offline or
                            a refused channel keeps both and never leaves the room.
                            4.2: createOnlineLobby({ onUser }) hands the player's topic's items on to
                            the panel; invite(peer, name) (the Friends row's Invite and Resend:
                            send_invite makes the room or keeps the open one, 'renew'; only when
                            canInvite() holds: no room or an open one we host), inviteUpdate (a
                            friend's no shows 'declined', a cancel drops it, an accept reads
                            room_state), acceptInvite(accept) (the 'invited' step, then the
                            channel opens as the guest's) and inviteLeftMs. state.invite is
                            { invite, peer, name, sentAt, expiresAt, status }. 4.3: joinCode(code,
                            { link }) joins a share link's code; a room gone reads
                            'onlineLinkExpired', the code kept on the join screen.
                            T4-review AUD-124: invite and acceptInvite set Connecting (screen 'busy')
                            before a remembered stale leave. AUD-126: a cancelled accept leaves the
                            seat it was given. AUD-129: a cancelled Resend leaves a room the late
                            answer made, unless it is the one leave() already left.
                            tests/onlineLobby.test.js, tests/onlineJoinLink.test.js.
  onlineFriends.js          Online race (🌐, plan 39, 3.3) friends, NO Phaser/DOM: createOnlineFriends
                            ({ rpc, max }) over friend_list, friend_statuses and online_history:
                            the lists (requests to answer, friends sorted online, in a game,
                            offline, then by name; requests sent; Blocked), the recent
                            opponents (TUNING.online.status.opponents, not yet friends, asked
                            or blocked; a race with no peer handle is left out), offer(name)
                            for the results panel, ask / accept / decline / take back /
                            remove / block / unblock, each as { ok, ... } or { ok: false,
                            errorKey }. createStatusBeat({ rpc, beacon, beatMs }): the device's
                            online_beat; start() (beats at once, then every beatMs from a
                            window setInterval; a 'not trusted' answer stops it quietly),
                            stop() (online_beat(false) at once; { quiet: true } sends
                            nothing), hide() (pagehide: the keepalive beacon) and show()
                            (pageshow from the back-forward cache: beats again).
                            Plan 74 (4.1): mintCode() (mint_friend_code: { code, expiresAt }
                            on this device's clock from the server's expires_ms - server_ms)
                            and redeemCode(code) (redeem_friend_code: { status pending |
                            accepted | already, name }; a code that is not six digits from 1
                            costs no call); friendCodeErrorKey (one line for both of redeem's
                            'rate limited'), redeemKey, codeLeftMs / codeMinutesLeft /
                            codeLive, spacedCode. tests/onlineFriends.test.js.
  onlineRace.js             Online race (🌐, plan 39, 1.7a, 1.7b) per-frame rules, NO
                            Phaser/DOM/timers: raceStartPlan (room → seed, names, seat,
                            agreed width, round), countdownStep, localPhase, linkQuality,
                            createRaceFeed({ now, send, since }) (what goes on the wire from
                            the local half and the other seat rebuilt from what arrives; at most one
                            `flap` per TUNING.online.flapMinMs (200 ms): faster taps fold
                            into one sent at the window's end with the poop's state then,
                            dropped if the run is not flying (AUD-144);
                            `since` drops messages stamped before this round's GO; the
                            run's end is fixed once (doneFixed()), its pos and done go
                            each frame until the transport takes done (doneSent(),
                            AUD-098), and no award is taken once it is fixed;
                            its link dot reads good while the peer's newest message says it
                            waits in a break or has finished, silence counts only mid-run),
                            createRaceReferee({ seat, now, send, since }): first over each
                            line on server time (a guest's `finish` claim, which carries
                            the time it crossed as `at`, still on the wire wins a near
                            tie; it goes again at once after a refused send and every
                            TUNING.online.race.claimResendMs until the line settles
                            (verdictWaitMs); the host answers a repeat with its verdict,
                            at most once per half a claimResendMs (AUD-147), and a guest that
                            knows the verdict claims nothing; the host answers a guest's pause
                            word with a resume at most once per half a heartbeatMs; the host takes its own line after
                            TUNING.online.race.firstGraceMs with no earlier claim), one
                            `first` per line; `ready` marks keyed by the level they start,
                            resent every readyResendMs; both ready and the host in its break
                            with the shop shut → the host's `go` with startAt = now +
                            countLeadMs + 3 × versus.countdownMs; a ready taken back more
                            than cancelMarginMs before GO calls the count off (`go` with
                            cancel: true; later taps do nothing); a side still in its break
                            that sees the other's pos running that level begins at once;
                            both `rematch` asks → the host's app calls the lobby's rematch
                            (a standing ask repeats every readyResendMs).
                            createFieldFit({ mine, theirs, heard, now, send, until })
                            (item 14, AUD-097): from the race's start to its GO each
                            side sends `width` (with `heard`: whether it has the other's) every
                            widthResendMs only until it hears the other's, then goes quiet and
                            answers only a width whose `heard` is false, at most one per
                            widthResendMs (AUD-143: a rewound race waiting for Ready sends
                            none; a width carried over a restart sets the field but does not
                            count as heard); the newest heard
                            replaces the presence width; agreedWidth of the two is
                            fieldW(); receive() is true when it moved; peer() the
                            newest heard; nothing is sent from GO on.
                            raceRoomItem (only the confirmed status 'playing' / 'finished'
                            reaches the lobby; a leave or abandoned room goes to the shared
                            pause instead, which ends the race with no winner, 2.2).
                            createRacePause({ seat, now, send, present, since, round })
                            (plan 39, 2.1): the shared pause. Either device's trigger
                            pauses both; both Ready and the host's resume count restart
                            both at one server ms; a disconnect never ends a race, only
                            the room's confirmed leave or abandon. createRaceReferee's
                            tick takes `held`: no count starts, a running one is called
                            off before GO, the grace and the verdict wait stand still.
                            The feed holds the ghost for it (2.2): hold(at) stands it at
                            `at` (or where the other side's first `pause` message says it
                            stopped), release(after) lets go at the first ghost message
                            stamped at or after `after`, heardT() is the newest ghost
                            message's server time, again() sends the run's end once more
                            (the other side came back and may have missed it).
                            pauseOverlay(state, { midRun }) (pure): the overlay's i18n keys
                            from the machine's state(): null while live or over,
                            { count: true } in the resume's 3-2-1, else title (this side's
                            link first, then the other's, then PAUSED), sub, each player's
                            row and the Ready button (null while this side's link is down,
                            and when no tap is needed: in a break or before GO).
                            raceReport / raceNetStats / createRaceReporter / reportLine (2.5): the
                            finish_match report and its results-panel line (the Tournament
                            paragraph, "Online reports").
                            createWakeLock(nav) (item 16): want(true) keeps the screen on
                            (one lock, asked again after a resume), want(false) lets go,
                            refused quietly where unsupported; held().
                            Knobs in TUNING.online.race and TUNING.online.pause (silenceMs,
                            heartbeatMs, leaveConfirmMs 4000: Leave's second tap).
                            2.3 (reload resume): createResumeStore (the record in
                            localStorage since 2.3b; blocked storage keeps nothing, never
                            throws), parseResume (whole or null, version RESUME_VERSION 2:
                            owner + beat, no older than
                            TUNING.online.resume.maxAgeMs), resumePlan(record, room), levelSnap
                            / startSnap (a level's start, sanitized / level 1's), rewindOnHeard
                            (the lower of the two level starts); the feed's and the referee's
                            floor(at) drops what the other side sent before its restart; the
                            pause machine's own reason `rewind`, cleared by its Ready.
                            2.3b (app restart, a second page): resumeOwner({ record, tab,
                            wall }) → 'mine' / 'live' (another owner beat within
                            online.resume.staleMs 5000) / 'free' (no beat, a beat ahead
                            of the clock, or stale) / null; the store gains owner(),
                            claim(), beat(), holder() and never writes over or clears
                            another page's live record (set → false); pageTab (this page's
                            id in sessionStorage, marked closed on pagehide so a duplicated
                            tab, which copies sessionStorage, takes a new one). Knobs
                            online.resume.beatMs 1000 and staleMs 5000.
                            tests/onlineRace.test.js, tests/onlinePause.test.js,
                            tests/onlineResume.test.js.
  leaderboard.js            Shared leaderboard, NO Phaser/DOM (plan 54, Stage 4: fetchAdventShare over advent_quality_share; plan 61 adds
                            clearRacePosts (drops an old race-post queue) and fetchRetractions; plan 34 adds
                            createStreakStore and STREAK_KINDS: flappyPoop.streaks,
                            the Singleplayer and Daily Dump day streaks, never
                            sent; merge folds in fetchPlayDays' days, 34.13):
                            submitPlan / submitPlans
                            (pure: what to post; up to two rows per player, best
                            off and best on the toilet, via save.js bestByToilet),
                            createSubmitStore (flappyPoop.leaderboard: last
                            confirmed submit per kind, { off, on }), submitScore /
                            fetchTop / fetchRank(id, toilet) over the Supabase
                            REST API with an injected fetch, apikey header only,
                            4 s abort, false / null on any failure, never throws
                            (submitScore: { ok } or { ok: false, reason: 'nameTaken'
                            | 'refused' | 'other' }, request's errors flag reading the
                            PostgREST message). checkNameAvailable (true / false /
                            null), mergePlayers, createMergeStore
                            (flappyPoop.merges: queued { keep, merge } pairs until
                            the server confirms), fetchPlayerName (the board's name
                            or null), createRenameStore (flappyPoop.rename: a rename
                            typed here), nameAction ('adopt' / 'keep'). Tournaments:
                            submitTournament ('ok' / 'keep' / 'rejected': only the
                            server's own bracket refusal drops one), fetchTournamentBoard,
                            createTournamentQueue (flappyPoop.tournaments, capped;
                            drains joined per storage, outcomes for the podium).
                            Both queues sit on createPostQueue. Daily Dump:
                            createDailyStore (flappyPoop.daily: this device's
                            attempt, read back for the same day and player;
                            release drops an unfinished 0-pipe record, spent is
                            final or pipes above 0; plan 48),
                            createDailyQueue (flappyPoop.dailyQueue, one entry per
                            player and day, outcome 'nameTaken' kept; addBetter, plan 17),
                            createAdventStore / createAdventQueue (flappyPoop.advent.<season>,
                            flappyPoop.adventQueue; the store's `seen` list with unseen() /
                            markSeen(), S14), submitAdventPiece, fetchAdventProgress,
                            adventQualityToFill, fillAdventQuality (RPC fill_advent_quality, plan 54),
                            fetchAdventBoard (RPC advent_board, the 🧩 tab; plan 73: rows carry points),
                            cleanAdventStats (the profile's player_stats.advent),
                            clearAdventStores (plan 17, Stage 2),
                            submitDailyScore ('ok' / 'keep' / 'rejected' /
                            'nameTaken'), fetchDailyBoard (rows with me and total).
                            Profiles (plan 08): createCareerStore (flappyPoop.career:
                            pending counters, one batch in flight resent until
                            confirmed, the server's totals per player id, unlocks and
                            claims), submitCounters ({ status: 'ok', totals } / 'keep'
                            / 'rejected'), claimAchievements ({ stored, closed } /
                            'rejected' / null), fetchPlayerStats({ id } or { name }:
                            the profile, { found: false }, or null).
                            Run summaries (plan 30): createRunQueue
                            (flappyPoop.runQueue: { playerId, row }, add / remove /
                            claim, pins), submitRuns ('ok' / 'rateLimited' /
                            'rejected' / 'offline'), waitsForRun; fetchTop({ playerId })
                            asks score_board, the table read as its fallback.
                            Pages (plan 28, 5.2): fetchTop, fetchDailyBoard,
                            fetchTournamentBoard and fetchEducationBoard take
                            opts.offset (p_offset only past page 1, so page 1 asks
                            as before; the table read's offset=); withOwnRows(rows,
                            ranks, name, limit, offset) splices only an own rank on
                            the page; boardPage(rows, { offset, limit }) splits a
                            ranked board's answer: the page's rows (the caller's only
                            on its own page), mine (the caller's row, wherever it
                            is: the footer), last (no page follows). Plan 35, 4.5:
                            opts.peek makes a fetcher ask limit + 1 (p_limit 26; the
                            server caps at 100); boardPage reads the row at place
                            offset + limit + 1 (ranks are row_number), drops it, and
                            calls the page last when none came back; 🏆 (no ranks) is
                            last when rawRows.length <= limit. 🌞 and 📚 keep their total.
                            The 📚 board (plan 21): createEduShareStore
                            (flappyPoop.eduShare: on, the round sharedAt, the name
                            last sent, what was sent, one batch in flight, and the
                            last round it sent into, kept so a round never starts
                            over (restart into it does nothing);
                            beginBatch(record, makeId) works out what is new, 50 runs
                            a batch), shareEducation ({ status: 'ok', sharedAt } /
                            'closed' / 'needsInvite' (plan 28; a code over 200
                            characters is refused here) / 'notAdult' / 'nameTaken' /
                            'rejected' / 'offline'; 0.18.0's client reads 'needs
                            invite' as offline), renameEducation, unshareEducation (true /
                            null), submitEducationGrades ('ok' / 'restart' with
                            sharedAt / 'notShared' / 'rejected' / 'keep'; an empty
                            batch is the round probe),
                            fetchEducationBoard; normalizeProfile keeps a cleaned
                            `education`. The tester pilot: enrolResearch (the phase
                            and since), submitResearchEvents(playerId, batch,
                            events, since) ('ok' / 'notEnrolled' / 'rejected'
                            / 'keep'), deleteResearch.
                            Writes go through the submit_score(), merge_players(),
                            submit_tournament(), submit_daily_score(),
                            submit_counters(), claim_achievements(), the 📚 board's
                            and the pilot's SQL functions.
                            Fully unit-tested with a fake fetch.
  trials.js                 💪 Trials (plan 33) rules, NO Phaser/DOM: rampAt, buildTrials / TRIALS (the seven
                            from TUNING.trials), trialById, trialSeed (FNV-1a), trialRunStart,
                            trialCourse (createCourse's gap and swing hooks), trialDiff (gap, spacing,
                            speed, gravity and flap per pair), gapFloor / reachableDy / stepReach (the
                            closed-form reach every gap stays inside), trialsOpen (the date gate),
                            trialsDevSwitch (?trials=open, a dev host only), levelsCleared,
                            trialsOpenCount, trialUnlocked, trialsUnlockedCount, clearedCount, trialRows, trialsFirstRow, trialProfileRows,
                            trialPlacesFrom, placeGlyph. Unit-tested (trials, levelDiff,
                            trialProfile).
  share.js                  Sharing a file, NO Phaser; navigator / document / URL
                            injected: shareMode ('share' when
                            canShare({ files }), else 'download'), shareFile
                            (navigator.share called synchronously inside the tap,
                            with the file and only the title / text given; AbortError
                            = cancelled, never a download; other errors and no share
                            sheet → <a download>; useSheet false always downloads;
                            never rejects; plan 28, 3.1b), shareScoreImage (the
                            game-over PNG with its title and text: shareFile).
  splash.js                 The loading splash (plan 01). Pure, Node-safe:
                            SPLASH_NOTES (id, kind 'feature' | 'hint', glyph, i18n
                            key, art { file, frames | crop } on the sprite cards;
                            features newest first), splashArtUrl (Boot's URL),
                            ringTarget / ringStep (the ring; `fast` = a cached load) /
                            ringCachedLoad (plan 35, 2.5), splashPool, nextNote (the
                            deck: unseen features first, every card once per cycle,
                            no repeat across a reshuffle, ids that left or joined
                            the pool handled), createBrowser (one load's history:
                            back / forward replay without drawing), swipeIntent,
                            createSplashStore (flappyPoop.splash, throw-guarded).
                            DOM, document / window injected: startSplash
                            (idempotent; the inline import or Boot, whichever is
                            first), setSplashProgress, splashReady(onContinue), skipWanted(storage)
                            (plan 35, 4.2: the skipSplash setting, read when Continue lights).
                            Fails open: an error removes the splash and starts the
                            game. tests/splash.test.js.
  streak.js                 Day streaks (plan 34), NO Phaser, no imports: dayNumber,
                            nextDayStreak (the same day or the day before changes
                            nothing, the next day adds one, a gap or a clock error
                            starts at 1 with the best kept), dayStreakNow (0 after
                            a missed day), cleanDayStreak, mergeDayStreak and
                            dayKeyOf (34.13: days played on any device folded into
                            a record; never lowers the best). The learning streak
                            (education.js) and the Singleplayer and Daily Dump
                            streaks (leaderboard.js's createStreakStore) use it.
  store.js                  createJsonStore(storage, key, clean) (plan 24), NO
                            Phaser, no imports: one JSON value in browser storage,
                            the pattern the education stores share (education.js,
                            research.js, leaderboard.js's share store). Storage that
                            can be read is the truth (another tab's Clear shows at
                            once); a missing key or broken entry reads as empty;
                            memory serves only when storage throws or is full, for
                            this page load. saved() (plan 28, 3.1a): whether the value
                            outlives this page load (false with no storage, after a
                            failed write, while reads throw, or on pageStorage(),
                            blocked storage's stand-in). While unsaved it still reads
                            storage; a value other than the one held at the failure is
                            another writer's and wins (AUD-087). tests/jsonStore.test.js.
  save.js                   Save codes, NO Phaser/DOM. checkNewName (the save
                            panel only): a new username is 4–16 code points (2+
                            with CJK), no whitespace, emoji or NAME_BLOCKED word;
                            the name already saved always passes (legacy names).
                            validateName (1–16, every other path) is unchanged;
                            the server's rules are unchanged too. loadLocal / saveLocal
                            (flappyPoop.save, schema 3: top entries { score,
                            toilet, level }; schema 1 numbers and schema 2 still
                            load at level 1; MAX_TOP = 6), recordScore(state,
                            score, { toilet, level }),
                            merge, mergeBoardBests (the board's rows into top),
                            topScores (the numbers; tests read it), formatScore ("🚽 41"),
                            profileLine, exportCode / importCode (HMAC-SHA256,
                            v1 payload {i, n, s, p, [l], [h], t}; p = optional toilet
                            flags; h = 'l' only for a left-handed player, handed
                            back as `hand` beside the state, never in SaveState;
                            via Web Crypto, else sha256.js where crypto.subtle is
                            missing, e.g. a plain-http LAN page; 16-byte tag,
                            base64url), PARSERS per wire version, SECRET constant
                            (permanent). Fully unit-tested.
  sha256.js                 sha256 / hmacSha256 in plain JS, NO imports: save.js's
                            signer when the page has no Web Crypto (browsers give
                            crypto.subtle only to https and localhost). Pinned by
                            FIPS / RFC 4231 vectors and parity with Node's HMAC.
  i18n.js                   en / zh-Hans string catalog, t(), initialLocale,
                            howToItems, pauseBannerText, metaFontSize, welcomeText,
                            levelBannerText(locale, level, levels) ("Tap to
                            continue" in every break since plan 26's A2),
                            eduProfileRows (your own profile's learning streaks and
                            highest level unlocked, plan 26 A2),
                            countText (a coin count beside the corn kernel: "12", or
                            ∞ for a test run's purse; locale-free), fillDaily (the {daily}
                            placeholder: the 🌞, or December's 🎅; plan 17), the countdown strings.
                            Player copy lives here (not in logic.js). See
                            TRANSLATION_NOTES.md.
  sound.js                  WebAudio synth blips + setMuted/isMuted/attachGame.
                            setMuted also sets game.sound.mute (the MP3 samples).
                            unlock() must run from a user gesture: create,
                            silent-prime, resume() the AudioContext, and
                            game.sound.unlock(). Blips wait until running.
  input/
    pad.js                  bindPad(scene, onAction, t): Phaser Gamepad plugin →
                            pad actions. Edge-triggered 'down' (holding A flaps
                            once), RT threshold lowered on connect, sticks polled
                            on the scene update with key-repeat, a console warning
                            on a non-standard mapping; every action is handed on with
                            the pad's index (a match routes A / RT to the half that
                            claimed that pad); returns padDown(index, padIndex) /
                            padNav(dir, padIndex) shims for the smoke driver. Only
                            Play binds (P1 in a match; P2 never).
  ui/
    errorCard.js            The error card (plan 35, 1.1), a DOM panel (panelFrameCss): main.js
                            installs it as __flappyBoot's handler. Mid-run it pauses the run and
                            offers Reload or Keep playing (errorCardContext: 'run', 'daily' where
                            Reload would end today's attempt, 'menu' shows at once). An unhandled
                            rejection shows it only when the frame loop has stopped (loopStalled).
                            tests/errorCard.test.js.
    focus.js                createFocus(scene, t, { items, scrolled, onVertical }):
                            (an item's optional rect() is its resting place, walked
                            and drawn in place of obj's live bounds: a tray button
                            mid-slide, plan 28, 4.3)
                            the controller focus ring, a pulsing pink rounded
                            outline (Graphics, depth 1000) around one item of a
                            scene over a faint white fill (focus.fillAlpha) that
                            is moved in the display list to sit directly under
                            the focused object (same depth; a box item: just
                            under createButton's depth; a Zone: no fill), so the
                            button's art draws over it; a nav press moves to the
                            nearest visible item in that direction (focusNearest)
                            and falls back to the list order (focusStep, wrapping)
                            when nothing lies that way; the ring rings one item of a
                            scene; items are { id, obj | box, activate, visible?,
                            scrolled? }, pressable(id, obj) wraps a Game Object
                            whose own pointerdown is the press. Shows only in
                            controller mode (registry padMode: set by a pad press,
                            cleared by the scene's next pointerdown), so touch and
                            mouse never see it. scrolled items are ringed by a
                            second Graphics the scroll camera alone renders.
    finish.js               createFinishTexture(): black / white checkered
                            canvas texture for the finish line.
    pipeShade.js            createLightTexture(): a lighter copy of a texture
                            (white laid over its own pixels): 'pipe-moving', the
                            moving pairs' pink.
    levelBar.js             createLevelBar(): a dark-brown track with a thin dark
                            outline (barTrackColor, barOutlineColor / Px), the fill in
                            the level's own colour (setColor; Play.refreshLevelBar
                            passes levelColor raw, no white blended in: plan 28, 4.4)
                            tweened one step per pipe (levelProgress), LV n label (the
                            level's colour on the track, white on the fill), 🏁;
                            geometry from levelBarLayout(). setRival(marker) /
                            rival(): the other player's marker in a match (a small
                            faded poop at rivalMarker's share; gold at the 🏁 a level
                            ahead, grey at the start behind).
    perfMeter.js            The frame meter, debug only (?perf / ?perf=var, perfMode):
                            a DOM <pre> over the canvas (no texture upload, survives
                            Play's restarts) redrawn every perf.refreshMs from
                            createFrameStats / perfLines (logic.js): the display's
                            period (median raw delta), script ms, and per run
                            (perfRunStart at launch) long frames blamed on the
                            previous frame's PERF_TAGS (perfMark: pipe, spawn,
                            pickup, daily), the worst frame and the share of frames
                            whose physics stepped 0 or 2+ times (perfSteps from
                            Play.update). Also globalThis.__flappyPerf.
    glow.js                 createGlow(): white radial-gradient canvas texture
                            (solid core, outer glowFadeFrac fading to 0, from
                            glowStops) as an Image behind the poop; tinted for
                            the rainbow, alpha / scale tweened by Play.
                            createRectGlow(): rounded-rect halo (canvas shadow
                            with the box cut out) for the home user button's "Sign in" prompt.
    helpCard.js             The (?) button and its card (plan 17, 1b.2e, 1c.7): helpButton(scene, x, y, onTap),
                            helpCard(scene, text, onClose, { title, titleColor, icon, tutorial }), a rounded panel over a dimmed window with its own ✕
                            (plan 54, Stage 4: an optional bold title in a color, with icon(x, y)'s object at its left);
                            used by the Daily window and the Advent book (its (?) and tap-a-piece cards).
                            `tutorial: { locale, slug }` (plan 80) adds a link to that README tutorial under the text.
    snowfall.js             Snow (plan 17): createSnowfall(scene, area, snow, rng) (36 white dots drifting down,
                            `TUNING.advent.snow`; { setVisible, destroy }; null under prefers-reduced-motion,
                            prefersReducedMotion), makeFlakes, stepFlakes (pure; optional rng: a recycled flake re-enters at a fresh x, plan 57). One renderer for the home screen and
                            every run in December, and for the storms (setAir, setStorm: a denser second pool, wind, swirls, a fart's streaks).
    tray.js                 Phaser wrapper around trayLayout: leaderboard (🏆) /
                            mute / settings bottom-right, pause directly above the
                            cog, plus bottom-left info, language (🌐), feedback (💬).
                            Chrome taps use trayHit() in Play/Over, not GameObject
                            pointer handlers. Returns buttons (id → circle) for the
                            focus ring, and setRowShown / rowShown (plan 28, 4.3): the
                            bottom row slides down off the field (trayRowSlideMs) and
                            back; ⏸ stays; restBounds(id) gives a button's resting
                            rect (the ring's rect()). Play.syncChrome drives it every
                            frame, on pausePlay / resumePlay and before each tap, pad
                            action and ring move (frames may lag), by logic.js's
                            chromeShown: the
                            row on the home screen, in a pause, in a level break and
                            at game over, down while flying (the launch, a respawn, a
                            match's countdown and race); a tap where it was flaps.
                            The ready screen's ? keeps its box (readyLayout.howto,
                            with the 🌞 on its row, below the progress bar by
                            readyTopRowGapPx) and also shows in a pause and a level
                            break (depth 30, above the shade), never under a quiz or
                            at game over, never in a match. Over's tray slides in.
    shareCard.js            The share image, NO Phaser: drawShareCard(ctx, layout,
                            data, images) paints the 1080x1350 card with Canvas 2D
                            (dark fill, pink frame, GAME OVER or the gold win line,
                            the happy poop in a tan level-1 frame, score · level,
                            fiber / probiotic / postbiotic over bacteria / bean /
                            mystery-icon, the pipe cap ×n, the Play: link);
                            renderShareCard() draws it on a fresh canvas and
                            resolves canvas.toBlob's PNG or null (never rejects).
    button.js               createButton(): Graphics rounded rect + centred text
                            for the ready-screen boxes from readyLayout. No pointer
                            handlers; Play resolves taps with readyHit(). pulse(on)
                            breathes the label around its fitted scale (the ? and
                            the user button while their prompts are due).
                            labelScale() for the smoke. `icon` ({ key, frame, px }):
                            an image left of the label, the pair centred (the shop
                            pill's corn kernel); iconShown for the smoke.
    coinText.js             createCoinText(scene, x, y, style, { align, px, depth }):
                            text, the corn kernel ('coin', frame 0), text, on one
                            line anchored left, centre or right; set(before, after),
                            setIcon(on), setAlpha, width, destroy. The shop's purse
                            line and prices ("Bag full" with no kernel).
    countLine.js            createCountLine(scene, x, y, { style, px, sep, glyph,
                            depth, maxWidth }): education's three card counts on one
                            line, new / missed / review in COUNT_COLORS (blue,
                            red, green), an optional leading glyph, shrunk to
                            maxWidth; set(counts, underline) underlines one count
                            in its colour. The 📚 pill ("📚 5 · 2 · 8") and the quiz
                            card ("5 + 2 + 8").
    toggle.js               createToggle(scene, box, { on, glyph, glyphLeft, icon }): the toilet switch
                            (pill track, knob tween, 🚽 alpha) from readyLayout().toilet,
                            with glyph 👥 the two-player switch from
                            readyLayout().versus, and with glyphLeft 👈 / glyph 👉
                            Settings' hand row (the off-side glyph lit) from
                            settingsLayout().hand; setOn(). No pointer handlers.
    overlayStack.js         The overlay stack: OVERLAY_SCENES (chromeIntent id →
                            scene key; 'trials' joined at plan 33), activeOverlays() bottom to top by scene
                            order, isTopOverlay() (every overlay's Esc / ✕ / close()
                            guard, so one Esc closes only the top panel),
                            hasOverlayUnder(), and openChangelog() for the version
                            lines. Play.chromeArgs and padTop read the top from it.
    infoCard.js             createInfoCard(scene, { x, y, width }, { ownCamera, depth,
                            onShow, onHide }): the explanation card (a dim, an emoji or
                            a texture, a title, lines, ✕; a release anywhere closes
                            it). The profile puts it on its own camera above its
                            scroll band; Over at a depth above the ring.
    scrollView.js           createScrollView(): second camera clipped to a panel
                            interior, drag / wheel via clampScroll(), thumb, link()
                            that fires on pointerup only when moved < 12 px; offset,
                            scrollBy, scrollTo and addScrolled for the focus ring;
                            ignore(objs) and setEnabled(on) for a layer above the band;
                            setContentBottom(y) moves the content's end (About's credits list).
                            Used by HowTo, About, Changelog, Leaderboard, Over and Stats.
    tabs.js                 createTabs(scene, box, { glyphs, index }): the
                            leaderboard's 🏆 · 🌞 · 🏅 row (a track, a pill that
                            slides behind the chosen glyph); nearestTab(x, xs) picks
                            the tab under a tap. Purely visual, like createToggle.
    pager.js                createPager(scene, { x, y, gap, width, height, onTurn }):
                            a board's ‹ 26-50 › row (plan 28, 5.2), two rounded
                            arrows over zones (the tap boxes and the ring's 'prev' /
                            'next'), set({ prev, next, label }) greys an arrow, which
                            then ignores taps and A; pageRangeText(offset, count,
                            limit) is the label ("26-50", a short last page "51-60").
    tournamentPanel.js      Plain DOM panel over Versus (or over Play: its versus()
                            lookup returns the Versus scene only while it runs,
                            game.scene.isActive('Versus'), as Phaser keeps a stopped
                            scene's object; over Play, ✕ / Esc only close it; there the 🌐 view is forced
                            on, over Play's 👥 start where two halves do not fit),
                            every two-player session's front door: lobby (count, Paste code / Guest / Use my
                            player rows, a guest's Save and code card, ?, Start), seeding (until the first race:
                            pairs, ⠿ drag, ↑ / ↓, 🎲, Play, Abandon), bracket
                            (results, next match, Play, Abandon on two taps), peek
                            (read-only, from a level break's 🏅 pill), podium (New
                            tournament, Home), help. State in the registry
                            'tournament'; races start through Versus.restartWith;
                            results arrive on 'tournament-race' ({ then }: 'next'
                            races on, else the panel). tournamentPadAction walks its
                            buttons for a controller. ROUND_KEYS names the rounds.
                            4.2: loadInvites (invite_list on entering 🌐, on Friends and when the
                            topic joins again, then net.openTopic), onUserItem, sendInvite,
                            acceptInvite, declineInvite; closeTopic at the race hand-off.
                            T4-review: stopOnline closes the topic at once (AUD-127) and the transport
                            through the window's lease (startOnline takes it; the hand-off clears it);
                            sendInvite and acceptInvite draw Connecting after the call starts (AUD-124);
                            the home's badge tick reads invite_list again when topicState() is 'none'
                            (AUD-130); none is read while a resume record is rejoined, and rejoinRace
                            reads it when the race is over (AUD-131); a ?join= code is joined once a
                            stale race is found over, dropped if it could not be reached or another
                            window still races (AUD-128).
                            4.3: openTournamentPanel's `join` option (a share link's code) is kept
                            through the sign-in, a name chosen first and a Retry, and joined once
                            linked (joinFromLink); Share without a share sheet copies its text
                            ('onlineLinkCopied'). shareCode calls share() and writeText inside the
                            tap; with neither (a page that is not a secure context, such as a phone
                            on the Mac's LAN address) copyInTap copies through a hidden textarea and
                            execCommand('copy'), and with no way to copy the text itself shows on the
                            status line (Michael's phone check, 22 Nov: the buttons did nothing there).
                            The 🌐 view (plan 39, 1.6c): mounts onlineAccountViews and
                            onlineLobbyViews, pre-warms the transport on entering,
                            polls the lobby, leaves the room and closes online play on
                            every exit; ✕ in an online view goes back to the online home;
                            the keypad takes typed digits and a paste. 2.3: startLobby
                            reads the resume record, makes the lobby with `resume`
                            and calls lobby.rejoin(record) (status "Rejoining your
                            race…"); the record waits through the sign-in and link
                            screens; the panel hands every race the store. 2.3b: mine
                            or free → claim() first, then rejoin; live (another page
                            has the race) → no rejoin, no leave, lobby.notice(
                            'onlineRaceElsewhere') and one lookAgain after staleMs
                            (ctx.timers, cleared by stopOnline) that claims and rejoins
                            if the lobby is still idle; raceMemory().get() hides
                            item 46's code while the record is live, so a Create or
                            Join there never leaves the other page's race.
                            3.3: the online home gains 🤝 Friends (onlineFriendsViews); once linked, and
                            after pairing (onPaired, only with 🌐 on, 3.6), Play.onlineStatusBeat() starts; leaving online
                            mode stops it (online_beat(false)) unless the race took over (o.handed);
                            stopOnline stops ctx.play.onlineStatusBeatRef, a beat that exists (AUD-122), and builds none.
                            T3-review: a link answering after 🌐 was switched off starts nothing (AUD-113);
                            a window showing the race another page runs does not beat (that page does: one
                            device, one row), and starts when lookAgain claims the race (AUD-114).
                            The only caller of the beat's start() in src/ (tests/onlineFriends.test.js guards it).
                            tests/onlinePanel.test.js.
    panelFrame.js           The frame every DOM window shares (plan 28, 4.1):
                            panelFrameCss(id, { width }) gives the backdrop (fixed
                            over the page, padded by the screen's safe area,
                            max(16px, env(safe-area-inset-*)), as the splash) and
                            the card's size (min(92vw, width), never past the
                            padded box: it scrolls inside; never in vh, which an
                            iPhone Home Screen app counts over the whole screen, so
                            a 90vh card ran its ✕ under the clock). eduIntroPanel,
                            eduDataPanel, savePanel and tournamentPanel put it first
                            in their CSS.
    onlineAccountViews.js   Online race (🌐, plan 39, 1.6a) the sign-in side's screens
                            (Preview B): name claim, linking, devices, pairing code,
                            pair, errors. Plain DOM over onlineAccount.js's results;
                            tournamentPanel's 🌐 view mounts them (1.6c). keypad(): the code
                            boxes keep one height empty or typed, so the keys never move on
                            the first digit (item 70, N9); a press redraws the keypad, so the
                            pressed key carries `hit` (light pink) for KEY_FLASH_MS (150 ms)
                            after it (st.hit; item 70, N10).
                            tests/onlineAccountViews.test.js.
    onlineLobbyViews.js     Online race (🌐, plan 39, 1.6c) the lobby's screens (Preview A):
                            home, Connecting, host code with countdown and Share / Copy,
                            asked, keypad, knock, ready. Plain DOM over onlineLobby's
                            state. On a dev host ui.project ('live' / 'test', from
                            Play.onlineProjectName(), null on the real site) adds
                            onlineDevOnLive / onlineDevOnTest to the no-room error.
                            Both ready shows onlineStarting (the panel's onBothReady starts
                            the race, 1.7a). 4.2: the host's invite line ("Waiting for <name>
                            to answer", m:ss) with Resend after a no or the two minutes. 4.3:
                            Share sends joinLink(code) alone, no line before it (item 70, N1);
                            Copy copies the code alone. The 🌐 row locked on (a screen too
                            narrow to split) reads onlineSwitchOnSub, with no line saying why
                            (item 70, N4). The home ends with a yellow onlineBetaNote
                            (#tour-beta, `note warn`: online is new, 💬 reports a bug; 24 Nov);
                            `.note + .share` spaces the safety note off Recent races | Devices.
                            tests/onlineLobbyViews.test.js.
    onlineFriendsViews.js   Online race (🌐, plan 39, 3.3, Preview G) the 🤝 Friends button
                            with its badge (requests waiting; online mode only) and the
                            Friends screen: requests (Accept | Decline), friends with a
                            dot and a word, requests sent (Take back), Recent opponents
                            (only a ⋯), Blocked (Unblock); a row's ⋯ holds Remove, Block
                            and, on an opponent, Add friend; Remove and Block ask twice.
                            3.6: tournamentPanel's accountUi() has mark(), a guard taken when a call goes
                            out (same online object, still on, no help/peek view, same screen key
                            `${st.view}|${lobby screen}`); openFriends, run(), openDevices, openRaces
                            and onPair draw only while it holds; openFriends returns true when it drew;
                            a refused Friends action reads the lists again before its error line (AUD-116).
                            pollFriends and refreshBadge are the panel's timers' reads.
                            4.2: Invite on a 🟢 friend's row; a friend who invited you comes
                            first with their ✉️ (a ring of the time left and m:ss, redrawn in place
                            once a second by inviteTick) and ✕ to turn it down; a row wraps its
                            buttons under the name (`.slot.fr`) when the name does not fit, so a
                            long name never clips the time; ✉️ n beside the 🤝 Friends button.
                            Plan 74 (4.1, D13 (a)): the screen's top is My friend code (Get my
                            code; then the code large, its minutes left redrawn by codeTick,
                            Copy through the panel's ui.copy and New code) and Add by code ▾
                            (the pairing keypad; Add redeems). A refusal is a line beside what
                            was tapped (st.codeErr; the redeem's while the same digits are
                            typed), not the status line under the keypad. While a code is live
                            pollFriends reads friend_list whole (no push tells the owner).
                            Plain DOM over onlineFriends and onlineInvites.
                            tests/onlineFriendsPanel.test.js, tests/onlineInvitesPanel.test.js.
    savePanel.js            Plain DOM panel over the canvas (plan 44: one 420 px card).
                            Signed out: the title, an intro line, Sign in (save-have-btn)
                            and Create user (save-new-btn), each opening its own screen
                            with ‹ Back (save-back). Sign in: the paste field, a preview
                            card parsed from the code alone, the guest line, Sign in
                            (save-load-btn); a guest's progress joins the code's player
                            via Play.queueMerge. Create user: the username field and
                            button, then the code popup (save-explain, Copy code, Got it).
                            Signed in: the name and best, 👤 Profile and 📚, the code with
                            Copy, the username (a rename, saved on blur), Sign out
                            (save-clear-btn) and Merge players…, and a (?) button
                            (save-help-btn) for "What's on this page". Sign out: an inline
                            confirm with the code, Clear's notes (cards, 📚 sharing, pilot
                            consent, an older notice's, 🌐) and Cancel, then Play.signOut.
                            Merge players…: both cards, a tap picks the one that stays (this
                            device by default); this device kept → merge_players(device,
                            code) + noteRename + Play.forgetBoardCache; the code kept → the
                            old Load; this player's own code → "That's already you."
                            Sign out and Merge steps hide the rest of the dashboard.
                            claimName asks the board once per name (blur and Create user
                            share the promise; the button is never disabled, a disabled
                            button would swallow the phone tap that blurred the field):
                            taken → refused with the Sign in steps, unknown → saved with
                            the offline note. The fields are type="search" with
                            autocomplete="off" and the password-manager opt-outs
                            (NO_AUTOFILL). A 📚 Education data button beside Profile,
                            shown only while education mode is available (refreshClear:
                            Play.educationAvailable()), closes this panel and opens
                            ui/eduDataPanel.js; closing 👤 Profile (Play.openStats(target,
                            { onClose })) or 📚 Education data (openEduData({ onClose }))
                            from here opens the dashboard again. Opened by the ready
                            screen's user button without focusName; the Daily Dump's and
                            the profile's Create user buttons pass { focusName: true } and
                            land on the Create user screen with the caret in the field.
                            Disables game.input.keyboard while open so typing does not
                            flap. The test-mode word in the username field toggles
                            Play.setTestMode instead of renaming; blur never stores it.
                            Copy calls clipboard.writeText inside the tap handler (iOS);
                            falls back to selecting the field.
                            tests/savePanelStates.test.js (the states, Sign in, Sign out),
                            tests/savePanelMerge.test.js (Merge players…).
    eduIntroPanel.js        The 📚 popup (plan 26): plain DOM, built like
                            eduDataPanel.js; opened at every start from the ready
                            screen with 📚 on (plan 26 A2: Play.launch). The beta
                            note, how the mode works, the player's cards, the start
                            level (◀ LV n ▶; none in test mode), the new-card
                            order with a line for the pressed one (ORDERS), new
                            cards per level (3 / 5 / All, PER_LEVEL, with its line;
                            plan 28, Stage 3b), the daily cap while it is a number,
                            the data line (eduIntroDevice, then
                            eduIntroKeep: the browser can erase the cards, so add the
                            game to the Home Screen and back up; plan 28, 3.1b; no
                            space between them in zh-Hans) with a link to 📚
                            Education data, Close | Play. Clicks wait retryLockoutMs after it
                            opens (canRestart); its keys (onKey on logic.js's
                            eduIntroKey: Enter presses Play from the card, repeats
                            and a key held from before swallowed); focus on the
                            card, and on a button kept across a redraw (AUD-026).
                            A controller ring over its buttons
                            (eduIntroPadAction), Esc / B close; Play's shutdown
                            closes it.
    eduDataPanel.js         Plain DOM panel (plan 21, Stage 3b), built like
                            savePanel.js, from the user panel's 📚 Education data
                            button, the 📚 board's footer or the profile's row: the
                            one place a player chooses what of their education
                            record leaves the device. First, for everyone (plan 28,
                            3.1b): 💾 Back up your cards (#edu-backup-*: the card
                            count; Back up my cards, shareFile inside the tap, the
                            share sheet on a coarse pointer, else a download, waiting
                            while a sheet is open; Copy as text, to the clipboard or
                            into the box; Restore from a file (#edu-restore-input,
                            1 MB at most, reset after each pick) or pasted text
                            (#edu-restore-text, no autocorrect; a keystroke moves
                            only its button), through Play.restoreEducation, only
                            while Play.canRestoreEducation (the home screen, no
                            match), else disabled with eduRestoreGoHome; its own
                            status line; a share, copy or file read that ends after
                            the panel closed is dropped (one session per opening)). By invitation (plan 28): the
                            invite note and one "Invite code" field (#edu-invite-code,
                            filled by an invite link: openEduDataPanel's invite) above
                            both parts, which show once invited or a code is typed.
                            An "I am 18 or older" box
                            (unticked on every open, needed to share or join), Share
                            my grades (Play.startEduShare / stopEduShare; each
                            refusal its own line) and 🔬 Tester data: the notice's
                            link and Join (shown unless joined under the current
                            notice), and Withdraw and delete my data,
                            shown whenever the device holds a consent, an older
                            notice's included (the state line then reads
                            eduPilotStale): Play.joinResearch / leaveResearch /
                            researchConsent. Keyboard off and the pad ignored while
                            open (padIntent's savePanelOpen); the card takes focus
                            on open (tabindex -1), so Esc closes it with no click
                            first. openEduDataPanel({ game, play, locale, onClose }),
                            closeEduDataPanel, isEduDataPanelOpen. onClose(changed)
                            lets the board and the profile reload when sharing
                            changed.
  scenes/
    Boot.js                 preload() gameplay PNGs (mystery.png as a 192 px
                            spritesheet; coin.png as a 106 px one) + the sfx MP3s every run
                            needs (coin, coin-spend, shop, fart / fart-accelerate /
                            level-up); book-open / book-flip / book-close, sparkle,
                            bubble-pop and flush are not loaded here but by Play.loadLazyAudio
                            (plan 35, 2.3); create() makes the global
                            'mystery-spin' (mystery.frameMs) and 'coin-spin' (coin.frameMs)
                            anims, then hands splashReady() the start of Play: Play
                            starts on the splash's Continue. The loader's progress
                            fills the splash's ring.
    Play.js                 State machine: 'ready' -> 'playing' -> 'paused'/'dead'
                            (loadLazyAudio, once per create() on the scene's first 'render':
                            loads the six sounds Boot skips that are still missing, with
                            this.load.start(), one load at a time across Play and PlayB via
                            the registry's 'lazyAudio', cleared on the loader's complete or
                            the scene's shutdown; every use checks cache.audio.exists, so
                            playSample falls back to its synth and the flush is guarded in
                            Versus and OnlineRace; tests/lazyAudio.test.js)
                            (December, plan 17: this.skin = seasonalSkin(dailyDay(registry)), poopStockKey
                            (the state; setPoopTexture shows its twin), the fart clock, itemTexture / skinItem,
                            addSnowCap / placeSnowCaps, reapplySkin on the game's 'advent-art' event,
                            refreshSeasonHome (countdown, Bowelidays image, snowfall), pickVisitSanta,
                            dailyGlyph, refreshSeason (a Pretend date stepped); see "Christmas")
                            (+ 'respawn' in a match, between a crash and its restart,
                            and in an education run, from a crash through its revive
                            quiz).
                            The constructor takes the scene key ('Play'; 'PlayB' is
                            the second instance for a match's right half); init(data)
                            reads { player, match, fieldW, fieldX } (nothing in
                            single player). create() starts with applyFieldSize()
                            (setGameSize to fieldWidth(window) if it changed; a
                            match half skips it and sets its camera viewport to its
                            strip instead), then W = this.fieldW (the canvas, or
                            the half's strip: the only this.scale.width read outside
                            the fit, tests/scenes.test.js), this.col = uiColumn(W),
                            this.poopX = poopX(W): the world (background rect + tileSprites
                            at tile scale minWidth / texture width, pipe / item /
                            bean / finish spawns at W, pause shade, banners) uses
                            W; the chrome (tray, level bar, ready boxes, test
                            badge, bean HUD, probiotic HUD's right edge) uses col.
                            onFieldResize() sets fieldResizeWanted and autoPauses
                            a running run; update() restarts the scene once
                            canRefitField() (ready, not launching, no overlay /
                            Over / save panel).
                            prefillPipes() (start, endLevelBreak, endPower; a
                            no-op while finishSpawned: a fart cut at the line
                            leaves the break's own pre-fill to fill the next
                            level) spawns prefillPairs' pairs through spawnPipePair(shift) /
                            spawnBandItem(kind, stillY, shift) (shift = px left of
                            the edge spawn), stops at levelEnd, and sets
                            distanceSinceSpawn so the cadence resumes one spacing
                            after the last pair; skipToFinish passes the same
                            shift to spawnFinishLine(shift). On a wide field
                            prefillPipes tags the new objects (data 'sweep' =
                            { baseX }, alpha 0, velocity 0, x += o0 = edge − first
                            pair) and sets this.sweep; update() drives x = baseX −
                            scrolled + dx and alpha from sweepOffset until done →
                            endSweep() (snap to baseX − scrolled, alpha 1, untag,
                            applyScroll). applyScroll skips tagged objects;
                            activatePower, skipToFinish and endRun call endSweep()
                            first.
                            Never read GAME_WIDTH in a scene (tests/scenes.test.js).
                            Spawns pipes and items, tray, auto-pause, haptics, dies,
                            then launches Over as an overlay scene. Tray / keyboard
                            go through chromeIntent. The top overlay is the one
                            launched or brought to top last (ui/overlayStack.js).
                            Opening Settings, About, HowTo, Changelog, Language,
                            Feedback, or Leaderboard while playing pauses;
                            closing them does not resume. Unpause applies
                            resumeFlapVelocity (resumeFlapScale × a flap, 0.5) as
                            a recovery bounce, none during a fart. Pause banner is two centered lines
                            from i18n. Locale via getLocale / applyLocale. Holds the
                            SaveState (loadLocal on create, seeded once from the
                            legacy best); die() records the score (endRun) and
                            launches Over (showOver). Ready screen (readyLayout: a round "?" in the
                            top-right (howto; under a pulsing createGlow halo while
                            howToPromptDue(settings, LAST_UPDATED), i.e. until this
                            build is acknowledged by opening How to play or dying),
                            title, poop spot wearing poop-speech.png's "TAP TO
                            FLAP!" bubble, toilet toggle, and the user button
                            (profileButtonText(): "Sign in" under a pulsing
                            createRectGlow halo until a name is set, then "name ·
                            best"; either way it opens the save panel, on the name
                            field while unnamed); any other tap starts); launch() swaps to the
                            plain poop frame and slides it to poopX over
                            launchSlideMs (700), or againSlideMs (350) on Over's
                            Play again (launch({ solo }); plan 35, 4.1), then
                            start(); extra taps during the
                            slide are ignored (launching flag). Toilet mode:
                            this.toilet from the registry (session-only), toggle
                            under tap to flap, 🚽 HUD left of the score while
                            playing, passed to recordScore and Over. Score popups
                            (scorePopup() in logic.js, TUNING.popup), two reused
                            texts: showPipePopup(mult) is the quick white "+1"
                            ("+2" under a postbiotic) on every pair, restarted by
                            the next pipe; showScorePopup(kind, mult) fades "+3" /
                            "−3" after fiber or an unshielded bacteria hit. The
                            ones showing stack oldest first on popup.rowY
                            (popupOrder + popupSlots(); enqueuePopup puts a new or
                            restarted one underneath, dequeuePopup on fade-out and
                            layoutPopups slide the rest up over popup.shiftMs).
                            Postbiotic: refreshProbioticHud swaps probioticIcon to
                            the 'postbiotic' texture (the icon sits in the
                            probioticHud container, which setProbioticPulse
                            breathes on hudProbioticPulse while the count runs;
                            paused with the run, scale 1 once spent) and setMultiplierBadge() shows
                            the "×2" at multiplierLayout() (TUNING.postbiotic) in
                            two layers: multGlow (text shadow + padding, alpha
                            pulse) under the crisp, shadowless multText, which
                            follows its scale. collectItem counts postbiotic starts
                            (applyFiber() true) in this.collected.postbiotic. All
                            popup / badge tweens pause with the run. Beans: group
                            spawned in spawnPipePair (rollBean with beanSpawned for
                            the one-per-run guarantee, halfway to the next pair), bobbed in update() from per-bean elapsed ms;
                            moving pairs: the top pipe carries { move, elapsed, mate, gapH }
                            from rollPipeMove and update() places both columns (gapBobY),
                            frozen while paused;
                            collectBean → effects.addBean (up to maxBeans; holdingBean
                            = bag full or farting); setCharged() alternates
                            stink frames through refreshPoopLook() + pulses this.glow
                            and the bean button in the tray centre slot
                            (beanButtonLayout with beanButtonOpts(): the
                            settings' hand puts it by a thumb on a wide field,
                            a match half keeps the centre; applyHand() re-places
                            it, getHand / setHand serve Settings and the save
                            panel; same period). refreshPoopLook()
                            (poopFrame: charged, stinkFrame, body vy) also runs
                            every playing frame outside a fart, so a drop at
                            fallLookVy or faster wears poop-falling (or
                            poop-stink-falling1/2 while charged) until the next
                            flap; tickScared (same frames) holds the near-miss face
                            (poop-scared, or poop-stink-scared1/2 while charged) for
                            scaredHoldMs after a pipe's body comes within
                            scaredNearPx of the hitbox, never while the poop cannot
                            be hurt (grace, test Invincible);
                            startLevelBreak, win() and a respawn zero scaredMs and
                            call it once so the
                            break glide / the win never keep the scared face;
                            die's poop-dead and the fart frame are untouched;
                            applyRainbow() each frame recolours glow + button disc
                            with superBeans held and makes the glow a rainbow halo
                            during a super fart (poop art never tinted); a
                            tap on the poop (poopTapHit) or the button
                            (beanButtonHit) calls activatePower(): fart texture,
                            alpha tween, fart_accelerate clip, effects.activatePower
                            (fartDuration: the clip with superBeans held for
                            superPipes, else beans.normalPowerMs for powerPipes,
                            the clip faded by fartVolumeFrac and cut in endPower /
                            stopFartSound → fartPeak), scrollMul from fartMul() each
                            frame via applyScroll(); fartFloat() drives y + angle
                            (glide to mid-height, then the wave with ±waveTiltDeg;
                            gravity off, doFlap ignored); collectItem ignores items
                            while farting; spawnHeldByFart() stops pipe
                            spawning once fartRemainingDistance() < pipeClearDistance()
                            so the screen is clear at the end; endPower() restores
                            gravity and spawns the next pair at the right edge with
                            its gap at mid-screen (centreNextGap → centredGapY),
                            graceLeftMs blocks die(). Pipes spawn by scrolled distance (pipeSpacing(level),
                            px), not a timer. Items: level 1 is scripted
                            (tutorialSpawn / levels.tutorial pair → kind map:
                            probiotic 3, fiber 4 and 7, bean 9, nothing else, no
                            bacteria); from level 2 rollItem per pair, bacteria
                            only once hazardsAllowed(pipesSpawned) (level 2 pair 5);
                            fiber → spawnBandItem (halfway to the next pair,
                            bobY on items.fiberPeriodMs, yields to a bean rolled
                            for the same pair). Below items.bandMoveFromLevel
                            fiber and beans hold still at bandMidY of this gap
                            and the next one, which is pre-rolled into
                            this.nextGapY (cleared wherever centreNextGap is
                            set); probiotic / bacteria →
                            spawnGapItem (depth −1 under the pipes; from
                            items.moveFromLevel they sweep the gap with gapBobY /
                            gapBobAmplitude). Mystery boxes take the band spot like
                            fiber: the guaranteed first box rides after
                            this.mysteryPair (scriptedMysteryPair in start(), one of
                            level 3's first four pairs; it owns that spot, no bean);
                            after it rollItem gets { mystery:
                            mysteryRolls(pipesSpawned, mysteryPair) }. Boxes hold
                            still at bandMidY before mystery.moveFromLevel (4) and
                            bob on mystery.periodMs from it (mysteryMoves). Every box plays
                            'mystery-spin'; setBoxSpin pauses / resumes it with the
                            run. collectItem → openMystery(resolveMystery(
                            rollMystery(rng))): fiber and probiotic reuse
                            eatFiber / takeProbiotic (shared with the plain
                            pickups), postbiotic = effects.applyPostbiotic,
                            beans = addBean × MYSTERY_BEANS, skip = skipToFinish
                            (skipPairs × pipePoints at the multiplier, pipes /
                            items / beans ahead of the poop destroyed, the rest
                            marked passed, pipesPassed = pipesSpawned = levelEnd,
                            spawnFinishLine, gold flash and "+N"); revealMystery
                            then raises the drawn icon (🏁 for a skip, "×3"
                            beside the bean) out of the box over mystery.revealMs.
                            openMystery takes the draw directly so the smoke can
                            force one. this.collected counts pickups for Over's
                            summary rows (a box's reward also counts as its own
                            kind). Spawn slots: at levelEnd(level)
                            pairs the slot is the finish line (spawnFinishLine),
                            then nothing until the break ends unless a fart runs;
                            onFinishCrossed → win() on the final level (endRun():
                            state 'dead', score recorded; showOver(won)), else
                            startLevelBreak (pausePlay with
                            levelBreak, setPauseBanner shows levelTitle/levelHint,
                            breakGlide + breakBob, fadeBackground), cutting a
                            running fart first (cancelPower + endPower);
                            resumePlay → endLevelBreak (applyLevel, grace,
                            centreNextGap). Background = bgColor rectangle (depth
                            −20) under bgLayers tileSprites (depth −10+) from
                            BACKGROUND.layers; the ceiling and ground strips are
                            tileSprites at depth 5 (over the pipes) scrolled at full
                            pipe speed, and the poop dies at their edges
                            (ceilingHeight + poopRadius, GAME_HEIGHT − groundHeight −
                            poopRadius; gapBounds keeps gapMargin inside both);
                            levelBar above the score. Nothing here reads time.now;
                            readyHit() routes taps (toilet, versus, education, the
                            📚 glyph → "Your cards" (toggleEduCard; plan 26 A2),
                            howto, profile → the save panel; anything else
                            starts, and a start with 📚 on opens the 📚 popup
                            first: launch → openEduIntro). getSaveState / setSaveState for the panel.
                            Test mode: registry testMode / testStartLevel /
                            testInvincible (session, like toilet); isTestMode,
                            setTestMode, testSettings / setTestSettings,
                            testInvincible (die() and the ceiling / floor clamp
                            treat it like grace; the clamp, clampToPlayArea in
                            logic.js, stops only motion further into a strip, so a
                            flap from the floor keeps its lift), grantTest(draw) (resolveMystery +
                            openMystery, then pauseEffects() if paused); start()
                            seeds level / pipes / score / beanSpawned from
                            testRunStart; runIsTest latches per run and endRun()
                            records nothing for it; testBadge (refreshTestBadge).
                            pausePlay / resumePlay share pauseEffects / resumeEffects.
                            Gamepad: this.pad = bindPad(...) is the game's one
                            binding (this scene is never paused; overlays and Over
                            run on top of it). onPadAction → padTop (the topmost
                            overlay, else Over, else Play) → padIntent → the same
                            handler a tap / key uses: 'tap' = flap(), power =
                            activatePower, mute / pause / resume = handleChrome,
                            closeTop = the overlay's close(), retry = Over.retry(),
                            activate / move / hideRing = that scene's focus ring;
                            a nav press mid-run pauses and rings ⏸ (pauseAndFocus).
                            this.focus rings the tray in screen order, then the
                            ready screen's toilet toggle and ? (box items visible
                            only while 'ready' and not launching; Save / Load and
                            the profile button are off the ring on purpose: they
                            need the keyboard); launch and resumePlay hide it.
                            padDown / padNav are the smoke shims.
                            Versus half: this.course = createCourse(seed, T, { shared })
                            replaces every this.rng read (gapY / item / bean /
                            pipeMove / phase / itemY / spinFrame by pair number;
                            mysteryPair at start); this.rngDraw (per player) rolls
                            the mystery draw on catchUpDraws(catchUpTier(behind))
                            in collectItem; this.distance (its place on the course:
                            the scroll, re-anchored by rebaseDistance at the end of
                            every prefillPipes and after skipToFinish, from the next
                            pair due to spawn or the level's finish line);
                            publishSlot() every frame; refreshGhost (this.ghost at
                            depth 9.5 from ghostPlacement; a live ghost follows its
                            alpha, an ended one fades over ghostFadeMs) and refreshRival
                            (levelBar.setRival; its key holds the level, the held barDoneLevel
                            and the other's level / pairs); a match
                            records nothing: endRun reports to Versus.onRunEnded;
                            showOver is a no-op. die() in a match → startRespawn
                            (state 'respawn', the world halted, scoreAfterDeath +
                            the 'death' popup, slot.deaths, setCharged off), then
                            tickRespawn every frame on respawnPose (the tumble under
                            physics with deathTween; the first glide frame clears
                            the field ahead with hasPassed, drops pipesSpawned back
                            to pipesPassed and a finish line ahead; the glide and
                            blinks drive y / angle / alpha) and endRespawn (grace,
                            centreNextGap + prefillPipes like endPower, re-charged).
                            pausePlay accepts 'respawn' (respawnPaused) and
                            resumePlay returns to it without the bounce; autoPause
                            too. onFinishCrossed adds levelClearBonus when
                            Versus.claimLevelFinish says it is first (the popup
                            after the break starts); it passes the host's
                            claimLevelFinish { level: the level just cleared, final }
                            (Versus ignores it). takeLevelClearBonus() is the shared
                            bonus; awardLevelFirst({ final }) is the online race's late
                            verdict (levelWins + 1, the bonus, the popup, finalFirst on
                            the final line, publishSlot; OnlineRace does not call it for
                            the final line once the other side's slot holds finalFirst,
                            2.3). Reload resume (2.3):
                            init takes `resume`, start() begins at that level's first pair
                            with the kept numbers (effects.restoreLevel), resumeSnapshot()
                            gives a level's start, raceResumeStore() builds the store
                            (browserStorage() with raceTab(), this page's tab id, once
                            per page load: registry raceTab), openPendingRace(again)
                            (in create, once per page load: registry raceRejoinOffered)
                            opens the 🌐 window when a record is there; a live record
                            (another page's) opens nothing and is looked at once more
                            after staleMs (registry raceRejoinLooked); a page that
                            stepped aside (registry raceSteppedAside) opens it even on
                            a live record, once, to show why. win() → showEscapedBanner
                            (levelTitle / levelHint, no shade; applyLocale keeps it).
                            chromeState() / overlayPause(): chromeArgs and
                            onPadAction read the match's state ('paused' in this
                            half's own break or under the shared pause, 'playing'
                            while any half is live) so a finished or respawning half
                            still drives the match; flap() lets a finished half
                            through to its tray and the resume tap. Input:
                            localPointer() shifts a pointer into the half and drops
                            the other half's; keyboard events are read by P1 alone
                            (onVersusKey → keyGroup) and routed with pads by
                            versusInput() to the half whose device it is (a
                            join-screen input claims a slot through
                            Versus.onJoinInput; a host with no second local half,
                            halfScene(1) null as in the online race, gets every device
                            sent to its one half); P2 draws no tray, no ring, binds no
                            keys and no pad. handleChrome('pause' / 'esc') toggles
                            the shared pause (Versus.togglePause); pauseRun() /
                            autoPause forward to it; a 'resume' tap (and a pad's B)
                            lifts the shared pause when it is on, else (a half in its
                            level break) toggles that player's ready through
                            Versus.onLevelTap: a match half's break ends only on the
                            shared count (beginLevel, from Versus). onFinishCrossed
                            pays levelClearCoins (crashesThisLevel, reset at each
                            level start, +1 per respawn).
                            Coins and the shop: takeCoins (purse, collected.coin,
                            refreshCoinHud, the coin sample), refreshInventory (coin,
                            bean and caught-gift rows by inventoryRows; showGiftIcon makes
                            the gift's icon at the catch, plan 54), clearPowerups (die in
                            single player with the purse emptied; startRespawn with
                            crashCoins), pulseStill / pulseScale (still pickups and
                            still beans breathe, body re-fitted), armKernel /
                            markKernel / spawnStillCoin (the level's guaranteed
                            kernel; collectItem reads its flag before destroy),
                            giveBeans, playSample
                            (a sample or its synth fallback), buyItem(id, opts);
                            shopOpen / shop, refreshShopButton / shopButtonShown
                            (the 💰 pill, depth 27), openShop / refreshShop /
                            shopBuy / closeShop (panel 27, texts 28-29, the reveal
                            29.5 and running while paused: revealMystery { depth,
                            run }); flap() routes an open shop's taps (✕, a row, the
                            panel, outside → handleChrome('tap') → closeShop) before
                            the power tap; activatePower in a break toggles the shop;
                            handleChrome's match pause shortcut skips an open shop;
                            endRun / start / endLevelBreak close it; the ring walks
                            the 💰, ✕ and the rows (shop, shopClose, shop:<id>).
                            onFinishCrossed reports Versus.onLevelReached(this);
                            refreshLevelBanner shows a match break's ready state
                            ("Tap when ready" / "Ready! Waiting for P{n}…";
                            applyLocale keeps it), shopButtonShown hides the 💰
                            while ready or counting, setPauseBanner
                            keeps the shade off there, and setLevelHintVisible hides
                            the hint through the beat and the count. The
                            ready screen's 👥 toggle
                            (versusOffered(): outside a match, not test mode, phones
                            included; splitFits() = versusAvailable; a 👥 start where
                            it is false opens the 🌐 window over Play via openVersusWindow;
                            versusHost() reaches the match through matchHostKey;
                            toggleVersus → registry 'versus',
                            session-only) makes launch() scene.start('Versus')
                            instead of sliding the poop; a match half hides the
                            ready UI and starts with the plain face.
    Versus.js               The two-player match, above the two Play halves and
                            below the overlays (bringToTop after launching them):
                            create({ match }) lays the halves out (versusLayout),
                            resizes the canvas, launches Play (P1) and PlayB (P2)
                            with their strips, draws the divider, the join screen
                            (title, P1 / P2 prompts → device badges, hint, Bracket),
                            the countdown text and the shared PAUSED banner. Status
                            lobby (a plain match: the tournament panel over it) |
                            join → countdown → playing → over (→ left). onJoinInput
                            claims (claimDevice; a tap that pressed Bracket is not a
                            claim), startCountdown runs runCountdown (3-2-1-GO on
                            timers, never synchronously: a rematch starts it inside
                            create(); it stops on a restart or a status change and,
                            for a level, holds while an overlay is open, then repeats
                            the step for a full beat). Its GO step runs onGo in the
                            same frame (flush(), the GO text hidden one beat later
                            by goToken): go() → each half's startRace() (the halves
                            slid in under the "3" through onStart → launch({ hold })),
                            beginLevel() for a level. claimLevelFinish(half): the
                            first over this level's line (levelFirst, cleared by
                            beginLevel) gets slot.levelWins and the +25.
                            The ready check: onLevelReached(half) notes its arrival
                            (levelArrivals, the first winning the level; its hint
                            hidden until its levelSyncDelayMs timer fires: levelBeats,
                            beatPassed), onLevelTap(half) toggles readyHalves, both
                            ready → startLevelCount (levelStage 'count', a token
                            runCountdown's `alive` reads) → beginLevel (both
                            Play.beginLevel in one call, the ready set cleared; a
                            hidden tab pauses at once); a tap during the count →
                            cancelLevelCount. isReady(half), refreshReady (hints and
                            💰 pills), onShopChanged refreshes them.
                            setPaused(on) pauses every
                            playing or respawning half and remembers them
                            (pausedHalves), resumes only those; togglePause for the
                            pause key; the pause's [Resume] [Quit] buttons and
                            quitRace (plan 70, above); anyLive() for chromeState. onRunEnded waits
                            for both slots to end (the first finisher waits under its
                            own banner), then shows the result panel after
                            deathToOverMs: raceOutcome headline (and how, past the
                            score), both scores / level / pipes / 🏁 / 💀, the
                            not-saved line, Continue | Bracket on overButtonsLayout's
                            row with a focus ring. rematch() (no button: the smoke's)
                            restarts the scene with resetMatch (devices
                            kept, new seed); leave() stops both halves, re-fits the
                            canvas to the window and starts Play with explicit data
                            (a start without data keeps the last launch data).
                            onPadSelect / onPadBack are the pad's A / B here
                            (padIntent 'versus'); Esc = back (not while the panel is
                            up: it has its own). Tournament: openTournament(view)
                            opens the panel (the lobby, bracket, podium, 'help',
                            'peek'); the round as the title, names via versusName;
                            primary → continueTournament('next'), home() on the
                            result panel → continueTournament('bracket'), on the
                            join screen the bracket; bothInBreak / openPeek for
                            the 🏅 pill; restartWith(match) starts the next race or
                            the lobby after Abandon.
    OnlineRace.js           Online race (🌐, plan 39, 1.7a, 1.7b) the match host for one
                            local Play as player 1 (matchHostKey 'OnlineRace'); the other
                            seat is a remote feed in match.slots[1]. initRace(data) holds
                            the race's state apart from drawing (tests start there) and
                            sets match.hostKey and the field: W (this device's width) and
                            fieldW from createFieldFit. Until GO a width that moves the
                            agreed one restarts the scene on the same plan (refitField;
                            the newest width rides along as data.peer, also into a
                            rematch); nothing after GO (AUD-097). 3-2-1-GO on the server clock. Host
                            interface: claimLevelFinish(half, { level, final }) records the
                            crossing with the referee and returns false (the verdict comes
                            back as Play.awardLevelFirst); onLevelReached hides the hint for
                            versus.levelSyncDelayMs (the arrival beat), then "Tap when
                            ready"; onLevelTap toggles ready over the wire; isReady;
                            levelStage 'count' during the shared count; GO calls
                            Play.beginLevel (an overlay or hidden tab pauses the local half
                            only; the shared pause below pauses both). The run's done is held until the final
                            line is settled (the referee's settled()), so both devices
                            compute raceOutcome from the same numbers; checkOver needs this
                            side's done sent and the other's heard, then the host's app calls
                            lobby.finish(). wantRematch(on) (1.8's button) and checkRematch:
                            the room playing a later round restarts the scene on
                            raceStartPlan (which carries `round`).
                            1.8: the results panel when the race ends (Rematch | Leave,
                            A and B on a pad; the rematch line: waiting for the other, the
                            other asking, the other gone; the numbers are copied at the
                            end); the wait timer while ready in a break or out at the
                            finish, and after TUNING.online.race.waitOfferMs "<name> is
                            taking a while" with Keep waiting (starts it over) | Leave
                            (item 15; hidden under the shop); the opponent's pill fits a
                            long name, and the break card has no fit line. The purse and
                            beans sit below the opponent's pill: the scene passes
                            TUNING.online.inventoryY0 to Play as launch data
                            `inventoryY0` (Play.half.inventoryY0, third argument of
                            inventoryRows).
                            2.2: the shared pause (createRacePause, wired). Host methods:
                            setPaused(on) is this side's `menu` reason (the pause key, ⏸,
                            a pad's Menu, an overlay opening; off only when Play's tap
                            lands while paused); a tap while paused is Ready
                            (toggleReady); isPaused() is the machine frozen (paused or
                            counting to the resume). pauseLocal() feeds the machine each
                            frame and on visibilitychange; the machine's effects: pause
                            freezes the local half mid-run and holds the ghost, resume
                            starts the 3-2-1 on server time, back resends the run's end
                            (feed.again()), abandoned ends the race. The referee is held
                            while it lasts, and a pause before GO holds the opening GO
                            (the resume's GO starts the race). The overlay: why it
                            stopped, each player's mark, the time paused, Ready | Leave;
                            Leave asks twice within online.pause.leaveConfirmMs, then
                            ends the race for both. The abandoned race (the room's
                            confirmed left / abandoned): results panel "No winner" with
                            Leave only, no finish, no rematch. The opponent's pill gains
                            a `paused` state (amber dot, "paused"). A wake lock is held
                            while the race plays.
                            2.3: a reload mid-race rejoins and both race the current level
                            again from its start. keepLevel stores level N's start (the
                            Play.resumeSnapshot()) in each level break once line N-1 is
                            settled and again as the shop spends, into the resume
                            record. 2.3b: the racing page `holds` the record once its own
                            write went through and beats it every online.resume.beatMs
                            from a window setInterval (Phaser's loop pauses in a hidden
                            tab); lostSeat() (top of update, onWake, the beat) sees
                            another page's record and stepAside()s: net.close() with
                            no leave_room, Play started plain, the record left to the
                            new owner. forgetRecord() does the clears. pauseOverBreak() (a
                            host method; Versus's is false): the shared pause over this
                            device's level break, so Play's 💰 pill neither shows nor opens
                            and an open shop sells nothing under the overlay (item 70, N3).
                            A rewound scene (data.resume) launches Play at that
                            level (launchData), holds under the pause overlay until this
                            side's Ready (own reason `rewind`), sends `rewind` every
                            online.pause.heartbeatMs until its GO and agrees its field
                            width until then (fitUntil). The other side, on `rewind`,
                            raises its feed's and referee's floor to the sender's restart
                            and restarts at the lower of the two levels (rewindOnHeard;
                            nothing for another room round or a stale rewind; a side whose
                            run has ended sends its fixed pos and done again, feed.again(),
                            so after the rewound side's restart, 2.7, AUD-107). The shared pause's count gives one GO. The
                            record is gone at the race's end, abandoned, Leave, this
                            side's own finish.
                            3.3: the results panel's friend offer (loadFriendOffer,
                            drawFriendOffer, tapAddFriend: a button "Add <name> as a friend"
                            under Rematch | Leave, tap or click only; a line once asked, made
                            friends or already friends), read once the report is agreed
                            (saved); on a waiting device (its friend reads 'not trusted', or a refused tap says so) the line friendResultPair (3.8: "Pair this device to add friends..."); hidden for a blocked player or a null peer. The beat
                            is kept through the hand-off from the 🌐 window; stepAside() stops
                            it quietly (the other page beats), Leave after a race stops it.
                            T4-review AUD-127: initRace takes a lease on the transport; Leave's late
                            close goes through it.
                            tests/onlineRaceScene.test.js.
    Over.js                 Game-over panel (score, run summary of fiber / probiotic / postbiotic over bacteria / bean / mystery box (mystery-icon.png) over ‼️ long falls / 😢 close calls (data.falls / closeCalls; ×– for a stored Daily result), pipes crossed, then Share | Home on one row from overButtonsLayout and, on a normal or test run, a glowing Play again under them, the panel lifted over.againLiftPx so it clears the ⏸) with a
                            tap lockout (openedAt = game.loop.time: a relaunched
                            scene's this.time.now is stale) and its own tray (mute
                            still works). makeShareCard() at create (not on a
                            test run): renderShareCard (ui/shareCard.js) from the
                            loaded textures' source images, shareCardLayout(T),
                            the panel's headline / score line / counts / pipes and
                            shareCardFooter(); its toBlob PNG becomes
                            this.shareFile (a File) and Share shows. A Daily Dump
                            (data.daily: day, level, playerId, practice, sync, view)
                            gets the date headline, its score as overHit's 'score'
                            box (the board's 🌞 tab), the rank in the coin cell
                            (loadDailyRank after daily.sync: the queue's outcome,
                            else its row off daily_board; the card is drawn again
                            with it) and the countdown in the test note's slot.
                            Today's result from the popup sits on a 'dead' Play
                            (Play.showDailyResult), as any game over does. A
                            full-field zone at Over's bottom is the top of the
                            input stack: no tap under the panel reaches Play.
                            Play again (overButtonsLayout 'again', not on a Daily
                            Dump; the panel grows over.againPanelGrowPx downward)
                            sets the one-shot registry 'playAgain' and goes home;
                            Play's create() clears it and launch({ solo }) starts
                            a one-player run. data.personalBest (Play.endRun: above
                            every earlier score) shows the gold newPersonalBest
                            line, never on the card.
                            pointerdown on Share marks it pressed (no home);
                            pointerup over it runs shareRun() → shareScoreImage
                            with the card and SHARE.url as the only text. { test: true }: the gold
                            testRunNotSaved line, no Share, Home alone at centre
                            (a test run with 📚 on is an education panel: below).
                            With { won: true } the headline is the gold runWon text.
                            retry(pointer) is a method (the pad's A calls it with no
                            pointer); this.focus rings Home, Share (once the card
                            exists) and the tray, shown as the buttons fade in under
                            a controller; tray and focus are nulled on shutdown.
                            Summary cells (overCellsLayout, T.over.cellRowsY / cellW
                            / cellH; the coin cell is the rank link in a Daily Dump)
                            explain themselves: a release over the cell it was
                            pressed on opens the shared card (ui/infoCard.js: its
                            icon, a career note, "This run: n") past the death-tap
                            lockout; with a card up the next tap, B
                            (Play.onPadAction), a nav press, Space or Home only
                            closes it (closeCard). The cells ring after the buttons.
                            The summary band (plan 22; overBandLayout, T.over.band):
                            the cells and the lines under them are on a
                            createScrollView between the score line and the buttons;
                            the buttons, halo and tray are made first and stay on
                            the main camera, the card is on a camera of its own.
                            Inside the band nothing fires on the press: a tap
                            (released within 12 px) opens the cell or rank link
                            under it (hitAt, at the band's scroll) and on empty
                            space goes home; a drag or the wheel only scrolls. It
                            scrolls only when a line runs past its bottom: a won
                            education run (below). { education } (the run's tally):
                            an education panel (plan 21, E5). Its bottom row of
                            cells, under the coins, is the tally (eduAnswered /
                            eduRight / eduWrong: ❔ ✅ ❌), and a tap on one opens
                            "This run" (tallyLines) in the card; ‼️ 😢 are the third
                            row, as on every panel; the eduNote under the tally, a
                            badge line between the coins and that row
                            (overEduLines; its badges are looked up in
                            EDU_ACHIEVEMENTS too); on a won run the ❔ ✅ ❌ row stays
                            in view and the badge line goes below it, under the fold
                            (over.eduLinesY's wonBadge; plan 28, 3.2). Buttons: Home | Play again side
                            by side (overButtonsLayout { pair }; the glow's key is
                            over-pair-halo, over.pairGlowPx), no Share; a lost
                            run's band is the tall one (overBandLayout { tall }) and
                            holds everything; a won run has the 📚 bonus button
                            centred above the pair (buttons.bonus, openBonus) and
                            the short band, which scrolls to the rows below it: by
                            drag, wheel, or the controller's ring, which has one stop
                            ('lines') over the lines below the fold, reached by down
                            from the bottom row of cells (AUD-049).
    Settings.js             Overlay (geometry from settingsLayout): sound, haptics (Android only), the
                            hand row (👈 pill 👉 from createToggle with glyphLeft, a
                            Zone over the row, a hint line; toggleHand →
                            Play.setHand, which moves the bean button on every
                            running Play instance), Reload game
                            (hardReloadGame(): re-fetches loaded scripts with
                            cache: 'reload', then location.replace with a fresh r=
                            query; picks up a push at once, works on home-screen
                            installs; when the page itself answers from the network it
                            first removes this scope's service worker and our caches,
                            else keeps both: see "Service worker"), About link, version. Tap outside the panel
                            closes (overlayOutsideHit), same as X. The panel is 1010
                            px (plan 35, 4.2: the "Skip to home when loaded" row and its hint, the label fitted by fitScale); in test mode 1240 px with the test section (start level ◀ ▶, the Pretend date ◀ ▶ (plan 17, 1.6; gold while set),
                            Invincible, TEST_POWERS buttons live only while a test run
                            is paused, Exit → setTestMode(false) + scene.restart()).
    About.js                Overlay: How to play + feedback links, then under
                            Credits, always visible: aboutInspired, aboutBlurb,
                            aboutThanks (Tori and Niklas), aboutLlmNote (names
                            Claude), aboutCreditsIntro, then a pink link
                            aboutCreditsShow / aboutCreditsHide over aboutCredits
                            (engine, the 16 sounds, FSRS, the Chinese note: Claude,
                            checked by DeepL); the list is hidden on every open and
                            open under a controller (registry padMode), toggled by
                            About.toggleCredits (plan 60); version and Updated move
                            with the list; closed, About fits its panel, open it
                            scrolls inside createScrollView(). The version and
                            "Updated LAST_UPDATED" under it both link to Changelog
                            (What's new). Tap outside the panel closes.
                            Wrapped text uses useAdvancedWrap for CJK.
    HowTo.js                Overlay: flap rules plus pipe / fiber / probiotic /
                            postbiotic / bacteria / bean / mystery box (mystery-icon) /
                            levels / controls / toilet / two players / tournament / Daily Dump / 📚 education (plan 28) rows,
                            then one row per tray button left to right (ⓘ 🌐 💬 🏆 🔊 ⚙;
                            the 🔊 Sound row also carries the iPhone Silent-mode note)
                            (howToItems; the pipe icon is a cropped cap slice, the rows
                            from levels on are emoji: EMOJI_ROWS), the README tutorials' links (tutorialItems, plan 80) and a feedback link, inside createScrollView(). Ready-screen How
                            to play is readyHit()'s 'howto' box, so it does not start a run.
                            Opened from About, X/Esc/tap-outside closes HowTo and
                            About together. useAdvancedWrap on body text.
    Changelog.js            Overlay (What's new): one version's notes from
                            src/changelog.js (the latest, or create({ version })
                            after a link's scene.restart), then a link per other
                            version ("Latest · " on the newest), inside
                            createScrollView(). Opened from About's Updated line or
                            the version line of About, How to play or Settings (chromeIntent 'changelog',
                            ui/overlayStack.js openChangelog); ✕ / Esc / B / tap
                            outside return to the overlay underneath.
    Language.js             Overlay: English / 简体中文 picker (🌐 or L).
    Feedback.js             Overlay: Bug / Feature request chooser (💬, F, or links
                            from About/HowTo). Buttons open GitHub issue forms via
                            issueUrl() + openExternalUrl(); closing leaves any
                            parent overlay open.
    Trials.js               Overlay (plan 33; chromeIntent 'trials'; in OVERLAY_SCENES and smoke
                            OVERLAYS; no version line): the seven trials as numbered rows (name, ✓,
                            place or 🔒 Locked) over the chosen trial's detail (rule, what is off, the
                            goal, your best and place, the top 10 from Play.trialBoard, no pages), a
                            footer "Completed x/7" and Play (Practice in test mode). Reads rows from
                            trialRows; its Play calls Play.startTrial. tests/playTrial.test.js and
                            the smoke's trials section.
    Daily.js                Overlay (the ready screen's 🌞; chromeIntent 'daily' from
                            the ready screen only): what the Daily Dump is, today's
                            level, one button by mode() (Create user / Play / See
                            today's result / Practice), the countdown once played,
                            the version line; streakLine ("🔥 Current streak = n",
                            Play.streakNow('daily'); plan 34, round 2) in the note's
                            place unless a note shows. refresh() redraws it after a save.
                            In December its 🧩 line opens the Advent book (chromeIntent
                            'advent'); closing the book comes back here.
    SantaPicker.js          Overlay (plan 17, Stage 1b; overlay id 'santapick'): choose your
                            🎅 from every supported variant. Opens only over the Daily popup
                            (its title 🎅); Save stores LEADERBOARD.santaChoiceKey, B keeps the
                            saved one. chromeIntent rows; in OVERLAY_SCENES and smoke OVERLAYS.
    Advent.js               Overlay (plan 17, Stage 2c; overlay id 'advent'): the Advent
                            book, a 4 x 6 jigsaw picture filled as pieces are found. Opens from the
                            home Advent button, the Daily window's 🧩 line and the save
                            panel's 🧩 Advent button (onClose returns to the opener). Loads
                            assets/advent/advent-puzzle.png in its own preload (never Boot).
                            Layout adventBookLayout, pieces adventBookPieces, season
                            adventBookSeason, adventLockShade (src/logic.js); TUNING.advent.puzzle / book /
                            bookAnim / button / sound. Draws each piece's 258 px frame on its
                            slot, locks as fill-tinted silhouettes, outline glow. Flies the latest 3 unseen pieces in
                            (a tap skips, none under reduced motion), then markSeen().
                            Plan 54: each owned piece's Quality star (drawStar by its look,
                            TUNING.advent.quality), the stars' toggle beside the ✕
                            (createToggle pill, toggleStars; registry adventStarsHidden), a
                            flown piece's star popping in after the lock click.
                            Stage 4: bookTap / openPiece / showPieceCard, the tap-a-piece card
                            (adventPieceCard, fetchAdventShare once a piece per open), piece-<cell> focus items.
                            tests/adventBook.test.js.
    (every overlay builds this.focus from pressable() items, ✕ first then its
                            rows (the Quiz is the exception: the challenge offer's Try it and
                            Decline lead, the ✕ last; AUD-068), and calls focus.show(), which only shows under a
                            controller; About / HowTo / Changelog pass scrolled: sv and
                            onVertical so up / down scroll the text; Leaderboard
                            passes onVertical only, scrolling its rows band)
    Leaderboard.js          Overlay (🏆 tray button or T): awaits
                            Play.syncLeaderboard() (posts a pending best), then
                            fetchTop + fetchRank in parallel behind a Loading line.
                            Pages of 25 places (LEADERBOARD.limit): rank · name · 🚽 · LV n ·
                            score rows in a band that shows visibleRows (14) at once
                            on a 640 × 1120 panel (the profile's size)
                            and scrolls (createScrollView over the band; title,
                            header, footer, version fixed), own row highlighted
                            by rank, footer = join hint (no username) / rankText
                            (each own row, on every page) / "not on the board yet". A generation
                            counter drops loads from a closed instance. The 🏆 · 🌞 · 🏅
                            tabs under the title (createTabs, the row a pressable
                            zone: a tap picks the nearest glyph, the pad's A the next
                            tab; leaderboardLayout) restart it on another board without
                            a second sync: 🌞 today's Daily Dump (fetchDailyBoard: the
                            date and level in the header, rank · name · score, footer
                            dailyYouText / posts when online / how to play) or the 🏅
                            medal board (fetchTournamentBoard: rank · name · 🥇 🥈 🥉 ·
                            best race, the caller pink and appended below the top,
                            footer medalYouText); registry 'leaderboardTab' ('scores' |
                            'daily' | 'medals') keeps the choice for the session (a
                            daily result's score link sets 'daily'). linkName: every
                            name on the three boards opens that player's profile
                            over the board (sv.link: a tap, not a drag; only while
                            the board is on top); the – rows are not names.
                            A fifth tab, 🧩 ('advent'), after 📚, only while the Advent book
                            has a season (showAdvent: rank, name + tree, pieces from
                            fetchAdventBoard; adventBoardTitle / Header / You / Empty / Join).
                            A fourth tab, 📚 ('education'), only when
                            Play.educationAvailable() (tabList; leaderboardLayout takes
                            the tab count): showEducation draws rank, name, grade
                            and runs from Play.fetchEduBoard; the footer is the
                            player's rank (eduYouText), the graded runs still
                            missing, or a link to the Education data panel
                            (footerAction; the scene restarts when sharing changed
                            there).
                            Pages (plan 28, 5.2; Michael's answers, 16 Nov): every
                            board in pages of 25. The ‹ 26-50 › row (ui/pager.js at
                            leaderboardLayout's pager) is pinned under the band, on
                            the main camera (fixed), never scrolled; ‹ greyed on
                            page 1, › until the page is in and on the last page
                            (pageDone: fewer rows than a page, or the board's total
                            reached). ‹ ›, keyboard ← → and the ring (left from the
                            tabs reaches ‹, right goes on to ›; A presses) call
                            turnPage: a restart on the page before or after
                            (nextPage, read once in create; no second sync; the ring
                            kept on the arrow), so every open and every tab switch
                            starts at page 1. Each board asks with the page's offset
                            (this.offset); the own rows are pink on their own page
                            only; the footer gives the player's place on every page
                            (🏆 too, at any rank), its first line's top under the
                            arrows (footerTop) so a second line grows down, and
                            setFooter shrinks a longer one (both places and the
                            name note) to fit above the version line; – rows fill
                            page 1 only. A board of exactly 25, 50, … no longer offers an
                            empty page (plan 35, 4.5; see the fetchers' opts.peek).
                            Known edge: on 🏆's
                            table-read fallback a hidden or held player's spliced
                            row pushes one place off page 1 (score_board answers
                            their own view, so this needs score_board to fail).
    Stats.js                Overlay (plan 08; chromeIntent 'stats': on its own, or
                            over the board or the 🌞 popup, closing back to it
                            without the lockout): a player's profile, launched by
                            Play.openStats with { name } (anyone's player_stats) or
                            nothing (the own: the career store, topped up by the
                            server when named; offline / unnamed notes). Sections in
                            a scroll view (statsLayout): Singleplayer, Daily Dump
                            podiums, Tournaments (medals, biggest rival), 📚 Education
                            while education is available (eduView; your own adds the learning
                            streaks and the highest level unlocked: plan 26 A2), Career (a
                            glyph grid of the 13 counters, CAREER, five to a row), Achievements
                            (earned, then the rest dimmed with lifetime progress; for
                            others only open quests). Plan 73 (D6, D7) adds a 🧩 Advent
                            section after the Daily Dump's, in December only (adventSeason on
                            the game's clock): "Pieces found n/24 · p pts", then six
                            tier cells (★ in its star's color, count, name; rarest
                            first, statsLayout.advent, three to a row), each tapping
                            open a card with the tier's points. Your own counts come
                            from the Advent book (adventView, adventTierCounts), another
                            player's from player_stats.advent (cleanAdventStats). Every cell is a zone (sv.link)
                            whose tap opens the explanation card (toggleCard /
                            explain): on a camera of its own added after the band's,
                            so it draws on top and takes taps first; a release
                            anywhere, ✕, Esc, A or B close it, and the band ignores
                            drags meanwhile (scrollView.setEnabled). The ring is
                            rebuilt with the cells once the profile is in and moved
                            by navigate(): left / right in list order, up / down to
                            the nearest cell (focusNearest over cells only), ✕ above
                            the first row (scrolls to the top). Tags (view.tags, TAGS: 🔧 🎖️ 🆕) lead the Achievements grid, each a card. No username: the gate
                            (buildGate) instead; refresh() restarts it either way.
                            The 📚 Education section (education available): your own
                            has an "On the 📚 board" row (Shared / Not shared) that
                            opens the Education data panel, follows the server's
                            answer both ways (Play.noteEduShared), and a Tester
                            pilot row while joined; another player's shows only
                            what they share (sharedEduView: grade, runs, earned
                            badges).
                            Your own profile, while education is available, ends with a
                            📚 Education section (plan 22; eduView, from this device's
                            education store): the average grade, the graded runs,
                            and the eight education badges (eduBadgeItems) with
                            progress on the education counters. The badge grid is one
                            function (badgeGrid) used for both lists.
    Quiz.js                 Overlay (plan 21; chromeIntent 'quiz' in an education
                            run's level break, Play.openQuiz otherwise): the 📚 quiz
                            card, 640 × 1160. Mode 'super' (plan 34): the challenge
                            question's offer (showOffer, round 2: a 640 × 640 card,
                            offerRect / offerTitle / offerText, Michael's sentence,
                            the bubble on the level's colour, a red Decline and a
                            green Try it (makeButton's look), the ring and Enter /
                            Space on Try it (AUD-068), nothing for retryLockoutMs:
                            offerLocked, close() included; hideOffer on Try; no
                            book opening, openingSound), then
                            one card that can only be answered (closable), the
                            verdict and Fly on (superStep); the purse shows.
                            Modes 'break' (coins), 'revive' (after a
                            crash: ❤️ strikes, the ⭐ choice and streak, Quit (warned on
                            every card: giveUp, quitArmed); it
                            cannot be closed and ends itself, finish; its card
                            ignores pointer taps for retryLockoutMs, tapLocked) and
                            'bonus' (a won run's rectum questions from Over). The
                            top row: the card's id ending in 🚩 (setCardId; a link
                            to the card report, openReport / openUrl, new tab only),
                            the run's tally (refreshTally; toggleRunCard opens "This
                            run", an info card), and ✕ or a revive's ❤️ / ⭐. Above
                            the bottom buttons, the count line (refreshCounts:
                            Play.quizCounts on ui/countLine.js, the kind of the card
                            on show underlined). Play owns the cards (quizNext, quizAnswer,
                            reviveEvent / reviveGrant); its shutdown calls
                            Play.onQuizClosed(mode). Options are drawn boxes with
                            wrapped text (not createButton). Three button slots by
                            position take a label and an action per step (set / hold /
                            holdFor, whose timer set / setShown / hold drop, so an old
                            hold never releases a new one; press): topBtn (Why, full
                            width), leftBtn (the way out: End Review, Quit, the
                            choice's Fly on) and rightBtn
                            (the way forward, which Enter / Space press and which
                            glows in a revive: halo, refreshHalo). sample() plays
                            the book sounds through Play.playSample; choose() the
                            answer's (no ding for an answer that paid a coin).
                            preview(card, right, { state }) lays any card out
                            answered wrong or right for the smoke's fit check
                            (fits(): the last text ends above the buttons under it);
                            `state` (plan 26 A2, a revive's card, run over all cards
                            in both languages in education-revive): 'quit' with
                            Quit's warning, 'choice' the ⭐ choice over Why,
                            'choiceWhy' with Why open.

assets/                     Contract PNGs + README.md (the art contract).
  README.md                 File name, pixel size, orientation rules. tests enforce it.
  poop.png poop-dead.png poop-stink1.png poop-stink2.png poop-falling.png
  poop-stink-falling1.png poop-stink-falling2.png poop-scared.png
  poop-stink-scared1.png poop-stink-scared2.png poop-fart.png
  poop-speech.png fiber.png probiotic.png postbiotic.png bacteria.png bean.png coin.png
                            (advent/: the 17 December files (plan 17), listed in src/advent.js, plus
                            advent-puzzle.png, the Advent book's 4 x 6 jigsaw sheet, 2064 x 3096, 516 px frames, 256 colours,
                            loaded by scenes/Advent.js only; each README row
                            names its stock frame and body rule; tests/assets.test.js checks them)
                            (coin.png: the golden corn kernel's spin, 12 frames of
                            106x106 side by side (1272x106), loaded as a spritesheet;
                            the rest are 2x their drawn size (plan 35, 2.1): the poop
                            set and the items 192 px, drawn at spriteDisplayScale 0.5
                            (96 logical px); stink 358, falling 268, fart 438, speech
                            510; question.png 230 (2x superQ.displayPx 115);
                            postbiotic.png: HUD icon only, never spawned;
                            the falling frames: scared face + sweat marks for a
                            long drop, with / without stink lines; the scared
                            frames: the near-miss face after a close call with a
                            pipe, with / without stink lines)
  mystery.png               Mystery box spin: 8 frames of 192x192 side by side (1536x192),
                            loaded as a spritesheet; mystery-icon.png is its static view
                            for the game-over summary and How to play (never spawned).
  pipe.png villi.png ceiling.png ground.png
                            (villi.png: transparent overlay over the level colour with
                            the back fringes; ceiling.png / ground.png: the front rows,
                            mirrors of each other, drawn over the pipes; art contract
                            in assets/README.md "Background layers")
  icon-192.png icon-512.png apple-touch-icon.png
                            App icons from src/FlappyPoopAppArt.png (process_art.py
                            process_icons): the two manifest / favicon icons keep the
                            drawing inside the central 80 % (maskable safe zone) on
                            the art's own tan; the Apple touch icon is full bleed.
  src/                      Original drawings; not in the size table.
  sfx/fart.mp3              Death sample.
  sfx/fart_accelerate.mp3   Fart power-up clip; its duration is a super fart's length (a normal fart is 2.5 s, the clip faded out).
  sfx/NewLevel.mp3          Level-up chime at the finish line.
  sfx/Coin_Pickup.mp3       A coin picked up, or a box paying coins.
  sfx/Coin_Spend.mp3        A shop purchase.
  sfx/ShopOpenClose.mp3     The shop opening and closing.
  sfx/ToiletFlush_Win.mp3   (lazy, plan 35, 2.3) The toilet flush when GO appears in a two-player countdown.
  sfx/Book_Open.mp3         (lazy) An education quiz opening.
  sfx/Book_PageTurn.mp3     (lazy) Each next question of an education quiz.
  sfx/Book_Close.mp3        (lazy) An education quiz being left.
  sfx/Sparkle_Restore.mp3   (lazy) A revive's full streak winning everything back.
  sfx/Bubble_Pop.mp3        (lazy) The poop touching a challenge question's ❓ bubble (the offer opens on it, with no book sound).
  sfx/Advent_PieceFound.mp3 (lazy, in season, plan 17) A December piece caught (a twinkle).
  sfx/Advent_Blizzard.mp3   (lazy, in season, plan 17) A storm's loop, faded in from the banner and out as it ends.
  sfx/Advent_PieceAdd.mp3   (lazy, in season, plan 17) The Advent book's chimes as a piece flies in.
  sfx/Advent_PieceLock.mp3  (lazy, in season, plan 17) The lock click as it lands in its cell.

db/plan61-repair.sql       One-off repair (plan 61), pasted after schema.sql, NOT part of it: takes
                            race-made bests off 🏆 (each row back to the player's best singleplayer
                            score, or off the board), retracts every race raise of a repaired player
                            (score_retractions), moves held race posts and every player's race-backed
                            score_steps rows out (so hold_run never falls back onto one, even after
                            run_log's 90 days), keeping all of it in the private schema plan61.
                            Undo: `select plan61.undo_repair();`. tests/plan61Repair.test.js.
db/schema.sql               Supabase schema: scores table (player_id = save-code id,
                            name, score, toilet, updated_at), RLS + a column grant
                            that hides player_id; player_aliases (old id → the id it
                            was merged into; no role may read it) with
                            resolve_player(); name_key() (lower(btrim)) and the
                            claim rule name_blocked(); submit_score() (resolves the
                            id, advisory lock on the name key, 'name taken', max
                            score, toilet flag follows the score, 5 s rate limit,
                            renames all of the player's rows); name_available();
                            merge_players() (fold_player: max per kind, the kept
                            name, aliases); player_rank(); player_name() (the board's
                            name for an id, aliases resolved); admin_merge_name /
                            admin_merge_all_duplicates for the owner only.
                            Tournaments (🏅): tournaments (receipts), tournament_stats,
                            tournament_matchups (no role reads any of them; a
                            profile's biggest rival is derived from the matchups);
                            submit_tournament(host, payload) (receipt under a host
                            lock → 'duplicate'; 60 s per host; per-round bracket
                            checks; medals derived; names from scores, else the
                            code's unless name_blocked → 'Player'); tournament_board
                            (gold, silver, bronze, best; `me`); fold_player folds
                            medals and re-points matchups and receipts. Daily Dump
                            (🌞): daily_scores (one row per player and UTC day, no
                            role reads it); fnv1a32 / daily_level (internal, = the
                            client's dailyLevel, 1 Dec = firstAdventLevel 4); submit_daily_score (today or
                            yesterday in UTC via `now() at time zone 'utc'`, the
                            day's level, the name claim, the first post kept →
                            'duplicate'); daily_board (a day's top, `me`, `total`);
                            fold_player moves daily rows (the kept row wins a
                            shared day). Profiles (plan 08): player_counters
                            (jsonb counters, last_batch receipt; recent_batches, the
                            newest 64, since plan 24) + merge_counters
                            (internal) + submit_counters (5 s per player, caps per
                            run: maxScore, lastLevel); achievement_defs (quest
                            windows, seeded in the file) + player_achievements +
                            claim_achievements (window + 2 days' grace, 50 a call,
                            300 a player); player_by_name (internal: the boards'
                            naming) and player_stats (anyone's profile, no ids);
                            fold_player merges counters and achievements (and both
                            rows' receipts). v0.16.0:
                            player_meta (joined_at, exact, dev; touch_player from
                            every write function, an inexact backfill) and
                            player_tags ('dev', 'og' before 1 Dec 2026, 'new' an exact
                            join in 7 days) for player_stats (board_tags, anon, 100 names, stays on
                            the server unused: tags show on profiles only); admin_set_dev (owner only, by name); 👑 dethroned
                            (add_server_counter from submit_score / submit_daily_score
                            when a post takes the board's #1 from another player),
                            refused in a client batch. Plan 30: the 🏆 level is 1 to
                            TUNING.levels.lastLevel (submit_score, the CHECK; the
                            client caps too, levelOf); achievement_catalog()
                            (internal, = the ACHIEVEMENTS ids) gates
                            claim_achievements; owner-only admin_flag_player /
                            admin_unflag_player / admin_flagged hide a player
                            (scores.hidden, no anon grant, read by anon_read;
                            player_meta.hidden_at, hidden_note; player_hidden()
                            internal): every board, count and lookup by name leaves
                            them out for everyone else, their own views (by id,
                            and each board's caller row) stay as they were, a merge
                            keeps them hidden, nothing is deleted. Plan 30, Stage 2:
                            run_log / run_rejects / submit_runs (run summaries,
                            owner-only, 90 days but held rows and a hidden player's);
                            admin_runs(name); hold_run / release_run (owner-only):
                            a held run's post is kept in held_scores and answered and
                            paced as one that raised nothing, and a best it already set
                            steps back (score_steps); board_settings.require_run holds
                            a raise with no run too, until submit_runs stores that run
                            (plan 77: release_runless_holds, apply_held_post); post_must_hold / post_run match a
                            post to its single run by content (plan 61: never a race
                            run; board_post refuses a race-backed raise and a
                            score_retractions match; own_retractions is the owner's
                            read); own_best / board_rows give the
                            caller's own views their held bests (player_rank,
                            player_stats by id, daily_board's me, score_board). Mode
                            'race' (2.4b) is a run_log mode beside single / daily, treated
                            as single by those. The run
                            tables sit before submit_score in the file (a SQL
                            function's body is checked when it is made). Plan 21 (2026-11-13): the 📚
                            board (education_settings: board_open, invite_hash,
                            phase; education_public: one row per sharing player;
                            share_education (by invitation since plan 28: p_invite,
                            player_meta.edu_invited, 'needs invite'), submit_education_grades with the
                            shared_at round and 'restart', rename_education,
                            unshare_education, education_board; player_stats gains
                            `education`; admin_set_education_open, owner only) and
                            the tester pilot (research_participants, the one place
                            a player id meets a research id; research_responses,
                            answers under the research id; enrol_research with the
                            invite's SHA-256, submit_research_events with the known
                            fields only, delete_research; admin_set_invite (16 to
                            200 of A-Z a-z 0-9 - . _ ~ +, so it works typed and in
                            a link: AUD-041), admin_purge_phase and four
                            security_invoker views, owner only). fold_player moves
                            a shared row or a participant; two shared rows start a
                            new, empty round. Plan 24: education_public keeps the
                            newest 64 batch ids (recent_batches) as receipts; an
                            empty batch is a probe ('restart' or the totals,
                            nothing written); a badge day after tomorrow or before
                            2000 is stored as today; name_blocked (plpgsql) counts
                            the 📚 rows, and share / rename refuse a name another
                            player holds on any board; research_participants.joined_at
                            is the participation's token (submit_research_events'
                            p_since; another participation → 'not enrolled');
                            enrol_research keeps the first phase. Plan 25: the file
                            stops first on Postgres < 15; since_ms is clamped;
                            fold_player takes both players' education: locks and the
                            📚 functions lock through education_lock (resolved again
                            under the lock); share / rename wait 5 s per player
                            (education_paced, player_meta.edu_named_at); name_blocked
                            also counts other players' 🌞 / 🏅 names when they have
                            no score row (never 'Player'), and submit_daily_score
                            renames the player's earlier days. play_days (anon,
                            plan 34, 34.13): a player's Daily Dump course days and
                            Singleplayer local days (in the time zone sent), from
                            daily_scores and run_log, by their own id, days only;
                            34.14: it keeps a known zone in player_meta.tz (tz_at:
                            when it changed) and the longest Singleplayer streak in
                            player_meta.single_best (raised once the zone has stood
                            a week; sent back as singleBest), and player_stats
                            returns everyone's streaks (day_streak, streak_days
                            (a 'single' day needs pipes above 0 or no pipes key,
                            plan 48),
                            known_tz: internal); fold_player keeps either player's
                            zone and the larger single_best.
                            schema_version()
                            (anon) is the file's stamp: `npm run schema:stamp`
                            after an edit (a test fails on a stale one), `npm run
                            schema:check` reads the live one. Run by
                            hand in the SQL editor, never by any integration; it is
                            the source of truth for the backend. Apply it BEFORE
                            pushing a client that depends on new functions (npm run
                            push refuses until the live stamp is this file's).
                            tests/schema.test.js runs it in PGlite (Postgres in
                            WebAssembly), on an empty database and over
                            tests/fixtures/schema-applied.sql (refreshed only by `npm run push`).
                            Online play (plan 39): online_profiles / online_players /
                            online_pairings (devices linked to a resolved player; M1 device
                            trust, Michael's call of 19 Nov; fold_player's merge gives
                            trust to a side with a device trusted and seen in 7 days:
                            exactly one such side keeps it and the other side's devices
                            drop to pending and its pairing code goes (AUD-094); both,
                            the side whose trusted device linked first; neither, every
                            device keeps its trust, M1's 7-day residual; plan 63, D1: a
                            pending device that links again is trusted too when none of its
                            player's trusted devices was seen in 7 days, and the stale ones
                            drop to pending, never while one was seen in the last 7 days),
                            rooms /
                            join_attempts / online_secret, and two policies on
                            realtime.messages for `room:<code>`; PGlite boots with
                            tools/supabase_stubs.mjs's auth and realtime stand-ins.
                            Online races (plan 39, 2.4a-2.4e; the schema reaches main ahead
                            of Tier 2's client): `matches` (one row per race, minted by
                            set_room_status('playing'); rooms.match_id points at the race
                            running; readable by no role, kept as the players' history).
                            finish_match(code, round, result): any seated device, paired
                            or waiting (3.7: no 'not trusted'); each reports both seats'
                            numbers and its trust as reported lands in matches.host_trusted
                            / guest_trusted (true paired, false waiting, null unreported;
                            later pairing, demotion or removal changes nothing); the race ends agreed (equal reports), disputed
                            (different), refused (shorter than 180 s from GO, c_min_race_s,
                            or a score above 200 + 4 a second) or abandoned (a leave or
                            an abandon before any seat reported, or still playing 6 h
                            after GO; an abandoned race with no report is deleted after
                            a day). counted = agreed, two
                            different players, at most 10 counted races per pair and 20 per
                            player in 24 h; a counted race feeds the 🏅 board
                            (online_count_race: 🏅 rows and run_log mode 'race', nothing to 🏆 since plan 61). Each
                            seat's numbers-only telemetry is kept (host_stats / guest_stats,
                            a key list, owner's eyes). online_history(): the owner's online
                            rival line and last races, paired devices only, no ids
                            (online_races is its internal helper; the public profile's rival
                            counts split-screen races only). Off switch: online_settings
                            (one row), admin_set_online_open(bool), owner only; closed means
                            'online closed' on the room functions, a race running keeps going.
                            Rematch pacing: set_room_status('playing') waits 60 s from the
                            last GO ('rate limited'), and (5.2b, AUD-137) a host device
                            starts one race a minute across rooms (index matches_host_uid);
                            housekeeping deletes refused, disputed and abandoned races 30
                            days old, agreed ones stay. Item 68 pacing (5.2b): join_room
                            paces seated joins, c_device_oks a device and c_ip_oks an IP in
                            10 minutes (AUD-136); answer_guest refuses a decline within 2 s
                            of its code's minting ('rate limited'); link_online_player
                            paces links of a player the device was not linked to, c_links
                            (10) an hour, in online_links (RLS on, no grant, kept an hour;
                            a refresh of its own player never; AUD-138); server_now is
                            security definer, and a test holds every online function to
                            definer with search_path = '' (AUD-141). Races follow trust in a merge: a side
                            that loses trust in fold_player leaves its races under the id
                            folded away; when nobody loses trust every race moves; seat, self-
                            race and history checks compare resolved ids. M1 rule 6 (2.4e): a
                            fourth waiting device replaces the waiting device seen longest ago
                            (removed as Remove removes one), never a paired device or one
                            seated in a race; 'too many devices waiting' now means all three
                            are racing. Plan 64: link_online_player raises 'device
                            removed' when the caller's auth user is gone; join_room
                            answers { ok: false, error: 'own room' } (uncounted) for an
                            open room under 15 minutes idle hosted by the caller's own
                            player, caps checked first, every other refusal 'no room'
                            and counted. tests/schemaOnline.test.js.
                            Friends (3.1, tests/schemaFriends.test.js): tables friendships,
                            blocks, friend_asks and online_trust, readable by no role, keyed
                            on resolved player ids. A device names another player only by a
                            peer handle (online_peer: per viewer, from the pepper; no player
                            id leaves the server), found only among the viewer's agreed-race
                            opponents (both seats paired as reported, 3.7), friendship rows and own blocks (online_peer_find). No
                            online function may find a player by a name or search (the guard
                            test). friend_list, send_friend_request, respond_friend_request,
                            remove_friend, block_user, unblock_user: trusted device only
                            ('bad peer' for a malformed handle). Eligible = an agreed race
                            with both seats paired as reported (host_trusted and
                            guest_trusted, 3.7; a waiting device's race is saved and
                            counted, never a friendship) under both current ids, no block either way, neither hidden
                            (friend_eligible, at every ask). A merge moves friend data
                            following trust, as it moves races (online_fold_friends); the
                            online name follows the board name (plan 63, D2: link_online_player
                            writes player_name when the player has board rows, else the typed
                            name, still checked against the claim and still only from a trusted
                            link or a player with no profile, so a stolen id's waiting device
                            cannot rename the player online; fold_player sets the kept name to
                            v_name when either side has board rows, else the trust side's; D2
                            (a), accepted: a made-up id kept with a board row shows its own
                            name online until the owner renames). A made-up player merged with a
                            stolen id brings the owner none of its friends while the owner's
                            side keeps trust; under M1's accepted residual (the made-up side
                            linked first, or the owner was away 7 days or has no device) its
                            friends land on the owner's id (accepted, 22 Nov). Merge
                            seniority is online_trust.since (the first trusted link, kept
                            through a Clear: for good while the player has races or friends,
                            else 90 days from the last link).
                            online_trust.seen_at is the last link by any device, stamped on
                            every link; online_cleanup drops a row 90 days after it when the
                            player has no device, agreed race, friendship or block.
                            online_history() adds `peer` to the rival line and each race;
                            it is null on a race a merge left under an old opponent id
                            (online_peer_shown: the handle only when online_peer_find finds
                            that player), and on a race with a waiting seat (3.7), so the client shows no Add friend or Block there.
                            Status (3.2, tests/schemaStatus.test.js): online_beats, one row
                            per device (uid, at), readable by no role, gone with the device's
                            link. online_beat(p_here): a trusted device's heartbeat, nothing
                            written within 5 s of the last; false deletes it (a leave).
                            friend_statuses(): { friends: [{ peer, name, state }] }, state
                            online | in_game | offline, friends as friend_list, no ids.
                            Internal online_state: in_game = a trusted device with a beat
                            under 60 s old in a room 'playing', online = such a beat, else
                            offline. No shared channel (it would list everyone online).
                            Friend codes (plan 74 Stage 3, tests/schemaFriendCode.test.js;
                            server live since 17 Dec, the client from 2 Jan in 0.43.0): tables
                            friend_codes (a code's hash, its player, made_at, expires_at 15
                            minutes on, uses 0 to 5) and friend_code_attempts (each redeem with
                            an IP hash), readable by no role. mint_friend_code(): a trusted
                            device's six-digit code (100000 to 999999); a new one ends the
                            player's live one; 10 an hour. admin_reset_online drops the
                            player's codes with its devices.
                            redeem_friend_code(p_code): files a friend request to the code's
                            player, who answers it as any request; 5 failed redeems per device
                            and 20 per IP in 10 minutes, 200 a minute in all, then
                            send_friend_request's caps ('bad code', 'no code', 'rate limited',
                            'busy'). Both are in ONLINE_RPCS; their client is Stage 4's (src/onlineFriends.js, the Friends screen's top).
                            `online_live_check.mjs --live` adds the friend-code probe's own
                            line (fc), outside its 14 steps.
                            Invites (4.1, tests/schemaInvites.test.js): the invites table (id, from_uid the
                            sending device and its room's host, from_player, to_player, room_code, status
                            pending | accepted | declined | cancelled, sent_at, expires_at; 'expired' is never
                            stored; from_uid goes null when the device's user is deleted, so the rows still
                            count for the caps), readable by no role. For a paired device only (authenticated; 'not
                            signed in', 'not linked', 'not trusted'). send_invite(p_peer) -> { ok, invite,
                            code, sent_at, expires_at } or { ok: false, error: 'unavailable' | 'rate limited' }
                            (raises 'bad peer', 'in a race', 'online closed', 'busy'); invite_list() ->
                            { incoming, outgoing, topic } (peer, name, sent_at, expires_at, outgoing adds
                            status; topic is the player's own Realtime topic);
                            accept_invite(p_invite) -> { ok, code, status: 'ready', host_name } or
                            { ok: false, error: 'expired' }; decline_invite and cancel_invite -> { ok: true }
                            whatever the id. Times in ms, no ids. Who: an accepted friend, no hide, no block,
                            reading 'online' in online_state; anything else is the same 'unavailable'. Caps:
                            5 a minute and 100 a day per player, 10 an hour to one friend. The invite belongs
                            to the sending device's room (its open one, kept on a resend, else one made with
                            source 'invite'); one live invite per sending device and per pair. Live is read
                            every time (online_invite_live): pending, before expires_at (INVITE_TTL, 2 minutes,
                            stored on the row, one server constant c_ttl, no client mirror), its room open
                            under that device, the device beating within 60 s, the two still friends; so an
                            unfriend, block, merge or lost beat ends it at once and reads 'expired'. Accept
                            seats the friend's device and the room goes straight to 'ready' (no code, no join
                            cap, no Let in). Delivery on the player's own topic (online_user_topic: 'user:'
                            and 32 hex of sha256 of the pepper and the resolved player id, never the id, so a
                            device whose save holds a merged-away id still hears its player's invites; given
                            only by invite_list): online_can lets that player's paired devices read it and
                            nobody write it (only the server's realtime.send), so a waiting device reads
                            nothing. Events: `invite` to the friend; `invite_update`
                            { invite, status } to both players on accept, decline or cancel. online_unseat
                            (every leave path) and join_room (a code guest taking the seat) end the device's
                            invites and tell both players. Nothing is sent on expiry. online_cleanup drops
                            invites 2 days old. rooms.source takes 'invite'.
                            PL/pgSQL gotcha: a bare CASE inside
                            `IF … THEN` ends the condition at its THEN; parenthesise.

tests/                      node --test (schema.test.js, schemaOnline.test.js, schemaFriends.test.js, schemaStatus.test.js, schemaInvites.test.js, pilot.test.js,
                            eduBoardSync.test.js and schemaCheck.test.js need `npm install`: PGlite). Each file is self-describing:
  field.test.js             fieldWidth (phone, desktop, 2:1 cap, bad input, even),
                            uiColumn, poopX, the x0 shift of trayLayout /
                            levelBarLayout / readyLayout, hits on a shifted column,
                            pipeLeadPx, pipeLead (grows with the extra width),
                            prefillPairs (one edge pair on a phone; a wide field
                            filled from its lead to its edge), sweepOffset
                            (ends, midpoint, monotonic, fastest off the edge,
                            peak extra speed bound)
  errorCard.test.js         The error card (plan 35, 1.1): context by run state, the pause,
                            Reload / Keep playing, one card at a time, rejections only on a
                            stalled loop, errorReportText (links stripped), the bug form
  phaserFallback.test.js    Phaser's loader (plan 35, 1.2), the trap run on a fake window: CDN
                            ok, failed or stalled → vendored copy, neither → the splash's
                            failed state and a retry; the pin: one CDN tag and the vendored
                            copy, both 4.2.1 and the same build (the main tag may carry the push's ?h=)
  eachChild.test.js         eachChild (plan 35, 1.3): walks a copy, skips a child an earlier
                            turn destroyed; guards that Play walks its groups through it
  html.test.js              index.html invariants (viewport, no scroll, pinned Phaser;
                            the splash's parts, ‹ card › then Continue, no spinner,
                            no words in its markup, the inline import before
                            Phaser, its colour tokens, the six modulepreload links, none
                            twice (plan 35, 2.4), and that the main tag and the preload hrefs
                            agree with the import map (bare in the tree, ?h= after a push;
                            the map comes before every script: plan 35, 3.1); poop.png's pixels, decoded,
                            stay 2 % inside the ring at both ends of the bob)
  splash.test.js            the splash's catalog (copy in every locale under the
                            100 / 50 character cap, one glyph per thing: badge glyphs,
                            no borrowed ones), the sprites (files Boot loads by that
                            path, the coin's frames, crops inside the image), the
                            ring (creep, monotonic, capped per frame, 0.6–1.1 s
                            empty to full; ringFast and ringCachedLoad, ~300 ms), splashPool (featureMax 6, the 🎁 card's December window and the 💪 card's date, `day` argument, plans 57 and 33), the deck (features first and
                            NEW once, every card once per cycle, no repeat across a
                            reshuffle, pool changes), createBrowser, swipeIntent,
                            the store, the inert DOM part in Node
  assets.test.js            load.image / load.spritesheet / load.audio paths; README
                            sizes; the sprite art exported at 2x its drawn size (plan 35,
                            2.1); a spritesheet is a whole number of frames; sfx credits;
                            the sound triangle: every tracked sfx file is loaded, every
                            credited one is tracked (git ls-files)
  logic.test.js             gap bounds, rng determinism, hasPassed, angle,
                            resumeFlapVelocity
  levels.test.js            level lengths / ends / levelFor table, final level,
                            per-level pipe spacing, levelSpeed cap (the level-3 cruise),
                            names + colours, levelProgress, lerpColor, gap + grace
                            sanity, levelBannerText, levelBarLayout, levelLabel; plan
                            28, 4.4: every level colour on the bar's track at 3:1 or more
                            (WCAG), refreshLevelBar giving the raw level colour
  state.test.js             retry lockout
  perf.test.js              the frame meter's pure parts: perfMode, the median period,
                            long frames blamed on the previous frame's tags, perfLines
  streaks.test.js           Day streaks (plan 34): the shared rules, the streak store
                            (its key, junk, a refused write), recordCareer and
                            countDailyStreak counting days, signOut clearing it,
                            the profile rows, refreshStreakMarks, the subscripts'
                            spots inside the 🌞 and 📚 hit boxes; another player's
                            profile carrying their streaks; a Sign in clearing them
  zeroRun.test.js           plan 48: a run that crosses no pipe is not counted
                            (countsAsRun, recordCareer, endRun's runNotCounted), an
                            empty Daily Dump gives back its attempt (release, spent,
                            finishAbandonedDaily), the streak day at the first pipe,
                            Play.startAgain (Over's Play again after an empty
                            Daily Dump); Over's note itself is checked by the
                            smoke's daily and streaks sections
  levelDiff.test.js         plan 33, 1.1: the run's per-level numbers ride this.diff (spacing, gravity,
                            both flaps), and every level's diff is what the bare helpers gave
  trials.test.js            plan 33: the seven trials' rules (gap, spacing, speed, swing, physics per
                            pair), gapFloor / reachableDy / stepReach, the 500-pair walk of each
                            trial, trialSeed, levelsCleared / trialUnlocked, the date gate and ?trials=open
  playTrial.test.js         plan 33: Play's trial run (frame, off-list, the zero-run rule, ✓, the
                            store and queue writes, the pinned run row, Over, Retry, the
                            overlay and HUD, the home 💪 and the Advent button's date)
  trialProfile.test.js      plan 33: trialProfileRows and the profile's 💪 section
  heldRelease.test.js       plan 77: a post held for want of its run is released by the next submit_runs (🏆, 🌞, 💪),
                            and what must stay held stays held; real SQL in PGlite.
  trialSchema.test.js       plan 33: trial_scores, submit_trial_score, trial_board, trial_bests,
                            player_stats.trial, the run row's trial contract, holds, fold_player
                            (db/schema.sql in PGlite as the anon role)
  trialSync.test.js         plan 33, 4.1: the game's real calls against db/schema.sql through the
                            PostgREST stand-in: run row then post, 'kept' / 'not_open' / 'too soon',
                            the board, bests and profile read back, the bests pull, Q12
  trialWire.test.js         plan 33, 4.3: Play.trialBoard, pullTrialPlaces and Over's trialPlaceAfter
                            over stubbed calls
  playDays.test.js          The day streaks from the server (plan 34, 34.13, 34.14,
                            Checkpoint 34c; plan 48 call S: a 0-pipe row gives no
                            Singleplayer day): play_days and player_stats' streaks in
                            PGlite (the sources, the server's clock and its 48 hours,
                            time zones, aliases, the 400 cap, tz and single_best, a
                            zone taken back, no rewrite), fetchPlayDays,
                            mergeDayStreak, the store's merge with its floor,
                            Play.pullPlayDays, a late merge asking again
  store.test.js             best-score store incl. throwing/missing storage
  playAgain.test.js         plan 35, 4.1: TUNING.againSlideMs is 350 and launchSlideMs 700; only Play.launch({ solo }) (Over's Play again) slides over againSlideMs
  versusQuit.test.js        plan 70: versusPauseLayout, quitTap (lock, arm, hold, confirm, expiry), the pause's resume paths vs an armed Quit,
                            pauseTapFrame, quitRace → quitTournamentRace (no result, matchId cleared, lobby panel on the same match)
  versusEnd.test.js         plan 35, 4.3: the second finisher's half never reads "Waiting for P1…" once the match is over; both halves redrawn
  settings.test.js          settings store (incl. skipSplash, plan 35 4.2; incl. hand; a set() storage refused kept
                            for the page load and shared by the stores over it,
                            AUD-030) + vibrate helper; plan 28 Stage 3b:
                            eduNewPerLevel (3, 5, 'all'; 5 by default); plan 28, 4.2:
                            eduShowHow / eduShowChoices (plan 34: false by default,
                            only true shows, the old eduHide* keys dropped)
  sound.test.js             sfx keys, mute, Node import
  tray.test.js              trayHeight / trayLayout geometry including info + lang +
                            feedback; trayHit centre hits vs miss in the tray gap;
                            the bean button centred in portrait, by either thumb on
                            a wide field, centred in a match half
  pipeMove.test.js          pipeMoveParams rows, pipeMoveAmplitude clamp, pipeMoveShiftPx,
                            rollPipeMove (no draw below fromLevel, centred pair, seeded share ≈ chance),
                            the linear speed step, every row's shift under ¾ of the clearance
  items.test.js             rollItem, itemGapY, scoreAfterItem, deathPenalty /
                            scoreAfterDeath (floor) + the death and levelClear
                            popups, probiotic inventory
                            (paused during the fart), postbiotic multiplier (fiber
                            with a probiotic up, countdown, extend, hit, fart),
                            pipe / item popups, popupSlots stack, postbiotic
                            start count, bean stacking to maxBeans,
                            normal vs super fart, fart envelope integrals; mystery
                            box: the roll at half fiber (only with { mystery }),
                            mysteryRolls only after the first box's pair,
                            mysteryMoves from level 4, scriptedMysteryPair in level
                            3's first four pairs, rollMystery bands and frequencies,
                            resolveMystery fallbacks, skipPairs, applyPostbiotic,
                            the gold skip popup; coins: the roll's coin share (half a
                            box's, no flag needed), BAND_ITEMS, MYSTERY_COINS, the
                            purse, buyBlocker / canBuy
  fart.test.js              fartFloat (glide, wave band, tilt sign vs direction),
                            hsvToRgb, rainbowHue, wave stays inside the play area
  tuning.test.js            item / fartVolume / beans sanity bounds (normal and
                            super fart peaks), popup rows, postbiotic badge, the
                            HUD icon pulse under the gap to its count, the resume
                            bounce scale in (0, 1), the
                            mystery block (levels, half fiber's weight and speed,
                            the locked draw table with the coin draws), coins (half
                            a box's weight, the locked shop prices, the volumes,
                            the purse row clear of the bean row)
  about.test.js             About copy (both locales) names author, LLM, Phaser, JS, sound; the always-visible credits and the hidden list (DeepL, Claude);
                            LAST_UPDATED has a year and a time; versionText carries
                            the version and the beta tag in both locales
  changelog.test.js         CHANGELOG[0] is VERSION (a bump without notes fails the
                            suite and so npm run push), newest first, dated, notes
                            in every locale and translated; changelogEntry / Notes
  howto.test.js             HOW_TO copy, pause banner, the ready screen's ? box
                            (readyLayout().howto geometry, readyHit)
  feedback.test.js          issueUrl bug / feature templates (a bug form takes the last
                            caught error, URLs stripped: errorReportText) and the card report
                            (the code in the title and the form's fields, which
                            education.yml declares); openExternalUrl paths; feedback
                            i18n keys
  i18n.test.js              catalog key parity, zh≠en (allowlist), TRANSLATION_NOTES
                            key coverage, scene English denylist, initialLocale;
                            plan 64: no key written twice in one locale;
                            plan 26 A2: the wait line, the count lines, the popup's
                            words, eduProfileRows; plan 28 Stage 3b: caughtUpText
                            (the cap held off, a cap back on, the due cards past
                            the gate), the corn line's numbers from breakCoins
                            (AUD-060), the help line's duePerBreak
  share.test.js             shareMode branches, shareScoreImage (share
                            called synchronously, cancel, error → download, download
                            name + revoke, never rejects); shareFile (the file alone,
                            useSheet false, a cancel never a download; plan 28, 3.1b)
  eduBackupPanel.test.js    plan 28, 3.1b, in the fake DOM: the 💾 part for a player
                            not invited, Back up reaching navigator.share inside the
                            tap with a JSON file and no text (a second tap waits), a
                            cancel, a download (no file sheet, a mouse), Copy as text
                            with and without a clipboard, restore from text and from
                            a file (1 MB, the input reset), the errors, a restore that
                            lasts for the visit only, restore disabled off the home
                            screen; Play's eduBackupText / canRestoreEducation /
                            restoreEducation (settings only at the defaults, the 📚
                            switch not carried); Clear's cards note
  over.test.js              overButtonsLayout (Share | Home inside the panel, Home
                            alone on a test run), overHit, overBandLayout (the summary
                            band between the score and the buttons, every cell in it,
                            which lines fit), the education panel (Home | Play again
                            side by side, the glow clear of Home and inside the
                            panel, the bonus button over the pair, the tally row,
                            overEduLines: a lost run's rows all in its band, a won
                            run's never cut by it), the other panels unchanged,
                            shareCardLayout (inside
                            the frame, top-to-bottom order, rows inside the card)
  shareCard.test.js         drawShareCard on a fake 2D context (text order, tan frame
                            before the poop, icons + pipe cap slice, win line, text
                            max widths), renderShareCard blob / null paths
  overlay.test.js           overlayOutsideHit inside vs 1px outside HowTo/Settings panels
                            (plain and test-mode); leaderboardLayout (the tabs, the
                            window's rows; plan 28 5.2: 14 rows, the pager row under
                            them inside the panel, the footer's top under it and two
                            lines above the version)
  testmode.test.js          isTestWord, testRunStart (levels, par score, clamping),
                            nextTestLevel wrap, TEST_POWERS, settingsLayout geometry
                            (incl. the hand row)
  hitbox.test.js            scaledCircleBody source radius/offset for 2x and 4x; the art's 2x
                            scale (plan 35, 2.1)
  chromeShown.test.js       which chrome shows (plan 28, 4.3): chromeShown for one
                            player and a match, the ? / 🌞 row clear of the progress
                            bar, Play.syncChrome acting once per change
  chrome.test.js            chromeIntent matrix across state x overlay x input
                            (incl. the Changelog over About, 'respawn' pausing like
                            'playing' and ignoring taps, the shop's open / close rows)
  shop.test.js              shopButtonLayout (under both banners' hints, above the bean
                            button, clear of the tray and the break's poop; plan 28
                            5.1: y 800 under the mid-height bob, a match half's at
                            y 720), the
                            panel and its rows (inside the strips, apart, covering the
                            pill), shopButtonHit / shopHit, bracketButtonLayout (a row
                            under a match half's 💰, above the bean button), eduBreakLayout
                            (plan 26 A2: one row, the chip under Review, clear of the
                            poop, ⏸ and the tray; plan 27: on every field width 720
                            to 2560, with uiColumn and poopX as Play places them)
  gamepad.test.js           padAction (every knob, unmapped → null, a retuned layout),
                            stickNav deadzone / larger axis, focusStep wrapping,
                            focusRingLayout, padIntent matrix across top x state x
                            ring x action (+ the save-panel short-circuit, the
                            tournament panel's nav / A / B)
  matchHost.test.js         The match host interface: matchHostKey (match.hostKey, else
                            'Versus'), Play.versusHost, the host member list checked
                            against Play's source and Versus, the tournament panel over
                            Play, launch's two routes, splitFits vs versusOffered.
  matchBar.test.js          Plan 46 (48, 2): barShown (a match's crossed level full, else
                            the old bar), rivalMarker with me.done, Play.barDoneLevel set
                            at the line in a match only and cleared at GO, refreshRival's key.
                            Smoke: versus-match and online-race
                            check the bar through a break.
  versus.test.js            TUNING.versus sanity (gate, ghost, disjoint key groups, inventoryRows' gift row (plan 54),
                            catch-up tiers), versusAvailable, versusLayout (= the wide
                            field's width, the maxWidth / 2 cap), createMatch /
                            resetMatch, keyGroup, claimDevice (touch takes its half,
                            keys / pads the first free slot, refusals), deviceLabel,
                            ghostPlacement (gap, edge, range, the other's blink,
                            ended), rivalMarker, matchResult (score, fewer deaths,
                            draw; pipes never decide), respawnPose (phase boundaries,
                            the glide from the fall to mid-screen and the nearest
                            whole turn, the blink's triangle wave, done, purity),
                            coursePairStart / courseDistance (level spacings, a
                            line one spacing after its level's last pair, the same
                            place read from any pair, −pipeLead at the start), the
                            scoring / respawn / level-sync knobs, catchUpTier at 9 / 10 / 24
                            / 25, catchUpDraws + rollMystery on the doubled and
                            super tables, the 👥 ready box, padIntent on the versus
                            top
  course.test.js            mixSeed; a single-player course equals a hand-rolled
                            single stream in Play's order (course.rng swappable); a
                            shared course is the same for two players whatever their
                            score or bag, per pair (order-independent), differs by
                            seed, takes the pair number for the score gates, lets
                            beans spawn into a full bag, rolls moving pipes from
                            pipeMove.fromLevel
  lazyAudio.test.js         plan 35, 2.3: Boot loads none of the six lazy sounds, Play
                            loads the missing ones once per create() on the first render,
                            one load at a time across Play and PlayB (registry 'lazyAudio')
  smoke.test.js             logic.js imports and exports VERSION
  save.test.js              save codes: spec rows 1-10 (round trip, tamper, relabel,
                            v2 migration, merge, name rules, wrapped paste, empty
                            scores, throwing storage) + helper coverage, best 6,
                            the optional h (hand) key
  advent.test.js            Christmas (plan 17): isDayKey / shiftDayKey, dailyNow / dailyDay / nextPretendDay
                            (the Pretend date only in test mode), adventSeason, dailyGlyph, fillDaily and the seven
                            {daily} strings, pickSanta / supportedSantas, the twin map and its files, the dead
                            frame's twin, Settings' Date row layout.
  adventDaily.test.js       Plan 17, 2.2 and 2.3: the practice Daily on the Pretend date, the open December Daily, the
                            store's best, addBetter, drain removing only what it sent.
  adventPieces.test.js      Advent pieces: one a run, free slot only, target from the backlog, the odds model (no piece before pipe 5; the gate's odds follow in adventGate), the found-day
                            store and queue, the 'kept' / 'refused' / too-soon rules, the merge, Over's lines, the chip; plan 54, Stage 3: the score on the entry, the merge of a board score, the fill; Stage 4: fetchAdventShare's junk guards.
  adventGate.test.js        Plan 57, D4 and D5: adventRunChance (25 % plus 5 % a miss, capped), the gate folded into adventSpawnRoll's one draw (Infinity = no gift) and adventHidden, a miss only after missMinPipes pipes, the sure 1 Dec gift (adventSureRoll, keep 1, adventClockHidden's `sure`), through Play.
  adventStorm.test.js       Storms: course.storm, phase, no piece in a storm, the flap and scroll pull per pair, the swirl heads' no pull (plan 57), the drag lifted by a fart and
                            the grace after one, the drift clock (stepPipeMove), the fart wind, the blizzard; T16: the
                            gate by mode (runStorms), a match's level rules and schedule, stormRunFor, the break's calm.
  snowfall.test.js          Plan 57: the snow's look (pure, seeded, 30 seeds): the storm's clump and swirl-disc counts under twice calm
                            air's (and the 0.38.0 pull of 0.45 failing them), the light snow's coverage 5 s after a storm within 10 % of
                            calm's, a recycled flake's fresh x and phase.
  adventQuality.test.js     The piece Quality clock (1c.Q): adventSpawnRoll's keep, the clock's hidden / shown / caught steps,
                            the stored score; plan 54: adventQualityLook and the cuts; Stage 4: adventPieceCard (tier name, lines, the share's shareMin).
  adventRarity.test.js      Plan 73: adventPiecePoints (Poor 1, gold as Common, tiers 2 to 6, junk 0) and adventTierCounts over a book's pieces (gold as Common, junk skipped).
  adventProfile.test.js     Plan 73: Leaderboard.showAdvent on a stub scene (points right, pieces small beside them; an older server's rows by pieces), Stats.adventSection's December gate (days pinned), Stats.adventView over a book.
  fairyLights.test.js       The fairy lights (1c.9): layout, bulbs, twinkleAlpha, the strip's seamless ends (tests/support/png.js).
  groundSnow.test.js        The floor snow (plan 59): the ornaments twin, the two tiles' files and sizes, groundSnowLayout, the scene stubs.
  adventTrees.test.js       The 🎄 / 🌲 entries on found-day stores (adventAward).
  adventSchema.test.js      The 2a + 2b SQL in PGlite: utc_today, advent_season, pieces, progress, board, award, the
                            December branch of submit_daily_score, daily_board's gift, fold_player, the tree claims; plan 54, Stage 3: the quality columns and their check, submit / progress / fill, advent_quality_share, fold_player's score; plan 73: advent_tier and advent_points against the TUNING cuts and points, advent_board's points and ranks, player_stats.advent, and no score in either answer.
  adventBook.test.js        The Advent book (plan 17, 2.15 to 2.16): adventBookLayout / Pieces / Season, chromeIntent's advent
                            input, the overlay on the stack, the sheet in its own preload, the found-day store's seen flag,
                            fetchAdventBoard, the 🧩 tab, adventTreeGlyph, the save panel's button; plan 56: the padded
                            frame (adventBookLayout.frame), adventLockShade, and scene stubs of drawPiece, makeLock,
                            fillTintMode, makeGlow, land and fly; plan 54: the stars' looks, the toggle's layout and hit, the pop, the off-season stars.
  adventScene.test.js       The countdown line, and the December skin on the real Play prototype: the stock key
                            as state, the fart and boost alternation, the one lazy flight and its re-apply.
  ready.test.js             readyLayout boxes inside the field, non-overlapping,
                            clear of the bobbing poop; readyHit centre / gap / profile;
                            the 📚 glyph's box (educationInfo: thumb-sized, clear of
                            the track, hit before the switch)
  serve.test.js             npm start points at tools/serve.py; bind + URL print;
                            the no-store handler; --port and --root (plan 75)
  smoke_slots.test.js       smoke_run.mjs's Chrome slots (take, wait, stale, race, release), --shards,
                            the busy scan beside held slots, autoTrim (plan 75)
  smoke_shards.test.js      tools/smoke_shards.mjs: needs groups and the shard planner (plan 75)
  leaderboard.test.js       LEADERBOARD config shape (limit 25, visibleRows 14); submitScore headers / body /
                            400 / throw / timeout; disabled config makes no request;
                            fetchTop parsing + order; fetchRank; submitPlan matrix
                            (name, id, cap, confirmed, rename, flag, id change);
                            submit store incl. throwing storage; submitTournament
                            (ok / keep / rejected), fetchTournamentBoard, the
                            tournament queue (cap, order, joined drains);
                            submitDailyScore's answer mapping, fetchDailyBoard;
                            the career store's batch / claim life cycle,
                            submitCounters, claimAchievements, fetchPlayerStats;
                            plan 28 5.2: the four fetchers' p_offset (page 1's
                            requests unchanged, the table read's offset=),
                            withOwnRows per page, boardPage (the page, mine, last), opts.peek's limit + 1 (plan 35 4.5)
  nerdAlert.test.js         🤓 Nerd Alert's rule since plan 34: won, perfect, caught
                            up (eduCaughtUp), graded, any start level; the pending
                            run's caughtUp, moved by bonus answers
  achievements.test.js      The catalog (ids, copy in every locale, every badge
                            earnable), evaluate (run badges from single player only),
                            runDeltas and its caps, addCounters = merge_counters,
                            quest windows, bestFacts, catalog ↔ achievement_defs
  daily.test.js             Daily Dump: the UTC day key and countdown, FNV-1a
                            vectors, seed / level stable and spread over 3–7, 1 Dec of every year level 4 (firstAdventLevel, D7),
                            dailyRunStart, the per-pair reward stream, the daily
                            store and queue, the result's date / rank / share words
  schema.test.js            db/schema.sql in PGlite, applied twice: anon reads no
                            tournament table; medals = placings() for 2–8 players (2: a lone
                            final, gold and silver)
                            (the floor pinned to minPostPlayers); daily_level's 12-01 case = firstAdventLevel, and
                            submit_daily_score takes level 4 and refuses the hash's 6 on 1 Dec 2026 (plan 57, D7);
                            300 legal brackets accepted, 16 forgeries rejected (no
                            receipt left); duplicate / 60 s pacing; guests; board
                            order and `me`; names; merge_players folds medals;
                            daily: the cap / level pins, client = server level over
                            a year, today / yesterday only, first post kept, the
                            name claim, the board (`me`, `total`), the day in UTC
                            under other session time zones, the fold, anon access;
                            the 📚 board (closed until opened, adults only, the name
                            claim, batches and their receipt, 'restart', the board's
                            order and minimum, rename, unshare, the fold) and the
                            pilot (the invite code, events under a research id with
                            no player id, malformed batches, withdrawal, the owner's
                            views, a purge, the fold). Run under Supabase's default
                            grants (every new table and function open to anon unless
                            revoked), so a missing revoke or RLS fails. Plan 24: the
                            stamp is current and anon reads it; the header lists
                            exactly anon's functions; the upgrade (the fixture's
                            schema holding rows of every kind, then this file twice:
                            every row and old call answers as before); recent
                            receipts on both tables; the probe; badge days clamped;
                            the 📚 name rule; the participation token and the kept
                            phase. Plan 25: the Postgres guard, since_ms clamped,
                            the fold's 📚 locks (pg_locks), the 5 s share pace, the
                            🌞 / 🏅 name rule (and old duplicates through the upgrade).
                            Plan 28 5.2: the four boards' pages (p_offset last,
                            default 0; the caller flagged on its page and appended
                            on others; a hidden player left out; one signature each,
                            anon only; the named call without p_offset)
  schemaOnline.test.js      The online part of db/schema.sql in PGlite, a device acting through
                            request.jwt.claims and the authenticated role: linking, trust and
                            pairing, the name claim both ways, rooms, caps, the channel
                            policies, housekeeping; plan 39, 2.4: matches, finish_match
                            (agreed / disputed / refused / abandoned, the bounds and caps,
                            telemetry; 3.7: a waiting device's report, each seat's trust
                            as reported), online_history, the off switch, rematch pacing,
                            races following trust in a merge, the fourth waiting device
                            (2.4e), the boards' posts and race runs; 5.2b: the pacing of
                            join_room, answer_guest, set_room_status and link_online_player,
                            the 30-day race cleanup, every online function definer; plan 64:
                            'device removed' on a link, join_room's uncounted 'own room'
  schemaFriends.test.js     Plan 39, 3.1 in PGlite: friends, blocks, peer handles (per viewer,
                            no ids out), eligibility (3.7: both seats paired as reported), merges of friend data following trust,
                            AUD-103 seniority (online_trust.since), the upgrade backfill, the
                            guard against finding a player by a name or search, a dead handle
                            (null peer), the 90-day trust cleanup, the 3.1-paste upgrade
  schemaStatus.test.js      Plan 39, 3.2 in PGlite: online_beat (trusted only, 5 s write gap,
                            a leave deletes), friend_statuses (states, order, friends only, no
                            ids), in_game from a room 'playing', the 60 s fresh window
  schemaInvites.test.js     Plan 39, 4.1 in PGlite: send_invite (who may be invited, the caps, one live
                            invite per device and pair, a resend keeps the room), accept (ready, no code),
                            decline and cancel, expiry read live (TTL, room, beat, friendship), the
                            player's own topic (a handle, its policy, a merged-away id), online_unseat and
                            join_room ending invites, the caps surviving an unlink, the two-day cleanup,
                            the undo line's restore list, no role reads the table
  runLog.test.js            submit_runs and run_log in PGlite as anon: owner-only, rejects
                            counted, a resend stored once, 5 s pacing, 90-day purge, the
                            merge; plan 39: mode 'race' accepted; plan 61: post_run and hold_run match 'single' only
  onlineLiveCheck.test.js   tools/online_live_check.mjs: the target guard, the arguments,
                            how a channel answer is read and its 14 steps
  online.test.js            src/online.js: the protocol and its validation, stale and
                            reordered messages, the derived version, codes, the clock,
                            the ghost against a 60 Hz sender over every netsim profile
                            (and 2 Hz vs 5 Hz keyframes, item 25), the field width pairs (5.2b: quiet once heard),
                            the room state machine
  onlineNet.test.js         src/onlineNet.js: a fake client on a virtual clock (sign-in,
                            stored and dead sessions, RPC errors, the clock, join, caps,
                            rejoin, presence limits, verified room events; 5.2b: a close while the first
                            load is out, signIn({ create: false })), and the real
                            vendored bundle on a fake fetch (online RPCs carry the Bearer
                            token; leaderboard, daily and tournament calls never do;
                            plan 64: 'device removed' passes through SERVER_ERRORS;
                            sessionGone() after a 401, D6)
  onlineFriends.test.js     src/onlineFriends.js: the lists and their sort, the opponents (a
                            null peer, blocked, asked), offer(), ask / accept / block errors,
                            createStatusBeat (start, stop quiet and loud, hide, show, 'not
                            trusted', one timer), beatMs under half of the schema's c_fresh;
                            plan 74: mintCode / redeemCode, their error words, the code's time
  onlineInvites.test.js     src/onlineInvites.js (4.2): rows taken whole, the ring and m:ss from the
                            server's times, one incoming per friend, the topic's events, the error
                            words, load / accept / decline / expiry
  onlineInvitesPanel.test.js src/ui/onlineFriendsViews.js and tournamentPanel's ✉️ on
                            tests/support/panelDom.js: invite_list once linked, the topic it names,
                            ✉️ n on 🤝 Friends, the inviting friend first, Invite, accept, ✕,
                            Resend, nothing outside online mode, closed at the hand-off
  onlineJoinLink.test.js    the share link (4.3): joinLink, joinCodeFromSearch, withoutJoin, the
                            panel's `join` kept through sign-in, name and Retry, a gone room's
                            'onlineLinkExpired', Share's copy fallback
  onlineFriendsPanel.test.js src/ui/onlineFriendsViews.js and tournamentPanel's Friends
                            screen on tests/support/panelDom.js: the button and badge, each
                            section, ⋯ with Remove / Block asking twice, polls, an
                            opponent's row with only its ⋯ (Add friend inside), the not-paired screen, the beat (on at
                            link; off on ✕; a waiting device's stops itself; kept through the
                            race hand-off), and 3.6's hold/release harness: a call that
                            answers after the screen changed draws nothing, a refused action
                            reads the lists again, onPaired beats only with 🌐 on (18 tests)
  onlineAccount.test.js     src/onlineAccount.js: enter / claim / devices / remove /
                            pairCode / pair / leave on a fake net, every error key;
                            plan 64: the one-shot re-link after 'device removed', `removed`
                            only when the retry is waiting; a 401 retries only when
                            Auth dropped the session (D6)
  onlineAccountViews.test.js src/ui/onlineAccountViews.js: each screen, its errors and
                            strings; plan 64: onlineRemovedNote in place of onlineDemoted
  onlineLobby.test.js       src/onlineLobby.js: create / join / ask / answer / ready on a
                            fake net, auto new codes, Decline's new code, the version check,
                            finish / rematch / roomItem; plan 64: 'own room' to onlineErrOwnRoom,
                            the code clears; rejoin (resume skips the leave on
                            entry; over, offline and a refused channel keep the room;
                            notice)
  onlineLobbyViews.test.js  src/ui/onlineLobbyViews.js: each screen and its strings
  onlineReport.test.js      src/onlineRace.js's raceReport, createRaceReporter, reportLine
                            (2.5); the onlineAccount races() / historyRows view
  racePosts.test.js         Plan 61: a split-screen race queues no 🏆 post, the race-post
                            queue and sender are gone, clearRacePosts drops an old queue
  raceRun.test.js           Plan 61: a split-screen half keeps no run summary
                            (Play.runSummaryMode null for any match half)
  raceScoresOffBoard.test.js  Plan 61 in PGlite: no race score raises, makes or returns a 🏆
                            row (post, hold, release, online race, stale device, any level,
                            any require_run); a retraction row's score is refused too
  plan61Repair.test.js      db/plan61-repair.sql in PGlite: the repair, the plan61 copies,
                            undo_repair()
  retractions.test.js       own_retractions, dropRetracted, Play.dropRetractions before
                            pullBoardBests
  onlineEndedRejoin.test.js two real OnlineRace scenes on a 40 ms link: an ended side answers
                            a rewound peer that rejoined inside its dead socket's presence
                            linger; both seats, two sequences, plus two controls (2.7, AUD-107)
  onlineRace.test.js        src/onlineRace.js: start plan, countdown, the feed, the referee
                            (first on server time, the ready count, a ready taken back,
                            the rematch ask, the held referee; 5.2b AUD-143, AUD-144, AUD-147: the flap ceiling,
                            the answer rules, the quiet width), raceRoomItem; two simulated peers racing
                            through a level break to the end; pauseOverlay, createWakeLock, the
                            feed's hold / release / again
  onlinePause.test.js       src/onlineRace.js's createRacePause: two devices with the real
                            sender, inbox and feed on a simulated link (airplane mode, a
                            hidden tab, silence, presence, a one-way break, a lost resume
                            or cancel, solo after the other's end, stats; the feed's ghost hold;
                            a guest reloading on a new session at its saved round, both held
                            until Ready, one GO)
  onlineResume.test.js      2.3: the rewind event and reason, rejoin, effects.restoreLevel,
                            levelSnap, rewindOnHeard, the record (v2) and its store, resumePlan,
                            the floors, the rewind hold, the overlay; resumeOwner, the
                            store across two pages, pageTab, the knobs and keys
  onlineRaceScene.test.js   scenes/OnlineRace.js's wiring on a stand-in Play and a fake
                            transport (initRace, the host interface, the final line's
                            hold, the rematch restart, the pause host methods, the overlay
                            and Leave's double tap, the abandoned panel, the pill's paused
                            state, a pause before GO; a rewound scene, keepLevel, the other
                            side's restart, the final-line guard; the beat, stepping aside
                            on a frame / the wake / the beat, a reload keeping the owner,
                            Play's store and tab id, openPendingRace); Play's onFinishCrossed line and
                            awardLevelFirst
  onlinePanel.test.js       tournamentPanel's 🌐 view on tests/support/panelDom.js: mounts,
                            forced over Play, exits leave the room, keypad; the rejoin
                            (record read, lobby made with resume, the store handed on);
                            a live record (no rejoin, no leave, the line, one look again;
                            the look finding it free), a relaunch's stale record, Create
                            beside a live race
  onlineDevProject.test.js  onlineProjectConfig and ?onlinetest: dev hosts only, own keys,
                            off, blocked storage; devBoardProject / applyDevBoard: no board
                            on a dev host unless a test project or ?board=live (per tab)
  onlineSignOut.test.js     Sign out and a Sign in as another player leave online play only on
                            a device holding a session (Play.onlineSessionHeld /
                            onlineLeave); otherwise no client load
  savePanelStates.test.js   plan 44, the save panel in a fake DOM: signed out (Sign in | Create user,
                            ‹ Back), the Sign in preview and guest line, Create user and its code
                            popup, the dashboard, the (?) card, the Sign out confirm and its notes
  savePanelMerge.test.js    plan 44, Merge players…: both cards, the pick, this device kept
                            (merge_players(device, code), noteRename, forgetBoardCache), the code
                            kept (the old Load), "That's already you.", the 🌐 line only with a session
  schemaCheck.test.js       tools/schema_check.mjs: the stamp (blanked, idempotent),
                            the one read-only live call (an injected fetch), each
                            state it reports (current, fixture, other, none,
                            unreachable), push going ahead only on current and then
                            copying the fixture, the push's order (pushSteps: the
                            fixture before npm test), and the pasted comparison query
                            run in PGlite over the fixture
  deeplCheck.test.js        tools/deepl_check.mjs and tools/deepl/lib.mjs, offline (a stub fetch,
                            no key, no network): the pair lists, masking of placeholders, the
                            glossary read from TRANSLATION_NOTES.md, the batches and cache,
                            the report, the exit codes, and that the key is never printed
  push.test.js              tools/push.mjs run for real in a temp copy (stub git and
                            npm on PATH, the live check against a local server, never
                            Supabase): a push tests the committed tree then commits
                            and pushes; failing tests, a first push with no fixture,
                            an interrupt that reaches only the push, a dry run and
                            --no-schema-check each leave the tree as they should
                            (AUD-050); the 'sw' step stamps index.html and sw.js after
                            LAST_UPDATED, a BUILD for another VERSION refuses and puts the
                            tree back, --dry writes nothing
  sw.test.js                sw.js and tools/sw-off.js in node:vm with fake caches, fetch and
                            clients (plan 35, 3.1): early returns (cross-origin, non-GET,
                            Range, websocket, outside scope, ?nosw, unlisted), index.html
                            network first then the cached copy (a failure, a 404 or 500, past
                            3 s), a listed file from this build, then the previous build, then
                            the network, install (hash check, copy from the previous build, one
                            retry, a failed install), activate (keeps the previous build, never
                            deletes a cache it did not name), a throwing cache, unstamped
  swStamp.test.js           tools/sw_stamp.mjs on a temp copy of the tree: byte-identical
                            output for the same tree, one changed module gives a new BUILD and
                            only its own ?h=, a VERSION bump new ?v= URLs, every module in the
                            map and FILES, every asset the code names listed with its query,
                            an untracked stamped file refused, --check-if-stamped (AUD-155, 156)
  swClient.test.js          src/swClient.js and logic.js's worker parts: localHost, swMode (?sw,
                            ?nosw), workerScope, removeWorker (only this scope's worker, only
                            flappy-poop-* caches), registerWorker (once per page, one update()),
                            hardReloadGame with the network up, down and a hung unregister
  fsrs.test.js              src/fsrs.js against py-fsrs's test_review_card and
                            test_memo_state (on a harness with py-fsrs's learning
                            steps), the default weights, and properties over random
                            histories (S > 0, D in [1, 10], easy ≥ good ≥ hard, a
                            right answer never lowers S, a lapse never raises it)
  education.test.js         src/education.js: gradeFor (first sight = good), FSRS
                            schedule (new, the game sequence, missed, practice, the
                            365-day cap), the SM-2 records' conversion, pickCard in each context
                            (break, revive, browse) and its exclusions, cardCounts ==
                            what pickCard hands out, reviveStep (strikes, the choice,
                            the streak, Quit ('giveUp') only in strikes), reviveSettled,
                            tallyAnswer, eduShopPrices (rounded up), masteryByDeck
                            (retired cards out), createEduStore (records, badges, the
                            average, Clear on the same instance), dueCount, cardText.
                            Plan 25: a break's own order, counted cards before early
                            reviews, missed counts, the drain test with any recent gap,
                            unlockLevel, bury and the local day; plan 26 A2: the paid
                            record, the study record and the streak helpers (same
                            day, next day, a gap, the day before, month and year
                            ends; plan 27: a clock set ahead, the clock toggled);
                            plan 27: skipPractice (AUD-028); plan 28 Stage 3b:
                            skipNew, breakDecks (gut order, wrap, a retired card),
                            a break's scope, newAllowance held off, skipped new
                            cards, a break's two limits (the drain under newLeft /
                            dueLeft, beyond before practice, the most urgent first,
                            whole limits, counts and picks with the same options;
                            AUD-056, AUD-058)
  eduDays.test.js           Education's local days with TZ pinned to
                            America/Los_Angeles in its own process (plan 27):
                            skipUntil on the fall-back, spring and a normal day,
                            and Play's Skip on the fall-back day (AUD-029); pay once
                            a day across a local midnight inside one break (AUD-035)
  eduGateFuzz.test.js       plan 28 Stage 3b (audit 2026-11-16, AUD-056): a level
                            break's gate driven as Play and the quiz do, seeded
                            (answers, misses, the three Skips with the day's cap,
                            quizzes reopened, the clock, retired cards, N 3 / 5 /
                            all, duePerBreak 0 / 1 / 3 / 10 / none): the gate holds
                            exactly while a counted card is left; the counts are the
                            picks, kind by kind
  eduIntroPanel.test.js     the 📚 popup in a fake DOM (audit 2026-11-16, AUD-061,
                            AUD-063): New cards per level (pressed, its line, a
                            click stored, the focus kept, both languages), the click
                            lockout, the help line's duePerBreak, the per-day line
                            only with a cap, a close at a restart that does not call
                            back into the scene; its style takes the shared frame
                            (plan 28, 4.1); Show / Hide (4.2: each toggle's word and
                            its line in one button, a press stored once with the focus
                            kept, a reopen keeping it, the ring skipping a hidden
                            section, both languages)
  panelFrame.test.js        the DOM windows' shared frame (plan 28, 4.1): the safe-area
                            padding on four sides, the card never past the padded box
                            and never in vh, the width cap; a source check that the
                            four panels take it and no src/ui file keeps a vh card or
                            its own full-page backdrop
  cjkWrap.test.js           cjkUnits / wrapCjk (plan 28, 2.1): Chinese breaks between characters, a
                            number or Latin word whole, no line starting with "，" or ending with "“", a
                            name's dot and a dash never split, the text kept whole; Quiz's cjkWrap callback.
  superCards.test.js        The challenge cards (plan 34, deck super): 21 on their own
                            sources, never a quiz's new card, back like any due card
                            once met, masteryByDeck, pickSuperCard
  superQuestion.test.js     The challenge question (plan 34): tuning, reward and
                            penalty, floatY, course.superQPair (inside the level, its
                            own stream), armSuperQ, offerSuperQ and the hold, the
                            answer (saved, paid or charged, outside the tally and the
                            pilot), endSuperQ, a revive's re-arm, the Quiz offer
                            (lockout, Try, no way out) and the answer's verdicts
  questions.test.js         src/questions.js: decks, ids, a question and three
                            different options per card, text limits, a complete zh version on every live
                            card (trimmed, three different options, the Chinese limits, the small numbers
                            and years kept; plan 28), references cited and existing, enough live
                            cards per deck; plan 26: CARD_LINKS (1–3 per live card,
                            every term linked in its explanation, Wikipedia URLs)
                            and REFERENCE_DOIS (DOI shape, known references, Learn
                            more exactly when one exists); src/questionAudits.js (no stale audit,
                            cardHash, auditState); tools/audit_questions.mjs
  playEducation.test.js     Play's education rules in Node (tests/support/scenes.js):
                            a match half never latches education; 👥 / 📚 exclusion,
                            two tabs included; a test run saves no card and records
                            no event; 🔬 never in a test run; the revive's own
                            penalty; drainEduShare never rejects and follows 'rejected'
                            / 'not shared' / a rename answered false. Plan 25: an
                            education run's end syncs (a test run's does not); test
                            mode turned on after the start saves nothing; the 📚
                            glyph opens ("Your cards" again since plan 26's A2) on its
                            own pointer's release; a break's misses
                            asked again; the gate (every break
                            since plan 26); Quit (grading both ways).
                            Plan 26 A2: Skip (every kind of card, the cap on due
                            cards, the gate, a test run free, none outside a break),
                            Skip ▸ gone; a wrong
                            answer costs nothing; every card pays once a local day,
                            practice included; a test run pays every right answer;
                            the gate's line; the shop pill's place; the level
                            choice (steps, wrap, dropped, applied forward and back,
                            not full) and the top-level prices; the popup at each
                            start (launch: popup or run, by start); plan 28 Stage
                            3b: the gate (N new cards a visit, duePerBreak due
                            cards, a miss here on top; none in a test run, a match
                            or test mode), what a break counts (answers, retries,
                            each Skip, a quiz reopened), corn by kind, a beyond
                            card optional, Quit with new cards left, the level
                            choice reading the gate again (AUD-057), the 📚 count
                            never redrawn on a destroyed text (AUD-063); plan 28
                            5.1: every one-player break's poop at mid-height and
                            its banner at eduBreakLayout's titleY (a match's at
                            40%), a match half's pill at y 720
  pilot.test.js             the tester pilot end to end: Play's pilot methods, the
                            real stores and leaderboard.js calls and the real save and
                            education data panels, against db/schema.sql through
                            tests/support/postgrest.js: Sign in then Withdraw (merge
                            before or after), two devices, a new participation, the
                            queue emptied on join, the kept phase, an older notice
                            (Withdraw offered, nothing recorded or sent), an offline
                            Withdraw, Clear, the old unlock word never saved as a name (eduWordRetired)
  eduBoardSync.test.js      the 📚 board's sync end to end through the same stand-in:
                            a resend after another device's batch, a resend never
                            moving another player, the round probe, a merge of two
                            sharers, a wrong clock's badge day, sharing off then on,
                            two syncs both told to restart, the share store's rounds;
                            plan 28, 3.1a: a restored backup's runs never reach the
                            board (5 shared, a restore, 2 played: 7, not 12), and a
                            fold where one id restored the other's backup
  eduBackup.test.js         plan 28, 3.1a: the backup's fields (nothing that names the
                            player or the device), reading one back, every merge rule,
                            history (the cap, endRun, a restore; an older client's
                            write and sync sending only this device's runs and the 🤓
                            streak not restored: AUD-047), boardRecord, the
                            share store after a restore (before and after Stop then
                            Share), store.restore's summary and saved (blocked, full,
                            no storage)
  cornSpin.test.js          The quiz purse's corn spin (plan 34): purseSpinRate within
                            the glow's fade, coin-spin-quick, a sprite purse, the
                            spin on a payment, none on a Skip, stopped in a revive
  quiz.test.js              Quiz's rules in Node: a card under another overlay is
                            interrupted, nothing answered once the quiz is finishing,
                            the 🚩 never navigates the game's tab, tapLocked, the
                            numbers' explainer (plan 25); plan 26: the next wait,
                            caught up with Keep practicing, the purse; plan 26 A2:
                            Quit's warning on every card, holdFor's timer, the break's armed Quit held (breakQuitHeld, plan 35 4.6), the
                            ⭐ choice's own line, the already-earned note, Skip
                            (price, warning, lockout, keys, why it is dimmed); plan
                            28 Stage 3b: the stop before a due card past the gate
                            (more, Keep practicing, no count underlined)
  richText.test.js          src/richText.js: linkSpans (whole words, overlaps,
                            missing terms) and layoutRich (greedy wrap, centred
                            lines, parts that add up, links across a break)
  blockedStorage.test.js    Every read of localStorage throwing: src/ never touches it
                            outside the store; plan 35, 1.5 adds that the 📚 switch holds
                            across Play's restarts (a new store reads it back)
  jsonStore.test.js         src/store.js and the stores on it: storage is the truth,
                            a broken entry reads as empty, memory when storage throws
                            or is full, another tab's Clear holds, and a tab behind on a
                            failed write takes the other tab's newer one (AUD-087)
  resync.test.js            createResync (two triggers send once, a failed send is retried,
                            the 30 s gap, online and a show together) and Play's resyncOnline /
                            resyncVisibility in and out of a match, the wiring
  privacy.test.js           no local-only path tracked (meta/, .claude/plans/,
                            Claude outputs/, row dumps) and no player id from
                            meta/db-backups in a tracked
                            file (failures name a fingerprint, never the id);
                            tools/privacy_scan.mjs's helpers
  sha256.test.js            sha256 / hmacSha256 against FIPS and RFC 4231 vectors and
                            Node's crypto; user codes sign and load without
                            crypto.subtle (plain http)
  tournamentLobby.test.js   the tournament lobby's opening rows: a player with a username
                            is row 1, none gives two guests; plan 74: Recent, a guest's
                            name, Up next, Same players; guest Save (where it shows, the
                            field's refusals, the board's taken / no answer, Copy in the
                            tap, the code card through −, ✕ and Start, Code, the pad ring,
                            the host's save byte-identical)
  tournament.test.js        src/tournament.js: brackets for 2–8 players, races and
                            byes, the bronze match, recordResult's refusals, seeding
                            (reseed, reshuffle, the lock), raceOutcome, the code
                            claim, the race's own level table, tournamentPayload
  tournamentNames.test.js   guest names: the word lists, every name fits a username,
                            rollGuestName (seeded, rerolled in the lobby), cleanGuestName
  tournamentRecent.test.js  plan 74: Recent (record, slide, the 24 h / 7 day / 8 limits,
                            prune, clear), rosterStore, and a scan that only it and
                            config.js name the two keys
  versusStart.test.js       plan 74, 1.1: msToGo / countTapVerdict, the count's lock,
                            Too early / Perfect start, one call per GO, the match
                            start's count, the online race keeping the after-GO window
  support/                  not test files (the glob is tests/**/*.test.js): png.js (a small PNG reader for
                            the asset tests), bootTrap.js
                            (index.html's inline trap on a fake window and document, its one
                            import() a call to `importSplash`), scenes.js
                            (a scene in Node: Object.create(Scene.prototype), sinks,
                            fakeStorage, registry), postgrest.js (a PostgREST stand-in
                            over PGlite that answers only LEADERBOARD.dataApi, with
                            Supabase's roles and default grants), dom.js (a fake DOM
                            for the DOM panels; appendChild, remove, files, href and
                            download since plan 28, 3.1b), panelDom.js (the DOM the 🌐 view
                            tests need on top of it, plan 39, 1.6c)
  fixtures/schema-applied.sql  db/schema.sql as last applied to the live database
                            (main's b497a0c until the next apply); the upgrade test
                            starts from it. Never edited by hand: npm run push copies
                            db/schema.sql over it once the live stamp matches, before
                            it runs the tests
  research.test.js          src/research.js: answerEvent's fields (exactly the
                            server's list in db/schema.sql), cleanEvent, the consent
                            store, the queue; RESEARCH.md names every field and the
                            consent version, and holds no email address
  scenes.test.js            no scene method is named after a Phaser.Scene property
                            (add, load, input, time, render, …): such a method is
                            shadowed by the plugin and throws inside create(), which
                            freezes the game loop. Node never runs scenes, so this is
                            the only place to catch it. Also: no scene / ui module
                            reads GAME_WIDTH (the field is this.scale.width), and
                            Play.js reads this.scale.width only to fit the field (its
                            world is this.fieldW: a half of the canvas in a match).
  smoke_run.test.js         tools/smoke_run.mjs and tools/smoke_map.mjs: the old lock, busy
                            check, server handling, --changed mapping, exit codes, the summary format
                            (with its ARTIFACTS line); every smoke section is placed in MAP or ALWAYS.
  smoke_artifacts.test.js   tools/smoke_artifacts.mjs (14 tests): folder choice and pruning, file names,
                            the capped console buffer, the report text, the timeout wrapper.
  tools.test.js             npm run smoke points at headless_check.mjs; its OVERLAYS
                            (Boot, Play, new Play('PlayB'), Over and Versus excluded)
                            map equals the overlay scenes registered in main.js; its
                            SECTIONS (unique, described, needs pointing backwards) match
                            the file's section() calls in order; the gamepad stub precedes
                            the page load and the leaderboard muzzle sits unwrapped between
                            the run and farts sections (so every --only subset is muzzled);
                            parseArgs / expandOnly
  orphans.test.js           the orphan audit, sources read as text (comments stripped;
                            tests never count as a use): every src/ export is used by src/
                            or tools/, every config knob is read in src/, every UI string
                            key is named outside the catalog, every texture Boot loads is
                            drawn, every overlay is in ui/overlayStack.js
                            OVERLAY_SCENES (which chromeArgs / padTop read) and
                            launched. Kept-on-purpose items sit in its allowlists with a
                            reason (ALLOWED_EXPORTS: the test hooks); an entry that stops
                            being true fails; self-tests prove each scanner can fail
  tutorialLinks.test.js     The in-game tutorial links (plan 80): every slug is a page in this tree, a new tab only
  tutorialShots.test.js     tools/tutorial_shots.mjs (plan 78): spec checks and refusals
                            (no live board, no ?onlinetest), image names, pins, --check
                            on temp fixtures (missing, unlinked, over-size, Liquid), the
                            busy guard on smoke locks and slots, the muted Chrome, and that
                            tools/tutorial_helpers.mjs parses

.github/ISSUE_TEMPLATE/     GitHub issue forms: bug.yml and feature.yml opened from
                            Feedback; education.yml (plan 28: a card report, a broken link, an idea; label `education`) from the
                            🚩 on an education quiz card, which fills in its card-id
                            and version fields; config.yml allows blank issues.

tools/
  make_placeholders.py      Regenerates pipe / villi / ceiling / ground, and plan 34's
                            question.png (the challenge bubble, 230 px, a see-through
                            placeholder, line widths scaled from the 384 px look) only while it is missing (icons
                            moved to process_art.py); ceiling.png is the ground's
                            mirror (ceiling_strip), drawn by the game as its own
                            strip over the pipes; a cream backdrop from each
                            screen edge to BAR_FRAC of the shortest fringe tip
                            sits behind everything; fingers run off the
                            edges / behind the strips (villi_band min_frac) and
                            their lumen-side tips undulate (BACK_WAVE on the
                            fringes, FRONT_WAVE in the strips' TIP_ZONE). Must
                            not overwrite poop.png. Run only when you intend to.
  advent_preview.py         Gate A mock-up sheets for the December art (plan 17): draft art on the real game art at
                            in-game size, with checks that every twin keeps its stock body edges; writes outside the tree.
  process_art.py            Crops assets/src/ drawings into 192x192 contract PNGs (SIZE 192; plan 17 adds the santa twins:
                            same-body-scale mode for the poop set, --body-like for the bacterium, --anchor for the snow;
                            drawn at spriteDisplayScale 0.5 → 96 logical px, art at 2x);
                            runs oxipng -o 4 --strip safe after Pillow's optimized save
                            when oxipng is installed;
                            plan 59: the `ornaments` item entry and a `tile` mode for the two floor-snow tiles
                            (ground-snow-back / -front: fixed crop box 256,260,3136,772, scale 0.5, no bbox
                            crop, keeps the seam; run only through --only, like plan 17's December entries);
                            plan 60: the bean-twin mode's `scale` key (bean-holly 0.85, 294 px canvas);
                            the poop set (alive / dead / stink1 / stink2 / falling /
                            stink-falling1 / stink-falling2 / scared / stink-scared1 /
                            stink-scared2 / fart / speech) shares
                            one body scale and centre, stink / falling / fart /
                            speech on bigger squares; bean.png from Kidney_Bean.png,
                            postbiotic.png from Postbiotic.png, mystery-icon.png from
                            MysteryBox_Icon.png; process_sheet cuts MysteryBox.gif's
                            frames on one shared square into the mystery.png strip (192 px frames)
                            and CornKernel.gif's into the coin.png strip (106 px frames);
                            process_icons cuts icon-192 / icon-512 (padded to the
                            maskable safe zone) and apple-touch-icon (full bleed)
                            from FlappyPoopAppArt.png.
                            Arcade circles use scaledCircleBody (Phaser source pixels).
  publish_plans.py          The owner's pinned plans page (17 Dec 2026): renders .claude/plans/ (roadmap,
                            conventions, every plan on it) into Claude outputs/plans/index.html; a session
                            publishes it at each stop ("The plans page" under How to work on it).
  smoke_shards.mjs          plan 75: needsGroups (sections chained by needs stay together) and
                            planShards (longest first onto the lightest shard, by smoke_times.json).
  smoke_times.json          each section's seconds in a serial full run; refresh from a serial run's
                            "section times (s):" line.
  load_burn.mjs             node tools/load_burn.mjs <cores> [--max=50m]: busy CPU load for timing proofs.
  serve.py                  npm start: bind 0.0.0.0:8000 (--port, --root: plan 75, threaded), print laptop + phone URLs;
                            NoStoreHandler sends Cache-Control: no-store on every
                            response so a reload never serves a mix of cached and
                            fresh ES modules (an old scene with a new config.js
                            once looked like a broken leaderboard). Pages caches
                            ~10 min: Settings → Reload game there.
  push.mjs                  npm run push: asks the live database for schema_version()
                            (tools/schema_check.mjs, one read-only call) and stops
                            unless it is this db/schema.sql's stamp; stamps
                            LAST_UPDATED in src/logic.js with the current local time,
                            copies db/schema.sql over tests/fixtures/schema-applied.sql
                            when they differ, then runs npm test on that tree, the one
                            it commits (plan 28, 3.0: the order is pushSteps in
                            schema_check.mjs); a failed or interrupted test run (a
                            signal while npm test runs is remembered, then the run
                            fails: AUD-050) puts the stamp and the fixture back and
                            exits. Right after the stamp, an 'sw' step (pushSteps) runs tools/sw_stamp.mjs
                            (writeStamp, then checkStamp); a problem puts the tree back and exits.
                            It commits src/logic.js, index.html and sw.js (and the fixture) and pushes main. Refuses a
                            dirty tree or a non-main branch; --dry skips commit +
                            push and puts the stamp and the fixture back (the tree as
                            it was); --no-schema-check skips the live check and leaves
                            the fixture. tests/push.test.js runs it in a temp copy
                            with stub git and npm and a local stamp server.
  sw_stamp.mjs              The service worker's stamp (plan 35, 3.1), written by npm run push
                            right after LAST_UPDATED: index.html's import map (every module at
                            src/<path>.js?h=<first 10 hex of its SHA-256>, after the charset meta,
                            before every script) and the ?h= on the main tag and the modulepreload
                            hrefs; sw.js's BUILD (<VERSION>-<10 hex>) and FILES (URL as the page
                            asks for it, SHA-256). checkStamp refuses a BUILD for another VERSION,
                            a module or asset the code names but FILES lacks, a stale hash, and a
                            stamped file git does not track (untrackedPaths: push commits tracked
                            files only, so it would 404 at install; judged only for a root that is
                            the top of a git work tree; AUD-155). isStamped tells a stamped tree.
                            An sw.js holding FLAPPY_SW_OFF is left alone. node tools/sw_stamp.mjs
                            [--check] [--check-if-stamped] [--root=DIR] (the second passes an unstamped
                            tree, and holds a stamped one to --check). tests/swStamp.test.js.
  git-hooks/pre-push        Tracked, installed by hand: cp tools/git-hooks/pre-push
                            .git/hooks/pre-push (like the local pre-commit). Refuses a plain
                            git push of main when the stamp is stale (--check-if-stamped); npm run
                            push restamps first, so it passes; an unstamped tree passes;
                            --no-verify bypasses (AUD-156).
  sw-off.js                 The kill switch: copy it over sw.js and push (see "Service worker").
                            Deletes flappy-poop-* caches, unregisters itself, reloads its pages.
  sw_check.mjs              node tools/sw_check.mjs: the worker in a real browser, 51 checks. It
                            stamps its own temp copy of the tree, serves it on 127.0.0.1:8036 (open
                            with ?sw) and starts its own headless Chrome with the jsDelivr CDN and
                            *.supabase.co unresolvable. Check 1's probe aims at the shipped Supabase URL, read in Node, and a check confirms the page booted with no board on a dev host (763a8ce). Covers registration after the lazy sounds,
                            an offline launch, a same-VERSION push, a VERSION bump, Reload online
                            and offline, ?nosw, the kill switch, and that no cross-origin request
                            passes through the worker. Run it with the four smoke slots held
                            (smoke_run.mjs slot take --owner swcheck --n 4), never beside a smoke.
  schema_check.mjs          npm run schema:check: which db/schema.sql the live database
                            last ran (its schema_version(), one read-only call): this
                            file, the fixture's (this file has changes to apply),
                            another, or none yet. --query [--detail] prints a
                            read-only query for Supabase's SQL editor and the value it
                            shows when the live database holds the fixture's schema
                            (for a database with no stamp yet). npm run schema:stamp
                            (--stamp) rewrites the stamp after an edit.
  privacy_scan.mjs          Where a player id or username appears (plan 21, P1): the
                            working tree (ignored files too: meta/db-backups,
                            .claude/plans), every commit (git log --all -S), and with
                            --issues GitHub Issues (sends the term to GitHub). Prints
                            file:line / commit locations and a sha256 fingerprint, never
                            the id, name or lines. Read a secret from stdin (`-`). Exit 1
                            on a hit. tests/privacy.test.js uses its helpers
                            (forbiddenPaths: the paths git must never track; its
                            folders in any case at the root, AUD-035).
  audit_questions.mjs       The question bank's audits (plan 21): list (unaudited and
                            stale cards), report [--out=f] (a markdown review sheet:
                            the checklist, every card with its status and hash, the
                            references and who cites them), mark <ids> --by="Name"
                            [--note=…] [--on=YYYY-MM-DD], unmark <ids>. mark / unmark
                            rewrite only src/questionAudits.js's block and read it back.
  deepl_check.mjs           node tools/deepl_check.mjs (plan 58): a second opinion on the zh strings from
                            DeepL, a flag-raiser and not the judge. --back (default) puts our zh into
                            English beside our en; --forward puts our en into zh beside ours, through a
                            DeepL glossary built from TRANSLATION_NOTES.md's two glossary tables;
                            --both runs both. --only=i18n,cards,changelog, --keys=<id,id> (i18n:shopCoins,
                            card:ST-01:q, changelog:0.38.1:0, or a prefix ending in *), --changed,
                            --limit=N, --dry-run (no key, no network), --no-glossary, --out=<dir>.
                            Key from DEEPL_AUTH_KEY or ~/.config/deepl/key, never printed. Reports,
                            cache.json and last-pairs-<branch>.json go to the main checkout's gitignored
                            `Claude outputs/translation-checks/`. Exit 0 done, 1 bad arguments, 2 no key,
                            3 quota, 4 DeepL or network failed. tests/deeplCheck.test.js.
  deepl/lib.mjs             Its pure helpers (pairs, masking, glossary parsing, batches, cache keys,
                            placeholder and glossary checks, report text); no network, no key.
  tutorial_shots.mjs        node tools/tutorial_shots.mjs <slug> [--only=<step id>] shoots a README
                            tutorial from docs/tutorials/specs/<slug>.json into
                            docs/tutorials/img/<slug>/NN-<id>.webp (headless Chrome, muted, its own
                            server on a free port, the clock pinned, the live board blocked, every
                            board and room stubbed); --check <slug|all> checks pages, specs and
                            images (links, 150 KB each, 6 MB in all); exits 2 "busy" while a smoke
                            holds Chrome. Not part of the smoke. tests/tutorialShots.test.js.
  tutorial_helpers.mjs      `globalThis.tut` injected into each shot: seedSave, stubBoard, clickText,
                            roomLobby, onlineRace, tournament, dailyToPiece, trials.
  supabase_stubs.mjs        The one PGlite preamble: roles with Supabase's default privileges,
                            and the auth / realtime stand-ins. Every PGlite boot uses it;
                            schema_check.mjs imports it lazily so push.mjs needs no more files.
  online_test_link.mjs      Prints the ?onlinetest phone link for a test project from an env
                            file (plan 39, 1.6c); the repo never holds a project's URL or key.
  online_live_check.mjs     The live check of the online schema (plan 39): --env <file> for a test
                            project, --live for the live project after the paste. Throwaway ids start
                            CHECK_ID_PREFIX ('chk39'); TEARDOWN_SQL also deletes their matches,
                            online_trust and online_profiles rows and is printed at every end,
                            a pass included (AUD-140). Step 8 waits DECLINE_WAIT_MS (2.5 s)
                            after minting before it declines, past answer_guest's 2 s decline
                            pacing (AUD-136; plan 39, 5.3b). Four anonymous
                            sessions, fourteen PASS/FAIL lines (line 12: friends and status; line 13:
                            invites; line 14: teardown; a test project expects 13 of 14, live 14 of 14); each session unlinks itself; never a
                            secret key. tests/onlineLiveCheck.test.js covers it.
  smoke_run.mjs             npm run smoke:run [-- --only=a,b | --changed[=base] | --date=YYYY-MM-DD |
                            --force | --wait=<s> | --stall=<s> | --artifacts=<dir> |
                            --shards=auto|1-4 | --snapshot=<rev>]: wraps headless_check.mjs for agents
                            (plan 75). Four Chrome slots for the whole Mac (/tmp/flappy-smoke.slots;
                            a run takes one per shard and waits up to --wait=600 s for them, then ends
                            busy); auto splits a full run into 4 shards (2 when only 2 slots are free,
                            never 3) by tools/smoke_shards.mjs and tools/smoke_times.json; a busy
                            check for sw_check, screenshot drivers and any headless Chrome not on a
                            held slot; --snapshot runs a commit from a temp copy on a free port; uses
                            the server at --url (default http://localhost:8000) or starts
                            tools/serve.py --port --root and stops only that one;
                            refuses a server serving another checkout; a 3-minute stall watchdog.
                            Prints LOG: and SUMMARY: paths first, ends with at most 15 lines (RESULT
                            pass|fail|error|busy|none, COMMAND, COUNTS, FAILED, FIRST FAILURE, LOG,
                            NOTE; plus an ARTIFACTS: line when a section failed). Exit 0 pass, 1 fail,
                            2 error, 3 busy, 4 none. --changed maps the
                            files changed since the merge-base with main (default; committed,
                            uncommitted, untracked) to sections; a file outside src/scenes and
                            src/ui, Play.js, main.js or an unmapped one selects the full set, which
                            --changed runs nothing for (RESULT: none, deferred to the tip's full run,
                            plan 65 A9); only tests/ and .md changes also mean RESULT: none. A subset always runs at least 21
                            sections (about 4.5 min; one panel's subset took 7.5 min on 8 Dec):
                            sections without `needs` pull in every one before them. A full run that passed on the same clean tree in the last
                            24 h ends with RESULT: pass (recorded) unless --force.
  smoke_artifacts.mjs       the pure helpers behind a failed section's evidence (plan 69): the folder
                            (--artifacts=<dir> or FLAPPY_SMOKE_ARTIFACTS, never pruned; else
                            os.tmpdir()/flappy-smoke-artifacts-<run id>, the 5 newest kept), file
                            names, the capped console buffer, the report text and a timeout
                            wrapper. Node built-ins only; tests/smoke_artifacts.test.js covers it.
  smoke_map.mjs             MAP (every src/scenes and src/ui file to section names or 'full') and
                            ALWAYS (sections added to every subset). A new smoke section fails
                            tests/smoke_run.test.js until it is placed.
  headless_check.mjs        npm run smoke [url] [--list] [--only=a,b] [--date=YYYY-MM-DD]
                            [--artifacts=<dir>]: the checks run in
                            named sections (SECTIONS, in run order, each printing its check
                            count); --list shows them; --only runs those plus what they
                            need (needs omitted = every earlier section; [] = passes alone,
                            set only once shown), skipping and never reordering; the
                            hermetic stubs, the boot wait and the leaderboard muzzle sit
                            outside every section (the live guard too: *supabase.co* blocked
                            before the first load, the page booted with no board, and a
                            last check that no request or socket reached LIVE_HOST), and so does the clock pin (plan 17: SMOKE_PIN_DAY,
                            pinOffset, clockStubSource; the page's Date and this process's Date.now run
                            from the pinned noon UTC, a section may pin its own day, --date overrides all;
                            the `christmas` section checks December on a 5 Dec pin), and so does startEducationRun (plan 26
                            A2): every education section starts its runs through it (a
                            settled ready screen, a start, the 📚 popup's Play once its
                            click lockout is over; a check fails when the run is not an
                            education run, or 📚 was on and no popup opened: AUD-035). The boot wait goes through the loading
                            splash: a card shows, Continue lights up and glows, Play waits,
                            → changes the card, Space down alone does nothing, its release
                            continues; then the splash is gone and the ready screen did
                            not start a run. It launches headless Chrome (CHROME env
                            overrides the path), drives the running game over the
                            DevTools protocol through globalThis.__flappy (opted in
                            before load, so any --url works; waitOver() waits for the Over
                            scene, the game-clock delay then a poll of 5 s at most, instead
                            of a fixed time after a death: AUD-148), and fails
                            on a page exception, a stalled __flappy.loop.frame, or an
                            overlay that does not open / close. Covers every overlay in
                            OVERLAYS (tests/tools.test.js keeps that list equal to
                            main.js), a run start, leaderboard mid-run pause, and a
                            close-and-reopen race, the six lazy sounds loading after Play's first frame
                            (plan 35, 2.3), plus the mystery box (level 3's
                            still first box, a still rolled level-3 box, a bobbing
                            level-4 box, the spin pausing, forced draws,
                            the full-bag fallback, and a skip into level 4's break), coins
                            (a rolled coin bobbing like fiber, the purse and its HUD row,
                            the coin draws, buyItem with a full bag, level 1's
                            kernel past its last pair at half size, a later level's
                            kernel deferred past a bean and brought back after a
                            respawn's clear, fiber for 1, the coin row over the
                            bean row and the stacking, a still fiber pulsing with
                            its hitbox held, a single-player death clearing coins
                            and power-ups with Over counting the coins, an empty
                            purse at Home and in the next run, a match crash
                            keeping 90 % of the coins and clearing the power-ups),
                            the shop (the 💰 pill and hint, rows bought by real taps, a
                            greyed row, the reveal over the panel while paused, ✕, a tap
                            outside without continuing, the super bean filling the bag,
                            RT, the controller ring, the empty purse at level 4's break),
                            and
                            test mode (trigger word, start level, Invincible, Settings
                            power-ups, nothing recorded, Exit latch, normal run after;
                            a test run's Over has no Share), and the game-over share
                            (no save hint, the 1080x1350 share card and its pixels:
                            dark fill, pink frame, tan poop frame with the poop; a
                            real tap on Share through a stubbed
                            navigator.share, cancel, download fallback, Home; a real
                            click on Play again reaches 'playing' in at least
                            againSlideMs and under launchSlideMs, plan 35, 4.1), and
                            the controller through Play.padDown / padNav (plugin
                            wiring, A / Menu / B / RT / Y, an overlay under A and B,
                            the save panel, the tray ring, the game-over ring and
                            Share, every overlay's ring, Settings / Language /
                            Feedback / About through the ring), and the wide field
                            (a 1800x1000 viewport re-fits the ready screen to 2304
                            px: world widths, column chrome, poop at 25 %, right-
                            edge spawns, the pre-fill at a run start / fart end /
                            skip and its sweep-in (edge + invisible + unpowered,
                            mid-sweep, settled opaque at exact spacing), a super
                            fart carried over the finish line (no pairs during
                            the break, one pre-fill after it),
                            centred Settings closed by a click on the
                            wide world, a mid-run resize deferred until Home; the
                            phone field's pre-fill is one edge pair; a phone
                            rotation: portrait 720 → landscape cap → back, a
                            mid-run rotation pauses in the old field and re-fits
                            at Home), and two players (A: the 👥 toggle on a
                            1800×1000 window, and in portrait the 🌐 window over
                            Play (locked on, no run; plan 39, 1.6c), the lobby it opens
                            (two guests, Start ready), a race's join screen with its
                            two halves and cameras, claims and refusals, the
                            countdown, five identical pairs on both halves, inputs
                            routed by device, leaving, the pad's B in the lobby, the
                            flag ignored in portrait; B: the shared pause, the first one over a
                            level's line waiting (+25 and its popup, "Waiting for
                            P2…" with no shade; Settings from the break pauses the
                            other half; its tap and a pad's B do not end the break,
                            Menu / B pause and lift the other; P1 shopping while P2
                            plays on, P2's strip never reaching P1's shop, B closing
                            it), the other's arrival
                            (no +25 and no popup for the second, its coins paid;
                            hints hidden through the beat, a tap then ignored), "Tap
                            when ready" on both with no count until both are ready
                            (pulsing under its glow; "Tap again to un-ready" while
                            ready), P1's open
                            shop holding the start ("Waiting for P1…" on P2, its tap
                            ignored, P1's power key closing the shop), P2's tap
                            starting the count, Settings holding it, GO starting
                            level 2 on both as it shows, with equal distances and
                            each ghost on the other's poop, the catch-up draws at
                            15 / 30 / 0 behind, a crash as a respawn (the −N popup,
                            the halted world, the cleared field and finish line, the
                            glide, a shared pause mid-blink, Settings mid-respawn,
                            the restart with grace and a centred pair, the 0 floor),
                            the first finisher waiting under its banner while its
                            tray / tap / d-pad still pause and resume the other, the
                            end when both are out with no Over and nothing recorded,
                            the panel's 💀 and 🏁 rows (P1 first out wins on its
                            +25), rematches (Versus.rematch) for the fewer-crashes
                            tiebreak (P2 pinned 25 higher), the tournament table,
                            named races decided on 🏁 and then the final line,
                            Continue handing the race on; C: the ghost at the distance
                            gap with the live face, level, past the range, the rival
                            marker, the crash face and blink on the ghost, P2's
                            distance against its real next pair after a respawn
                            and after a fart, the fade-out once the other's run
                            ends; lobbyToRace / leaveVersus enter and leave them),
                            the tournament (the lobby and its help, a 3-player
                            roster, the pad's ring and A / B in the panel, seeding
                            by ↓, 🎲 and a real mouse drag, the 🏅 pill only once
                            both wait at a line and its read-only peek, Bracket on
                            a result panel recording the race, Continue to the
                            podium and the 🏅 queue / post, Continue straight into
                            the next race, Abandon to the lobby, a 2-player Final
                            with no 🥉 and nothing saved, an all-guest one; plan 74: Up next
                            before each race, a named guest, Recent's one-tap seat and "Same
                            players as last time" across a reload; the count's "Too early!"
                            and "Perfect start!" calls in versus-match; plan 61: the races queue no 🏆 post and no race run). The
                            viewport is pinned to 720x1280 before load
                            (Emulation.setDeviceMetricsOverride) so the rest is
                            the phone field; tapAt maps through the live
                            __flappy.scale size. The page's
                            navigator.getGamepads is stubbed to [] before load: a
                            pad paired to the machine is visible to headless Chrome
                            and its presses would otherwise reach the game.
                            The education sections (plan 21, last, each putting the
                            device back): education-unlock (📚 for everyone, the old word refused, the off switch,
                            the three switches, nothing recorded), education-quiz (the
                            pill, answers by tap / key / pad, coins, every card's fit
                            both ways, the buttons and keys, the counts on the pill
                            and the card, the tally and its "This run" card, the 🚩,
                            the sounds, which wait up to 5 s for the lazy quiz sounds, the level's prices), education-revive (every
                            revive path: the pause, the refill under the card, Fly
                            on, a level's end, a wide field, a test run's quiz),
                            education-over (the tally, the bonus quiz, the badges
                            and the profile's section, the scroll band, the 📚
                            board's sending, Clear), education-share (the Education
                            data panel, the 📚 tab, the profiles' sections, the
                            tester pilot: join, record, send, withdraw; the
                            invitation, and Enter in the invite field joining
                            nothing), education-backup (plan 28, 3.1b: Back up with
                            the share sheet stubbed, the file restored twice, the
                            cards deleted and restored with 0 runs for the 📚 board,
                            375 px, restore off over a paused run, Clear's cards
                            note), then blocked-storage (every read of
                            localStorage throwing: the game still starts and plays)
                            and invite-link (a page loaded with ?invite= opens the
                            panel with the code, the address cleaned, the code filled again
                            when the panel reopens after a close), run-stats
                            (plan 30; part 4: a split-screen race through Chrome's own input
                            flaps each half from its own presses, and since plan 61 keeps no race
                            summary), streaks (plan 34: a day counted by a run and
                            by a Daily, the 🌞 / 📚 numbers, the profile rows, Clear)
                            and education-superq (plan 34: the bubble between two
                            equal still pairs, its float, flown past, the hold, the
                            lockout incl. Esc, Decline, Try, a right and a wrong
                            answer, the art on a second offer). The 📚
                            board's and the pilot's calls are stubbed at boot
                            (globalThis.__edu / __eduAnswer), like the career's.
                            OVERLAYS lists Quiz; NEEDS_RUN keeps the ready-screen
                            overlay loops off it. NEEDS_DAILY does the same for
                            santapick, which opens only over the Daily popup. Plan 35's skip-splash (4.2: the setting off then on, Continue pressed by itself, the failed splash not) and its other sections: phaser-fallback
                            (the page reloaded with the CDN blocked, then stalled, boots from
                            assets/vendor/; both blocked, the splash reads Couldn't load and a
                            tap reloads; then back on the CDN) and error-card (an error thrown
                            in a frame shows the card, mid-run pausing the run first; Keep
                            playing restarts a stopped loop; the bug form carries the error
                            with no links; a rejection while the loop runs is only kept).
                            Plan 39's online-client: nothing of assets/vendor/supabase.js
                            asked for since the boot; blocked, loadSupabase() rejects with
                            onlineLoadFailed and no card; unblocked, one same-origin request
                            at the pin gives supabase.createClient. Plan 35's resync
                            (after online-client), the live board blocked: two online
                            events in a row sync once, the next after it settles syncs
                            again; a show syncs after a 31 s hide, not a 1 s one; a
                            restart keeps the one guard and leaves one online listener.
                            Plan 39's online-race (last; no network): the real OnlineRace
                            scene against a scripted guest with its own referee and a 40 ms
                            link: the purse under the opponent's pill, the wait timer and
                            Keep waiting, the shared count and GO, one outcome on both, the
                            results panel, Rematch's states and round 2, Leave back to
                            single player; 31 checks, the last three on the results panel's real Add as a
                            friend button (3.6).
                            Plan 39's online-reload: the guest's reload restarts the race at
                            level 2's start; then a real page reload with a stand-in (plan 61:
                            an old client's race-post queue planted before it is gone after it)
                            transport: the 🌐 window rejoins, the race is back rewound, both
                            Ready, one GO, level 2 from its first pair with the kept numbers,
                            the end, the record gone. 2.3b adds a relaunch (the tab id
                            gone, the record's beat a minute old: the window rejoins, the
                            record is this page's and beaten every second) and a takeover
                            (another page's fresh record: this page steps aside, the
                            transport closed, no leave_room).
                            Plan 39's online-friends (3.3, 17 checks): the 🌐 home's 🤝 Friends and its
                            badge, the Friends screen's sections and ⋯, Add friend, and the beat on a stand-in
                            transport.
                            Plan 39's online-invites (4.2): on a 320 phone and a stand-in transport, invite_list
                            and its topic, ✉️ n on 🤝 Friends, the inviting friend first with a 16-character
                            name (the buttons wrap inside the row), accept to the guest's ready screen, Invite,
                            the wait, a no and Resend in the same room. Plan 39's online-join-link (4.3): the
                            real page opened at ?join= takes the code out of the address, opens 🌐, keeps it
                            through a failed sign-in, joins on Retry; a gone room says the link expired.
                            Plan 33's trials section (4.4): each date on a fresh page with the board's
                            calls stubbed (31 Dec no 💪; 1 Jan the 💪, no Advent button, the locks, the
                            top 10, a normal Squeeze run to Over's place, Retry, 💪 Trials, the profile,
                            then all seven in test mode storing nothing; 15 Jan still open).
                            Full smoke: 47 sections, 1208 checks, about 20 min (plan 33, 7.1, 17 Dec,
                            at 0.41.2 with the machine under load; plan 65 timed 1134 checks and about
                            16 min on 46 sections, 8 Dec). Its first full run that day failed 13 checks:
                            three test-mode trials took the start (no "would not start" line) and
                            never began; the section alone passed 82 of 82 and the next full run
                            passed. Cause not shown (load near 14 and another project's headless
                            Chrome; inferred): plan 62's 18 Dec wave, zone T.
                            Zero dependencies (fetch + WebSocket).

docs/                       Living specs kept with the code: save-code-spec.md (the
                            user code, fp1.<payload>.<sig>), finish-divider.svg.
  tutorials/                The README's step-by-step tutorials (plan 78): <slug>.md pages,
                            index.json (the slugs), specs/<slug>.json (what each step shoots)
                            and img/<slug>/ (the shots, never edited by hand).
.claude/plans/              Live build plans numbered in build order
                            (NN-name.plan.md), indexed by ROADMAP.md (live rows only,
                            order, dependencies, open decisions, plus an "Open items
                            from archived plans" table). Local only: gitignored and
                            untracked since 12 Nov (plan 21, P1), because plans can
                            quote players; tests/privacy.test.js keeps it so. A new
                            plan takes the next free number and a ROADMAP row; when
                            Status is complete, move it into Archive/ and mark its row.
                            Each plan opens with a Progress (resume here) roadmap,
                            updated and timestamped at every sub-task. Also at the top
                            level: ROADMAP-history-2026-11-25.md (rows of done plans,
                            old banners and lists, moved verbatim),
                            ROADMAP-conventions.md (the planning rules),
                            decisions.csv (the decision log), a plan's NN-log.md,
                            ADMIN.md (the chief-of-staff's ledger), and the tool
                            folders 26-tools/ and 30-tools/. Themes merged into one plan (50 versus, 51
                            accessibility, 52 sound, 53 run modes and inspect) send
                            their members to Archive/ unedited.
.claude/plans/Archive/      Completed and merged-away plans (historical record +
                            decision log), flat: entries are cited by path, never
                            renamed. INDEX.md groups every entry by theme with why it
                            is archived. Finished plans' NN-logs/ and NN-previews/
                            folders live here too. Don't edit archived plans.
.claude/skills/audit-repo/   The repo audit procedure as a Claude skill (/audit-repo):
                            SKILL.md (phases, hard rules), zones.md (which zone owns
                            which file: add new src/ files there), prompts.md,
                            report-format.md, follow-up.md, examples.md. Local
                            only: untracked, so a fresh clone does not have it.
.claude/audits/             ACCEPTED.md (accepted risks, kept across audits) and one
                            dated folder per audit (report, findings, repro tests).
                            Written by the audit's lead only; untracked until
                            Michael decides.
meta/                       Local-only project notes and reports (gitignored;
                            never commit).
Claude outputs/             Michael's private hand-over notes (gitignored; never
                            commit, and never edit, move or delete what is in it).
```

## Rules the code depends on

1. **Phaser-free logic stays in `src/logic.js`** (and save-code logic in
   `src/save.js`). Anything that can be a pure function (maths, state
   decisions, storage adapters) goes there with a test.
   Scenes in `src/scenes/` and `src/ui/` are thin wrappers that call it. This is
   what makes the game testable in Node, where Phaser cannot run.
2. **Tune numbers in `src/config.js`, never inline.** Scenes import `TUNING as T`.
   If you add a feel-related constant, add it to `TUNING` with a short comment
   and units (px, px/s, ms).
3. **Respect the art contract.** Asset file names and sizes are fixed by
   `assets/README.md` (art at 2x its drawn size since plan 35, 2.1; the audio re-encode recipe is there too). Change a size only if you update that table AND the scene
   code that positions the sprite. `npm test` fails otherwise. The pipe image has
   its cap at the top and is flipped vertically for the top pipe; `villi.png`,
   `ceiling.png` and `ground.png` must tile horizontally. Player/item redraws go through
   `assets/src/` + `tools/process_art.py`.
4. **Phaser stays pinned.** `index.html` loads `phaser@4.2.1` from jsDelivr in one
   async tag, and `assets/vendor/phaser.min.js` is the same build, loaded when the CDN
   fails or stalls. Bump both together (the tag, the file, the `?v=` on its URL);
   `tests/phaserFallback.test.js` checks both are the same exact version and that
   `tests/html.test.js`'s one-tag pin holds. Phaser is a global (`Phaser.Scene`, `Phaser.Game`), not an
   import. The online client (plan 39) is pinned too and lazy: `assets/vendor/supabase.js` is the
   official UMD bundle of `@supabase/supabase-js` at `SUPABASE_JS_VERSION` (`src/supabaseLoader.js`),
   byte for byte; bump the constant, the file and the hash in `tests/supabaseLoader.test.js`
   together. Nothing at boot names it, it has no CDN copy, and only `src/onlineNet.js` loads it.
5. **No build step, no runtime dependencies.** The site is served as-is from the repo
   root by GitHub Pages. Don't add a bundler, TypeScript, or npm packages without
   a strong reason; if you do, the deploy story has to change too. The one
   devDependency (PGlite, pinned exactly) only runs db/schema.sql in tests.
6. **Mobile first.** The phone portrait layout is the design; a desktop window
   only widens the world around it (the chrome column stays the phone layout).
   Scenes never read `GAME_WIDTH`: the world uses `this.scale.width` (Play: `this.fieldW`,
   its strip of the canvas in a two-player match), the chrome
   `uiColumn()` (`tests/scenes.test.js` enforces both). Touch is the primary input (`pointerdown`); keyboard
   (Space / Up / M / P / Esc / S / I / L / F / B / T; in a match the two groups of
   `TUNING.versus.keys`) and the gamepad (A / B / Y /
   RT / Menu / d-pad, `src/input/pad.js`) are conveniences that must produce the
   same intents a tap does, through `chromeIntent` / `padIntent`; the focus ring
   is the only controller-only UI and must never show without a pad press. Keep `touch-action: none`,
   the viewport meta, and the WebAudio unlock-on-gesture. Wrapped UI text that
   can show Chinese must set `useAdvancedWrap: true`. Test on a real phone
   when you touch input, scaling, audio, or locale.
7. **Storage can throw.** Private-mode Safari and blocked storage throw on
   `localStorage` access, reading the property itself included: get it only through `browserStorage()`
   (`src/store.js`: when the read throws, this page load's in-memory `pageStorage()`, so every store keeps what
   it was told until a reload, across Play's restarts too; null where there is none, as in Node;
   `tests/blockedStorage.test.js` fails on any other mention in `src/`, and the smoke's `blocked-storage`
   section boots, plays a run and restarts with the getter throwing; plan 28, 1.3). Go through `createBestStore()`,
   `createSettingsStore()` (on `createJsonStore()` since AUD-030, one per storage object and key, so a
   set() storage refuses is kept for this page load and every scene's store reads it; two tabs: a store
   behind on a failed write takes storage once another tab changed it, AUD-087), `loadLocal()` /
   `saveLocal()` from `save.js`, or
   `createSubmitStore()` from `leaderboard.js`; a new store of one JSON value
   is built on `createJsonStore()` (`src/store.js`). Never touch `localStorage`
   directly in scenes.
8. **Player-facing copy is multi-locale.** Change UI strings only in
   `src/i18n.js` for **every** locale (`en` and `zh-Hans`), update matching
   rows in `TRANSLATION_NOTES.md`, and do not hardcode English in scenes.
   If a string must stay identical across locales (brand, language names),
   add its key to the allowlist in `tests/i18n.test.js`. `npm test` fails
   when a locale or the notes file lags; run it before every commit and push.
   **DeepL check** (plan 58): on every new or edited zh string, run
   `node tools/deepl_check.mjs --both --keys=<the new ids>` whenever a DeepL key is
   present (`DEEPL_AUTH_KEY` or `~/.config/deepl/key`). It never blocks a commit and is
   skipped without a key (the lab account, another machine). Act on placeholder and
   glossary flags; note the rest. DeepL cannot judge natural Chinese or puns, so never
   change a string only to match it (`TRANSLATION_NOTES.md`).
9. **Share inside the tap.** `navigator.share()` needs transient user activation,
   which iOS Safari grants only during the tap itself and which touch gives on
   pointer-up, not pointer-down. Make the file before the tap (Over draws the
   share card as it opens) and call `shareScoreImage()` straight from the
   `pointerup` handler: no `await`, timer, or fetch before it.
10. **Never commit player data** (plan 21, P1). A player id is a bearer secret
   (anyone holding one can post and rename as that player), and usernames are
   personal data. Tests use synthetic ids (`TestPlayerAAAAAAAAAAAA`); plans,
   database dumps (`meta/`, `*_rows.sql`) and audit notes stay local.
   `tests/privacy.test.js` fails on a tracked file under `meta/`,
   `.claude/plans/` or `Claude outputs/` (Michael's private hand-over notes,
   gitignored: plan 26, A2), a row dump, or a tracked file holding an id from
   `meta/db-backups`; `node tools/privacy_scan.mjs -` finds every copy of one.

## How to work on it

```bash
npm test          # every unit + audit test (~30 s); must pass before committing
node --test tests/items.test.js   # one file while iterating
npm run push      # check the live schema is db/schema.sql, stamp LAST_UPDATED = now, stamp the
                  # service worker (index.html's import map, sw.js's BUILD and FILES), copy
                  # the schema to the test fixture, run tests, commit, push main
                  # (always push this way so the About overlay's "Updated" is the push time)
npm run schema:stamp   # after editing db/schema.sql (a test fails on a stale stamp)
npm run schema:check   # which db/schema.sql the live database has (one read-only call);
                       # -- --query prints a query to paste in Supabase's SQL editor instead
# In a browser, globalThis.__flappy is the Phaser.Game (debug / automation only):
#   __flappy.scene.getScene('Play').spawnPipePair()
#   It exists on localhost, *.local and private-network addresses (the LAN URL below), not on
#   the live site; a driver aimed elsewhere sets globalThis.__flappyDebug = true before the
#   page's scripts run (Page.addScriptToEvaluateOnNewDocument), as the smoke does
#   (debugHandleAllowed in src/logic.js, on the same localHost() rule the service worker uses).
npm start         # tools/serve.py: http://localhost:8000 plus a printed
                  # http://<LAN-IP>:8000 for a phone on the same Wi-Fi
                  # (localhost on the phone is the phone, not the laptop; user
                  # codes work there too: plain http has no Web Crypto, so save.js
                  # signs with sha256.js)
# Test mode: type pooptest or testpoop as the username + Save (again to leave; a reload also
#   leaves). Settings then has start level, Invincible, power-ups; nothing is saved.
# Frame meter: add ?perf to the URL (the LAN one on a phone) for a live line of frame
#   rate, long frames and what they followed, and physics steps ≠ 1; ?perf=var does the same
#   with a variable physics step, to A/B the fixed one (plan 20). Debug only; numbers also on
#   globalThis.__flappyPerf.summary().
npm run smoke:run                  # the smoke agents use, started in the background by the main session
                                   # (one wait for the exit, then read the summary): 4 shards on the Mac's 4
                                   # Chrome slots, a busy check, a summary of at most 15 lines; about 6 min
npm run smoke:run -- --shards=1    # one Chrome, about 20 min: the run that still checks speed (see below)
npm run smoke:run -- --snapshot=HEAD   # a commit from a temp copy, so the worktree stays free to edit
node tools/smoke_run.mjs slot list     # who holds the Chrome slots; slot take --owner X [--n N] / slot release --owner X
npm run smoke:run -- --changed     # only the sections the files changed since main map to
npm run smoke:run -- --only=wide,pad   # just those (plus what they need)
npm run smoke     # the bare runner, no slot (another smoke:run sees it as busy): headless Chrome drives the real game
                  # (needs Google Chrome; CHROME=/path overrides), about 20 min. The smoke's Chrome runs with --mute-audio.
npm run smoke -- --list            # the sections and what each needs
node tools/sw_check.mjs   # the service worker in its own headless Chrome (see "Service worker")
uv run --with pillow python3 tools/process_art.py   # rebuild poop set / items / bean from assets/src/
uv run --with pillow python3 tools/make_placeholders.py   # pipe / villi / ceiling / ground; question.png only if missing
```

When to run what:

| You are | Run |
|---|---|
| iterating on pure logic | `node --test tests/<area>.test.js` |
| about to commit anything | `npm test` (it includes the orphan audit) |
| iterating on a scene, `src/ui/*` or `src/sound.js` | `npm run smoke:run -- --only=<the sections you touched>` |
| a step that changes a scene, UI or sound | `npm run smoke:run -- --changed`; if the files select the full run (an unmapped file), it runs nothing and ends `none`, deferred to the tip's full run |
| the tip of a branch, offered for merge or push | the full `npm run smoke:run`, once per branch; again only if the tip changes |
| changing touch, scaling, audio or locale | ask Michael for a phone check |

Scene behaviour (physics, rendering, audio) cannot be verified in Node. When you
change `src/scenes/*` or `src/sound.js`, run `npm run smoke:run -- --changed` before you
call it done (it catches exceptions inside scenes and a dead game loop, which
`node --check` cannot), then say so and ask for a phone check for touch, scaling,
and audio; don't report those as tested. A subset skips sections, so it never stands
in for the full run. The full smoke runs once per branch, on the tip offered for merge or
push, and again only if that tip changes; a stage end inside a branch no longer runs it
by itself. `tools/smoke_run.mjs` takes Chrome slots (four for the whole Mac,
`/tmp/flappy-smoke.slots`; a second run waits up to `--wait=600` s for free ones, then ends
busy), so no session waits by hand. It ends busy at once if a headless Chrome not on a held slot
runs (a previewer, sw_check, another project's Playwright). Two full runs do not share the Mac:
eight Chromes at once failed timing checks in plan 75, so the second waits. A pid's slot frees
when the pid exits; a `slot take --owner` slot after 30 min; a stuck one by removing
`/tmp/flappy-smoke.slots/slot-<n>`.
Timing checks scale by a load factor (frames the page ran per wall second, capped at 3x; each
shard prints `timing: load factor …`). A sharded run reads about 1.4 to 2.3 on an idle Mac, so its
budgets are looser; `--shards=1` on a quiet Mac still checks speed, and is the rerun for a timing
fail in a sharded run. A sharded total is the serial total plus 21 boot checks per extra shard
(1290 at 4); compare runs by section. After a section is added or changes length, refresh
`tools/smoke_times.json` from a serial run's `section times (s):` line. A full run that
already passed on the same clean tree in the last 24 h ends at once with
`RESULT: pass (recorded)`; `--force` runs it again. `tests/smoke_run.test.js` covers it.
A failed section leaves evidence in `os.tmpdir()/flappy-smoke-artifacts-<run id>/` (the 5
newest runs are kept): `<section>-first.png` (taken at its first failing check, or at a
throw), `<section>-end.png` and `<section>-report.txt` (the failing labels, the throw, the
active scenes and Play's state, page exceptions, and the section's page console plus browser
Log messages minus the blocked live host). Pseudo-sections: `boot`, `end`, `driver`,
`after-<section>`. The driver prints `artifacts: <dir>` and `smoke:run`'s summary an
`ARTIFACTS:` line; `--artifacts=<dir>` or `FLAPPY_SMOKE_ARTIFACTS` picks the folder (never
pruned). A passing run writes nothing. On a fail, read `<section>-first.png` and the report
before touching code. `tests/smoke_artifacts.test.js` covers the helpers. A run the watchdog
stops for going silent prints no `ARTIFACTS:` line and leaves nothing for the section that
hung: look for the newest `flappy-smoke-artifacts-*` folder in tmp for the sections that
failed before it.
Never name a scene method after a Phaser.Scene property (`load`, `add`, `input`,
`time`, `render`, …): `tests/scenes.test.js` enforces this.

Before a push (the 2026-11-15-c audit's open item; `npm run push` does the stamping, you do the thinking):

- Did client storage or a cache format change (a `flappyPoop.*` key, a save or backup shape, an
  IndexedDB or Cache Storage name)? Then write down what a client on the old build does with the new
  data, and what the new build does with the old, before you push. Players keep both for months.
- The service worker is stamped by the push itself (`tools/sw_stamp.mjs`); never edit `BUILD`,
  `FILES` or the import map by hand. A push that refuses says which file is missing, stale or untracked.
- A plain `git push` of main with a stale stamp is refused by `tools/git-hooks/pre-push` once you have
  copied it to `.git/hooks/pre-push`; use `npm run push`, which restamps first. `--no-verify` bypasses it.
- To pull the worker from every player: copy `tools/sw-off.js` over `sw.js` and push. To bring it
  back, restore `sw.js` from git and push.
- A screen a README tutorial shows changed? Re-shoot that tutorial and run
  `node tools/tutorial_shots.mjs --check all` (see "Where to put new things").
- Art or a sound changed under an existing name needs a `VERSION` bump (their URLs carry `?v=`, not
  a hash), or a cached page keeps the old file.
- Run the full `npm run smoke:run` and `node tools/sw_check.mjs`, then `npm run push`. A recorded
  pass of the full smoke on the same clean tree stands. The wrapper waits for Chrome slots when
  another session is running a smoke; do not wait by hand for it. sw_check takes no slot itself:
  hold all four for it (`node tools/smoke_run.mjs slot take --owner swcheck --n 4`, then
  `slot release --owner swcheck`) after the wrapper has exited.

Commits follow `type(scope): summary` (`feat`, `fix`, `docs`, `chore`, `test`, `tune`,
`refactor`, `audit`); a step of a plan adds `step n/N` to the scope. Keep it. `audit` is for a
fix that a stage review or a light-run end audit asked for (`audit(scope): summary`), so the
audits' yield can be counted with `git log --grep='^audit'` (20 Dec 2026, from the global
checkpointed-planning skill).

**The plans page** (17 Dec 2026, the owner's ask): the owner pins "Flappy Poop: roadmap and open plans"
(artifact `d9267f8f-f391-4b73-9c98-23ea6732f483`, https://claude.ai/artifact/TpFVzzPSogXDXsdUrqgs14), a
read-only render of `.claude/plans/` (the roadmap, its conventions and every plan on it). At every stop
that changes a plan's state (a step or stage done, a plan approved, started, waiting, parked or closed,
a roadmap row added or moved), after the plan files are saved, run `python3 -I tools/publish_plans.py`
from the main checkout (the plans folder exists only there; from a worktree pass `--repo <main checkout>`).
It writes `Claude outputs/plans/index.html` (ignored). Then read the live version with `get_artifact` and
publish the file as a new version of that same artifact with `publish_files` (`as: index.html`, that slug,
`base_version` = the live version, label = the short commit). Never create a second artifact. If publishing
fails, say so in the stop message; the plan files stay the source of truth. `--states` prints each row's
state without writing the page. A row's state is read from its plan's step tables (a step in progress,
only owner waits left, every step finished), then from its Status words (parked, replaced, proposed).

## Where to put new things

- New game mechanic → pure parts in `src/logic.js` + test in `tests/`, wiring in
  `src/scenes/Play.js`, knobs in `src/config.js`.
- New art → gameplay sprites via `assets/src/` + `tools/process_art.py` + a row
  in `assets/README.md` + `load.image()` (or `load.spritesheet()` for an
  animated GIF, cut by `process_sheet`) in `src/scenes/Boot.js`. A new poop
  face goes in the poop-set loop there (same body box as `Poop_Emoji_Alive.png`)
  and in `poopFrame()` if the game picks it. App icons: replace
  `assets/src/FlappyPoopAppArt.png` and re-run the script. Remaining
  placeholders still go through `make_placeholders.py`, which must not overwrite
  `poop.png`.
- New sound → a `blip()` preset in `src/sound.js`, **or** a file in `assets/sfx/`
  plus a `CREDITS.md` row with a URL plus `this.load.audio()` in Boot.
- New scene → `src/scenes/`, register in the `scene:` array in `src/main.js`.
  An overlay also needs an entry in `OVERLAY_SCENES` (`src/ui/overlayStack.js`,
  which `Play.chromeArgs` and `Play.padTop` read), an `isTopOverlay(this)` guard
  in its `close()`, no version line (only About, How to play and Settings draw
  one, `VERSION_LINE_OVERLAYS` in `src/logic.js`; plan 17, T15), a `case` in
  `Play.applyChrome`, rows in `tests/chrome.test.js`, an entry in `OVERLAYS` in
  `tools/headless_check.mjs` (the smoke opens every overlay), and a `this.focus`
  ring built from `pressable()` items (✕ first) with `focus.show()` so a
  controller can walk it. A scene that is not an overlay (Versus, the second
  Play instance) is instead excluded from the overlay list in `tests/tools.test.js`.
- Version bump (`VERSION` in `src/logic.js`) → a new first entry in
  `src/changelog.js` with the date and 1–5 bullets in both locales (the What's
  new page; `tests/changelog.test.js` fails the suite, and so `npm run push`,
  without it).
- New pad button or action → a knob in `TUNING.gamepad`, a row in `padAction`
  and `padIntent` (+ `tests/gamepad.test.js`), a `case` in `Play.onPadAction`
  that calls an existing handler (it receives the pad's index too). Never bind the
  Gamepad plugin in another scene: Play's binding sees every press and routes it
  to the scene on top, or to the half that claimed the pad in a match. (The one
  exception is the loading splash: it polls `navigator.getGamepads()` itself,
  before Play exists, and stops the moment Continue starts Play.)
- Two-player rule or knob → pure parts in `src/versus.js` (+ `tests/versus.test.js`),
  a knob in `TUNING.versus`, wiring in `scenes/Versus.js` (the match) or `Play.js`
  (a half); anything random a run spawns goes through the course (`createCourse`),
  never a fresh `Math.random` / `createRng` in Play, or the halves drift apart.
- A new call from Play to its match → through `versusHost()`; add the member to
  `tests/matchHost.test.js`'s host list and implement it on every host (Versus; plan 39's
  online race from 1.7a).
- Network call → `src/leaderboard.js` only, with `fetch` injected and a timeout;
  tests pass a fake `fetch`. Never `await` a request inside a Phaser update
  loop; fire and forget from gameplay, `await` only in an overlay's `create()`.
- Online race (🌐, plan 39) → decisions in `src/online.js` (pure: time comes in as
  arguments, + `tests/online.test.js`), knobs in `TUNING.online`. The transport
  (the Supabase client, channels, presence, the online RPCs with the Bearer token)
  lives only in `src/onlineNet.js` (1.4), injected into its callers and never
  awaited in `update`: a frame sends and reads what has arrived, nothing more.
  A new client event goes in `ONLINE_EVENTS` (which moves `protocolVersion`, so
  older clients are told to update) and never reuses a server event name.
  A new online function goes in `ONLINE_RPCS` as well as the schema header
  (`tests/onlineNet.test.js` keeps them equal). Friends (3.1) name another player only by
  a peer handle (`peer` in `online_history()` and `friend_list()`), never an id or a name. The client (3.3) lives in `src/onlineFriends.js` and `src/ui/onlineFriendsViews.js` (`TUNING.online.status`: `beatMs` 20 s, tied below half of the schema's `c_fresh` by a test; `pollMs` 10 s; `badgeMs` 30 s; `opponents` 5). The status beat (`Play.onlineStatusBeat()`, once per page; pagehide sends `online_beat(false)` through `onlineNet.beacon`, pageshow beats again) starts on link in the 🌐 window and after pairing, and stops with `online_beat(false)` on 🌐 off, ✕ and Leave after a race; it is quiet on stepping aside and on Sign out / Sign in and is kept through the race hand-off. It never runs outside online mode: `tests/onlineFriends.test.js` checks that `tournamentPanel.js` is the only caller. The results panel offers Add as a friend only once the report is agreed. The 39 friend strings (`friendsButton` to `friendResultPair`) and plan 74's 15 friend-code strings (`friendsMyCode` to `friendCodeTooMany`) carry rows in `TRANSLATION_NOTES.md`. The server's event names on
  `room:<code>` are hints: the transport confirms them with `room_state`, since a
  seated peer can broadcast those names too.
  The sign-in side (enter, claim, devices, pairing, leave) lives in
  `src/onlineAccount.js` (`tests/onlineAccount.test.js`); `Play.onlineAccount`
  builds it once, and `Play.onlineSessionHeld` / `Play.onlineLeave` ask and end it.
  Sign out and a Sign in as another player leave online play only on a device that holds
  a session (no client load otherwise: `tests/onlineSignOut.test.js`). A newly
  claimed online name is stored the save panel's way only after the link succeeds.
  Removed device and own room (plan 64). `link_online_player` raises `device removed` when the
  caller's auth user is gone (five causes: `remove_online_device`, the fourth waiting device's
  replacement, `admin_reset_online`, `online_cleanup`, `unlink_online_player` in another tab).
  The client passes it through (`SERVER_ERRORS` in `src/onlineNet.js`), and `enter()` in
  `src/onlineAccount.js`, on that answer (or D6's below) and once only, clears the stored trust, signs out
  locally, signs in anew and links again. It returns `removed: true` only when the retry comes
  back waiting (D5 (a)); the online home and the waiting Devices view then show `onlineRemovedNote`
  in place of `onlineDemoted` (pairing clears it). `device removed` reaches the client only while
  the removed device's access token lives (about an hour); after that its refresh is refused, the
  bundle drops the session and the link answers 401 `signed out`. So a link's `signed out` gets the
  same one retry only when the net's `sessionGone()` says Auth dropped the session for good (no
  session, and no error or a 4xx other than 429); a session still held, a 429, or a network / 5xx
  failure keeps today's answer (the generic line, or `offline` once the link times out), since a
  healthy paired device can get a 401 from a passing refresh failure (D6). The D6 path cannot tell
  why Auth dropped the session (a local sign-out in another tab, a refresh the bundle gave up on),
  so a device nobody removed can show the removed line once (no data lost: a reload makes the same
  new user).
  `join_room` answers
  `{ ok: false, error: 'own room' }`, uncounted (no `join_attempts` row), only for an open room
  under 15 minutes idle hosted by the caller's own player; the caps are checked first and every
  other refusal stays `no room`, counted. The lobby maps it to `onlineErrOwnRoom` (typed, or from
  a join link; the code clears). The two new keys are `onlineErrOwnRoom` and `onlineRemovedNote`
  (not `onlineRemoved`, the existing "Device removed" status); `tests/i18n.test.js` now fails when
  a key is written twice in one locale. Known gap (plan 64): a removed device's other RPCs while
  its page stays open (lobby, Devices, its own Remove this device) answer `not linked` (or 401
  `signed out` once its token expired) and show the generic error; entering 🌐 again heals it. A
  reload instead of a re-entry still shows `onlineDemoted`, not the removed line.
  Invites (4.2, `src/onlineInvites.js`) show only in online mode, as the beat does. Every time comes
  from the server's `sent_at` / `expires_at` (no client INVITE_TTL), and the player's topic only from
  `invite_list`'s `topic`, never built from the save's id (`tests/onlineInvites.test.js`,
  `tests/onlineInvitesPanel.test.js`); `onlineNet.closeTopic()` runs with `close()`, when the player leaves online mode (at once, not
  when `leave_room` answers; T4-review AUD-127) and at the race's hand-off. Invite and Resend are offered only when `lobby.canInvite()` holds. A share link (4.3) is
  `?join=<code>`, read once in `main.js` and taken out of the address (`tests/onlineJoinLink.test.js`);
  it makes no server call of its own, so a closed room reads 'onlineLinkExpired'. The 14 strings of 4.2
  and 4.3 (`friendInvite` to `inviteGone`, `onlineLinkExpired`, `onlineLinkCopied`) carry rows in
  `TRANSLATION_NOTES.md`.
  The lobby (`src/onlineLobby.js`, mounted by the 🌐 view of `ui/tournamentPanel.js`) feeds
  `roomStep` only RPC results and `{ kind: 'room' }` items, never a peer's own events. Lobby
  ready is the `ready` event with level 1 (`LOBBY_LEVEL`), newest wins by t / seq.
  `onBothReady` starts the race: the host's `start()` calls `set_room_status('playing')`; `finish()` (host only,
  once) sets 'finished'; `rematch()` (host only: finish first if still playing, then 'playing' again, a new
  seed, round + 1).
  The online race (1.7a, 1.7b): decisions in `src/onlineRace.js` (no Phaser, no timers: time and `send` come in;
  tests/onlineRace.test.js races two simulated peers through a level break to the end), wiring in
  `scenes/OnlineRace.js` (tests/onlineRaceScene.test.js). The host is the one arbiter
  (`createRaceReferee`): `first` (one per line) and `go` are its word, judged on server time. Knobs in
  `TUNING.online.race` (not part of `protocolVersion`; `waitOfferMs` is item 15's offer, `TUNING.online.inventoryY0`
  the purse rows' start below the opponent's pill; `claimResendMs` and `widthResendMs` are the
  resends of a guest's claim and of the field width). The `go` event's `cancel` flag, `finish`'s `at` and
  `width` (sent from the race's start to GO) are in `ONLINE_EVENTS`, so they moved `protocolVersion`.
  The shared pause (2.1) lives in `createRacePause` (knobs `TUNING.online.pause`); its events `pause` and
  `resume` are in `ONLINE_EVENTS`, so they moved `protocolVersion`. It calls no `set_room_status` (a playing
  room is never expired). 2.2 wires it into `scenes/OnlineRace.js` (the overlay, Ready, Leave, the abandoned
  panel; `online.pause.leaveConfirmMs` is Leave's second-tap window); its orphans allowlist entry is gone.
  Reload resume (2.3, D4; `tests/onlineResume.test.js`): no schema change, `room_state` finds the seat by auth
  uid and the stored session keeps it. Each level break keeps this side's level start (`Play.resumeSnapshot()`,
  `OnlineRace.keepLevel`) in the resume record, localStorage under `LEADERBOARD.onlineResumeKey`
  (`createResumeStore`, `parseResume`: version 2, 6 h; 2.3b). After a reload `Play.openPendingRace()` opens the 🌐
  window once per page load; its lobby rejoins through `room_state` (the channel opened as that seat first, then `roomStep`'s `rejoin`,
  never a leave; a failed open leaves nothing, AUD-108) and hands the race to `OnlineRace` rewound. The `rewind` event and pause reason
  (both moved `protocolVersion`): the rewound side holds under the pause overlay until its Ready; the other
  side raises its feed's and referee's floor to the sender's restart and restarts at the lower of the two level
  starts (a side whose run has ended answers each rewind of this round with its fixed pos and done again,
  `feed.again()`, AUD-107); the shared pause's count gives one GO. A host replaying the last level takes no final-line award the
  other side already holds. A race that is over is forgotten ("That race is over."). Not covered: a reload
  after this side's own finish (no record, so item 46's leave applies and the other side sees "left: no
  winner" if still racing). A reload just before a line's verdict rewinds both one level further.
  App restart and a second page (2.3b; no schema change, no new event): the record carries `owner` (a page's
  tab id, `pageTab` in sessionStorage under `LEADERBOARD.onlineTabKey`, marked closed on `pagehide` so a
  duplicated tab takes a new id) and `beat` (wall ms). `resumeOwner` says 'mine', 'live' (another owner beat
  within `online.resume.staleMs` 5000) or 'free'. The racing page beats it every `online.resume.beatMs` 1000
  from a window timer. A relaunched app finds its old record free and rejoins; a live record is neither
  rejoined nor left (item 46's code is hidden, `lobby.notice('onlineRaceElsewhere')`) and is looked at once
  more after staleMs. A page whose record another page took steps aside: `net.close()`, no `leave_room`.
  Residuals are in the plan's item 55 (a frozen page under staleMs keeps its seat; blocked localStorage
  resumes nothing).
  The tournament panel's hand-off (`handOffRace`, 1.8) remembers the room (`lobby.remember()`), and over a
  running Versus (🌐 switched on in its lobby) marks the match `left` and stops Versus and PlayB so only the
  race draws (not `Versus.leave()`, which starts a plain Play). From 2.5 both devices report the race's end
  to `finish_match` (`createRaceReporter`, see the Tournament paragraph's online reports). The smoke's `online-race` section drives the real scene against a
  scripted guest in the page (a break, the end and its report, a rematch, a Leave; no network).
  `?onlinetest=<code>` (`onlineProjectConfig`) works on dev hosts only, keeps its own session
  and trust keys, and the repo never holds a test project's URL or key
  (`tools/online_test_link.mjs` builds the link from an env file).
- Nothing run on a dev host writes to the live project (24 Nov 2026: a test score from a local
  page reached the live board). A page on this machine, the LAN or under a driver boots with no board
  (`devBoardProject`); only `?board=live` in the address turns live on, for that tab, and smoke,
  previews and agents never use it. The smoke also blocks `*supabase.co*` before its first load and
  fails if any request or socket reaches the live host (`LIVE_HOST`, `liveHits`); a section may add
  to that block list, never drop `*supabase.co*` from it (tests/tools.test.js). A preview driver
  blocks it too.
- Backend change → edit `db/schema.sql`, `npm run schema:stamp`, list a new anon
  function and its undo line in the file's header (a new argument on an existing function: add it
  last with a default, `drop function if exists` the old signature just before `create`, and move its
  grants, so a call never finds two; plan 28 5.2's board pages did this), run it by hand in the Supabase
  SQL editor before `npm run push` (which checks), keep `LEADERBOARD.maxScore` and
  the schema's score cap in step, and `TUNING.levels.lastLevel` and the 🏆 level cap
  (1 to 7) too (tests/leaderboard.test.js checks both), and `run_limits()` (a run row's hard limits: pairs per level, points a pair and a shop buy, a race's line bonus, the fastest pace) with `TUNING` (tests/runLimits.test.js). An **online** function (plan 39) is
  granted to `authenticated` and revoked from `public, anon` (one `revoke … from public, anon;` plus
  `grant  execute … to authenticated;` pair), is `security definer` with `set search_path = ''` and
  qualified names, checks `auth.uid()` first, and is listed in the header's `--   * online name(...)`
  list (tests/schema.test.js checks the anon and online lists against the grant lines;
  tests/schemaOnline.test.js checks the privileges; `finish_match` and `online_history` follow this rule; no online function may take a name or search to find a player, which tests/schemaFriends.test.js guards; friend functions and online_beat are for a trusted device (tests/schemaStatus.test.js) and their tables are readable by no role; so are the invite functions and their table (tests/schemaInvites.test.js)). A failure the server counts is returned as
  `{ ok: false, error }`, because a raise would roll the count back. The game's anon functions stay
  revoked from authenticated (a session token sent to one is refused).
- New achievement → one `ACHIEVEMENTS` entry in `src/achievements.js` (a new,
  permanent id) and its title (and, if no template fits, description) in both
  locales + `TRANSLATION_NOTES.md`, plus its id in `achievement_catalog()` in
  `db/schema.sql` (tests/achievements.test.js keeps the two equal) and a run of the file
  in Supabase before `npm run push`: the server stores only ids it lists (a quest row in
  `achievement_defs` counts too). A claim it does not know is ignored, not refused, and
  stays queued on the device until the schema has it.
- Time-boxed quest → the same with `from` / `to` (UTC days), plus its row in the
  `achievement_defs` seed in `db/schema.sql` (tests/achievements.test.js checks they
  agree) and a run of the file in Supabase; a VERSION bump and a changelog bullet
  announce it. A `kind: 'seasonal'` entry's `check(facts, totals)` may take a Daily
  Dump run's facts (`mode: 'daily'`).
- New lifetime counter → a key in `runDeltas` (+ its glyph in `Stats.js`'s CAREER
  grid if players should see it). No SQL: the server stores whatever keys come.
- Server-only counter (one the server counts, like 👑 `dethroned`) → count it with
  `add_server_counter` inside the SQL function that sees it happen, refuse the key in
  `submit_counters`, and add its glyph to CAREER; never put it in `runDeltas`.
- A game dev's 🔧 → `select public.admin_set_dev('<username>', true);` in the SQL editor.
- New field in the run summary → its key in `RUN_DATA_KEYS` (`src/runStats.js`) and in `run_data_keys()`
  (`db/schema.sql`), same place in both; apply the schema before pushing the client (submit_runs
  refuses a row with a key it does not know).
- Hold one run (its best leaves the board for others; nothing is deleted) → `select public.hold_run('<player
  id>', '<run id>');`, undo with `release_run`; `select * from public.admin_runs('<username>');` lists a
  player's runs. `select public.admin_set_require_run(true);` holds a raise with no run behind it too;
  that one is released by itself when the run arrives (plan 77), so it needs no `release_run`.
- Hide a player (in place of deleting their rows) → `select public.admin_flag_player('<username>', '<note>');`;
  undo with `admin_unflag_player('<username>')`; `select * from public.admin_flagged();` lists who is
  hidden. Their own device sees its rows as before; the 🏆 board splices their own rows in at
  their rank (withOwnRows).
- New loading-screen card → one `SPLASH_NOTES` entry in `src/splash.js` (a new,
  permanent id; a major feature goes at the top of the features, newest first,
  and the oldest beyond `splash.featureMax` drops out on its own) and its line in
  both locales + `TRANSLATION_NOTES.md`, at most 100 characters in English and 50
  in Chinese (‹ › beside the card leave ~22 a line on a 360 px phone). Its emoji is
  the badge's glyph when the profile counts the thing (`badge('<achievement id>')`),
  else the game's chrome glyph; `tests/splash.test.js` holds the table and refuses
  a glyph another badge means (whole glyphs: the streak card pairs 📅🔥, Michael's call,
  plan 36; an emoji box widens for a pair, `.art[data-kind="glyph"]` in index.html). To
  show a reworded feature as NEW again, give it a new id (plan 36's `streaksAll`). A thing the game draws as a sprite also gets
  `art: { file }` (a file Boot loads, or for a seasonal card a file in `ADVENT_ART.files` at the same URL; `frames` for a strip, `crop` when the art
  fills only part of its frame).
- New UI chrome → `src/ui/` (Phaser wrapper) with any pure layout helper in
  `src/logic.js`, positioned inside the chrome column (`this.col`: pass
  `col.width` as the width and `col.x` as the helper's `x0`, or add `col.x`
  to a fixed x). New world objects (things that scroll, full-screen shades)
  use `this.scale.width`. Text input belongs in a DOM panel like `src/ui/savePanel.js`,
  not Phaser UI. A DOM panel takes its backdrop and card size from `panelFrameCss`
  (`src/ui/panelFrame.js`): padded by the screen's safe area, never sized in `vh`.
- Save-code wire format change → bump `CURRENT_VERSION` in `src/save.js`, add
  `parseVN` to `PARSERS`, never delete an old parser, never change `SECRET`. An
  optional key with a default (`p`, `l`, `h`) joins the current version without a
  bump (spec rule 5): write it only when it differs from the default so older
  codes stay byte-identical, and update the spec's payload table.
- New UI string → both locales in `src/i18n.js` + a row in `TRANSLATION_NOTES.md`
  (+ allowlist in `tests/i18n.test.js` only if intentionally identical). With a DeepL key,
  run `node tools/deepl_check.mjs --both --keys=<the new ids>` too (rule 8). Scenes
  call `t(locale, key)`; never hardcode player English.
- Code, a knob, a string or a texture kept although nothing uses it (a test hook,
  say) → a one-line reason in the matching allowlist in `tests/orphans.test.js`;
  otherwise delete it. The audit fails on anything unused and unexplained.
- A file the game loads that is new (a module under `src/`, art, a sound, a vendored script) → nothing
  to list by hand: `tools/sw_stamp.mjs` finds modules and the assets the code names, and the push
  refuses when one is missing from `FILES`. A new kind of loaded file the stamp cannot see → teach
  `tools/sw_stamp.mjs` and add a case to `tests/swStamp.test.js`.
- New smoke checks → inside the section they belong to in `tools/headless_check.mjs`.
  A new section → a `SECTIONS` entry (with `about`) and a `section()` call in the
  same order; leave `needs` out (it then runs after everything before it) until
  `--only=<it>` passes alone with the same checks as the full run.
- A change to a screen a tutorial shows (a spec in `docs/tutorials/specs/` names it) → re-shoot
  that tutorial (`node tools/tutorial_shots.mjs <slug>`), Read the new images, fix the page's
  text and alt text, and run `node tools/tutorial_shots.mjs --check all` before the push.
  A new tutorial → a page, a spec, its slug in `docs/tutorials/index.json` and a README link, then
  (same push or later, never before) its in-game link: the slug in `TUTORIALS.slugs` (`src/config.js`),
  a row in `tutorialItems` (`src/i18n.js`) and, if its mode has a (?), that card's link
  (`helpCard`'s `tutorial`, or `tour-help-tutorial` in the tournament panel). `openNewTab` opens it,
  never the game's own tab (`tests/tutorialLinks.test.js`, plan 80).
- Multi-step work worth planning → a numbered markdown plan in `.claude/plans/`
  (next free `NN-`, `Created:` date inside) plus a row in `.claude/plans/ROADMAP.md`;
  when Status is complete, move it into `.claude/plans/Archive/` and mark the row.
  The general rules (a check and a commit per step, gates, stops) are the global
  `checkpointed-planning` skill's; this repo's own plan format, tier table and session
  rules are in `.claude/plans/ROADMAP-conventions.md`, and they win where the two differ.
  In short: every plan opens with `## Progress (resume here)`, kept current at every step
  and stop with times from the clock, and each step has a tier and a `Route`. During the
  light-mode trial (to 27 Dec 2026), a small job follows the global `light-run` skill within
  the quick-lane limits below (ROADMAP-conventions.md, "Project rules (20 Dec 2026)").
  A client-only change of at most 3
  source files and about 100 lines, with no schema, service worker, save or cache format,
  score or anti-cheat path, that one `git revert` undoes, is built without a plan file on a
  `quick/<slug>` branch (rules in `ROADMAP-conventions.md`).
- An audit of the repo, a zone or a feature → the `audit-repo` skill
  (`.claude/skills/audit-repo/SKILL.md`, local and untracked; example prompts in its
  `examples.md`). It is read-only: reports go to `.claude/audits/<date>/`, fixes only on Michael's word.
- Repo-wide conventions → this file. Player-facing docs → `README.md`.
- Locale copy review for LLMs → `TRANSLATION_NOTES.md` (keep in sync with `src/i18n.js`).
