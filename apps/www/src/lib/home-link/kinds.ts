/**
 * Every kind of record the phone sends home, declared once (HOME-STATE,
 * #4050, HS1): home is the store of each, and the phone keeps a cache of
 * home's state and what it has not sent yet, never a state of its own that
 * home only receives (the owner, 2026-12-19: "We somehow managed to create a
 * client-side state machine when the state is server-side").
 *
 * Each kind names the routes it writes, how the phone reads home's copy
 * back (`HomeRead`), whether it is a log (a grow-only set by id) or a doc
 * (home's version, any edit not sent yet laid over it), and what of it
 * stays with the phone that made it. `NOT_KINDS` names every other write
 * route home serves, with why it is no record the phone reads back.
 *
 * `pnpm check:home-kinds` (`packages/eslint/src/home-kinds.ts`) holds the
 * table to home's routes (`packages/contract-harness/routes.server.json`):
 * every write route is one kind's or named in `NOT_KINDS`, every route
 * named is one home serves, every read is a `GET`, and every module named
 * as a reader exists. A kind read back by no reader yet says which story of
 * #4050 reads it (`later`); its list is the family's debt. One no phone
 * screen shows is read by none (`none`), with why: a copy nobody opens is
 * not kept (C2850).
 *
 * The contract every kind keeps (C2532):
 *
 * - **A log is never deleted from.** A record of a log is kept for good on
 *   home, so the copies merge as a grow-only set by id. A
 *   kind whose records can be deleted, let go or moved on home (My data's
 *   delete, Let go, Takes' stations) is a doc: home's answer is its state,
 *   and a record home no longer holds is gone from the view, never brought
 *   back from another phone's copy or outbox. The check fails a log with a
 *   `DELETE` route.
 * - **An outbox never lets go of what it hasn't sent.** The phone's own
 *   store of a kind is its outbox: at a cap it refuses a new record and
 *   says so (as Clock's does, C1752), and never evicts one home doesn't
 *   hold yet. A cache beside it (home's copy, a digest, a window of reads)
 *   may let go of what home holds.
 * - **A recording leaves the phone once home holds it** (the owner, #4276:
 *   "It's on home, so we can let it go", C2920): its audio, for every kind,
 *   by the one rule of `./voice-let-go` (LG1). The small records beside it
 *   follow kind by kind.
 *
 * Pure data: the check reads it with Node's type stripping, so it imports
 * nothing.
 */

/** A route as home's route table names it: a method and a path. */
export type HomeRoute =
  `${"GET" | "PUT" | "POST" | "PATCH" | "DELETE"} /${string}`

/** The stories of #4050 that read a kind back. */
type HomeStateStory = "HS3" | "HS5"

/** How the phone reads home's copy of a kind back. */
type HomeRead =
  /** Kept on the phone beside its own, only what it lacks (`./home-copy`), and read where `at` names. */
  | { readonly by: "copy"; readonly route: HomeRoute; readonly at: string }
  /** Read in the lane's own exchange and merged into the phone's record. */
  | { readonly by: "exchange"; readonly route: HomeRoute; readonly at: string }
  /** Read each time the screen that shows it opens, which shows home's. */
  | { readonly by: "screen"; readonly route: HomeRoute; readonly at: string }
  /** Not read back yet: the story of #4050 that will, the route it can read (null: home serves none yet), and what a second phone misses until then. */
  | {
      readonly by: "later"
      readonly story: HomeStateStory
      readonly route: HomeRoute | null
      readonly gap: string
    }
  /** Never read back: no phone screen shows it, and why; the route home serves it by, if any (C2850). */
  | {
      readonly by: "none"
      readonly route: HomeRoute | null
      readonly why: string
    }

export type HomeKind = {
  /** A log is a grow-only set by id, never deleted from; a doc is home's version with what waits laid over it. */
  readonly shape: "log" | "doc"
  readonly writes: ReadonlyArray<HomeRoute>
  readonly read: HomeRead
  /** What of it another phone does not take as its own, and why; null when all of it does. */
  readonly stays: string | null
}

