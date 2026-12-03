/**
 * The bell's protocol: which folders ring, the one message a ring sends, home's
 * heartbeat and the close code a replaced listener gets, and the port the
 * Worker rings and listens through.
 *
 * - MB6: a ring carries only a folder name (`ringMessage`, the one thing the
 *   bell sends; `bell.ts`, `listeners.ts`; full text: README.md, "Gray-area
 *   invariants").
 */

import { ASKED, HOME_READS } from "./roles"
import type { Folder } from "./store"

/** The folders an added file rings the bell for (README, "The bell"). */
export const RINGS: ReadonlyArray<Folder> = HOME_READS

/**
 * The one message the bell sends (MB6): which folder to look in, never what
 * is in it. Home reads the rest through the listing, as its poll does.
 */
export function ringMessage(folder: Folder): string {
  return JSON.stringify({ ring: folder })
}

/** Every folder a ring may name: what home reads, and what the routine may ask back. */
export const RINGING: ReadonlySet<Folder> = new Set([...RINGS, ...ASKED])

/** Home's heartbeat on the bell, answered without waking it: it sends `PING` and gets `PONG`. */
export const PING = "ping"
export const PONG = "pong"
/** The close code an earlier listener gets when home connects again: one listener at a time. */
export const REPLACED = 4000

/** The Durable Object the Worker forwards to; `index.ts` binds it. */
export type BellPort = {
  /** Takes home's upgrade request and answers it with the socket (`101`). */
  readonly listen: (request: Request) => Promise<Response>
  /**
   * Rings whoever listens, without the caller waiting: best effort, so a
   * put's answer never depends on it.
   */
  readonly ring: (folder: Folder) => void
}

/** Best effort: a ring that fails is reported, never answered. */
export function ring(
  folder: Folder,
  deps: { readonly bell: BellPort; readonly report: (error: unknown) => void }
): void {
  try {
    deps.bell.ring(folder)
  } catch (error) {
    deps.report(error)
  }
}
