/**
 * What a pull on a Jobs screen reads again (PULL2, #2459): the morning
 * run's picks and home's record of its runs, then the rest home has for Jobs.
 *
 * JP1: it reads them beside the queue alone (`lib/home-link/jobs-reads`),
 * never by waiting on a lane's run, which queues behind the drain.
 */
import { pullsBeside } from "@/lib/home-link/beside-pull"
import { jobsPicks, jobsRest, watchJobsReads } from "@/lib/home-link/jobs-reads"

import { PULL_CHECKS, PULL_CHECKS_REST } from "./words"

/** Reads what a Jobs screen shows while it does, and at every pull; returns the stop. */
export function watchJobsScreen(): () => void {
  const stops = [
    watchJobsReads(),
    pullsBeside([
      [PULL_CHECKS, jobsPicks],
      [PULL_CHECKS_REST, jobsRest],
    ]),
  ]
  return () => {
    for (const stop of stops) stop()
  }
}
