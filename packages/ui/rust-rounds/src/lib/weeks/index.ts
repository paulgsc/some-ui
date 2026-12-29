/**
 * The weeks this phone holds (RR13, paulgsc/some-ui#2688): each week the
 * routine wrote and home keeps (RR12), with rustc's recorded result for
 * each Rust ticket's program once home's `rust-runner` has one (a
 * TypeScript ticket carries its own, RR41: `runOf` answers for both), read from home
 * by `exchangeWeeks` and kept here, so a week plays from what the phone
 * holds, before, during and after a run, and with no home at all.
 *
 * A week is the routine's: the phone never writes one home, and takes one
 * only through `readWeek` (`lib/week-check`), the one door a week comes in by.
 *
 * - **A week is one week.** The first copy the phone reads of a week id is
 *   the one it keeps, until home holds a revision of it (C2565, RR34): the
 *   same week with tickets added after its own and none changed
 *   (`revisionProblems`), which the phone takes in its place, keeping each
 *   ticket's run. A copy home holds under the same id that changes what the
 *   phone holds is left on home, and not read again, so the tickets a draft
 *   answers never change under it.
 * - **Only a recorded run plays**, as for a round (`lib/home`): a program
 *   home refused or lost the runner on is ended for good and waits no more.
 * - **Bounded.** One list, and at most `WEEK_READS_PER_EXCHANGE` weeks read,
 *   newest first: those the phone lacks, then those home holds another copy
 *   of, then those with a ticket still waiting on its run. One read and still
 *   to read (home can't give it, or its run hasn't come) gives way to one not
 *   read yet (TRN1, core-utils' `turns`). A week the phone can't read is not
 *   read again, until a build that reads more of the format asks once more.
 * - **Each answer is kept as it lands**, read fresh and written back at once.
 *
 * The exchange runs in the phone's Rust Rounds lane (apps/www
 * `lib/home-link/rust-rounds.ts`, LA15), after the rounds'; no screen waits
 * on it.
 */
import type { Ticket, Week } from "@rust-rounds/lib/formats/week"
import {
  upgradeWeek,
  WeekSchema,
  WeekV1Schema,
} from "@rust-rounds/lib/formats/week"
import type { RoundsHomePort } from "@rust-rounds/lib/home"
import { exchangeRounds } from "@rust-rounds/lib/home"
import { WEEKS_KEY } from "@rust-rounds/lib/play/keys"
import { readWeek, revisionProblems } from "@rust-rounds/lib/week-check"
import type { HomeCall, HomeExchanged, KeyedStorage } from "@some-ui/core-utils"
import {
  BUSY,
  createListeners,
  inSteps,
  openKept,
  readAs,
  readJson,
  turnsByOwner,
  unexpectedAnswer,
  writeKept,
} from "@some-ui/core-utils"
import type { ProgramRun, RustcRun } from "@some-ui/program-proof"
import { RustcRunSchema } from "@some-ui/program-proof"
import { z } from "zod"

/** The weeks home holds for this phone's person. */
const WEEKS_PATH = "/rust-weeks"

const weekPath = (id: string): string =>
  `${WEEKS_PATH}/${encodeURIComponent(id)}`

/** How many weeks one exchange reads from home, at most. */
export const WEEK_READS_PER_EXCHANGE = 4

export type HeldWeek = {
  readonly week: Week
  /** The SHA-256 home lists it by: the copy this phone keeps. */
  readonly sha256: string
  /** rustc's recorded result for each Rust ticket's program, by ticket. */
  readonly runs: Readonly<Partial<Record<string, RustcRun>>>
  /** Tickets home ended for good with no recording this phone can play. */
  readonly ended: ReadonlyArray<string>
}

export type WeeksHeld = {
  /** In the order they came: each exchange adds the weeks it reads newest first. */
  readonly weeks: ReadonlyArray<HeldWeek>
  /** Weeks home served that this phone can't read, as `unreadMark` writes one. */
  readonly unread: ReadonlyArray<string>
}

/** What `ticket`'s program did, whichever language it is in, or null when home has no run of it yet. */
export const runOf = (held: HeldWeek, ticket: Ticket): ProgramRun | null =>
  ticket.language === "typescript" ? ticket.ran : (held.runs[ticket.id] ?? null)

const NO_WEEKS: WeeksHeld = { weeks: [], unread: [] }

/**
 * What this build reads of a week, raised with each change to the format
 * that an older build refuses (2: a program's `language`, #4475). A week
 * marked unread under another number is asked for again, so a phone updated
 * after such a week came still gets it.
 */
