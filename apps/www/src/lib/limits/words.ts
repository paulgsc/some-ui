/**
 * Every limit a Settings page shows, in the person's terms, one table per
 * concern (paulgsc/some-ui#2121, SM2): what is kept, where it stands, and
 * what happens at the limit. Pure, so a test can hold every line to
 * `CLAUDE.md`'s "State in the person's terms"; `./index` pairs each row with
 * the store it counts and the bound in code it shows.
 */
import type { RoomPage, WayOut } from "@some-ui/shared"

import { CLOCK_FULL } from "@/lib/clock/words"

/**
 * What happens when one more comes at the limit: it isn't kept; the oldest
 * goes; the oldest home already holds goes to make room (and while home holds
 * none, the new one isn't kept); it goes home straight from where it was
 * made, kept nowhere else on the way; or it is forgotten after a time.
 */
export type AtLimit =
  | "refused"
  | "oldest-goes"
  | "makes-room"
  | "goes-straight"
  | "forgotten"

/**
 * What happens at a limit where something can be turned away: it is
 * refused, or makes room only with what home holds.
 */
type TurnsAway = Extract<AtLimit, "refused" | "makes-room">

/**
 * The key a limit that can turn something away carries (KEY1, #3977): the
 * page where room is made, or why nothing makes it.
 */
export type LimitKey = Extract<WayOut, { readonly kind: "open" | "none" }>

type LimitLines = {
  /** What is kept, as the person knows it. */
  readonly what: string
  /** Where it stands: the count kept now, and the limit, each already formatted. */
  readonly standing: (kept: string, limit: string) => string
  /** Where it stands when nothing is kept, for a limit with no count of its own. */
  readonly nothing?: (limit: string) => string
  /** What happens at the limit, said in full. */
  readonly then: string
}

/**
 * A limit's words. One that can turn something away carries its `key`, so a
 * new one doesn't compile without the step that makes room (KEY1).
 */
export type LimitWords = LimitLines &
  (
    | { readonly atLimit: TurnsAway; readonly key: LimitKey }
    | {
        readonly atLimit: Exclude<AtLimit, TurnsAway>
        readonly key?: never
      }
  )

const page = (to: RoomPage): LimitKey => ({ kind: "open", page: to })
const SEND_HOME = page("sendHome")

/** The short label beside each limit, by what happens at it. */
export const WHAT_HAPPENS: Readonly<Record<AtLimit, string>> = {
  refused: "Then refused",
  "oldest-goes": "Then the oldest goes",
  "makes-room": "Then the oldest one home has goes",
  "goes-straight": "Then it goes home straight",
  forgotten: "Then forgotten",
}

const kept = (count: string, limit: string): string =>
  `${count} of ${limit} kept`
/** Where a size stands: what is used of its limit. */
export const using = (count: string, limit: string): string =>
  `Using ${count} of ${limit}`

/** Where a store of recordings stands: only those home doesn't have count. */
const waiting = (count: string, limit: string): string =>
  `${count} of ${limit} waiting for home`

/** What a store of recordings does at its limit. */
const UNTIL_HOME =
  "Each leaves this phone once home has it, so only those home doesn't have count. Past the limit, a new one isn't kept, and the screen you record on says so."

/**
 * Why a row opens no page (#3976): said under it, so a row that names
 * something kept and can't take you there says so.
 */
export const NO_PAGE = {
  /** In a build without the phone's pages. */
  notHere: "Its page is in the app on the phone.",
  lensRecord:
    "No page lists these yet: each answer shows in its grammar lens session.",
  readings: "No page lists these: each opens from its ticket in Rust Rounds.",
  quickfireSets: "No page lists the past ones: Quickfire opens this week's.",
  practiceDays:
    "No page lists these yet: your reading-aloud totals count every day.",
  lastDrama:
    "No page shows it: the next drama prompt reads it, until it is forgotten.",
  shelfKorean:
    "No page lists it: keeping one more in a Korean lesson opens what you kept there, with Remove on each.",
  shelfKoreanSize:
    "Nothing makes room for a larger one. What's already kept stays.",
} as const

