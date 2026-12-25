/**
 * The game bites kept on this phone (GW3, `@some-ui/game-week`), as one
 * record: every bite and what home is told of it. Pure; `./runtime` keeps
 * it in this device's storage and the audio on a shelf of its own.
 *
 * Append-only: a bite is added once, and only a bite still held back can
 * be said again (`amended`) or thrown away (`undone`), which leaves a mark
 * of its id and when in its place (`UndoneMark`, C1826). Once
 * its hold has run out, the store notes it on its way (`went`, `wentAt`),
 * and it is the voice lane's to copy for home (`lib/home-link/voice-copy`)
 * and on its way for good: what the device's clock does after that
 * changes nothing (GWB25, #3726). A bite held by the
 * store to try again is noted likewise, in memory (GWB30). Once home holds it, the record says since
 * when (`homeSince`), and `./runtime` lets its audio go.
 */
import type { Salvaged } from "@some-ui/core-utils"
import {
  assertNever,
  isRecord,
  jsonOf,
  onJson,
  salvageList,
} from "@some-ui/core-utils"
import type { KeptBite, StoredBite } from "@some-ui/game-week"

export type GameBitesEvent =
  | { readonly kind: "kept"; readonly bite: KeptBite }
  | { readonly kind: "home-holds"; readonly ids: ReadonlySet<string> }
  | {
      readonly kind: "amended"
      readonly id: string
      readonly fields: Readonly<Record<string, string>>
      readonly holdUntil: number
    }
  | { readonly kind: "released"; readonly id: string }
  | { readonly kind: "undone"; readonly id: string }
  /** Every bite whose hold has run out by `now` starts on its way. */
  | { readonly kind: "went" }

/** Why an event was refused: the bite is unknown, or no longer held back. */
export type Refusal = "unknown" | "on-its-way"

/** Whether `bite` is on its way home: noted so, or held by home. */
export function isReady(bite: StoredBite): boolean {
  return bite.wentAt !== undefined || bite.homeSince !== undefined
}

/**
 * Whether `a` is a later copy of the bite `b` is one of: held by home, else
 * answered since, else on its way. An answer is refused once a bite is on its
 * way, so a later answer was said before any copy without it went.
 */
export function isLater(a: StoredBite, b: StoredBite): boolean {
  const ranks = [a, b].map((bite) => [
    bite.homeSince === undefined ? 0 : 1,
    bite.amendedAt ?? 0,
    isReady(bite) ? 1 : 0,
  ])
  const [mine = [], theirs = []] = ranks
  const at = mine.findIndex((rank, n) => rank !== theirs[n])
  return at !== -1 && (mine[at] ?? 0) > (theirs[at] ?? 0)
}

/** Whether `bite`'s hold has run out by `now`, and it is not yet noted on its way. */
export function isDue(bite: StoredBite, now: number): boolean {
  return !isReady(bite) && bite.holdUntil <= now
}

/** `bites` with every one whose hold has run out by `now` noted on its way. */
function went(
  bites: ReadonlyArray<StoredBite>,
  now: number
): ReadonlyArray<StoredBite> {
  return bites.some((b) => isDue(b, now))
    ? bites.map((b) => (isDue(b, now) ? { ...b, wentAt: now } : b))
    : bites
}

/**
 * The record after `event` at `now`, or why it was refused. Every step
 * first notes on its way the bites whose hold has run out, and after it
 * too (a bite kept past its hold), so whatever is decided is decided on
 * what the record says, and a clock that goes back later changes nothing.
 * Keeping a bite already kept changes nothing.
 */
export function stepGameBites(
  bites: ReadonlyArray<StoredBite>,
  event: GameBitesEvent,
  now: number
): ReadonlyArray<StoredBite> | Refusal {
  const next = stepOnce(went(bites, now), event, now)
  return typeof next === "string" ? next : went(next, now)
}

