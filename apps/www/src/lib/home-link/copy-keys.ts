/**
 * Each kind's copy of home's on the phone (`./home-copy`; `./kinds`'
 * `keeps.cache`), in one list: where it is kept, the most it keeps as JSON,
 * and what it is for.
 *
 * Each gives way to whatever else the phone keeps when its storage is full
 * (core-utils' `givesWay`): home still holds what a copy did, and it is read
 * again from the start, a session list `A_READ` at a time (`./listed-copy`);
 * of the work tracker's weeks, only those its lane still asks for.
 * `./lanes`, which the app's shell loads, names them so before any screen
 * that keeps a copy is opened.
 */
type PhoneCopy = {
  /** The page's storage key. */
  readonly key: string
  readonly bytes: number
  /**
   * `newest`: records, the oldest let go first. `answer`: what a screen that
   * needs all of a kind's history needs from it (a card's due time, a
   * median), home's or a fold over the records home confirmed with the point
   * it was folded to; what isn't sent yet is laid over it, and one the phone
   * hasn't is unknown, never new or zero. Never every record: that is the
   * store again under another name (C2923).
   */
  readonly holds: "newest" | "answer"
}

export const COPIES = {
  clock: {
    key: "some-ui:clock-home-copy",
    // About four thousand records, a few months of another phone's.
    bytes: 1024 * 1024,
    holds: "newest",
  },
  leetype: {
    key: "some-ui:leetype-home-copy",
    bytes: 512 * 1024, // C2852
    holds: "newest",
  },
  studySessions: {
    key: "some-ui:study-sessions-home-copy",
    // Twenty whole and about eight hundred lines (C2940).
    bytes: 512 * 1024,
    holds: "newest",
  },
  shelf: {
    key: "some-ui:shelf-home-copy",
    // Home's list alone: twenty items of a couple of hundred bytes, with room.
    bytes: 16 * 1024,
    holds: "newest",
  },
  roundLog: {
    key: "some-ui:rust-rounds.home-copy",
    bytes: 512 * 1024, // C2852
    holds: "newest",
  },
  workWeeks: {
    key: "some-ui:rust-rounds.work-weeks",
    // About 190 spans: the open week with room to spare, and those before it.
    bytes: 64 * 1024,
    holds: "newest",
  },
  episodeNotes: {
    key: "some-ui:episode-notes-home-copy",
    // Five hundred notes or more.
    bytes: 128 * 1024,
    holds: "newest",
  },
  reflections: {
    key: "some-ui:reflections-home-copy",
    // About two thousand lines of the length one is typed at.
    bytes: 512 * 1024,
    holds: "newest",
  },
  sessionNotes: {
    key: "some-ui:session-notes-home-copy",
    // About four hundred stops and sets of answers.
    bytes: 128 * 1024,
    holds: "newest",
  },
  roundPlayed: {
    key: "some-ui:rust-rounds.home-played",
    // About 2,400 sittings with a note on each of ten cards.
    bytes: 1024 * 1024,
    holds: "answer",
  },
  quickfirePicks: {
    key: "some-ui:quickfire.home-picks",
    // Over three hundred picks: the newest four of each card open in a week
    // (`PICKS_A_CARD`), 60 cards at most, with room to spare.
    bytes: 64 * 1024,
    holds: "newest",
  },
} as const satisfies Readonly<Record<string, PhoneCopy>>

export type CopyId = keyof typeof COPIES
