/**
 * Where `apps/www/src` makes network requests (docs/learner-data-authority.md,
 * LA1 and LA4), pinned by reading the source: no browser, no build.
 *
 * - **LA4: a corpus read carries no credentials.** Every `createDataSource`
 *   call passes `PUBLIC_READ`; one that forgets sends the session cookie with
 *   a lesson request, and nothing fails.
 * - **LA1: nothing but the choke points names a network global.** The lint
 *   rule in `apps/www/oxlint.config.ts` restricts `fetch`, `XMLHttpRequest`,
 *   `WebSocket`, `EventSource` and `navigator.sendBeacon`; this also pins the
 *   files that `oxlint-disable` it, and the config's exemption list.
 *
 * - **LA8: the phone reaches its home server through one module, and one
 *   block.** Native HTTP (`CapacitorHttp`) is not a browser global, so
 *   `no-restricted-globals` cannot see it, and `no-restricted-imports`
 *   misses a dynamic `import()` and `Capacitor.Plugins.CapacitorHttp`: only
 *   `lib/device-backend/native-http` may name it, only `lib/home-link` may
 *   call that module, and only the Home server block, the study list's
 *   "Let it go" and the phone-full offer's "Remove it", the drain and
 *   marks of what this phone keeps on home (LA15; its voice run also sends
 *   one `PUT /voice-notes/:id/set-aside` per note let go on the phone that
 *   home holds, from `lib/home-link/set-aside`, MIC2), what hands aph's lane to
 *   them, Settings' readout of what is kept where, the readout and port
 *   of the routine's files in Korean (whose read sends one
 *   `GET /routine/files` and whose telling of what was opened one
 *   `PUT /routine/opened`), and Studio's idea answers asking home for a
 *   take's words (`lib/idea-hearing`, whose read sends one
 *   `GET /voice-notes/:id/heard`) may call `lib/home-link`. The voice lane
 *   also hands Rust Rounds' notes a way to hear a note from home
 *   (`lib/home-link/voice-audio`, RR6, whose read sends one
 *   `GET /voice-notes/:id/audio` per play), which My data, Takes on home,
 *   Needs your attention and Rust Rounds' opening read too (below). My data
 *   (`lib/my-data`, MD2) asks home what it keeps
 *   (`lib/home-link/kept-read`, whose read sends one `GET /voice-notes/kept`
 *   per open or drag down, and on the overview one `GET /subjects/me/kept`
 *   of the record kept for good, MD2b), and what home deleted for good
 *   (`lib/home-link/deleted-read`, MD3, whose read sends one
 *   `GET /voice-notes/deleted` per open or drag down of its Deleted page),
 *   and, per Play of a recording whose audio isn't on this phone, for its
 *   audio (`lib/home-link/voice-audio`, MD8). Studio's Spoken
 *   (`lib/studio-spoken`, W5) reads a take's audio the same way per Play,
 *   and a take's words once a page (`lib/home-link/heard`).
 *   Studio's Takes on home (`lib/take-library`, ST32) asks home for the
 *   takes it keeps (`lib/home-link/takes-read`, whose read sends one
 *   `GET /voice-notes/takes` per open, Try again, search or Show the
 *   newest, a blank search showing the newest, `?q=` holding the search's
 *   words) and, per Play, for one take's audio, through the same read Rust
 *   Rounds' notes use (`lib/home-link/voice-audio`). Its Needs your
 *   attention (`lib/take-reconcile`, HEARD3) asks home for the takes it
 *   couldn't hear well (`lib/home-link/attention`, one
 *   `GET /voice-notes/attention` per open or Try again), per Play for one
 *   take's audio, and per act tapped tells home of it (one
 *   `POST /voice-notes/:id/attention`). Both Takes and Needs your attention
 *   ask home to hear a take again on a tap (`lib/hear-again`, #3339: one
 *   `POST /voice-notes/:id/attention` of the act `hear-again`), sending
 *   nothing but the take's id and the act's name. Studio's feed videos
 *   (`lib/call-videos`, ST38, FEED4) asks home for the episodes of a feed
 *   (the weekly call or Playoff Delta) it holds (`lib/home-link/call-videos`,
 *   one `GET /feeds/:feed/videos` per open, drag down, Try again, Save home
 *   kept or Generate home took), for an episode's video on Watch, a part at
 *   a time (one `GET /feeds/:feed/videos/:key/video` per part, with
 *   `?cut=` for an episode home keeps in cuts), and for each
 *   file beside it when its page opens or the file's step moves (one
 *   `GET /feeds/:feed/videos/:key/<file>`: its chapters, SFEED4; its
 *   thumbnail, whole; ASSETS-R); it sends an episode's link on Save (one
 *   `PUT /feeds/:feed/videos/:key/link`) and, on Generate, the name of a file
 *   to make (one `POST /feeds/:feed/videos/:key/produce` of `{ asset }`).
 *
 * - **LA19 (MY-DATA MD5): only My data's delete path deletes a record on
 *   home** (its sheet, on My data's page or Takes › Needs your attention's,
 *   HEARD3). Only
 *   `lib/home-link/delete-note` sends home a `DELETE` (a recording's notes,
 *   or a step of a feed's episode), only `lib/my-data` imports it, and only its
 *   two delete runtimes call it, once a run each
 *   (docs/learner-data-authority.md holds the rest).
 *
 * - **LA21: a socket is the phone's one other way home.**
 *   Native HTTP has none, so `lib/home-link/live-socket` is the one file that
 *   names `WebSocket` (an LA1 exemption), only `lib/home-link/socket-runtime`
 *   opens it and reads the pairing's token for it (`livePairing`, in
 *   `lib/home-link/live-pairing`), for two runtimes: Game day's feed
 *   (`gameDayFeed`), which only its route wires, and the watch for what moved
 *   on home (`createMoved`), which only `whileWatched` makes.
 *
 * The last group feeds the checks known-bad sources, so a check that stopped
 * looking cannot stay green.
 */

import { readdirSync, readFileSync } from "node:fs"
import { dirname, join, posix, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import {
  forEachChild,
  lineOf,
  parseSource,
  stringText,
} from "@some-ui/eslint-kit/syntax"
import type {
  ExportAllDeclaration,
  ExportNamedDeclaration,
  ImportDeclaration,
  Node,
} from "oxc-parser"
import { describe, expect, it, vi } from "vitest"

// EG1: a scan fails only on a violation, not on a busy CI host. Each scan
// reads and parses every source file in www; vitest's 5 s default left no
// room on a busy host, where the LA8 scan took 5.1 s. 30 s covers host load
// on today's tree. Tolerance: a tree whose scan nears 30 s, which then wants
// the files parsed once for every check, not a larger number here.
vi.setConfig({ testTimeout: 30_000 })

/** apps/www/src/lib/serving-privacy/__tests__ -> apps/www/src. */
const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "../../..")

/** LA21: the one module that opens a socket to the home server. */
const LIVE_SOCKET = "lib/home-link/live-socket.ts"

/** LA21: who may open a socket and read the token for it, for whom, and who wires Game day's. */
const SOCKET_RUNTIME = "lib/home-link/socket-runtime.ts"
const LIVE_RUNTIME = "lib/home-link/live.ts"
const MOVED_RUNTIME = "lib/home-link/moved.ts"
const LIVE_FEED_CALLERS = ["routes/_dashboard/_apk/game-week.tsx"]

/** Files that are the choke point, or stub the network on purpose. */
const NETWORK_EXEMPT = new Set([
  "lib/file-host-config/client.ts",
  "lib/device-backend/interceptor/index.ts",
  // LA21: the one module that opens a WebSocket to home.
  LIVE_SOCKET,
])

/** LA8: the one module that may reach the home server over native HTTP. */
const NATIVE_HTTP = "lib/device-backend/native-http/index.ts"

