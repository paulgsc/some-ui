/**
 * Every kind of record the phone sends home, declared once (HOME-STATE,
 * #4050, HS1): home is the store of each, and the phone keeps a cache of
 * home's state and what it has not sent yet, never a state of its own that
 * home only receives (the owner, 2026-12-19: "We somehow managed to create a
 * client-side state machine when the state is server-side").
 *
 * Each kind names the routes it writes, how the phone reads home's copy
 * back (`HomeRead`), whether it is a log (a grow-only set by id) or a doc
 * (home's version, any edit not sent yet laid over it), what of it
 * stays with the phone that made it, and what the phone keeps of it
 * (`HomeKeeps`). `NOT_KINDS` names every other write route home serves, with
 * why it is no record the phone reads back.
 *
 * `pnpm check:home-kinds` (`packages/eslint/src/home-kinds.ts`) holds the
 * table to home's routes (`packages/contract-harness/routes.server.json`):
 * every write route is one kind's or named in `NOT_KINDS`, every route
 * named is one home serves, every read is a `GET`, and every module named
 * as a reader exists. A kind read back by no reader yet says which story of
 * #4050 reads it (`later`); its list is the family's debt. One no phone
 * screen shows is read by none (`none`), with why: a copy nobody opens is
 * not kept (C2850). And no kind is newly kept whole for good on the phone
 * (`all`): that list only shrinks from the base branch's.
 *
 * The contract every kind keeps (C2532, C2923):
 *
 * - **Home is the source of truth, and the phone keeps three things** (the
 *   owner, 2026-12-23, C2922): what home hasn't answered that it holds, a
 *   capped cache of home's answers, and what only means something on this
 *   phone (`stays`). A screen shows home's answer with the unsent laid over
 *   it. A screen that needs all of a kind's history needs an answer from it,
 *   and the cache holds that, never every record (`./copy-keys`' `holds`). A
 *   kind that doesn't yet says so (`all`), with what waits and what the phone
 *   would lose; #4277 empties that list.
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
 *   hold yet. Home holds one once it answered with that very record, under
 *   the pairing the phone has now. A cache beside it (home's copy, a digest,
 *   a window of reads) may let go of what home holds.
 * - **A recording leaves the phone once home holds it** (the owner, #4276:
 *   "It's on home, so we can let it go", C2920): its audio, for every kind,
 *   by the one rule of `./voice-let-go` (LG1). The small records beside it
 *   follow kind by kind.
 *
 * Pure data: the check reads it with Node's type stripping, so it imports
 * types alone.
 */
import type { CopyId } from "./copy-keys"

/** A route as home's route table names it: a method and a path. */
export type HomeRoute =
  `${"GET" | "PUT" | "POST" | "PATCH" | "DELETE"} /${string}`

/** The stories of #4050 that read a kind back. */
type HomeStateStory = "HS3" | "HS5"

/** How the phone reads home's copy of a kind back. */
type HomeRead =
  /** Kept on the phone beside its own, only what it lacks (`./home-copy`), and read where `at` names. */
  | { readonly by: "copy"; readonly route: HomeRoute; readonly at: string }
  /** Read in the lane's own exchange, or beside it as its screen opens (`./beside`), and merged into the phone's record or kept as a copy beside it (`keeps.cache`). */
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

/** What the phone itself keeps of a kind. */
type HomeKeeps = {
  readonly own:
    /** No store of its own: each write goes at the tap. */
    | { readonly by: "nothing" }
    /**
     * Only what home hasn't answered that it holds, and `stays`: `proof` is
     * the tests that show a record leave once home holds it, and only then.
     * `beside` says which few it keeps though home holds them, as a part of
     * its cache, and where their number is.
     */
    | {
        readonly by: "unsent"
        readonly proof: ReadonlyArray<string>
        readonly beside?: string
      }
    /** What home holds too, beyond any cache it names: the debt of #4277. */
    | {
        readonly by: "all"
        /** What has to come before the phone lets go of what home holds. */
        readonly waits: string
        /** What the phone would lose today if it did. */
        readonly loses: string
      }
  /**
   * Its cache of what home holds, whose records may leave: a copy of home's
   * (`./copy-keys`), or the modules that keep it, which say what bounds it;
   * null when it has none.
   */
  readonly cache: CopyId | { readonly at: ReadonlyArray<string> } | null
  /**
   * Home's answer over all of the kind's history, kept beside that cache for
   * a screen that needs it all (`./copy-keys`' `holds`): the copy it is kept
   * in, the route that gives it and the module that reads it. Absent when no
   * screen reads one.
   */
  readonly answer?: {
    readonly copy: CopyId
    readonly route: HomeRoute
    readonly at: string
  }
}

