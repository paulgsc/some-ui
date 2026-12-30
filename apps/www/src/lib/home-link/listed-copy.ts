/**
 * Home's copy of a kind home lists and then gives one by one (HOME-STATE
 * HS4, #4050): LeetType's sessions, Rust Rounds' sittings. Over the one
 * runtime (`./home-copy`), whose rules it keeps:
 *
 * - A read asks for home's list, then for each session the list names that
 *   this phone neither holds itself nor has read as it is now, newest first,
 *   one request each and at most `A_READ` of them, so a phone's first read
 *   of a long history holds the link only briefly; the older ones come with
 *   the next reads. `mark` is what the list says of a session that moves
 *   when the session grows (its count of events, its hash), so one still
 *   being played on another phone is read again once it has grown.
 * - One home couldn't give is passed over, and on this page load each read
 *   asks again for one such, the one asked longest ago, so they never keep
 *   the rest from being read. Home saying it is busy ends the read.
 * - Each session read is remembered by its mark even past the bytes the copy
 *   keeps, so what the copy let go is not asked for again; nor is one this
 *   phone played, taken in as it left it (`adopt`), until the copy itself
 *   has gone and is read from the start.
 */
import { BUSY, createTurns, isRecord } from "@some-ui/core-utils"
import type { z } from "zod"

import type { CopySpec, Held, HomeCopy } from "./home-copy"
import { homeCopy } from "./home-copy"
import { readHome } from "./home-read"
import type { Asked } from "./while-busy"

/** What home's list says of one session. */
export type Listed = {
  readonly id: string
  /** Moves when the session grows. */
  readonly mark: string
  /** When it was played: the newest is read first. */
  readonly at: string
}

/** The most sessions one read asks for (C2853): both kinds' reads together fit the link's burst (`./pace`). */
export const A_READ = 8

/** Each session read, by its id: the mark it had. */
type Marks = Readonly<Record<string, string>>

export type ListedSpec = Pick<
  CopySpec<Listed, Marks>,
  | "key"
  | "own"
  | "order"
  | "maxBytes"
  | "storage"
  | "inFront"
  | "pairing"
  | "watchPairing"
> & {
  readonly askList: () => Promise<Asked>
  readonly list: z.ZodType<ReadonlyArray<Listed>>
  /** Told each list home gives, under the pairing it was asked under. */
  readonly listed?: (all: ReadonlyArray<Listed>, under: string) => void
  readonly askOne: (id: string) => Promise<Asked>
  readonly one: z.ZodType<Held>
}

/** What the app, or a test, hands a kind's copy: all but what the kind says itself. */
export type ListedPorts = Omit<
  ListedSpec,
  "list" | "one" | "order" | "maxBytes"
>

/**
 * The mark of a session this phone played, taken in as it left (`adopt`):
 * home held it as it was then, and only this phone would have added to it. A
 * phone put back from an older backup may have had less of it than home; what
 * it lacked is read once the copy is.
 */
const OURS = "ours"

const lengthOf = (held: Held): number => JSON.stringify(held).length

const readMarks = (value: unknown): Marks | null =>
  isRecord(value)
    ? Object.fromEntries(
        Object.entries(value).flatMap(([id, mark]) =>
          typeof mark === "string" ? [[id, mark] as const] : []
        )
      )
    : null

export function listedCopy(spec: ListedSpec): HomeCopy {
  const { askList, list, listed, askOne, one, ...ports } = spec
  /** What home couldn't give on this page load gives way to the rest (TRN1). */
  const turns = createTurns(A_READ, 1)
  return homeCopy<Listed, Marks>({
    ...ports,
    pages: async (through) => {
      const under = ports.pairing()
      const read = await readHome(askList, list, ports.inFront)
      if (read.kind !== "read") return null
      const now = ports.pairing()
      if (
        listed !== undefined &&
        under.kind === "paired" &&
        now.kind === "paired" &&
        under.id === now.id
      )
        listed(read.value, under.id)
      const own = ports.own()
      const lacking = read.value
        .filter(
          ({ id, mark }) =>
            !own.has(id) && through?.[id] !== mark && through?.[id] !== OURS
        )
        .sort((a, b) => b.at.localeCompare(a.at))
      const next = new Set(turns.next(lacking.map(({ id }) => id)))
      // Newest first still, so the first with no room leaves only older ones.
      return lacking.filter(({ id }) => next.has(id))
    },
    apart: true,
    ask: async ({ id }) => {
      const asked = await askOne(id)
      if (asked.kind !== "answered") return asked
      // Home asks to be left alone: nothing more is asked in this read.
      if (BUSY.has(asked.answer.status)) return { kind: "unreachable" }
      // Until `through` hears it was read.
      turns.asked(id)
      return asked
    },
    through: ({ id, mark }, was) => {
      turns.had(id)
      return { ...was, [id]: mark }
    },
    adopted: (records, was) => ({
      ...was,
      ...Object.fromEntries(records.map(({ id }) => [id, OURS])),
    }),
    answer: one.transform((held) => [held]),
    // Home only ever adds to a session, so the longer one is the fuller.
    grows: (held, got) => lengthOf(got) > lengthOf(held),
    // A session is one phone's whole: none of it stays with the phone that made it.
    takes: () => true,
    readThrough: readMarks,
  })
}