/** LA8: who may call the native-HTTP module, and who may call the link. */
const NATIVE_HTTP_CALLERS = new Set(["lib/home-link/index.ts"])
const HOME_LINK_CALLERS = new Set([
  // LA8 (C2133): Clock reads when home last answered (`home-link/answered`),
  // to know the phone is on home's network; it sends nothing.
  "lib/clock/sensed-home.ts",
  "components/settings/device-section.tsx",
  // LA8 (SIGNIN3, C2456): Settings' sign out, moved out of the Home server
  // block so its wait is said in a file of its own; its Yes sends the one
  // sign-out, its way out stops waiting on it.
  "components/settings/device-sign-out.tsx",
  // LA8 (W5): Studio's Spoken, which per Play of a take whose audio isn't on
  // this phone asks home for it, and once a page asks home for the words of
  // each take of a part, through the same reads Takes on home and Studio's
  // idea answers use.
  "lib/studio-spoken/index.ts",
  // LA8 (SIGNIN2): the pairing form, Settings' Home server block's and the
  // welcome's, whose Pair sends the code (and a typed name, where home
  // takes one); and the welcome the foyer draws on a phone not paired,
  // which reads the link to choose.
  "components/settings/device-pair-form.tsx",
  "components/settings/device-welcome.tsx",
  // Settings' readout of what this phone keeps on home and what waits
  // (LA15), with Send now; the status page's rows for the same records are
  // read here too, sending nothing of their own.
  "components/settings/device-kept-on-home.tsx",
  // LA15: the drain, mounted by the app shell, the mark of a record in the
  // header, and what hands aph's lane to them.
  "components/device-home-glyph.tsx",
  // Reads which notes home refused, to say so once (VO4); it sends nothing.
  "components/refused-notice.tsx",
  "components/aph/device-aph-lane.tsx",
  // LA8 (SIGNIN1): the sign-in mark on every phone screen, which reads the
  // link and runs the standing watch, whose one ask is the link's `check`.
  "components/device-sign-in-mark.tsx",
  // Settings' readout of Korean's look at the routine's files, and the port
  // Korean reads them through.
  "components/settings/device-routine-reads.tsx",
  "components/player/device-routine-files.ts",
  // LA8 (#1916): LeetType's picker's way to home's session files, there
  // only while paired; it reads the link and sends nothing of its own.
  "components/player/device-leetype-home-files.ts",
  // LA13: game day's line of what of its bites waits on the phone for home
  // (`gameOutbox`), which reads and sends nothing; and LA21: the game day's
  // live feed (`gameDayFeed`), open while the recorder watches it.
  "routes/_dashboard/_apk/game-week.tsx",
  // LA8: the study list's "Let it go" of one session, a tap after a confirm,
  // which copies it home and reads it back before the phone lets it go.
  "components/sessions/device-let-go.tsx",
  // LA8, PF1: the phone-full offer's "Remove it", the same let-go of the one
  // session it names, on its press.
  "components/settings/device-storage.tsx",
  // LA8, IH1 (MIC10): Studio's idea answers, which read the pairing and ask
  // home for a take's words while the screen shows it being heard; and a new
  // idea's screen (ST26, `ideaHome`), which reads whether the phone is paired
  // and how the voice lane's last run ended, and listens for either
  // changing, asking home nothing.
  "lib/idea-hearing/index.ts",
  // LA8 (RR13): Rust Rounds' week, which reads whether the phone is paired
  // (`ideaHome`) and asks home once per opening for the words of each take
  // sent that the phone has none of.
  "routes/_dashboard/_apk/rust-rounds.tsx",
  // LA8 (IW5): the interview week, which reads whether the phone is paired
  // (`ideaHome`) and whether home holds a send from what the link last
  // heard, asking home nothing of its own.
  "routes/_dashboard/_apk/jobs/interview.tsx",
  // LA15, PULL2, JP1: a pull on a Jobs screen or the status page reads the
  // morning's picks and runs through `askJobsPicks` (`lib/home-link/jobs`).
  "lib/jobs/pull.ts",
  // LA8 (MY-DATA MD2): My data, which reads the recordings the voice lane
  // lists and where each is kept, and asks home what it keeps.
  "lib/my-data/index.ts",
  // LA8 (#4276): the study-context export, which asks home for the audio of
  // each recording that left this phone, on its Share alone.
  "lib/agent-export/index.ts",
  // LA8 (ST26 c): Studio's Ideas on home, which asks home for the ideas and
  // their lists as the screen opens or is asked again, and writes a mark or a
  // list's entry on a tap.
  "lib/idea-home/index.ts",
  // LA8 (HOST16, #3558): Studio's Previews, which asks home for the
  // conversations it keeps and each one's previews as the screen opens, on
  // Try again and after a pick, and sends a pick as the record's approve
  // event on a tap.
  "lib/preview-home/index.ts",
  // LA8 (KP4, #2853): KPLAY's shop, which sends home a hunch's words and
  // its name to look up, once per hunch sent or sent again; and for a hunch
  // spoken, once asks home to hear its take next and reads its words every
  // few seconds until home has heard it.
  "lib/shop-home/index.ts",
  // LA8 (#1916): LeetType's session files on home, listed on a tap of See
  // what home has, and one asked for per file kept. It sends nothing of the
  // phone's but the name home listed.
  "lib/leetype-files/home.ts",
  // LA8 (ST32): Studio's Takes on home, which asks home for the takes it
  // keeps as the screen opens and on Try again, a search (a blank one reads
  // the newest) or Show the newest, and for one take's audio on each Play;
  // and reads the recordings the voice lane lists and where each
  // is kept, as My data does, asking home nothing of its own.
  "lib/take-library/index.ts",
  // LA8 (HEARD3): Studio's Takes › Needs your attention, which asks home for
  // the takes it couldn't hear well as the page opens and on Try again, for
  // one take's audio on each Play, and tells home of each act on a tap.
  "lib/take-reconcile/index.ts",
  // LA8 (#3339): Takes' and Needs your attention's ask to hear a take again,
  // sent on a tap, with nothing but the take's id and the act's name.
  "lib/hear-again/index.ts",
  // LA8 (ST38, FEED4): Studio's feed videos, which asks home for a feed's
  // episodes it holds as the screen opens, on a drag down, on Try again and
  // after a Save, for an episode's video a part at a time on Watch, and sends
  // an episode's link on Save.
  "lib/call-videos/index.ts",
  // LA8 (SFEED13): Studio › Renders, which asks home what it is making as
  // Studio's index or the page opens, on a drag down, on Try again, and every
  // half minute while home has something under way. It sends nothing of its
  // own; Run it again (RETRY) sends one POST per tap, naming only which
  // render, and reads the takes needing attention as that page does.
  "lib/renders/read.ts",
  "lib/renders/again/ask.ts",
  // LA8 (GWB14 D15): Takes opened on a game, which asks home for that
  // game's moment log as it opens and each minute while the game is on. It
  // sends nothing of its own but the game's id.
  "lib/game-moments/read.ts",
  // LA8 (CLK8): Clock, which asks home for the followed teams' seasons each
  // time a day opens. It sends nothing of the phone's.
  "lib/clock/season-home.ts",
  // LA8 (Clock epic #3703, C2253, TP1): Clock, which asks home for every
  // record every phone sent it, from where its last read left off through
  // tomorrow, each time a day opens, the app comes to the front or home tells
  // of another phone's write (LA21). It sends nothing of the phone's but the
  // days.
  "lib/clock/home-records.ts",
  // TP1: Clock's screens, which hear the app come back to the front
  // (`home-link/visibility`); they send nothing of their own.
  "components/clock/use-known.ts",
  // LA8 (HS3, C2840): the study screens, which ask home for every phone's
  // study sessions as one opens, the app comes to the front or home tells of
  // another phone's write (LA21). They send nothing of the phone's; the hooks hear the app come back to the front.
  "lib/study-sessions/home.ts",
  "lib/study-sessions/device-hooks.ts",
  // LA8 (HS3, C2842): Korean's shelf, which asks home what every phone kept
  // as it opens or the app comes to the front, and for one kept body on the
  // tap that plays it. What the owner removes goes on the practice lane.
  "lib/shelf-home/index.ts",
  // LA8 (CLK15): Clock, which asks home for the owner's `left`s of the
  // affordances it counts, a window at a time, each time a day opens. It
  // sends nothing of the phone's but the window and the affordances.
  "lib/clock/sittings-home.ts",
  // LA8 (CLK9): Clock, which asks home to hear a day said next and reads
  // home's rows of it while the owner waits. It sends nothing of the phone's
  // but the note's id and, for a day said that day, the minute it was said.
  "lib/clock/day-hearing-home.ts",
  // LA8 (SFEED12): a template's preview, which asks home to make one, reads
  // the newest, and asks for its video a part at a time on Watch.
  "lib/template-preview/index.ts",
  // LA8 (CARDS7): a cards essay's page, which asks for its video a part at a
  // time on Watch. It sends nothing of its own.
  "lib/cards-essay-video/index.ts",
  // LA8 (SFEED6, #4269): what Studio's Feedback page and an episode's page
  // show of the notes home keeps on each feed's episodes, asked of home. It sends nothing of its own: the notes go
  // home on the voice lane's run (`lib/home-link/episode-notes`).
  "lib/episode-feedback/home-notes.ts",
  // LA8 (clips, server#801): Studio's clip page, which reads whether this
  // phone is paired with home, and the read of each frame home keeps, asked
  // whole when the page shows it. Neither sends anything of the phone's.
  "components/studio/clip-frames.tsx",
  "lib/studio-clips/frames-read.ts",
  // LA8 (ST33): Studio's Finish, which hands the voice lane a video kept for
  // home to make and hears what home answered and lists of it
  // (`studioVideos`), sending nothing of its own.
  "routes/_dashboard/_apk/journal/episodes/making.tsx",
])

/**
 * LA8: who may start a session's let-go (`components/sessions/device-let-go`,
 * whose `useSessionLetGo` starts it with no confirm): the study list,
 * after its confirm, and the phone-full offer's "Remove it".
 */
const LET_GO_CALLERS = [
  "components/sessions/phone-study-list.tsx",
  "components/settings/device-storage.tsx",
]

/**
 * LA15: the one wiring of every record this phone drains to home, which
 * calls the link's `keep`, and the runtime it hands that port; and Korean's
 * read of the routine's files.
 */
const KEEPERS = new Set([
  "lib/home-link/lanes.ts",
  "lib/home-link/kept-runtime.ts",
  "lib/home-link/routine.ts",
  "lib/home-link/heard.ts",
  "lib/home-link/fast-track.ts",
  "lib/home-link/voice-audio.ts",
  "lib/home-link/kept-read.ts",
  "lib/home-link/deleted-read.ts",
  "lib/home-link/idea-reads.ts",
  "lib/home-link/preview-reads.ts",
  "lib/home-link/phrase-lookup.ts",
  // #1916: LeetType's session files on home.
  "lib/home-link/leetype-files.ts",
  "lib/home-link/takes-read.ts",
  "lib/home-link/attention.ts",
  "lib/home-link/call-videos.ts",
  "lib/home-link/renders.ts",
  "lib/home-link/game-moments.ts",
  // CLK8: Clock's read of the followed teams' seasons.
  "lib/home-link/game-schedule.ts",
  // C2253: Clock's read of every phone's signals (the alarm).
  "lib/home-link/clock-read.ts",
  // HS4, HS5: LeetType's and Rust Rounds' cards' sessions, the written
  // reflections and the soundbites' notes, from every phone.
  "lib/home-link/logs-read.ts",
  // C2840: the study screens' read of every phone's finished sessions.
  "lib/home-link/sessions-read.ts",
  // C2842: Korean's shelf's list, and one kept body.
  "lib/home-link/shelf-read.ts",
  // CLK15: Clock's read of the sittings home recorded.
  "lib/home-link/app-event-lefts.ts",
  // CLK9: Clock's read of the rows home read from a day said.
  "lib/home-link/day-heard.ts",
  "lib/home-link/previews.ts",
  "lib/home-link/cards-essays.ts",
  "lib/home-link/clips.ts",
  "lib/home-link/episode-notes-read.ts",
  // RR30: a closed week's one read of home's record. RR40: a week's replies.
  "lib/home-link/week-record.ts",
  // AR1: aph's read of home's record as its screens open.
  "lib/home-link/aph.ts",
  // JP1: a pull on a Jobs screen's read of the morning's picks.
  "lib/home-link/jobs.ts",
])

/** LA8, #2843: whether home works with this build, its one ask through `look`. */
const COMPAT_READ = "lib/home-link/compat-read.ts"

/** SFEED13: Studio › Renders' read, and the one request it may send. */
const RENDERS_READ = "lib/home-link/renders.ts"
const RENDERS_SENDS = [['"GET"', '"/renders"']]

/** #4345: how this phone is running, told by the link's `tell`. */
const RUNNING = "lib/home-link/running.ts"

/** GWB14 D15: a game's moment log, and the one request it may send. */
const MOMENTS_READ = "lib/home-link/game-moments.ts"
const MOMENTS_SENDS = [['"GET"', "gameMomentsPath(gameId)"]]

/** CLK8: the followed teams' seasons, and the one request it may send. */
const SCHEDULE_READ = "lib/home-link/game-schedule.ts"
const SCHEDULE_SENDS = [['"GET"', '"/games/schedule"']]

/** C2253: every phone's signals, and the one request it may send. */
const SIGNALS_READ = "lib/home-link/clock-read.ts"
const SIGNALS_SENDS = [['"GET"', "`/clock/records?${query}`"]]

/** HS4, HS5: the logs every phone sent, and the requests it may send. */
const LOGS_READ = "lib/home-link/logs-read.ts"
const LOGS_SENDS = [
  ['"GET"', '"/leetype/sessions"'],
  ['"GET"', "sessionPath(session)"],
  ['"GET"', '"/rust-round-log/sessions"'],
  ['"GET"', '"/rust-round-log/played"'],
  ['"GET"', "sittingPath(id)"],
  ['"GET"', '"/routine/reflections"'],
  ['"GET"', '"/study-notes/soundbite"'],
]