function stepOnce(
  bites: ReadonlyArray<StoredBite>,
  event: GameBitesEvent,
  now: number
): ReadonlyArray<StoredBite> | Refusal {
  if (event.kind === "kept") {
    return bites.some((b) => b.id === event.bite.id)
      ? bites
      : [...bites, event.bite]
  }
  // Noted already, before this step.
  if (event.kind === "went") return bites
  if (event.kind === "home-holds") {
    // Only a bite on its way can be held by home, and the first answer's
    // time stays: a later one changes nothing.
    const marked = (b: StoredBite): boolean =>
      b.homeSince === undefined && isReady(b) && event.ids.has(b.id)
    return bites.some(marked)
      ? bites.map((b) => (marked(b) ? { ...b, homeSince: now } : b))
      : bites
  }
  const bite = bites.find((b) => b.id === event.id)
  if (bite === undefined) return "unknown"
  // A bite on its way is on its way for good, whatever the clock does.
  if (isReady(bite)) {
    // Releasing what is already on its way is no change, and no refusal.
    return event.kind === "released" ? bites : "on-its-way"
  }
  switch (event.kind) {
    case "amended": {
      return bites.map((b) =>
        b === bite
          ? {
              ...b,
              fields: event.fields,
              holdUntil: event.holdUntil,
              // Later than the last, whatever the clock did between.
              amendedAt: Math.max(now, (b.amendedAt ?? 0) + 1),
            }
          : b
      )
    }
    case "released": {
      return bites.map((b) =>
        b === bite ? { ...b, holdUntil: now, wentAt: now } : b
      )
    }
    case "undone": {
      return bites.filter((b) => b !== bite)
    }
    default: {
      return assertNever(event)
    }
  }
}

const isString = (value: unknown): value is string => typeof value === "string"
const isNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value)

function isFields(value: unknown): value is Record<string, string> {
  return isRecord(value) && Object.values(value).every(isString)
}

export function isBite(value: unknown): value is StoredBite {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.gameId) &&
    isString(value.at) &&
    isString(value.contentType) &&
    isNumber(value.durationMs) &&
    isFields(value.fields) &&
    isNumber(value.holdUntil) &&
    (value.homeSince === undefined || isNumber(value.homeSince)) &&
    (value.wentAt === undefined || isNumber(value.wentAt)) &&
    (value.amendedAt === undefined || isNumber(value.amendedAt))
  )
}

/**
 * What an Undo leaves in the record of a bite it threw away (GWB26, C1826):
 * its id and when, never its fields or audio. The record only grows: an old
 * copy of it is read against these, so an undone bite never comes back.
 */
export type UndoneMark = { readonly id: string; readonly undoneAt: number }

/** A mark has no hold: a bite always has one, so no bite reads as a mark. */
export function isMark(value: unknown): value is UndoneMark {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isNumber(value.undoneAt) &&
    value.holdUntil === undefined
  )
}

/** The record as kept: its bites, and the marks of those undone. */
export type BitesRecord = {
  readonly bites: ReadonlyArray<StoredBite>
  readonly marks: ReadonlyArray<UndoneMark>
}

/** A record's entries, each a bite or an Undo's mark. */
export function splitRecord(
  entries: ReadonlyArray<StoredBite | UndoneMark>
): BitesRecord {
  return {
    bites: entries.filter((entry): entry is StoredBite => !isMark(entry)),
    marks: entries.filter(isMark),
  }
}

/**
 * The stored record entry by entry (GB2): every bite and mark this build
 * can read, `whole` when that is all of them; null for a value that is not
 * a list.
 */
export const readBitesRecord: (
  raw: string
) => Salvaged<Array<StoredBite | UndoneMark>> | null = onJson(
  salvageList(
    (value): value is StoredBite | UndoneMark => isBite(value) || isMark(value)
  )
)

/** One bite as `JSON.stringify` wrote it, or null for one this build cannot read. */
export function readBite(raw: string): StoredBite | null {
  const value = jsonOf(raw)
  return isBite(value) ? value : null
}

/**
 * The keeping notes entry by entry (GB2): every bite this build can read,
 * `whole` when that is all of them; null for a value that is not a list.
 */
export const readGameBites: (
  raw: string
) => Salvaged<Array<StoredBite>> | null = onJson(salvageList(isBite))

/**
 * The entries of a stored list this build can't read as a bite, each once,
 * by its id where it has one; null for a value that is no list at all (not
 * JSON, or cut short), whose bites can't be counted.
 */
export function unreadableEntries(raw: string): ReadonlyArray<string> | null {
  const value = jsonOf(raw)
  if (!Array.isArray(value)) return null
  return value
    .filter((entry) => !isBite(entry) && !isMark(entry))
    .map((entry) =>
      isRecord(entry) && typeof entry.id === "string"
        ? `id:${entry.id}`
        : JSON.stringify(entry)
    )
}
