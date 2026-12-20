// Flappy Poop's service worker (plan 35, Stage 3; AGENTS.md "Service worker"). A classic script with no
// imports, at the site root, so its scope is the game's folder (registration.scope).
//
// `npm run push` stamps BUILD and FILES below (tools/sw_stamp.mjs): FILES pairs every URL a build needs,
// exactly as the page asks for it, with the SHA-256 of its bytes. Modules carry their content hash (?h=,
// through index.html's import map), art and sounds ?v=<VERSION>, the vendored Phaser and supabase-js
// their own pins; a ?h= or ?v= URL's bytes never change, so a cached copy is right for any build.
// Unstamped (BUILD ''), the worker answers nothing and clears its caches.
//
// install: every file stored in flappy-poop-<BUILD>, hash-checked (copied from the previous build's
//   cache when its bytes are the same); a mismatch is retried once past the HTTP cache, and a second one
//   fails the install, so the old worker stays and the next launch tries again. Then skipWaiting.
// activate: deletes our older caches but the previous build's (a page still running it gets its own
//   files), never a cache it did not name; then claims the open pages.
// fetch: index.html network first (no-cache, 3 s), else this build's copy; a listed file from this
//   build's cache, then the previous build's, else the network. Everything else (another origin: the
//   online race's REST, auth and realtime, the Phaser CDN; a POST; a Range; outside the scope; ?nosw; an
//   unlisted URL) is not answered at all: the browser fetches it as if there were no worker.
// The kill switch is tools/sw-off.js (copy it over this file and push); ?nosw on the page removes the
// worker for that browser (src/swClient.js).

