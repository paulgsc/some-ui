import { addDays, pacificDay } from "@some-ui/core-utils"
import { z } from "zod"

import { type MailRun, RunInstantSchema, runName } from "./mail-run"
import { parseWith, type Parsed } from "./shared"

/**
 * Which messages the mail check has settled (#4553, C3093), so every new one
 * in the inbox is accounted for. Each check leaves lists of the provider's
 * message ids, each with a coarse class and nothing of the message but the last
 * day of an ask that couldn't be kept (`asksLeft`), in the
 * mailbox's `run` folder, a list only after the files its messages gave are
 * kept: what stops halfway stays unread, and the next check reads it.
 *
 * `coverage` decides by code what is still unread, from the inbox as the
 * connector listed it and the lists kept. The model only copies the listing
 * and reads the messages it is given.
 *
 * What it can't know: the connector never returns Spam, nor says how many
 * messages it held back as suspicious, so it covers what it lists. A message
 * I archive before it is read is passed over, though a check failed to read it.
 */

const LIST_ROUTINE = "mailseen"
/** The most messages one list holds. */
const MAX_ENTRIES = 200
/** The most messages one check reads (C771); the oldest go first, the rest next time. */
export const MAX_UNREAD_PER_RUN = 150
/**
 * Policy (C3220): the most messages from before the start day one check reads,
 * once every new one is settled. The oldest go first, so an application is
 * known before what came of it.
 */
export const MAX_OLDER_PER_RUN = 30
/**
 * Policy (C771): how many days before the last check the next lists again, so
 * a message that reached the inbox late (moved out of Spam, say) is met. One
 * later than that is not.
 */
const OVERLAP_DAYS = 14

export const MessageIdSchema = z.string().regex(/^[0-9a-f]{1,32}$/)

/**
 * What a message came to:
 * - `asks`: it asks something of me, and what it asks is kept;
 * - `nothing-to-do`: about a job and asks nothing: a confirmation, a
 *   rejection and a view are one class, never told apart (C1896);
 * - `unrelated`: about no job of mine;
 * - `unsure`: read, and left as it was, since what it is can't be told;
 * - `failed`: it couldn't be read or kept, so the next check reads it again.
 */
const CLASSES = [
  "asks",
  "nothing-to-do",
  "unrelated",
  "unsure",
  "failed",
] as const

const SeenSchema = z.strictObject({
  schema: z.literal("some-ui.routine-run/1"),
  routine: z.literal(LIST_ROUTINE),
  /** When the check started. */
  startedAt: RunInstantSchema,
  /** When this list was written. */
  at: RunInstantSchema,
  entries: z
    .array(
      z.strictObject({
        id: MessageIdSchema,
        is: z.enum(CLASSES),
        /** What settled it: its sender and subject alone, or its text. */
        by: z.enum(["listing", "opened"]),
        /**
         * Of an `unsure` one: it surely asks something of me, and nothing in
         * it may be a decision or news (`asksLeft`). `until` is the last day
         * it gives, or null.
         */
        asks: z.strictObject({ until: z.iso.date().nullable() }).optional(),
      })
    )
    .min(1)
    .max(MAX_ENTRIES),
})

export type Seen = z.infer<typeof SeenSchema>

export function parseSeen(raw: string): Parsed<Seen> {
  return parseWith(SeenSchema, "a list of settled messages", raw)
}

/** `run-mailseen-<stamp>.json`, the stamp being when it was written, in UTC to the second. */
export const seenFileName = (at: string): string => runName(LIST_ROUTINE, at)

/** What is wrong with a list about to be put as `name`, beyond its schema. */
export function seenFindings(list: Seen, name: string): ReadonlyArray<string> {
  const findings: Array<string> = []
  if (name !== seenFileName(list.at)) {
    findings.push(`The file must be named ${seenFileName(list.at)}.`)
  }
  if (Date.parse(list.at) < Date.parse(list.startedAt)) {
    findings.push("A list is written after its check started.")
  }
  if (new Set(list.entries.map((e) => e.id)).size !== list.entries.length) {
    findings.push("Each message is in a list once.")
  }
  if (list.entries.some((e) => e.by === "listing" && e.is !== "unrelated")) {
    findings.push(
      "Only an unrelated message is settled by its sender and subject: open any other."
    )
  }
  if (list.entries.some((e) => e.asks !== undefined && e.is !== "unsure")) {
    findings.push("Only an unsure message says that it asks and wasn't kept.")
  }
  return findings
}

