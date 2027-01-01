/**
 * Practice's pipelines: study sessions and their ways in, Bites, TOPIK, Rust
 * Rounds, LeetType and Hangul Honeycomb. Each affordance is read off the
 * screen that offers it; the comment above each names where.
 */
import type { Choice, Pipeline } from "@engagement/lib/registry"

/**
 * Where a read-aloud set can be left: the set machine's phases
 * (`packages/ui/topik/src/lib/topik/read-aloud/set-machine`), in the
 * owner's words, as `read-aloud/set-places` maps each phase to one (CLK14).
 * `paused` is not a place: a pause is not a stop, so it stays in the place
 * it paused. A sitting that ran its time is the set's own end, `time-up`.
 */
const READ_ALOUD_PLACES: ReadonlyArray<Choice> = [
  { id: "letters", name: "Reading the letters" },
  { id: "your-turn", name: "Your turn to say it" },
  { id: "listening", name: "Listening to it said" },
  { id: "echo", name: "Saying it back" },
  { id: "meaning", name: "Its meaning" },
  { id: "summary", name: "The set's summary" },
  { id: "time-up", name: "The sitting's time up" },
]

/**
 * A read-aloud set as a flow (CLK14), read as every flow is: by where a
 * sitting leaves it for another screen. Leaving on the set's summary, or
 * once the sitting's time is up, is finishing; leaving while it is said,
 * said back or its meaning shows is leaving after an exercise; leaving on
 * its letters or one's own turn, before hearing it, is leaving part-way.
 */
const READ_ALOUD_FLOW = {
  finishedAt: ["summary", "time-up"],
  exercisedAt: ["listening", "echo", "meaning"],
  partWayAt: ["letters", "your-turn"],
} as const

/**
 * A Rust Rounds card as a flow (CLK14): leaving it once something was said
 * on it is leaving after its exercise, and leaving while only reading it is
 * leaving part-way. Nothing is finishing: Rust Rounds has no finished state
 * (#2235), and Next always has a card.
 */
const CARD_FLOW = {
  finishedAt: [],
  exercisedAt: ["say-it"],
  partWayAt: ["read"],
} as const

/** The session player's routes, where an activity is offered and played. */
const SESSION_ROUTES = ["/app", "/sessions/new", "/sessions/$sessionId"]

/** lib/session-stop's REASONS, by the same ids. */
const STOP_REASONS: ReadonlyArray<Choice> = [
  { id: "break", name: "Break’s over" },
  { id: "person", name: "Someone needs me" },
  { id: "call", name: "Call or message" },
  { id: "move", name: "On the move" },
  { id: "focus", name: "Can’t focus" },
  { id: "other", name: "Something else" },
]