// --- stamp (tools/sw_stamp.mjs; written by npm run push, empty in the committed file) ---
const BUILD = '0.42.1-e2289c3d30';
const FILES = [
  ["index.html","20272c406321fa6d22e149dcb87e85cc933ef0fbb935ec086140c00311a2fc78"],
  ["src/achievements.js?h=e36cd86782","e36cd867822b27da43864fa8403c5c5c9da5c57afa9349ecd99d1692ffd3dd52"],
  ["src/advent.js?h=c60af886c8","c60af886c84ac57230cabd9d517a47d44d67503b5e15077258f35cf394cc76ee"],
  ["src/changelog.js?h=659420c028","659420c0289fe6ed3e17023ac3fbf492e8c17450b70cb5dc68d6179606a3b822"],
  ["src/config.js?h=1827753c9c","1827753c9c7648a120709c17b12ae7978dcd772cfd1ea7fe7838c766fc0fed60"],
  ["src/education.js?h=ef29b1fb5e","ef29b1fb5e65b55ea67aedc50d457ff45b1d61c10d0afd3cf19ec629586e8d7b"],
  ["src/fsrs.js?h=d8492a1fbe","d8492a1fbe36e9f7b47da10b0b4df6b9c26a8eee4e52b9f19c18dac003a1fa66"],
  ["src/i18n.js?h=55e7f72bce","55e7f72bce3d0a22b7fdd63be52cfdfa8aa5220ced22cf2e5a0aaa528630b012"],
  ["src/input/pad.js?h=e5def632b0","e5def632b0facc1e20e02b24c55d2b36e15ab42724c384e69fe60d6d677ae485"],
  ["src/leaderboard.js?h=7df457e54e","7df457e54e08461a475daed33810198f3292fd6b7c0c78bac2b284500f078ac8"],
  ["src/logic.js?h=e3d0aa1be5","e3d0aa1be5b506cf680fccb95839f9c0162ff392b4595409b67476072c019d58"],
  ["src/main.js?h=ea6705214d","ea6705214d9e5f05e3990db7b20389ee7f0f149d2b4e23129ecf375fe18903bd"],
  ["src/online.js?h=2fed66a7f9","2fed66a7f9645056a723cfc3e9f514f0c3c96fbae24d2be5c74c396a462d830a"],
  ["src/onlineAccount.js?h=fa5b0d6584","fa5b0d65844cda70db8d4e73fbf5f74accb4bb4f96a940b3126500f73f638611"],
  ["src/onlineFriends.js?h=2a90f8cee7","2a90f8cee7ce80e736441cb1c8c4c9d926dfe83e1f2ed757c81d39b5b5194b71"],
  ["src/onlineInvites.js?h=0d82279272","0d82279272dcc13af93b771ab746067446077231872924c0393f9b2e22f2bd26"],
  ["src/onlineLobby.js?h=f87e57d6ca","f87e57d6ca2b5043a4bcc0c941bef3abfa9bf85408fe83810ee5791518e3bae1"],
  ["src/onlineNet.js?h=b5743dfd97","b5743dfd976a57fab427aeee7cfb877cdde2dc0868dd8379e3acbae938cc1326"],
  ["src/onlineRace.js?h=50e468b16f","50e468b16fbc98e2422e48a550b604a253a28ab12a8b52b9c1a57ff36d34e197"],
  ["src/phaserReady.js?h=d559e89fb3","d559e89fb39306b32742ac169280deaf4ea920e2d1a09f4e13d6a7a6db94b3b2"],
  ["src/questionAudits.js?h=a69641a809","a69641a809967fc756041dab811f7ab342a2f583c9bd219c79e51a0a5f12bacf"],
  ["src/questions.js?h=ff0c236e3a","ff0c236e3a4b4c879e4e76105d741827c41f7b715db020bb357b867244d1a77f"],
  ["src/research.js?h=e497843352","e497843352985756b68e24ca35774590577d5d0cc6dea1c2b70c58658bf6ff7f"],
  ["src/richText.js?h=efde72973e","efde72973ed6761b333bbcc490c66500eed958626252611b15fac586e868a515"],
  ["src/runStats.js?h=8518402b95","8518402b9538baab66230cd52188b0c91b953bd100ab3506bccbce170a62e02a"],
  ["src/save.js?h=90d6afea4f","90d6afea4f531f2db76e1b3c648581784b28ce15a4df9d0d3365f993df5a4260"],
  ["src/scenes/About.js?h=5f77da02f6","5f77da02f6a71eda5bb6c9503644db21db60e66745492bbee4a12ba9bf5cd91d"],
  ["src/scenes/Advent.js?h=1ea8ebb5df","1ea8ebb5df9e7550e665dca390d1baac3d98fc9d37344a76b34926cd410d87c3"],
  ["src/scenes/Boot.js?h=7b5151e34c","7b5151e34c4a0ed668a410a247bcde301db2ab4a45f064a7a5da1275d3723e69"],
  ["src/scenes/Changelog.js?h=e374a9be1a","e374a9be1a177e67e8b96d34bd9eac7f580ed4babc89235afd553f39cf8db0dc"],
  ["src/scenes/Daily.js?h=88f19ad7ae","88f19ad7aec2016ed54c9a6be4a12d7b749159f94005f6e19648cf27d28a7fde"],
  ["src/scenes/Feedback.js?h=43ea1849ff","43ea1849ff98037577370a75d595c8d67bc6742e80b26476583a1345a7b69d0e"],
  ["src/scenes/HowTo.js?h=9a70a29590","9a70a2959005ca81656ea18ba312467c5f9575f9185b6965e9c979652d285803"],
  ["src/scenes/Language.js?h=2c018fa559","2c018fa5595d689a29b04e3c3c153ae7e7d0504d46dad4f0af5e8f7ecb882ca7"],
  ["src/scenes/Leaderboard.js?h=8592715828","8592715828311ac38bb133ca9ca29b4011a50e1c5140b4b3f09863b18c0c8197"],
  ["src/scenes/OnlineRace.js?h=acc28f2977","acc28f2977165bcfc19a8db11bf51d0dd4cf4626cc0d4dcfaf419d353b875bca"],
  ["src/scenes/Over.js?h=0c4dcd8ba1","0c4dcd8ba1cc9e88d20f55c536c33547f7008bc2d4f1dbcec483e8e0335af7df"],
  ["src/scenes/Play.js?h=61864a10ea","61864a10ea66fa043976c16cb69532dde53b5ce3d886a3dc6b53835ca7d687f6"],
  ["src/scenes/Quiz.js?h=7fdea351f0","7fdea351f08166807dacd50114e03526ab8a72a88da5f7db9e3f8658c758d857"],
  ["src/scenes/SantaPicker.js?h=3ddb68ac6e","3ddb68ac6e993daa172960e052c0cd584b5bbb42945a85de3213522793beb288"],
  ["src/scenes/Settings.js?h=efcc0be240","efcc0be240b92ede4b9c03b1733684b91a265fd7e0a5f75b4cedf032018a6479"],
  ["src/scenes/Stats.js?h=3d665e0274","3d665e02748e56253f2559d798a7f35894cfec18dcf6c100c6746138d3e9689c"],
  ["src/scenes/Trials.js?h=ac85e757cc","ac85e757ccfa6dd3699bf78c745f2a3e741a41578f6c24b58acf7f376be15e99"],
  ["src/scenes/Versus.js?h=8932698803","893269880350bda27d1b8adaf06b196d0320c86adefd8418254387e8bf722af3"],
  ["src/sha256.js?h=5bc5d3593c","5bc5d3593c158228a57f0889049127b7621396e8d3e282bd4914b4a816590aaa"],
  ["src/share.js?h=ff59feb661","ff59feb66107b06391caae4ee49897d6b8d58ec24aff4842bde72b9f024bb29c"],
  ["src/sound.js?h=cb51f44f53","cb51f44f53cc48fd81907a71051e13d74018693d5993b5900aad8df57d7676e9"],
  ["src/splash.js?h=74ad3f09f1","74ad3f09f1e448df0825019c6c4ad271f136824c3e34d8cc14b5c9e672516848"],
  ["src/store.js?h=67671e2d0d","67671e2d0daac1b2ac46b80bc543ef95e65d8fb66dd88b19d46318b9cfd8fa50"],
  ["src/streak.js?h=943c841bb1","943c841bb1ad78600e8cf3ef5f3469472bf203ed4d83573c19b09b3ef9459a4e"],
  ["src/supabaseLoader.js?h=58e0bad0a9","58e0bad0a9899bd06c30263640d6d391e56637b20e0bea223d4c70c8f8ca238b"],
  ["src/swClient.js?h=60e3a93ff4","60e3a93ff44f9cf97f1be9a1e941c0dc8a3ed3e538e0288133f00ae89ef47ca9"],
  ["src/tournament.js?h=42332404d4","42332404d4e0ea27d47a4dfd5f98f85bb89bdc1b547d743c468ab23c73b92b72"],
  ["src/tournamentNames.js?h=53eb96ae9b","53eb96ae9b5a9a7fa3af78a8d675779be42f22c8d05e315f55607d04670f6044"],
  ["src/tournamentRecent.js?h=270effc17b","270effc17b9f663c18ecb87a01270ef18910682cc9e5f78e36aebf204964fe76"],
  ["src/trials.js?h=fa21ee57e1","fa21ee57e171660e45c1b6c9dc9a3e5e3687c2e2b38bddbe1676d428727756be"],
  ["src/ui/button.js?h=0766137007","0766137007731a2641a749c06f53c2fa84cd3befdc6eb8b08eddf97d22a0ef19"],
  ["src/ui/coinText.js?h=e583d76b98","e583d76b9848839564c5669e8def5f9c5347658ad3b7670a3aabafbd2a82d3e3"],
  ["src/ui/countLine.js?h=a8a80aeea6","a8a80aeea69cf43d7db372297dbbc76f494a39edf6892c2354e09dd74727844e"],
  ["src/ui/eduDataPanel.js?h=9da7017fd9","9da7017fd9fd7236bc19391047bec5cea2dcd3b7e325e2d2da04d44de175b1d3"],
  ["src/ui/eduIntroPanel.js?h=56025c2c69","56025c2c69c57452de146206cdd3855f4024fe5145806e417bb14bd2b1d6918d"],
  ["src/ui/errorCard.js?h=7f58bec2a5","7f58bec2a584c3edacb60042b5a9138ac8dc83ba06cea006df1a6900b3892d49"],
  ["src/ui/finish.js?h=d83b89bc1c","d83b89bc1c6de61f87a27c4aa0d79d907d75df22acc1256501ab90202bf55fa9"],
  ["src/ui/focus.js?h=b203382f71","b203382f717de193d2f9fe8813f8604ed7636c72bdc92d3894bfd59c0fceedf2"],
  ["src/ui/glow.js?h=4e661e8c26","4e661e8c26cfce8abb4361af201bcfa01adc48a2bfe241af4733e5e340efd72e"],
  ["src/ui/helpCard.js?h=865b3ff2fe","865b3ff2fea50c9d8e765b0448384aba842e0ea8a544d40510680ccc206024e5"],
  ["src/ui/infoCard.js?h=dcce51a5b0","dcce51a5b02481893e4ea04c52be4d95ad4c70b765bd3366b1e012617b4230fb"],
  ["src/ui/levelBar.js?h=e624aac51c","e624aac51c7e724f652c9eb4bedd1eddc6fb98cec12942cbad6245ad2614bc04"],
  ["src/ui/onlineAccountViews.js?h=008bee23bc","008bee23bc32ef5c0a253f447ca3d269be7f7e4e8aff5904134d6d81d65d32f5"],
  ["src/ui/onlineFriendsViews.js?h=d4608026d3","d4608026d3cda8ffce92edbdeb445cb6b2d5c12e5e74bb382bb1d3ee1d528706"],
  ["src/ui/onlineLobbyViews.js?h=5a819cf468","5a819cf4689097e06abe856b3c4ee1162752b44f7c0cb84333645e039e984f49"],
  ["src/ui/overlayStack.js?h=1eae091f5e","1eae091f5e7e8fe4c10a31e1922df64b340735aae9a6e40c95f3a9c008c23c4d"],
  ["src/ui/pager.js?h=795223e508","795223e508772851aabed115290e04098c484884dc2c8b633d36ac09fa9bba50"],
  ["src/ui/panelFrame.js?h=a192f53fbe","a192f53fbe8b1ddde144f280799ed0d8e297d6c4194487b45e84cdee1805dcee"],
  ["src/ui/perfMeter.js?h=215d26bfda","215d26bfda96c4b0abb5f93f014f02c19a48ea720ba912474c0a4587d5f4c36c"],
  ["src/ui/pipeShade.js?h=9662ccd908","9662ccd9080d961a8ddac7cf46816f7c8d19c665259ab978e723ede2fd1044ef"],
  ["src/ui/savePanel.js?h=9ef0a89590","9ef0a895901771b3f5c178c86eb742bf56206f0787612ad73f08de5b6f584faa"],
  ["src/ui/scrollView.js?h=7928986624","79289866249bd2c40a484f42fcb9ef925b0814293d4cbde60f9562a05e27f5b8"],
  ["src/ui/shareCard.js?h=1a8cb854b0","1a8cb854b0ac246b0d29ac8f2f9c7d806c773819a77add3884f3aa0cdf3b1495"],
  ["src/ui/snowfall.js?h=bc3ec0cd7e","bc3ec0cd7ef3e91784668fd3e3b3e23e45f52f1e2c1af5a3672e0cce21a3720a"],
  ["src/ui/tabs.js?h=dbda91317c","dbda91317cb48cec7e58fcc2ec519dd20d482cbbdbbf44826e6b2cd07c10f89e"],
  ["src/ui/toggle.js?h=0f906fb6e4","0f906fb6e4defc2ae75a4b4944b32598d38ce37a6e7831c022cce885c1fa9257"],
  ["src/ui/tournamentPanel.js?h=e1a49f800f","e1a49f800f66214fc2d67fa6e554ec0d79c3eaf1503da6f051939f97efbc053d"],
  ["src/ui/tray.js?h=874120a491","874120a491843832503796e5ec2bc12f2935aeab87b6673958009aae092f7ba8"],
  ["src/versus.js?h=c10e8b2097","c10e8b209776ec79debc2ec82918cc4a13dae2bb613310eef17485e2d1567bf7"],
  ["assets/advent/advent-puzzle.png?v=0.42.1","5ba5d9757f95b59666b91269135d80a03a2b456df96dddf2a1a7b7543a325e46"],
  ["assets/advent/advent.png?v=0.42.1","68cc27113b43af31f3e3ea920cbb99c3b1f557bdbc72d1ece437d641a4c42a63"],
  ["assets/advent/bacteria-santa.png?v=0.42.1","f418d648508d13fb9f484c778f219aaea35dc2a0d28497a4cceaebdc7fd8eeae"],
  ["assets/advent/bean-holly.png?v=0.42.1","92092bb98a41bdef9a591fae6ff2eebd46657a217a4797b640684edc5723e909"],
  ["assets/advent/bowelidays.png?v=0.42.1","374f25d4c7b271c57cb5e5ce74f2cdb6ee31fedc0c84abdeb0d0c3a116ef5c56"],
  ["assets/advent/candy-cane.png?v=0.42.1","fa1708f80d317078da254e350652f8f37edf56bc5e10153bbe0de4ca69405329"],
  ["assets/advent/fairy-lights.png?v=0.42.1","7075e5f544abda70f820c756eb6cfd7f1f5e14e3bd52b2272aeec853125d83ba"],
  ["assets/advent/gingerbread.png?v=0.42.1","db8cdd90aaf03f1703a0ca0e26fa8781810dcf6522fd59187c1b3ca11bbb26d3"],
  ["assets/advent/ground-snow-back.png?v=0.42.1","198bc3251a566006975f2e37f270548cd54896de524c5de2e18f698fcd89632a"],
  ["assets/advent/ground-snow-front.png?v=0.42.1","dbc0fd7bc55c734b0c09fbe913f7403d0853d66220075edb35e8afb163b508a7"],
  ["assets/advent/ornaments.png?v=0.42.1","160303df3a0cdb0cd888df38324c00be087344f42765cd1ed3e4e7c3114f0266"],
  ["assets/advent/pipe-snow.png?v=0.42.1","12fc7419ad38d871774431903e33cc373bb2c5daa092ae4f16a25766f2333a6b"],
  ["assets/advent/poop-dead-santa.png?v=0.42.1","bcf87c8e14e69ee2ee21e19bf19050f26359435e411cac85926e428314171eef"],
  ["assets/advent/poop-falling-santa.png?v=0.42.1","9b2387a2590c01e363f942ede6b76caad8cf4da38f7e8b0a71344afd62aaddfe"],
  ["assets/advent/poop-fart-santa1.png?v=0.42.1","e10849057fc7cf3bf70a010572af6e83a6aa163a21db6096a44f990e16fb8bf7"],
  ["assets/advent/poop-fart-santa2.png?v=0.42.1","30f7800a9b4474eb58af6feb5f882e88393fc6694ffe4800bb569930202e83f2"],
  ["assets/advent/poop-santa.png","ecf775cd1cd05edd7367a6d0b0339b5f63a5da8d5e0a291f4da185e886067541"],
  ["assets/advent/poop-santa.png?v=0.42.1","ecf775cd1cd05edd7367a6d0b0339b5f63a5da8d5e0a291f4da185e886067541"],
  ["assets/advent/poop-scared-santa.png?v=0.42.1","6300af1c896b715a2551b22fda405a5cbd9a67f0e7dd4ae9e1807153bd7b7086"],
  ["assets/advent/poop-speech-santa.png?v=0.42.1","276833bb5d4df21cae41998afa5d50050f95e59901f65ddc2b7d6350285ce6c3"],
  ["assets/advent/poop-stink-falling1-santa.png?v=0.42.1","b39baf3d109ee18cf3efaa5be9ca4d126da0e1f99d383f5450c7279d75ba10fe"],
  ["assets/advent/poop-stink-falling2-santa.png?v=0.42.1","d5a2bc6cf364f987d825bd7b7a5c28aebf0f1d356b3db25fb4e7f298f54a4188"],
  ["assets/advent/poop-stink-scared1-santa.png?v=0.42.1","fbbfdb05047d816781b16bb7342353993eecd7a560a5fab44f3ca2a74f353744"],
  ["assets/advent/poop-stink-scared2-santa.png?v=0.42.1","0d3f94f8b191b0793f2841ccc244110f8e630a02b884c5fa4bc3c23b78edb4fe"],
  ["assets/advent/poop-stink1-santa.png?v=0.42.1","f64c5004a6ab2b2b341fadaf7725f1501e316b1600a5eb79c51507cd3de09fdb"],
  ["assets/advent/poop-stink2-santa.png?v=0.42.1","20382cb4409e939b496c1ae2e15751dd41e312045f6d5ef3b40f3dea193028ed"],
  ["assets/bacteria.png?v=0.42.1","f5688bb81068fd31356a5d4404b377581174770166f1189aade94ac9dc0ab080"],
  ["assets/bean.png?v=0.42.1","4a0349c04470d95650559e06f10feeae00cd5117adfab20a1eb9dd6292e80eac"],
  ["assets/ceiling.png?v=0.42.1","3407d8ea265c4b5a9b5df9356cc9b725e68f35594d5cea2e04d1e82458206653"],
  ["assets/coin.png?v=0.42.1","aa7a521d563ab58fa228d63286bffef7b5f011dbd67e802ceffe79302d08118b"],
  ["assets/fiber.png?v=0.42.1","2356cd0e5651cdf9145b5bdbd4cdde66cb93d55d7ba53928b39f7d6ab35cffe3"],
  ["assets/ground.png?v=0.42.1","875352131418c708a30a0f2acb95dd2317dd991b2745a7c8eebf97c7151dc439"],
  ["assets/mystery-icon.png?v=0.42.1","912c2aa1260fadc247ff4800b86bf3dead8533f3802e4c15e3659db2c86f79a1"],
  ["assets/mystery.png?v=0.42.1","90ad3f07a4693a6305e76f4161655c3f747be6ecd734ba0c7a0e1bfdb25280ee"],
  ["assets/pipe.png?v=0.42.1","768541fbb67a8af6edd27d006a6bc1b9974f9454d4e28f4ff326681e26f35539"],
  ["assets/poop-dead.png?v=0.42.1","1e6ab4a6a9e46046d26881d3e08dfd03d4798b68b8690cd342ad41b949d127d5"],
  ["assets/poop-falling.png?v=0.42.1","08128bf4dce96ad81dd25c3a6e94dfadacea3b8bb8467b9c5605a86036d27523"],
  ["assets/poop-fart.png?v=0.42.1","9a92545b80f6b86b0afa769c5ee6062d9499e124c656f5690a3d02d3e641d0c5"],
  ["assets/poop-scared.png?v=0.42.1","f607079ad15c950916ca951cf02e58f5bedffc8f0c006f7ea1c239e1e5ea4901"],
  ["assets/poop-speech.png?v=0.42.1","8bd4c4c25f4b5a50c487fc3b2bce6eae1a92c6d9e8c50f5d0d0ef390bf02fbc3"],
  ["assets/poop-stink-falling1.png?v=0.42.1","a8b382cc0087dbc57675c59d90263696258a298356a99daa019fe236367dba55"],
  ["assets/poop-stink-falling2.png?v=0.42.1","e9eb7b3d2b2b0ac9969a3d1b80ac10e20e5673b623d99110de0888c6896e0094"],
  ["assets/poop-stink-scared1.png?v=0.42.1","353fc7e040bd2ac518f1279c788da6c86304b1758876a5c60f38436d01df2c22"],
  ["assets/poop-stink-scared2.png?v=0.42.1","1c4c81a5e9ad73c31f5617ef222de10388db9a4fcb2cf1b36ecd2793dda3a4b4"],
  ["assets/poop-stink1.png?v=0.42.1","03ae09b0ddd9d5b4d7ac915edeba9a1bf0edd5780ced86813872e3ff1a1d5845"],
  ["assets/poop-stink2.png?v=0.42.1","99ddf3abea5082a2c931d8ecfc7f11d812975e386d6fa3973a670ece30373739"],
  ["assets/poop.png","34a8b394dca48ec6d8a1b55abae46f8be9cc499c63a71c88292a8a8bd1a85afa"],
  ["assets/poop.png?v=0.42.1","34a8b394dca48ec6d8a1b55abae46f8be9cc499c63a71c88292a8a8bd1a85afa"],
  ["assets/postbiotic.png?v=0.42.1","958141238bbf946486af85c1114102dd85b440e62ce2a9954267a62c6885bf94"],
  ["assets/probiotic.png?v=0.42.1","539cd9fe523da3ffe13fa76274477b4ff860ddb988536c945d2ad1787efd61d8"],
  ["assets/question.png?v=0.42.1","1cbd5bd2bda370e1a8be561d12094eb7b2f37cfa90a70af0a190730f7780c194"],
  ["assets/sfx/Advent_Blizzard.mp3?v=0.42.1","b1d064c849d5ca21688fe33f02ca5d7bfb663eba32b92cd8abcf94c3b52c2789"],
  ["assets/sfx/Advent_PieceAdd.mp3?v=0.42.1","5eaf8bee06307943441bc9e37aec0f5b3fa95c9e413c8f12e790cb4c88c31edc"],
  ["assets/sfx/Advent_PieceFound.mp3?v=0.42.1","206098e3b38858e5e53e0122eaf1d81f76198f25d7bbb797d1dbab44d7a95f74"],
  ["assets/sfx/Advent_PieceLock.mp3?v=0.42.1","69d792a912294e29159d16013af300bb38f4907814b01ea57a2d57ee5893bc27"],
  ["assets/sfx/Book_Close.mp3?v=0.42.1","4b024ae4d49d6532b5415c88c0438754d7b0aa4dcb1d7b93e4d688a8e15f7a77"],
  ["assets/sfx/Book_Open.mp3?v=0.42.1","137b6b7a15b5415671589c5094394ff9e343000bec42650e04917b0541045ded"],
  ["assets/sfx/Book_PageTurn.mp3?v=0.42.1","c5183ae858446001cd6761b28ccc66ad15dd0c562c1828e675d5dfb7778f497f"],
  ["assets/sfx/Bubble_Pop.mp3?v=0.42.1","bb2b4b4514f3f5793a3fa04a8552812f2564f98c99da7a2b1e4d168c184dad28"],
  ["assets/sfx/Coin_Pickup.mp3?v=0.42.1","fa8ac6d3d7b33c926dd1043432298612f8a7f27f8ec0edb92e1d282bcc663269"],
  ["assets/sfx/Coin_Spend.mp3?v=0.42.1","af8a9ec4d8b718703980c28b58c851aacf515da9fc1e2d90ac592d1295d0ef76"],
  ["assets/sfx/NewLevel.mp3?v=0.42.1","4645c4f92274855c6c93c3165a20c22f33220d6f7b44ed952ccf8e83d37fef69"],
  ["assets/sfx/ShopOpenClose.mp3?v=0.42.1","58ba4a2696bf79eeb208ce768f9922856247d11c0b9f98c9cbcbd0bad35cecd0"],
  ["assets/sfx/Sparkle_Restore.mp3?v=0.42.1","7ef89d2e8bbc02e558b0bdbad3e0ae67b171ff8759e59a24bcd69ba0124f71e8"],
  ["assets/sfx/ToiletFlush_Win.mp3?v=0.42.1","9dc15566e2dfd8133e61fb40abcf270d21893138ebdbbd5f9677da256c2620c9"],
  ["assets/sfx/fart.mp3?v=0.42.1","9874fb9954bc1ccb7c115822eb6e45ecbe25c2fe6e27f761dc4c9cd22a016a01"],
  ["assets/sfx/fart_accelerate.mp3?v=0.42.1","1cd97c47133cfa31fea6ff01be87a628b7b7fdac35812cd0343e7a5eea162ff4"],
  ["assets/vendor/phaser.min.js?v=4.2.1","66348b1b5141e49b7d5ebbe688cddcb502eab1cb00f21c538686a5b2c5abe4de"],
  ["assets/vendor/supabase.js?v=2.119.0","a867edbcfb029370aeec7223dd6180b560b621fbe3bc64c6584fb0369d1b7bce"],
  ["assets/villi.png?v=0.42.1","1c6ae49da1d7180d1118cc4359efec9d0565d715859ffa515d6b7ae8eb6cf4b0"]
];
// --- end of stamp ---