/** C2842: Korean's shelf on home, and the requests it may send. */
const SHELF_READ = "lib/home-link/shelf-read.ts"
const SHELF_SENDS = [
  ['"GET"', '"/shelf/topik"'],
  ['"GET"', "shelfItemPath(key)"],
]

/** C2840: every phone's finished sessions, and the one request it may send. */
const SESSIONS_READ = "lib/home-link/sessions-read.ts"
const SESSIONS_SENDS = [['"GET"', '"/sessions"']]

/** CLK15: the owner's `left`s, and the one request it may send. */
const LEFTS_READ = "lib/home-link/app-event-lefts.ts"
const LEFTS_SENDS = [['"GET"', "leftsPath(ask)"]]

/** SFEED6: the Feedback page's read, and the one request it may send. */
const NOTES_READ = "lib/home-link/episode-notes-read.ts"
const NOTES_SENDS = [['"GET"', "`/feeds/${feed}/notes`"]]

/**
 * The routine's read, and the two requests it may send: the GET of one of
 * the lists it reads (the routine's files, KH4's word sets home keeps).
 */
const ROUTINE_READ = "lib/home-link/routine.ts"
const ROUTINE_LISTS = ['path: "/routine/files"', 'path: "/korean/set"']
const ROUTINE_SENDS = [
  ['"GET"', "list.path"],
  ['"PUT"', '"/routine/opened"', "JSON.stringify({ opened: keys })"],
]

/**
 * LA8, LA15 (HF11): the voice lane's read of which Studio takes home knows
 * Drive holds, and the one request it may send.
 */
const ON_DRIVE_READ = "lib/home-link/on-drive.ts"
const ON_DRIVE_SENDS = [['"GET"', "onDrivePath(chunk)"]]

/** LA8, IH1: the read of one take's words, and the one request it may send. */
const HEARD_READ = "lib/home-link/heard.ts"
const HEARD_SENDS = [['"GET"', "heardPath(id)"]]

/** LA8 (CLK9): the read of a day said for Clock, and the one request it may send. */
const DAY_READ = "lib/home-link/day-heard.ts"
const DAY_SENDS = [['"GET"', "dayPath(id, now)"]]

/** LA8 (KP4): the shop's ask that home hear one take next, and its one request. */
const FAST_TRACK = "lib/home-link/fast-track.ts"
const FAST_TRACK_SENDS = [['"POST"', "fastTrackPath(id)"]]

/**
 * LA8, RR6, ST32: the read of one note's audio (a Rust Rounds note, or a
 * Studio take on Takes on home), and the one request it may send.
 */
const AUDIO_READ = "lib/home-link/voice-audio.ts"
const AUDIO_SENDS = [['"GET"', "audioPath(id)"]]

/** VO5: what the voice lane asks of a note this phone has no audio of. */
const STILL_ON_HOME = "lib/home-link/still-on-home.ts"

/** IA2: what the voice lane asks of an interview take home refuses. */
const WENT_AT_CLOSE = "lib/home-link/went-at-close.ts"

/** LA8, MD2: the read of what home keeps, and the one request it may send. */
const KEPT_READ = "lib/home-link/kept-read.ts"
const KEPT_SENDS = [
  ['"GET"', "keptPath(of, note)"],
  ['"GET"', '"/subjects/me/kept"'],
]

/** LA8, ST32: the read of the takes home keeps, and the one request it may send. */
const TAKES_READ = "lib/home-link/takes-read.ts"
const TAKES_SENDS = [['"GET"', "takesPath(q, after, query)"]]

/**
 * LA8, HEARD3: the read of the takes home couldn't hear well, and the act
 * on one: the two requests it may send.
 */
const ATTENTION_READ = "lib/home-link/attention.ts"
const ATTENTION_SENDS = [
  ['"GET"', "ATTENTION_PATH"],
  ['"POST"', "actPath(id)", 'JSON.stringify({ act: "hear-again" })'],
  ['"POST"', "actPath(id)", "JSON.stringify({ act })"],
]

/**
 * LA8, ST38, FEED4: Studio's feed videos' reads of a feed's episodes, of an
 * episode's video, a part at a time, and of each file beside it (its
 * thumbnail whole, its chapters; SFEED4, ASSETS-R), and its sends of an
 * episode's link and of the name of a file to make.
 */
const CALLS_READ = "lib/home-link/call-videos.ts"
const CALLS_SENDS = [
  ['"GET"', "episodesPath(feed)"],
  ['"GET"', "videoPath(feed, key, cut)", "undefined", "{ start, end }"],
  ['"PUT"', "linkPath(feed, key)", "JSON.stringify({ link })"],
  ['"GET"', "path", "undefined", '"whole"'],
  ['"GET"', "path"],
  ['"POST"', "producePath(feed, key)", "JSON.stringify({ asset })"],
]
/** The paths those requests reach, as the read writes them. */
const CALLS_PATHS = [
  "return `/feeds/${feed}/videos`",
  "return `/feeds/${feed}/videos/${encodeURIComponent(key)}/${asset}`",
  // A video's cut, a closed union (`CUTS`), is the only query it carries.
  'const path = assetPath(feed, key, "video")',
  "return cut === null ? path : `${path}?cut=${cut}`",
  "return `/feeds/${feed}/videos/${encodeURIComponent(key)}/link`",
  "return `/feeds/${feed}/videos/${encodeURIComponent(key)}/produce`",
  "ASKED_AS[asset](send, assetPath(feed, key, asset))",
]

/** LA8, SFEED12: a template's preview, and the three requests it may send. */
const PREVIEWS_READ = "lib/home-link/previews.ts"
const PREVIEWS_SENDS = [
  ['"POST"', "previewPath(template)"],
  ['"GET"', "previewPath(template)"],
  [
    '"GET"',
    "`${previewPath(template)}/${encodeURIComponent(id)}/video`",
    "undefined",
    "{ start, end }",
  ],
]

/** LA8, CARDS7: a cards essay's video, and the one request it may send. */
const ESSAYS_READ = "lib/home-link/cards-essays.ts"
const ESSAYS_SENDS = [
  ['"GET"', "videoPath(key)", "undefined", "{ start, end }"],
]

/** LA8, server#801: a clip's frame, and the one request it may send. */
const CLIPS_READ = "lib/home-link/clips.ts"
const CLIPS_SENDS = [
  ['"GET"', "clipFramePath(id, side, file)", "undefined", '"whole"'],
]

/** LA8, MD3: the read of what home deleted, and the one request it may send. */
const DELETED_READ = "lib/home-link/deleted-read.ts"
const DELETED_SENDS = [['"GET"', "DELETED_PATH"]]

/** LA8, ST26 (c): Ideas on home's requests, one per ask, and the ones it may send. */
const IDEA_READS = "lib/home-link/idea-reads.ts"
const IDEA_SENDS = [
  ['"GET"', "path"],
  ['"PUT"', "path", "JSON.stringify({ furnishing: ask.furnishing })"],
  ['"PUT"', "path"],
  ['ask.listed ? "PUT" : "DELETE"', "path"],
]

/** LA8 (HOST16): Studio's Previews' requests, one per ask, and the ones it may send. */
const PREVIEW_READS = "lib/home-link/preview-reads.ts"
const PREVIEW_SENDS = [
  ['"POST"', "path", "JSON.stringify(ask.event)"],
  ['"GET"', "path"],
]

/** LA8 (KP4): the shop's look-up, and the one request it may send. */
const LOOKUP_ASK = "lib/home-link/phrase-lookup.ts"
const LOOKUP_SENDS = [['"POST"', '"/phrases/lookup"', "body"]]

/** LA8 (#1916): LeetType's session files on home, and the two reads they are asked by. */
const LEETYPE_FILES_READ = "lib/home-link/leetype-files.ts"
const LEETYPE_FILES_SENDS = [
  ['"GET"', "LIST"],
  ['"GET"', "sessionFilePath(name)"],
]

/**
 * LA8, LA13 (MIC2): the voice lane's set-aside marks, and the one request
 * they may send, once per mark due.
 */
const SET_ASIDE_SEND = "lib/home-link/set-aside.ts"
const SET_ASIDE_SENDS = [['"PUT"', "setAsidePath(mark)"]]

/** LA19 (MD5): the one module that sends home a delete, and what it sends. */
const DELETE_SEND = "lib/home-link/delete-note.ts"
const DELETE_SENDS = [
  // A recording's notes, one per note.
  [expect.stringMatching(/^async \(send\) =>/)],
  ['"DELETE"', "deletePath(id)"],
  // A feed episode's step (ST38, FEED4), one per confirm.
  [expect.stringMatching(/^\(send\) =>/)],
  ['"DELETE"', "callStepPath(feed, key, step)"],
]

/**
 * LA19 (MD5): the requests to home whose method is not written where they
 * are sent, and why none of them can be a `DELETE`.
 */
const VARIABLE_METHOD_SENDS = [
  // The Jobs notice's filing, `PUT` or `DELETE` of `/jobs/notice` alone: it
  // files and unfiles a push token, never a record.
  "lib/jobs/home.ts",
  // `noticingBusy`'s wrapper, which passes its caller's method through.
  "lib/home-link/answers.ts",
  // The sessions copy's transport, which throws on anything but `GET`,
  // `POST` and `PATCH` before it sends.
  "lib/home-link/sessions.ts",
  // The shelf's `answerOrEnd`, whose method is typed `"GET" | "PUT"`.
  "lib/home-link/shelf.ts",
  // Ideas on home's list entry (ST26 c), `PUT` or `DELETE` of
  // `/idea-lists/{topics,keywords}/:name` alone: it puts an entry on a list
  // home keeps or takes it off, a mark home keeps (paulgsc/server invariant
  // 32), never a record.
  "lib/home-link/idea-reads.ts",
]

/** LA19 (C2842): the one other sender of a delete, for Korean's shelf. */
const REMOVAL_SEND = "lib/home-link/shelf-removals.ts"

/** LA19 (MD5): the one module that hands My data's delete runtimes their ports. */
const DELETE_WIRING = "lib/my-data/index.ts"
const DELETE_RUNTIME = "lib/my-data/deleting-runtime.ts"
const CALL_DELETE_RUNTIME = "lib/my-data/call-deleting-runtime.ts"

/** Every call of a function named `send` in `text`, as its arguments' text. */
function sendCalls(path: string, text: string): Array<Array<string>> {
  const found: Array<Array<string>> = []
  const file = parse(path, text)
  walk(file, (node) => {
    if (
      node.type === "CallExpression" &&
      ((node.callee.type === "Identifier" && node.callee.name === "send") ||
        (node.callee.type === "MemberExpression" &&
          !node.callee.computed &&
          node.callee.property.type === "Identifier" &&
          node.callee.property.name === "send"))
    ) {
      found.push(
        node.arguments.map((argument) =>
          text.slice(argument.start, argument.end)
        )
      )
    }
  })
  return found
}

