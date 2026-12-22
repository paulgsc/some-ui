/**
 * The readings this phone keeps (RR40, paulgsc/some-ui#4156): each week's
 * published chapters (`lib/formats/chapter`), downloaded once and kept, so a
 * reading opens with no network and no home. Home holds no copy.
 *
 * They are content given to practise on, never the record: first in, first
 * out at their kind's cap (`CONTENT_CACHES.readings`). What leaves is still
 * published, and comes back when its week is opened with a connection.
 *
 * `takeReadings` fetches a week's when the phone lacks a chapter one of its
 * tickets names, a folded-in ticket's included. The Rust Rounds lane does it
 * for the weeks it holds, and an open week's screen for its own
 * (`weekReadings`).
 */
import type { Chapter, ReadingsFile } from "@rust-rounds/lib/formats/chapter"
import { ReadingsFileSchema } from "@rust-rounds/lib/formats/chapter"
import type { Week } from "@rust-rounds/lib/formats/week"
import { READINGS_KEY } from "@rust-rounds/lib/play/keys"
import type { KeyedStorage } from "@some-ui/core-utils"
import {
  assertNever,
  CONTENT_CACHES,
  contentRoomFor,
  createListeners,
  openKept,
  readJson,
  writeKept,
} from "@some-ui/core-utils"
import { z } from "zod"

/** What asking for a week's published readings came to; asking never rejects. */
export type ReadingsAnswer =
  | { readonly kind: "file"; readonly body: unknown }
  /** No connection, none published yet, or an answer that isn't one. */
  | { readonly kind: "missed" }

export type AskReadings = (week: string) => Promise<ReadingsAnswer>

const readKept = readJson((value) => {
  const parsed = z.array(ReadingsFileSchema).safeParse(value)
  return parsed.success ? parsed.data : null
})

/** Every week's readings this phone keeps. */
export const readingsKept = (
  storage: KeyedStorage | null
): ReadonlyArray<ReadingsFile> =>
  openKept<ReadonlyArray<ReadingsFile>>(storage, READINGS_KEY, readKept, [])
    .value

const keptFor = (
  storage: KeyedStorage | null,
  week: string
): ReadingsFile | null =>
  readingsKept(storage).find((file) => file.week === week) ?? null

/** A week's id as a number that grows with time: `2027-w02` is 202702. */
const ageOf = (file: ReadingsFile): number =>
  Number(file.week.replace("-w", ""))

/** Keeps `file` in place of its week's, making room at the cap; a phone that can't keep it still reads it now. */
function keep(storage: KeyedStorage | null, file: ReadingsFile): void {
  const others = readingsKept(storage).filter(({ week }) => week !== file.week)
  // Every one is still published, so any may go.
  const leaves = contentRoomFor("readings", others, 1, () => true, ageOf) ?? []
  writeKept(
    storage,
    READINGS_KEY,
    [...others.filter((each) => !leaves.includes(each)), file],
    readKept
  )
}

/** Whether `file` lacks a chapter one of `week`'s tickets names. */
const lacks = (week: Week, file: ReadingsFile | null): boolean =>
  week.tickets
    .flatMap((ticket) => ticket.readings ?? [])
    .some(({ chapter }) => !file?.chapters.some(({ id }) => id === chapter))

/** `week`'s readings, asked for and kept when this phone lacks one; what it has either way. */
async function takeReadings(
  storage: KeyedStorage | null,
  week: Week,
  ask: AskReadings
): Promise<ReadingsFile | null> {
  const mine = keptFor(storage, week.id)
  if (!lacks(week, mine)) return mine
  const answer = await ask(week.id)
  if (answer.kind === "missed") return mine
  const read = ReadingsFileSchema.safeParse(answer.body)
  if (!read.success || read.data.week !== week.id) return mine
  keep(storage, read.data)
  return read.data
}

/**
 * The readings of the newest of `weeks` this phone has room for, one after
 * another: the lane's own, so a week that came from home reads anywhere.
 */
export async function takeAllReadings(
  storage: KeyedStorage | null,
  weeks: ReadonlyArray<Week>,
  ask: AskReadings
): Promise<void> {
  const newest = [...weeks]
    .sort((a, b) => (a.id < b.id ? 1 : -1))
    .slice(0, CONTENT_CACHES.readings.cap)
  for (const week of newest) await takeReadings(storage, week, ask)
}

type WeekReadingsState = {
  readonly file: ReadingsFile | null
  /** Where asking stands: under way, or ended with a chapter still lacking. */
  readonly asked: "asking" | "missed" | null
}

type ReadingsEvent =
  | { readonly type: "ask" }
  | { readonly type: "answered"; readonly file: ReadingsFile | null }

/** The pure step: one ask at a time, and none once nothing is lacking. */
function stepReadings(
  week: Week,
  state: WeekReadingsState,
  event: ReadingsEvent
): { state: WeekReadingsState; ask: boolean } {
  switch (event.type) {
    case "ask": {
      return state.asked === "asking" || !lacks(week, state.file)
        ? { state, ask: false }
        : { state: { ...state, asked: "asking" }, ask: true }
    }
    case "answered": {
      return {
        state: {
          file: event.file,
          asked: lacks(week, event.file) ? "missed" : null,
        },
        ask: false,
      }
    }
    default: {
      return assertNever(event)
    }
  }
}

export type WeekReadings = {
  readonly getSnapshot: () => WeekReadingsState
  readonly subscribe: (listener: () => void) => () => void
  /** Asks for what this phone lacks; nothing when it lacks none, or already asks. */
  readonly ask: () => void
}

/** The open week's readings, over the phone's storage and `ask`. */
export function weekReadings(
  week: Week,
  storage: KeyedStorage | null,
  ask: AskReadings
): WeekReadings {
  let state: WeekReadingsState = {
    file: keptFor(storage, week.id),
    asked: null,
  }
  const listeners = createListeners()
  const dispatch = (event: ReadingsEvent): void => {
    const next = stepReadings(week, state, event)
    if (next.state !== state) {
      state = next.state
      listeners.notify()
    }
    if (next.ask)
      void takeReadings(storage, week, ask).then((file) =>
        dispatch({ type: "answered", file })
      )
  }
  return {
    getSnapshot: () => state,
    subscribe: (listener) => listeners.add(listener),
    ask: () => dispatch({ type: "ask" }),
  }
}

/** The chapter `id` names, if this phone has it. */
export const chapterIn = (
  file: ReadingsFile | null,
  id: string
): Chapter | null => file?.chapters.find((each) => each.id === id) ?? null