const PREFIX = 'flappy-poop-';
const NAME = PREFIX + BUILD;
const INDEX = 'index.html';
const INDEX_WAIT_MS = 3000; // a slow network shows the cached build instead of a blank screen
const INSTALL_POOL = 6; // files fetched at once during an install

const scope = () => self.registration.scope;
const abs = (url) => new URL(url, scope()).href;

let listed = null; // absolute URL → hash, for every file but index.html (which answers navigations only)
const files = () => {
  if (!listed) listed = new Map(FILES.filter(([u]) => u !== INDEX).map(([u, h]) => [abs(u), h]));
  return listed;
};

async function sha256(buffer) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', buffer));
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Our caches other than this build's, oldest first (Cache Storage keeps creation order). */
async function otherCaches() {
  return (await caches.keys()).filter((n) => n.startsWith(PREFIX) && n !== NAME);
}

/** A response the cache or a navigation can take: a redirected one is rebuilt (a navigation refuses it). */
function plain(res, body = res.body) {
  return res.redirected ? new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers }) : res;
}

/** One file into this build's cache, hash-checked. Throws when it cannot be had (the install fails). */
async function store(cache, others, url, hash) {
  if (await cache.match(url)) return; // an install run again: stored and checked the first time
  for (const name of others) {
    const old = await caches.match(url, { cacheName: name });
    if (old && (await sha256(await old.clone().arrayBuffer())) === hash) {
      await cache.put(url, old);
      return;
    }
  }
  for (const mode of ['default', 'reload']) {
    const res = await fetch(url, { cache: mode }); // offline: rejects, and the install fails
    if (!res.ok) continue;
    const body = await res.clone().arrayBuffer();
    if ((await sha256(body)) !== hash) continue; // a stale HTTP or CDN copy: once more past the HTTP cache
    await cache.put(url, plain(res, body));
    return;
  }
  throw new Error(`sw.js: ${url} does not match its hash in build ${BUILD}`);
}

