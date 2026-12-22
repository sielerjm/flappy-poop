// What's new: one entry per shipped version, newest first. Pure data, Node-safe:
// the Changelog overlay renders it and tests/changelog.test.js keeps it honest
// (the first entry must be VERSION, so a bump without notes fails npm test and
// therefore npm run push). Dates are the push day, written like LAST_UPDATED.
// Work that shipped between two bumps is listed under the version it shipped as.

import { LOCALES } from './i18n.js';

export const CHANGELOG = [
  {
    version: '0.43.1',
    date: '22 Dec 2026',
    notes: {
      en: [
        '📖 The help pages now link to step-by-step tutorials with pictures: Getting started, Tournament, Online race and Daily Dump. Find them at the bottom of How to play, or tap (?) in a mode.',
      ],
      'zh-Hans': [
        '📖 帮助页面现在附有图文教程（英文）的链接：新手入门、锦标赛、在线比赛和每日一拉。在“玩法说明”最下方，或点各模式里的 (?) 就能找到。',
      ],
    },
  },
  {
    version: '0.43.0',
    date: '20 Dec 2026',
    notes: {
      en: [
        '🌐 Friends: add a friend with a 6-digit friend code. In 🤝 Friends, tap Get my code and send it; your friend taps Add by code and types it in.',
      ],
      'zh-Hans': [
        '🌐 好友：现在可以用 6 位好友码加好友了。在🤝 好友里点“获取好友码”发给朋友，朋友点“用码加好友”并输入即可。',
      ],
    },
  },
  {
    version: '0.42.1',
    date: '17 Dec 2026',
    notes: {
      en: [
        '🏅 Tournaments: Save turns a guest into a player. Send them the user code it shows: they sign in with it on their own phone or computer and keep playing as themselves.',
      ],
      'zh-Hans': [
        '🏅 锦标赛：“保存”可以把访客变成玩家。把显示的用户码发给他们，他们在自己的手机或电脑上用它登录，就能继续以自己的身份玩。',
      ],
    },
  },
  {
    version: '0.42.0',
    date: '17 Dec 2026',
    notes: {
      en: [
        '👥 Two players: a tap on the last "1" no longer stops the count. Press right at GO for a perfect start; too early and you miss the boost.',
        '🏅 Tournaments: Recent brings back players pasted on this device in the last 24 hours with one tap. Tap a guest\'s name to change it; it stays on this device.',
        '🏅 Before each race, Up next shows who takes which side and which keys to press.',
        '🏅 Reloaded the page? "Same players as last time" brings back the last tournament\'s lineup for 24 hours.',
      ],
      'zh-Hans': [
        '👥 双人模式：倒数到最后的“1”时点击不会再中断倒数。正好在“出发！”时按下就是完美起步；按得太早就没有加速。',
        '🏅 锦标赛：“最近”一键找回过去 24 小时内在这台设备上粘贴过的玩家。点击访客的名字就能改名，名字只保存在这台设备上。',
        '🏅 每场比赛前，“下一场”会显示谁在哪一边、该按哪些键。',
        '🏅 刷新了页面？“和上次一样的玩家”可在 24 小时内找回上一场锦标赛的阵容。',
      ],
    },
  },
  {
    version: '0.41.2',
    date: '17 Dec 2026',
    notes: {
      en: [
        '🔧 Small improvements behind the scenes.',
      ],
      'zh-Hans': [
        '🔧 一些幕后的小改进。',
      ],
    },
  },
  {
    version: '0.41.1',
    date: '16 Dec 2026',
    notes: {
      en: [
        '🔧 Small improvements behind the scenes.',
      ],
      'zh-Hans': [
        '🔧 一些幕后的小改进。',
      ],
    },
  },
  {
    version: '0.41.0',
    date: '16 Dec 2026',
    notes: {
      en: [
        '🧩 The Advent board now ranks by points: rarer pieces score more. Your profile shows your pieces by rarity all December.',
      ],
      'zh-Hans': [
        '🧩 圣诞拼图榜现在按积分排名：越稀有的拼图分越高。整个12月，你的个人资料都会按稀有度显示你的拼图。',
      ],
    },
  },
  {
    version: '0.40.2',
    date: '15 Dec 2026',
    notes: {
      en: [
        '🏆 Small fixes to the leaderboards.',
      ],
      'zh-Hans': [
        '🏆 排行榜的一些小修复。',
      ],
    },
  },
  {
    version: '0.40.1',
    date: '13 Dec 2026',
    notes: {
      en: [
        '⏸ In a two-player race, the pause now has Resume and Quit. Tap Quit twice to end the race: nothing is recorded, and the tournament panel opens on the same race, ready to play it again.',
      ],
      'zh-Hans': [
        '⏸ 双人比赛暂停时，现在有“继续”和“结束”两个按钮。点两次“结束”即可结束这场比赛：不记录任何结果，锦标赛面板会打开同一场比赛，可以重新开始。',
      ],
    },
  },
  {
    version: '0.40.0',
    date: '3 Dec 2026',
    notes: {
      en: [
        '💪 From 1 January: Trials. Tap the 💪 on the home screen for seven hand-built courses, the same for every player and every try. No items, farts, coins or shop: just flying. Each one gets harder as you go and has its own board, with 🥇 🥈 🥉 for the top three.',
        '✓ Fly past 25 pipes to clear a trial. Clear 🏆 level 1 to open the first three trials; each trial you clear opens the next one. Your best on each trial shows in your profile.',
        '🧩 The 💪 takes the Advent button\'s place on the home screen. Your Advent book is still in your profile panel (🧩 Advent).',
      ],
      'zh-Hans': [
        '💪 1月1日起：试炼。点主页上的💪，挑战七条精心设计的赛道，每位玩家、每次尝试都一样。没有道具、屁、金币或商店，只有飞行。每条赛道越飞越难，各有自己的排行榜，前三名显示🥇🥈🥉。',
        '✓ 飞过25根管道即通过一项试炼。通过第 1 关 🏆 即可解锁前三项试炼；每通过一项试炼就解锁下一项。你在每项试炼的最好成绩会显示在个人资料里。',
        '🧩 💪占据了主页上圣诞拼图按钮的位置。你的圣诞拼图仍在个人面板里（🧩 圣诞拼图）。',
      ],
    },
  },
  {
    version: '0.39.3',
    date: '7 Dec 2026',
    notes: {
      en: [
        '🌐 A device that another of your devices removed under 📱 Devices no longer says "Something went wrong online" when it comes back. It signs in again by itself, says it was removed, and you can pair it again. Typing the code of your own room now says it is your own room, instead of "No room has that code".',
      ],
      'zh-Hans': [
        '🌐 被你的另一台设备在“📱 设备”中移除的设备，回来时不再显示“在线功能出了点问题”。它会自动重新登录，告诉你它已被移除，你可以重新配对。输入你自己房间的房间码时，现在会告诉你这是你自己的房间，而不再显示“没有这个房间码的房间”。',
      ],
    },
  },
  {
    version: '0.39.2',
    date: '1 Dec 2026',
    notes: {
      en: [
        '🏆 The 🏆 board is for singleplayer runs only again. Race scores, from a tournament on one screen or an online race, count on the 🏅 board alone: in a race a crash puts you back in, so a race score is not one run. Where a race score had become a player\'s 🏆 best, the board shows their best singleplayer run again.',
      ],
      'zh-Hans': [
        '🏆 🏆榜重新只记单人游戏的成绩。比赛的分数，无论是同屏锦标赛还是在线比赛，都只记到🏅榜上：比赛中撞到后还能继续，所以比赛分数不算一局的成绩。如果比赛分数曾成为某位玩家在🏆榜上的最高分，现在榜上重新显示他们单人游戏的最好成绩。',
      ],
    },
  },
  {
    version: '0.39.1',
    date: '30 Nov 2026',
    notes: {
      en: [
        '🎄 The holly bean is now a little smaller.',
      ],
      'zh-Hans': [
        '🎄 戴着冬青的豆子现在小了一点。',
      ],
    },
  },
  {
    version: '0.39.0',
    date: '30 Nov 2026',
    notes: {
      en: [
        '⭐ The stars in the Advent puzzle now show how long each piece hid from you on its day: white, green, blue, purple, then orange for the longest wait. A gray star marks a piece found on a later day. Use the switch at the top of the puzzle to hide them.',
        '🎁 Once you catch the gift in a Daily Dump run, its box shows under your coins and beans until the run ends.',
        '☁️ Your puzzle stars are now saved with your player, so they come with you to a new phone and come back after you sign out and in again.',
        '🔍 Tap a piece of the Advent puzzle to read its story: its star\'s name, the day you found it, the runs and pipes it took, and what share of that day\'s finders had one as rare.',
        '🎄 All December the postbiotic wears a cluster of Christmas ornaments, snow settles on the villi along the floor, and snowstorms come half as often.',
      ],
      'zh-Hans': [
        '⭐ 圣诞拼图上的星星现在会显示每块拼图在当天藏了多久：白、绿、蓝、紫，橙色表示藏得最久。灰色的星表示之后某天才找到。用圣诞拼图顶部的开关可以隐藏它们。',
        '🎁 在每日一拉里接住礼物盒后，礼物盒会显示在金币和豆子下面，直到这一局结束。',
        '☁️ 圣诞拼图的星星现在会和你的玩家一起保存：在新手机上登录，或退出登录后再登录，星星都会回来。',
        '🔍 点圣诞拼图里的一块拼图，看它的故事：星的名字、你哪天找到它、用了几局飞过几根管道，以及当天找到它的玩家里有多少人的星和你的一样稀有。',
        '🎄 整个十二月，后生元都挂着一串圣诞彩球，地面的绒毛上积起了雪，暴风雪出现的次数也减半了。',
      ],
    },
  },
  {
    version: '0.38.2',
    date: '30 Nov 2026',
    notes: {
      en: [
        '🈶 A few Chinese wordings now match the game\'s own terms (toilet mode, 篡位 for Dethroned), and some older What\'s new lines were corrected.',
      ],
      'zh-Hans': [
        '🈶 几处中文用词改成了与游戏自己的术语一致（如厕模式、“篡位”对应 Dethroned），一些旧的更新说明也已更正。',
      ],
    },
  },
  {
    version: '0.38.1',
    date: '29 Nov 2026',
    notes: {
      en: [
        '❄️ Snowstorms still swirl the snow, but no longer gather it into clumps, and once a storm has passed the snow falls evenly again.',
        '🧩 Puzzle pieces are now harder to find: not every Daily Dump run hides one (about one run in four at first, more after each run that day that ended without it), and in a run that does, it tends to turn up a little later.',
      ],
      'zh-Hans': [
        '❄️ 暴风雪里的雪花照样打着旋儿，但不再聚成一团一团；暴风雪过后，雪花又会均匀地飘落。',
        '🧩 拼图现在更难找了：不是每一局每日一拉都藏着拼图（起初大约四局里有一局，当天每有一局没找到，下一局的机会就大一点），藏着拼图的那一局，拼图也往往出现得晚一点。',
      ],
    },
  },
  {
    version: '0.38.0',
    date: '28 Nov 2026',
    notes: {
      en: [
        '🧩 The Advent puzzle’s pieces are now real jigsaw pieces: their tabs lock together into one picture, and each piece still to find shows as a dark jigsaw shape. Pieces you have already found stay in their places.',
      ],
      'zh-Hans': [
        '🧩 圣诞拼图的每一块现在都是真正的拼图块：凸起和凹口互相咬合，拼成一幅画；还没找到的拼图显示为深色的拼图形状。已经找到的拼图位置不变。',
      ],
    },
  },
  {
    version: '0.37.0',
    date: '28 Nov 2026',
    notes: {
      en: [
        '👥 In a two-player race, side by side or 🌐 online, the first one over a level’s finish line no longer sees the progress bar jump ahead empty: it stays full on the level you just finished, and the other player’s poop keeps moving along it until they cross too. The bar moves on at the next level’s GO.',
      ],
      'zh-Hans': [
        '👥 双人比赛中（同屏或🌐在线），先越过终点线的一方，顶部的进度条不再一下子跳到下一关并清空：它会停在刚完成的那一关，保持满格，对方的便便会继续在上面前进，直到对方也过线。下一关喊“出发！”时进度条才切换。',
      ],
    },
  },
  {
    version: '0.36.0',
    date: '27 Nov 2026',
    notes: {
      en: [
        '🧩 Advent, all December: every Daily Dump run hides a wrapped gift holding a puzzle piece. It shows from pipe 5 on: each pipe you pass makes it a little more likely, and so does each run that day that ended without it. Catch the day’s piece, or one from a day you missed, and collect all 24: by 24 Dec for the 🎄 Christmas Tree badge, or by 31 Dec for the 🌲 Evergreen.',
        '🧩 The Advent puzzle: tap the 🧩 button at the top left of the home screen to watch your pieces come together into one picture. After you find a piece the button glows until you open the puzzle; the new piece then flies into its place and tells you how many are still to go. It also opens from the 🧩 line in the Daily Dump window and from YOUR PLAYER, and its (?) explains the rules. A new 🧩 tab on the leaderboard ranks everyone by pieces found, with a 🎄 or 🌲 beside each player who has earned a tree.',
        '🌞 In December the Daily Dump stays open all day: play it as often as you like, and your best score of the day goes on the board. A 🎁 beside a name means that player found the day’s piece.',
        '❄️ Snowstorms blow through December Daily Dump runs, and through two-player and online races from level 3 on: the snow swirls against you, the wind slows you down and each tap lifts you a little less. Watch for "Snowstorm ahead!". A fart blasts through it: the snow streaks past and the wind lets go while it lasts.',
        '🎅 Choose your boweliday character: in December, tap the 🎅 in the title of the Daily Dump window and pick your favorite, in any skin tone; it is saved on this device. Until you choose, it changes each visit between Santa, Mrs. Claus and Mx Claus; a red dot shows where to tap, and the (?) in the window explains December. The December look reaches every corner: the loading screen\'s poop wears its Santa hat, the bean wears holly, fairy lights twinkle along the top of the screen, and the counters in a run, the game-over panel and its share card, How to play and the Shop dress up too.',
      ],
      'zh-Hans': [
        '🧩 整个十二月的降临活动：每局每日一拉都藏着一份包好的礼物，里面是一块拼图。拼图从第 5 根管道起才会出现：每多过一根管道，出现的机会就大一点；当天每有一局没找到，机会也会大一点。找到当天的拼图，或补上错过那天的拼图，集齐全部24块：12月24日前集齐得🎄“2026 圣诞树”徽章，12月31日前集齐得🌲“2026 常青树”。',
        '🧩 圣诞拼图：点主页左上角的🧩按钮，看你十二月找到的拼图拼成一幅画。找到新拼图后，按钮会一直发光，直到你打开圣诞拼图：新拼图会飞到自己的位置上，并告诉你还差几块。也可以从每日一拉窗口里的🧩那一行或“你的玩家”打开，里面的(?)会说明规则。排行榜新增🧩标签，按找到的拼图数给所有人排名，获得圣诞树的玩家名字旁会显示🎄或🌲。',
        '🌞 十二月里每日一拉全天开放：想玩几次都行，当天的最好成绩记到排行榜上。名字旁边的🎁表示这位玩家找到了当天的拼图。',
        '❄️ 十二月的每日一拉会刮暴风雪，双人模式和在线比赛从第 3 关起也会刮：雪花迎面打着旋儿吹来，狂风拖慢你的速度，每次点击也飞得低一点。留意“前方有暴风雪！”。放屁能冲破风雪：放屁期间雪花呼啸而过，狂风也不再拖慢你。',
        '🎅 选择你的节日角色：十二月里，点每日一拉窗口标题里的🎅，选你最喜欢的一个，任何肤色都行，只保存在这台设备上。选好之前，它每次来访都会在圣诞老人、圣诞老奶奶和中性圣诞人之间轮换；小红点告诉你该点哪里，窗口里的(?)会说明十二月的玩法。节日装扮遍布各处：加载画面上的便便戴上了圣诞帽，豆子戴上了冬青，屏幕顶部挂着一串闪烁的圣诞彩灯，游戏中的计数、游戏结束界面和分享图、玩法说明和商店也都换了装。',
      ],
    },
  },
  {
    version: '0.32.0',
    date: '26 Nov 2026',
    notes: {
      en: [
        '🎅 From 1 December, all month long: a boweliday character stands in for the 🌞, a different one each time the home screen opens (Santa, Mrs. Claus or Mx Claus).',
        '💩 Your poop wears a Santa hat, and so do the bad bacteria; fiber turns into a candy cane, the probiotic into gingerbread, and snow sits on the pipes. Only the look changes: the game plays the same.',
        '❄️ Snow falls all month, on the home screen and in every game. The home screen says Happy Bowelidays! over the title, with a countdown under it: "20 sleeps till Christmas", then Merry Christmas! on the 25th.',
      ],
      'zh-Hans': [
        '🎅 从12月1日起，整个十二月由节日角色代替🌞，每次打开主页都会换一位（圣诞老人、圣诞老奶奶或中性圣诞人）。',
        '💩 你的便便戴上了圣诞帽，有害细菌也戴上了；纤维变成拐杖糖，益生菌变成姜饼，管道上还积了雪。只是外观变了，玩法完全一样。',
        '❄️ 整个十二月都在下雪，主页和每种游戏模式里都有。主页标题上方是 Happy Bowelidays!，下方是圣诞倒计时：“离圣诞节还有20晚”，25日显示“圣诞快乐！”。',
      ],
    },
  },
  {
    version: '0.30.0',
    date: '25 Nov 2026',
    notes: {
      en: [
        '🚫 A run that ends before the first pipe no longer counts: it adds nothing to your stats, streaks or badges, and the game-over panel says so. So a day when you only tap once and crash no longer keeps your 🔥 Singleplayer streak alive, on this device or on your profile.',
        '🌞 A Daily Dump that crashes before its first pipe gives you the day back: tap Play again to start today’s run over, with no penalty. The same goes for a Daily Dump cut off by a reload before its first pipe. Its streak day now counts once you cross a pipe.',
      ],
      'zh-Hans': [
        '🚫 在第一根管道之前就结束的一局不再计入：不会增加你的统计、连续天数或徽章，游戏结束界面也会说明。所以，如果某天你只点了一下就撞了，这一天不再延续你的🔥单人模式连续天数，本机和你的个人资料都一样。',
        '🌞 每日一拉如果在第一根管道之前就撞了，今天的机会会还给你：点“再玩一次”重新开始今天的一局，不受任何影响。在第一根管道之前因刷新而中断的每日一拉也一样。它的连续天数在你穿过第一根管道时才计入。',
      ],
    },
  },
  {
    version: '0.29.0',
    date: '25 Nov 2026',
    notes: {
      en: [
        '📶 Plays without a connection: once you have played on this device, the game opens and plays in airplane mode too. Your scores reach the leaderboards when you are back online. 🔄 Updates arrive at your next launch, and Settings › Reload game still fetches everything fresh.',
        '⚡ Quicker to open: the game’s drawings download at less than half the size and look the same; once it is on your device, the loading ring fills in about a third of a second and the game no longer checks each file with the server; the quiz, revive, challenge bubble and two-player sounds load once the game is open.',
        '⏭️ Less waiting: Play again gets you flying in about half the time, and Settings has a new switch, Skip to home when loaded, that goes straight to the home screen once the game has loaded, with no Continue tap.',
        'Your player screen is new: Create user to pick a username, or Sign in with your user code from another device. After Create user, a short note says what your user code is and how to use it. Signed in, the screen is your player: your code with Copy, your profile and 📚, and ? to explain each part. Sign out asks first and shows your code, so you can copy it before you go. Made two players by mistake? Merge players… shows both side by side: tap the one whose name stays, then Merge for good. Two players with usernames now join only this way, never by signing in.',
        '🛠️ Fixes: a leaderboard of exactly 25 or 50 players no longer offers an empty next page; in a two-player race the second one out no longer reads "Waiting for P1…"; and Quit at a level break waits a moment before its second tap, so a double tap cannot end your run by accident.',
      ],
      'zh-Hans': [
        '📶 没有网络也能玩：在这台设备上玩过之后，开着飞行模式也能打开游戏并照常游玩。重新联网后，你的分数会上传到排行榜。🔄 更新会在下次打开游戏时生效；“设置”里的“刷新游戏”仍会重新下载全部内容。',
        '⚡ 打开更快：游戏里的图画下载大小不到原来的一半，看起来和以前一样；游戏已经存在你的设备上时，加载圆环大约三分之一秒就转满，也不用再逐个向服务器确认文件；答题、复活、挑战泡泡和双人模式的音效会在游戏打开后再加载。',
        '⏭️ 等待更短：点“再玩一次”后，起飞只需原来大约一半的时间；“设置”新增“加载后直接进入主页”：打开后，游戏加载完成就直接进入主页，不用再点“继续”。',
        '“你的玩家”界面焕然一新：点“创建用户”选一个用户名，或者用另一台设备上的用户码“登录”。创建用户后，会有一段简短说明，告诉你用户码是什么、怎么用。登录后，这个界面就是你的玩家：你的用户码（可复制）、你的个人资料和 📚，点 ? 可以看每一部分的说明。“退出登录”会先询问并显示你的用户码，方便你离开前复制。不小心建了两个玩家？“合并玩家…”会把两个并排显示：点选要保留名字的那一个，再点“永久合并”。现在两个有用户名的玩家只能这样合并，登录不会再合并。',
        '🛠️ 修复：正好 25 或 50 名玩家的排行榜不再多出一页空白；双人比赛中第二个出来的玩家不再显示“等待P1…”；关卡休息时的“结束”在第二次点击前会稍等片刻，连点也不会误结束本局。',
      ],
    },
  },
  {
    version: '0.28.0',
    date: '24 Nov 2026',
    notes: {
      en: [
        '🌐 Online races now ride out real life: a dropped connection, a call or another app pauses both games until you both tap Ready, and a reload or a reopened app rejoins the race at the start of the current level. Leave asks twice, since it ends the race for both of you.',
        '🌐 Online races are saved: the winner gets gold and the other player silver on the 🏅 board, both scores go to the 🏆 board, and 🏁 Recent races shows your last races and your biggest online rival, for your eyes only. Split-screen two-player tournaments now count on 🏅 and 🏆 too.',
        '🤝 Friends: after a race you finished together, add the other player as a friend. See who is online, accept or decline requests, remove or block a player. Only your friends see your status, and only while you are in 🌐 online. Pair a device in 📱 Devices to see 🤝 Friends.',
        '✉️ Invite a friend who is online from 🤝 Friends: one tap puts them in your room, ready to race. Or tap Share to send a link to your room: a friend who opens it joins once signed in.',
        'Tap ? in the 🌐 window to learn how online races work. Online races are new, so you may hit a bug: tap 💬 to report it. Also, a held key counts as one tap online, a new race can start a minute after the last one began, and the online pause and the join keypad are easier to tap.',
      ],
      'zh-Hans': [
        '🌐 在线比赛更经得起意外了：网络断开、来电或切到别的应用时，两边的游戏一起暂停，等你们都点“准备”再继续；比赛中途刷新页面或重新打开应用，会从当前关卡的开头回到比赛。“离开”要点两次，因为它会让双方的比赛都结束。',
        '🌐 在线比赛会保存：赢家在 🏅 榜上得金牌，另一位得银牌，双方的分数都会记到 🏆 榜上；🏁 最近比赛会显示你最近的比赛和在线最大对手，只有你能看到。分屏的双人锦标赛现在也会记到 🏅 和 🏆 榜上。',
        '🤝 好友：和对方一起完成一场比赛后，可以把对方加为好友。可以看到谁在线，接受或拒绝请求，删除或屏蔽玩家。只有你的好友能看到你的状态，而且只在你打开 🌐 在线时。在 📱 设备里配对后，才能看到 🤝 好友。',
        '✉️ 在 🤝 好友里邀请在线的好友：对方点一下就进入你的房间，准备比赛。也可以点“分享”发送房间链接：朋友打开后，登录就会加入你的房间。',
        '在 🌐 窗口里点 ? 可以看在线比赛怎么玩。在线比赛是新功能，可能会有问题：点 💬 告诉我们。另外，在线时按住按键只算一次点击，新的一场要在上一场开始一分钟后才能开始，暂停画面和输入房间码的键盘也更好点了。',
      ],
    },
  },
  {
    version: '0.25.0',
    date: '20 Nov 2026',
    notes: {
      en: [
        '🌐 Race a friend online: turn on 👥, start, and pick 🌐 Online. Then create a room and share its 6-digit code, or join with a friend’s code. Only your username is shared: no chat, no strangers.',
        'Online races follow the split-screen rules: shared level breaks with a ready check, a bonus for the first over each line, and a results panel with Rematch or Leave. Your friend flies beside you as a ghost, with their live score and connection at the top left.',
        '👥 now works on phones too, where it opens the online race. 📱 Devices pairs your other phones and computers with a 6-digit code.',
        'Split screen: each player’s name shows at the bottom of their half, and a player with a username starts as the first row of the tournament lobby.',
        'Split screen: the “first over the final line” tiebreak now goes only to whoever is first out of the final level.',
      ],
      'zh-Hans': [
        '🌐 和朋友在线比赛：打开 👥 后开始，选择 🌐 在线。然后创建房间并分享6位房间码，或输入朋友的房间码加入。只会分享你的用户名：没有聊天，也不会遇到陌生人。',
        '在线比赛沿用分屏规则：共享的关卡休息和准备确认，每关第一个冲线的人得奖励分，结束后有“再来一局”或“离开”。朋友会以幽灵的样子在你身边飞，左上角显示对方的实时分数和网络状态。',
        '👥 现在在手机上也能用，会打开在线比赛。📱 设备可以用6位码配对你的其他手机和电脑。',
        '分屏：每位玩家的名字显示在自己那半屏的底部；有用户名的玩家会自动成为锦标赛大厅的第一行。',
        '分屏：“第一个冲过终点线”的平局判定，现在只给第一个跑完最后一关的人。',
      ],
    },
  },
  {
    version: '0.24.3',
    date: '19 Nov 2026',
    notes: {
      en: [
        'Scores and progress waiting to be sent go out as soon as your connection is back, or when you come back to the game after half a minute or more away, instead of at your next run.',
        'With the game open in two tabs, a tab that could not save (full storage) no longer overwrites what the other tab saved since.',
        '📚 A new card you skip just before midnight no longer comes back in the same level break.',
        '📚 An invite link’s code stays filled in after you close Education data to save a username, until you share or join. A restore that brings nothing new also says when the browser is not saving.',
      ],
      'zh-Hans': [
        '等待发送的分数和进度会在网络恢复时，或你离开半分钟以上再回到游戏时立即发送，不再等到下一局。',
        '在两个标签页中打开游戏时，因存储已满而没能保存的标签页，不会再覆盖另一个标签页之后保存的内容。',
        '📚 午夜前跳过的新卡片，不会在同一次关卡休息中再次出现。',
        '📚 为保存用户名而关闭“📚 教育数据”后，邀请链接里的邀请码仍会填好，直到你分享或加入。恢复一份没有新内容的备份时，如果浏览器没有在保存数据，也会提示。',
      ],
    },
  },
  {
    version: '0.24.2',
    date: '18 Nov 2026',
    notes: {
      en: [
        'If the game hits an error, a card says so instead of freezing. In a run it pauses the game, and you can reload or keep playing; a bug report takes the error along, with any links removed.',
        'If the game library can’t load from the internet, the game falls back to a copy it carries itself, and says so (with a tap to retry) if that fails too.',
        'Pipes, items and beans that leave the screen on the same frame no longer make a neighbor skip a move.',
      ],
      'zh-Hans': [
        '游戏出错时会弹出一张提示卡，而不是直接卡住。在一局中它会暂停游戏，你可以刷新或继续玩；提交问题反馈时会附上这个错误，链接会被去掉。',
        '如果游戏库无法从网上加载，游戏会改用自带的副本；若也失败，会提示并可点按重试。',
        '管道、道具和豆子在同一帧离开屏幕时，不会再让相邻的一个漏掉一次移动。',
      ],
    },
  },
  {
    version: '0.24.1',
    date: '18 Nov 2026',
    notes: {
      en: ['The loading screen’s tips are up to date, and its 📅🔥 streak card says streaks now show on every profile.'],
      'zh-Hans': ['加载画面的小提示已更新；📅🔥 连续天数卡片说明：连续天数现在会显示在每个人的个人资料上。'],
    },
  },
  {
    version: '0.24.0',
    date: '18 Nov 2026',
    notes: {
      en: [
        'Streaks: play on days in a row and a small orange number on the 🌞 (Daily Dump) and the 📚 (learning) shows your streak; the 🌞 card and “Your cards” say it too. Every profile shows the player’s current 🔥 and longest ❤️‍🔥 streaks for Singleplayer and the Daily Dump, counted on every device with their user code and going back to Daily Dumps since 10 Nov and runs since 15 Nov.',
        '📚 Challenge questions: once a level a ❓ bubble floats right on your path. Pop it for a harder question on any topic: right pays 10 to 22 🌽 (more each level), wrong costs up to 5. Try it or decline; once you try it, right or wrong, the card joins your cards.',
        '🤓 Nerd Alert now goes to a run you win with every answer right and nothing left to review.',
        'The corn by the quiz purse spins when a right answer pays, and each part of the 📚 popup now opens with a one-line summary (tap Show for the rest).',
      ],
      'zh-Hans': [
        '连续天数：连续几天玩，🌞（每日一拉）和 📚（学习）上会出现一个橙色小数字，显示你的连续天数；🌞 卡片和“你的卡片”里也会写出来。每个人的个人资料都会显示单人模式和每日一拉的 🔥 当前连续和 ❤️‍🔥 最长连续，在使用其用户码的每台设备上计算，并追溯到 11 月 10 日起的每日一拉和 11 月 15 日起的单人局。',
        '📚 挑战题：每一关都会有一个 ❓ 泡泡飘在你的路线上。戳破它就会出一道更难的题，什么主题都可能：答对得 10 到 22 🌽（关卡越高越多），答错最多扣 5。可以挑战，也可以放弃；无论对错，这张卡片都会加入你的卡片。',
        '🤓 学霸警报现在颁给全部答对、并且没有待复习卡片的通关局。',
        '答对得到玉米粒时，钱袋旁的玉米粒会转起来；📚 弹窗的每个部分现在都先显示一句简介（点“显示”看全部）。',
      ],
    },
  },
  {
    version: '0.23.0',
    date: '17 Nov 2026',
    notes: {
      en: [
        'In every level break the poop now waits in the middle of the screen, with the level\'s name above it and the Shop button below.',
        'Every leaderboard now comes in pages of 25: the ‹ and › under the list turn the page (← and → on a keyboard). The line at the bottom shows your place on every page.',
      ],
      'zh-Hans': [
        '每次关卡休息时，便便都会停在屏幕中间，上方是关卡名，下方是商店按钮。',
        '所有排行榜现在每页显示25名：用列表下方的‹和›翻页（键盘用←和→）。底部一行在每一页都会显示你的名次。',
      ],
    },
  },
  {
    version: '0.22.0',
    date: '16 Nov 2026',
    notes: {
      en: [
        'The bottom buttons slide away while you fly and come back when you pause, at a level break and at game over. The "?" (How to play) now also shows in a pause and at a level break.',
        'The progress bar wears each level\'s colour.',
        'Mystery boxes no longer skip to the end of the level.',
        'A new loading-screen tip: battery saver or low power mode can slow the game down.',
      ],
      'zh-Hans': [
        '飞行时底部按钮会滑走，暂停、关卡休息和游戏结束时再回来。“?”（玩法）现在在暂停和关卡休息时也会显示。',
        '进度条换上每一关的颜色。',
        '神秘盒子不再直接跳到关卡终点。',
        '新的加载提示：省电模式或低电量模式可能会让游戏变慢。',
      ],
    },
  },
  {
    version: '0.21.1',
    date: '16 Nov 2026',
    notes: {
      en: [
        'In the iPhone Home Screen app, the game\'s windows (📚 Education mode, 📚 Education data, Save / Load user, Tournament) now stay below the clock, so ✕ is easy to press.',
        'The 📚 popup has Show / Hide under "How it works" and "Your choices"; it remembers your choice on this device.',
      ],
      'zh-Hans': [
        '在 iPhone 主屏幕应用里，游戏的窗口（📚 教育模式、📚 教育数据、存档 / 载入用户、锦标赛）现在都在时间栏下面，✕ 很容易点到。',
        '📚 弹窗的“玩法”和“你的选择”下面可以显示 / 隐藏，并会在这台设备上记住你的选择。',
      ],
    },
  },
  {
    version: '0.21.0',
    date: '16 Nov 2026',
    notes: {
      en: [
        'Every level break now asks its 📚 cards: new cards about the part of the gut you just flew through (5 by default: choose 3, 5 or All in the 📚 popup) and up to 10 cards due for review, the most urgent first. The 20-new-cards-a-day limit is gone.',
        'Corn by the kind of card, once per card a day: 3 for a new card, 2 for a card due for review, 1 for practice or a card you missed.',
        'Skip a new card and it waits until tomorrow. More cards due than a break asks? Keep practicing asks them.',
      ],
      'zh-Hans': [
        '现在每次关卡休息都会问这一关的 📚 卡片：你刚飞过的那段肠道的新卡片（默认 5 张；在 📚 弹窗里可选 3、5 或全部），以及最多 10 张到期要复习的卡片，最紧急的先问。每天 20 张新卡片的上限取消了。',
        '按卡片类型给玉米粒，每张卡片每天一次：新卡片 3 粒，到期复习的卡片 2 粒，练习或答错过的卡片 1 粒。',
        '跳过的新卡片会等到明天。到期的卡片比这次休息问的多？点“继续练习”就会问它们。',
      ],
    },
  },
  {
    version: '0.20.1',
    date: '16 Nov 2026',
    notes: {
      en: ['Small fixes.'],
      'zh-Hans': ['一些小修复。'],
    },
  },
  {
    version: '0.20.0',
    date: '16 Nov 2026',
    notes: {
      en: [
        'Back up your 📚 cards: in 📚 Education data, save them as a file or copy them as text, then restore them here or on another device. A restore brings back your cards, badges and learning streak; only runs played on this device go to the 📚 board.',
        'A won education run that earns a badge now shows its ❔ ✅ ❌ row at once; the badge line is just below it.',
      ],
      'zh-Hans': [
        '备份你的 📚 卡片：在“📚 教育数据”里把它们保存为文件或复制为文本，然后在这里或另一台设备上恢复。恢复会带回你的卡片、徽章和学习连续天数；只有在这台设备上玩的局会计入 📚 排行榜。',
        '教育模式里赢下的一局获得徽章时，现在会直接显示 ❔ ✅ ❌ 那一行，徽章在它下面。',
      ],
    },
  },
  {
    version: '0.19.1',
    date: '15 Nov 2026',
    notes: {
      en: ['Small fixes.'],
      'zh-Hans': ['一些小修复。'],
    },
  },
  {
    version: '0.19.0',
    date: '15 Nov 2026',
    notes: {
      en: [
        'Education mode is open to everyone, in beta: turn on 📚 on the home screen. No secret word any more. The cards are about how the gut and its microbes work; they are not medical advice.',
        'Every quiz card is in Chinese too: play in 中文 and the question, the answers and the explanation are all in Chinese.',
        'Sharing on the 📚 board and joining 🔬 Tester data are by invitation: type the invite code you were given in 📚 Education data, or open your invite link. Anyone can read the 📚 board.',
        'One form for education mode: report a wrong card, an unclear explanation or a broken link, or suggest a card, from the 🚩 on a card or from 📚 Education data.',
      ],
      'zh-Hans': [
        '教育模式现在对所有人开放（测试版）：在主页打开 📚 即可，不再需要暗号。卡片讲的是肠道和肠道微生物如何运作，不是医疗建议。',
        '所有问答卡都有中文了：切换到中文后，题目、选项和解释都显示中文。',
        '在 📚 排行榜上分享成绩和参加 🔬 测试数据需要邀请：在 📚 教育数据里输入你收到的邀请码，或打开你的邀请链接。所有人都能查看 📚 排行榜。',
        '教育模式有了一个反馈表：可以报告卡片错误、解释不清或链接失效，也可以提出新卡片的想法。从卡片上的 🚩 或 📚 教育数据打开。',
      ],
    },
  },
  {
    version: '0.18.0',
    date: '15 Nov 2026',
    notes: {
      en: [
        'Learning mode, for testers: cards now come back on FSRS, the scheduler Anki uses. Each quiz shows what is new, missed (red) and due for review, and after an answer when that card comes back. New cards stop at 20 a day.',
        'A learning level break has one row, Shop · Review · Quit, with the numbers under Review, and it holds until missed and due cards are answered. Caught up, ◀ LV ▶ beside the pause button picks the next level.',
        'Every right answer pays corn once a day per card, practice included, and your corn glows; a miss costs nothing. Skip a card for corn; Quit asks twice. Why? explains each card, with links to read more.',
        'The 📚 popup at each start explains the mode and sets your start level and the order of new cards. Your learning streak, longest streak and highest level are on your profile.',
        'For everyone: every level break says "Shop" and "Tap to continue". The game now starts, and keeps your settings for the visit, when the browser blocks or fills its storage.',
      ],
      'zh-Hans': [
        '学习模式（测试中）：卡片改用 FSRS 安排复习，和 Anki 用的是同一种算法。每次答题都会显示新卡、答错（红色）和待复习各有几张，答完还会告诉你这张卡什么时候再出现。每天最多 20 张新卡。',
        '学习模式的关卡休息改成一排按钮：商店 · 复习 · 结束，数字显示在复习下方；答错卡和到期的卡答对之前不能继续。全部复习完后，暂停键旁的 ◀ 关卡 ▶ 可以选下一关。',
        '每张卡每天第一次答对都给玉米粒（练习也算），玉米粒还会发光；答错不扣任何东西。可以花玉米粒跳过一张卡，结束要按两次。「为什么？」解释每张卡，并附有延伸阅读的链接。',
        '每次开始都会弹出 📚 说明，可以设置从哪一关开始和新卡出现的顺序。个人资料里有连续学习天数、最长连续和已解锁的最高关卡。',
        '所有模式：每次关卡休息都显示「商店」和「点击继续」。浏览器禁止或存满本地存储时，游戏现在也能启动，并在这次访问中记住你的设置。',
      ],
    },
  },
  {
    version: '0.17.0',
    date: '13 Nov 2026',
    notes: {
      en: [
        'Learning mode: a level break offers 📚 Review, with what is waiting on a line underneath. Tap the numbers to see what they mean.',
        'Due cards are reviewed before the run goes on. A card you miss comes back until you get it right.',
        'Start a learning run at any level you have reached, or quit at a level break: with your cards caught up, quitting costs nothing.',
        "The quiz's numbers move with every answer. 💯 and 🤓 now count runs won from level 1.",
      ],
      'zh-Hans': [
        '学习模式：关卡间歇有 📚 复习按钮，下方一行显示还剩多少卡片。点数字可以看说明。',
        '到期的卡片要先复习，才能继续。答错的卡片会再出现，直到答对。',
        '学习模式可以从到过的任何一关开始，也可以在关卡间歇结束：卡片都复习完时，结束不会有任何损失。',
        '答题的数字随每次作答变化。💯 和 🤓 现在只算从第 1 关打到通关的局。',
      ],
    },
  },
  {
    version: '0.16.1',
    date: '12 Nov 2026',
    notes: {
      en: [
        'A test build of a learning mode for invited testers: quiz cards about the gut and its microbes, in level breaks and after a crash. Hidden for everyone else for now.',
        'Testers of the learning mode can choose to share their average grade on a 📚 board, and can report a card with the 🚩 beside its code.',
        'The shop shows your coins and its prices with the corn kernel, as the rest of the game does.',
        'On the game-over screen the summary can scroll: a tap on it takes you home when you lift your finger, and a drag only scrolls.',
        'A name on the 🌞 or 🏅 board now belongs to one player, as on the 🏆 board: nobody else can take it.',
      ],
      'zh-Hans': [
        '为受邀测试者准备的学习模式测试版：在关卡间歇和撞到之后回答关于肠道及其微生物的问答卡。目前对其他玩家隐藏。',
        '学习模式的测试者可以选择把平均成绩分享到 📚 排行榜，也可以点卡片编号旁的 🚩 报告有问题的卡片。',
        '商店里的金币数和价格改用玉米粒图标显示，和游戏其他地方一致。',
        '游戏结束画面的总结可以滚动了：点一下，松开手指时回到主页；拖动只会滚动。',
        '🌞 和 🏅 榜上的名字现在也只属于一位玩家，和 🏆 榜一样：别人不能再用。',
      ],
    },
  },
  {
    version: '0.16.0',
    date: '12 Nov 2026',
    notes: {
      en: [
        'Seven new badges: 🪂 Sky Diver, 💈 Close Shave, 🏃 IBS, 🧱 Constipated, ☀️ Icarus, 🃏 Four of a Kind and 🎰 Let\'s Go Gambling. Royal Flush is now 💎.',
        '👑 Dethroned joins your career totals: each time you take 1st place from someone on the 🏆 or 🌞 board.',
        'Player tags on profiles: 🔧 game dev, 🎖️ played in the first month, 🆕 new this week.',
        'Badge descriptions are shorter. The leaderboard is bigger: 15 rows at once and more room for names.',
      ],
      'zh-Hans': [
        '七个新徽章：🪂 高空跳伞、💈 千钧一发、🏃 肠易激、🧱 便秘、☀️ 伊卡洛斯、🃏 四条和 🎰 来赌一把。王者冲水改为 💎。',
        '👑 篡位加入生涯累计：每次在 🏆 或 🌞 榜上从别人手里抢下第一名都算一次。',
        '个人资料会显示玩家标签：🔧 游戏开发者、🎖️ 第一个月就来玩、🆕 本周新玩家。',
        '徽章说明更简短了。排行榜变大了：一次显示 15 行，名字也有更多空间。',
      ],
    },
  },
  {
    version: '0.15.1',
    date: '12 Nov 2026',
    notes: {
      en: [
        'Tap an icon on the game-over panel to see what it counts. A controller can walk to it too.',
        'The game-over panel now counts ‼️ long falls and 😢 close calls with a pipe.',
        'Both join the career totals on your profile, counting from this version.',
      ],
      'zh-Hans': [
        '在游戏结束面板上点图标，即可查看它统计的是什么。也可以用手柄移过去查看。',
        '游戏结束面板现在会统计 ‼️ 长距离下坠和 😢 与管道擦身而过的次数。',
        '这两项也会计入个人资料的生涯累计，从这个版本开始计数。',
      ],
    },
  },
  {
    version: '0.15.0',
    date: '12 Nov 2026',
    notes: {
      en: [
        "A new loading screen: while the game loads, a card shows a tip or a new feature with the game's own picture of it (or an emoji). Each load starts on a different one.",
        "Swipe (or use ‹ ›, ← → or a controller's d-pad) to flip through the cards, then press Continue to reach the home screen.",
      ],
      'zh-Hans': [
        '全新的加载画面：游戏加载时，卡片会显示一条小提示或新功能，并配上游戏里的图片（或表情）。每次加载看到的都不一样。',
        '滑动（或用 ‹ ›、← → 或手柄方向键）翻看卡片，然后点“继续”进入主界面。',
      ],
    },
  },
  {
    version: '0.14.1',
    date: '12 Nov 2026',
    notes: {
      en: [
        'Tap an emoji or a badge on a profile to see what it is. A controller walks the grid too.',
        'Profiles show your highest score.',
        'A new career total, #️⃣ pipes passed, counts from this version. Fiber is now 🥦 and coins 🟡.',
        'Profiles need a username: without one, a popup offers Create user.',
      ],
      'zh-Hans': [
        '在个人资料里点表情或徽章，即可查看说明。手柄也能在其中移动。',
        '个人资料现在会显示最高分。',
        '新的生涯累计 #️⃣ 穿过的管道数，从这个版本开始计数。纤维改为 🥦，金币改为 🟡。',
        '查看个人资料需要用户名：没有用户名时会弹出“创建用户”。',
      ],
    },
  },
  {
    version: '0.14.0',
    date: '11 Nov 2026',
    notes: {
      en: [
        'Every player now has a profile: 👤 Profile in the save panel opens yours, and tapping a name on any leaderboard opens theirs.',
        'A profile shows single-player stats, Daily Dump podiums, tournament medals and your biggest rival, plus career totals such as farts and fiber.',
        'Achievements: 24 badges for scores, levels, making it out and lifetime milestones. The ones a run earns show on the game-over panel.',
        'Counting starts with this version. Score and level badges you had already reached are credited from your saved bests.',
        'Profiles are public, like the leaderboard. Test runs and two-player matches count nothing.',
      ],
      'zh-Hans': [
        '现在每位玩家都有个人资料：在存档面板点 👤 个人资料查看自己的，在任一排行榜点名字查看别人的。',
        '个人资料显示单人模式数据、每日一拉领奖台、锦标赛奖牌和最大对手，以及放屁、纤维等生涯累计。',
        '成就：24 个徽章，涵盖得分、关卡、成功脱出和生涯里程碑。单局获得的成就会显示在游戏结束面板上。',
        '从这个版本开始计数。你之前已达到的得分和关卡成就，会根据已保存的最高分补发。',
        '个人资料和排行榜一样公开。测试局和双人比赛不计入。',
      ],
    },
  },
  {
    version: '0.13.3',
    date: '11 Nov 2026',
    notes: {
      en: [
        'Loading your user code now brings back your best scores from the leaderboard, even ones played on another phone.',
      ],
      'zh-Hans': [
        '载入用户代码时，现在也会从排行榜取回你的最高分，包括在其他手机上打出的成绩。',
      ],
    },
  },
  {
    version: '0.13.2',
    date: '11 Nov 2026',
    notes: {
      en: [
        'The poop now looks scared for a moment after a close call with a pipe.',
      ],
      'zh-Hans': [
        '与管道擦身而过后，便便会露出一会儿害怕的表情。',
      ],
    },
  },
  {
    version: '0.13.1',
    date: '11 Nov 2026',
    notes: {
      en: [
        'Coins are now a spinning golden corn kernel, a little bigger in the field.',
      ],
      'zh-Hans': [
        '金币现在是一颗旋转的金色玉米粒，在场上也稍大了一些。',
      ],
    },
  },
  {
    version: '0.13.0',
    date: '10 Nov 2026',
    notes: {
      en: [
        'Two players is now always a tournament, for 2 to 8 players: two players race one Final, and more play a knockout bracket.',
        'Before the first race, choose who meets whom: drag a player, use ↑ ↓, or 🎲 to reshuffle.',
        'When both players wait at a finish line, 🏅 Bracket shows the draw mid-race. After a race, Continue goes straight to the next one.',
        'Bracket on a race\'s result panel now records the result, so the bronze match and the Final come up as they should.',
        'A controller can set up the tournament: move with the d-pad, A to press, B to go back.',
      ],
      'zh-Hans': [
        '双人模式现在总是锦标赛，支持 2 到 8 名玩家：两名玩家只比一场决赛，更多玩家进行淘汰赛。',
        '第一场比赛前可以决定谁对谁：拖动玩家、用 ↑ ↓，或点 🎲 重新抽签。',
        '两人都在终点线等候时，点 🏅 赛程 可在比赛中查看对阵。比赛结束后，“继续”直接进入下一场。',
        '比赛结果面板上的“赛程”现在会记录结果，铜牌赛和决赛会正常进行。',
        '可以用手柄设置锦标赛：方向键移动，A 确认，B 返回。',
      ],
    },
  },
  {
    version: '0.12.0',
    date: '10 Nov 2026',
    notes: {
      en: [
        'Game over has Play again: straight into the next run. Beat your best and the panel says "New personal best!".',
        "Sharing sends the picture of your run with just the game's link.",
        'Moving pipes rest for a moment at the top and bottom of each swing.',
        'The ? and Load user buttons pulse until you have used them, like the 🌞.',
        'New usernames: 4–16 characters (2+ in Chinese, Japanese or Korean), no spaces, emoji or rude words. Existing names keep working.',
      ],
      'zh-Hans': [
        '游戏结束新增“再玩一次”：直接开始下一局。打破个人纪录时会显示“新的个人最佳！”。',
        '分享时只附上游戏链接和这局的图片。',
        '移动的管道在每次摆动的最高点和最低点会停一下。',
        '“?”和“载入用户”按钮在你用过之前会跳动提示，就像🌞一样。',
        '新用户名：4–16 个字符（中文、日文或韩文至少 2 个），不能有空格、表情符号或不雅词。已有的用户名照常可用。',
      ],
    },
  },
  {
    version: '0.11.2',
    date: '10 Nov 2026',
    notes: {
      en: [
        "The Daily Dump is one try per player, not per device: a phone or browser signed in with your user code shows today's result if you already played elsewhere.",
        "Today's result no longer starts a run behind it: its leaderboard link, a tap outside it and Home all behave.",
      ],
      'zh-Hans': [
        '每日一拉是每位玩家每天一次，而不是每台设备一次：用同一用户码登录的手机或浏览器，如果你已经在别处玩过，会直接显示今天的成绩。',
        '查看今日成绩时，后台不会再开始新的一局：排行榜链接、点面板外和“返回主页”都正常了。',
      ],
    },
  },
  {
    version: '0.11.1',
    date: '10 Nov 2026',
    notes: {
      en: [
        'Your Daily Dump rank reads 🏆 #n of n; tap it (or your score) for the 🌞 leaderboard.',
        "The 🏆 leaderboard marks all of your rows on every device, even the kind (🚽 or not) you never played on this one.",
        'The Daily Dump popup: 🌞 💩 🛌 🔁, and a new course every day at midnight UTC.',
        "What's new always opens on the newest version, even after you looked at an older one.",
      ],
      'zh-Hans': [
        '每日一拉的排名显示为 🏆 第n名；点它（或你的分数）即可打开🌞排行榜。',
        '🏆 排行榜在每台设备上都会标出你的所有成绩，包括这台设备上没玩过的那一类（🚽 或非 🚽）。',
        '每日一拉弹窗：🌞 💩 🛌 🔁；每天UTC午夜换一条新赛道。',
        '“更新说明”现在总是打开最新版本，即使你之前看过旧版本。',
      ],
    },
  },
  {
    version: '0.11.0',
    date: '10 Nov 2026',
    notes: {
      en: [
        "Daily Dump 🌞: tap the sun at the top of the home screen. Once a day everyone flies the same endless course at one level, with one try. No kernels, no shop: go as far as you can.",
        'Your result shows your rank for the day, a countdown to the next course (00:00 UTC) and Share. Tap your score for the new 🌞 board.',
        'The leaderboard now has three tabs: 🏆 Top 25, 🌞 today\'s Daily Dump and 🏅 medals. How to play has a Daily Dump row.',
      ],
      'zh-Hans': [
        '每日一拉 🌞：点首页顶部的太阳。每天所有人飞同一条无尽赛道，按当天的关卡，只有一次机会。没有玉米粒，也没有商店：能飞多远就飞多远。',
        '成绩页会显示你今天的排名、到下一条赛道（UTC 00:00）的倒计时，还能分享。点你的分数即可查看新的🌞榜。',
        '排行榜现在有三个标签页：🏆 前25名、🌞 今天的每日一拉、🏅 奖牌榜。玩法说明新增每日一拉一行。',
      ],
    },
  },
  {
    version: '0.10.1',
    date: '10 Nov 2026',
    notes: {
      en: ['A tap on the floor lifts you again in test mode with Invincible on, and just after a fart: one tap is a whole flap, not a tiny hop.'],
      'zh-Hans': ['测试模式开启无敌时，以及刚放完屁时，贴着地面点击也能正常起飞：点一下就是完整的一次起飞，不再只跳一小下。'],
    },
  },
  {
    version: '0.10.0',
    date: '9 Nov 2026',
    notes: {
      en: [
        'The 🏅 medal board: when a tournament ends, everyone who joined with their user code (and you, with Use my player) gets their medals on a new board behind the 🏆 button. Flip the 🏆 ⟷ 🏅 switch under the title; players rank by gold, then silver, bronze and their best race. Guests are never saved.',
        'Offline at the podium? The medals wait on this device and post the next time the board can be reached.',
        'How to play explains 👥 Two players, 🏅 Tournament and every button in the bottom row, and the 🚽 toilet row now follows Controls.',
        "Tap the version number at the bottom of any panel to see What's new.",
      ],
      'zh-Hans': [
        '🏅 奖牌榜：锦标赛结束后，用用户码加入的玩家（以及选“用我的玩家”的你）都会把奖牌记到 🏆 按钮里的新榜单上。点标题下的 🏆 ⟷ 🏅 切换；按金牌、银牌、铜牌和单场最佳排名。访客不会保存。',
        '领奖台时没联网？奖牌会先存在本设备，等能连上排行榜时再上传。',
        '玩法说明新增 👥 双人模式、🏅 锦标赛和底部每个按钮的说明；🚽 如厕模式一行移到操作方式之后。',
        '点任意面板底部的版本号即可查看更新说明。',
      ],
    },
  },
  {
    version: '0.9.0',
    date: '9 Nov 2026',
    notes: {
      en: [
        'Tournament (🏅): 3–8 players on one device race two at a time in a knockout bracket, with a bronze match, a Final and a podium. Tap 🏅 Tournament on the two-player screen; add players by pasting their user code, as a guest, or as yourself.',
        'Tournament races are shorter (225 pipe pairs) and never end in a draw: after points and crashes, the player who crossed more finish lines first, then the last line first, wins.',
      ],
      'zh-Hans': [
        '锦标赛（🏅）：3–8 位玩家在同一台设备上两两对决，进行淘汰赛，设有铜牌赛、决赛和领奖台。在双人模式页面点“🏅 锦标赛”；可以粘贴用户码、以访客身份或用自己的玩家加入。',
        '锦标赛的比赛更短（225 对管道），而且不会平局：分数和撞击次数相同时，率先过线次数更多者胜，再相同则率先冲过终点线者胜。',
      ],
    },
  },
  {
    version: '0.8.5',
    date: '9 Nov 2026',
    notes: {
      en: ['One button for your user on the home screen: Load user until you pick a name, then your name and best. It always opens Save / Load. The separate High scores page is gone; your best is on that button and on the 🏆 board.'],
      'zh-Hans': ['首页只剩一个用户按钮：设置用户名前显示“载入用户”，之后显示你的名字和最高分，点它总会打开“存档 / 载入用户”。单独的最高分页面已移除；你的最高分显示在这个按钮和 🏆 排行榜上。'],
    },
  },
  {
    version: '0.8.4',
    date: '9 Nov 2026',
    notes: {
      en: ['Moving pipes are a lighter pink, and they move up and down faster with every level after level 4.'],
      'zh-Hans': ['移动的管道现在是更浅的粉色，并且从第 4 关之后每一关都上下移动得更快。'],
    },
  },
  {
    version: '0.8.3',
    date: '9 Nov 2026',
    notes: {
      en: ['Change your username once: every phone and browser that uses your user code picks up the new name on its own. Save / Load User explains it as a fourth step.'],
      'zh-Hans': ['用户名只需改一次：使用你用户码的每台手机和浏览器都会自动换成新名字。“存档 / 载入用户”新增第四步说明。'],
    },
  },
  {
    version: '0.8.2',
    date: '9 Nov 2026',
    notes: {
      en: [
        'One player across devices: load your user code on another phone or browser and the leaderboard joins both into one player, so your best counts once wherever you play. Save / Load User now lists the three steps.',
        'A username belongs to the player who holds it on the board: typing a name that is taken points you at your user code instead. A new Clear button signs a device out (copy your code first).',
        "Two players: only the first one over each finish line (the rectum's too) earns the 25 points; the second still gets the level's coins.",
      ],
      'zh-Hans': [
        '跨设备同一位玩家：在其他手机或浏览器上载入你的用户码，排行榜会把两边合并为同一位玩家，你的最高分在哪里玩都只算一次。“存档 / 载入用户”现在列出了三个步骤。',
        '用户名归榜上持有它的玩家所有：输入一个已被使用的名字时，游戏会提示你改用用户码。新增“清除”按钮可让设备退出（请先复制你的用户码）。',
        '双人模式：只有最先越过每条终点线（包括直肠）的玩家才能得到 25 分；后到的玩家仍能拿到本关的金币。',
      ],
    },
  },
  {
    version: '0.8.1',
    date: '8 Nov 2026',
    notes: {
      en: [
        'Twice as many coins from level 2, as extras that only fill empty gaps, and every finish line pays the level\'s number in coins. In two players a level without a crash adds 3; a postbiotic now doubles every kernel you pick up.',
        'A mystery box bought in the shop spins a little slot machine of rewards before it lands on your prize.',
        'A single-bean fart now rips through its five pipes in about 2.5 s; the three-bean super fart is unchanged.',
        'Two players: both tap ready before the next level (tap again to take it back). The race starts the moment GO appears, with a toilet flush; tap right on GO for a fart-powered head start. The result panel counts each player\'s level wins (🏁).',
        'A sharper kernel, a new tagline in About ("The #1 game to play while going #2!"), and a shorter How to play with the iPhone Silent-mode tip in its own 🔊 row.',
      ],
      'zh-Hans': [
        '从第 2 关起金币多了一倍，只出现在空着的位置；每过一关都能得到与关卡编号相同的金币。双人模式中本关没有撞车再加 3 枚；后生元生效时，拾取的玉米粒翻倍。',
        '在商店买神秘盒子时，会先转动一台小老虎机，最后停在你抽中的奖励上。',
        '一颗豆子的屁现在约 2.5 秒就冲过 5 道管道；三颗豆子的超级屁不变。',
        '双人模式：两人都点击准备后才开始下一关（再点一次可取消）。"出发！"出现的瞬间比赛开始，还伴随冲马桶声；在"出发！"时点击可获得放屁加速。结算面板会显示每位玩家赢下的关卡数（🏁）。',
        '玉米粒更清晰了，关于页面换上新标语："上大号时必玩的头号游戏！"；玩法说明更简洁，iPhone 静音模式提示移到单独的 🔊 一栏。',
      ],
    },
  },
  {
    version: '0.8.0',
    date: '8 Nov 2026',
    notes: {
      en: [
        'Coins: one golden corn kernel waits on every level (on level 1 just past the last pipe), more turn up between the pipes from level 2, and mystery boxes can now pay out 5, 10 or 15. They collect in a purse above your bean count for the run; the game-over panel counts them.',
        'A shop in every level break: tap 💰 to spend your coins on fiber (+3, 1 coin), a bean, a super fart (the bean bag filled) or a mystery box. Tap anywhere else to keep going and hold on to your coins.',
        'Two players: each of you shops in your own break, and an open shop holds the shared start until it closes. A crash keeps 90 % of your coins and clears your power-ups.',
        "About now puts How to play and the feedback link first, with the credits below; it scrolls like What's new.",
        'A death clears your coins and every power-up (beans, probiotic, postbiotic), and pickups that hold still now pulse gently (their hitbox stays the same).',
      ],
      'zh-Hans': [
        '金币：每一关都有一粒金黄的玉米粒（第 1 关在最后一道管道之后），从第 2 关起管道之间还会偶尔多出几粒，神秘盒子现在也可能开出 5、10 或 15 枚。金币显示在豆子计数上方，只在本局有效，结算面板会显示收集数量。',
        '每个关卡间歇都有商店：点击 💰 用金币购买纤维（+3，1 枚金币）、一颗豆子、超级屁（装满豆袋）或神秘盒子。点击其他地方则继续前进，金币留着下次用。',
        '双人模式：各自在自己的间歇里进商店；有人的商店还开着时，双方的出发会等它关闭。撞车会保留 90% 的金币并清空道具。',
        '关于页面现在先列出玩法说明和反馈链接，致谢放在下面；页面可以像「更新说明」一样滚动。',
        '死亡会清空金币和所有道具（豆子、益生菌、后生元）；静止不动的道具现在会轻轻地一张一缩（判定范围不变）。',
      ],
    },
  },
  {
    version: '0.7.1',
    date: '8 Nov 2026',
    notes: {
      en: [
        'Two players: levels now start together. Reach a finish line first and you wait for the other player; once you are both there, either of you taps to continue and a 3-2-1-GO starts the next level for both.',
        'The other player\'s ghost stays by the pipes they are actually at. Before, a fart, a crash or a skip could push it out of sight for the rest of the race.',
        'While you wait at a finish line, a controller\'s B button no longer pauses the other player.',
      ],
      'zh-Hans': [
        '双人模式：现在两人同时开始每一关。先到终点线的一方会等待对方；两人都到之后，任意一方点击继续，3-2-1-出发！同时开始下一关。',
        '对手的影子现在会停在对方真正所在的管道旁。以前放屁、撞车或跳关之后，影子可能在本局剩下的时间里都看不到。',
        '在终点线等待时，手柄的 B 键不会再让对手暂停。',
      ],
    },
  },
  {
    version: '0.7.0',
    date: '8 Nov 2026',
    notes: {
      en: [
        'Two players, Mario Kart style: a crash no longer ends the race. Your half pauses for the tumble, the poop is carried back to mid-screen, blinks a few times, and you play on with a clear screen.',
        'Points decide the race: a crash costs 2 × your level (never below 0) and clearing a level earns 25. The match ends once both players are out of the rectum; equal points go to the player with fewer crashes.',
        'The result panel shows each player\'s crashes, and the first one out waits under "Made it out!" while the other finishes.',
      ],
      'zh-Hans': [
        '双人模式更像马里奥赛车：撞车不再结束比赛。你的半边会停顿一下，便便被送回屏幕中央、闪烁几下，然后在清空的画面上继续。',
        '比赛由分数决定：撞车扣 2 × 当前关卡的分数（最低为 0），过一关得 25 分。两人都通过直肠后比赛结束；分数相同时撞车少的一方获胜。',
        '结算面板会显示每位玩家的撞车次数；先出来的一方会在"顺利排出！"下等待对方完成。',
      ],
    },
  },
  {
    version: '0.6.1',
    date: '7 Nov 2026',
    notes: {
      en: [
        'The probiotic / postbiotic icon beside its pipe count breathes gently while the count runs.',
        'In landscape (and on a desktop window) the bean button sits by your right thumb at the edge of the screen. A 👈 👉 row in Settings moves it to the left; your save code carries the choice.',
        'Resuming from a pause gives a gentle half-flap bounce instead of a full flap, so the poop no longer jumps into the pipe above.',
      ],
      'zh-Hans': [
        '益生菌 / 后生元图标在倒数期间会轻轻地一张一缩。',
        '横屏（以及电脑窗口）下，豆子按钮移到屏幕边缘、靠近右手拇指的位置。设置里新增 👈 👉 一行，可切换到左侧；你的存档码会记住这个选择。',
        '暂停后继续时只会轻轻弹起半次起飞的高度，而不是整次，便便不会再撞上上方的管道。',
      ],
    },
  },
  {
    version: '0.6.0',
    date: '7 Nov 2026',
    notes: {
      en: [
        'Two players: on a desktop or a tablet in landscape, a 👥 toggle under the toilet toggle starts a side-by-side race on the same course. Keyboard (W / Space and ↑ / Enter), controllers or a thumb on each half; the first death ends it and the higher score wins.',
        'In a race the other poop shows in your lumen as a faded ghost when it is near, and your progress bar marks where it is.',
        'A trailing player\'s mystery box helps: 10 pipes behind doubles the bean draws, 25 behind gives three beans at once.',
        'Two-player runs are not saved and never reach the leaderboard.',
        'How to play ends with a 🎮 Controls row: which buttons flap, fart and pause for one player and for two.',
      ],
      'zh-Hans': [
        '双人模式：在电脑或横屏平板上，如厕开关下方新增 👥 开关，可在同一条肠道上并排竞速。支持键盘（W / 空格 和 ↑ / 回车）、手柄，或各自点击自己的半边；一方出局即结束，得分高者获胜。',
        '竞速时，对手靠近你时会以半透明的影子出现在你的肠道里，进度条上也会标出对手的位置。',
        '落后的玩家会从神秘盒子获得帮助：落后 10 道管道时豆子的几率翻倍，落后 25 道时直接获得三颗豆子。',
        '双人模式的分数不会保存，也不会进入排行榜。',
        '玩法说明新增 🎮 操作方式一栏：单人和双人各用哪些按键起飞、放屁和暂停。',
      ],
    },
  },
  {
    version: '0.5.17',
    date: '7 Nov 2026',
    notes: {
      en: [
        'The scroll speed stops rising after level 3; levels 3 to 7 share one pace.',
        'From level 4 some pipe pairs drift slowly up and down, more of them and farther on later levels. The pair after a fart holds still.',
      ],
      'zh-Hans': [
        '滚动速度在第 3 关后不再增加；第 3 到 7 关保持同一节奏。',
        '从第 4 关起，有些管道会缓缓上下漂移，关卡越高漂移的管道越多、幅度越大。放屁后的第一道管道保持不动。',
      ],
    },
  },
  {
    version: '0.5.16',
    date: '7 Nov 2026',
    notes: {
      en: [
        'The top villi now pass in front of the pipes at pipe speed, like the floor; the poop cannot fly above them.',
        'Every version line says beta.',
        'This What\'s new page, from the Updated line in About.',
        'The leaderboard shows the top 25: scroll past the first ten.',
      ],
      'zh-Hans': [
        '顶部的绒毛现在像地面一样从管道前面以管道速度掠过；便便飞不到它们上面去。',
        '每处版本号后面都加上了“测试版”。',
        '新增这个“更新说明”页面，从“关于”里的“更新于”一行打开。',
        '排行榜显示前 25 名：滚动即可看到前十名之后的玩家。',
      ],
    },
  },
  {
    version: '0.5.15',
    date: '6 Nov 2026',
    notes: {
      en: ['The cream wall behind the villi fades only over its last sliver, so the colour stays solid elsewhere.'],
      'zh-Hans': ['绒毛后面的奶油色肠壁只在最靠近肠腔的一小段渐隐，其余部分保持实色。'],
    },
  },
  {
    version: '0.5.14',
    date: '6 Nov 2026',
    notes: {
      en: ['The cream wall behind the villi fades toward the open gut instead of ending on a hard line.'],
      'zh-Hans': ['绒毛后面的奶油色肠壁朝肠腔方向渐隐，不再以一条硬边结束。'],
    },
  },
  {
    version: '0.5.13',
    date: '6 Nov 2026',
    notes: {
      en: ['The back villi are a third shorter, so the middle of the gut stays clear.'],
      'zh-Hans': ['后排绒毛缩短了三分之一，肠道中部更加通畅。'],
    },
  },
  {
    version: '0.5.12',
    date: '6 Nov 2026',
    notes: {
      en: ['A cream wall behind the villi at the top and bottom; every villus tip reaches past its bar.'],
      'zh-Hans': ['顶部和底部的绒毛后面有了一道奶油色肠壁；每根绒毛的尖端都越过了它的横条。'],
    },
  },
  {
    version: '0.5.11',
    date: '6 Nov 2026',
    notes: {
      en: [
        'Controller support: A flaps, RT farts, Menu pauses, B backs out, the d-pad walks the buttons with a focus ring.',
        'Desktop gets a wider field with the first pipes already in view; rotating a phone mid-run pauses.',
        'A scared falling face on long drops, a new app icon, and villi that run off the screen edges with wavy tips.',
      ],
      'zh-Hans': [
        '支持手柄：A 拍翅，RT 放屁，Menu 暂停，B 返回，方向键配合焦点框在按钮间移动。',
        '桌面端视野更宽，开局就能看到前几根管道；游戏中旋转手机会暂停。',
        '长距离下落时露出惊恐表情，新的应用图标，绒毛延伸出屏幕边缘并带有起伏的尖端。',
      ],
    },
  },
  {
    version: '0.5.10',
    date: '3 Nov 2026',
    notes: {
      en: [
        'Levels: the gut comes in segments with a finish line, its own speed and colour, and a progress bar; clear the rectum to win.',
        'Fiber is worth +3, and eating it with a probiotic up makes a postbiotic that doubles your points for a while.',
        'Mystery boxes from level 3, a run summary on game over, score popups, and a Share button with a picture of your score.',
        'The leaderboard shows the level, with separate bests on and off the toilet; Reload game in Settings fetches the latest build.',
      ],
      'zh-Hans': [
        '关卡：肠道分成多段，各有终点线、速度、颜色和进度条；通过直肠即获胜。',
        '纤维值 +3；在益生菌生效时吃下它会生成后生元，让你的得分在一段时间内翻倍。',
        '第 3 关起出现神秘盒子，游戏结束有本局总结和得分弹窗，还有带得分图片的分享按钮。',
        '排行榜显示关卡，如厕与否分别记录最高分；设置里的“重新加载游戏”会获取最新版本。',
      ],
    },
  },
  {
    version: '0.5.9',
    date: '3 Nov 2026',
    notes: {
      en: ['Bad bacteria costs 3 points now that probiotics stack.'],
      'zh-Hans': ['既然益生菌可以叠加，有害细菌现在扣 3 分。'],
    },
  },
  {
    version: '0.5.8',
    date: '3 Nov 2026',
    notes: {
      en: ['Reload game link in Settings, so home-screen installs pick up a new build.'],
      'zh-Hans': ['设置里新增“重新加载游戏”链接，添加到主屏幕的版本也能更新。'],
    },
  },
  {
    version: '0.5.7',
    date: '3 Nov 2026',
    notes: {
      en: ['The bean power button sits in the middle of the tray and pulses with the glow.'],
      'zh-Hans': ['豆子能量按钮移到托盘中央，并随光晕一起脉动。'],
    },
  },
  {
    version: '0.5.6',
    date: '3 Nov 2026',
    notes: {
      en: ['The first pipe after a fart opens its gap at the height the poop floats.'],
      'zh-Hans': ['放屁结束后的第一根管道，缺口正好开在便便漂浮的高度。'],
    },
  },
  {
    version: '0.5.5',
    date: '3 Nov 2026',
    notes: {
      en: ['Pipes hold off late in a fart so the screen is clear when it ends.'],
      'zh-Hans': ['放屁快结束时暂停生成管道，结束时画面保持畅通。'],
    },
  },
  {
    version: '0.5.4',
    date: '3 Nov 2026',
    notes: {
      en: ['A fart floats the poop through the middle and clears the pipes ahead.'],
      'zh-Hans': ['放屁时便便漂浮在中间穿行，前方的管道会被清除。'],
    },
  },
  {
    version: '0.5.3',
    date: '3 Nov 2026',
    notes: {
      en: ['Probiotic pickups stack; a bacteria hit clears them all.'],
      'zh-Hans': ['益生菌可以叠加；撞上细菌会一次清空。'],
    },
  },
  {
    version: '0.5.2',
    date: '3 Nov 2026',
    notes: {
      en: ['A bigger speech-bubble poop on the ready screen; a bean is guaranteed by pipe 20.'],
      'zh-Hans': ['开始画面的气泡便便更大了；第 20 根管道前必定出现一颗豆子。'],
    },
  },
  {
    version: '0.5.1',
    date: '3 Nov 2026',
    notes: {
      en: ['The speech-bubble poop replaces the tap-to-flap button; single beans are rarer.'],
      'zh-Hans': ['带气泡的便便取代了“点击起飞”按钮；单颗豆子更稀有了。'],
    },
  },
  {
    version: '0.5.0',
    date: '3 Nov 2026',
    notes: {
      en: ['Beans bob between the pipes: eat one, then tap the poop to fart through the gut.'],
      'zh-Hans': ['豆子在管道之间上下漂浮：吃一颗，再点便便就能放屁冲过肠道。'],
    },
  },
  {
    version: '0.4.0',
    date: '3 Nov 2026',
    notes: {
      en: ['A toilet toggle on the ready screen; toilet scores get a 🚽 beside them.'],
      'zh-Hans': ['开始画面新增马桶开关；如厕模式的得分旁会显示 🚽。'],
    },
  },
  {
    version: '0.3.3',
    date: '3 Nov 2026',
    notes: {
      en: ['The poop sits under the title, the buttons are reordered, and the start slides into play.'],
      'zh-Hans': ['便便位于标题下方，按钮重新排序，开始时滑入游戏。'],
    },
  },
  {
    version: '0.3.2',
    date: '3 Nov 2026',
    notes: {
      en: ['A profile button, a pipe row in How to play, and Settings without the music row.'],
      'zh-Hans': ['新增个人资料按钮，玩法说明里加入管道一行，设置里去掉了音乐一行。'],
    },
  },
  {
    version: '0.3.1',
    date: '3 Nov 2026',
    notes: {
      en: ['Button chrome, a Save / Load User button, a profile line, and a High scores overlay.'],
      'zh-Hans': ['按钮外观、“存档 / 载入用户”按钮、个人资料一行和最高分页面。'],
    },
  },
  {
    version: '0.3.0',
    date: '3 Nov 2026',
    notes: {
      en: ['Save codes: copy a code to keep your username and top scores, and load it on another device.'],
      'zh-Hans': ['存档码：复制一段代码保存用户名和最高分，可在其他设备上载入。'],
    },
  },
  {
    version: '0.2.8',
    date: '2 Nov 2026',
    notes: {
      en: ['Pipes and the background always cover the whole playfield.'],
      'zh-Hans': ['管道和背景始终覆盖整个游戏区域。'],
    },
  },
  {
    version: '0.2.7',
    date: '2 Nov 2026',
    notes: {
      en: ['Simplified Chinese with a language picker; a feedback button that opens GitHub issue forms.'],
      'zh-Hans': ['新增简体中文和语言选择；反馈按钮可打开 GitHub 问题表单。'],
    },
  },
  {
    version: '0.2.6',
    date: '2 Nov 2026',
    notes: {
      en: ['How to play mentions the iPhone Silent switch; tap outside a panel to close it.'],
      'zh-Hans': ['玩法说明提到了 iPhone 静音开关；点击面板外部即可关闭。'],
    },
  },
  {
    version: '0.2.5',
    date: '2 Nov 2026',
    notes: {
      en: ['Sharper player and item art, with hitboxes scaled to match.'],
      'zh-Hans': ['更清晰的角色和道具图像，碰撞范围同步缩放。'],
    },
  },
  {
    version: '0.2.4',
    date: '2 Nov 2026',
    notes: {
      en: ['How to play opens from About; an Updated stamp under the version.'],
      'zh-Hans': ['可从“关于”打开玩法说明；版本号下方显示更新时间。'],
    },
  },
  {
    version: '0.2.3',
    date: '2 Nov 2026',
    notes: {
      en: ['A How to play overlay; a small bounce on unpause; iOS audio fixes.'],
      'zh-Hans': ['新增玩法说明页面；取消暂停时轻轻弹起；修复 iOS 音频。'],
    },
  },
  {
    version: '0.2.2',
    date: '2 Nov 2026',
    notes: {
      en: ['Tray buttons respond where they are drawn; sound unlocks on the first tap on iOS.'],
      'zh-Hans': ['托盘按钮在绘制位置准确响应；iOS 上首次点击即可解锁声音。'],
    },
  },
  {
    version: '0.2.1',
    date: '2 Nov 2026',
    notes: {
      en: ['An About overlay; a paused run waits for a tap.'],
      'zh-Hans': ['新增“关于”页面；暂停的游戏等待点击后继续。'],
    },
  },
  {
    version: '0.2.0',
    date: '1 Nov 2026',
    notes: {
      en: ['Fiber, probiotic and bad bacteria pickups, the button tray, and credits.'],
      'zh-Hans': ['纤维、益生菌和有害细菌道具，按钮托盘和致谢。'],
    },
  },
  {
    version: '0.1.0',
    date: '1 Nov 2026',
    notes: {
      en: ['First playable: flap a poop through the gut.'],
      'zh-Hans': ['首个可玩版本：操控便便在肠道里拍翅飞行。'],
    },
  },
];

/** The entry for a version, or undefined. */
export function changelogEntry(version) {
  return CHANGELOG.find((e) => e.version === version);
}

/** One version's bullets as one block of text for a locale (English when the locale has none). */
export function changelogNotes(entry, locale) {
  const lines = entry.notes[LOCALES.includes(locale) ? locale : 'en'] ?? entry.notes.en;
  return lines.map((line) => `• ${line}`).join('\n');
}
