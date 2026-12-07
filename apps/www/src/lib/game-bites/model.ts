/**
 * The game bites kept on this phone (GW3, `@some-ui/game-week`), as one
 * record: every bite and what home is told of it. Pure; `./runtime` keeps
 * it in this device's storage and the audio on a shelf of its own.
 *
 * Append-only but for Undo: a bite is added once, and only a bite still
 * held back (`holdUntil` not yet reached) can be said again (`amended`) or
 * thrown away (`undone`). Once its hold has run out it is the voice lane's
 * to copy for home (`lib/home-link/voice-copy`). Once home holds it, the
 * record says since when (`homeSince`), and `./runtime` lets its audio go.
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

/** Why an event was refused: the bite is unknown, or no longer held back. */
export type Refusal = "unknown" | "on-its-way"

/** Whether `bite` may start on its way home at `now`. */
export function isReady(bite: KeptBite, now: number): boolean {
  return bite.holdUntil <= now
}

/**
 * The record after `event` at `now`, or why it was refused. Keeping a bite
 * already kept changes nothing.
 */
export function stepGameBites(
  bites: ReadonlyArray<StoredBite>,
  event: GameBitesEvent,
  now: number
): ReadonlyArray<StoredBite> | Refusal {
  if (event.kind === "kept") {
    return bites.some((b) => b.id === event.bite.id)
      ? bites
      : [...bites, event.bite]
  }
  if (event.kind === "home-holds") {
    // Only a bite on its way can be held by home, and the first answer's
    // time stays: a later one changes nothing.
    const marked = (b: StoredBite): boolean =>
      b.homeSince === undefined && isReady(b, now) && event.ids.has(b.id)
    return bites.some(marked)
      ? bites.map((b) => (marked(b) ? { ...b, homeSince: now } : b))
      : bites
  }
  const bite = bites.find((b) => b.id === event.id)
  if (bite === undefined) return "unknown"
  // A bite home holds is on its way for good, even if the clock goes back.
  if (bite.homeSince !== undefined || isReady(bite, now)) {
    // Releasing what is already on its way is no change, and no refusal.
    return event.kind === "released" ? bites : "on-its-way"
  }
  switch (event.kind) {
    case "amended": {
      return bites.map((b) =>
        b === bite
          ? { ...b, fields: event.fields, holdUntil: event.holdUntil }
          : b
      )
    }
    case "released": {
      return bites.map((b) => (b === bite ? { ...b, holdUntil: now } : b))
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

function isBite(value: unknown): value is StoredBite {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.gameId) &&
    isString(value.at) &&
    isString(value.contentType) &&
    isNumber(value.durationMs) &&
    isFields(value.fields) &&
    isNumber(value.holdUntil) &&
    (value.homeSince === undefined || isNumber(value.homeSince))
  )
}

/** One bite as `JSON.stringify` wrote it, or null for one this build cannot read. */
export function readBite(raw: string): StoredBite | null {
  const value = jsonOf(raw)
  return isBite(value) ? value : null
}

/** The stored record, or null for one this build cannot read. */
export function parseGameBites(raw: string): ReadonlyArray<StoredBite> | null {
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return null
  }
  return Array.isArray(value) && value.every(isBite) ? value : null
}

/**
 * The stored record entry by entry (GB2): every bite this build can read,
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
    .filter((entry) => !isBite(entry))
    .map((entry) =>
      isRecord(entry) && typeof entry.id === "string"
        ? `id:${entry.id}`
        : JSON.stringify(entry)
    )
}