export const HOME_KINDS = {
  clock: {
    shape: "log",
    writes: ["PUT /clock/records/:id"],
    read: {
      by: "copy",
      route: "GET /clock/records",
      at: "apps/www/src/lib/clock/home-records.ts",
    },
    stays:
      "A stretch a phone sensed of its own place, its link to home (C2533): a phone left at home says nothing of where the owner is. The car's Bluetooth crosses: it senses the owner.",
  },
  jobs: {
    shape: "log",
    writes: ["PUT /jobs/events/:id"],
    read: {
      by: "exchange",
      route: "GET /jobs",
      at: "apps/www/src/lib/jobs/home.ts",
      // The whole record each exchange until home reads from a cursor (HS6).
    },
    stays:
      "A share another phone made vouches for nothing here (`home.unvouched`): it counts events by their place in that phone's log, not this one's.",
  },
  aph: {
    shape: "doc",
    writes: ["PUT /aph/entries/:id", "PUT /aph/settings"],
    read: {
      by: "exchange",
      route: "GET /aph",
      at: "packages/ui/aph/src/lib/sync.ts",
    },
    stays: null,
  },
  ideas: {
    shape: "doc",
    writes: [
      "PUT /ideas/:id",
      "PUT /ideas/:id/furnishing",
      "PUT /ideas/:id/set-aside",
    ],
    read: {
      by: "screen",
      route: "GET /ideas",
      at: "apps/www/src/lib/home-link/idea-reads.ts",
    },
    stays: null,
  },
  ideaLists: {
    shape: "doc",
    writes: [
      "PUT /idea-lists/keywords/:name",
      "DELETE /idea-lists/keywords/:name",
      "PUT /idea-lists/topics/:name",
      "DELETE /idea-lists/topics/:name",
    ],
    read: {
      by: "screen",
      route: "GET /idea-lists",
      at: "apps/www/src/lib/home-link/idea-reads.ts",
    },
    stays: null,
  },
  episodeNotes: {
    shape: "log",
    writes: ["PUT /feeds/:feed/notes/:id"],
    read: {
      by: "screen",
      route: "GET /feeds/:feed/notes",
      at: "apps/www/src/lib/home-link/episode-notes-read.ts",
    },
    stays: null,
  },
  feedVideos: {
    shape: "doc",
    writes: [
      "POST /feeds/:feed/videos/:key/produce",
      "PUT /feeds/:feed/videos/:key/link",
      "DELETE /feeds/:feed/videos/:key/rest",
      "DELETE /feeds/:feed/videos/:key/video",
    ],
    read: {
      by: "screen",
      route: "GET /feeds/:feed/videos",
      at: "apps/www/src/lib/home-link/call-videos.ts",
    },
    stays: null,
  },
  conversations: {
    shape: "log",
    writes: ["POST /conversations/:id/events"],
    read: {
      by: "screen",
      route: "GET /conversations/:id",
      at: "apps/www/src/lib/home-link/preview-reads.ts",
    },
    stays: null,
  },
  voiceNotes: {
    shape: "doc",
    writes: [
      "PUT /voice-notes/:id",
      "PUT /voice-notes/:id/set-aside",
      "DELETE /voice-notes/:id",
      "POST /voice-notes/:id/attention",
      "POST /voice-notes/:id/fast-track",
      "POST /voice-notes/:id/station",
    ],
    read: {
      by: "screen",
      route: "GET /voice-notes/takes",
      at: "apps/www/src/lib/home-link/takes-read.ts",
    },
    stays: null,
  },
  studioVideos: {
    shape: "doc",
    writes: ["PUT /studio/videos/:video/queued/:rev"],
    read: {
      by: "exchange",
      route: "GET /studio/videos",
      at: "apps/www/src/lib/home-link/videos.ts",
    },
    stays: null,
  },
  appEvents: {
    shape: "log",
    writes: ["PUT /app-events/:id"],
    read: {
      by: "screen",
      route: "GET /app-events/lefts",
      at: "apps/www/src/lib/home-link/app-event-lefts.ts",
    },
    stays: null,
  },
  rustRounds: {
    shape: "log",
    writes: ["PUT /rust-rounds/:id"],
    read: {
      by: "exchange",
      route: "GET /rust-rounds",
      at: "packages/ui/rust-rounds/src/lib/home/index.ts",
    },
    stays: null,
  },
  workSpans: {
    shape: "log",
    writes: ["POST /rust-work-spans/start", "POST /rust-work-spans/close"],
    read: {
      by: "exchange",
      route: "GET /rust-work-spans",
      at: "packages/ui/rust-rounds/src/lib/work-tracker/home.ts",
    },
    stays: null,
  },
  rustWeekSends: {
    shape: "doc",
    writes: ["PUT /rust-weeks/:id/sent"],
    read: {
      by: "exchange",
      route: "GET /rust-weeks/:id/record",
      at: "apps/www/src/lib/home-link/rust-kept.ts",
    },
    stays: null,
  },
  interviewWeekSends: {
    shape: "doc",
    writes: ["PUT /interview-weeks/:id/sent"],
    read: {
      by: "exchange",
      route: "GET /interview-weeks/:id/record",
      at: "apps/www/src/lib/home-link/interview.ts",
    },
    stays: null,
  },
  practiceSessions: {
    shape: "doc",
    writes: [
      "POST /sessions",
      "POST /sessions/:id/duplicate",
      "PATCH /sessions/:id",
      "PATCH /sessions/status",
      "DELETE /sessions",
      "DELETE /sessions/:id",
    ],
    read: {
      by: "copy",
      route: "GET /sessions",
      at: "apps/www/src/lib/study-sessions/home.ts",
    },
    stays:
      "A session not finished yet (C2840): it stays with the phone it runs on until it is, so no two phones work on the same one, but two set up from one backup.",
  },
  shelf: {
    shape: "doc",
    writes: ["PUT /shelf/:activity/:key", "DELETE /shelf/:activity/:key"],
    read: {
      by: "later",
      story: "HS3",
      route: "GET /shelf/:activity",
      gap: "What another phone kept to study again.",
    },
    stays: null,
  },
  korean: {
    shape: "doc",
    writes: ["PUT /korean/:kind/:key", "DELETE /korean/:kind/:key"],
    read: {
      by: "later",
      story: "HS3",
      route: "GET /korean/:kind",
      gap: "Korean's word sets, paces, tallies and lens entries kept on another phone (KH4, #2104).",
    },
    stays: null,
  },
  leetype: {
    shape: "log",
    writes: ["PUT /leetype/sessions/:session/events/:id"],
    read: {
      by: "copy",
      route: "GET /leetype/sessions",
      at: "apps/www/src/lib/home-link/leetype-copy.ts",
    },
    stays: null,
  },
  studioSittings: {
    shape: "log",
    writes: ["PUT /studio/sittings/:sitting/events/:id"],
    read: {
      by: "none",
      route: "GET /studio/sittings",
      why: "Time spent counts the sittings of a video kept on this phone, and a video doesn't cross phones: a sitting on another phone's video has no page here.",
    },
    stays: null,
  },
  studioFriction: {
    shape: "log",
    writes: ["PUT /studio/friction/:id"],
    read: {
      by: "none",
      route: "GET /studio/friction",
      why: "No screen shows how a sitting went: Studio asks once as it closes, and the answer is for home.",
    },
    stays: null,
  },
  roundLog: {
    shape: "log",
    writes: ["PUT /rust-round-log/sessions/:id"],
    read: {
      by: "copy",
      route: "GET /rust-round-log/sessions",
      at: "apps/www/src/lib/home-link/round-log-copy.ts",
    },
    stays: null,
  },
  reflections: {
    shape: "log",
    writes: ["PUT /routine/reflections/:id"],
    read: {
      by: "later",
      story: "HS5",
      route: null,
      gap: "Reflections said on another phone.",
    },
    stays: null,
  },
  prompts: {
    shape: "log",
    writes: ["PUT /routine/prompts/:stamp"],
    read: {
      by: "later",
      story: "HS5",
      route: null,
      gap: "Asks for the routine made on another phone, and its replies to thoughts said there.",
    },
    stays: null,
  },
  routineOpened: {
    shape: "doc",
    writes: ["PUT /routine/opened"],
    read: {
      by: "later",
      story: "HS5",
      route: null,
      gap: "Which of the routine's lessons another phone opened.",
    },
    stays: null,
  },
  studyNotes: {
    shape: "log",
    writes: ["PUT /study-notes/:kind/:id"],
    read: {
      by: "later",
      story: "HS5",
      route: null,
      gap: "Study notes written on another phone.",
    },
    stays: null,
  },
  rustPastes: {
    shape: "log",
    writes: ["PUT /rust-weeks/:id/pastes/:at"],
    read: {
      by: "later",
      story: "HS5",
      route: null,
      gap: "Errors pasted into a week on another phone.",
    },
    stays: null,
  },
} as const satisfies Readonly<Record<string, HomeKind>>

