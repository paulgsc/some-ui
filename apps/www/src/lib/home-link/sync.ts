/**
 * The sync from home as one call for the Home server block: through the
 * link's stoppable `get`, with what happened said in a line. Published
 * lessons and dramas only, read with no credential (LA22).
 */
import { reportFailure, toIntentError } from "@some-ui/intent-kit"

import { deviceBackend } from "@/lib/device-backend/boot"
import {
  HomeBusyError,
  HomeUnreachableError,
  syncFromHome,
} from "@/lib/device-backend/home-sync"
import { DeviceStorageError } from "@/lib/device-backend/sql"

import { hostOf } from "./address"
import { homeLink } from "./index"
import { remember, remembered } from "./remembered"
import type { SyncEnd } from "./sync-words"
import { skippedOf, syncLine } from "./sync-words"

const LAST_SYNC_KEY = "some-ui.device.last-sync.v1"

export function lastSync(): string {
  return remembered(LAST_SYNC_KEY)
}

/** A sync's end, in the words the block shows. */
export type SyncResult = {
  readonly ok: boolean
  readonly line: string
  /** Some weren't added because this phone is full: the line's key is room (KEY1). */
  readonly full?: true
}

/**
 * Syncs from `base` (an API base), then calls `refresh` once anything may
 * have changed, so the app re-reads what it shows whether or not the page
 * that started the sync is still open. Never throws: a failure is a line.
 */
export async function syncLessonsFrom(
  base: string,
  refresh: () => unknown
): Promise<SyncResult> {
  const host = hostOf(base)
  const ran = { yes: false }
  try {
    const { context } = await deviceBackend()
    const outcome = await homeLink().sync(base, (get) => {
      ran.yes = true
      return syncFromHome(context.db, base, get)
    })
    if (outcome.kind === "refused") {
      return { ok: false, line: syncLine({ kind: "phone-busy" }) }
    }
    if (outcome.kind === "stopped") {
      return { ok: true, line: syncLine({ kind: "stopped" }) }
    }
    const line = syncLine({ kind: "done", report: outcome.value })
    const at = new Date().toLocaleString()
    // The line itself is on screen now; only the next visit lacks it.
    if (!remember(LAST_SYNC_KEY, `${at} · ${host} · ${line}`))
      reportFailure({
        port: "home server (last sync's line)",
        error: toIntentError(new Error("storage refused the write")),
      })
    return skippedOf(outcome.value) > 0
      ? { ok: true, line, full: true }
      : { ok: true, line }
  } catch (error) {
    const end = endOf(error)
    const line = syncLine(end)
    if (end.kind === "other") {
      reportFailure({
        port: "home server (sync)",
        error: { ...toIntentError(error), summary: line },
      })
    }
    // Busy is not a failure: like a stop, it ends the sync where it was.
    return { ok: end.kind === "busy", line }
  } finally {
    // However it ended, even part way, the app shows what it copied.
    if (ran.yes) refresh()
  }
}

/**
 * How a sync that threw ended. The phone's own storage says so in its words
 * (reported, with the plugin's, to the native log).
 */
function endOf(error: unknown): SyncEnd {
  if (error instanceof HomeBusyError) return { kind: "busy" }
  if (error instanceof HomeUnreachableError) return { kind: "unreachable" }
  if (error instanceof DeviceStorageError) {
    return { kind: "storage", summary: error.error.summary }
  }
  return { kind: "other" }
}
