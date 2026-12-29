/**
 * The sharing mark's two axes (#2148), as words and orders: where a record
 * is kept, and how its last exchange with home went (or that home doesn't
 * work with this version of the app, #2843), each a mark of its own
 * (`components/sharing-marks`). Two states share one only where they are the
 * same news: turned away or cut off, and refused for its name or anything else
 * (`lib/home-link/__tests__/words.test.ts`, the glyph's own test).
 *
 * It sits outside `lib/home-link`, which is the phone's alone
 * (`build.paths.ts`), as `lib/journey` does: these are words and pictures, and reach
 * nothing, so the status page can draw them too. `laneView` decides which
 * mark a lane shows.
 */
export const WHERE_ORDER = ["checking", "phone", "partly", "kept"] as const

export type Where = (typeof WHERE_ORDER)[number]

export const HOW_ORDER = [
  "current",
  "updating",
  "not-yet",
  "too-old",
  "waiting",
  "its-turn",
  "sending",
  "no-answer",
  "blocked",
  "busy",
  "forgotten",
  "unpaired",
  "full",
  "refused",
  "fault",
  "failed",
] as const

export type How = (typeof HOW_ORDER)[number]

/** How a last send went that the person should hear of: it didn't all go. */
export const HOW_TROUBLE: ReadonlySet<How> = new Set<How>([
  "updating",
  "not-yet",
  "too-old",
  "no-answer",
  "blocked",
  "busy",
  "forgotten",
  "unpaired",
  "full",
  "refused",
  "fault",
  "failed",
])

/** What each mark means, as the sheet's legend says it. */
export const MARK_WORDS = {
  title: "What the marks mean",
  where: {
    checking: "Checking where it is kept",
    phone: "Kept on this phone alone",
    partly:
      "Some of it on home; new ones stay on this phone until it is paired again",
    kept: "Kept on home: new ones go there",
  } satisfies Record<Where, string>,
  how: {
    current: "Home has all of it",
    updating: "Home is updating to work with this version of the app",
    "not-yet": "Home can't work with this version of the app yet",
    "too-old": "This app is older than home: install the newest version",
    waiting: "Some waits on this phone, and goes next time",
    "its-turn": "Not finished with home yet: it goes on while the app is open",
    sending: "Going to home now",
    "no-answer": "Home didn't answer",
    blocked: "This phone couldn't reach home",
    busy: "Home was busy",
    forgotten: "Home no longer knows this phone: pair it again",
    unpaired: "This phone isn't paired with home",
    full: "Home's shelf is full",
    refused: "Home didn't take some of it",
    fault: "Something on this phone went wrong",
    failed: "Something went wrong on the way to home",
  } satisfies Record<How, string>,
} as const