/** Where a study session starts and picks up, before any one activity. */
const study: Pipeline = {
  id: "study",
  name: "Study sessions",
  wing: "practice",
  domain: "practice",
  opened: {
    kind: "not-measured",
    why: "Only Practice's home cards for it are counted; its own screen is not, when shown.",
  },
  affordances: [
    // Practice Home's study card: Start, or Another round once one is done.
    {
      id: "start",
      surface: "apk",
      name: "Start a session",
      routes: ["/practice", "/sessions/new"],
      offer: "listed",
      emits: ["offered", "taken", "passed-over"],
      touches: false,
    },
    // The same card's Resume, or Pick up after a stop.
    {
      id: "resume",
      surface: "apk",
      name: "Resume the open session",
      routes: ["/practice", "/sessions/$sessionId"],
      offer: "listed",
      emits: ["offered", "taken", "passed-over"],
      touches: false,
    },
    // The Study tab: every session, any one opened again.
    {
      id: "session-list",
      surface: "apk",
      name: "Your sessions",
      routes: ["/sessions"],
      offer: "listed",
      emits: ["offered", "taken", "passed-over"],
      touches: false,
    },
    // The reminder that a session is waiting (lib/study-nudge, native).
    {
      id: "reminder",
      surface: "apk",
      name: "A reminder that a session is waiting",
      routes: [],
      offer: "notified",
      emits: ["offered", "taken", "passed-over"],
      touches: false,
    },
    // Why a session stopped short, on Home and in the player
    // (lib/session-stop's REASONS).
    {
      id: "stop-reason",
      surface: "apk",
      name: "Why you stopped",
      routes: ["/practice", "/sessions/$sessionId"],
      offer: "listed",
      emits: ["offered", "said", "passed-over"],
      touches: false,
      answers: STOP_REASONS,
    },
    // The web's Home and Sessions: a new session, through the composer.
    {
      id: "start",
      surface: "web",
      name: "Start a session",
      routes: ["/app", "/sessions", "/sessions/new"],
      offer: "listed",
      emits: ["offered", "taken", "passed-over"],
      touches: false,
    },
    // Home's Continue card: Resume the session left open.
    {
      id: "resume",
      surface: "web",
      name: "Resume the open session",
      routes: ["/app", "/sessions/$sessionId"],
      offer: "listed",
      emits: ["offered", "taken", "passed-over"],
      touches: false,
    },
    // Sessions, and Home's Recent sessions: any one opened again.
    {
      id: "session-list",
      surface: "web",
      name: "Your sessions",
      routes: ["/app", "/sessions"],
      offer: "listed",
      emits: ["offered", "taken", "passed-over"],
      touches: false,
    },
    // The browser's reminder (lib/study-nudge, service worker).
    {
      id: "reminder",
      surface: "web",
      name: "A reminder that a session is waiting",
      routes: [],
      offer: "notified",
      emits: ["offered", "taken", "passed-over"],
      touches: false,
    },
    {
      id: "stop-reason",
      surface: "web",
      name: "Why you stopped",
      routes: ["/sessions/$sessionId"],
      offer: "listed",
      emits: ["offered", "said", "passed-over"],
      touches: false,
      answers: STOP_REASONS,
    },
  ],
}

/**
 * Spoken notes: what the owner says about what is on a screen, from the
 * phone's menu (#4724). The words stay in the note; only that one was begun
 * goes here. Its id is from when it was the Bites page.
 */
const bites: Pipeline = {
  id: "bites",
  name: "Spoken notes",
  wing: "practice",
  domain: "reflection",
  opened: {
    kind: "not-measured",
    why: "It is on every page of the phone, so nothing opens it: only that a note was begun is counted.",
  },
  affordances: [
    // Speak, the last tab of the phone's menu: on every page, so on none.
    {
      id: "note",
      surface: "apk",
      name: "A note on what's on the screen",
      routes: [],
      offer: null,
      emits: ["taken"],
      touches: true,
    },
    // "Not today? Say why", beside the study card, until Speak was there.
    {
      id: "say-why",
      surface: "apk",
      name: "Not today? Say why",
      routes: ["/practice"],
      offer: "listed",
      emits: ["offered", "taken", "passed-over"],
      touches: true,
      retired: true,
    },
    // The Bites page's own, until it went.
    {
      id: "bite",
      surface: "apk",
      name: "A bite about studying",
      routes: [],
      offer: "listed",
      emits: ["offered", "taken", "passed-over"],
      touches: true,
      retired: true,
    },
  ],
}

/**
 * TOPIK: on the phone the handheld lesson (`HandheldLesson`, inside the
 * player), on the desktop the conversation and its quiz (`DesktopSession`).
 */
