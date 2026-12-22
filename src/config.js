// Logical playfield. Everything in the scenes is laid out in these units;
// Phaser's Scale Manager fits them to whatever screen the game runs on.
// GAME_WIDTH is the portrait (phone) width and the width of the chrome column;
// the live field can be wider (FIELD), which scenes read as this.scale.width.
export const GAME_WIDTH = 720;
export const GAME_HEIGHT = 1280;

// Logical field: the height is fixed; the width follows the window's aspect
// between a phone portrait (minWidth = GAME_WIDTH) and 2:1 (maxWidth), so a
// desktop window fills sideways instead of showing dark bars. Chrome (tray,
// level bar, HUD, ready buttons) stays in a centred minWidth column
// (uiColumn); the world spans the full width. Chosen at boot and re-applied on
// a window resize only between runs. Pure data, Node-safe.
export const FIELD = {
  height: GAME_HEIGHT,
  minWidth: GAME_WIDTH,
  maxWidth: 2560, // px; wider windows get FIT's letterbox bars again
  resizeDebounceMs: 250, // ms a window resize must settle before the field is re-fitted
};

// Tuning knobs. Pixels, seconds, milliseconds. Pure data, safe to import in Node.
export const TUNING = {
  gravity: 2600, // px/s^2 pulling the poop down
  flapVelocity: -760, // px/s applied on tap
  resumeFlapScale: 0.5, // 0–1 share of flapVelocity the resume tap applies (resumeFlapVelocity): a lift that settles the poop without throwing it into the pipe above
  pipeSpeed: 275, // px/s pipes scroll left at level 1 (each level adds levels.speedStep up to levels.maxSpeed)
  pipeSpacingPx: 412, // px between pipe pairs from levels.spacingRefLevel on (1.27 s at level-3 speed); slower levels get more, see pipeSpacing()
  gapHeight: 340, // vertical opening between a pipe pair
  pipeWidth: 128,
  groundHeight: 128, // px, the ground strip: the poop dies at its edge and gaps keep gapMargin above it
  ceilingHeight: 128, // px, the ceiling strip (the ground's mirror): the poop dies at its edge and gaps keep gapMargin below it
  gapMargin: 80, // keep the gap this far from the ceiling and the ground
  poopXFrac: 0.25, // 0–1 share of the field width where the player sits (180 px of a 720 field; the same share on a wider desktop field; poopX())
  poopRadius: 48, // px circular hitbox = half the 96 logical-px sprite (the whole drawing, square corners excluded)
  spriteDisplayScale: 0.5, // 192 px textures (2x) drawn at 96 logical px (plan 35, 2.1; was 384 px at 0.25)
  hudProbioticSize: 96, // logical px; HUD icon uses setDisplaySize
  hudProbioticPulse: { scale: 1.1, ms: 600 }, // the probiotic / postbiotic HUD icon breathes 1 → scale and back every ms while its count runs; it grows hudProbioticSize × (scale − 1) / 2 per side, which must stay under hudRightLayout's 8 px gap to the count (tests/tuning.test.js)
  hudScoreY: 116, // px centre line of the 80 px score (and the 🚽 beside it): below the progress bar with air between
  // The inventory at the chrome column's top left: coin ×n, then bean ×n (each row only while above 0).
  hudInventory: { y0: 156, pitch: 60, iconX: 72, textX: 108, iconPx: 56, fontPx: 36, giftPopMs: 250 }, // px: the inventory rows (coins, then beans, then a caught Advent gift, plan 54) stack down from y0 one pitch apart, only the rows shown; x from the chrome column's left edge; giftPopMs: ms of the gift's pop as it joins
  pipePoints: 1, // points per pipe pair passed (× the postbiotic multiplier)
  maxFallAngle: 90, // degrees nose-down at terminal fall
  maxRiseAngle: -25, // degrees nose-up right after a flap
  angleFallRefVy: 1200, // px/s; vy at which fall tilt reaches maxFallAngle
  fallLookVy: 1000, // px/s downward speed from which the poop wears its falling face (scared eyes, sweat marks): ≈0.4 s of free fall after the apex (0.7 s after the tap), so a tap-tap-tap never shows it and any flap clears it at once
  scaredNearPx: 25, // px between the poop's hitbox and a pipe's that counts as a near miss: the poop wears its near-miss face (poop-scared, or the scared stink frames while charged)
  scaredHoldMs: 500, // ms the near-miss face stays after the last frame that close
  deathToOverMs: 700, // tumble time before the game-over panel appears
  retryLockoutMs: 400, // ignore taps on the panel for this long so a death tap can't restart
  bestKey: 'flappy-poop:best', // localStorage key
  settingsKey: 'flappy-poop:settings', // localStorage key
  vibrateOnDieMs: 60, // ms buzz on death (Android / Chrome only)
  trayHeight: 112, // px band at the bottom reserved for the control tray
  trayAlpha: 0.6, // 0–1 idle alpha of tray buttons
  trayHitMin: 88, // px minimum tray button hit size
  pauseResumeLockoutMs: 300, // ms after resume during which a tap must not flap
  readyButtonRadius: 24, // px corner radius of ready-screen buttons
  readyButtonAlpha: 0.55, // 0–1 fill alpha of ready-screen buttons
  readyTopRowGapPx: 16, // px between the progress bar's bottom and the ready screen's ? / 🌞 row: the ? shows in a pause too (plan 28, 4.3; Michael, 16 Nov)
  trayRowSlideMs: 180, // ms the tray's bottom row takes to slide in or out (plan 28, 4.3: chromeShown)
  readyPromptGlowPx: 40, // px the "Load user" halo reaches past the button edge (fades to 0 there)
  readyPromptPulseMs: 900, // ms per halo pulse (one way)
  readyPromptMinAlpha: 0.45, // 0–1 halo pulse floor
  readyPromptMaxAlpha: 1, // 0–1 halo pulse ceiling
  dailyPulseScale: 1.14, // the 🌞's breathing size (×) while today's Daily Dump is unplayed, in step with its halo
  streakMarkPx: { dx: 30, dy: 30, eduDy: 24, fontPx: 24, color: '#ffb347' }, // the streak subscripts on the 🌞 and 📚 (plan 34): offset from the glyph's centre (the 📚's mirrors its gold due count at −24), size and colour
  saveClearConfirmMs: 4000, // ms a first tap on a two-tap button stays armed (the tournament's Abandon, the level break's Quit, a local race's Quit in its pause); the save panel's Clear had it until plan 44's Sign out confirm
  launchSlideMs: 700, // ms the poop slides from its ready spot to poopX() on the start tap
  againSlideMs: 350, // ms the same slide takes on Over's Play again (plan 35, 4.1: Michael's pick from preview E, 24 Nov); a start from home keeps launchSlideMs
  readyTitlePx: 72, // px font size of the FLAPPY POOP title on the ready screen
  readyPoopScale: 1.5, // × spriteDisplayScale for the speech-bubble poop on the ready screen (shrinks back during the slide)
  toiletOffColor: 0x6a6a6a, // toggle track when off (grey)
  toiletOnColor: 0x8b5a2b, // toggle track when on (brown)
  toiletOffAlpha: 0.43, // 0–1 alpha of the 🚽 while the toggle is off
  toiletKnobMs: 150, // ms the toggle knob takes to slide
  fartVolume: 0.6, // 0–1 Phaser volume for the death fart sample
  levelUpVolume: 0.6, // 0–1 Phaser volume for the level-up chime (NewLevel.mp3)
  coinVolume: 0.6, // 0–1 Phaser volume for a coin picked up or a box paying coins (Coin_Pickup.mp3)
  coinSpendVolume: 0.6, // 0–1 Phaser volume for a shop purchase (Coin_Spend.mp3)
  shopVolume: 0.6, // 0–1 Phaser volume for the shop opening / closing (ShopOpenClose.mp3)
  flushVolume: 0.6, // 0–1 Phaser volume for the toilet flush on a two-player GO (ToiletFlush_Win.mp3)
  bookOpenVolume: 0.6, // 0–1 Phaser volume for the book opening as an education quiz comes up (Book_Open.mp3)
  bookFlipVolume: 0.6, // 0–1 Phaser volume for the page turned at each next question (Book_PageTurn.mp3)
  bookCloseVolume: 0.6, // 0–1 Phaser volume for the book shut as the quiz is left (Book_Close.mp3)
  sparkleVolume: 0.6, // 0–1 Phaser volume for the sparkle when a revive's streak wins everything back (Sparkle_Restore.mp3)
  bubblePopVolume: 0.6, // 0–1 Phaser volume for the pop when the poop touches a challenge question's bubble (Bubble_Pop.mp3; plan 34)
  // The level break's tap prompt ("Tap to continue", "Tap when ready") breathes: its scale swells by
  // `amount` and back each periodMs, while a white copy behind it swells by glowSpread and fades from glowAlpha.
  hintPulse: { periodMs: 1400, amount: 0.05, glowAlpha: 0.5, glowSpread: 0.16 },
  levels: {
    pipes: [10, 25, 50], // pipe pairs in levels 1, 2, 3; every later level repeats the last entry (ends at 10, 35, 85, 135, …)
    lastLevel: 7, // the final level (rectum, = LEVELS.length): crossing its finish line wins the run
    breakPoopY: GAME_HEIGHT / 2, // px: a normal one-player level break's poop glides here, mid-height, and bobs 24 px down from it (plan 28, 5.1: Michael, 16 Nov, as education runs and matches; the banner sits higher, eduBreakLayout's titleY)
    eduBreakPoopY: GAME_HEIGHT / 2, // px: an education run's level break glides it here instead, mid-height between the banner and the row of buttons (plan 28, 1.1: Michael's 15 Nov note; UI may cover it)
    spacingRefLevel: 3, // levels slower than this one space their pipes pipeSpacingPx × (its speed ÷ theirs): 487 px on level 1, 446 on level 2
    speedStep: 25, // px/s added to pipeSpeed per level after the first
    gapScale: [1.1, 1.05], // × gapHeight per level, index = level − 1 (374 / 357 px); later levels use gapHeight as is
    maxSpeed: 325, // px/s cap = level 3's speed: levels 3+ share one cruise; later difficulty is content (hazards, mystery boxes, moving pipes), not a faster scroll
    finishWidthPx: 96, // px width of the checkered finish line (three columns of finishCheckPx checks)
    finishCheckPx: 32, // px size of one check on the finish line
    // Level 1 is a scripted intro: pair (1-based) → the pickup it carries; no random
    // rolls and no bad bacteria until level 2. Gap items ride in that pair's gap; fiber
    // and the bean sit in the open after it (fiber at 4 and 7 = between pairs 4–5 and
    // 7–8, the bean between 9–10). All must be below levels.pipes[0].
    tutorial: { 3: 'probiotic', 4: 'fiber', 7: 'fiber', 9: 'bean' },
    fadeMs: 600, // ms the background crossfades to the next level's colour during the break
    whiteBlend: 0.2, // 0–1 share of white mixed into every level colour (0 = the raw palette)
    barY: 48, // px centre line of the progress bar (air above it from the screen top)
    barHeight: 32, // px height of the progress bar
    barLabelPx: 26, // px font size of the LV n label (digits ≈ 19 px tall, so ~6 px of air inside the track)
    barFlagPx: 34, // px font size of the 🏁
    barInset: 48, // px from the field edges to the bar track (right side also leaves room for the 🏁)
    barAlpha: 0.9, // 0–1 alpha of the bar track
    barTrackColor: 0x3b2314, // dark brown track: every level colour stands out on it (plan 28, 4.4)
    barFillColor: 0xe85e96, // pipe pink: the fill until a level colour is set (setColor)
    barOutlineColor: 0x2a1608, // the thin dark-brown outline around the bar (plan 28, 4.4)
    barOutlinePx: 3, // its width
    barTweenMs: 200, // ms the fill animates to its new width after each pipe
  },
  popup: {
    rowY: [184, 236], // px centres of the popup rows under the 80 px score: showing popups stack oldest first (top row between the bean and probiotic counters)
    shiftMs: 90, // ms a popup slides up a row when the one above it goes
    fontPx: 48, // px font size of both popup rows
    pipeFadeMs: 80, // ms the pipe "+1" fades in, and again out (quick; the next pipe restarts it)
    pipeHoldMs: 250, // ms the pipe "+1" stays at full alpha
    pipeColor: '#ffffff', // white "+1" / "+2"
    fadeMs: 200, // ms the item popup fades in, and again out
    holdMs: 500, // ms the item popup stays at full alpha between the fades
    fiberColor: '#a8f0a8', // light green "+3" when fiber is eaten
    bacteriaColor: '#ff9a9a', // light red "−3" when unshielded bad bacteria hits
  },
  over: {
    panelInMs: 180, // ms the game-over panel scales in
    scoreOffsetY: -180, // px from the panel centre to the score line (a Daily Dump's score is a link to the 🌞 board)
    scoreBoxWidth: 480, // px: the daily score link's hit box (the line is 48 px text)
    rankBox: { dx: 130, dy: 94, width: 240 }, // the daily rank's cell (where a run's coins show): from the panel centre, and its link's width
    cellRowsY: [-116, -48, 20], // px from the panel centre: the summary rows (pickups ×2, then ‼️ / 😢); pipes | coins sit at rankBox.dy (overCellsLayout)
    cellW: 150, // px: a summary cell's tap box (icon and ×n)
    cellH: 50, // px (rows 68 apart; the third row's bottom stays above the rank link's box)
    panelWidth: 560, // px: the panel (its 8 px border included)
    band: { top: -150, bottom: 206 }, // px from the panel centre: the summary's scroll area (the cells and the lines under them), under the score line and down to the buttons' top edge (overBandLayout); it scrolls only when its lines run past the bottom
    buttonOffsetY: 250, // px below the panel centre of the Share | Home row
    buttonWidth: 240, // px per button (Home alone on a test run, centred)
    buttonHeight: 88, // px (= trayHitMin, a thumb-sized Share target)
    buttonGap: 40, // px between Share and Home (Home's halo reaches readyPromptGlowPx past its edge)
    againOffsetY: 362, // px below the panel centre of Play again (under Share | Home)
    againPanelGrowPx: 96, // px the panel grows downward when Play again is shown
    againLiftPx: 40, // px the whole panel moves up when Play again is shown, so its bottom clears the ⏸ above the cog
    // An education panel (plan 21, E5): Home | Play again side by side on Play again's row, the
    // tally as a row of cells, and the lines under the cells a row apart.
    pairWidth: 220, // px: Home and Play again each, side by side (overButtonsLayout's `pair`)
    pairGap: 44, // px between them: Play again's glow stops 20 px short of Home
    pairGlowPx: 24, // px Play again's glow reaches past it on that row (a lone button's reaches readyPromptGlowPx): 10 px inside the panel's border
    eduBandBottom: 290, // px from the panel centre: the summary band's bottom when no bonus button sits over the pair (the row Home left goes to the band; it ends just above the glow)
    // The rows under the coins row, px from the panel centre (overEduLines): the badge line; the ❔ ✅ ❌
    // tally row in its place, or a row under it (plan 26: the panel's bottom row); the note a row under
    // that. A won run's band is shorter (the bonus button takes a row): the tally row stays in view, in
    // the no-badge slot (plan 28, 3.2), and the badge line (wonBadge) and the note start cleanly below
    // its bottom (band.bottom), never cut by it, where the band scrolls.
    eduLinesY: { badge: 156, tally: 160, tallyUnderBadge: 216, note: 220, noteUnderBadge: 268, wonTally: 150, wonTallyUnderBadge: 150, wonBadge: 236, wonNote: 236, wonNoteUnderBadge: 290 },
  },
  shareCard: {
    width: 1080, // px: the shared image, a 4:5 portrait (the largest shape Instagram's feed shows uncropped)
    height: 1350, // px
    border: 16, // px pink frame round the card
    margin: 24, // px kept between the frame and any text (fillText max width)
    headlineY: 130, // px centre of GAME OVER (or the win line)
    headlinePx: 110, // px font size of GAME OVER
    winHeadlinePx: 84, // px font size of the longer win line
    poopBox: { y: 400, width: 520, height: 360, radius: 28, stroke: 10 }, // px: the tan frame round the poop (centre y)
    poopPx: 300, // px the happy poop is drawn at inside the frame
    scoreY: 690, // px centre of "SCORE n · LV n"
    scorePx: 80, // px font size of the score line
    rowY: [820, 940], // px centres of the two pickup rows (fiber · probiotic · postbiotic / bacteria · bean · box)
    columnX: 300, // px from the card centre to the outer columns
    iconPx: 84, // px pickup icons
    countPx: 56, // px font size of the ×n counts
    pipeY: 1065, // px centre of the pipes row
    pipeIconPx: 88, // px height of the pipe-cap icon (the 128x160 top slice of pipe.png)
    pipePx: 68, // px font size of the pipes ×n
    footerY: 1235, // px centre of "Play: sielerjm.github.io/flappy-poop"
    footerPx: 46, // px font size of the footer
  },
  postbiotic: {
    color: '#ffd700', // gold "×2" badge beside the score while the multiplier runs
    glowColor: '#ffb300', // amber glow (text shadow) around the badge
    fontPx: 32, // px font size of the badge (a subscript to the 80 px score)
    glowPx: 12, // px shadow blur; also the text padding so the glow is not clipped
    pulseMs: 600, // ms per pulse (one way)
    minAlpha: 0.7, // 0–1 pulse floor
    maxScale: 1.15, // × size at the top of the pulse
    offsetX: 4, // px from the score digits' right edge to the badge glyphs
    offsetY: 26, // px below hudScoreY (subscript: sits on the digits' baseline)
  },
  items: {
    startScore: 8, // score at which pickups may appear
    hazardFromLevel: 2, // bad bacteria never appear before this level …
    hazardFromPair: 5, // … nor before this pair (1-based) of it: level 2, pair 5 = pipe pair 15 of the run
    chancePerGap: 0.3, // 0–1 chance a gap rolls an item
    fiberPoints: 3, // points added by fiber
    bacteriaPenalty: 3, // points subtracted by unshielded bacteria (3 since probiotics stack)
    probioticPipes: 5, // pipes a probiotic lasts
    postbioticMultiplier: 2, // × on pipes and fiber while a postbiotic runs (fiber eaten with a probiotic up)
    itemRadius: 48, // px circular hitbox = half the 96 logical-px sprite (whole drawing)
    weights: { fiber: 3, probiotic: 2, bacteria: 4 },
    stillPulse: { amount: 0.06, periodMs: 1200 }, // a pickup holding still (no bob) pulses its drawing by ±amount of its size each periodMs; the hitbox never changes
    fiberPeriodMs: 3000, // ms for one full up-and-down bob of a fiber between pipe pairs (beans use beans.travelPeriodMs)
    moveFromLevel: 3, // from this level probiotic / bacteria move up and down inside their gap
    bandMoveFromLevel: 2, // from this level fiber and beans bob between the pairs; before it they hold still, midway between the two gaps
    movePeriodMs: 1600, // ms for one full up-and-down sweep of a moving gap item
    moveMarginPx: 8, // px kept between a moving gap item and the pipe mouths
  },
  // Moving pipes: from fromLevel a share of the pairs bob their gap up and down (a sine on the gap
  // centre; both columns follow, see Play.update). Rows are indexed level − fromLevel (L4 / L5 / L6 /
  // L7+; past the table the last row repeats). The gap's average vertical speed (4 × ampPx ÷ period)
  // rises linearly: speedPx on fromLevel, + speedStepPx per level, so each row's period is derived
  // (pipeMoveParams: 6 / 4 / 4 / 4 s with these swings). The swing is clamped so the gap centre stays
  // inside gapBounds (a pair rolled near the band's edge swings less, so `chance` is not a count of
  // visibly moving pairs). Every row keeps the gap's shift during one column crossing (pipeMoveShiftPx:
  // ampPx · 2π / period × (pipeWidth + poop diameter) / speed) under three quarters of the poop's
  // clearance (gapHeight / 2 − poopRadius), so a centred poop is never clipped by the motion itself,
  // and every period stays ≥ 4 s, a drift rather than a wobble (tests/tuning.test.js).
  pipeMove: {
    fromLevel: 4, // first level with moving pairs; the pair after a fart (centred gap) never moves
    chance: [0.15, 0.3, 0.45, 0.6], // 0–1 chance a spawning pair moves, per row
    ampPx: [30, 40, 60, 80], // px the gap centre swings each way (before the bounds clamp)
    speedPx: 20, // px/s the gap centre averages on fromLevel (30 px each way every 6 s)
    speedStepPx: 20, // px/s added per level after fromLevel: L5 40, L6 60, L7 80
    holdMs: 300, // ms a moving gap rests at each end of its swing, added to the cycle (the swing's speed is unchanged)
    lightenFrac: 0.25, // 0–1 share of white laid over a moving pair's pink (createLightTexture), so it reads apart from still pairs
  },
  mystery: {
    firstLevel: 3, // boxes start on this level: the first is guaranteed …
    firstBefore: 5, // … after one of its first four pairs (picked at random), so it comes before pipe 5; after it boxes roll by weight on every pair
    moveFromLevel: 4, // boxes hold still midway between two gaps before this level; from it they bob at periodMs
    weight: 1.5, // share of the item roll (after the first box) = items.weights.fiber / 2, so a box is half as common as fiber (it takes the fiber spot between the pairs)
    periodMs: 6000, // ms per full up-and-down bob = 2 × items.fiberPeriodMs (half fiber's speed)
    frameMs: 70, // ms per spin frame (the source GIF's timing)
    postbioticPipes: 5, // pipes the postbiotic draw adds, ×2 already on (= items.probioticPipes)
    // 0–1 chance of each draw when a box opens; fiber (the default) takes the rest (0.34).
    // bean1 / bean3 add one / three beans; coin5 / coin10 / coin15 pay that many coins into the purse.
    // No 🏁 skip since plan 28, 4.6 (its 1 % went to fiber); test mode keeps it (Settings' 🏁, grantTest).
    draws: { probiotic: 0.2, bean1: 0.2, postbiotic: 0.05, bean3: 0.05, coin5: 0.1, coin10: 0.05, coin15: 0.01 },
    revealMs: 700, // ms the drawn reward's icon rises out of the box and fades
    revealRisePx: 70, // px it rises
    color: '#ffd700', // gold "+N" for the skipped pairs
  },
  coin: {
    displayPx: 53, // px a kernel is drawn in the field (coin.png's frames are 106 px, so a clean 2:1 shrink; the HUD, shop and Over size their own)
    radius: 26.5, // px circular hitbox = half the 53 px drawing (the whole kernel, like every pickup)
    frameMs: 100, // ms per spin frame of a kernel in the field ('coin-spin'; the source GIF runs at 50 ms, which read too fast)
    firstAfterPipePx: 115, // px from the centre of level 1's last pair to its guaranteed kernel (pipe half-width 64 + the hitbox radius 26.5 + 24 px of air), at that pair's gap height
    perLevel: 1, // coins per level number paid at a finish line (level 3 → 3), to each player in a match
    cleanLevelBonus: 3, // more coins at a finish line reached without a crash in that level: two-player only (a single-player crash ends the run)
    chance: 0.05, // 0–1 chance per pair from level 2 of an extra coin, only in a band slot nothing else took (no fiber, box, bean or guaranteed kernel): ≈ 4 % of pairs
  },
  // The level-break shop (the 💰 under the banner): coins buy one row at a time.
  shop: {
    prices: { fiber: 1, bean: 6, superBean: 16, mystery: 5 }, // coins; superBean fills the bag to beans.superBeans (a super fart ready); mystery opens a box on the plain draw table
    disabledAlpha: 0.35, // 0–1 alpha of a row the purse cannot pay for, or a bean row with the bag full
    panelInMs: 180, // ms the panel scales in
    // A bought mystery box spins a reel of rewards over the panel (right to left, easing out) that
    // stops on its draw, holds pauseMs, then grants it.
    reel: {
      items: 16, // faces on the strip
      tail: 2, // faces after the drawn one, so the window is full when it stops
      spinMs: 1800, // ms from the start to the stop
      pauseMs: 700, // ms the stopped reel holds the draw before it is granted
      iconPx: 72, // px of a face's drawing
      pitchPx: 120, // px between faces
      landScale: 1.25, // the drawn face pops to this scale when it lands
    },
  },
  beans: {
    startScore: 5, // score from which beans may appear
    windowEndScore: 20, // end of the "at least one bean" window (scores 5–20)
    chanceInWindow: 0.15, // 0–1 chance per pipe pair inside the window (fiber's effective rate is ~0.10–0.18)
    chanceAfter: 0.06, // 0–1 chance per pipe pair after the window (below fiber's ~0.10)
    guaranteeScore: 17, // if no bean has spawned yet, the pair spawned at this score carries one (on screen ~2 pipes later, by pipe 20)
    toCharge: 1, // beans needed to ready the fart power
    maxBeans: 3, // beans the poop can carry; none spawn or are taken past this
    superBeans: 3, // beans held at activation that make it a super fart
    powerPipes: 5, // pipe pairs that cross the screen during one fart (1–2 beans)
    superPipes: 20, // pipe pairs during a super fart, in the same clip (≈10× base speed at the peak)
    powerMs: 4344, // ms; fallback super-fart length = the fart_accelerate clip (the loaded sound's duration wins)
    normalPowerMs: 2500, // ms a 1–2 bean fart lasts: its powerPipes go by faster than the clip (a super fart keeps the clip length)
    normalFadeMs: 250, // ms the clip fades out over at the end of a normal fart, then it is cut (its pitch untouched)
    travelPeriodMs: 4000, // ms for one full up-and-down bob
    travelFrac: 0.5, // 0–1 share of the playable height the bob covers, centred (0.5 = middle half)
    wiggleDeg: 15, // degrees of rotation wiggle about the bean's centre (±)
    wigglePeriodMs: 450, // ms per wiggle cycle
    graceMs: 700, // ms of invulnerability after the fart ends (clears a pipe column at level-1 speed: 0.7 × 275 ≥ pipeWidth + poopRadius)
    stinkFrameMs: 180, // ms between stink-line frames while charged
    glowRadiusPx: 64, // px radius of the glow behind the poop (scale 1)
    glowFadeFrac: 0.25, // 0–1 outer share of the glow radius that fades to transparent
    glowMinAlpha: 0.2, // 0–1 white glow pulse floor while charged
    glowMaxAlpha: 0.6, // 0–1 white glow pulse ceiling while charged
    glowPulseMs: 600, // ms per glow pulse (one way)
    buttonEdgeMarginPx: 64, // px from the field's edge to the bean button's rim on a wide (landscape) field, where it sits by the thumb of the settings' hand (beanButtonLayout); portrait and a match half keep it centred
    fartAlphaMs: 250, // ms per opacity swing (1 → 0.5) while farting
    centreMs: 300, // ms the poop takes to float to mid-height when the fart starts (gravity off, flaps ignored until it ends)
    waveAmplitudePx: 60, // px the floating poop rises and falls around mid-height while farting
    wavePeriodMs: 1200, // ms for one full rise-and-fall of the float wave
    waveTiltDeg: 15, // degrees the floating poop tilts: nose up (−) while rising, nose down (+) while falling
    rainbowPeriodMs: 1500, // ms for one full hue cycle of the glow / bean button with superBeans held, and of the super-fart halo
    superGlowAlpha: 0.75, // 0–1 alpha of the rainbow halo behind the poop during a super fart
    superGlowScale: 1.4, // × glow radius during a super fart
    endClearMarginPx: 64, // px of extra scroll kept in hand so the last pipe is fully behind the poop when the fart ends
    beanRadius: 48, // px circular hitbox = half the 96 logical-px sprite
  },
  prefill: {
    leadGrowth: 0.25, // 0–1 share of the field's extra width (beyond a phone's 720) added to the first pair's lead, so a wide field's first pipes settle a little past the middle: more buffer before the poop reaches them (a phone adds nothing)
    sweepMs: 1200, // ms the pre-filled pairs take to come in from the right edge and settle (quadratic ease-out: fast off the edge, braking to the level's scroll speed by about the field's middle, fading in); only a field wider than a phone has anything to sweep
  },
  // Versus: split-screen two-player mode (src/versus.js, scenes/Versus.js). Two phone-width halves side
  // by side on a landscape screen; P1 is the left half, P2 the right.
  versus: {
    minViewportH: 600, // css px; a shorter landscape window (a phone on its side) is not offered two halves
    // Keyboard groups: each is one claimable device on the join screen. Codes are KeyboardEvent.code.
    keys: {
      left: { flap: ['Space', 'KeyW'], power: ['KeyE', 'ShiftLeft'] },
      right: { flap: ['ArrowUp', 'Enter', 'NumpadEnter'], power: ['ShiftRight', 'Numpad0'] },
    },
    countdownMs: 900, // ms per countdown step (3, 2, 1, GO) once both players have claimed a slot; the race starts as GO appears (with the flush) and GO stays up one step
    // A flap within windowMs of GO (the match start or a level start) scrolls that half distancePx further
    // (two 96 px poops) over durationMs on a sine surge, the fart face on; once per start, a fart cancels it.
    // From "1" (countLockMs before GO; plan 74, D1) a press no longer cancels a level's count: inside the last
    // preMs it books the boost, which starts at GO ("Perfect start!", D3); earlier it spends that GO's boost
    // ("Too early!", D2). One verdict per GO per half; the online race keeps the after-GO window only (D4).
    countLockMs: 900,
    startBoost: { windowMs: 300, distancePx: 192, durationMs: 400, preMs: 150 },
    resultPanelW: 820, // px width of the result panel (each player's column a half of it)
    ghostRangePx: 720, // px of distance difference within which the other poop shows in your lumen as a ghost
    ghostAlpha: 0.35, // 0–1 alpha of the ghost when the two are level; fades to 0 at ghostRangePx
    ghostFadeMs: 600, // ms the ghost takes to fade out once the other player is out
    barRivalPx: 28, // px size of the other player's marker on the level bar
    barRivalAlpha: 0.55, // 0–1 alpha of that marker
    dividerPx: 4, // px width of the line between the two halves
    // Catch-up: what a trailing player's mystery box does, by pipes passed behind the other when it opens.
    catchUp: {
      superBehind: 25, // from this many pipes behind the box is a guaranteed bean3 (the bag topped up to three: a super fart ready)
      beanBehindMin: 10, // from this many pipes behind (and below superBehind) the bean draws' odds are multiplied …
      beanOddsMul: 2, // … by this (bean1 0.2 → 0.4, bean3 0.05 → 0.1; fiber's remainder shrinks)
    },
    // Points in a match (single player is untouched): a crash costs deathPenaltyPerLevel × level,
    // never below 0; the first over each finish line earns levelClearBonus. The higher total wins when both are out.
    scoring: {
      deathPenaltyPerLevel: 2, // points lost per level number on a crash (level 3: −6)
      levelClearBonus: 25, // points for the first player over a finish line (the rectum's too); the second gets none
    },
    // A crash in a match does not end the run: the half halts for the tumble, the poop is eased back
    // to mid-screen, blinks (invulnerable, the world still halted), then plays on with a clear screen.
    crashCoinKeep: 0.9, // 0–1 share of a player's coins a crash leaves them, rounded down (15 → 13, 5 → 4, 1 → 0)
    // The shared pause's Resume and Quit (plan 70): Quit ignores taps for quitLockMs after the pause opens (a
    // flapping finger cannot arm it), then a first tap arms it for saveClearConfirmMs; a second tap inside
    // quitHoldMs of the first is ignored (a double tap never quits), after it the race ends with no result.
    quitLockMs: 700,
    quitHoldMs: 700,
    levelSyncDelayMs: 600, // ms after the second player reaches a level's finish line before a tap can start the shared 3-2-1-GO ("Tap to continue" shows then), so the arriving player's last flap does not count
    respawn: {
      crashMs: 700, // ms of tumble after the hit (the world stands still from the hit on)
      glideMs: 700, // ms the poop takes to ease back to mid-screen
      blinkMs: 250, // ms per half blink (1 → blinkAlpha, or back)
      blinkCycles: 3, // full blinks (out and back) before play resumes
      blinkAlpha: 0.2, // 0–1 alpha at the bottom of a blink
    },
  },
  // Online race (🌐, plan 39): the wire protocol's pure parts in src/online.js. Messages carry
  // server time, so the receiver extrapolates latency away; a flap carries its full state, so
  // the ghost replays it exactly between keyframes.
  online: {
    keyframeMs: 500, // ms between `pos` keyframes mid-run (2 Hz; flaps go on top and carry the poop's full state). Michael, 19 Nov: the same ghost as 5 Hz for 43% fewer messages (plan 39 item 34)
    flapMinMs: 200, // ms between `flap` messages at most (5 a second, AUD-144): faster taps fold into one flap sent at the window's end with the poop's state then
    codeTtlMs: 15 * 60 * 1000, // ms a room code lives from its room's last change: mirrors create_room / join_room in db/schema.sql
    clock: {
      samples: 6, // server_now() round trips per sync round (item 15: 5 to 8); the lowest round trip sets the offset
      resyncMs: 60000, // ms after a finished round before the next one starts
      maxRttMs: 2000, // ms; a slower round trip is not used for the offset
    },
    link: {
      slowMs: 1200, // ms since the peer's last message before the HUD's dot reads "slow connection" (keyframes come every keyframeMs)
      lostMs: 3000, // ms before it reads "reconnecting…" (plan 39, 1.6d's C3; Tier 2 pauses the race there)
    },
    // The level break's referee (plan 39, 1.7b, src/onlineRace.js): the host judges each line and starts each level.
    race: {
      firstGraceMs: 600, // ms the host waits after crossing a line before it takes it: a guest claim stamped earlier may still be on the wire (one-way p99 ~145 ms, item 25)
      verdictWaitMs: 3000, // ms a guest at the final line waits for the host's verdict before its run ends without the final win (a lost message must not hold the race's end)
      countLeadMs: 250, // ms from the host's GO decision to the first count step, so the guest hears the go before its 3 shows
      cancelMarginMs: 600, // ms before GO from which a tap no longer takes a ready back: the take-back has to reach the other side before GO
      readyResendMs: 2000, // ms between repeats of this side's ready mark while it waits in a break (a lost mark must not hold both players), and of a standing rematch ask
      claimResendMs: 1000, // ms between repeats of a guest's claim to a line while no verdict has come (a lost claim or verdict; the host answers a repeat with the verdict it gave), up to verdictWaitMs (AUD-098)
      widthResendMs: 500, // ms between repeats of this side's field width from the race's start to its GO, so both reach one width before the count ends (item 14, AUD-097)
      waitOfferMs: 45000, // ms this side waits (ready in a break, or out at the finish) before the race offers Leave or Keep waiting (item 15); Keep waiting starts it over
    },
    // The shared pause (plan 39, 2.1, src/onlineRace.js's createRacePause): a disconnect never ends a race; it pauses both until both say Ready.
    pause: {
      silenceMs: 2000, // ms without a word from the other side, while it is mid-run or paused, before this side counts it lost and pauses (item 17's 2 s; keyframes come every keyframeMs)
      heartbeatMs: 1000, // ms between repeats of this side's pause message while it is paused: the one message a second that keeps a paused side from reading as silent (at most half of silenceMs)
      leaveConfirmMs: 4000, // ms the pause overlay's Leave waits for its second tap (it ends the race for both, with no winner), then it asks again
    },
    // Reload resume (plan 39, 2.3, D4): a reload mid-race rejoins the room and both players rewind to the current level's start.
    resume: {
      maxAgeMs: 6 * 60 * 60 * 1000, // ms the resume record is good for (wall clock): the server ends a playing room 6 h after its race started
      beatMs: 1000, // ms between the racing page's beats on its resume record (2.3b, a window timer: Phaser's loop stops in a hidden tab, a 1 s timer still runs)
      staleMs: 5000, // ms without a beat after which another page may take the race over (2.3b: the page that had it is gone or frozen; a relaunch takes longer); a page that lost it steps aside when it wakes
    },
    // The race's report (finish_match, 2.5): both devices report; the first to report hears 'playing'
    // until the other's report is in, so it asks again.
    report: {
      retryMs: [2000, 4000, 8000, 16000, 30000], // ms before each resend after a lost answer (offline, a deadlock, a first 'no match'); then it gives up
      pollMs: 3000, // ms between the first asks while the other device has not reported yet
      polls: 10, // quick asks (every pollMs) before they slow to slowPollMs
      slowPollMs: 15000, // ms between the later asks
      waitMs: 100000, // ms asking before "not saved yet": the other device's whole resend window (retryMs, a timed-out try before each, a poll of skew; a test ties them) (2.7, AUD-109). A waiting, unpaired device never reports (M1 rule 2)
    },
    // Friends and online status (plan 39, 3.3; item 58's "For 3.3"): this device's beat while 🌐 is
    // open or a race runs, and the Friends screen's dots.
    status: {
      beatMs: 20000, // ms between online_beat(true) calls; under half of the schema's c_fresh (60 s), so one lost beat never reads offline (a test ties them)
      pollMs: 10000, // ms between friend_statuses() reads while the Friends screen shows: a friend's dot changes within about this long
      badgeMs: 30000, // ms between friend_list() reads for the Friends button's badge while the online home shows
      opponents: 5, // recent opponents listed on the Friends screen (distinct players from online_history, not friends yet)
    },
    inventoryY0: 268, // px: the purse and bean rows' first centre in an online race, below the opponent's pill (its top 82, bottom 228 with the slow / lost word), not over it
    ghost: {
      maxExtrapolateMs: 1000, // ms past the last message the ghost keeps moving; then it holds until the next one
      smoothMs: 120, // ms a correction (a fart surge, a late flap) is blended out over instead of jumping
      snapPx: 400, // px; a correction larger than this (a respawn, a re-anchor) snaps at once
    },
    // The transport (src/onlineNet.js, plan 39 1.4), from the 0.3 spike's measurements on Frankfurt.
    net: {
      joinTimeoutMs: 15000, // ms a room channel's first join may take (the spike's joins took 46-298 ms; a refusal ~2 s)
      rpcTimeoutMs: 6000, // ms before an online RPC counts as offline (p90 166 ms on cellular)
      refreshMarginMs: 10 * 60 * 1000, // ms; a session token ending sooner is refreshed before a channel join (the JWT lives 1 h)
      rejoinMs: [5000, 15000, 30000, 60000], // ms before each rejoin by hand after the events cap closed the channel (a ~60 s moving average); then it gives up
      presenceTracks: 4, // presence tracks per presenceWindowMs at most: Realtime allows 5 calls per client per 30 s and the 6th closed the channel (item 23)
      presenceWindowMs: 30000, // ms
      verifyGapMs: 500, // ms between room_state checks of the server's events (a peer can broadcast their names too)
      sampleRetryMs: 2000, // ms after a failed server_now sample before the next one
    },
  },
  // Tournament (🏅, every two-player session): a World Cup bracket for minPlayers–maxPlayers
  // on one device, two at a time (src/tournament.js); byes fill the bracket to 2, 4 or 8. Every
  // two-player session is a tournament: two players race the Final alone.
  tournament: {
    minPlayers: 2,
    minPostPlayers: 2, // the 🏅 board's floor (submit_tournament): two players race the Final alone, gold and silver (plan 39, 2.4b and 2.5)
    maxPlayers: 8,
    levelPipes: [10, 25, 35, 35, 35, 35, 50], // pipe pairs per level in a tournament race (225 in all; a normal run's levels.pipes makes 285)
    // Recent players (plan 74, D5; src/tournamentRecent.js): a pasted player is kept on this device for ttlMs
    // after they last played (sliding), maxAgeMs after they were first kept at most, max entries at most.
    recent: { ttlMs: 86400000, maxAgeMs: 604800000, max: 8 },
  },
  // Daily Dump (🌞): once per UTC day, every player flies the same date-seeded endless course at one
  // level from minLevel–maxLevel (dailyLevel in logic.js; db/schema.sql's daily_level and its level
  // CHECK repeat both numbers).
  daily: {
    minLevel: 3,
    maxLevel: 7,
    // Every 1 December's Daily is this level, not the hash's (plan 57, D7; Michael 29 Nov: 1 Dec 2026 hashes to level 6,
    // where few players would reach the sure Advent gift at pair 9). db/schema.sql's daily_level has the same case.
    firstAdventLevel: 4,
  },
  // 💪 Trials (plan 33): hand-built endless courses, the same for everyone and every attempt, pure flying (no
  // items, farts, coins or shop), scored by pipes passed. The numbers live here; src/trials.js holds the rules over
  // them. A ramp is { from, step, every, to }: the value starts at `from` and moves `step` once every `every`
  // (pairs for gap, spacing, swing and motion; pipes passed for speed) until it reaches `to`, then holds. Unset, a
  // trial flies level 3's own numbers (325 px/s, 340 px gaps, 412 px spacing). First guesses: tuned on the phone in
  // Stage 5. Retuning after launch bumps that trial's `rev` (its board starts again); before the push it needs none.
  trials: {
    from: '2027-01-01', // UTC day Trials open (trialsOpen): the 💪 button shows from it; the server refuses earlier posts
    level: 3, // a trial run sits on this level for good (trialRunStart: its pairs counted, a score of 0)
    goal: 25, // pipes for a trial's ✓ (Cleared): counts toward "Completed x/7" and opens the next locked trial (the unlock chain, 0.41.2: trialUnlocked)
    firstOpen: 3, // trials open once 🏆 level 1 is cleared (trials 1 to 3); each ✓ opens one more, in order (trialsOpenCount)
    slackPx: 20, // px every gap keeps above gapFloor at its speed and physics (tests/trials.test.js walk)
    clearedY: 0.36, // the "✓ Cleared!" popup's height on the field, a share of its height (2.3c)
    clearedHoldMs: 1200, // ms the popup holds at full alpha between its 200 ms fade in and out
    marginPx: 100, // px every gap change (plus any swing) keeps under the reach between two pairs (stepReach)
    list: [
      { id: 'high_low', n: 1, tier: 1, rev: 1, swing: { from: 160, step: 40, every: 5 } }, // gaps alternate high and low; the swing (px, centre to centre) widens to the full lumen, capped by the reach
      { id: 'fast_food', n: 2, tier: 1, rev: 1, speed: { from: 420 }, pairS: 1.1 }, // px/s from the first pipe (cruise 325); pairS: s between pairs at that speed, never under 412 px
      { id: 'squeeze', n: 3, tier: 1, rev: 1, gap: { from: 340, step: -10, every: 5, to: 230 } }, // px gap, −10 every 5 pairs
      { id: 'rush_hour', n: 4, tier: 1, rev: 1, speed: { from: 300, step: 15, every: 10, to: 520 }, pairS: 1.1 }, // px/s, +15 every 10 pipes
      { id: 'tailgate', n: 5, tier: 2, rev: 1, spacing: { from: 412, step: -12, every: 5, to: 300 } }, // px between pairs, −12 every 5 pairs; the gaps vary less as they bunch (the reach)
      { id: 'peristalsis', n: 6, tier: 2, rev: 1, swingAmp: { from: 40, step: 10, every: 10, to: 100 }, swingMs: { from: 6000, step: -200, every: 10, to: 4800 } }, // every pair moves: px each way and ms per sweep (pipeMove clearance and ≥ 4 s hold)
      { id: 'heavy_load', n: 7, tier: 2, rev: 1, gravityMul: 1.3, flapMul: 1.15, gap: { from: 340, step: -5, every: 10, to: 230 } }, // a heavier poop; gaps shrink slowly to gapFloor at that physics + 20
    ],
  },
  // Education mode (📚, plan 21; src/education.js): quiz cards on a spaced-repetition scheduler (FSRS-6,
  // as in Anki: src/fsrs.js, plan 26), graded from the tap alone: wrong = again; right on a card's
  // first sight = good; right later = easy / good / hard by response time.
  education: {
    grade: { fastMs: 3000, slowMs: 8000 }, // ms: a right answer under fastMs is easy, over slowMs hard, between good (placeholders until real answer times)
    fsrs: {
      // FSRS-6's 21 default weights (py-fsrs DEFAULT_PARAMETERS; src/fsrs.js FSRS_W): fitted to Anki users' ratings, not to this game's
      w: [0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666, 0.796, 1.4835, 0.0614, 0.2629, 1.6483, 0.6014, 1.8729, 0.5425, 0.0912, 0.0658, 0.1542],
      retention: 0.9, // 0–1: a card comes back when the chance of recalling it has fallen to this
      maxDays: 365, // the longest wait between reviews, in days
    },
    newPerDay: null, // held off (plan 28, Stage 3b: each level break asks its own new cards): null is no daily cap; a number turns it back on as new cards a device may first see per local day (plan 26, Anki's daily limit), breaks and revives together; past it, quizzes ask due cards, then practice
    minGap: 5, // the last minGap cards shown are skipped by the next pick, across quiz sessions, while anything else can be picked
    generalShare: 0.25, // 0–1 chance a revive's new-card pick takes a general card (when there is one) instead of the level's deck; a level break offers its own general card (breakDecks, plan 28, Stage 3b)
    strikes: 3, // wrong answers without a right one before a revive quiz ends the run
    restoreStreak: 3, // right answers in a row (the revive's first included) that restore what the crash took
    priceScale: [1, 1.25, 1.5, 2, 2.5, 3, 3.5], // shop prices × this per level in an education run (ceil; the last row past level 7)
    masteredDays: 21, // days: a card in review with a stability this long or more counts as mastered (Anki's "mature" is a 21-day interval)
    explainMinMs: 1500, // ms the quiz's Next waits after a wrong answer, so the explanation gets read
    breakCoins: { new: 3, review: 2, practice: 1, missed: 1 }, // coins a right answer in a level break's quiz pays, by why the card was asked (plan 28, Stage 3b: Michael, 16 Nov): a new card, a due review, a card practiced early, a missed card answered right; once per card a local day
    purseGlow: { radiusPx: 44, fadeFrac: 0.7, peakAlpha: 0.6, fadeMs: 700, color: 0xffe58a, spinTurns: 2 }, // the soft glow behind the quiz card's purse when a right answer pays (plan 28, 1.2): px radius, 0–1 outer share that fades, alpha at its peak, ms to fade out, tint
    superQ: { enabled: true, rewardBase: 8, rewardPerLevel: 2, penalty: 5, displayPx: 115, radiusPx: 60, edgePairs: 2, bobPx: 10, bobPeriodMs: 1800 }, // the challenge question bubble (plan 34): once a level in a 📚 run while an unmet challenge card is left; right pays rewardBase + rewardPerLevel × level (10 to 22), wrong costs penalty or the whole purse if less; drawn displayPx wide with a radiusPx hitbox, floating ±bobPx over bobPeriodMs, never on a level's first or last edgePairs pairs
    buryCoinsPerLevel: 3, // a Skip (plan 26, A2; a gate's Bury in plan 25): coins × the level just cleared; a due card also goes to tomorrow
    buryPerDay: 3, // due cards a device may skip (bury) in one local day; new and practice cards have no limit (plan 26, A2)
    newPerLevelChoices: [3, 5, 'all'], // the 📚 popup's choices for new cards a level break asks a visit (settings eduNewPerLevel; plan 28, Stage 3b)
    newPerLevelDefault: 5, // the one pressed until the player chooses
    duePerBreak: 10, // stored due cards one level break's gate asks, the most urgent first; the rest come under Keep practicing (plan 28, Stage 3b); null: no limit. Cards missed in the break count on top
    buryMs: 86400000, // ms a skipped (buried) due card waits at least (24 h, so a bury just before midnight is not back at 00:00; education.js skipUntil waits for the next local midnight when that is later, on a 25-hour day)
    revivePenaltyPerLevel: 2, // points a quiz revive costs per level number (level 3: −6), charged when the player is revived; the two-player crash's value to start
    reviveBlinkMs: 750, // ms the revived poop blinks at mid-height after Fly on, before play resumes (no glide; the field was refilled under the quiz)
    boardMinRuns: 3, // graded runs before a sharing player is listed on the 📚 board (education_board in db/schema.sql lists from the same number)
    badgeMinAnswers: 5, // answers (in breaks and revives) a run needs to be graded: for the grade badges, the 🤓 streak and the average grade (a run ended by a Quit that counts as quitting, a revive's or a break's with cards due or nothing answered, is never graded)
  },
  // The loading splash (src/splash.js, #splash in index.html): note cards over the Phaser download and
  // Boot's preload, then a Continue button. Its colours and sizes are CSS in index.html (they paint
  // before any module loads).
  splash: {
    hintMs: 4000, // ms each card stays before the next slides in, until the player browses
    slideMs: 250, // ms a card takes to slide in
    fadeMs: 200, // ms the splash takes to fade out after Continue
    swipePx: 40, // css px of horizontal travel a swipe (or a mouse drag) needs
    featureMax: 6, // the newest this many feature notes join the deck; older ones age out (6 since plan 33's 💪 card, Q5: so 📚 stays in January; the dated 💪 and 🎁 cards drop after the slice)
    // The 🎁 Advent gift card (plan 57, D6; Michael 29 Nov): in the deck every December, and this year from the push, the
    // day giftFrom to that month's end. splashPool drops it on any other day, after the featureMax slice.
    giftFrom: '2026-11-29',
    storageKey: 'flappyPoop.splash', // localStorage key: the deck and the features already shown
    // The ring only ever fills, chasing a target (ringTarget) at a speed (ringStep) of the gap ÷
    // ringEaseMs, held between ringMinPerSec and ringMaxPerSec (shares of the ring per second): the top
    // speed is its viscosity, the floor makes it finish; a cached load (ready within ringCachedMs) fills at ringFastPerSec.
    ringEaseMs: 200, // ms: the chase's time constant
    ringMaxPerSec: 1.6, // ring / s at most (a cached load uses ringFastPerSec)
    ringMinPerSec: 0.6, // ring / s at least, while behind its target
    ringFrameCapMs: 50, // ms: a longer frame (Phaser compiling) pauses the ring instead of jumping it
    ringFastPerSec: 3.4, // ring / s on a cached load (plan 35, 2.5): empty to full in about 300 ms, not 600 to 1100
    ringCachedMs: 1500, // ms: Boot ready this soon after the splash started counts as a cached load (a Slow 4G revalidate takes ~3.7 s, a warm one ~0.4 s)
    waitCap: 0.2, // 0–1: the share the ring creeps to during the Phaser download, before Boot reports
    waitHalfMs: 3000, // ms: the creep is half of waitCap after this long (and still moving at 30 s)
  },
  gamepad: {
    // Standard-mapping button indices (Xbox: A 0, B 1, X 2, Y 3, LB 4, RB 5, LT 6, RT 7, View 8, Menu 9, d-pad 12–15).
    // A pad that reports another layout (pad.mapping !== 'standard') is retuned here, not in code.
    select: 0, // A: flap / start / resume / press the ringed button
    back: 1, // B: close the top overlay, resume from pause, hide the ring
    mute: 3, // Y: toggle sound
    power: 7, // RT: fire the bean power (analog; see triggerThreshold)
    pause: 9, // Menu: pause / resume
    up: 12, // d-pad
    down: 13,
    left: 14,
    right: 15,
    triggerThreshold: 0.5, // 0–1 fraction of RT travel that counts as a press (Phaser's default 1 = pulled to the stop)
    stickDeadzone: 0.5, // 0–1 stick deflection below which a stick does not navigate
    repeatDelayMs: 350, // ms a stick is held before it starts repeating
    repeatEveryMs: 150, // ms between repeats while held
  },
  // The frame meter (?perf in the URL, src/ui/perfMeter.js): debug only, off for players.
  perf: {
    periodFrames: 120, // frames whose median raw delta is the display's frame period
    longFactor: 1.5, // × that period: a frame this long or longer counts as a hitch
    refreshMs: 500, // ms between meter redraws (the meter must not cause what it measures)
  },
  focus: {
    ringPad: 10, // px the ring sits outside the focused button's bounds
    ringWidth: 4, // px stroke
    ringRadius: 14, // px corner radius
    fillAlpha: 0.18, // 0–1 translucent white inside the ring so it lifts off the villi (0 = outline only)
    pulseScale: 1.06, // × ring scale at the top of the pulse
    pulseMs: 500, // ms per pulse (one way)
    scrollStepPx: 160, // px a d-pad up / down scrolls About and How to play
  },
  // Christmas (plan 17): all of December (UTC, or test mode's Pretend date) is the season. Decoration only in Stage 1.
  advent: {
    seasonMonth: 12, // the season's month (1–12): adventSeason holds from day 1 of it
    seasonLastDay: 31, // the season's last day of that month (inclusive)
    // "Happy Bowelidays!" (all December, Michael 26 Nov; English for everyone; D16 (b)): its width as a share of the field, its centre's y
    // (between the ceiling villi's tips, y 234, and the title's ink, y 345), and the PNG's height / width (947 x 170).
    bowelidays: { widthFrac: 0.6, y: 290, aspect: 170 / 947 },
    countdownPx: 30, // px font of the countdown line under the title (1–25 Dec; readyLayout's countdown box)
    // Home snowfall (src/ui/snowfall.js): white dots drifting down the ready screen; none under reduced motion (D6).
    snow: { count: 36, minSpeed: 28, maxSpeed: 64, driftPx: 16, driftMs: 3200, minPx: 6, maxPx: 12, alpha: 0.9, depth: 9, windMin: 0.7, windMax: 1.3, // windMin / windMax: each flake's share of a wind (2.7), drawn once
      // A fart's streaks (1c.6, Gate A 11a / 11b): a flake at minV px/s or more is drawn stretched along its path; a super
      // fart's also has a soft copy behind it, softH times as tall at softAlpha (a blur). None under reduced motion (no snow).
      streak: { minV: 150, softH: 1.6, softAlpha: 0.25 } },
    santaDot: { radius: 9, color: 0xff3b30, ring: 2, ringColor: 0xffffff, homeDx: 31, homeDy: -31, titleInset: 3 }, // the red dot on the 🎅 (1b.2e; sheet 10): home's on the rim at 45°, the title's on the glyph's top-right corner
    snowCap: { ox: -6.5, oy: -14.5 }, // px from a bottom pipe's cap top-left to the snow layer's top-left (process_art's --anchor report)
    // Advent pieces (Stage 2, 2.6): piece k comes out on k Dec, up to `count` (submit_advent_piece's 24); a December Daily run
    // offers one, rolled from the pieces out that the device has not found (today's weighs todayWeight, each other 1), in the
    // first band slot nothing else took from the pair drawn at the run's start (per-attempt RNG, never the course): none
    // before minPair (the slot after pipe 5), then a chance of startChance at it rising stepChance a pair, plus missChance for
    // each run of the day that ended without it; no guarantee pair (Michael, 27 Nov, Stage 1c T9 / T10). Since plan 57's run
    // gate (D4, Michael 29 Nov: about 5 Daily runs a piece) a run holds a gift at all with chance runChance, plus
    // runMissChance for each of the day's misses (capped at 1: certain from the 16th run), folded into the same one draw
    // (adventSpawnRoll); a run holds or not, then shows it from the pipe odds above. A miss is a run that passed at least
    // missMinPipes pipes and ended without its piece (his call: a shorter run adds none; no player text says so).
    // On 1 December (every year) every run that rolls a piece shows it from pair firstDayPair, past the gate and the pipe
    // odds, until piece 1 is caught, at the plainest Quality (plan 57, D5; Michael 29 Nov: "so people learn that it's
    // possible to see the mystery box"). He asked for pipe 10; 9 because 1 Dec 2026 at level 4 storms over pairs 10 to 13.
    piece: { count: 24, minPair: 5, startChance: 0.03, stepChance: 0.006, missChance: 0.005, runChance: 0.25, runMissChance: 0.05, missMinPipes: 5, todayWeight: 3, firstDayPair: 9 },
    // The home screen's Advent button (2.15a; S14, Gate A sheet 5): the piece's box at iconPx in the round button, and
    // "N/24" (countPx, gold) centred countDx / countDy from the button's centre, on its lower right as the 📚's count.
    button: { iconPx: 60, countPx: 24, countDx: 40, countDy: 40 },
    // The Advent book's picture (Stage 2c, 2.13): Michael's picture cut by tools/advent_puzzle.py into cols x rows cells of
    // cellPx texture px (2x, drawn at half: 166 logical px), frames in reading order (cell c at column c mod cols, row
    // floor(c / cols)). Piece k (out on k Dec) fills cell order[k − 1]: one plain shuffle shared by every player
    // (Michael, S7, 26 Nov), made once with createRng(20261201) and Fisher-Yates and fixed here as data. Since plan 56
    // the cells are jigsaw pieces (`--shape jigsaw --seed 20261201 --tab 0.26`, Gate A sheet B, Michael 28 Nov): each
    // frame is its cell plus padPx on every side, where its tabs reach (alpha 0 beyond the piece; the grid's outer edges
    // are flat), so a frame is cellPx + 2 x padPx (516) and draws at 258 logical px centred on its 166 px slot. padPx 0
    // would be a square sheet.
    puzzle: { cols: 4, rows: 6, cellPx: 332, padPx: 92, order: [7, 14, 4, 18, 17, 22, 12, 10, 20, 3, 23, 19, 8, 13, 1, 0, 11, 16, 21, 9, 15, 2, 5, 6] },
    // December's fairy lights (Stage 1c, 1c.9, T14; Gate A sheet 11, L1, Michael 27 Nov): assets/advent/fairy-lights.png
    // (texW x texH, its ends evened by tools/process_art.py so it tiles) drawn at `scale` in a tile sprite the field's
    // width, its wire's top at wireTop (the art's wire starts wireDy px down), at `depth`: over the pipes and the ceiling
    // strip (5), under the snow (9), the home buttons (19 to 22) and the HUD (20). It scrolls with the ceiling (still on
    // the home screen). Each bulb ([x, y, colour] in the art's px) glows by turns (glowPx, twinkle: peak alpha, each
    // bulb's own period from minMs to maxMs); none under reduced motion. While it shows, the HUD's texts wear a faint white
    // drop shadow and its icons a soft white copy (shadow; T14b, his idea at Gate A).
    lights: {
      texW: 768, texH: 152, scale: 0.5, wireTop: 104, wireDy: 6, depth: 6, glowPx: 26,
      bulbs: [[44, 104, 0xd53e4f], [157, 84, 0x1b9e77], [244, 105, 0xfee08b], [345, 83, 0x3288bd], [425, 97, 0xd53e4f], [537, 102, 0x1b9e77], [617, 84, 0xfee08b], [725, 102, 0x3288bd]],
      twinkle: { maxAlpha: 0.6, minMs: 900, maxMs: 2200 },
      shadow: { color: 'rgba(255, 255, 255, 0.55)', blur: 8, dx: 0, dy: 3, iconAlpha: 0.4, iconGrow: 1.15 },
    },
    // December's floor snow (plan 59, Michael 30 Nov): two 1440 x 256 tiles (texW x texH: 720 x 128 game px at `scale`)
    // whose top sits `above` px over the ground strip (his guide). The blanket at backDepth (over the pipes and
    // their snow caps, 0.5, under the ground strip, 5: seen only between the arch tips, his layering A); the white puffs
    // at frontDepth (over the strip, under the fairy lights, 6). Scrolled with the ground; decoration only.
    groundSnow: { texW: 1440, texH: 256, scale: 0.5, above: 32, backDepth: 4.5, frontDepth: 5.5 },
    // The Advent book (2.15, Gate A sheet 5, Michael 26 Nov): a width x height panel centred on the field, "N of 24 found"
    // (countPx) countDy from its centre, the grid's top gridDy from it; slots of cellPx x spriteDisplayScale (166) with no gaps.
    // A locked slot is its own piece's silhouette (the frame under a fill tint) in a checkerboard of lockFill and lockFillB,
    // so locked neighbours read apart (plan 56, D6 a, Michael 28 Nov); without the sheet or a fill tint (a Canvas
    // renderer would show the picture) it is a flat lockFill square with a 1 px lockLine. Every owned piece wears a star
    // of radius starR on its disc (TUNING.advent.quality, plan 54), centred starInset px in from its slot's top-right
    // corner, so the disc and its rings stay inside the cell's solid corner (Q12, Michael 30 Nov; a cell's corners are
    // always solid picture: the tabs sit in the middle of each edge; tools/advent_puzzle.py checks the disc at 2x).
    // The stars' toggle (plan 54, Q8; a pill since Preview C, Michael 30 Nov): the game's switch (ui/toggle.js) on the
    // ✕'s row, its track toggle.trackW x trackH centred toggle.dx left of the ✕ with the gold star (toggle.starR) toggle.gap
    // to its left; the hit zone covers both, toggleHit px tall, toggle.pad past each end, never nearer the count's centre
    // than countHalfW (an allowance for "N of 24 found" at countPx, which the smoke measures: 123 px at 24 in en).
    book: { width: 696, height: 1112, countPx: 36, countDy: -508, gridDy: -460, lockFill: 0x2a1420, lockFillB: 0x371d2a, lockLine: 0x4a2a3a, starR: 15, starInset: 24,
      countHalfW: 128, toggleHit: 88, toggle: { trackW: 64, trackH: 36, starR: 16, gap: 16, pad: 6, dx: 86 } },
    // Piece Quality (plan 54, Stage 2; Michael 30 Nov): an on-day piece's stored score (0 to 10000, the chance it would
    // still be hidden after what was flown that day) picks a WoW Quality tier by `cuts` (B, Q7: a score above cuts[i] is
    // the plainer tier, at or under it the rarer): Common, Uncommon, Rare, Epic, Legendary in WoW's `colors` (Q3). A piece
    // found after its day wears `poor` (WoW's gray); an on-day piece with no score on this device the old `gold` (Q4).
    // Each star sits on a dark disc (`disc`: radius starR + pad, so every color reads on any picture) with rings[tier]
    // rings in its color (Epic one, Legendary two: Rare vs Epic and Uncommon vs Legendary collapse under deuteranopia,
    // and the rings part Legendary's orange from the gold): ring k at the disc's rim plus (k - 1) x ring.step, the disc
    // growing to hold it. A flown piece's star pops in over popMs after the lock click (none under reduced motion).
    quality: {
      cuts: [7000, 4500, 2500, 1000],
      colors: [0xffffff, 0x1eff00, 0x0070dd, 0xa335ee, 0xff8000],
      poor: 0x9d9d9d,
      gold: 0xffd600,
      rings: [0, 0, 0, 1, 2],
      disc: { color: 0x1a0b14, alpha: 0.85, pad: 5 },
      ring: { width: 2, step: 3.5 },
      outline: 0x1a0b14, // px 2: the star's own outline, as before
      popMs: 300,
      shareMin: 5, // the tap card's share line needs at least this many scored on-day finds of the piece (Stage 4), so a lone early finder never reads 100 %
      // A piece's points on the 🧩 board and the profile (plan 73, D1): Poor (found after its day) 1, then Common 2 to
      // Legendary 6 by tier (an on-day piece with no score, gold, counts as Common). A found piece always outscores a
      // missing one. Mirrored in db/schema.sql (advent_points over advent_tier); tests/adventSchema.test.js keeps them equal.
      points: { poor: 1, tiers: [2, 3, 4, 5, 6] },
    },
    // The add-piece animation (2.15a; S14): a piece the book has not shown yet appears at the grid's centre at 1:1 (its
    // 516 px frame) over a white glow with the book dimmed by `dim` (appearMs, the chimes building), flies to its slot
    // (flyMs), lands with the lock click while its glow fades (fadeMs). At most `flights` pieces fly when the book opens
    // (the latest ones); older ones land in place at once. Under reduced motion none flies. The glow (plan 56, D5,
    // Michael 28 Nov): a flight's is a white halo from the piece's own outline reaching glowPad texture px, one texture
    // for that flight, dropped when its landing's fade ends; an instant landing's is a white fill-tinted copy of the piece
    // behind it, tintGrow larger at tintAlpha (no new texture), so a book opened on many unseen pieces paints no blurs in
    // bulk. Without the sheet or a fill tint it is the rounded-square halo of the cell.
    bookAnim: {
      appearMs: 1000, flyMs: 1300, fadeMs: 1000, popMs: 300, glowPad: 28, tintGrow: 1.06, tintAlpha: 0.8, dim: 0.45, flights: 3, lockDelayMs: 120, // lockDelayMs: the click after the landing (Michael, 27 Nov, T2)
      // The "N of 24 to go!" line with the click (1c.7, T7; Gate A 11e): bold gold at px (shrunk by 2 to fit maxW) on a
      // dark pill, centred on the book; pops in (popMs, from 0.6), holds holdMs, floats up floatPx and fades (fadeMs).
      // Under reduced motion it shows still for the same time, then goes.
      toGo: { px: 48, minPx: 28, maxW: 600, popMs: 250, holdMs: 900, floatPx: 40, fadeMs: 500, padX: 24, padY: 14, pillR: 28, pillAlpha: 0.75 },
    },
    // Snow storms (Stage 2, 2.7): December Daily runs and, while `matches` is on, every match (Versus, a tournament race,
    // an online race; plan 17, T16, Michael 27 Nov), from the shared course (course.storm), so every run of a day, both
    // halves of a match and both devices of a race meet the same storms at the same pairs; Singleplayer waits for 2027.
    // A match storms from level fromLevel on (firstPair counted from that level's start; levels 1 and 2 stay calm, 1c.S1
    // (3)), and each storm, its banner included, stays inside one level: none on a level's first pair (its banner would
    // show before the line) or in its last linePairs pairs (it would blow across the line, 1c.S1 (5)); a level break
    // calms the air. The switch, the schedule, the pull and the season are in the race's protocol version (online.js).
    // A pair at least firstPair pairs into the run, and pairs + gapPairs after
    // the last storm's first pair, starts one when its draw is under `chance`; a banner shows one pair ahead; the storm
    // lasts `pairs` pairs, its pull eased in and out over rampMs (none during a fart: the fart lifts it, and it comes back
    // after). While it blows the flap is flapMul as strong and the scroll is dragged to scrollMul of the level's speed
    // (Michael, 27 Nov, 1c.4: 30 % on every level); the moving pairs' drift slows by the same share (Play.stepPipeMove),
    // so a gap shifts no more during a crossing than in calm air (tests/tuning.test.js). tests/adventStorm.test.js keeps
    // the climb per pair at 85 % or more and the 700 ms grace after a fart that ends in a storm clear of a pipe column.
    // The look is Gate A's option H2 (Michael, 27 Nov, sheet 11; 1c.6): a headwind, `extra` storm flakes over the light
    // snow, falling fallMul times as fast, minPx to maxPx, blown right to left at their mean fall over tan(angleDeg) (about
    // 20° below the horizontal) with gusts of ±gust that never reverse, and `swirls` whirls of radius swirlR (tangential
    // speed up to swirlS; swirlPull 0, plan 57: any pull toward the centre is a sink the snow gathers on in clumps that
    // never break up, so the whirls only turn it, tests/snowfall.test.js) whose centres sit 2 × swirlR apart. No streaks:
    // it reads as drag. A fart blows the snow right to left at fartWind px/s (a super fart superWind),
    // eased over fartRampMs, in every December run, each flake drawn as a streak fartTau (superTau) s of its speed long
    // (TUNING.advent.snow.streak); in a storm the fart's look takes over over the same ramp while the pull keeps rampMs.
    storm: {
      matches: true, fromLevel: 3, linePairs: 3, // T16: storms in every match, from level 3, none within 3 pairs of a level line
      firstPair: 6, chance: 0.075, pairs: 4, gapPairs: 8, rampMs: 600, flapMul: 0.92, scrollMul: 0.7,
      extra: 200, fallMul: 2, minPx: 5, maxPx: 14, angleDeg: 20, gust: 0.5, swirls: 4, swirlR: 120, swirlS: 300, swirlPull: 0,
      fartWind: 560, superWind: 760, fartTau: 0.035, superTau: 0.06, fartRampMs: 250, bannerPx: 48, bannerY: 320,
      // The gusts' wobble: two sines in [−1, 1] (share, period in s, phase), and how far from the field's edges a swirl's
      // centre may sit (px) and how fast it drifts (a share of the wind). Gate A's model (tools/advent_preview.py).
      gustWaves: [{ share: 0.65, periodS: 2.6, phase: 0 }, { share: 0.35, periodS: 1.1, phase: 1.3 }],
      swirlMargin: { x: 100, top: 300, bottom: 280 }, swirlDrift: 0.5,
    },
    // December's sounds (2.7a; Michael's Pixabay clips, CREDITS.md): the twinkle when a piece is caught, and the blizzard
    // looped under a storm, faded in from the banner (blizzardFadeMs) and out as the storm ends. Levels for his listen check.
    sound: { foundVolume: 0.54, blizzardVolume: 0.7, blizzardFadeMs: 1200, addVolume: 0.7, lockVolume: 0.8 }, // foundVolume: 10 % under 0.6 (Michael, 27 Nov); addVolume / lockVolume: the book's chimes and click (2.15a)
    // The 🎅 that stands in for the 🌞 all December: Santa, Mrs. Claus and Mx Claus, plain and in the five skin
    // tones. A visit picks from the plain three (plainSantas, pickSanta) unless the player saved one in the picker,
    // which offers every variant this device draws as one glyph (supportedSantas). Keep the plain three: they are
    // the changing 🎅's pool, and the first is the fallback.
    santas: [
      '\u{1F385}', '\u{1F385}\u{1F3FB}', '\u{1F385}\u{1F3FC}', '\u{1F385}\u{1F3FD}', '\u{1F385}\u{1F3FE}', '\u{1F385}\u{1F3FF}',
      '\u{1F936}', '\u{1F936}\u{1F3FB}', '\u{1F936}\u{1F3FC}', '\u{1F936}\u{1F3FD}', '\u{1F936}\u{1F3FE}', '\u{1F936}\u{1F3FF}',
      '\u{1F9D1}\u200D\u{1F384}', '\u{1F9D1}\u{1F3FB}\u200D\u{1F384}', '\u{1F9D1}\u{1F3FC}\u200D\u{1F384}', '\u{1F9D1}\u{1F3FD}\u200D\u{1F384}', '\u{1F9D1}\u{1F3FE}\u200D\u{1F384}', '\u{1F9D1}\u{1F3FF}\u200D\u{1F384}',
    ],
  },
};

