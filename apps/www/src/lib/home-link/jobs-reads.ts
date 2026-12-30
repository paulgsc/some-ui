/**
 * What the Jobs screens show of home's, read beside the queue (`./beside`,
 * HERD9): the morning's picks with home's record of its runs (JP1), then the
 * briefs, the interview weeks and home's whole record (TP1). The lane (`./jobs`) sends,
 * and reads that record only until it has read all of it once, before it files,
 * or once home refused an event.
 */
import type { HomeCall, HomeExchanged } from "@some-ui/core-utils"

import { phoneInterviews } from "@/lib/interview-week"
import { exchangeInterviewWeeks } from "@/lib/interview-week/home"
import { phoneJobs } from "@/lib/jobs"
import { JOBS_BRINGS } from "@/lib/jobs/home"

import { createBeside } from "./beside"

const [picks, briefs, record] = JOBS_BRINGS

/** This morning's picks and home's record of its runs. */
export const jobsPicks = createBeside(() => [
  (send: HomeCall): Promise<HomeExchanged> => picks(phoneJobs().keeping, send),
])

/** The rest: the briefs, the interview weeks this phone lacks, and what another phone recorded. */
export const jobsRest = createBeside(() => [
  (send: HomeCall): Promise<HomeExchanged> => briefs(phoneJobs().keeping, send),
  (send: HomeCall): Promise<HomeExchanged> =>
    exchangeInterviewWeeks(phoneInterviews(), send),
  (send: HomeCall): Promise<HomeExchanged> => record(phoneJobs().keeping, send),
])

/** Reads both while something shows them, or the app is in front (`./beside`'s `watch`). */
export function watchJobsReads(): () => void {
  const stops = [jobsPicks.watch(), jobsRest.watch()]
  return () => {
    for (const stop of stops) stop()
  }
}