const topik: Pipeline = {
  id: "topik",
  name: "TOPIK",
  wing: "practice",
  domain: "korean",
  opened: {
    kind: "not-measured",
    why: "A lesson counts what it lists, which can be nothing; nothing is counted each time it is shown.",
  },
  affordances: [
    // One way into TOPIK, from wherever it was reached (RD3b, C2390): its
    // read-aloud sets' `taken` and `left` carry the entry's id.
    {
      id: "practice-entry",
      surface: "apk",
      name: "A way into TOPIK",
      routes: ["/practice", "/sessions/$sessionId"],
      offer: null,
      emits: ["entered"],
      touches: false,
    },
    // Practice Home's Next lesson.
    {
      id: "next-lesson",
      surface: "apk",
      name: "Next lesson",
      routes: ["/practice", "/sessions/$sessionId"],
      offer: "listed",
      emits: ["offered", "taken", "passed-over"],
      touches: true,
    },
    // Practice Home's Pick a portion, and the lesson's own: "What are you
    // hungry for?"
    {
      id: "hungry",
      surface: "apk",
      name: "What are you hungry for?",
      routes: ["/practice", "/sessions/$sessionId"],
      offer: "listed",
      emits: ["offered", "taken", "passed-over"],
      touches: false,
    },
    // The one thing that menu serves for the size asked (core/portion).
    {
      id: "portion",
      surface: "apk",
      name: "A portion served",
      routes: ["/sessions/$sessionId"],
      offer: "served",
      emits: ["offered", "taken", "passed-over"],
      touches: true,
    },
    // "From the routine": a scene's read-aloud set.
    {
      id: "routine-read-aloud",
      surface: "apk",
      name: "A routine scene, read aloud",
      routes: ["/sessions/$sessionId"],
      offer: "listed",
      emits: ["offered", "taken", "passed-over", "left"],
      touches: true,
      places: READ_ALOUD_PLACES,
      flow: READ_ALOUD_FLOW,
    },
    // "From the routine": the same scene's grammar lens set. Its session
    // (`lens-session`) runs no set machine, so none of these places fires
    // for it yet and it declares no flow; the scene read aloud after it is
    // told in its read-aloud set's places (CLK14).
    {
      id: "routine-lens",
      surface: "apk",
      name: "A routine scene, through the grammar lens",
      routes: ["/sessions/$sessionId"],
      offer: "listed",
      emits: ["offered", "taken", "passed-over", "left"],
      touches: true,
      places: READ_ALOUD_PLACES,
    },
    // "From the routine": a drama.
    {
      id: "routine-drama",
      surface: "apk",
      name: "A drama from the routine",
      routes: ["/sessions/$sessionId"],
      offer: "listed",
      emits: ["offered", "taken", "passed-over"],
      touches: true,
    },
    // "Ready for you": a word set added and not opened yet.
    {
      id: "ready-set",
      surface: "apk",
      name: "A word set ready for you",
      routes: ["/sessions/$sessionId"],
      offer: "listed",
      emits: ["offered", "taken", "passed-over", "left"],
      touches: true,
      places: READ_ALOUD_PLACES,
      flow: READ_ALOUD_FLOW,
    },
    // "Start from a drama": the dramas home serves (adapter/tree-feed).
    {
      id: "served-drama",
      surface: "apk",
      name: "A drama from home",
      routes: ["/sessions/$sessionId"],
      offer: "listed",
      emits: ["offered", "taken", "passed-over"],
      touches: true,
    },
    // A drama asked of a model and pasted back (GenerateLesson's steps).
    {
      id: "paste-drama",
      surface: "apk",
      name: "Make a drama with a model",
      routes: ["/sessions/$sessionId"],
      offer: "listed",
      emits: ["offered", "taken", "passed-over", "left"],
      touches: true,
      places: [
        { id: "copy-prompt", name: "Copying the prompt" },
        { id: "paste-reply", name: "Pasting its reply" },
      ],
    },
    {
      id: "kept-drama",
      surface: "apk",
      name: "A drama you kept",
      routes: ["/sessions/$sessionId"],
      offer: "listed",
      emits: ["offered", "taken", "passed-over"],
      touches: true,
    },
    // Asking about a scene (AskScene).
    {
      id: "ask-scene",
      surface: "apk",
      name: "Ask about a scene",
      routes: ["/sessions/$sessionId"],
      offer: "listed",
      emits: ["offered", "taken", "passed-over"],
      touches: true,
    },
    // "About the sentences", at the end of a read-aloud sitting
    // (read-aloud/feedback's two answers).
    {
      id: "sentence-feedback",
      surface: "apk",
      name: "About the sentences",
      routes: ["/sessions/$sessionId"],
      offer: "listed",
      emits: ["offered", "said", "passed-over"],
      touches: false,
      answers: [
        { id: "too-easy", name: "Too easy" },
        { id: "too-many-repeats", name: "Too many repeats" },
      ],
    },
    // The desktop: a conversation, offered on Home's launcher and the
    // composer's picker, played and then quizzed.
    {
      id: "conversation",
      surface: "web",
      name: "A conversation to study",
      routes: SESSION_ROUTES,
      offer: "listed",
      emits: ["offered", "taken", "passed-over", "left"],
      touches: true,
      places: [
        { id: "conversation", name: "The conversation" },
        { id: "quiz", name: "Its quiz" },
      ],
    },
    // The desktop's guided chat beside it.
    {
      id: "chat",
      surface: "web",
      name: "Ask the guide",
      routes: ["/sessions/$sessionId"],
      offer: "listed",
      emits: ["offered", "taken", "passed-over"],
      touches: true,
    },
  ],
}