const READS = 2

/** How a week this build can't read is remembered, so it isn't read every time. */
const unreadMark = (id: string, sha256: string): string =>
  `${id}@${sha256}/${String(READS)}`

/** `held` with the week marked, and the marks of builds before this one gone. */
const notRead = (held: WeeksHeld, id: string, sha256: string): WeeksHeld => ({
  ...held,
  unread: [
    ...held.unread.filter((mark) => mark.endsWith(`/${String(READS)}`)),
    unreadMark(id, sha256),
  ],
})

const HeldWeekSchema = z.object({
  // A week kept in its `/1` shape reads by `upgradeWeek`.
  week: z.union([WeekSchema, WeekV1Schema.transform(upgradeWeek)]),
  sha256: z.string(),
  runs: z.record(z.string(), RustcRunSchema),
  ended: z.array(z.string()),
})

const WeeksSchema = z.object({
  weeks: z.array(HeldWeekSchema),
  unread: z.array(z.string()),
})

const readWeeks = readJson((value) => {
  const parsed = WeeksSchema.safeParse(value)
  return parsed.success ? parsed.data : null
})

export type WeeksStore = {
  /** The weeks as stored now. */
  readonly held: () => WeeksHeld
  /** Keeps `held` in place of what is stored; false when not kept. */
  readonly hold: (held: WeeksHeld) => boolean
  /** Calls `listener` after each write through this store. Returns the stop. */
  readonly subscribe: (listener: () => void) => () => void
}

/** The weeks kept in `storage`; with none, nothing is kept. */
export function keptWeeks(storage: KeyedStorage | null): WeeksStore {
  const listeners = createListeners()
  return {
    held: () => openKept(storage, WEEKS_KEY, readWeeks, NO_WEEKS).value,
    hold: (held): boolean => {
      const kept = writeKept(storage, WEEKS_KEY, held, readWeeks)
      if (kept) listeners.notify()
      return kept
    },
    subscribe: (listener) => listeners.add(listener),
  }
}

/** The week this phone holds under `id`, if it holds one. */
export const heldWeek = (held: WeeksHeld, id: string): HeldWeek | null =>
  held.weeks.find((each) => each.week.id === id) ?? null

const EntrySchema = z.object({ id: z.string(), sha256: z.string() })
const ListSchema = z.object({ weeks: z.array(EntrySchema) })

const WeekWithRunsSchema = z.object({
  id: z.string(),
  sha256: z.string(),
  week: z.unknown(),
  tickets: z.array(
    z.object({
      ticket: z.string(),
      runs: z.array(z.object({ ended: z.string(), rustc: z.unknown() })),
    })
  ),
})

type WeekFromHome = z.infer<typeof WeekWithRunsSchema>

/** Whether a held week still has a ticket waiting on its run. */
const waits = (held: HeldWeek): boolean =>
  held.week.tickets.some(
    (ticket) => runOf(held, ticket) === null && !held.ended.includes(ticket.id)
  )

/** Whose turn it is to be read: one home can't give keeps none behind it (TRN1). */
const turnsOf = turnsByOwner(WEEK_READS_PER_EXCHANGE)

/** The weeks still to read from home, as listed (newest first). */
function weeksToRead(
  held: WeeksHeld,
  listed: ReadonlyArray<z.infer<typeof EntrySchema>>
): Array<string> {
  const lacking: Array<string> = []
  const revised: Array<string> = []
  const unrun: Array<string> = []
  for (const { id, sha256 } of listed) {
    if (held.unread.includes(unreadMark(id, sha256))) continue
    const mine = heldWeek(held, id)
    if (mine === null) lacking.push(id)
    else if (mine.sha256 !== sha256) revised.push(id)
    else if (waits(mine)) unrun.push(id)
  }
  return [...lacking, ...revised, ...unrun]
}

/** The first run home recorded of a program, as the phone reads one. */
function recorded(
  runs: WeekFromHome["tickets"][number]["runs"]
): RustcRun | null {
  for (const run of runs) {
    if (run.ended !== "recorded") continue
    const read = RustcRunSchema.safeParse(run.rustc)
    if (read.success) return read.data
  }
  return null
}