// Gut segments the poop travels through, one per level, in order. `key` is the
// i18n name key (`level.<key>`). Past the last row a level has no name.
export const LEVELS = [{ key: 'stomach' }, { key: 'duodenum' }, { key: 'jejunum' }, { key: 'ileum' }, { key: 'caecum' }, { key: 'colon' }, { key: 'rectum' }];

// Solid background colour per level, cycling past the end (level 7 = colour 1 …).
// ColorBrewer Set2 (the light Dark2) minus its orange #fc8d62 and salmon #fb8072,
// which sit too close to the villi pink (#ec8ca0, within ~60 channel units) and would wash the fringes
// out; tests/levels.test.js keeps every colour at a distance from the villi and
// the cream bands (#f6ded2).
export const LEVEL_COLORS = [
  0xe5c494, // tan (level 1)
  0x66c2a5, // teal
  0x8da0cb, // periwinkle
  0xa6d854, // lime
  0xffd92f, // yellow
  0x80b1d3, // light blue
];

// Transparent overlay layers drawn over the level colour, back to front. Each is a
// tileSprite of `key` (loaded in Boot) scrolled at `parallax` × the pipe speed.
export const BACKGROUND = {
  layers: [{ key: 'villi', parallax: 0.25 }],
};

// Test mode: a session-only sandbox (start level, invincible, power-ups on demand)
// whose runs never save. Typing one of `words` in the save panel's Username field and
// pressing Save toggles it; a trigger word is never stored as a name (so it can never
// relabel the player's leaderboard row). It is public in
// this source on purpose: test runs cannot reach the top list or the leaderboard.
export const TEST_MODE = {
  words: ['pooptest', 'testpoop'], // triggers (either spelling), matched trimmed and case-insensitively (each fits NAME_MAX 16)
  defaultInvincible: true, // Invincible toggle state when test mode turns on
};