/** This phone: what it keeps itself (Settings → This phone). */
export const PHONE_LIMITS = {
  storage: {
    what: "Everything on this phone",
    standing: using,
    atLimit: "refused",
    key: page("phoneStorage"),
    then: "A save past it isn't kept, and the app offers to move the oldest finished session off this phone. A paired phone sends it home first.",
  },
  reflections: {
    what: "Reflections",
    standing: (count, limit) =>
      `${count} kept. Your newest ${limit} always stay`,
    atLimit: "makes-room",
    key: page("reflections"),
    then: "Your newest are always kept, and an older one stays until home has it. A new one is never turned away for lack of room.",
  },
  clock: {
    what: "What you told Clock, and its plans",
    standing: kept,
    atLimit: "refused",
    key: CLOCK_FULL.wayOut,
    then: "Past it, a new entry isn't kept, and nothing already kept goes. A paired phone sends each one home, which keeps it for good.",
  },
  reflectionVoice: {
    what: "Room for voice reflections",
    standing: using,
    atLimit: "refused",
    key: page("reflections"),
    then: "A voice reflection past it isn't kept.",
  },
  sharedMarks: {
    what: "Which reflections you shared",
    standing: (count, limit) => `${count} of ${limit} remembered`,
    atLimit: "oldest-goes",
    then: "When another is shared, the oldest share's note on its card goes. The reflection stays.",
  },
  sceneNotes: {
    what: "Scene notes said aloud",
    standing: waiting,
    atLimit: "refused",
    key: SEND_HOME,
    then: `${UNTIL_HOME} The next scene holds up to five.`,
  },
  lensTakes: {
    what: "Grammar lens takes",
    standing: waiting,
    atLimit: "refused",
    key: SEND_HOME,
    then: UNTIL_HOME,
  },
  hunchTakes: {
    what: "Things you said to the shop",
    standing: waiting,
    atLimit: "refused",
    key: SEND_HOME,
    then: UNTIL_HOME,
  },
  spoken: {
    what: "Notes you said from the menu",
    standing: waiting,
    atLimit: "refused",
    key: SEND_HOME,
    then: UNTIL_HOME,
  },
  quickfireTakes: {
    what: "Quickfire reasons",
    standing: waiting,
    atLimit: "refused",
    key: SEND_HOME,
    then: UNTIL_HOME,
  },
  dayTakes: {
    what: "Days you said for Clock",
    standing: waiting,
    atLimit: "refused",
    key: SEND_HOME,
    then: UNTIL_HOME,
  },
  lensRecord: {
    what: "Grammar lens answers, line by line",
    standing: kept,
    atLimit: "makes-room",
    key: SEND_HOME,
    then: "A new answer replaces the oldest that home already has. While home has none of them, the new one isn't kept.",
  },
  leetypeTakes: {
    what: "LeetType spoken answers",
    standing: waiting,
    atLimit: "refused",
    key: SEND_HOME,
    then: UNTIL_HOME,
  },
  leetypeNotes: {
    what: "What each LeetType answer answered",
    standing: kept,
    atLimit: "makes-room",
    key: SEND_HOME,
    then: "A new note replaces the oldest that home already has. While home has none of them, the new one isn't kept.",
  },
  ideaTakes: {
    what: "Answers to questions about an idea",
    standing: waiting,
    atLimit: "refused",
    key: SEND_HOME,
    then: UNTIL_HOME,
  },
  ideaBundleTakes: {
    what: "A new idea's answers",
    standing: waiting,
    atLimit: "refused",
    key: SEND_HOME,
    then: `${UNTIL_HOME} Answers waiting to be sent stay on this phone until you send the idea.`,
  },
  ideaRedoTakes: {
    what: "An idea's answers said again",
    standing: waiting,
    atLimit: "refused",
    key: SEND_HOME,
    then: UNTIL_HOME,
  },
  libraryTakes: {
    what: "Takes with no scene yet",
    standing: waiting,
    atLimit: "refused",
    key: SEND_HOME,
    then: UNTIL_HOME,
  },
  videoNotes: {
    what: "Notes on the video or audio you're on",
    standing: kept,
    atLimit: "refused",
    key: page("videoNotes"),
    then: "Another note isn't kept, and its screen says so. Loading another file starts over.",
  },
  videoNoteTakes: {
    what: "What you said on the video or audio you're on",
    standing: kept,
    atLimit: "refused",
    key: page("videoNotes"),
    then: "Another take isn't kept, and its screen says so. Loading another file starts over.",
  },
  wordSets: {
    what: "Word sets for reading aloud",
    standing: kept,
    atLimit: "makes-room",
    key: SEND_HOME,
    then: "A new one makes room by letting the oldest one home has the latest copy of leave this phone. Home has a copy of it, and your counts and the pace of its words stay on this phone. While home has the latest copy of too few, a new one isn't added.",
  },
  readings: {
    what: "Readings for Rust Rounds, week by week",
    standing: (count, limit) => `${count} of ${limit} weeks kept`,
    atLimit: "oldest-goes",
    then: "The oldest week's readings leave this phone, which opens only the week open now. They are still published.",
  },
  quickfireSets: {
    what: "Quickfire's cards, set by set",
    standing: (count, limit) => `${count} of ${limit} sets kept`,
    atLimit: "oldest-goes",
    then: "The oldest set leaves this phone, which opens only this week's. Home still has it. Your picks stay: at home, or here until they get there.",
  },
  practiceDays: {
    what: "Reading-aloud days, day by day",
    standing: (count, limit) => `${count} of ${limit} days kept`,
    atLimit: "oldest-goes",
    then: "The oldest day leaves the day-by-day list. Your totals still count it.",
  },
  lastDrama: {
    what: "Your last drama",
    standing: (age, limit) => `Played ${age} ago, kept for ${limit}`,
    nothing: (limit) =>
      `None kept now. One is kept for ${limit} after you play it.`,
    atLimit: "forgotten",
    then: "After that it is forgotten, and the next prompt leaves it out.",
  },
  shelfKorean: {
    what: "Korean kept to replay",
    standing: kept,
    atLimit: "refused",
    key: { kind: "none", why: NO_PAGE.shelfKorean },
    then: "Another isn't kept until you remove one. Keeping the same one again replaces it.",
  },
  shelfKoreanSize: {
    what: "The largest Korean thing kept to replay",
    standing: using,
    // Nothing adds up to it: each is held to it alone.
    nothing: (limit) => `Up to ${limit} each`,
    atLimit: "refused",
    key: { kind: "none", why: NO_PAGE.shelfKoreanSize },
    then: "A larger one isn't kept, here or on home.",
  },
  jobDigests: {
    what: "Job digests",
    standing: (count, limit) =>
      `${count} kept. Past ${limit}, the oldest ones go`,
    atLimit: "oldest-goes",
    then: "The oldest digest no pick still needs leaves this phone. Home keeps every one, and gives a phone new to it the newest 7.",
  },
  jobRuns: {
    what: "The morning runs' records",
    standing: kept,
    atLimit: "oldest-goes",
    then: "When home tells of a newer one, the oldest goes from this phone. Home keeps every one.",
  },
  jobVoice: {
    what: "Jobs voice notes",
    standing: using,
    atLimit: "refused",
    key: SEND_HOME,
    then: "A note past it isn't kept. Each one leaves this phone once home has it, which makes room.",
  },
} as const satisfies Readonly<Record<string, LimitWords>>