export type HomeKind = {
  /** A log is a grow-only set by id, never deleted from; a doc is home's version with what waits laid over it. */
  readonly shape: "log" | "doc"
  readonly writes: ReadonlyArray<HomeRoute>
  readonly read: HomeRead
  /** What of it another phone does not take as its own, and why; null when all of it does. */
  readonly stays: string | null
  readonly keeps: HomeKeeps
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
    keeps: {
      own: {
        by: "all",
        waits:
          "What Clock's policy and modes need of every tune, answer and set of modes ever kept has to be kept as an answer; and a record let go has to pass into the copy, since a later read asks home for the last days alone.",
        loses:
          "This phone's own sensed stretches, which its copy of home's takes from no phone, and what Clock learned from the oldest records.",
      },
      cache: "clock",
    },
  },
  jobs: {
    shape: "log",
    writes: ["PUT /jobs/events/:id"],
    read: {
      by: "exchange",
      route: "GET /jobs",
      at: "apps/www/src/lib/jobs/home.ts",
      // The whole record each time until home reads from a cursor (HS6): beside the lane (`jobs-reads`), and in a run that has yet to read it, owes a file or was refused an event.
    },
    stays:
      "A share another phone made vouches for nothing here (`home.unvouched`): it counts events by their place in that phone's log, not this one's.",
    keeps: {
      own: {
        by: "all",
        waits:
          "A share counts events by their place in this phone's log, so the log can't lose one until a share names its events by id; and which events home holds isn't tied to a pairing (#4282). The briefs it reads are home's too, and nothing bounds them.",
        loses:
          "The files' and journeys' places: a decision told twice, or never.",
      },
      // The digests and runs it reads, home's, beside the log.
      cache: { at: ["apps/www/src/lib/jobs/model.ts"] },
    },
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
    keeps: {
      own: {
        by: "unsent",
        proof: [
          "packages/ui/aph/src/lib/__tests__/sync.test.ts",
          "packages/ui/aph/src/lib/__tests__/home.test.ts",
        ],
      },
      cache: { at: ["packages/ui/aph/src/lib/home.ts"] },
    },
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
    keeps: {
      own: {
        by: "all",
        waits:
          "Home is sent an idea's words, not Claude's questions and primers nor each earlier wording; and home's answer is matched by its name and title alone. An idea not sent whole stays.",
        loses:
          "Claude's questions, the answers to them and its primers, and every earlier wording.",
      },
      cache: null,
    },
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
    keeps: {
      own: { by: "nothing" },
      cache: { at: ["packages/ui/soundbites/src/lib/idea/draft.ts"] },
    },
  },
  episodeNotes: {
    shape: "log",
    writes: ["PUT /feeds/:feed/notes/:id"],
    read: {
      by: "copy",
      route: "GET /feeds/:feed/notes",
      at: "apps/www/src/lib/episode-feedback/home-notes.ts",
    },
    stays: null,
    keeps: {
      own: {
        by: "all",
        waits:
          "Home's answer shows every note (#4269); letting go of one home answered it holds is #4277's next step for it.",
        loses:
          "Away from home, the notes past the copy's bytes, and which note a spoken take was said for.",
      },
      cache: "episodeNotes",
    },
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
    keeps: {
      own: { by: "nothing" },
      cache: { at: ["apps/www/src/lib/call-videos/files.ts"] },
    },
  },
  conversations: {
    shape: "log",
    writes: ["POST /conversations/:id/events"],
    read: {
      by: "screen",
      route: "GET /conversations/:id/previews",
      at: "apps/www/src/lib/home-link/preview-reads.ts",
    },
    stays: null,
    keeps: { own: { by: "nothing" }, cache: null },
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
    keeps: {
      own: {
        by: "all",
        waits:
          "Each recording's audio leaves once home holds it (LG1; a Studio take as the owner chose). A Jobs note and a scene note out of its draft go whole; every other row stays, since a desk finds a take by it.",
        loses:
          "Which take a Redo replaced, which home isn't told, and the line a desk finds a take by.",
      },
      cache: {
        at: [
          "apps/www/src/lib/takes-desk/pattern.ts",
          "apps/www/src/lib/takes-desk/runtime.ts",
        ],
      },
    },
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
    keeps: {
      own: {
        by: "all",
        waits:
          "The record is the Studio project, and home is sent only what a queued video is made from, which it never gives back.",
        loses: "The project: its revisions, notes, takes chosen and sittings.",
      },
      cache: null,
    },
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
    keeps: {
      own: {
        by: "unsent",
        proof: ["apps/www/src/lib/home-link/__tests__/app-events.test.ts"],
      },
      cache: null,
    },
  },
  quickfirePicks: {
    shape: "log",
    writes: ["PUT /quickfire-sets/:id/picks/:card/:at"],
    read: {
      by: "copy",
      route: "GET /quickfire-sets/:id/record",
      at: "apps/www/src/lib/home-link/quickfire-copy.ts",
    },
    stays: null,
    keeps: {
      own: {
        by: "unsent",
        proof: ["apps/www/src/lib/quickfire/__tests__/home.test.ts"],
      },
      cache: "quickfirePicks",
    },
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
    keeps: {
      own: {
        by: "all",
        waits:
          "The tutor's notes never go home, and which rounds home holds isn't tied to a pairing.",
        loses:
          "The tutor's notes, and the cards of a round played away from home.",
      },
      cache: null,
    },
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
    keeps: {
      own: {
        by: "all",
        waits:
          "Home's hourly second copy, and a read of a week no longer open, whose spans no run asks for. One home refused stays.",
        loses: "The time of a week home hasn't given this phone.",
      },
      cache: "workWeeks",
    },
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
    keeps: {
      own: {
        by: "all",
        waits:
          "Home keeps a week's standing send alone, and which week a take went home with is read from every send. One that missed its deadline never goes, so it stays.",
        loses: "Each send a later one replaced.",
      },
      cache: null,
    },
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
    keeps: {
      own: {
        by: "all",
        waits:
          "Home keeps a week's standing send alone, and Past weeks reads this phone's sends. One that missed its deadline never goes, so it stays.",
        loses: "Each send a later one replaced, and a past week's sent line.",
      },
      cache: null,
    },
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
    keeps: {
      own: {
        by: "unsent",
        proof: [
          "apps/www/src/lib/study-sessions/__tests__/leave.test.ts",
          "apps/www/src/lib/study-sessions/__tests__/leave-random.test.ts",
        ],
        beside:
          "Its own newest twenty finished, whole, though home holds them (C2940): `KEPT_HERE` in `lib/study-sessions/leave`, whose SOL1 says which others wait: today's, one home has had for less than a day, one in use, one home has two differing copies of.",
      },
      cache: "studySessions",
    },
  },
  shelf: {
    shape: "doc",
    writes: ["PUT /shelf/:activity/:key", "DELETE /shelf/:activity/:key"],
    read: {
      by: "copy",
      route: "GET /shelf/:activity",
      at: "apps/www/src/lib/shelf-home/index.ts",
      // Korean's: no phone screen keeps a LeetType round.
    },
    stays: null,
    keeps: {
      own: {
        by: "unsent",
        proof: ["apps/www/src/lib/shelf-home/__tests__/two-phones.test.ts"],
      },
      // The list; the bodies are in the phone's database, twenty at most
      // (`device-backend/shelf-cache`).
      cache: "shelf",
    },
  },
  korean: {
    shape: "doc",
    writes: ["PUT /korean/:kind/:key", "DELETE /korean/:kind/:key"],
    read: {
      by: "later",
      story: "HS3",
      route: "GET /korean/:kind",
      // Its word sets are the lesson's own look (KH4), and its paces and tally
      // join the phone's beside the lane's exchange or in it (`./korean-record`, KPT1).
      gap: "Lens entries answered on another phone, and the practice record, the unfinished set and the last answers, which each phone sends under one name (#4218).",
    },
    stays: null,
    keeps: {
      own: {
        by: "all",
        waits:
          "The phone's paces and marks are its one copy of both phones', home's joined in (KPT1), so letting any go needs a bounded copy of home's that still answers for a word or a sentence; and two phones write one practice record (#4218).",
        loses:
          "A word's pace and a sentence's marks, which then read as new. Word sets (C2416) and lens entries (#2180) already leave at their caps once home holds them.",
      },
      cache: {
        at: [
          "packages/ui/topik/src/lib/topik/read-aloud/added-sets/index.ts",
          "packages/ui/topik/src/lib/topik/adapter/lens-record-store/index.ts",
        ],
      },
    },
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
    keeps: {
      own: {
        by: "all",
        waits:
          "The owner's ruling keeps this log on the phone (C2717) until their word moves it. A spoken answer's ticks are taken out before its session goes home, and go in the answer's own note; and the parked rounds and the median pick, read from every session, have to be kept as an answer.",
        loses:
          "The ticks of an answer whose note never reached home, a round parked long ago, and how long a pick took at the median.",
      },
      cache: "leetype",
    },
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
    keeps: {
      own: {
        by: "all",
        waits:
          "Home isn't told which video a sitting belongs to, and Time spent folds them all.",
        loses: "Time spent on a video.",
      },
      cache: null,
    },
  },
  studioFriction: {
    shape: "log",
    writes: ["PUT /studio/friction/:id"],
    read: {
      by: "none",
      route: "GET /studio/friction",
      why: "No screen shows how a sitting went: Studio asks once as it closes, and the answer is for home.",
    },
    stays:
      "That a sitting was answered, by its key alone, so the phone keeps no second answer for it.",
    keeps: {
      own: {
        by: "unsent",
        proof: ["apps/www/src/lib/home-link/__tests__/studio-log.test.ts"],
      },
      cache: null,
    },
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
    keeps: {
      own: {
        by: "unsent",
        proof: [
          "apps/www/src/lib/home-link/__tests__/sittings-let-go.test.ts",
          "packages/ui/rust-rounds/src/lib/play/__tests__/let-go.test.ts",
        ],
      },
      cache: "roundLog",
      answer: {
        copy: "roundPlayed",
        route: "GET /rust-round-log/played",
        at: "apps/www/src/lib/home-link/round-played-copy.ts",
      },
    },
  },
  reflections: {
    shape: "log",
    writes: ["PUT /routine/reflections/:id"],
    read: {
      by: "copy",
      route: "GET /routine/reflections",
      at: "apps/www/src/lib/home-link/reflections-copy.ts",
    },
    stays:
      "The one-tap answers, which go with what is noted around a session (`sessionNotes`). A spoken one's row is kept as its voice note is (`voiceNotes`). One let go on this phone stays gone from it, though home and the other phone keep it (C2877).",
    keeps: {
      own: {
        by: "unsent",
        proof: [
          "apps/www/src/lib/home-link/__tests__/asked-again.test.ts",
          "apps/www/src/lib/home-link/__tests__/drain.test.ts",
          "apps/www/src/lib/session-reflection/__tests__/store.test.ts",
        ],
      },
      // Beside it, this phone's own newest twenty (`session-reflection/policy`).
      cache: "reflections",
    },
  },
  prompts: {
    shape: "log",
    writes: ["PUT /routine/prompts/:stamp"],
    read: {
      by: "screen",
      route: "GET /routine/files",
      at: "apps/www/src/lib/home-link/routine.ts",
    },
    stays:
      "An ask's words: home says only when the newest was made, which is all a screen says of one another phone made. Rust Rounds' asks aren't read at all: its rounds come back on their own.",
    keeps: {
      own: {
        by: "all",
        waits:
          "The scene asks already leave once home holds them; Rust Rounds' asks are kept to tell one already made.",
        loses: "Which Rust Rounds asks were made.",
      },
      cache: null,
    },
  },
  routineOpened: {
    shape: "doc",
    writes: ["PUT /routine/opened"],
    read: {
      by: "screen",
      route: "GET /routine/files",
      at: "apps/www/src/lib/home-link/routine.ts",
    },
    stays: null,
    keeps: {
      own: {
        by: "all",
        waits:
          "Nothing says home took the list, and home says only which of the lessons it still lists were opened, when it answers.",
        loses:
          "Away from home, which lessons were opened, so one would show as new.",
      },
      cache: null,
    },
  },
  // Its cache is bounded by the sessions on this phone, whose notes stay with
  // them, the newest few beside, and the counts of a session home gave this
  // phone no id for (C2927).
  sessionNotes: {
    // Each version is kept, but a note's last is its state.
    shape: "doc",
    writes: ["PUT /session-notes/:kind/:key"],
    read: {
      by: "copy",
      route: "GET /session-notes/:kind",
      at: "apps/www/src/lib/home-link/session-notes-copy.ts",
    },
    stays:
      "A stop still open; and how often a session was opened, glanced away from and picked up, which no screen shows. Two phones that count one session, the one that made it among them, send their counts under one name (C2875): home's latest is one phone's alone, and its versions hold the other's.",
    keeps: {
      own: {
        by: "unsent",
        proof: ["apps/www/src/lib/home-link/__tests__/session-notes.test.ts"],
      },
      // Beside it, this phone's own newest (`session-stop`, `session-reflection/policy`).
      cache: "sessionNotes",
    },
  },
  studyNotes: {
    shape: "log",
    writes: ["PUT /study-notes/:kind/:id"],
    read: {
      by: "screen",
      route: "GET /study-notes/soundbite",
      at: "apps/www/src/lib/home-link/soundbite-notes.ts",
    },
    stays:
      "What is noted beside a LeetType spoken answer: no screen shows one.",
    keeps: {
      own: {
        by: "unsent",
        proof: [
          "packages/ui/soundbites/src/lib/__tests__/policy.test.ts",
          "apps/www/src/lib/leetype-takes/index.test.ts",
          "apps/www/src/lib/home-link/__tests__/drain.test.ts",
          "apps/www/src/lib/home-link/__tests__/asked-again.test.ts",
        ],
      },
      cache: {
        at: [
          "packages/ui/soundbites/src/lib/policy.ts",
          "apps/www/src/lib/leetype-takes/index.ts",
        ],
      },
    },
  },
  rustPastes: {
    shape: "log",
    writes: ["PUT /rust-weeks/:id/pastes/:at"],
    read: {
      by: "none",
      route: null,
      why: "Errors pasted into a week are for the routine that reads them on home, and no phone screen lists another phone's.",
    },
    stays: null,
    keeps: {
      own: {
        by: "all",
        waits:
          "Its note goes home on its own, and is settled from the paste kept here.",
        loses: "The paste a note still waiting belongs to.",
      },
      cache: null,
    },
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
  "POST /auth/desk/start": AUTH,
  "POST /auth/desk/finish": AUTH,
  "DELETE /auth/desk": AUTH,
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
  "POST /rust-desk/stretches":
    "The work the owner's desk measured (#4660): the desk sends it, never a phone, which reads it beside the work spans.",
  "PUT /readings/:name":
    "Which readings the owner has read, and whose page they saved (#4684, #4692): marked on home's web app, never on a phone, which shows none of them.",
  "POST /push/subscriptions": NUDGE,
  "DELETE /push/subscriptions": NUDGE,
  "POST /push/test": NUDGE,
  "PUT /jobs/notice": AUTH,
  "DELETE /jobs/notice": AUTH,
  "PUT /phone/running":
    "How this phone is running (#4345): its version, its counts and since which day the oldest waits, written over, no record the owner makes.",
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