// Education mode (📚, plan 21): for everyone since plan 28 (the 📚 switch on every device; enabled is the
// off switch). Its old unlock word is still refused as a name, like TEST_MODE's words.
export const EDUCATION = {
  enabled: true, // the off switch (plan 28, 2.3): false hides 📚 for everyone (the switch, the 📚 tab, the profile's section, Education data) with one change and a push
  words: ['poopschool'], // the old unlock word (until plan 28): still refused as a name, with a line that 📚 is for everyone now (eduWordRetired); matched like TEST_MODE.words
  // The tester pilot (plan 21, Stage 3b; src/research.js, RESEARCH.md): answers sent by choice.
  consentVersion: 'pilot-2', // the version of RESEARCH.md a tester agrees to on joining; change it when the notice changes what is collected or why
  researchUrl: 'https://github.com/sielerjm/flappy-poop/blob/main/RESEARCH.md', // the notice, linked from the Education data panel
  researchBatch: 200, // answer events sent per batch at most (submit_research_events takes up to 200)
  researchQueueMax: 2000, // answer events kept on the device while they cannot be sent; the oldest go first when full
  backupMaxBytes: 1_000_000, // the largest backup a restore reads, file or pasted text (plan 28, 3.1b; a backup of every card is about 20 kB)
};

