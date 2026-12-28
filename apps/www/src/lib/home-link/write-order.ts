/**
 * The order this phone's writes to home were sent in (#4431, C3015), so one
 * that reaches home late never takes a newer one's place.
 *
 * A write of a kind home keeps by versions, where the last to arrive stands,
 * carries a number (`X-Write-Order`), each above the last this phone sent.
 * Home takes one only above the highest it has had from this phone for that
 * kind, and answers any other `412`, `late_write`, with that highest
 * (paulgsc/server). Two phones' numbers are never compared.
 *
 * WRO1 (promise, Change-Kind: defect, #4431):
 * - Claim: of the writes of one numbered kind this phone sends, one sent
 *   earlier never stands on home over one sent later, whichever order they
 *   arrive in; and a record whose write home called late stays to be sent,
 *   as it is by then, under a new number.
 * - Family: every kind home keeps by versions the phone writes over (`ORDER`)
 *   × the method × what came of the earlier write (answered, unanswered,
 *   its answer lost) × the app between the two (open, started again, its
 *   number not kept or damaged) × home's epoch (one that takes a number, one
 *   before).
 * - Proof: `__tests__/write-order.test.ts`; home's half is paulgsc/server's.
 * - Tolerance: home keeps the highest in memory, so a write still on its way
 *   as home restarts is taken as new until this phone writes that kind again.
 *   Until home has once said it takes a number, none is sent. Where a full
 *   phone couldn't keep its number, the first write of a kind after the app
 *   starts can be called late once, and waits for the next run. The kinds
 *   `ORDER` gives a reason for carry no number.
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

/** The first part of a numbered kind's paths, the name home orders it under; or why it carries no number. */
type Ordered = { readonly under: string } | { readonly not: string }

const NOT_YET =
  "Home doesn't number it yet, so a late write of it can still stand over a newer one."

export const ORDER = {
  aph: { under: "aph" },
  ideas: { under: "ideas" },
  ideaLists: { under: "idea-lists" },
  korean: { under: "korean" },
  sessionNotes: { under: "session-notes" },
  shelf: { under: "shelf" },
  feedVideos: { not: NOT_YET },
  voiceNotes: { not: NOT_YET },
  studioVideos: { not: "Each revision has its own path." },
  rustWeekSends: { not: "It names the draft it was joined over (WJ1)." },
  interviewWeekSends: { not: "It names the draft it was joined over (WJ1)." },
  practiceSessions: { not: NOT_YET },
  routineOpened: { not: NOT_YET },
} as const satisfies Readonly<Record<DocKind, Ordered>>

const UNDER: ReadonlySet<string> = new Set(
  Object.values(ORDER).flatMap((kind) => ("under" in kind ? [kind.under] : []))
)

/** The contract epoch from which home takes a number. */
export const WRITE_ORDER_EPOCH = 55

/** The writes one launch can number before it runs into the next one's. */
const PER_LAUNCH = 2 ** 20
/** The most launches a kept number may say: far past any phone's, and home's limit (2^53) further still. */
const MOST_LAUNCHES = 2 ** 32

const KEY = "home-link:write-order"

/** What is kept between launches. */
type Kept = {
  /** Which launch this is; its numbers start at this many `PER_LAUNCH`. */
  readonly launch: number
  /** Whether home has said it takes a number. */
  readonly isTaken: boolean
}

const isLaunch = (value: unknown): value is number =>
  Number.isInteger(value) && Number(value) >= 0 && Number(value) < MOST_LAUNCHES

/** What was kept; the start of a first launch where there is none, or none to believe. */
function readKept(storage: KeyedStorage | null): Kept {
  let raw: string | null = null
  try {
    raw = storage?.getItem(KEY) ?? null
  } catch {
    // Ignored: as good as none kept, and home's `412` puts the number right.
  }
  const value = jsonOf(raw ?? "null")
  return isRecord(value) && isLaunch(value.launch)
    ? { launch: value.launch, isTaken: value.isTaken === true }
    : { launch: 0, isTaken: false }
}

const LATE = z.object({
  error: z.object({ code: z.literal("late_write") }),
  highest: z.number().int().nonnegative(),
})

export type WriteOrder = {
  /** The number `method` to `path` goes under, above every one before it; null for one that carries none. */
  readonly next: (method: string, path: string) => number | null
  /** Home's answer to a numbered write: called late, the next goes above home's highest. */
  readonly heard: (answer: HomeAnswer) => void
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
  return {
    next: (method, path): number | null => {
      const [, under = ""] = path.split(/[/?]/)
      if (method === "GET" || !UNDER.has(under) || !isTaken()) return null
      last += 1
      return last
    },
    heard: ({ status, body }): void => {
      if (status !== 412) return
      const highest = readAs(LATE, body)?.highest
      if (highest === undefined || highest <= last) return
      const launch = Math.floor(highest / PER_LAUNCH)
      // Not a number this phone ever sent: it would shut the kind out.
      if (!isLaunch(launch)) return
      last = highest
      keep({ ...kept, launch })
    },
  }
}
