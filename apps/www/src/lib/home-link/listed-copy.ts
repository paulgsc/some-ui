/**
 * Home's copy of a kind home lists and then gives one by one (HOME-STATE
 * HS4, #4050): LeetType's sessions, Rust Rounds' sittings. Over the one
 * runtime (`./home-copy`), whose rules it keeps:
 *
 * - A read asks for home's list, then for each session the list names that
 *   this phone neither holds itself nor has read as it is now, newest first,
 *   one request each and at most `A_READ` of them, so a phone's first read
 *   of a long history holds the link only briefly; the older ones come with
 *   the next reads. One home answered for but couldn't give is asked again
 *   after the rest, so it never keeps an older one from being read. `mark` is what the list says of
 *   a session that moves when the session grows (its count of events, its
 *   hash), so one still being played on another phone is read again once it
 *   has grown.
 * - Each session read is remembered by its mark even past the bytes the copy
 *   keeps, so what the copy let go is not asked for again.
 */
import { isRecord } from "@some-ui/core-utils"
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

/**
 * The most each such copy keeps, as JSON (C2852). It shares the page's
 * storage with this phone's own logs, which it must never crowd out.
 */
const LISTED_MAX_BYTES = 512 * 1024

/** Each session read, by its id: the mark it had. */
type Marks = Readonly<Record<string, string>>

export type ListedSpec = Pick<
  CopySpec<Listed, Marks>,
  "key" | "own" | "order" | "storage" | "inFront" | "pairing" | "watchPairing"
> & {
  readonly askList: () => Promise<Asked>
  readonly list: z.ZodType<ReadonlyArray<Listed>>
  readonly askOne: (id: string) => Promise<Asked>
  readonly one: z.ZodType<Held>
  /** The bytes the copy keeps, for a test. */
  readonly maxBytes?: number
}

/** What the app, or a test, hands a kind's copy: all but what the kind says itself. */
export type ListedPorts = Omit<ListedSpec, "list" | "one" | "order">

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
  const { askList, list, askOne, one, ...ports } = spec
  /** What home answered for and couldn't give, on this page load. */
  const failed = new Set<string>()
  return homeCopy<Listed, Marks>({
    ...ports,
    maxBytes: ports.maxBytes ?? LISTED_MAX_BYTES,
    pages: async (through) => {
      const read = await readHome(askList, list, ports.inFront)
      if (read.kind !== "read") return []
      const own = ports.own()
      return read.value
        .filter(({ id, mark }) => !own.has(id) && through?.[id] !== mark)
        .sort(
          (a, b) =>
            Number(failed.has(a.id)) - Number(failed.has(b.id)) ||
            b.at.localeCompare(a.at)
        )
        .slice(0, A_READ)
    },
    apart: true,
    ask: async ({ id }) => {
      const asked = await askOne(id)
      // Until `through` hears it was read.
      if (asked.kind === "answered") failed.add(id)
      return asked
    },
    through: ({ id, mark }, was) => {
      failed.delete(id)
      return { ...was, [id]: mark }
    },
    answer: one.transform((held) => [held]),
    // Home only ever adds to a session, so the longer one is the fuller.
    grows: (held, got) => lengthOf(got) > lengthOf(held),
    // A session is one phone's whole: none of it stays with the phone that made it.
    takes: () => true,
    readThrough: readMarks,
  })
}