/** Rust Rounds on the phone (`packages/ui/rust-rounds`, #2235). */
const rustRounds: Pipeline = {
  id: "rust-rounds",
  name: "Rust Rounds",
  wing: "practice",
  domain: "rust",
  opened: { kind: "root", affordance: "screen" },
  affordances: [
    // Rust Rounds itself, on screen: its root, so every day it is opened
    // counts, a ticket opened or not (RR32, #4054). Real code in the week
    // is judged by these counts before and after it lands, never by feel.
    {
      id: "screen",
      surface: "apk",
      name: "Rust Rounds",
      routes: ["/rust-rounds"],
      offer: null,
      emits: ["taken", "left"],
      // Opening Rust Rounds is not doing anything in it: opened, not touched.
      touches: false,
      places: [{ id: "screen", name: "Rust Rounds" }],
    },
    // One way into Rust Rounds (RD3b, C2390): its cards' `taken` and `left`
    // carry the entry's id.
    {
      id: "practice-entry",
      surface: "apk",
      name: "A way into Rust Rounds",
      routes: ["/rust-rounds"],
      offer: null,
      emits: ["entered"],
      touches: false,
    },
    // Practice Home's card: Continue where you left off, or Start.
    {
      id: "home-card",
      surface: "apk",
      name: "Rust Rounds on Practice Home",
      routes: ["/practice"],
      offer: "listed",
      emits: ["offered", "taken", "passed-over"],
      touches: true,
    },
    // The menu's "Pick a concept", Mixed among them.
    {
      id: "concept",
      surface: "apk",
      name: "A concept on the menu",
      routes: ["/rust-rounds"],
      offer: "listed",
      emits: ["offered", "taken", "passed-over"],
      touches: true,
    },
    // The menu's Continue, back to the card on screen when it was left.
    {
      id: "continue",
      surface: "apk",
      name: "Continue where you left off",
      routes: ["/rust-rounds"],
      offer: "listed",
      emits: ["offered", "taken", "passed-over"],
      touches: true,
    },
    // "New from the tutor".
    {
      id: "from-the-tutor",
      surface: "apk",
      name: "New from the tutor",
      routes: ["/rust-rounds"],
      offer: "listed",
      emits: ["offered", "taken", "passed-over"],
      touches: true,
    },
    // "Notes to say again": a refine card.
    {
      id: "say-again",
      surface: "apk",
      name: "A note to say again",
      routes: ["/rust-rounds"],
      offer: "listed",
      emits: ["offered", "taken", "passed-over"],
      touches: true,
    },
    // A card: the program and what rustc did, from the start, and saying
    // what you make of it (TALK5). `rustc`, once the step after choosing,
    // is no longer a place of its own: it is part of reading the card.
    {
      id: "card",
      surface: "apk",
      name: "A card",
      routes: ["/rust-rounds"],
      offer: null,
      emits: ["taken", "left"],
      touches: true,
      places: [
        { id: "read", name: "Reading the program and what rustc did" },
        { id: "say-it", name: "Saying it" },
      ],
      flow: CARD_FLOW,
    },
    // A ticket of the week opened on its card, by its place in the week
    // (RR14; `rust-rounds`' `lib/week-play/opens`). No flow: its place says
    // only which ticket is on screen, not what was done there (C1758).
    {
      id: "week-ticket",
      surface: "apk",
      name: "A ticket of the week",
      routes: ["/rust-rounds"],
      offer: null,
      emits: ["taken", "left"],
      touches: true,
      places: [
        { id: "ticket-1", name: "The week's first ticket" },
        { id: "ticket-2", name: "Its second" },
        { id: "ticket-3", name: "Its third" },
        { id: "ticket-4", name: "Its fourth" },
      ],
    },
    // Paste an error from the desk, from any card (RR4c).
    {
      id: "desk-paste",
      surface: "apk",
      name: "Paste an error from your desk",
      routes: ["/rust-rounds"],
      offer: "listed",
      emits: ["offered", "taken", "passed-over"],
      touches: true,
    },
    {
      id: "tutor",
      surface: "apk",
      name: "The tutor",
      routes: ["/rust-rounds"],
      offer: "listed",
      emits: ["offered", "taken", "passed-over"],
      touches: true,
    },
  ],
}

