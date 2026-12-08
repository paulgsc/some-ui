/**
 * Home's reading of a day said for Clock (CLK9, #3712; paulgsc/server
 * `GET /voice-notes/:id/day`, `clock_repo::heard::read`): the rows home read
 * from what it heard, each with the words it came from, and the clauses it
 * left unread. Asked by Clock's Today while it shows a day said (one `GET`
 * every few seconds for a few minutes at most), through the link's `keep`,
 * as `./heard` asks a note's words. It sends the note's id and, for a day
 * said on that day, the minute it was said (`now`), which home needs to
 * place a check-in, since home knows no zone; nothing else of the phone's.
 *
 * - `404`: home doesn't hold the note (yet: it may still be on its way);
 * - `200` `waiting`: home holds it and hasn't heard it yet;
 * - `200` `heard`: the rows and what went unread;
 * - `200` `unheard`: home couldn't hear it (its verdict).
 *
 * Busy and unreachable read as `./heard` reads them. A row of a shape this
 * build doesn't know makes the answer unreadable, so it is `unreachable`,
 * never a row half read.
 */
import { assertNever, readAs } from "@some-ui/core-utils"
import type { HomeAnswer } from "@some-ui/core-utils"
import { z } from "zod"

import type { Kind } from "@/lib/clock/types"

import { homeLink } from "./index"
import { blockedOf } from "./settle"
import { answered, BUSY } from "./while-busy"

/**
 * The kinds home reads a day into (`clock_repo::heard::SpanKind`): Clock's
 * own, less `appointment` (an event carries it) and `unknown` (no one says
 * it). Each is one of Clock's `Kind`, which the `satisfies` holds.
 */
const HEARD_KINDS = [
  "sleep",
  "work",
  "drive",
  "practice",
  "leisure",
  "rest",
  "other",
] as const satisfies ReadonlyArray<Kind>

export type HeardKind = (typeof HEARD_KINDS)[number]

/** Minutes after midnight on the note's day; negative for the evening before. */
const Clock = z.number().int()

const Said = { id: z.string(), words: z.string() }

const RowSchema = z.discriminatedUnion("row", [
  z.object({
    ...Said,
    row: z.literal("span"),
    kind: z.enum(HEARD_KINDS),
    from: Clock.optional(),
    until: Clock.optional(),
  }),
  z.object({ ...Said, row: z.literal("shift"), from: Clock, until: Clock }),
  z.object({
    ...Said,
    row: z.literal("practice"),
    activity: z.string(),
    minutes: z.number().int().positive(),
  }),
  z.object({
    ...Said,
    row: z.literal("check-in"),
    kind: z.enum(HEARD_KINDS),
    from: Clock,
  }),
])

/** One thing home read from a day said, and the words it read it from. */
export type DayRow = z.infer<typeof RowSchema>

const DaySchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("waiting") }),
  z.object({
    state: z.literal("heard"),
    rows: z.array(RowSchema),
    unread: z.array(z.string()),
  }),
  z.object({
    state: z.literal("unheard"),
    verdict: z.string(),
    reasons: z.array(z.unknown()),
  }),
])

/** What home said of a day said for Clock, once asked. */
export type DayHeard =
  | {
      readonly kind: "heard"
      readonly rows: ReadonlyArray<DayRow>
      readonly unread: ReadonlyArray<string>
    }
  /** Home holds the note and hasn't heard it yet. */
  | { readonly kind: "notYet" }
  /** Home couldn't hear it: nothing said, or words it can't trust. */
  | { readonly kind: "unheard" }
  /** Home doesn't hold the note yet. */
  | { readonly kind: "notHeld" }
  /** The link was busy with another run: nothing was asked. */
  | { readonly kind: "busy" }
  /** Home couldn't be asked, or didn't answer as it should. */
  | { readonly kind: "unreachable" }

/**
 * The read of note `id`'s rows; `now` is the minute of the day it was said,
 * or null for a day said afterwards, which can hold no check-in.
 */
export function dayPath(id: string, now: number | null): string {
  const path = `/voice-notes/${encodeURIComponent(id)}/day`
  return now === null ? path : `${path}?now=${String(now)}`
}

/** What home's answer says of the day's rows. */
export function readDay(answer: HomeAnswer): DayHeard {
  if (answer.status === 404) return { kind: "notHeld" }
  if (BUSY.has(answer.status)) return { kind: "busy" }
  if (answer.status !== 200) return { kind: "unreachable" }
  const read = readAs(DaySchema, answer.body)
  if (read === null) return { kind: "unreachable" }
  switch (read.state) {
    case "waiting": {
      return { kind: "notYet" }
    }
    case "heard": {
      return { kind: "heard", rows: read.rows, unread: read.unread }
    }
    case "unheard": {
      return { kind: "unheard" }
    }
    default: {
      return assertNever(read)
    }
  }
}

/** Home's rows for note `id` (`now` as `dayPath` takes it), asked once; never rejects. */
export async function askDay(
  id: string,
  now: number | null
): Promise<DayHeard> {
  const met = { door: false }
  const said = await answered(async () => {
    try {
      return await homeLink().keep((send) => send("GET", dayPath(id, now)), {
        onItsOwn: true,
      })
    } catch (error) {
      met.door = blockedOf(error) === "door"
      throw error
    }
  }, readDay)
  if (met.door) return { kind: "busy" }
  return said.kind === "unpaired" ? { kind: "unreachable" } : said
}
