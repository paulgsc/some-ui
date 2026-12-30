/**
 * What the Jobs screens show of home's, read beside the queue (`./beside`,
 * HERD9): the morning's picks with home's record of its runs (JP1), then the
 * briefs and the interview weeks. The lane (`./jobs`) only sends.
 */
import type { HomeCall, HomeExchanged } from "@some-ui/core-utils"

import { phoneInterviews } from "@/lib/interview-week"
import { exchangeInterviewWeeks } from "@/lib/interview-week/home"
import { phoneJobs } from "@/lib/jobs"
import { JOBS_BRINGS } from "@/lib/jobs/home"

import { createBeside } from "./beside"

const [picks, briefs] = JOBS_BRINGS

/** This morning's picks and home's record of its runs. */
export const jobsPicks = createBeside(() => [
  (send: HomeCall): Promise<HomeExchanged> => picks(phoneJobs().keeping, send),
])

/** The rest: the briefs, and the interview weeks this phone lacks. */
export const jobsRest = createBeside(() => [
  (send: HomeCall): Promise<HomeExchanged> => briefs(phoneJobs().keeping, send),
  (send: HomeCall): Promise<HomeExchanged> =>
    exchangeInterviewWeeks(phoneInterviews(), send),
])

/** Reads both while something shows them, or the app is in front (`./beside`'s `watch`). */
export function watchJobsReads(): () => void {
  const stops = [jobsPicks.watch(), jobsRest.watch()]
  return () => {
    for (const stop of stops) stop()
  }
}