/**
 * LA19: every request to home in `text` (a `send` with a method and a path)
 * whose method is a `DELETE`, or is not written there, as its arguments.
 */
function deleteRisks(
  path: string,
  text: string
): { deletes: Array<Array<string>>; variable: Array<Array<string>> } {
  const requests = sendCalls(path, text).filter((args) => args.length >= 2)
  // A template with a substitution names its method elsewhere.
  const literal = (arg: string | undefined): boolean =>
    arg !== undefined && /^(["'`]).*\1$/s.test(arg) && !arg.includes("${")
  return {
    deletes: requests.filter((args) =>
      /^["'`]DELETE["'`]$/.test(args[0] ?? "")
    ),
    variable: requests.filter((args) => !literal(args[0])),
  }
}

/**
 * LA19: whether `text` names a `DELETE` in a string beside a string naming a
 * `/voice-notes/`, `/call/videos/` or `/feeds/` path: a request to one of
 * home's deletes however it is sent.
 */
function namesRecordDelete(path: string, text: string): boolean {
  const found = { method: false, record: false }
  walk(parse(path, text), (node) => {
    // A string, or a template's text up to its first substitution.
    const written =
      node.type === "TemplateLiteral"
        ? (node.quasis[0]?.value.cooked ?? null)
        : stringText(node)
    if (written !== null) {
      if (written === "DELETE") found.method = true
      if (/\/voice-notes\/|\/call\/videos\/|\/feeds\//.test(written))
        found.record = true
    }
  })
  return found.method && found.record
}

/** Every mention of `CapacitorHttp` in `text`: an import, a member, a string. */
function nativeHttpUses(path: string, text: string): Array<string> {
  const found: Array<string> = []
  // oxc gives `{ CapacitorHttp }` (an import, an export, a shorthand) two
  // nodes at one place; the compiler's tree gave one.
  const seen = new Set<number>()
  const file = parse(path, text)
  walk(file, (node) => {
    if (
      ((node.type === "Identifier" || node.type === "JSXIdentifier") &&
        node.name === "CapacitorHttp") ||
      stringText(node)?.includes("CapacitorHttp") === true
    ) {
      if (seen.has(node.start)) return
      seen.add(node.start)
      found.push(
        `${path}:${String(lineOf(text, node.start))} names CapacitorHttp outside ${NATIVE_HTTP} (LA8)`
      )
    }
  })
  return found
}

/** Is this import or re-export one that brings in only types? */
function typeOnly(
  node: ImportDeclaration | ExportNamedDeclaration | ExportAllDeclaration
): boolean {
  if (node.type !== "ImportDeclaration") return node.exportKind === "type"
  if (node.importKind === "type") return true
  // `import "x"` (and `import {} from "x"`) loads the module.
  const specifiers = node.specifiers
  return (
    specifiers.length > 0 &&
    specifiers.every(
      (specifier) =>
        specifier.type === "ImportSpecifier" && specifier.importKind === "type"
    )
  )
}

/**
 * The `src`-relative module a specifier names, however it is spelt (`@/`,
 * `./`, a trailing `/index` or extension); `null` for a package.
 */
function moduleOf(from: string, specifier: string): string | null {
  let path: string
  if (specifier.startsWith("@/")) path = specifier.slice(2)
  else if (specifier.startsWith(".")) {
    path = posix.join(posix.dirname(from), specifier)
  } else return null
  return path
    .replace(/\.[cm]?[jt]sx?$/, "")
    .replace(/\/+$/, "")
    .replace(/\/index$/, "")
}

/** Every value import, re-export or `import()` of a module `matches` names. */
function valueImportsOf(
  path: string,
  text: string,
  matches: (specifier: string) => boolean
): Array<string> {
  const found: Array<string> = []
  const file = parse(path, text)
  walk(file, (node) => {
    let specifier: Node | null = null
    if (
      (node.type === "ImportDeclaration" ||
        node.type === "ExportNamedDeclaration" ||
        node.type === "ExportAllDeclaration") &&
      !typeOnly(node)
    ) {
      specifier = node.source
    } else if (node.type === "ImportExpression") {
      specifier = node.source
    }
    const named = specifier === null ? null : stringText(specifier)
    if (named === null) return
    const module = moduleOf(path, named)
    if (module !== null && matches(module)) {
      found.push(`${path} imports ${named}`)
    }
  })
  return found
}

// The index alone: `native-http/no-answer` holds an error class, no request.
const isNativeHttp = (module: string): boolean =>
  module === "lib/device-backend/native-http"
const isHomeLink = (module: string): boolean =>
  module === "lib/home-link" || module.startsWith("lib/home-link/")

function isTestFile(path: string): boolean {
  return (
    /(^|\/)__tests__\//.test(path) ||
    /\.test\.[cm]?tsx?$/.test(path) ||
    path.startsWith("test-support/")
  )
}

function sourceFiles(dir = SRC): Array<string> {
  const out: Array<string> = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...sourceFiles(full))
    else if (/\.[cm]?tsx?$/.test(entry.name) && !entry.name.endsWith(".d.ts"))
      out.push(relative(SRC, full))
  }
  return out
}

const parse = parseSource

function walk(node: Node, visit: (n: Node) => void): void {
  visit(node)
  forEachChild(node, (child) => walk(child, visit))
}

/** Every `createDataSource(...)` call in `text` whose text lacks `PUBLIC_READ`. */
function dataSourcesWithoutPublicRead(
  path: string,
  text: string
): Array<string> {
  const problems: Array<string> = []
  const file = parse(path, text)
  walk(file, (node) => {
    if (
      node.type === "CallExpression" &&
      node.callee.type === "Identifier" &&
      node.callee.name === "createDataSource" &&
      !text.slice(node.start, node.end).includes("PUBLIC_READ")
    ) {
      problems.push(
        `${path}:${String(lineOf(text, node.start))} createDataSource without PUBLIC_READ (LA4)`
      )
    }
  })
  return problems
}

const NETWORK_GLOBALS = new Set([
  "fetch",
  "XMLHttpRequest",
  "WebSocket",
  "EventSource",
])

/** Every `oxlint-disable` (or `eslint-disable`, which Oxlint also honours) naming a restricted-network rule, with its line. */
function networkLintDisables(path: string, text: string): Array<string> {
  const problems: Array<string> = []
  text.split("\n").forEach((line, i) => {
    if (
      /(?:ox|es)lint-disable/.test(line) &&
      /no-restricted-(globals|properties)/.test(line)
    ) {
      problems.push(
        `${path}:${String(i + 1)} disables the network-global lint rule (LA1)`
      )
    }
  })
  return problems
}

/** Identifiers read as a network global in a file that is not a choke point. */
function networkGlobalUses(path: string, text: string): Array<string> {
  const problems: Array<string> = []
  const file = parse(path, text)
  walk(file, (node) => {
    if (
      (node.type === "CallExpression" || node.type === "NewExpression") &&
      node.callee.type === "Identifier" &&
      NETWORK_GLOBALS.has(node.callee.name)
    ) {
      problems.push(
        `${path}:${String(lineOf(text, node.start))} uses a network global outside a choke point (LA1)`
      )
    }
  })
  return problems
}

/**
 * LA2: where the transfer of device sessions to the account may be started.
 * Each name is called only from the files listed: the button's action,
 * through its hook, through the one function that copies; and the phone's
 * copy to its paired home, called only by the Home server block's (LA8),
 * with the read-back that decides what may leave the phone (`confirmHeld`).
 * The plan and the run are called by those two copies alone.
 */
const TRANSFER_CALLERS: Record<string, ReadonlyArray<string>> = {
  copySessionsTo: ["lib/home-link/sessions.ts"],
  confirmHeld: ["lib/home-link/sessions.ts"],
  useCopyDeviceSessions: ["components/settings/data-home-section.tsx"],
  copyDeviceSessionsAndRefresh: ["lib/tenant/hooks.ts"],
  copyDeviceSessions: ["lib/tenant/sessions-transfer/index.ts"],
  planTransfer: [
    "lib/tenant/sessions-transfer/index.ts",
    "lib/tenant/sessions-copy/index.ts",
  ],
  runTransfer: [
    "lib/tenant/sessions-transfer/index.ts",
    "lib/tenant/sessions-copy/index.ts",
  ],
}

function transferCalls(path: string, text: string): Array<string> {
  const found: Array<string> = []
  const file = parse(path, text)
  walk(file, (node) => {
    if (
      node.type === "CallExpression" &&
      node.callee.type === "Identifier" &&
      // Own keys only: `in` would match a call named `valueOf` or
      // `toString` to the object's prototype.
      Object.hasOwn(TRANSFER_CALLERS, node.callee.name)
    ) {
      found.push(node.callee.name)
    }
  })
  return found
}

function transferCallProblems(path: string, text: string): Array<string> {
  return transferCalls(path, text)
    .filter((name) => !(TRANSFER_CALLERS[name] ?? []).includes(path))
    .map(
      (name) =>
        `${path} calls ${name}, which only ${(TRANSFER_CALLERS[name] ?? []).join(" and ")} may (LA2)`
    )
}

describe("LA4: a corpus read carries no credentials", () => {
  it("passes PUBLIC_READ in every createDataSource call", () => {
    const problems = sourceFiles()
      .filter((f) => !isTestFile(f))
      .flatMap((f) =>
        dataSourcesWithoutPublicRead(f, readFileSync(join(SRC, f), "utf8"))
      )
    expect(problems).toEqual([])
  })

  it("still finds the data sources it is meant to guard", () => {
    const found = sourceFiles()
      .filter((f) => !isTestFile(f))
      .filter((f) =>
        /createDataSource\s*[<(]/.test(readFileSync(join(SRC, f), "utf8"))
      )
    expect(found.sort()).toEqual([
      "lib/testing-data/index.ts",
      "lib/topik-content/index.ts",
      "lib/web-surface/call/feed.ts",
      "lib/web-surface/hangul/vocab.ts",
    ])
  })
})

describe("LA1: only the choke points name a network global", () => {
  it("has no fetch, XMLHttpRequest, WebSocket or EventSource call outside them", () => {
    const problems = sourceFiles()
      .filter((f) => !isTestFile(f) && !NETWORK_EXEMPT.has(f))
      .flatMap((f) => networkGlobalUses(f, readFileSync(join(SRC, f), "utf8")))
    expect(problems).toEqual([])
  })

  it("has no oxlint-disable for the network-global rules", () => {
    const problems = sourceFiles()
      .filter((f) => !isTestFile(f))
      .flatMap((f) =>
        networkLintDisables(f, readFileSync(join(SRC, f), "utf8"))
      )
    expect(problems).toEqual([])
  })

  it("keeps the exemption list in oxlint.config.ts to the same files", () => {
    const config = readFileSync(join(SRC, "../oxlint.config.ts"), "utf8")
    // The `files` of every block that turns either network rule off.
    const blocks = [
      ...config.matchAll(/"no-restricted-(globals|properties)": "off"/g),
    ].map(({ index }) => {
      const before = config.slice(0, index)
      return before.slice(before.lastIndexOf("files: ["))
    })
    const listed = [
      ...new Set(
        blocks.flatMap((block) =>
          [...block.matchAll(/"(src\/lib\/[^"]+\.ts)"/g)].map((m) => m[1])
        )
      ),
    ]
    expect(listed.sort()).toEqual(
      [...NETWORK_EXEMPT].map((f) => `src/${f}`).sort()
    )
  })
})

describe("LA2: the transfer to the account starts from one button", () => {
  it("is called from nowhere but the places that own each step", () => {
    const problems = sourceFiles()
      .filter((f) => !isTestFile(f))
      .flatMap((f) =>
        transferCallProblems(f, readFileSync(join(SRC, f), "utf8"))
      )
    expect(problems).toEqual([])
  })

  it("still finds each of those calls where it is expected", () => {
    for (const [name, owners] of Object.entries(TRANSFER_CALLERS)) {
      for (const owner of owners) {
        const calls = transferCalls(
          owner,
          readFileSync(join(SRC, owner), "utf8")
        )
        expect(calls, `${owner} should call ${name}`).toContain(name)
      }
    }
  })

  it("is not started by a ceremony or the sessions backend", () => {
    for (const file of [
      "lib/auth/session.ts",
      "lib/auth/enter.ts",
      "lib/tenant/sessions-backend.ts",
    ]) {
      const text = readFileSync(join(SRC, file), "utf8")
      const imports = parse(file, text)
        .body.filter((node) => node.type === "ImportDeclaration")
        .map((node) => text.slice(node.source.start, node.source.end))
      expect(
        imports.filter((specifier) =>
          /sessions-(transfer|copy)/.test(specifier)
        ),
        file
      ).toEqual([])
    }
  })
})

describe("LA8: the phone reaches home through one module", () => {
  const sources = sourceFiles().filter((f) => !isTestFile(f))
  const read = (f: string): string => readFileSync(join(SRC, f), "utf8")

  it("names CapacitorHttp nowhere else", () => {
    const problems = sources
      .filter((f) => f !== NATIVE_HTTP)
      .flatMap((f) => nativeHttpUses(f, read(f)))
    expect(problems).toEqual([])
  })

  it("calls native-http only from the link, and the link only from the Home server block, the kept-on-home mark and Korean's look", () => {
    const outsideLink = sources.filter((f) => !f.startsWith("lib/home-link/"))
    expect(
      sources
        .filter((f) => !NATIVE_HTTP_CALLERS.has(f))
        .flatMap((f) => valueImportsOf(f, read(f), isNativeHttp))
    ).toEqual([])
    expect(
      outsideLink
        .filter((f) => !HOME_LINK_CALLERS.has(f))
        .flatMap((f) => valueImportsOf(f, read(f), isHomeLink))
    ).toEqual([])
  })

  it("starts a session's let-go only from the study list and the phone-full offer (LA8)", () => {
    // `useSessionLetGo` hands out a `start` with no confirm of its own: each
    // caller asks first, in its own words.
    const isLetGo = (module: string): boolean =>
      module === "components/sessions/device-let-go"
    expect(
      sources
        .filter((f) => valueImportsOf(f, read(f), isLetGo).length > 0)
        .sort()
    ).toEqual(LET_GO_CALLERS)
  })

  it("runs the link's drain only from the lanes' wiring (LA15)", () => {
    const drains = (f: string): boolean => /\.drain\(/.test(read(f))
    expect(
      sources.filter(
        (f) =>
          (f.startsWith("lib/home-link/") || HOME_LINK_CALLERS.has(f)) &&
          drains(f)
      )
    ).toEqual(["lib/home-link/lanes.ts"])
  })

  it("calls the link's keep only from the drain and Korean's look (LA15)", () => {
    const keeps = (f: string): boolean => /\.keep\(/.test(read(f))
    const reach = sources.filter(
      (f) =>
        (f.startsWith("lib/home-link/") || HOME_LINK_CALLERS.has(f)) &&
        !KEEPERS.has(f)
    )
    expect(reach.filter(keeps)).toEqual([])
    expect(read(ROUTINE_READ)).toContain("homeLink().keep(")
    expect(read(HEARD_READ)).toContain("homeLink().keep(")
    expect(read(AUDIO_READ)).toContain("homeLink().keep(")
    expect(read(KEPT_READ)).toContain("homeLink().keep(")
    expect(read(DELETED_READ)).toContain("homeLink().keep(")
    expect(read(TAKES_READ)).toContain("homeLink().keep(")
    expect(read(CALLS_READ)).toContain("homeLink().keep(")
  })

  it("asks whether home still knows this phone only from the standing watch, through the link's one GET of /auth/session (SIGNIN1)", () => {
    const checks = (f: string): boolean => /\.check\(\)/.test(read(f))
    expect(
      sources.filter(
        (f) =>
          (f.startsWith("lib/home-link/") || HOME_LINK_CALLERS.has(f)) &&
          checks(f)
      )
    ).toEqual(["lib/home-link/standing.ts"])
    expect(read("lib/home-link/runtime.ts")).toContain(
      'beside("GET", "/auth/session")'
    )
    const watchers = sourceFiles()
      .filter((f) => !isTestFile(f))
      .filter((f) => /from "@\/lib\/home-link\/standing"/.test(read(f)))
    expect(watchers).toEqual(["components/device-sign-in-mark.tsx"])
  })

  it("looks at home's own word only for whether home works with this build: one GET of /compat, without the credential, which only the marks' wiring asks (#2843)", () => {
    const looks = (f: string): boolean => /\.look\(/.test(read(f))
    expect(
      sources.filter(
        (f) =>
          (f.startsWith("lib/home-link/") || HOME_LINK_CALLERS.has(f)) &&
          looks(f)
      )
    ).toEqual([COMPAT_READ])
    expect(read(COMPAT_READ)).toContain("homeLink().look(compatPath(needs))")
    expect(read(COMPAT_READ)).toContain("`/compat?needs=${String(needs)}`")
    const askers = sourceFiles()
      .filter((f) => !isTestFile(f))
      .filter((f) =>
        /import \{[^}]*\} from "[^"]*compat-read(\.ts)?"/.test(read(f))
      )
    // The one ask lives in `serves-now` (RR24), which others read without
    // asking; only the marks' wiring makes it.
    expect(askers).toEqual(["lib/home-link/serves-now.ts"])
    const runners = sourceFiles()
      .filter((f) => !isTestFile(f) && f !== "lib/home-link/serves-now.ts")
      .filter((f) => /\bservesRun\(/.test(read(f)))
    expect(runners).toEqual(["lib/home-link/lanes.ts"])
  })

  it("sends nothing from the read of what home deleted but one GET of /voice-notes/deleted, and only My data reads it (MD3)", () => {
    expect(sendCalls(DELETED_READ, read(DELETED_READ))).toEqual(DELETED_SENDS)
    expect(read(DELETED_READ)).toContain('"/voice-notes/deleted"')
    const readers = sourceFiles()
      .filter((f) => !isTestFile(f))
      .filter((f) =>
        /from "\.\/deleted-read"|from "@\/lib\/home-link\/deleted-read"/.test(
          read(f)
        )
      )
    expect(readers).toEqual(["lib/my-data/index.ts"])
  })

  it("sends nothing from the read of what home keeps but one GET of /voice-notes/kept and one of /subjects/me/kept, and only My data asks it, a lane naming its path alone (MD2, MD2b, IA2)", () => {
    expect(sendCalls(KEPT_READ, read(KEPT_READ))).toEqual(KEPT_SENDS)
    expect(read(KEPT_READ)).toContain('"/voice-notes/kept"')
    const readers = sourceFiles()
      .filter((f) => !isTestFile(f))
      .filter((f) =>
        /from "\.\/kept-read"|from "@\/lib\/home-link\/kept-read"/.test(read(f))
      )
    expect(readers.sort()).toEqual([
      STILL_ON_HOME,
      WENT_AT_CLOSE,
      "lib/my-data/index.ts",
    ])
    expect(sendCalls(STILL_ON_HOME, read(STILL_ON_HOME))).toEqual([
      ['"GET"', "keptPath(of, id)"],
    ])
    expect(sendCalls(WENT_AT_CLOSE, read(WENT_AT_CLOSE))).toEqual([
      ['"GET"', "keptPath(of, id)"],
    ])
    expect(read(WENT_AT_CLOSE)).toContain(
      'import { keptPath } from "./kept-read"'
    )
  })

  it("sends nothing from the read of the takes home keeps but one GET of /voice-notes/takes, and only Takes on home reads it (ST32)", () => {
    expect(sendCalls(TAKES_READ, read(TAKES_READ))).toEqual(TAKES_SENDS)
    expect(read(TAKES_READ)).toContain('"/voice-notes/takes"')
    const readers = sourceFiles()
      .filter((f) => !isTestFile(f))
      .filter((f) =>
        /from "\.\/takes-read"|from "@\/lib\/home-link\/takes-read"/.test(
          read(f)
        )
      )
    expect(readers).toEqual(["lib/take-library/index.ts"])
  })

  it("sends nothing from Takes › Needs your attention but one GET of /voice-notes/attention and one POST of an act, and only the page and the ask to hear again ask them (HEARD3, #3339)", () => {
    expect(sendCalls(ATTENTION_READ, read(ATTENTION_READ))).toEqual(
      ATTENTION_SENDS
    )
    expect(read(ATTENTION_READ)).toContain('"/voice-notes/attention"')
    expect(read(ATTENTION_READ)).toContain(
      "`/voice-notes/${encodeURIComponent(id)}/attention`"
    )
    expect(read(ATTENTION_READ)).toContain("homeLink().keep(")
    const readers = sourceFiles()
      .filter((f) => !isTestFile(f))
      .filter((f) =>
        /from "\.\/attention"|from "@\/lib\/home-link\/attention"/.test(read(f))
      )
    expect(readers.sort()).toEqual([
      "lib/hear-again/index.ts",
      "lib/take-reconcile/index.ts",
    ])
  })

  it("sends nothing from Studio's feed videos but a feed's list, its video's parts, an episode's link, its files beside the video and the name of one to make, and only Studio's feed videos asks them (ST38, FEED4, ASSETS-R)", () => {
    expect(sendCalls(CALLS_READ, read(CALLS_READ))).toEqual(CALLS_SENDS)
    for (const path of CALLS_PATHS) expect(read(CALLS_READ)).toContain(path)
    const readers = sourceFiles()
      .filter((f) => !isTestFile(f))
      .filter((f) =>
        /from "\.\/call-videos"|from "@\/lib\/home-link\/call-videos"/.test(
          read(f)
        )
      )
    expect(readers).toEqual([
      "lib/call-videos/index.ts",
      // RETRY: Run it again asks home's produce request for an episode's video.
      "lib/renders/again/ask.ts",
    ])
  })

  it("sends nothing to show the notes on episodes but one GET of a feed's notes, and only their copy asks it (SFEED6, #4269)", () => {
    expect(sendCalls(NOTES_READ, read(NOTES_READ))).toEqual(NOTES_SENDS)
    const readers = sourceFiles()
      .filter((f) => !isTestFile(f))
      .filter((f) =>
        /from "\.\/episode-notes-read"|from "@\/lib\/home-link\/episode-notes-read"/.test(
          read(f)
        )
      )
    expect(readers).toEqual(["lib/episode-feedback/home-notes.ts"])
  })

  it("sends nothing from Studio › Renders but one GET of /renders, and only Studio › Renders asks it (SFEED13)", () => {
    expect(sendCalls(RENDERS_READ, read(RENDERS_READ))).toEqual(RENDERS_SENDS)
    const readers = sourceFiles()
      .filter((f) => !isTestFile(f))
      .filter((f) =>
        /from "\.\/renders"|from "@\/lib\/home-link\/renders"/.test(read(f))
      )
    expect(readers).toEqual(["lib/renders/read.ts"])
  })

  it("sends nothing of how this phone is running but one PUT of its report, and only the app shell's lanes start it (#4345)", () => {
    expect(
      sourceFiles().filter(
        (f) =>
          !isTestFile(f) &&
          f !== "lib/home-link/runtime.ts" &&
          /homeLink\(\)\s*\.tell\(|\blink\.tell\(/.test(read(f))
      )
    ).toEqual([RUNNING])
    expect(read(RUNNING)).toContain('homeLink().tell("/phone/running", body)')
    expect(read(RUNNING)).not.toMatch(/\.(keep|send|drain|look)\(/)
    const starters = sourceFiles()
      .filter((f) => !isTestFile(f))
      .filter((f) =>
        /from "\.\/running"|from "@\/lib\/home-link\/running"/.test(read(f))
      )
    expect(starters).toEqual(["components/device-home-glyph.tsx"])
  })

  it("sends nothing from a game's moments but one GET of its log, and only Takes' read of it asks it (GWB14 D15)", () => {
    expect(sendCalls(MOMENTS_READ, read(MOMENTS_READ))).toEqual(MOMENTS_SENDS)
    const readers = sourceFiles()
      .filter((f) => !isTestFile(f))
      .filter((f) =>
        /from "\.\/game-moments"|from "@\/lib\/home-link\/game-moments"/.test(
          read(f)
        )
      )
    expect(readers).toEqual(["lib/game-moments/read.ts"])
  })

  it("sends nothing for the season but one GET of it, and only Clock asks it (CLK8)", () => {
    expect(sendCalls(SCHEDULE_READ, read(SCHEDULE_READ))).toEqual(
      SCHEDULE_SENDS
    )
    const readers = sourceFiles()
      .filter((f) => !isTestFile(f))
      .filter((f) =>
        /from "\.\/game-schedule"|from "@\/lib\/home-link\/game-schedule"/.test(
          read(f)
        )
      )
    expect(readers).toEqual(["lib/clock/season-home.ts"])
  })

  it("sends nothing for every phone's records but one GET of Clock's records, and only Clock asks it (C2253, TP1)", () => {
    expect(sendCalls(SIGNALS_READ, read(SIGNALS_READ))).toEqual(SIGNALS_SENDS)
    // The query names only the days asked about, never anything of the phone's.
    expect(read(SIGNALS_READ)).toContain(
      "const query = `from=${String(from)}&until=${String(until)}`"
    )
    const readers = sourceFiles()
      .filter((f) => !isTestFile(f))
      .filter((f) =>
        /from "\.\/clock-read"|from "@\/lib\/home-link\/clock-read"/.test(
          read(f)
        )
      )
    expect(readers).toEqual(["lib/clock/home-records.ts"])
  })

  it("sends nothing for the logs other phones sent but a GET of each, of a session it names and of what the cards' sittings say was played, and only each log's reader asks it (HS4, HS5, HS8)", () => {
    expect(sendCalls(LOGS_READ, read(LOGS_READ))).toEqual(LOGS_SENDS)
    const readers = sourceFiles()
      .filter((f) => !isTestFile(f))
      .filter((f) =>
        /from "\.\/logs-read"|from "@\/lib\/home-link\/logs-read"/.test(read(f))
      )
    expect(readers.sort()).toEqual([
      "lib/home-link/leetype-copy.ts",
      "lib/home-link/reflections-copy.ts",
      "lib/home-link/round-log-copy.ts",
      "lib/home-link/round-played-copy.ts",
      "lib/home-link/soundbite-notes.ts",
    ])
  })

  it("sends nothing for Korean's shelf but a GET of its list and of one kept body, and only the shelf asks it (C2842)", () => {
    expect(sendCalls(SHELF_READ, read(SHELF_READ))).toEqual(SHELF_SENDS)
    const readers = sourceFiles()
      .filter((f) => !isTestFile(f))
      .filter((f) => /from "(\.|@\/lib\/home-link)\/shelf-read"/.test(read(f)))
    expect(readers).toEqual(["lib/shelf-home/index.ts"])
  })

  it("sends nothing for every phone's sessions but one GET of them, and only the study screens' copy asks it (C2840)", () => {
    expect(sendCalls(SESSIONS_READ, read(SESSIONS_READ))).toEqual(
      SESSIONS_SENDS
    )
    const readers = sourceFiles()
      .filter((f) => !isTestFile(f))
      .filter((f) =>
        /from "\.\/sessions-read"|from "@\/lib\/home-link\/sessions-read"/.test(
          read(f)
        )
      )
    expect(readers).toEqual(["lib/study-sessions/home.ts"])
  })

  it("sends nothing for the sittings but one GET of the lefts, and only Clock asks it (CLK15)", () => {
    expect(sendCalls(LEFTS_READ, read(LEFTS_READ))).toEqual(LEFTS_SENDS)
    // Its type (`LeftsAsk`) is Clock's to shape; only a value import asks.
    const readers = sourceFiles()
      .filter((f) => !isTestFile(f))
      .filter((f) =>
        // Any import, re-export or dynamic import of it but a type-only one.
        /(from|import\()\s*"(\.\/|@\/lib\/home-link\/)app-event-lefts(\.[cm]?[jt]sx?)?"/.test(
          read(f).replace(/^import type [^;]*?from "[^"]*"/gms, "")
        )
      )
    expect(readers).toEqual(["lib/clock/sittings-home.ts"])
  })

  it("sends nothing from a clip's frame but its one GET, and only the clips' read asks it (server#801)", () => {
    expect(sendCalls(CLIPS_READ, read(CLIPS_READ))).toEqual(CLIPS_SENDS)
    expect(read(CLIPS_READ)).toContain("`/clips/${")
    expect(read(CLIPS_READ)).toContain("homeLink().keep(")
    const readers = sourceFiles()
      .filter((f) => !isTestFile(f))
      .filter((f) =>
        /from "\.\/clips"|from "@\/lib\/home-link\/clips"/.test(read(f))
      )
    expect(readers).toEqual(["lib/studio-clips/frames-read.ts"])
  })

  it("sends nothing from a template's preview but its make, its read and its video's parts, and only the preview asks them (SFEED12)", () => {
    expect(sendCalls(PREVIEWS_READ, read(PREVIEWS_READ))).toEqual(
      PREVIEWS_SENDS
    )
    expect(read(PREVIEWS_READ)).toContain("`/previews/${template}`")
    expect(read(PREVIEWS_READ)).toContain("homeLink().keep(")
    const readers = sourceFiles()
      .filter((f) => !isTestFile(f))
      .filter((f) =>
        /from "\.\/previews"|from "@\/lib\/home-link\/previews"/.test(read(f))
      )
    expect(readers).toEqual(["lib/template-preview/index.ts"])
  })

  it("sends nothing from a cards essay but its video's parts, and only the essay's page asks them (CARDS7)", () => {
    expect(sendCalls(ESSAYS_READ, read(ESSAYS_READ))).toEqual(ESSAYS_SENDS)
    expect(read(ESSAYS_READ)).toContain(
      "`/cards-essays/${encodeURIComponent(key)}/video`"
    )
    expect(read(ESSAYS_READ)).toContain("homeLink().keep(")
    const readers = sourceFiles()
      .filter((f) => !isTestFile(f))
      .filter((f) =>
        /from "\.\/cards-essays"|from "@\/lib\/home-link\/cards-essays"/.test(
          read(f)
        )
      )
    expect(readers).toEqual(["lib/cards-essay-video/index.ts"])
  })

  it("sends nothing from Ideas on home but its four requests, and only it asks them (ST26 c)", () => {
    expect(sendCalls(IDEA_READS, read(IDEA_READS))).toEqual(IDEA_SENDS)
    expect(read(IDEA_READS)).toContain("homeLink().keep(")
    const callers = sourceFiles()
      .filter((f) => !isTestFile(f))
      .filter((f) =>
        /from "\.\/idea-reads"|from "@\/lib\/home-link\/idea-reads"/.test(
          read(f)
        )
      )
    expect(callers).toEqual(["lib/idea-home/index.ts"])
  })

  it("sends nothing from the shop but a hunch's look-up, and only the shop asks it, the drain sending the same body (KP4)", () => {
    expect(sendCalls(LOOKUP_ASK, read(LOOKUP_ASK))).toEqual(LOOKUP_SENDS)
    expect(read(LOOKUP_ASK)).toContain("homeLink().keep(")
    const callers = sourceFiles()
      .filter((f) => !isTestFile(f))
      .filter((f) =>
        /from "\.\/phrase-lookup"|from "@\/lib\/home-link\/phrase-lookup"/.test(
          read(f)
        )
      )
    // The drain's part reads only the look-up's body from it.
    expect(read("lib/home-link/hunches.ts")).toContain(
      'import { lookupBody } from "./phrase-lookup"'
    )
    expect(callers).toEqual([
      "lib/home-link/hunches.ts",
      "lib/shop-home/index.ts",
    ])
  })

  it("sends nothing from LeetType's picker but its list and one file per ask, and only the picker's port asks them (#1916)", () => {
    expect(sendCalls(LEETYPE_FILES_READ, read(LEETYPE_FILES_READ))).toEqual(
      LEETYPE_FILES_SENDS
    )
    expect(read(LEETYPE_FILES_READ)).toContain('"/leetype/session-files"')
    const callers = sourceFiles()
      .filter((f) => !isTestFile(f))
      .filter((f) =>
        /from "(?:\.|@\/lib\/home-link)\/leetype-files"/.test(read(f))
      )
    expect(callers).toEqual(["lib/leetype-files/home.ts"])
  })

  it("sends nothing from Studio's Previews but its reads and a pick's approve event, and only it asks them (HOST16)", () => {
    expect(sendCalls(PREVIEW_READS, read(PREVIEW_READS))).toEqual(PREVIEW_SENDS)
    expect(read(PREVIEW_READS)).toContain("homeLink().keep(")
    const callers = sourceFiles()
      .filter((f) => !isTestFile(f))
      .filter((f) =>
        /from "\.\/preview-reads"|from "@\/lib\/home-link\/preview-reads"/.test(
          read(f)
        )
      )
    expect(callers).toEqual(["lib/preview-home/index.ts"])
  })

  it("sends nothing from the read of a note's audio but one GET of /voice-notes/:id/audio, and only the voice lane, Takes on home, Needs your attention, My data, Rust Rounds' opening, Studio's Spoken and the study-context export read it (RR6, ST32, MD8, HEARD3, #3269, W5)", () => {
    expect(sendCalls(AUDIO_READ, read(AUDIO_READ))).toEqual(AUDIO_SENDS)
    const readers = sourceFiles()
      .filter((f) => !isTestFile(f))
      .filter((f) =>
        /from "\.\/voice-audio"|from "@\/lib\/home-link\/voice-audio"/.test(
          read(f)
        )
      )
    expect(readers).toEqual([
      "lib/agent-export/index.ts",
      "lib/home-link/voice-held.ts",
      "lib/my-data/index.ts",
      "lib/studio-spoken/index.ts",
      "lib/take-library/index.ts",
      "lib/take-reconcile/index.ts",
      "routes/_dashboard/_apk/rust-rounds.tsx",
    ])
  })

  it("sends nothing from the fast-track but one POST of /voice-notes/:id/fast-track, and only the shared wait's callers ask it: the shop and Clock's day (KP4, CLK9)", () => {
    expect(sendCalls(FAST_TRACK, read(FAST_TRACK))).toEqual(FAST_TRACK_SENDS)
    expect(read(FAST_TRACK)).toContain("/fast-track`")
    const callers = sourceFiles()
      .filter((f) => !isTestFile(f))
      .filter((f) =>
        /from "\.\/fast-track"|from "@\/lib\/home-link\/fast-track"/.test(
          read(f)
        )
      )
    expect(callers).toEqual([
      "lib/clock/day-hearing-home.ts",
      "lib/home-hearing/index.ts",
      "lib/shop-home/index.ts",
    ])
  })

  it("sends nothing from the read of a take's words but one GET of /voice-notes/:id/heard, and only Studio's idea answers, Rust Rounds' week, Studio's Spoken and the shop read it (IH1, RR13, W5, KP4)", () => {
    expect(sendCalls(HEARD_READ, read(HEARD_READ))).toEqual(HEARD_SENDS)
    expect(read(HEARD_READ)).toContain("/heard`")
    const readers = sourceFiles()
      .filter((f) => !isTestFile(f))
      .filter((f) =>
        /from "\.\/heard"|from "@\/lib\/home-link\/heard"/.test(read(f))
      )
    expect(readers).toEqual([
      "lib/idea-hearing/index.ts",
      "lib/shop-home/index.ts",
      "lib/studio-spoken/index.ts",
      "routes/_dashboard/_apk/rust-rounds.tsx",
    ])
  })

  it("sends nothing from the read of a day said but one GET of /voice-notes/:id/day, and only Clock's reading of a day said and its waits name it (CLK9)", () => {
    expect(sendCalls(DAY_READ, read(DAY_READ))).toEqual(DAY_SENDS)
    expect(read(DAY_READ)).toContain("/day`")
    const readers = sourceFiles()
      .filter((f) => !isTestFile(f))
      .filter((f) =>
        /from "\.\/day-heard"|from "@\/lib\/home-link\/day-heard"/.test(read(f))
      )
    expect(readers).toEqual([
      "lib/clock/day-hearing-home.ts",
      "lib/clock/heard-day.ts",
    ])
  })

  it("sends nothing from the routine's read but one GET of /routine/files or /korean/set and one PUT /routine/opened", () => {
    expect(sendCalls(ROUTINE_READ, read(ROUTINE_READ))).toEqual(ROUTINE_SENDS)
    expect(read(ROUTINE_READ).match(/path: "[^"]*"/g)).toEqual(ROUTINE_LISTS)
  })

  it("sends nothing from the read of which takes Drive has but its GETs of /voice-notes/on-drive, one per 100 waiting takes, and only the voice lane's run reads it (HF11)", () => {
    expect(sendCalls(ON_DRIVE_READ, read(ON_DRIVE_READ))).toEqual(
      ON_DRIVE_SENDS
    )
    expect(read(ON_DRIVE_READ)).toContain("/voice-notes/on-drive?ids=")
    const readers = sourceFiles()
      .filter((f) => !isTestFile(f))
      .filter((f) =>
        /from "\.\/on-drive"|from "@\/lib\/home-link\/on-drive"/.test(read(f))
      )
    expect(readers).toEqual(["lib/home-link/voice-run.ts"])
  })

  it("sends nothing from the set-aside marks but one bodiless PUT of /voice-notes/:id/set-aside per mark, and only the voice lane's run sends them (MIC2)", () => {
    expect(sendCalls(SET_ASIDE_SEND, read(SET_ASIDE_SEND))).toEqual(
      SET_ASIDE_SENDS
    )
    expect(read(SET_ASIDE_SEND)).toContain("/set-aside?")
    const senders = sourceFiles()
      .filter((f) => !isTestFile(f))
      .filter((f) =>
        /from "\.\/set-aside"|from "@\/lib\/home-link\/set-aside"/.test(read(f))
      )
    expect(senders).toEqual(["lib/home-link/voice-run.ts"])
  })

  it("still finds what it is meant to guard", () => {
    expect(
      nativeHttpUses(NATIVE_HTTP, read(NATIVE_HTTP)).length
    ).toBeGreaterThan(0)
    for (const caller of NATIVE_HTTP_CALLERS) {
      expect(valueImportsOf(caller, read(caller), isNativeHttp)).toHaveLength(1)
    }
    for (const caller of HOME_LINK_CALLERS) {
      expect(
        valueImportsOf(caller, read(caller), isHomeLink).length
      ).toBeGreaterThan(0)
    }
  })
})

describe("LA21: a socket to home opens from one runtime", () => {
  const sources = sourceFiles().filter((f) => !isTestFile(f))
  const read = (f: string): string => readFileSync(join(SRC, f), "utf8")
  const names = (f: string, name: string): boolean =>
    new RegExp(`\\b${name}\\b`).test(read(f))

  it("opens one only in the runtime, for Game day's feed and the watch, each wired from one place", () => {
    const outside = sources.filter((f) => f !== LIVE_SOCKET)
    expect(
      outside.filter((f) => f !== SOCKET_RUNTIME && names(f, "openLiveSocket"))
    ).toEqual([])
    expect(
      sources.filter(
        (f) =>
          f !== SOCKET_RUNTIME &&
          f !== "lib/home-link/live-pairing.ts" &&
          names(f, "livePairing")
      )
    ).toEqual([])
    expect(
      sources.filter((f) => names(f, "phoneSocket") && f !== SOCKET_RUNTIME)
    ).toEqual([LIVE_RUNTIME, MOVED_RUNTIME])
    expect(
      sources.filter(
        (f) => names(f, "createMoved") && !f.startsWith("test-support/")
      )
    ).toEqual([MOVED_RUNTIME])
    expect(
      sources.filter(
        (f) =>
          f !== LIVE_RUNTIME &&
          !LIVE_FEED_CALLERS.includes(f) &&
          names(f, "gameDayFeed")
      )
    ).toEqual([])
  })

  it("still finds what it is meant to guard", () => {
    expect(
      networkGlobalUses(LIVE_SOCKET, read(LIVE_SOCKET)).length
    ).toBeGreaterThan(0)
    expect(names(SOCKET_RUNTIME, "openLiveSocket")).toBe(true)
    expect(names(SOCKET_RUNTIME, "livePairing")).toBe(true)
    for (const caller of LIVE_FEED_CALLERS) {
      expect(names(caller, "gameDayFeed")).toBe(true)
    }
  })
})

describe("the checks themselves", () => {
  it("flags a data source with no PUBLIC_READ, in any call shape", () => {
    expect(
      dataSourcesWithoutPublicRead(
        "x.ts",
        'const a = createDataSource<string, unknown>(url, { mode: "static" })'
      )
    ).toHaveLength(1)
    expect(
      dataSourcesWithoutPublicRead(
        "x.ts",
        "const a = createDataSource(url, { fetchOptions: { ...PUBLIC_READ } })"
      )
    ).toEqual([])
  })

  it("flags a bare network global call and a construct, not a type or a string", () => {
    expect(
      networkGlobalUses(
        "x.ts",
        'void fetch("/a"); new WebSocket("ws://b"); new EventSource("/c")'
      )
    ).toHaveLength(3)
    expect(
      networkGlobalUses(
        "x.ts",
        'type F = typeof fetch; const s = "fetch("; // fetch("/x")'
      )
    ).toEqual([])
  })

  it("flags a transfer started from anywhere but its owner", () => {
    expect(
      transferCallProblems("lib/auth/session.ts", "void copyDeviceSessions()")
    ).toHaveLength(1)
    expect(
      transferCallProblems(
        "lib/tenant/sessions-transfer/index.ts",
        "await copyDeviceSessions()"
      )
    ).toEqual([])
    expect(
      transferCallProblems("x.ts", "const copy = copyDeviceSessions")
    ).toEqual([])
  })

  it("flags CapacitorHttp however it is reached, and a value import of the guarded modules", () => {
    expect(
      nativeHttpUses(
        "x.ts",
        'import { Capacitor } from "@capacitor/core"; Capacitor.Plugins.CapacitorHttp; Capacitor.Plugins["CapacitorHttp"]'
      )
    ).toHaveLength(2)
    expect(
      valueImportsOf(
        "x.ts",
        'import { homeLink } from "@/lib/home-link"; export { syncLessonsFrom } from "@/lib/home-link/sync"; void import("@/lib/home-link/runtime")',
        isHomeLink
      )
    ).toHaveLength(3)
    expect(
      valueImportsOf(
        "lib/device-backend/x.ts",
        'import { homeRequest } from "./native-http"; export * from "@/lib/device-backend/native-http/index.ts"; void import("./native-http/")',
        isNativeHttp
      )
    ).toHaveLength(3)
    expect(
      valueImportsOf(
        "lib/x.ts",
        'import { homeLink } from "./home-link"',
        isHomeLink
      )
    ).toHaveLength(1)
    expect(
      valueImportsOf(
        "x.ts",
        'import type { HomeCall } from "@/lib/device-backend/native-http"; import { type HomeAnswer } from "@/lib/device-backend/native-http"; import { x } from "@/lib/device-backend/native-http-other"',
        isNativeHttp
      )
    ).toEqual([])
  })

  it("finds every send, by name or as a member, with what it sends", () => {
    expect(
      sendCalls(
        "x.ts",
        'void send("GET", "/routine/files"); void link.send("PUT", path, body); void sender("GET", "/x")'
      )
    ).toEqual([
      ['"GET"', '"/routine/files"'],
      ['"PUT"', "path", "body"],
    ])
  })

  it("flags an oxlint-disable of the rule and nothing else", () => {
    expect(
      networkLintDisables(
        "x.ts",
        "// oxlint-disable-next-line no-restricted-globals\nfetch(x)"
      )
    ).toHaveLength(1)
    expect(
      networkLintDisables("x.ts", "// oxlint-disable-next-line no-console")
    ).toEqual([])
  })
})

describe("LA19 (MD5): only My data deletes a record on home", () => {
  const sources = sourceFiles().filter((f) => !isTestFile(f))
  const read = (f: string): string => readFileSync(join(SRC, f), "utf8")

  it("sends a DELETE to home from delete-note alone, a note's or a feed episode's step, but for an item of Korean's shelf", () => {
    const deleting = sources.filter(
      (f) => deleteRisks(f, read(f)).deletes.length > 0
    )
    expect([...deleting].sort()).toEqual([DELETE_SEND, REMOVAL_SEND].sort())
    // The shelf's: one item the owner removed by hand, and who may say so.
    expect(
      sendCalls(REMOVAL_SEND, read(REMOVAL_SEND)).filter(
        ([method]) => method === '"DELETE"'
      )
    ).toEqual([
      ['"DELETE"', "`/shelf/topik/${encodeURIComponent(removal.key)}`"],
    ])
    const isRemovals = (module: string): boolean =>
      module === "lib/home-link/shelf-removals"
    expect(
      sources.filter(
        (f) =>
          /\bnoteRemoved\b/.test(read(f)) &&
          valueImportsOf(f, read(f), isRemovals).length > 0
      )
    ).toEqual(["lib/shelf-home/index.ts"])
    // One call there makes a removal, in the shelf's `remove`.
    expect(
      read("lib/shelf-home/index.ts").match(/\bnoteRemoved\(/g)
    ).toHaveLength(1)
    expect(sendCalls(DELETE_SEND, read(DELETE_SEND))).toEqual(DELETE_SENDS)
    expect(read(DELETE_SEND)).toContain(
      "return `/feeds/${feed}/videos/${encodeURIComponent(key)}/${step}`"
    )
  })

  it("sends a method not written where it is sent only from the five callers that can't be a DELETE of a record", () => {
    expect(
      sources.filter((f) => deleteRisks(f, read(f)).variable.length > 0).sort()
    ).toEqual([...VARIABLE_METHOD_SENDS].sort())
    expect(
      deleteRisks("lib/jobs/home.ts", read("lib/jobs/home.ts")).variable
    ).toEqual([["filing.method", '"/jobs/notice"', "noticeBody(filing)"]])
    expect(read("lib/home-link/sessions.ts")).toContain(
      'if (method !== "GET" && method !== "POST" && method !== "PATCH")'
    )
    expect(read("lib/home-link/shelf.ts")).toContain('method: "GET" | "PUT",')
    expect(deleteRisks(IDEA_READS, read(IDEA_READS)).variable).toEqual([
      ['ask.listed ? "PUT" : "DELETE"', "path"],
    ])
    expect(read(IDEA_READS)).toContain(
      "return `/idea-lists/${ask.list}/${encodeURIComponent(ask.name)}`"
    )
  })

  it("names a DELETE beside a voice-notes, call videos or feeds path nowhere but delete-note", () => {
    // The home-owned kinds' table (HS1, #4050) names every route home
    // serves, these among them, as data: it imports types alone and sends
    // nothing.
    const table = "lib/home-link/kinds.ts"
    expect(read(table)).not.toMatch(/^import (?!type )/m)
    expect(
      sources
        .filter((f) => f !== table)
        .filter((f) => namesRecordDelete(f, read(f)))
    ).toEqual([DELETE_SEND])
  })

  it("is imported by My data alone, which hands each delete runtime its one port", () => {
    const isDelete = (module: string): boolean =>
      module === "lib/home-link/delete-note"
    expect(
      sources.filter((f) => valueImportsOf(f, read(f), isDelete).length > 0)
    ).toEqual([DELETE_WIRING])
    const wiring = read(DELETE_WIRING)
    expect(wiring.match(/\bdeleteNotes\b/g)).toHaveLength(2)
    expect(wiring).toMatch(/createDeleting\(\{\s*deleteNotes,/)
    expect(wiring.match(/\bdeleteCallStep\b/g)).toHaveLength(2)
    expect(wiring).toMatch(/createCallDeleting\(\{\s*deleteCallStep,/)
    // Each runtime calls its port once, in its run.
    expect(read(DELETE_RUNTIME).match(/ports\.deleteNotes\(/g)).toHaveLength(1)
    expect(
      read(CALL_DELETE_RUNTIME).match(/ports\.deleteCallStep\(/g)
    ).toHaveLength(1)
    expect(
      sources
        .filter((f) => f !== DELETE_RUNTIME)
        .filter((f) => /\.deleteNotes\(/.test(read(f)))
    ).toEqual([])
    expect(
      sources
        .filter((f) => f !== CALL_DELETE_RUNTIME)
        .filter((f) => /\.deleteCallStep\(/.test(read(f)))
    ).toEqual([])
  })

  it("flags a second sender, a variable method and a hidden record delete", () => {
    expect(
      deleteRisks("x.ts", 'void send("DELETE", `/voice-notes/${id}`)').deletes
    ).toHaveLength(1)
    expect(
      deleteRisks("x.ts", "void send(how, path); void homeLink().send(run)")
        .variable
    ).toEqual([["how", "path"]])
    expect(
      deleteRisks("x.ts", "void send(`${how}`, path)").variable
    ).toHaveLength(1)
    expect(
      namesRecordDelete(
        "x.ts",
        'void request(`/voice-notes/${id}`, { method: "DELETE" })'
      )
    ).toBe(true)
    expect(
      namesRecordDelete(
        "x.ts",
        '// "DELETE" /voice-notes/x\nvoid get("/voice-notes/kept")'
      )
    ).toBe(false)
    expect(
      namesRecordDelete(
        "x.ts",
        'void request(`/call/videos/${from}/rest`, { method: "DELETE" })'
      )
    ).toBe(true)
    expect(
      namesRecordDelete(
        "x.ts",
        'void request(`/feeds/${feed}/videos/${key}/rest`, { method: "DELETE" })'
      )
    ).toBe(true)
  })
})

describe("LA13: what copies a voice note for home", () => {
  /** Each non-test file whose text matches `pattern`. */
  const using = (pattern: RegExp): Array<string> =>
    sourceFiles()
      .filter((f) => !isTestFile(f))
      .filter((f) => pattern.test(readFileSync(join(SRC, f), "utf8")))
      .sort()

  it("reaches the copies' store only from the voice lane, and copies only in voice-copy", () => {
    expect(using(/from "@\/lib\/voice-home"/)).toEqual([
      // Reads what home holds, and copies and sends nothing (OHS1).
      "lib/home-link/home-sound.ts",
      // Counts what waits, for the phone's report (#4345).
      "lib/home-link/running-counts.ts",
      // Reads what home has no sound for, before it is asked for one (VO5).
      "lib/home-link/still-on-home.ts",
      "lib/home-link/voice-copy.ts",
      "lib/home-link/voice-held.ts",
      "lib/home-link/voice-let-go.ts",
      "lib/home-link/voice-marks-owed.ts",
      "lib/home-link/voice-run.ts",
      "lib/home-link/voice-watch.ts",
      "lib/home-link/voice.ts",
    ])
    expect(
      using(/\.copy\(/).filter((f) => f.startsWith("lib/home-link/"))
    ).toEqual(["lib/home-link/voice-copy.ts"])
  })

  it("starts the watch only from the lane's hook, and reads scene notes for home only there", () => {
    expect(using(/watchVoiceNotes\(/)).toEqual([
      "lib/home-link/voice-watch.ts",
      "lib/home-link/voice.ts",
    ])
    // `\s*`: a call chain prettier breaks still reads them.
    expect(using(/sceneNotes\s*\./)).toEqual([
      "lib/home-link/voice-candidates.ts",
      "lib/home-link/voice-let-go.ts",
    ])
  })

  // The split of voice-copy (C1660) exported what was private to it. Each
  // name is pinned to every non-test file whose text holds it at all, its
  // definer and comments included, so a re-export, a namespace import, a
  // dynamic import or a new path to it shows up as a new file here (LA13).
  it.each([
    [
      "copySoon",
      [
        "lib/home-link/voice-copy.ts",
        "lib/home-link/voice-run.ts",
        "lib/home-link/voice-watch.ts",
      ],
    ],
    [
      "copyRunning",
      ["lib/home-link/voice-copy.ts", "lib/home-link/voice-run.ts"],
    ],
    [
      "readStores",
      ["lib/home-link/voice-candidates.ts", "lib/home-link/voice-copy.ts"],
    ],
    [
      "oweMarks",
      [
        "lib/home-link/voice-copy.ts",
        "lib/home-link/voice-let-go.ts",
        "lib/home-link/voice-marks-owed.ts",
        "lib/voice-marks/index.ts",
      ],
    ],
    [
      "settleMarks",
      [
        "lib/home-link/voice-copy.ts",
        "lib/home-link/voice-marks-owed.ts",
        "lib/voice-home/model.ts",
      ],
    ],
    [
      "marksSendable",
      ["lib/home-link/voice-marks-owed.ts", "lib/home-link/voice-run.ts"],
    ],
    [
      "letGoHeld",
      [
        "lib/home-link/drain.ts",
        "lib/home-link/practice.ts",
        "lib/home-link/voice-let-go.ts",
        "lib/home-link/voice-watch.ts",
      ],
    ],
  ])("names %s only where the voice lane does today", (name, files) => {
    expect(using(new RegExp(String.raw`\b${name}\b`))).toEqual(files)
  })

  it("keeps which notes the stores list as set aside inside the marks owed", () => {
    expect(
      readFileSync(join(SRC, "lib/home-link/voice-marks-owed.ts"), "utf8")
    ).not.toMatch(/export function standingsRead/)
    expect(using(/\bstandingsRead\b/)).toEqual([
      "lib/home-link/voice-marks-owed.ts",
    ])
  })
})
