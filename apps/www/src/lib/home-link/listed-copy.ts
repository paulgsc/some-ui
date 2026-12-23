/**
 * Home's copy of a kind home lists and then gives one by one (HOME-STATE
 * HS4, #4050): LeetType's sessions, Rust Rounds' sittings. Over the one
 * runtime (`./home-copy`), whose rules it keeps:
 *
 * - A read asks for home's list, then for each session the list names that
 *   this phone neither holds itself nor has read as it is now, newest first,
 *   one request each. `mark` is what the list says of a session that moves
 *   when the session grows (its count of events, its hash), so one still
 *   being played on another phone is read again once it has grown, and one
 *   that hasn't costs nothing.
 * - Each session read is remembered by its mark even past the bytes the copy
 *   keeps, so what the copy let go is not asked for at every read.
 * - One home can't give is passed over (`apart`).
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
  /** When it was last added to, or started: what orders the reads. */
  readonly at: string
}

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
  readonly askOne: (id: string) => Promise<Asked>
  readonly one: z.ZodType<Held>
}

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
  return homeCopy<Listed, Marks>({
    ...ports,
    pages: async (through) => {
      const read = await readHome(askList, list, ports.inFront)
      if (read.kind !== "read") return []
      const own = ports.own()
      return read.value
        .filter(({ id, mark }) => !own.has(id) && through?.[id] !== mark)
        .sort((a, b) => b.at.localeCompare(a.at))
    },
    apart: true,
    ask: ({ id }) => askOne(id),
    through: ({ id, mark }, was) => ({ ...was, [id]: mark }),
    answer: one.transform((held) => [held]),
    // Home only ever adds to a session, so the longer one is the fuller.
    grows: (held, got) => lengthOf(got) > lengthOf(held),
    // A session is one phone's whole: none of it stays with the phone that made it.
    takes: () => true,
    readThrough: readMarks,
  })
}
