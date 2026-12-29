/**
 * The order this phone's writes to home were sent in (#4431, C3015), so one
 * that reaches home late never takes a newer one's place.
 *
 * A write of a kind where the last to arrive stands on home
 * carries a number (`X-Write-Order`), each above the last this phone sent.
 * Home takes one only above the highest it has had from this phone for that
 * kind, and answers any other `412`, `late_write`, with that highest
 * (paulgsc/server). Two phones' numbers are never compared.
 *
 * One of Ideas' called late while its sender still waits is sent again at
 * once, above that highest, unless this phone has asked for a newer write of
 * the same path since: a tap there goes beside the drain, so writes of two
 * records can cross on their way, and it keeps nothing to send later. Any
 * other kind's leaves its record for the next run, which first reads home
 * again where it does: sent again without that, a shelf removal or a session's
 * answers could take the place of what the other phone has kept since.
 *
 * WRO1 (promise, Change-Kind: defect, #4431):
 * - Claim: of the writes this phone asks for of one path of a numbered kind,
 *   an earlier one never stands on home over a later one, whichever order they
 *   arrive in; and a write home calls late leaves its record to be sent as
 *   it is by then, or, of Ideas and still the last asked for of its path, goes
 *   again under a new number.
 * - Family: every kind where the last write to arrive stands on home (`ORDER`)
 *   × the method × who sends it (a run that keeps the record, a tap that keeps
 *   none) × what came of the earlier write (answered, unanswered, its answer
 *   lost, on its way still) × whether both write one path × the run stopped or
 *   not between tries × the app between the two (open, started again, its number
 *   not kept or damaged) × home's epoch (one that takes a number, one before).
 * - Proof: `__tests__/write-order.test.ts`; home's half is paulgsc/server's.
 * - Tolerance: home keeps the highest in memory, so a write still on its way
 *   as home restarts is taken as new until this phone writes that kind again.
 *   Until home has once said it takes a number, none is sent. Where a full phone
 *   couldn't keep its number, the first write of a kind after the app starts can
 *   be called late once, and waits for the next run, while Practice's row says
 *   home didn't take some of it. Where the number was lost, damaged or not kept,
 *   a write still on its way as the app starts again can also stand, till the
 *   next of its record, over one sent before home has heard either: a start's
 *   number from the clock would close that, and tell home when the app was
 *   opened. An idea's tap called late each of `TRIES` times, others going ahead
 *   of it at every one, isn't written, and the screen says home didn't take it.
 *   The kinds `ORDER` gives a reason for carry no number (#4503 for those home
 *   doesn't number yet).
 */
import type { HomeAnswer, KeyedStorage } from "@some-ui/core-utils"
import { isRecord, jsonOf, readAs, writeRecord } from "@some-ui/core-utils"
import { z } from "zod"

import type { HOME_KINDS } from "./kinds"

type Kinds = typeof HOME_KINDS
/** The kinds a later write can change: a log's records never do. */
type DocKind = {
  [K in keyof Kinds]: Kinds[K]["shape"] extends "doc" ? K : never
}[keyof Kinds]

/** The first part of a numbered kind's paths (home orders `ideas` and `idea-lists` as one); or why it carries no number. */
type Ordered =
  | {
      readonly under: string
      /** What a write called late does, its sender still waiting. */
      readonly late: "goes again" | "waits"
    }
  | { readonly not: string }

/** The most times one write goes. */
const TRIES = 3

const NOT_YET =
  "Home doesn't number it yet (#4503), so a late write of it can still stand over a newer one."

export const ORDER = {
  aph: { under: "aph", late: "waits" },
  ideas: { under: "ideas", late: "goes again" },
  ideaLists: { under: "idea-lists", late: "goes again" },
  korean: { under: "korean", late: "waits" },
  sessionNotes: { under: "session-notes", late: "waits" },
  shelf: { under: "shelf", late: "waits" },
  feedVideos: { not: NOT_YET },
  voiceNotes: { not: NOT_YET },
  studioVideos: { not: "Each revision has its own path." },
  rustWeekSends: { not: "It names the draft it was joined over (WJ1)." },
  interviewWeekSends: { not: "It names the draft it was joined over (WJ1)." },
  practiceSessions: { not: NOT_YET },
  routineOpened: { not: NOT_YET },
} as const satisfies Readonly<Record<DocKind, Ordered>>

/** How many times a write under each numbered kind's paths may go. */
const TRIES_UNDER: ReadonlyMap<string, number> = new Map(
  Object.values(ORDER).flatMap((kind) =>
    "under" in kind
      ? [[kind.under, kind.late === "goes again" ? TRIES : 1] as const]
      : []
  )
)