/**
 * The inbox as the connector listed it, one page after another: threads, each
 * with how many messages it says it has and those that were seen.
 */
const ListingSchema = z.strictObject({
  /** The day the search asked from (`after:`). */
  from: z.iso.date(),
  pages: z.array(
    z.strictObject({
      /** The token the page was asked with; null for the first. */
      asked: z.string().min(1).nullable(),
      /** The token of the page after it; null for the last. */
      next: z.string().min(1).nullable(),
      threads: z.array(
        z.strictObject({
          id: z.string().min(1),
          count: z.int().min(1),
          messages: z.array(
            z.strictObject({
              id: MessageIdSchema,
              /** The day it came, in America/Los_Angeles. */
              on: z.iso.date(),
              /** Whether it is in the inbox: a thread also holds my own. */
              inbox: z.boolean(),
            })
          ),
        })
      ),
    })
  ),
})

export type Listing = z.infer<typeof ListingSchema>

export function parseListing(raw: string): Parsed<Listing> {
  return parseWith(ListingSchema, "a listing of the inbox", raw)
}

/**
 * The day a check lists the inbox from: `OVERLAP_DAYS` before the last that
 * listed it began, or since something was still unread after it, whichever is
 * earlier; never before `start`, the day the coverage began. With none yet,
 * `start`. One that never listed the inbox (`found` null) says nothing of it.
 */
export function listFrom(start: string, runs: ReadonlyArray<MailRun>): string {
  const last = runs
    .filter((r) => r.found !== null)
    .reduce<MailRun | null>(
      (held, r) =>
        held === null || Date.parse(r.startedAt) > Date.parse(held.startedAt)
          ? r
          : held,
      null
    )
  if (last === null) return start
  const back = addDays(pacificDay(new Date(last.startedAt)), -OVERLAP_DAYS)
  const from =
    last.unreadSince !== null && last.unreadSince < back
      ? last.unreadSince
      : back
  return from < start ? start : from
}

export type Coverage = {
  /** What keeps the listing from being whole, to fix before anything is read. */
  readonly problems: ReadonlyArray<string>
  /** The messages to read now, oldest first, at most `MAX_UNREAD_PER_RUN`. */
  readonly unread: ReadonlyArray<string>
  /** How many more wait for a later check. */
  readonly later: number
  /**
   * The day of the oldest message still unread, null with none; `from` while
   * the listing isn't whole, since what it missed can be of any day.
   */
  readonly unreadSince: string | null
}

export type Class = (typeof CLASSES)[number]

/** What stands of each message in `lists`: its newest entry; of two in one second, a settled one. */
export function verdictsOf(
  lists: ReadonlyArray<Seen>
): ReadonlyMap<string, Class> {
  const newest = new Map<string, { at: number; is: Class }>()
  for (const { at, entries } of lists) {
    for (const { id, is } of entries) {
      const held = newest.get(id)
      if (
        held === undefined ||
        Date.parse(at) > held.at ||
        (Date.parse(at) === held.at && held.is === "failed")
      )
        newest.set(id, { at: Date.parse(at), is })
    }
  }
  return new Map([...newest].map(([id, { is }]) => [id, is]))
}

/** When an ask left in the inbox is told of: this long after it was first left (C3221). */
const TOLD_AFTER_MS = 24 * 60 * 60 * 1000

/** Whether `MAIL-EVERY.md` has such an ask told of: its line reads exactly so. */
export const isAsksLeftOn = (text: string): boolean =>
  text.split("\n").includes("**Tell of an ask left in my inbox: on.**")

/** The messages whose newest entry says they ask something of me and weren't kept, each with that entry's last day and check, and when it was first left so. */
function leftAsks(lists: ReadonlyArray<Seen>): ReadonlyMap<
  string,
  {
    readonly until: string | null
    readonly at: number
    readonly began: number
    /** When the check of the newest entry began. */
    readonly lastBegan: number
  }
> {
  const entries = lists
    .flatMap(({ at, startedAt, entries: of }) =>
      of.map((e) => ({
        ...e,
        at: Date.parse(at),
        began: Date.parse(startedAt),
      }))
    )
    .sort((a, b) => a.at - b.at)
  const first = new Map<string, (typeof entries)[number]>()
  const last = new Map<string, (typeof entries)[number]>()
  for (const e of entries) {
    last.set(e.id, e)
    if (e.asks !== undefined && !first.has(e.id)) first.set(e.id, e)
  }
  return new Map(
    [...last].flatMap(([id, { is, asks, began: lastBegan }]) => {
      const since = first.get(id)
      return is !== "unsure" || asks === undefined || since === undefined
        ? []
        : [
            [
              id,
              {
                until: asks.until,
                at: since.at,
                began: since.began,
                lastBegan,
              },
            ],
          ]
    })
  )
}

