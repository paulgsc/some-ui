/**
 * A reminder's tap reloads the page (`lib/study-nudge/native`'s
 * `listenForNudgeTaps`: a full navigation, since the tap can arrive before
 * the router mounts), so what the page knew of the way in would go with it.
 * The tap hands it on in the tab's own storage: whether the app was already
 * open; the page that loads takes it once, and reads the way in as a
 * reminder.
 *
 * `MainActivity` says the app was already open (`someui:launch`), but the
 * tap and that word reach the page in either order (Capacitor sends a
 * plugin's event at once and posts the page event to a later turn), so a
 * word that comes after the tap makes the hand-off it wrote warm
 * (`warmHandOff`). That holds while the page that tapped is still there; a
 * word that reached only the reloaded page would come after its way in was
 * sent, and the reminder would read cold.
 *
 * Only for the next page: one older than `HAND_OFF_MS` is no hand-off (the
 * reload that was to take it never came), and a page that finds none starts
 * cold as usual. Fixed words only, as every way in is (C2390).
 */
import { isRecord, jsonOf, sessionStorageOrNull } from "@some-ui/core-utils"
import type { EntryLaunch } from "@some-ui/engagement"
import { ENTRY_LAUNCHES } from "@some-ui/engagement"

import type { Mark } from "./way-in"

const KEY = "some-ui:practice-entry-hand-off"

/** How long a hand-off waits for the page that takes it. */
export const HAND_OFF_MS = 30_000

type HandOff = { readonly launch: EntryLaunch; readonly mark: Mark }

/** What a hand-off holds, as written. */
type Written = { readonly launch: EntryLaunch; readonly at: number }

/** What `storage` holds under the hand-off's key, or null. */
function readText(storage: Storage): string | null {
  try {
    return storage.getItem(KEY)
  } catch {
    // Ignored: storage refused, which is no hand-off; the page starts cold.
    return null
  }
}

/** The hand-off waiting, if it is one and fresh at `now`; left in place. */
function waiting(storage: Storage, now: number): Written | null {
  const text = readText(storage)
  const value = text === null ? undefined : jsonOf(text)
  if (!isRecord(value)) return null
  const launch = ENTRY_LAUNCHES.find((l) => l === value.launch)
  const { at } = value
  if (
    launch === undefined ||
    typeof at !== "number" ||
    now - at < 0 ||
    now - at > HAND_OFF_MS
  )
    return null
  return { launch, at }
}

function write(written: Written): void {
  try {
    sessionStorageOrNull()?.setItem(KEY, JSON.stringify(written))
  } catch {
    // Ignored: storage refused, so the next page reads its way in as any
    // page that starts does, and nothing else depends on it.
  }
}

/**
 * Hands the next page a reminder's way in, launched `launch` (the stretch
 * the tap arrived in: `warm` when it brought the open app to the front).
 */
export function handOff(launch: EntryLaunch, now: number = Date.now()): void {
  write({ launch, at: now })
}

/**
 * The app was already open (`someui:launch`): a hand-off the tap already
 * wrote is a warm launch, whichever reached the page first.
 */
export function warmHandOff(now: number = Date.now()): void {
  const storage = sessionStorageOrNull()
  const written = storage === null ? null : waiting(storage, now)
  if (written !== null && written.launch !== "warm")
    write({ ...written, launch: "warm" })
}

/** The way in a reload was handed, taken once; null when there is none. */
export function takeHandOff(now: number = Date.now()): HandOff | null {
  const storage = sessionStorageOrNull()
  if (storage === null) return null
  const written = waiting(storage, now)
  try {
    storage.removeItem(KEY)
  } catch {
    // Ignored: storage refused; a hand-off left behind is too old to take
    // after HAND_OFF_MS, and the next tap writes over it.
  }
  if (written === null) return null
  return {
    launch: written.launch,
    mark: { practice: null, way: { route: "reminder" } },
  }
}