const AUTH =
  "Signing in, pairing and the account: home's own state about the phone, not a record the owner makes."
const BROWSER =
  "The browser extensions' and stream tools' own writes: no phone sends it."
const NUDGE =
  "The web nudge's, retired (#3691, docs/learner-data-authority.md): no phone or page sends it."
const OPERATOR =
  "The operator's levers on the lan web: no phone sends it, and home holds it as its settings."

/** Every other write route home serves, and why it is no kind the phone reads back. */
export const NOT_KINDS: Readonly<Partial<Record<HomeRoute, string>>> = {
  "POST /auth/pairing/start": AUTH,
  "POST /auth/pairing/finish": AUTH,
  "POST /auth/passkeys/start": AUTH,
  "POST /auth/passkeys/finish": AUTH,
  "POST /auth/register/start": AUTH,
  "POST /auth/register/finish": AUTH,
  "POST /auth/sign-in/start": AUTH,
  "POST /auth/sign-in/finish": AUTH,
  "POST /auth/sign-out": AUTH,
  "POST /auth/sign-out-everywhere": AUTH,
  "DELETE /auth/account": AUTH,
  "PATCH /auth/phones/:id": AUTH,
  "DELETE /auth/phones/:id": AUTH,
  "POST /push/subscriptions": NUDGE,
  "DELETE /push/subscriptions": NUDGE,
  "POST /push/test": NUDGE,
  "PUT /jobs/notice": AUTH,
  "DELETE /jobs/notice": AUTH,
  "POST /presence/lease": NUDGE,
  "POST /tabs": BROWSER,
  "POST /tabs/batch": BROWSER,
  "POST /tabs/pipeline": BROWSER,
  "POST /tabs/prune": BROWSER,
  "POST /tabs/reconcile": BROWSER,
  "DELETE /tabs/:tab_id": BROWSER,
  "DELETE /tabs/batch": BROWSER,
  "POST /mood_events": BROWSER,
  "POST /mood_events/batch": BROWSER,
  "PATCH /mood_events/:id": BROWSER,
  "PATCH /mood_events/batch": BROWSER,
  "DELETE /mood_events/:id": BROWSER,
  "DELETE /mood_events/batch": BROWSER,
  "POST /now-playing": BROWSER,
  "POST /utter": BROWSER,
  "POST /signals": NUDGE,
  "POST /outcomes": BROWSER,
  "PUT /admin/settings/:namespace": OPERATOR,
  "PUT /curriculum/operator/lessons/:key": OPERATOR,
  "POST /curriculum/operator/lessons/:key/restore": OPERATOR,
  "POST /curriculum/operator/lessons/:key/retire": OPERATOR,
  "POST /phrases/lookup":
    "A question home answers (a phrase looked up), kept by the phone as an answer, not a record it made.",
  "POST /previews/:template":
    "Asks home to make a template's preview: home's video, read back where it stands.",
  "POST /sync/:collection/batch":
    "Many writes of the Jobs, aph or Korean kinds in one request: each item is its kind's, read back as that kind is.",
  "PUT /jobs/files/:name":
    "A decisions or scouts file, made from the Jobs log for the mailbox: the log's `shared` events are the record, and they are the Jobs kind's.",
}