/**
 * The asks left in the inbox (`asksLeft`), for a check to read again after all
 * that is new. They are settled, so none counts as unread since any day: one
 * may never be kept. None is from before `start`: older mail is read once.
 */
export function asksToTryAgain(
  listing: Listing,
  lists: ReadonlyArray<Seen>,
  start: string
): ReadonlyArray<string> {
  const left = leftAsks(lists)
  const inInbox = listing.pages
    .flatMap((p) => p.threads.flatMap((t) => t.messages))
    .flatMap((m) => (m.inbox && m.on >= start ? [m.id] : []))
  return [...new Set(inInbox)].filter((id) => left.has(id))
}

/** How many of those the check that began at `startedAt` came to: its record's `found` counts them. */
export function triedAgain(
  lists: ReadonlyArray<Seen>,
  startedAt: string
): number {
  const began = Date.parse(startedAt)
  const before = leftAsks(lists.filter((l) => Date.parse(l.startedAt) < began))
  const own = verdictsOf(lists.filter((l) => Date.parse(l.startedAt) === began))
  return [...own.keys()].filter((id) => before.has(id)).length
}

/**
 * Whether the phone is to say that an email asking something of me couldn't be
 * kept and is still in my inbox (C3221), by the check that began at
 * `startedAt`, as of `now`. It is one yes or no. Any other mail left `unsure`
 * may be a rejection, and the phone is told nothing of it (C1896).
 *
 * It is yes only by a check that has read all that is new (`isAllRead`), since
 * what it hasn't may turn me down, and only for an email it read again itself
 * (`asksToTryAgain`), its entry still saying that it `asks`: one it finds later
 * mail of that company to says so no more. The inbox still lists it, its last
 * day hasn't passed, and its thread has no other message from that day on. It
 * is told from a day after it was first left, or from the next check when it
 * gives a day sooner than that.
 */
export function asksLeft(
  listing: Listing,
  lists: ReadonlyArray<Seen>,
  {
    startedAt,
    now,
    isAllRead,
  }: {
    readonly startedAt: string
    readonly now: Date
    readonly isAllRead: boolean
  }
): boolean {
  if (!isAllRead) return false
  const began = Date.parse(startedAt)
  const left = leftAsks(lists)
  return listing.pages
    .flatMap((p) => p.threads)
    .some(({ messages }) =>
      messages.some(({ id, on, inbox }) => {
        const ask = left.get(id)
        if (ask?.lastBegan !== began || !inbox) return false
        if (messages.some((m) => m.id !== id && m.on >= on)) return false
        const { until } = ask
        if (until !== null && until < pacificDay(now)) return false
        const due = ask.at + TOLD_AFTER_MS
        return (
          now.getTime() >= due ||
          (until !== null &&
            until <= pacificDay(new Date(due)) &&
            ask.began < began)
        )
      })
    )
}

/**
 * What the check that began at `startedAt` reached, for its run record
 * (`./mail-run`): how many ask something, how many need nothing of me, job
 * or not, and how many are still not settled.
 */
export function reachedBy(
  lists: ReadonlyArray<Seen>,
  startedAt: string
): Pick<MailRun, "reached" | "classes" | "unsettled"> {
  const own = [
    ...verdictsOf(lists.filter((l) => l.startedAt === startedAt)).values(),
  ]
  const count = (...of: ReadonlyArray<Class>): number =>
    own.filter((is) => of.includes(is)).length
  return {
    reached: own.length,
    classes: {
      waits: count("asks"),
      "nothing-to-do": count("nothing-to-do", "unrelated"),
    },
    unsettled: count("unsure", "failed"),
  }
}

/**
 * What is still unread, of the inbox as listed and the lists kept, but for
 * mail from before `start`, never reviewed. A message
 * whose newest entry says `failed` is unread again; a page or a message that
 * came twice counts once. Read again at the end of a check, with its own
 * lists, it says what the check left.
 */