async function install() {
  if (!BUILD) return;
  const cache = await caches.open(NAME);
  const others = (await otherCaches()).reverse(); // the newest first: most likely to hold the same bytes
  const queue = FILES.map(([u, h]) => [abs(u), h]);
  const worker = async () => {
    while (queue.length) {
      const [url, hash] = queue.shift();
      await store(cache, others, url, hash);
    }
  };
  await Promise.all(Array.from({ length: INSTALL_POOL }, worker));
}

async function activate() {
  const older = await otherCaches();
  const keep = BUILD ? older.slice(-1) : []; // the previous build's; unstamped, none of ours is any use
  await Promise.all(older.filter((n) => !keep.includes(n)).map((n) => caches.delete(n)));
  await self.clients.claim();
}

/** index.html: the network's copy when it answers in time and ok, else this build's, else the network's answer as it is. */
async function page(request) {
  let timer = null;
  const net = fetch(request.url, { cache: 'no-cache', credentials: 'same-origin' });
  const late = new Promise((resolve) => {
    timer = setTimeout(resolve, INDEX_WAIT_MS, null);
  });
  const first = await Promise.race([net.catch(() => null), late]);
  clearTimeout(timer);
  if (first && first.ok) return plain(first);
  const copy = await caches.match(abs(INDEX), { cacheName: NAME });
  if (copy) return copy;
  return plain(await net);
}

