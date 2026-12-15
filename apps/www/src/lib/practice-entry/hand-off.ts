/**
 * A reminder's tap reloads the page (`lib/study-nudge/native`'s
 * `listenForNudgeTaps`: a full navigation, since the tap can arrive before
 * the router mounts), so what the page knew of the way in would go with it.
 * The tap hands it on in the tab's own storage: that it was a reminder, and
 * whether the app was already open; the page that loads takes it once.
 *
 * Only for the next page: one older than `HAND_OFF_MS` is no hand-off (the
 * reload that was to take it never came), and a page that finds none starts
 * cold as usual. Ids and fixed words only, as every way in is (C2390).
 */
import { isRecord, sessionStorageOrNull } from "@some-ui/core-utils"
import type { EntryLaunch } from "@some-ui/engagement"
import { ENTRY_LAUNCHES } from "@some-ui/engagement"

import type { Mark } from "./way-in"

const KEY = "some-ui:practice-entry-hand-off"

/** How long a hand-off waits for the page that takes it. */
export const HAND_OFF_MS = 30_000

type HandOff = { readonly launch: EntryLaunch; readonly mark: Mark }

/**
 * Hands the next page a reminder's way in, launched `launch` (the stretch
 * the tap arrived in: `warm` when it brought the open app to the front).
 */
export function handOff(launch: EntryLaunch, now: number = Date.now()): void {
  try {
    sessionStorageOrNull()?.setItem(
      KEY,
      JSON.stringify({ route: "reminder", launch, at: now })
    )
  } catch {
    // Ignored: storage refused, so the next page reads its way in as any
    // page that starts does, and nothing else depends on it.
  }
}

/** The hand-off waiting in `storage`, taken out so it is used once. */
function read(storage: Storage): string | null {
  try {
    const text = storage.getItem(KEY)
    storage.removeItem(KEY)
    return text
  } catch {
    // Ignored: storage refused, which is no hand-off; the page starts cold.
    return null
  }
}

/** `text` as JSON, or null when it isn't. */
function parsed(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    // Ignored: not a hand-off this page wrote, so there is none.
    return null
  }
}

/** The way in a reload was handed, taken once; null when there is none. */
export function takeHandOff(now: number = Date.now()): HandOff | null {
  const storage = sessionStorageOrNull()
  if (storage === null) return null
  const text = read(storage)
  if (text === null) return null
  const value = parsed(text)
  if (!isRecord(value)) return null
  const { route, launch, at } = value
  const known = ENTRY_LAUNCHES.find((l) => l === launch)
  if (
    route !== "reminder" ||
    known === undefined ||
    typeof at !== "number" ||
    now - at < 0 ||
    now - at > HAND_OFF_MS
  )
    return null
  return { launch: known, mark: { practice: null, way: { route: "reminder" } } }
}
