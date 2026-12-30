/**
 * A pull on a screen whose reads go beside the queue (PULL2, `./beside`,
 * HERD9): it asks those reads alone, never waiting on a lane's run.
 */
import { screenRefreshers } from "@/lib/pull-refresh/refreshers"

import type { Beside } from "./beside"

/** Has every pull make each of `reads`, by what a failed one is called, until the returned stop. */
export function pullsBeside(
  reads: ReadonlyArray<readonly [what: string, read: Beside]>
): () => void {
  const stops = reads.map(([what, { ask, stands, lastRead }]) =>
    screenRefreshers.register({
      what,
      checkAgain: async (): Promise<void> => {
        const read = await ask()
        // Not paired: there is nothing on home to check.
        if (read.kind === "unpaired" || read.kind === "synced") return
        throw new Error(`${what} couldn't be read from home`)
      },
      stands,
      lastRead,
    })
  )
  return () => {
    for (const stop of stops) stop()
  }
}