// The README's step-by-step tutorials (plan 78), linked from the help pages (plan 80). A slug goes here only once its page
// is on main (tests/tutorialLinks.test.js checks docs/tutorials/index.json). The pages are in English only.
export const TUTORIALS = {
  baseUrl: 'https://github.com/sielerjm/flappy-poop/blob/main/docs/tutorials/',
  slugs: ['getting-started', 'tournament', 'online-race', 'daily-dump'], // How to play lists them in this order
};

// Share from the game-over panel (src/share.js): the image's file name, the share
// sheet title, and the link in the message (always the live game, even from localhost).
export const SHARE = {
  url: 'https://sielerjm.github.io/flappy-poop/',
  title: 'Flappy Poop',
  fileName: 'flappy-poop-score.png',
};

// Shared leaderboard (Supabase, plain fetch; see db/schema.sql and src/leaderboard.js).
// Both values are copied from the Supabase dashboard and are public by design: they
// ship to every player's browser. The schema's grants are the security boundary.
// An empty dataApi or publishableKey disables the feature (no requests are made).
export const LEADERBOARD = {
  dataApi: 'https://soaakwxspmpcprgyywul.supabase.co/rest/v1', // Data API base URL
  publishableKey: 'sb_publishable_yPcLgM5m3UwiywHuSH2nVA_46Eq1Cle', // sent as the apikey header
  timeoutMs: 4000, // ms before a request is abandoned (the game never waits on it)
  resyncHiddenMs: 30000, // a page shown again after a hide this long (or longer) sends its queues again (plan 35, 1.4: createResync)
  limit: 25, // rows fetched and shown on the board (Top 25)
  trialLimit: 10, // rows of a 💪 trial board the Trials overlay shows (its top 10; trial_board's own default; plan 33)
  visibleRows: 14, // rows inside the board's window at once; the rest of the page scrolls (finger, wheel, d-pad); the ‹ 26-50 › row sits under them (plan 28, 5.2: was 15)
  storageKey: 'flappyPoop.leaderboard', // localStorage key for the last confirmed submit
  mergesKey: 'flappyPoop.merges', // localStorage key for account merges still to send (merge_players after a Load user code)
  trialsSeenKey: 'flappyPoop.trialsSeen', // localStorage key for the 💪 glow (plan 72): { <player id, '' with none>: how many trials were open when they last opened the Trials overlay }
  trialCarryKey: 'flappyPoop.trialCarry', // localStorage key for the rename { id, name } a 💪 post has carried to this player's trial rows (plan 71), so the next sync does not post it again
  renameKey: 'flappyPoop.rename', // localStorage key for a rename typed on this device, until a post carries it to the board (else the device adopts the board's name)
  tournamentRecentKey: 'flappyPoop.tournamentRecent', // localStorage key for Recent players (plan 74, D5): [{ id, name, at, first }] per pasted tournament player, 24 h sliding, 7 days and 8 at most; this device only, pruned at load, cleared by Forget all and Sign out (src/tournamentRecent.js alone reads it)
  tournamentRosterKey: 'flappyPoop.tournamentRoster', // localStorage key for the last tournament roster (plan 74, 1.6): named guests, the host as a flag and pasted players as Recent ids only; 24 h, cleared with Recent
  tournamentsKey: 'flappyPoop.tournaments', // localStorage key for finished tournaments (🏅) the board has not confirmed yet (submit_tournament)
  tournamentQueueMax: 20, // finished tournaments kept for a later post; the oldest goes first when full
  racePostsKey: 'flappyPoop.racePosts', // an older client's queue of split-screen race scores for 🏆 (plan 39 2.5): cleared unsent on load (clearRacePosts; plan 61: races count on 🏅 only)
  santaKey: 'flappyPoop.santa', // localStorage key for the last 🎅 the home screen showed (plan 17), so a reload never repeats it
  santaChoiceKey: 'flappyPoop.santaChoice', // the 🎅 a player saved in the picker (plan 17, 1b.2e): this device's, kept by Clear user
  santaDotKey: 'flappyPoop.santaDot', // true once the picker has been opened: the red dot on the 🎅 is gone for good (1b.2e)
  dailyKey: 'flappyPoop.daily', // localStorage key for this device's Daily Dump (🌞) attempt: claimed at the start, rewritten as the score grows
  dailyQueueKey: 'flappyPoop.dailyQueue', // localStorage key for Daily Dump scores the board has not confirmed yet (submit_daily_score)
  trialKey: 'flappyPoop.trial', // localStorage key for this device's 💪 Trials (plan 33): { players: { <id>: { best: { '<trial>:<rev>': pipes }, cleared: { <trial>: day } } } }, keyed by player so another player here starts clean
  trialQueueKey: 'flappyPoop.trialQueue', // localStorage key for 💪 trial bests the board has not taken yet (submit_trial_score; plan 33, 4.1): one per player, trial and rev
  trialQueueMax: 20, // trial bests kept for a later post: push 2's ten trials for two players on one device; the oldest goes first when full
  dailyQueueMax: 3, // daily scores kept for a later post (one per player and day); the oldest goes first when full
  adventKey: 'flappyPoop.advent', // localStorage key prefix for this device's Advent pieces (plan 17, 2.6): '<prefix>.<season>' holds { found: { piece: day }, miss: { day, n } }; the book is the device's own record
  adventQueueKey: 'flappyPoop.adventQueue', // localStorage key for Advent pieces the board has not stored yet (submit_advent_piece), one per player, season and piece
  adventQueueMax: 48, // pieces kept for a later post: a season's 24 for two players on one device; the oldest go first when full
  runQueueKey: 'flappyPoop.runQueue', // localStorage key for run summaries not yet sent (submit_runs; plan 30)
  runQueueMax: 50, // run summaries kept for a later send; the oldest go first when full (never the run behind a best not yet posted)
  runBatchMax: 20, // run summaries a sync sends in one submit_runs call (the server takes at most 20)
  runWaitSyncs: 3, // syncs a post waits for its run to be sent first, then it goes anyway
  eduKey: 'flappyPoop.eduSrs', // localStorage key for this device's education cards (plan 21): each card's scheduler state and tallies, and the last cards shown
  eduConsentKey: 'flappyPoop.eduConsent', // localStorage key for this device's consent to the education tester pilot (plan 21): the notice's version, the phase and when; absent unless the tester joined
  researchQueueKey: 'flappyPoop.researchQueue', // localStorage key for a pilot tester's answer events the server has not confirmed yet (submit_research_events)
  eduShareKey: 'flappyPoop.eduShare', // localStorage key for this device's 📚 board sharing (plan 21): whether the player shares their education grades, the round of sharing, and what of this device's record the board already has
  careerKey: 'flappyPoop.career', // localStorage key for this device's lifetime counters and achievements (plan 08): what waits to be sent, the batch in flight, the server's last totals, unlocks and claims
  onlineSessionKey: 'flappyPoop.onlineSession', // localStorage key for this device's anonymous Supabase Auth session (plan 39, 🌐 only): supabase-js keeps it there; a bearer secret, never sent anywhere else nor exported
  onlineRaceKey: 'flappyPoop.onlineRace', // localStorage key for the room code of the online race this device is in (plan 39, 1.8, item 46): set at the race's hand-off, cleared by Leave; a code still there on the next entry to 🌐 is a race left by a reload, so its room is left first (else the server refuses this device a new room for up to 6 h). '.test' suffix on the test project
  onlineResumeKey: 'flappyPoop.onlineResume', // localStorage key for the online race's resume record (plan 39, 2.3, D4; 2.3b: localStorage, so a relaunched home-screen app or a reopened tab rejoins too): the race's room, round and seat, the pause round, each level's start (score, purse, beans, probiotic, crashes, level wins), its owner (the racing page's tab id) and that page's beat; '.test' on the test project; gone when the race ends, is abandoned or left
  onlineTabKey: 'flappyPoop.onlineTab', // sessionStorage key for this page's tab id (plan 39, 2.3b): the resume record's owner; a reload keeps it (pagehide marks it closed), a new tab, a relaunch or a duplicated tab gets a new one
  onlineTrustKey: 'flappyPoop.onlineTrust', // localStorage key for whether this device was last seen trusted online (plan 39, 1.6a, M1): true / false, so a demotion while it was away can be told; cleared by Clear, a Load of another player and Remove this device
  streaksKey: 'flappyPoop.streaks', // localStorage key for this device's Singleplayer and Daily Dump day streaks (plan 34): { single, daily }, each { day, streak, best }; never sent, not in the backup
  dailyMaxScore: 10000, // the Daily Dump cap (endless runs); matches daily_scores' CHECK and submit_daily_score() in db/schema.sql
  maxScore: 1000, // scores above this are not submitted (matches the CHECK and submit_score() in db/schema.sql); a full 285-pair run with ×2 fits
};