/** Quickfire on the phone (`apps/www` `components/quickfire`, #4471). */
const quickfire: Pipeline = {
  id: "quickfire",
  name: "Quickfire",
  wing: "practice",
  domain: "practice",
  opened: { kind: "root", affordance: "screen" },
  affordances: [
    // Quickfire itself, on screen: its root, so every day it is opened counts.
    {
      id: "screen",
      surface: "apk",
      name: "Quickfire",
      routes: ["/quickfire"],
      offer: null,
      emits: ["taken", "left"],
      touches: false,
      places: [
        { id: "sets", name: "The week's sets" },
        { id: "cards", name: "A set's cards" },
      ],
    },
    // Practice Home's card, offered while the phone holds a set open now.
    {
      id: "home-card",
      surface: "apk",
      name: "Quickfire on Practice Home",
      routes: ["/practice"],
      offer: "listed",
      emits: ["offered", "taken", "passed-over"],
      touches: true,
    },
  ],
}

/**
 * LeetType: session files on the phone (under 768px wide), the typing game on
 * the desktop. Its own session log (`session-log/model.ts`, epic #1908) maps
 * onto these in ENG5: `placed` is offered, `reading opened` taken,
 * `reading skipped` passed over, `returned` a parked round taken.
 */
const leetype: Pipeline = {
  id: "leetype",
  name: "LeetType",
  wing: "practice",
  domain: "algorithms",
  opened: {
    kind: "not-measured",
    why: "A session is counted once a round is played; nothing is counted each time it is shown.",
  },
  affordances: [
    {
      id: "session-file",
      surface: "apk",
      name: "A session file",
      routes: SESSION_ROUTES.filter((r) => r !== "/app"),
      offer: "listed",
      emits: ["offered", "taken", "passed-over", "left"],
      touches: true,
      places: [
        { id: "round", name: "In a round" },
        { id: "reading", name: "In a reading" },
      ],
    },
    {
      id: "reading",
      surface: "apk",
      name: "A reading after a struggle",
      routes: ["/sessions/$sessionId"],
      offer: "listed",
      emits: ["offered", "taken", "passed-over"],
      touches: true,
    },
    {
      id: "pointer",
      surface: "apk",
      name: "A pointer after a solved round",
      routes: ["/sessions/$sessionId"],
      offer: "listed",
      emits: ["offered", "taken", "passed-over"],
      touches: true,
    },
    {
      id: "parked-round",
      surface: "apk",
      name: "A round you parked",
      routes: ["/sessions/$sessionId"],
      offer: "listed",
      emits: ["offered", "taken", "passed-over"],
      touches: true,
    },
    // The desktop's typing game, from the launcher or the composer.
    {
      id: "typing-game",
      surface: "web",
      name: "A typing round",
      routes: SESSION_ROUTES,
      offer: "listed",
      emits: ["offered", "taken", "passed-over"],
      touches: true,
    },
  ],
}

/** Hangul Honeycomb: the desktop web's alone (`lib/web-surface`'s panel). */
const honeycomb: Pipeline = {
  id: "honeycomb",
  name: "Hangul Honeycomb",
  wing: "practice",
  domain: "korean",
  opened: { kind: "not-measured", why: "Nothing of it is counted yet." },
  affordances: [
    {
      id: "game",
      surface: "web",
      name: "A game of Hangul Honeycomb",
      routes: SESSION_ROUTES,
      offer: "listed",
      emits: ["offered", "taken", "passed-over"],
      touches: true,
    },
  ],
}

export const PRACTICE: ReadonlyArray<Pipeline> = [
  study,
  bites,
  topik,
  rustRounds,
  quickfire,
  leetype,
  honeycomb,
]