export function coverage(
  listing: Listing,
  { start, from }: { readonly start: string; readonly from: string },
  lists: ReadonlyArray<Seen>
): Coverage {
  const problems = problemsOf(listing, from)
  const unread = unsettledIn(listing, lists, (on) => on >= start)
  return {
    problems,
    unread: unread.slice(0, MAX_UNREAD_PER_RUN).map(([id]) => id),
    later: Math.max(0, unread.length - MAX_UNREAD_PER_RUN),
    unreadSince: problems.length > 0 ? from : (unread[0]?.[1] ?? null),
  }
}

/** What keeps `listing`, asked from `from`, from being whole. */
function problemsOf(listing: Listing, from: string): ReadonlyArray<string> {
  const { pages } = listing
  return [
    ...(listing.from === from
      ? []
      : [`List from ${from}, not ${listing.from}.`]),
    ...(pages.length === 0 ? ["No page was listed."] : []),
    ...pages.flatMap((page, i) =>
      page.asked === (i === 0 ? null : pages[i - 1]?.next)
        ? []
        : [`Page ${String(i + 1)} doesn't follow the one before it.`]
    ),
    ...(pages.at(-1)?.next == null ? [] : ["There is a page after the last."]),
    ...pages.flatMap((page) =>
      page.threads.flatMap((t) =>
        new Set(t.messages.map((m) => m.id)).size < t.count
          ? [`Thread ${t.id} has more messages: open it for the rest.`]
          : []
      )
    ),
  ]
}

/** The messages of `listing` in the inbox that no list has settled, of the days `isOf` takes, oldest first. */
function unsettledIn(
  { pages }: Listing,
  lists: ReadonlyArray<Seen>,
  isOf: (on: string) => boolean
): ReadonlyArray<readonly [id: string, on: string]> {
  const verdicts = verdictsOf(lists)
  const days = new Map<string, string>()
  for (const { id, on, inbox } of pages.flatMap((p) =>
    p.threads.flatMap((t) => t.messages)
  )) {
    const is = verdicts.get(id)
    // One older than `from` shows with a newer one of its thread.
    if (inbox && isOf(on) && (is === undefined || is === "failed"))
      days.set(id, on)
  }
  return [...days].sort(
    ([a, x], [b, y]) => x.localeCompare(y) || a.localeCompare(b)
  )
}

const dayIn = (text: string, line: RegExp): string | null => {
  const day = z.iso.date().safeParse(line.exec(text)?.[1])
  return day.success ? day.data : null
}

/** The day `MAIL-EVERY.md` accounts for every message from; null while its line says anything but a day. */
export const startFrom = (text: string): string | null =>
  dayIn(text, /^\*\*Start day: (\d{4}-\d{2}-\d{2})\.\*\*$/m)

/** The day it has older mail read from, once, or null (C3220). */
export const olderFrom = (text: string): string | null =>
  dayIn(text, /^\*\*Older mail from: (\d{4}-\d{2}-\d{2})\.\*\*$/m)

/** The mail from before the start day, back to an older one, listed apart from the new (C3220). */
export type Older = {
  /** What keeps its own listing from being whole. */
  readonly problems: ReadonlyArray<string>
  /** The messages to read now, oldest first, at most `MAX_OLDER_PER_RUN`. */
  readonly older: ReadonlyArray<string>
  /** How many are still to read, `older` among them; null while the listing isn't whole. */
  readonly olderLeft: number | null
}

/** What of it is still to read: none for now while `isNewLeft`, since new mail goes first. */
export function olderCoverage(
  listing: Listing,
  {
    start,
    older,
    isNewLeft,
  }: {
    readonly start: string
    readonly older: string
    readonly isNewLeft: boolean
  },
  lists: ReadonlyArray<Seen>
): Older {
  const problems = problemsOf(listing, older)
  const left = unsettledIn(listing, lists, (on) => on >= older && on < start)
  return {
    problems,
    older: isNewLeft ? [] : left.slice(0, MAX_OLDER_PER_RUN).map(([id]) => id),
    olderLeft: problems.length > 0 ? null : left.length,
  }
}

/**
 * How many older messages of `listing` the check that began at `startedAt`
 * came to. Its record's `found` counts those, and no older one it left.
 */
export function olderReached(
  listing: Listing,
  start: string,
  lists: ReadonlyArray<Seen>,
  startedAt: string
): number {
  const own = verdictsOf(lists.filter((l) => l.startedAt === startedAt))
  return new Set(
    listing.pages
      .flatMap((p) => p.threads.flatMap((t) => t.messages))
      .filter((m) => m.on < start && own.has(m.id))
      .map((m) => m.id)
  ).size
}