/** The contract epoch from which home takes a number. */
export const WRITE_ORDER_EPOCH = 55

/** The writes one launch can number before it runs into the next one's. */
const PER_LAUNCH = 2 ** 20
/** The most launches home's highest may say: home's limit (2^53) is further still. */
const MOST_LAUNCHES = 2 ** 32
/** The most a kept one may: far past any phone's, and below home's, so that no start runs into that. */
const MOST_KEPT = MOST_LAUNCHES / 2

const KEY = "home-link:write-order"

/** What is kept between launches. */
type Kept = {
  /** Which launch this is; its numbers start at this many `PER_LAUNCH`. */
  readonly launch: number
  /** Whether home has said it takes a number. */
  readonly isTaken: boolean
}

const isLaunch = (value: unknown, below: number): value is number =>
  Number.isInteger(value) && Number(value) >= 0 && Number(value) < below

/** What was kept; the start of a first launch where there is none, or none to believe. */
function readKept(storage: KeyedStorage | null): Kept {
  let raw: string | null = null
  try {
    raw = storage?.getItem(KEY) ?? null
  } catch {
    // Ignored: as good as none kept, and home's `412` puts the number right.
  }
  const value = jsonOf(raw ?? "null")
  return isRecord(value) && isLaunch(value.launch, MOST_KEPT)
    ? { launch: value.launch, isTaken: value.isTaken === true }
    : { launch: 0, isTaken: false }
}

const LATE = z.object({
  error: z.object({ code: z.literal("late_write") }),
  highest: z.number().int().nonnegative(),
})

export type WriteOrder = {
  /**
   * Home's answer to `method` to `path`, sent by `go` under the number it is
   * given, its place among this phone's from when this is called: above every
   * one before it, or null for one that carries none. Called late, it goes
   * again or waits, as above.
   */
  readonly inOrder: (
    method: string,
    path: string,
    go: (writeOrder: number | null) => Promise<HomeAnswer>
  ) => Promise<HomeAnswer>
}

/** One launch's numbers, from what `storage` kept of the last; `version` is what home last said it runs. */
export function createWriteOrder(
  storage: KeyedStorage | null,
  version: () => string | null
): WriteOrder {
  const was = readKept(storage)
  let kept: Kept = { ...was, launch: was.launch + 1 }
  // Refused by a full phone, home's `412` puts the next launch right.
  const keep = (next: Kept): void => {
    kept = next
    if (storage !== null)
      writeRecord(storage, KEY, JSON.stringify(next), jsonOf)
  }
  keep(kept)
  let last = kept.launch * PER_LAUNCH
  const isTaken = (): boolean => {
    if (!kept.isTaken && Number(version() ?? 0) >= WRITE_ORDER_EPOCH)
      keep({ ...kept, isTaken: true })
    return kept.isTaken
  }
  /** How many times `method` to `path` may go; null for one that carries no number. */
  const triesOf = (method: string, path: string): number | null => {
    const [, under = ""] = path.split(/[/?]/)
    const tries = method === "GET" ? undefined : TRIES_UNDER.get(under)
    return tries !== undefined && isTaken() ? tries : null
  }
  /** Whether home called it late, the next going above home's highest. */
  const isLate = ({ status, body }: HomeAnswer): boolean => {
    if (status !== 412) return false
    const highest = readAs(LATE, body)?.highest
    if (highest === undefined) return false
    if (highest <= last) return true
    const launch = Math.floor(highest / PER_LAUNCH)
    // Not a number this phone ever sent: it would shut the kind out.
    if (!isLaunch(launch, MOST_LAUNCHES)) return false
    last = highest
    keep({ ...kept, launch })
    return true
  }
  /** The last write asked for of each path with one still waiting, and how many wait. */
  const asked = new Map<string, { newest: symbol; waiting: number }>()
  return {
    inOrder: async (method, path, go): Promise<HomeAnswer> => {
      const most = triesOf(method, path)
      if (most === null) return go(null)
      const mine = Symbol(path)
      const ours = asked.get(path) ?? { newest: mine, waiting: 0 }
      ours.newest = mine
      ours.waiting += 1
      asked.set(path, ours)
      const send = async (tries: number): Promise<HomeAnswer> => {
        last += 1
        const answer = await go(last)
        return isLate(answer) && tries > 1 && ours.newest === mine
          ? send(tries - 1)
          : answer
      }
      try {
        return await send(most)
      } finally {
        ours.waiting -= 1
        if (ours.waiting === 0) asked.delete(path)
      }
    },
  }
}
