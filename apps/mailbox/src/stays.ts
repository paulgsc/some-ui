/**
 * When each folder's files leave the mailbox, one entry per `Folder`, so a
 * folder that doesn't say does not compile. The mailbox is where the routines
 * and home meet, never where a file lives: home is the store (owner,
 * 2027-01-01, C3223). `roles.ts` reads from here which folders home archives,
 * and `store.ts` which keep only their newest.
 *
 * - MB2: who a file is for decides whose receipts let it go early
 *   (`spokenReaders`, `READERS`; README, "Gray-area invariants").
 *
 * A folder moves to `once-read` by changing its entry here (#4759).
 */

import type { Folder } from "./store"

type Body = Readonly<Record<string, unknown>>

/** The runs a file can be for, by the name each signs its receipt with. */
export const READERS = ["jobs", "reflections"] as const
export type Reader = (typeof READERS)[number]

export type Stay =
  /**
   * Home archives it as soon as every run it is for has said it read the
   * live copy (`receipts.ts`), and one somebody hasn't read at the age below.
   */
  | {
      readonly leaves: "once-read"
      /** Who a file is for, from its own body, which never changes. */
      readonly readers: (body: Body) => readonly [Reader, ...Array<Reader>]
      /**
       * Whether `name` is an earlier file of the thing `than` is a later one
       * of, which a run has to have read first: a later one may take back what
       * an earlier one says.
       */
      readonly isOlder: (name: string, than: string) => boolean
    }
  /** Home archives it once it has been live `ARCHIVE_MIN_AGE_DAYS`, or longer. */
  | { readonly leaves: "by-age" }
  /**
   * A view, not a record: a put drops the ones before it of its kind (MB5). A
   * kind is the name less its stamp and extension, whose length this gives.
   */
  | { readonly leaves: "superseded"; readonly stamp: number }
  /** Nothing archives it. */
  | { readonly leaves: "never" }

/** `spoken-<note>-<n>.json`; a note's id may hold a `-` of its own. */
const SPOKEN_NAME = /^(spoken-.+-)([1-9]\d{0,18})\.json$/

function isOlderSpoken(name: string, than: string): boolean {
  const [, note, n] = SPOKEN_NAME.exec(name) ?? []
  const [, ofNote, ofN] = SPOKEN_NAME.exec(than) ?? []
  if (n === undefined || ofN === undefined) return false
  return note === ofNote && BigInt(n) < BigInt(ofN)
}

const BY_AGE = { leaves: "by-age" } as const

/**
 * Who a note said with Speak is for (C3205). One begun in Jobs is the Jobs
 * run's. Once I said what it is about, it is the Reflections run's too: that
 * run files what I ask of the app, and has to see one I then took back.
 * Begun anywhere else, it is the Reflections run's alone.
 */
function spokenReaders({
  ref,
  about,
}: Body): readonly [Reader, ...Array<Reader>] {
  const isJobs = typeof ref === "string" && ref.split(":")[0] === "jobs"
  if (!isJobs) return ["reflections"]
  return about === undefined ? ["jobs"] : ["jobs", "reflections"]
}

const STAYS = {
  brief: BY_AGE,
  decisions: BY_AGE,
  scout: BY_AGE,
  scene: BY_AGE,
  drama: BY_AGE,
  run: BY_AGE,
  opened: BY_AGE,
  leetype: BY_AGE,
  "leetype-log": BY_AGE,
  transcript: BY_AGE,
  spoken: {
    leaves: "once-read",
    readers: spokenReaders,
    isOlder: isOlderSpoken,
  },
  reflection: BY_AGE,
  prompt: BY_AGE,
  feedback: BY_AGE,
  pickup: BY_AGE,
  picked: BY_AGE,
  outcome: BY_AGE,
  "quickfire-key": BY_AGE,
  // Home recomputes its index from records it keeps, so only the newest of
  // each routine's stays (owner, 2026-10-31, paulgsc/server#509). Its stamp
  // is `YYYYMMDDTHHMMSSmmmZ` and `.json`. The site's pictures were a second
  // view until the owner moved that story (#3401); migration 0006 takes their
  // case out of the trigger.
  index: { leaves: "superseded", stamp: 24 },
  // A capture makes its list again, so home keeps no copy (C946).
  snips: { leaves: "never" },
  // The deploy relay's two (README, "The deploy relay").
  deploy: { leaves: "never" },
  deployed: { leaves: "never" },
} as const satisfies { readonly [F in Folder]: Stay }

const isFolder = (text: string): text is Folder => Object.hasOwn(STAYS, text)

/** Every folder there is. */
export const FOLDER_NAMES: ReadonlyArray<Folder> =
  Object.keys(STAYS).filter(isFolder)

export const stayOf = (folder: Folder): Stay => STAYS[folder]

/** The folders whose files leave in one of these ways. */
export const leaving = (
  ...ways: ReadonlyArray<Stay["leaves"]>
): ReadonlyArray<Folder> =>
  FOLDER_NAMES.filter((folder) => ways.includes(stayOf(folder).leaves))

/** A view's stamp length, or `null` for a folder that keeps every file. */
export function viewStamp(folder: Folder): number | null {
  const stay = stayOf(folder)
  return stay.leaves === "superseded" ? stay.stamp : null
}