/** Home: what this phone sends there (Settings → Home). */
export const HOME_LIMITS = {
  voiceWaiting: {
    what: "Voice notes on their way home",
    standing: using,
    // Nothing is turned away past it (#3980), so no key: nothing to lift.
    atLimit: "goes-straight",
    then: "Past it, a note isn't copied here: it goes home straight from the screen it was recorded on, and is kept there as before.",
  },
} as const satisfies Readonly<Record<string, LimitWords>>

/** How it's running: the phone's own record of how things went. */
export const STATUS_LIMITS = {
  failureLog: {
    what: "What went wrong lately",
    standing: kept,
    atLimit: "oldest-goes",
    then: "When another problem is written down, the oldest goes.",
  },
  appEvents: {
    what: "How things went, waiting to tell home",
    standing: (count, limit) => `${count} of ${limit} waiting`,
    atLimit: "refused",
    key: SEND_HOME,
    then: "Past it, a new one isn't kept until home has some of those waiting. None waiting goes before home has it.",
  },
} as const satisfies Readonly<Record<string, LimitWords>>

export const LIMITS_WORDS = {
  title: "Limits",
  lead: "What each part of the app keeps, where it stands now, and what happens at the limit.",
  counting: "Counting…",
  /** What a pull reads again, for its "Couldn't check … just now". */
  pull: "what this phone keeps",
  unread: "Couldn't count this just now.",
  days: (n: number): string => (n === 1 ? "1 day" : `${String(n)} days`),
  /** An age under a day, not "0 days". */
  underADay: "less than a day",
} as const