/** `held` with what home holds of one week added (the module's rules). */
function takeFromHome(held: WeeksHeld, from: WeekFromHome): WeeksHeld {
  const reading = readWeek(from.week)
  if (!reading.ok || reading.week.id !== from.id) {
    return notRead(held, from.id, from.sha256)
  }
  const mine = heldWeek(held, from.id)
  const same = mine?.sha256 === from.sha256 ? mine : null
  if (
    mine !== null &&
    same === null &&
    revisionProblems(mine.week, reading.week).length > 0
  )
    return notRead(held, from.id, from.sha256)
  const base: HeldWeek =
    same ??
    (mine === null
      ? { week: reading.week, sha256: from.sha256, runs: {}, ended: [] }
      : { ...mine, week: reading.week, sha256: from.sha256 })
  const runs: Partial<Record<string, RustcRun>> = { ...base.runs }
  const ended = new Set(base.ended)
  // A home from before RR41 may hold rustc's word on a TypeScript program:
  // the ticket's own run is the one that counts.
  const tickets = new Set(
    base.week.tickets.flatMap((ticket) =>
      ticket.language === "typescript" ? [] : [ticket.id]
    )
  )
  for (const { ticket, runs: kept } of from.tickets) {
    if (!tickets.has(ticket) || runs[ticket] !== undefined) continue
    const run = recorded(kept)
    // Every run home keeps has ended: refused, the runner lost twice, or
    // recorded in a shape this phone can't read.
    if (run !== null) runs[ticket] = run
    else if (kept.length > 0) ended.add(ticket)
  }
  const next: HeldWeek = { ...base, runs, ended: [...ended] }
  return mine === null
    ? { ...held, weeks: [...held.weeks, next] }
    : {
        ...held,
        weeks: held.weeks.map((each) => (each === mine ? next : each)),
      }
}

/**
 * A week as home serves it (`GET /rust-weeks/<id>`, parsed), read as the
 * phone would hold it fresh: through the same door, `readWeek`, with each
 * ticket's recorded run. Null when the phone couldn't read it. Home's essay
 * recorder draws the week's cards from this (RR31, #3288).
 */
export function heldFromHome(value: unknown): HeldWeek | null {
  const from = WeekWithRunsSchema.safeParse(value)
  if (!from.success) return null
  return takeFromHome(NO_WEEKS, from.data).weeks[0] ?? null
}

const FORGOTTEN: HomeExchanged = { kind: "forgotten" }

/** The phone could not keep what it was sent: its own fault, said as such. */
const NOT_KEPT: HomeExchanged = { kind: "failed", why: "fault" }

/** One exchange through `send`: what home holds of the weeks comes back. */
export async function exchangeWeeks(
  store: WeeksStore,
  send: HomeCall
): Promise<HomeExchanged> {
  const list = await send("GET", WEEKS_PATH)
  if (list.status === 401) return FORGOTTEN
  if (list.status !== 200) return unexpectedAnswer("the weeks", list.status)
  const listed = readAs(ListSchema, list.body)
  if (listed === null) return { kind: "failed", why: "the weeks: unreadable" }

  let failed: number | null = null
  const turns = turnsOf(store)
  for (const id of turns.next(weeksToRead(store.held(), listed.weeks))) {
    // Before the answer: one that never comes ends this exchange, not the next.
    turns.asked(id)
    const answer = await send("GET", weekPath(id))
    if (answer.status === 401) return FORGOTTEN
    // Home asks to be left alone: the rest keep their turns.
    if (BUSY.has(answer.status)) {
      return unexpectedAnswer("a week", answer.status)
    }
    if (answer.status === 404) continue
    if (answer.status !== 200) {
      failed ??= answer.status
      continue
    }
    const from = readAs(WeekWithRunsSchema, answer.body)
    const now = store.held()
    const sha256 = listed.weeks.find((each) => each.id === id)?.sha256 ?? ""
    const next =
      from === null ? notRead(now, id, sha256) : takeFromHome(now, from)
    if (next !== now && !store.hold(next)) return NOT_KEPT
  }
  return failed === null
    ? { kind: "synced" }
    : unexpectedAnswer("a week", failed)
}

/**
 * The lane's run: the rounds' exchange, then the weeks', which needs nothing
 * of it (STEP1). Throws what `send` throws.
 */
export async function exchangeRustRounds(
  rounds: RoundsHomePort,
  weeks: WeeksStore,
  send: HomeCall
): Promise<HomeExchanged> {
  return inSteps([
    (): Promise<HomeExchanged> => exchangeRounds(rounds, send),
    (): Promise<HomeExchanged> => exchangeWeeks(weeks, send),
  ])
}
