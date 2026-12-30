/**
 * What a pull on a Jobs screen reads again (PULL2, #2459): the morning
 * run's picks and home's record of its runs, then the rest home has for Jobs.
 *
 * JP1: it reads them beside the queue alone (`lib/home-link/jobs-reads`),
 * never by waiting on a lane's run, which queues behind the drain.
 */
import type { Beside } from "@/lib/home-link/beside"
import { jobsPicks, jobsRest, watchJobsReads } from "@/lib/home-link/jobs-reads"
import type { Refresher } from "@/lib/pull-refresh/refreshers"
import { screenRefreshers } from "@/lib/pull-refresh/refreshers"

import { PULL_CHECKS, PULL_CHECKS_REST } from "./words"

const checking = (what: string, { ask, stands }: Beside): Refresher => ({
  what,
  checkAgain: async (): Promise<void> => {
    const read = await ask()
    // Not paired: there is nothing on home to check.
    if (read.kind === "unpaired" || read.kind === "synced") return
    throw new Error(`${what} couldn't be read from home`)
  },
  stands,
})

const REFRESHERS = [
  checking(PULL_CHECKS, jobsPicks),
  checking(PULL_CHECKS_REST, jobsRest),
]

/** Reads what a Jobs screen shows while it does, and at every pull; returns the stop. */
export function watchJobsScreen(): () => void {
  const stops = [
    watchJobsReads(),
    ...REFRESHERS.map((each) => screenRefreshers.register(each)),
  ]
  return () => {
    for (const stop of stops) stop()
  }
}