/** A listed file: this build's cache, then the previous build's, then the network. A refetch (Reload) asks the network first. */
async function file(request, url) {
  if (request.cache === 'reload' || request.cache === 'no-cache' || request.cache === 'no-store') {
    try {
      const res = await fetch(request);
      if (res.ok) return res;
    } catch {
      /* offline: the cache below */
    }
  }
  for (const name of [NAME, ...(await otherCaches()).reverse()]) {
    const hit = await caches.match(url, { cacheName: name });
    if (hit) return hit;
  }
  return fetch(request);
}

/** The answer to a request, or null to leave it to the browser. */
function route(request) {
  if (!BUILD || request.method !== 'GET') return null;
  if (request.headers.has('range') || (request.headers.get('upgrade') ?? '').toLowerCase() === 'websocket') return null;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.href.startsWith(scope())) return null;
  if (request.mode === 'navigate') {
    const path = url.origin + url.pathname;
    if (url.searchParams.has('nosw') || (path !== scope() && path !== abs(INDEX))) return null;
    return page(request).catch(() => fetch(request));
  }
  url.hash = '';
  if (!files().has(url.href)) return null;
  return file(request, url.href).catch(() => fetch(request));
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    install().then(
      () => self.skipWaiting(),
      (err) => {
        console.error(`sw.js: build ${BUILD} not installed: ${err?.message ?? err}`); // the old worker stays
        throw err;
      },
    ),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(activate());
});

self.addEventListener('fetch', (event) => {
  const answer = route(event.request);
  if (answer) event.respondWith(answer);
});
